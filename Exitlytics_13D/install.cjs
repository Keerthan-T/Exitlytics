'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const read=p=>fs.readFileSync(p,'utf8');
const plan=new Map();
function save(file,body){
  let old=fs.existsSync(file)?read(file):null;
  if(old===body)return;
  plan.set(file,{old,body});
}
function add(file,src){
  const body=read(path.join(__dirname,src));
  if(fs.existsSync(file)){
    if(read(file).replace(/\r/g,'')!==body.replace(/\r/g,''))throw Error('Existing file differs: '+file);
    return;
  }
  save(file,body);
}
function patch(file,edits){
  const original=read(file);
  let body=original.replace(/\r\n/g,'\n');
  for(const [a,b] of edits){
    if(body.includes(b))continue;
    if(body.split(a).length!==2)throw Error('Unexpected version of '+file+' near '+a.slice(0,45));
    body=body.replace(a,()=>b);
  }
  save(file,original.includes('\r\n')?body.replace(/\n/g,'\r\n'):body);
}
function scripts(extra){
  const pkg=JSON.parse(read('package.json'));
  if(!pkg.scripts?.dev)throw Error('Start in the project root with Phase 12 installed.');
  if(!pkg.scripts['check:abc'])throw Error('Install Phase 13A-C first.');
  if(pkg.scripts['check:build']==='cd frontend && npm run build && cd ../dashboard && npm run build')
    pkg.scripts['check:build']='npm run build:deploy';
  for(const [name,value] of Object.entries(extra)){
    if(name in pkg.scripts && pkg.scripts[name]!==value)throw Error('Conflicting script '+name);
    pkg.scripts[name]=value;
  }
  save('package.json',JSON.stringify(pkg,null,2)+'\n');
}
function install(){
  if(process.argv.slice(2).some(v=>v!=='--apply'))throw Error('Only --apply is supported.');
  if(!plan.size)return console.log('Already installed.');
  console.log([...plan.keys()].join('\n'));
  if(!process.argv.includes('--apply'))return console.log('Preview only. No changes.');
  const dir=path.join(os.homedir(),'Exitlytics-backups','phase13-'+Date.now());
  fs.mkdirSync(dir,{recursive:true});
  const added=[];
  for(const [file,{old}] of plan){
    if(old===null){added.push(file);continue}
    const backup=path.join(dir,file);
    fs.mkdirSync(path.dirname(backup),{recursive:true});fs.copyFileSync(file,backup);
  }
  fs.writeFileSync(path.join(dir,'new-files.txt'),added.join('\n'));
  console.log('Backup',dir);
  const done=[];
  try{
    for(const [file,{body}] of plan){
      fs.mkdirSync(path.dirname(file),{recursive:true});
      done.push(file);fs.writeFileSync(file,body);
    }
  }catch(e){
    for(const name of done.reverse()){
      const old=plan.get(name).old;
      if(old===null)fs.rmSync(name,{force:true});else fs.writeFileSync(name,old);
    }
    throw e;
  }
  console.log('Installed. Inspect git status before committing.');
}
function prepare(){
  scripts({'check:assets':'node scripts/check-assets.cjs','check:deploy':'node --test backend/tests/production.test.cjs','build:deploy':'node scripts/build-deploy.cjs'});
  add('backend/production.cjs','production.cjs');
  add('backend/tests/production.test.cjs','production.test.cjs');
  add('scripts/build-deploy.cjs','build.cjs');
  add('Dockerfile.exitlytics','Dockerfile');
  add('Dockerfile.exitlytics.dockerignore','ignore');
  add('scripts/check-assets.cjs','assets.cjs');
  add('docs/Exitlytics-13D.md','README.md');
  const index='backend/index.js';
  const line=read(index).split(/\r?\n/).find(l=>l.includes("throw Error('Invalid origin')"));
  if(!line)throw Error('Unknown backend origin validation.');
  patch(index,[
    ["const port=Number(config.PORT||process.env.PORT||3002);",`const deploy=require('./production.cjs');
const live=process.env.NODE_ENV==='production'?deploy.settings(process.env):null;
const port=live?live.port:Number(config.PORT||process.env.PORT||3002);`],
    ['const origin=(config.', 'const origin=live?live.origin:(config.'],
    [line,line.includes('!live')?line:line.replace('if(!/', 'if(!live && !/')],
    ["app.use('/api/market',marketRoutes);","app.use('/api/market',marketRoutes);\n  if(live)deploy.mount(app,express);"],
    ["server.listen(port,'127.0.0.1',","server.listen(port,live?'0.0.0.0':'127.0.0.1',"]
  ]);
  if(!line.includes('!live')&&!line.includes('if(!/'))throw Error('Unexpected origin validation.');
  patch('backend/accounts/accountApi.js',[
    ['insist(req.headers.origin === origin,',`const localRead = origin.startsWith('https://') && req.method==='GET' &&
        req.headers.origin===undefined && req.headers['sec-fetch-site']==='same-origin';
      insist(localRead || req.headers.origin === origin,`],
    ["'; HttpOnly; SameSite=Strict; Max-Age=' + seconds","'; HttpOnly; SameSite=Strict; Max-Age=' + seconds + (origin.startsWith('https://') ? '; Secure' : '')"]
  ]);
  const src='dashboard/src/';
  if(fs.existsSync(src+'Components/noteReader.js'))patch(src+'Components/noteReader.js',[
    ["const path='/exitlytics-pdf/';","const path=(process.env.PUBLIC_URL || '') + '/exitlytics-pdf/';"]
  ]);
  patch(src+'utils/accountApi.js',[
    ["const endpoint = 'http://'","const endpoint = process.env.NODE_ENV === 'production' ? '/api/account/' : 'http://'"],
    ['Account API missing. Restart the updated backend on port 3002.','Account service unavailable. Check the server and try again.'],
    ['Cannot reach accounts. Start the backend on port 3002 and use http://localhost:3001.','Cannot reach accounts. Check your connection and retry.']
  ]);
  for(const name of ['marketApi','historyApi'])patch(src+'utils/'+name+'.js',[
    ['const BASE_URL = (process.env.',"const BASE_URL = process.env.NODE_ENV === 'production' ? '' : (process.env."]
  ]);
  patch(src+'Components/navbar.js',[["const LANDING_URL = 'http://localhost:3000/';","const LANDING_URL = process.env.NODE_ENV === 'production' ? '/' : 'http://localhost:3000/';"]]);
  patch(src+'Components/accountAccess.js',[['href="http://localhost:3000/"',`href={process.env.NODE_ENV === 'production' ? '/' : 'http://localhost:3000/'}`]]);
  patch('frontend/src/LandingPage/shared.js',[["const DASHBOARD = 'http://localhost:3001/';","const DASHBOARD = process.env.NODE_ENV === 'production' ? '/dashboard/' : 'http://localhost:3001/';"]]);
}
try{prepare();install()}catch(e){console.error(e.message);process.exitCode=1}
