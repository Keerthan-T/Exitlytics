const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const express=require('express');
const {settings,mount}=require('../production.cjs');
const {createAccountApi}=require('../accounts/accountApi');
const origin='https://example.test';
test('Requires an exact HTTPS origin and valid port',()=>{
  for(const value of [undefined,'http://example.test',origin+'/dashboard','*',origin+'/'])assert.throws(()=>settings({PUBLIC_ORIGIN:value}));
  assert.throws(()=>settings({PUBLIC_ORIGIN:origin,PORT:70000}));
  assert.equal(settings({PUBLIC_ORIGIN:origin,PORT:'9000'}).port,9000);
});
async function serve(t,app){
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  t.after(()=>server.close());
  return 'http://127.0.0.1:'+server.address().port;
}
test('Landing, sign-in redirect, dashboard and unknown APIs stay separate',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'exitlytics-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const name of ['frontend','dashboard']){
    const build=path.join(dir,name,'build');fs.mkdirSync(build,{recursive:true});
    fs.writeFileSync(path.join(build,'index.html'),name);
  }
  const app=express();mount(app,express,dir);const url=await serve(t,app);
  assert.equal(await (await fetch(url)).text(),'frontend');
  const r=await fetch(url+'/dashboard?auth=login');
  assert.equal(r.url,url+'/dashboard/?auth=login');
  assert.equal(await r.text(),'dashboard');
  assert.equal((await fetch(url+'/api/missing')).status,404);
});
test('Same-origin reads work and foreign or missing write origins are rejected',async t=>{
  const app=express();
  const Session={findOne:()=>({lean:()=>({scope:'fixture'})}),deleteOne:async()=>{}};
  app.use(createAccountApi({models:{Session},origin}));
  const url=(await serve(t,app))+'/api/account/';
  const headers={'X-Exitlytics':'dashboard','Sec-Fetch-Site':'same-origin'};
  assert.equal((await fetch(url+'session',{headers})).status,200);
  assert.equal((await fetch(url+'session',{headers:{...headers,Origin:'https://foreign.test'}})).status,403);
  assert.equal((await fetch(url+'session',{headers:{'X-Exitlytics':'dashboard'}})).status,403);
  const post={method:'POST',body:'{}',headers:{...headers,'Content-Type':'application/json','X-Exitlytics-Session':'fixture',Cookie:'exitlytics_session=fixture'}};
  assert.equal((await fetch(url+'logout',post)).status,403);
  post.headers.Origin=origin;
  const r=await fetch(url+'logout',post);
  assert.equal(r.status,200);
  for(const part of ['Secure','HttpOnly','SameSite=Strict','Max-Age=0'])assert.ok(r.headers.get('set-cookie').includes(part));
});
test('Dashboard worker and styles are served under the dashboard prefix',async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'exitlytics-worker-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  for(const file of ['frontend/build/index.html','dashboard/build/index.html','dashboard/build/exitlytics-pdf/pdf.worker.min.mjs','dashboard/build/static/css/main.css']){
    const target=path.join(base,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,file);
  }
  const app=express();mount(app,express,base);const url=await serve(t,app);
  for(const file of ['exitlytics-pdf/pdf.worker.min.mjs','static/css/main.css']){
    assert.equal(await (await fetch(url+'/dashboard/'+file)).text(),'dashboard/build/'+file);
    assert.equal((await fetch(url+'/'+file)).status,404);
  }
});
