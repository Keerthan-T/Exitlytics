'use strict';
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const manifest=require('./abc-manifest.json');
function git(...args){return execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024})}
const flags=process.argv.slice(2);
if(flags.some(f=>f!=='--archive'))throw Error('Supported option: --archive');
if(fs.realpathSync(git('rev-parse','--show-toplevel').trim())!==fs.realpathSync(process.cwd()))throw Error('Run at repository root.');
const tracked=git('ls-files','-z').split('\0').filter(Boolean);
let problems=0;
for(const p of tracked){
  if(/(^|\/)(\.env(\..*)?|client_secret.*\.json|credentials\.json|.*\.(pem|key|xlsx))$/i.test(p)&&!/[.](sample|example)$/.test(p)){
    console.warn('Review tracked private file:',p);problems++;continue;
  }
  if(!/\.(js|jsx|mjs|cjs|json|ts|tsx|py|md|txt|html|ya?ml)$/i.test(p)||!fs.existsSync(p))continue;
  const stat=fs.lstatSync(p);
  if(!stat.isFile()||stat.size>2e6)continue;
  if(/mongodb(?:\+srv)?:\/\/[^\s/@]+:[^\s/@]+@|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|GOCSPX-[\w-]{15,}/.test(fs.readFileSync(p,'utf8'))){
    console.warn('Review possible credential in',p);problems++;
  }
}
console.log('Tracked working-tree findings:',problems,'(heuristic only, excludes Git history)');
if(problems)process.exitCode=1;
const dest=path.resolve('..','Exitlytics-backups','installers-'+Date.now());
function list(base,prefix=''){
  const entries=fs.readdirSync(path.join(base,prefix),{withFileTypes:true});
  return entries.flatMap(e=>{
    const p=prefix+e.name;
    if(e.isSymbolicLink()||(!e.isFile()&&!e.isDirectory()))throw Error('Unusual entry');
    return e.isDirectory()?list(base,p+'/'):[p];
  });
}
for(const [name,files] of Object.entries(manifest)){
  if(!/^Exitlytics_(Notes|Import|Gmail|Polish)$/.test(name)||!fs.existsSync(name))continue;
  let ok=false;
  try{
    if(!fs.lstatSync(name).isDirectory())throw Error();
    const actual=list(name);
    ok=actual.length===Object.keys(files).length && actual.every(p=>{
      if(!Object.hasOwn(files,p))return false;
      if(/^(backend|dashboard|frontend)\//.test(p)&&!fs.existsSync(p))return false;
      const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(name,p),'utf8').replace(/\r\n/g,'\n')).digest('hex');
      return digest===files[p];
    });
    if(name==='Exitlytics_Polish'&&!fs.existsSync('scripts/exitlytics-dev.cjs'))ok=false;
    if(git('diff','--cached','--name-only','--',name).trim())ok=false;
  }catch{ok=false}
  if(!ok){console.log('Keep for manual review:',name);continue}
  if(!flags.includes('--archive')){console.log('Eligible for archive:',name);continue}
  fs.mkdirSync(dest,{recursive:true});
  try {fs.renameSync(name,path.join(dest,name));console.log('Archived',name,'under',dest)}
  catch(e){console.warn('Kept',name,'because moving failed:',e.code);process.exitCode=1}
}
console.log('No files staged or committed. Review git status --short.');
