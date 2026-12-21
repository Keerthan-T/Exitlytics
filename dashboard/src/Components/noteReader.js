// Groww equity summaries, with price columns before brokerage. Use only verified annexure fills.
const unsupported = () => { throw new Error('Could not verify this equity table. Use the Groww Excel history instead.'); };
function lines(items) {
  const rows=[];
  const cells=items.filter(i=>i.str?.trim()).map(i=>({x:i.transform[4],y:i.transform[5],text:i.str.trim(),height:i.height}))
    .sort((a,b)=>b.y-a.y);
  for(const c of cells) {
    let r=rows[rows.length-1];
    if(!r || Math.abs(r.y-c.y)>Math.max(1,Math.min(3,c.height*.35))) rows.push(r={y:c.y,cols:[]});
    r.cols.push(c);
  }
  return rows.map(r=>r.cols.sort((a,b)=>a.x-b.x).map(c=>c.text).join(' ').replace(/\s+/g,' '));
}
const amount=s=>Number(s.replace(/,/g,''));
const round=x=>Math.round(x*100);
function readAnnex(rows,day,summary){
  const start=rows.findIndex((s,i)=>/Order/i.test(s)&&/Trade/i.test(rows.slice(i,i+3).join(' '))&&/Exchange/i.test(rows.slice(Math.max(0,i-3),i+4).join(' ')));
  if(start<0) throw new Error('Execution annexure missing. Use the full contract note including all pages.');
  const pending=[], fills=[],ids=new Set();
  let closed=false;
  for(const row of rows.slice(start)){
    if(/^Net Total\b/i.test(row)&&fills.length){closed=true;break;}
    if(/^Total\b/i.test(row)){
      const id=row.match(/\bIN[A-Z0-9]{9}\d\b/i)?.[0]?.toUpperCase();
      if(!id||!pending.length)unsupported();
      pending.splice(0).forEach(f=>fills.push({...f,isin:id}));
      continue;
    }
    if(/^\d{1,10}$/.test(row)&&pending.length) {
      pending[pending.length-1].orderId+=row;
      continue;
    }
    if(!/\d\d:\d\d:\d\d/.test(row))continue;
    const m=row.match(/^(\d+) (\d\d:\d\d:\d\d) (\d+) (\d\d:\d\d:\d\d) (.+?) (BSE|NSE) (B|S) ([\d,]+) ([\d.,]+) ([\d.,]+) ([-+\d.,]+)$/i);
    if(!m)unsupported();
    const [,orderId,,tradeId,time,name,exchange,side,q,p,,v]=m;
    const qty=amount(q),price=amount(p),type=side.toUpperCase()==='B'?'BUY':'SELL';
    const date=day+'T'+time+'+05:30';
    const key=exchange.toUpperCase()+':'+tradeId;
    if(ids.has(key)||!Number.isFinite(Date.parse(date))||!Number.isSafeInteger(qty)||qty<=0||!Number.isFinite(price)||price<=0||
       !Number.isFinite(amount(v))||Math.abs(round(qty*price*(type==='BUY'?-1:1))-round(amount(v)))>1)unsupported();
    ids.add(key);
    pending.push({type,qty,price,totalValue:round(price*qty)/100,exchange:exchange.toUpperCase(),orderId,tradeId,
      name,date:new Date(date).toISOString(),__exitDate:true,source:'groww-cn'});
  }
  if(!closed||!fills.length||pending.length)unsupported();
  for(const fill of fills)if(!summary.some(o=>o.isin===fill.isin&&o.type===fill.type))unsupported();
  for(const o of summary){
    const group=fills.filter(f=>f.isin===o.isin&&f.type===o.type);
    if(group.reduce((s,f)=>s+f.qty,0)!==o.qty ||
      Math.abs(group.reduce((s,f)=>s+f.totalValue,0)/o.qty-o.price)>.0051)
      throw new Error('Execution quantities or prices differ from the equity table. No trades imported.');
  }
  return fills.sort((a,b)=>a.date.localeCompare(b.date));
}

