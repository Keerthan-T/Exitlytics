const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compare,mapTrade}=require('../accounts/ledger');
const trade={symbol:'EXAMPLE',type:'SELL',date:'2026-11-18',qty:10,totalValue:2500,exchange:'NSE'};
test('62 existing executions plus six new, then an identical import',()=>{
  const orders=Array.from({length:68},(_,i)=>({...trade,tradeId:String(i+1)}));
  const prior=orders.slice(0,62).map(mapTrade);
  const preview=compare(prior,orders);
  assert.equal(preview.additions.length,6);
  assert.equal(preview.skipped,62);
  assert.equal(compare(prior.concat(preview.additions),orders.reverse()).additions.length,0);
});
test('One order with identical split fills keeps its occurrence count',()=>{
  const fill={...trade,orderId:'single-order'};
  const initial=compare([],[fill,fill]);
  assert.equal(initial.additions.length,2);
  assert.equal(compare(initial.additions,[fill,fill,fill]).additions.length,1);
});
test('Conflicting stable fill IDs never silently replace existing trades',()=>{
  const fill={...trade,tradeId:'x'};
  const changed={...fill,totalValue:22};
  const result=compare([mapTrade(fill)],[changed]);
  assert.equal(result.conflicts.length,1);
  assert.equal(result.additions.length,0);
});
