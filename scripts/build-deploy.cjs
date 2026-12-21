const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
for(const name of ['frontend','dashboard']){
  const cwd=path.resolve(__dirname,'..',name);
  const env={...process.env,PUBLIC_URL:name==='frontend'?'/':'/dashboard',GENERATE_SOURCEMAP:'false'};
  const result=spawnSync(process.execPath,[process.env.npm_execpath,'run','build'],{cwd,env,stdio:'inherit'});
  if(result.status!==0)process.exit(result.status||1);
  const html=fs.readFileSync(path.join(cwd,'build/index.html'),'utf8');
  if(!html.includes((name==='dashboard'?'/dashboard':'')+'/static/js/'))throw Error('Unexpected asset path for '+name);
}

require('./check-assets.cjs');
