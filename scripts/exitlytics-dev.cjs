'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {setTimeout: sleep} = require('node:timers/promises');
const root = path.resolve(__dirname,'..');
const origin = 'http://localhost:3001';
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill();
  const grace = setTimeout(()=>{for (const child of children) child.kill('SIGKILL')},4000);
  grace.unref();
}
for(const sig of ['SIGINT','SIGTERM']) process.once(sig,()=>stop(0));
function launch(name, port, entry) {
  if(stopping) return;
  console.log('Starting',name,'on',port);
  const env = {...process.env,PORT:String(port)};
  if(name==='backend') env.DASHBOARD_ORIGIN=origin;
  else Object.assign(env,{BROWSER:'none',HOST:'localhost',HTTPS:'false',WDS_SOCKET_PORT:String(port)});
  const child=spawn(process.execPath,[entry],{cwd:path.join(root,name),env,stdio:['pipe','inherit','inherit']});
  children.add(child);
  child.once('error',err=>{console.error(name,err.code);stop(1)});
  child.once('close',code=>{
    children.delete(child);
    if(!stopping){console.error(name,'stopped',code,'Shutting down the other services.');stop(1)}
  });
}
function checkPort(port){
  return new Promise((resolve,reject)=>{
    const server=net.createServer();
    server.once('error',err=>reject(Error('Port '+port+' unavailable ('+err.code+'). Stop the previous server and retry.')));
    server.listen(port,()=>server.close(resolve));
  });
}
async function main(){
  if(+process.versions.node.split('.')[0]<18)throw Error('Use Node 18 or newer.');
  const entries={};
  for (const name of ['backend','dashboard','frontend']){
    const dir=path.join(root,name);
    const resolve=id=>require.resolve(id,{paths:[dir]});
    try{
      if(name==='backend'){
        for(const id of ['dotenv','express','cors','mongoose'])resolve(id);
        const file=path.join(dir,'.env');
        const cfg=fs.existsSync(file)?require(resolve('dotenv')).parse(fs.readFileSync(file)):{};
        if(!(process.env.MONGODB_URI||cfg.MONGODB_URI))throw Error('Set MONGODB_URI in backend/.env.');
        if(process.env.MONGODB_URI && cfg.MONGODB_URI && process.env.MONGODB_URI!==cfg.MONGODB_URI)
          throw Error('MONGODB_URI differs between your shell and backend/.env. Resolve this before starting.');
        if((cfg.PORT && cfg.PORT!=='3002')||(cfg.DASHBOARD_ORIGIN && cfg.DASHBOARD_ORIGIN.replace(/\/+$/,'')!==origin))
          throw Error('Check backend/.env. Use PORT=3002 and DASHBOARD_ORIGIN='+origin);
        entries.backend=resolve(path.join(dir,'index.js'));
      }else entries[name]=resolve('react-scripts/scripts/start.js');
    }catch(err){
      if(err.code==='MODULE_NOT_FOUND') throw Error('Missing files or dependencies in '+name+'. Run npm install inside that folder.');
      throw err;
    }
  }
  for(const port of [3000,3001,3002]) await checkPort(port);
  console.log('Local configuration, required modules and ports checked. MongoDB has not been contacted yet.');
  if(process.argv.includes('--check'))return;
  launch('backend',3002,entries.backend);
  const base='http://127.0.0.1:3002/api/';
  const until=Date.now()+45000;
  while(!stopping && Date.now()<until){
    await sleep(350);
    let health;
    try{health=await fetch(base+'health',{signal:AbortSignal.timeout(1800)})}catch{continue}
    if(!health.ok || (await health.json()).accounts!==true)continue;
    const r=await fetch(base+'account/session',{headers:{Origin:origin,'X-Exitlytics':'dashboard'},signal:AbortSignal.timeout(5000)});
    if(!r.ok || r.headers.get('access-control-allow-origin')!==origin || (await r.json()).user!==null)
      throw Error('Account session check failed (HTTP '+r.status+'). Check DASHBOARD_ORIGIN and the account API.');
    launch('dashboard',3001,entries.dashboard);
    launch('frontend',3000,entries.frontend);
    console.log('After compilation open http://localhost:3000 or '+origin+'. Ctrl+C stops this run.');
    return;
  }
  if(!stopping)throw Error('Backend did not become ready within 45 seconds. Review the backend messages.');
}
main().catch(err=>{console.error(err.message);stop(1)});
