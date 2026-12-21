export const isNote=name=>/^(?:CN|Contract[ _-]*Note)[ _-].*\.pdf$/i.test(name);
const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
const limit=8*1024*1024;
const key=value=>encodeURIComponent(value);
async function get(url,token,signal) {
  const response=await fetch(base+url,{signal,redirect:'error',cache:'no-store',
    credentials:'omit',headers:{Authorization:'Bearer '+token}});
  if (!response.ok) throw new Error(response.status===401?'Gmail access expired. Connect again.':
    response.status===403?'Check that Gmail API is enabled and read access was granted.':
    'Gmail request failed ('+response.status+'). Try again later.');
  return response.json();
}
// Request only attachment metadata. Omit text bodies and inline content.
let fields='filename,body(size,attachmentId)';
for(let depth=0;depth<5;depth++) fields='filename,body(size,attachmentId),parts('+fields+')';
export async function listFiles(token,sender,signal){
  if(!/^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(sender))throw new Error('Enter the full sender email address.');
  const q='from:'+sender+' newer_than:90d has:attachment {filename:xlsx filename:pdf}';
  const result=await get('?maxResults=15&q='+key(q),token,signal);
  const files=[];
  for(const {id} of result.messages||[]){
    const message=await get('/'+key(id)+'?format=full&fields='+key('internalDate,payload(headers(name,value),'+fields+')'),token,signal);
    const from=message.payload?.headers?.find(h=>h.name.toLowerCase()==='from')?.value||'';
    const address=(from.match(/<([^<>]+)>\s*$/)?.[1]||from).trim();
    if(address.toLowerCase()!==sender.toLowerCase())continue;
    function add(part) {
      if(part.filename && (isNote(part.filename)||/\.xlsx$/i.test(part.filename)))files.push({
        id,attachment:part.body?.attachmentId,name:part.filename,size:part.body?.size,
        date:new Date(Number(message.internalDate)).toLocaleDateString('en-IN'),
        pdf:/\.pdf$/i.test(part.filename)});
      (part.parts||[]).forEach(add);
    }
    add(message.payload);
  }
  return files;
}
export async function workbook(token,file,signal){
  if(!file.attachment || (!isNote(file.name)&&!/\.xlsx$/i.test(file.name)) || !(file.size>0 && file.size<=limit))
    throw new Error('Use a separate attachment up to 8 MB.');
  const result=await get('/'+key(file.id)+'/attachments/'+key(file.attachment),token,signal);
  const data=window.atob(result.data.replace(/-/g,'+').replace(/_/g,'/'));
  if(file.pdf){
    if(data.length!==file.size||!data.startsWith('%PDF-'))throw new Error('Invalid PDF attachment.');
    return new File([Uint8Array.from(data,c=>c.charCodeAt(0))],file.name,{type:'application/pdf'});
  }
  if(data.length!==file.size || !data.startsWith('PK')) throw new Error('Expected a standard Excel workbook. Check the file in Gmail.');
  return new File([Uint8Array.from(data,c=>c.charCodeAt(0))], 'Groww-'+file.id+'.xlsx',
    {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
