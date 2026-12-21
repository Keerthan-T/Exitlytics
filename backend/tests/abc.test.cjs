'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createAccountApi}=require('../accounts/accountApi');
const {ledger}=require('../accounts/ledger');
const origin='http://localhost:3001';
async function api(t){
  const user={scope:'s',owner:'a',expires:new Date(10000)};
  let now=100;
  const models={
    Session:{
      findOne:q=>({lean:()=>q.expires?.$gt instanceof Date && user.expires>q.expires.$gt?user:null}),
      exists:()=>({session:()=>true})
    },
    db:{transaction:callback=>callback({})}
  };
  const server=http.createServer(createAccountApi({models,origin,clock:()=>now}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const call=async (action,body,headers={})=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/account/'+action,{
      method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      headers:{Origin:origin,'Content-Type':'application/json','X-Exitlytics':'dashboard','X-Exitlytics-Session':'s',Cookie:'exitlytics_session=fixture',...headers}});
    await r.text();return r.status;
  };
  return {call,expire:()=>{now=10000}};
}
test('Session boundary and changed session scope',async t=>{
  const {call,expire}=await api(t);
  assert.equal(await call('identity'),200);
  assert.equal(await call('identity',null,{'X-Exitlytics-Session':'other'}),401);
  expire();assert.equal(await call('identity'),401);
});
test('Account origin and dashboard header are required',async t=>{
  const {call}=await api(t);
  assert.equal(await call('identity',null,{Origin:'https://example.org'}),403);
  assert.equal(await call('identity',null,{'X-Exitlytics':''}),403);
});
test('Portfolio lookup is scoped to its owner',async()=>{
  const report={owner:'a',_id:'one'};
  const store=ledger({Report:{findOne:q=>({session:()=>({lean:()=>Object.entries(q).every(([k,v])=>report[k]===v)?report:null})})}});
  assert.equal(await store.owned('a','one',{}),report);
  await assert.rejects(store.owned('b','one',{}),{publicStatus:404});
});
test('Invalid workbook rows never reach the ledger',async t=>{
  const {call}=await api(t);
  const row={symbol:'TEST',type:'BUY',qty:1,totalValue:50};
  for(const bad of [{qty:true},{qty:0},{qty:1.2},{totalValue:false},{totalValue:true},{symbol:''},{type:'UNKNOWN'}]){
    assert.equal(await call('preview',{report:{name:'bad.xlsx',type:'groww',orders:[{...row,...bad}]}}),400);
  }
});
test('Provider outage and missing market prices reject the refresh',async t=>{
  const path=require('node:path');
  const js=require('node:fs').readFileSync(path.join(__dirname,'../../dashboard/src/utils/marketApi.js'),'utf8');
  const {fetchMarketPrices}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const trades=[{symbol:'TEST',exchange:'NSE'}];
  const original=global.fetch;t.after(()=>{global.fetch=original});
  global.fetch=async()=>new Response('{}',{status:503});
  await assert.rejects(fetchMarketPrices(trades),/503/);
  global.fetch=async()=>Response.json({source:'Yahoo Finance',priceType:'daily_close',prices:{},quotes:{},fetchedAt:new Date().toISOString()});
  await assert.rejects(fetchMarketPrices(trades),/no usable prices/i);
});
