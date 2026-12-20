'use strict';
const config=require('dotenv').config({path:require('node:path').join(__dirname,'.env')}).parsed||{};
const express=require('express');
const cors=require('cors');
const {connect}=require('./accounts/models');
const {createAccountApi}=require('./accounts/accountApi');
const marketRoutes=require('./routes/marketRoutes');
const port=Number(config.PORT||process.env.PORT||3002);
const origin=(config.DASHBOARD_ORIGIN||process.env.DASHBOARD_ORIGIN||'http://localhost:3001').trim().replace(/\/+$/,'');
async function start(){
  if(!/^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/.test(origin))throw Error('Invalid origin');
  const models=await connect(process.env.MONGODB_URI);
  const app=express();
  app.disable('x-powered-by');
  app.use(createAccountApi({models,origin}));
  app.use((req,res,next)=>req.headers.origin && req.headers.origin!==origin?
    res.status(403).json({error:'Origin not allowed'}):next());
  app.use(cors({origin}));
  app.use(express.json({limit:'128kb'}));
  app.get('/api/health',(req,res)=>{
    const ready=models.db.readyState===1;
    res.status(ready?200:503).json({status:ready?'ok':'offline',accounts:ready,database:'MongoDB',provider:'Yahoo Finance',priceType:'daily_close',tokenRequired:false});
  });
  app.use('/api/market',marketRoutes);
  app.use((err,req,res,next)=>res.status([400,413].includes(err.status)?err.status:500).json({error:'Invalid market request or server error.'}));
  const server=require('node:http').createServer(app);
  server.once('error',async err=>{
    console.error('Backend could not start on port',port,err.code);
    await models.db.close(); process.exitCode=1;
  });
  server.listen(port,'127.0.0.1',async()=>{
    const url='http://127.0.0.1:'+port;
    try{
      const probe=await fetch(url+'/api/account/login',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-exitlytics'}});
      const response=await fetch(url+'/api/account/session',{headers:{Origin:origin,'X-Exitlytics':'dashboard'}});
      if(probe.status!==204||response.status!==200||response.headers.get('access-control-allow-origin')!==origin||(await response.json()).user!==null)throw Error();
      console.log('Exitlytics ready',url,'| MongoDB connected | Accounts OK for',origin);
    }catch{console.error('Session check failed. Check backend/.env.');}
  });
}
start().catch(err=>{
 console.error('Startup failed',err.name,err.code||'', 'Check MONGODB_URI, Atlas network access, database user and replica set. Dashboard origin must be http://localhost:3001.');
 process.exitCode=1;
});
