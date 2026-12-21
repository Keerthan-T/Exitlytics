'use strict';
const fs=require('node:fs'), path=require('node:path');
function settings(env){
  let url;
  try{url=new URL(env.PUBLIC_ORIGIN)}catch{throw Error('Set PUBLIC_ORIGIN to your public HTTPS origin.')}
  if(url.protocol!=='https:' || url.origin!==env.PUBLIC_ORIGIN)
    throw Error('PUBLIC_ORIGIN must be an HTTPS origin without a path or trailing slash.');
  const port=Number(env.PORT||8080);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
  return {origin:url.origin,port};
}
function mount(app,express,base=path.resolve(__dirname,'..')){
  const options={index:'index.html',redirect:false,dotfiles:'ignore'};
  for(const name of ['dashboard','frontend']){
    const dir=path.join(base,name,'build');
    if(!fs.existsSync(path.join(dir,'index.html')))throw Error('Missing build for '+name);
  }
  app.use((req,res,next)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','same-origin');
    next();
  });
  app.use('/api',(_req,res)=>res.status(404).json({error:'Unknown API route'}));
  app.get(/^\/dashboard$/, (req,res)=>res.redirect(302,'/dashboard/'+req.originalUrl.slice('/dashboard'.length)));
  app.use('/dashboard',express.static(path.join(base,'dashboard/build'),options),(_req,res)=>res.sendStatus(404));
  app.use(express.static(path.join(base,'frontend/build'),options));
}
module.exports={settings,mount};