export function parseNote(pages) {
  const rows=pages.flatMap(lines);
  const all=rows.join(' ');
  const match=all.match(/Trade\s*Date\s*[:.-]?\s*(\d{2})[-/](\d{2})[-/](\d{4})/i);
  if(!match || !/Contract\s*Note/i.test(all)) unsupported();
  const day=match[3]+'-'+match[2]+'-'+match[1];
  if(!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)unsupported();
  const start=rows.findIndex(r=>/\bEQUITY\b/i.test(r) && !/obligation|description/i.test(r));
  if(start<0) unsupported();
  const section=rows.slice(start);
  const stop=section.findIndex(r=>/pay in\s*\/\s*pay out|annexure|futures?\s*(?:&|and)\s*options?|derivatives/i.test(r));
  const table=section.slice(0,stop<0?undefined:stop);
  const head=table.join(' ');
  if(!['ISIN','BUY','SELL','WAP','QUANTITY','BROKERAGE'].every(k=>head.toUpperCase().includes(k))) unsupported();
  const orders=[];
  const seen=new Set();
  for(const line of table) {
    if(!/^IN[A-Z0-9]{9}\d\b/i.test(line))continue;
    const parts=line.split(' ');
    const isin=parts.shift().toUpperCase();
    if(parts.length<13 || seen.has(isin))unsupported();
    seen.add(isin);
    const nums=parts.splice(-12);
    if(nums.some(v=>!/^[-+]?[\d,]+(?:\.\d+)?$/.test(v)||!Number.isFinite(amount(v))))unsupported();
    const n=nums.map(amount);
    const name=parts.join(' ');
    if(!/[a-z]/i.test(name) || name.length>110 || n[0]-n[5]!==n[10])unsupported();
    for(const [index,type] of [[0,'BUY'],[5,'SELL']]){
      const [qty,price,fee,net,netValue]=n.slice(index,index+5);
      if(!Number.isSafeInteger(qty)||qty<0)unsupported();
      if(!qty){if(price||netValue)unsupported();continue;}
      if(price<=0 || Math.abs(price+(index?-fee:fee)-net)>.021 ||
         Math.abs(Math.abs(netValue)-net*qty)>.011*qty+.02)unsupported();
      orders.push({isin,name,type,qty,price,totalValue:round(qty*price)/100,date:day,source:'groww-equity-wap'});
    }
  }
  if(!orders.length)unsupported();
  const obligation=all.match(/Pay In\s*\/\s*Pay Out Obligation\s*\(before Brokerage\)\s*([-+\d.,]+)/i);
  const fills=readAnnex(rows,day,orders);
  const expected=fills.reduce((s,o)=>s+(o.type==='BUY'?-1:1)*o.totalValue,0);
  if(!obligation || !Number.isFinite(amount(obligation[1])) || Math.abs(round(expected)-round(amount(obligation[1])))>1)
    throw new Error('The gross equity amount could not be reconciled. Use the Excel history for exact prices.');
  return fills;
}
export async function readNote(file,password){
  if(!file || !file.size || file.size>8388608)throw new Error('Choose a PDF up to 8 MB.');
  const path=(process.env.PUBLIC_URL || '') + '/exitlytics-pdf/';
  let pdf;
  try {pdf=await import(/* webpackIgnore: true */ path+'pdf.min.mjs');}
  catch {throw new Error('Cannot load local PDF reader. Restart the dashboard and use a current browser.');}
  pdf.GlobalWorkerOptions.workerSrc=path+'pdf.worker.min.mjs';
  const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),password,
    isEvalSupported:false,disableFontFace:true,enableXfa:false,useWasm:false,verbosity:0});
  const pages=[];
  try {
    const doc=await task.promise;
    if(doc.numPages>20)unsupported();
    for(let i=1;i<=Math.min(doc.numPages,20);i++){
      const page=await doc.getPage(i);
      pages.push((await page.getTextContent()).items);
      page.cleanup();
    }
  } catch(e) {
    throw new Error(e.name==='PasswordException'?'Check the PDF password and try again.':'This PDF could not be read. Try the original contract note.');
  } finally {await task.destroy();}
  return parseNote(pages);
}
