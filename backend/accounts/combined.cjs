'use strict';
// Read each report in one session. No activeReport writes or cross-report deduplication.
module.exports = async function combined(models,store,owner,ids,tx) {
  function requireThat(ok,message) {
    if(!ok) throw Object.assign(new Error(message),{publicStatus:400});
  }
  requireThat(Array.isArray(ids) && ids.length>=2 && ids.length<=30 &&
    ids.every(id=>typeof id==='string' && id.length>0 && id.length<=64) &&
    new Set(ids).size===ids.length,'Select two or more distinct portfolios.');
  const books=[];
  let remaining=100000;
  for(const id of ids) {
    const report=await store.owned(owner,id,tx);
    requireThat(report.kind==='groww','Select Groww portfolios only.');
    const filter={owner,report:id};
    const rows=await models.Trade.find(filter).select('raw').sort({seq:1}).limit(remaining+1).session(tx).lean();
    requireThat(rows.length<=remaining,'Select fewer portfolios. Maximum 100,000 executions per view.');
    remaining-=rows.length;
    const overrides=Object.create(null);
    const annotations=await models.Annotation.find({...filter,kind:'classify'}).select('item value').session(tx).lean();
    for(const a of annotations) overrides[a.item]=a.value;
    const orders=rows.map(row=>{
      const {symbol,type,qty,totalValue,date,isin,exchange,name}=JSON.parse(row.raw);
      return {symbol,type,price:Number(totalValue)/Number(qty),qty:Number(qty),totalValue:Number(totalValue),date,isin,exchange,name};
    });
    books.push({id,name:report.name,orders,overrides});
  }
  return {books};
};
