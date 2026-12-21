'use strict';
const { randomUUID, createHash } = require('node:crypto');
const hash = s => createHash('sha256').update(s).digest('hex');
function check(ok, message, status=409) {
  if (!ok) throw Object.assign(new Error(message),{publicStatus:status});
}
function csvOrders(data) {
  return data.broker.trim().split('\n').slice(1).flatMap(line=>{
    const [symbol,name,quantity,buy,sell,buyDate,sellDate]=line.split(',').map(x=>x.trim());
    if(!symbol) return [];
    return ['BUY','SELL'].map((type,i)=>({symbol:symbol.toUpperCase(),name,type,qty:Number(quantity),
      totalValue:Number(quantity)*Number(i?sell:buy),date:i?sellDate:buyDate}));
  });
}
const upper = v=>String(v??'').trim().toUpperCase();
function mapTrade(order) {
  const symbol=upper(order.symbol),side=order.type,qty=Number(order.qty),value=Number(order.totalValue);
  const date=String(order.date??'');
  const when=typeof order.date==='number'?order.date:Date.parse(date);
  const fields=[symbol,upper(order.exchange),upper(order.isin),side,Number.isFinite(when)?when:date,qty,value];
  const signature=hash(JSON.stringify(fields));
  const fill=order.tradeId || order.exchangeTradeId || order.groww_trade_id;
  const identity=fill?'fill:'+hash(JSON.stringify([upper(order.exchange),Number.isFinite(when)?new Date(when).toISOString().slice(0,10):date,String(fill)]))
    :'row:'+hash(JSON.stringify([signature,String(order.orderId??'')]));
  return {symbol,side,qty,value,date,identity,signature,raw:JSON.stringify(order)};
}

// A workbook can combine several fills. Compare the entire day and side across
// sources. Anything ambiguous stays out of the ledger until manually reconciled.
function crossSource(previous,orders) {
  const saved=previous.filter(r=>r.raw).map(r=>JSON.parse(r.raw));
  if(!orders.some(o=>o.source==='groww-cn')&&!saved.some(o=>o.source==='groww-cn'))return new Map();
  const key=(o,s)=>{
    const t=new Date(o.date).getTime();
    const day=Number.isFinite(t)?new Date(t+19800000).toISOString().slice(0,10):'unknown';
    return day+'|'+o.type+'|'+s;
  };
  const keys=o=>[key(o,'S'+upper(o.symbol)),...(o.isin?[key(o,'I'+upper(o.isin))]:[])];
  const index=new Map(), incoming=new Map(),result=new Map();
  for(const o of saved)for(const k of keys(o)){
    if(!index.has(k))index.set(k,[]);
    index.get(k).push(o);
  }
  for(const o of orders){
    const k=keys(o)[0];
    if(!incoming.has(k))incoming.set(k,[]);
    incoming.get(k).push(o);
  }
  for(const group of incoming.values()){
    const prior=[...new Set(keys(group[0]).flatMap(k=>index.get(k)||[]))];
    if(!prior.length || !prior.some(o=>(o.source==='groww-cn')!==(group[0].source==='groww-cn')))continue;
    const sum=(list,field)=>list.reduce((s,o)=>s+Number(o[field]),0);
    const isins=new Set([...prior,...group].map(o=>upper(o.isin)).filter(Boolean));
    const symbols=new Set([...prior,...group].map(o=>upper(o.symbol)));
    const same=isins.size<=1 && symbols.size===1 && sum(group,'qty')===sum(prior,'qty') &&
      Math.round(sum(group,'totalValue')*100)===Math.round(sum(prior,'totalValue')*100);
    for(const o of group)result.set(o,same?'Duplicate':'Conflict');
  }
  return result;
}

// Each row without a fill ID consumes one matching occurrence. Never collapse split fills by order ID.
function compare(previous,orders) {
  const saved=new Map(), seen=new Map(), additions=[], conflicts=[], review=[];
  const cross=crossSource(previous,orders);
  let skipped=0;
  for(const row of previous) {
    const record=saved.get(row.identity)||{count:0,signature:row.signature};
    record.count++; saved.set(row.identity,record);
  }
  for(const order of orders) {
    const row=mapTrade(order), prior=saved.get(row.identity);
    const stable=row.identity.startsWith('fill:');
    const dup=seen.get(row.identity);
    let status='New';
    if(cross.has(order)){
      status=cross.get(order);
      if(status==='Duplicate')skipped++; else conflicts.push(row.symbol);
    } else if (stable && (dup || prior)) {
      if ((dup || prior.signature)!==row.signature) {status='Conflict'; conflicts.push(row.symbol);}
      else {skipped++;status='Duplicate';}
    } else if (prior && prior.count>0) { prior.count--;skipped++;status='Duplicate'; }
    else additions.push(row);
    seen.set(row.identity,row.signature);
    review.push({status,symbol:row.symbol,side:row.side,qty:row.qty,value:row.value,date:row.date});
  }
  return {additions,skipped,conflicts,review};
}

function ledger(models) {
  const {User,Report,Trade,Batch,Annotation,Cache}=models;
  async function owned(owner,id,session) {
    check(typeof id==='string' && id.length<=64,'Choose a report.',400);
    const doc=await Report.findOne({_id:id,owner}).session(session).lean();
    check(doc,'Saved report not found.',404);return doc;
  }
  async function workspace(owner,session) {
    const person=await User.findById(owner).session(session).lean();
    const list=await Report.find({owner}).select('name kind saved').sort({saved:-1}).session(session).lean();
    const reports=list.map(({_id,name,kind,saved})=>({id:_id,name,kind,saved}));
    const cache={};
    for (const c of await Cache.find({owner}).session(session).lean()) cache[c.kind]=c.data;
    let report=null;
    if (person.activeReport) {
      const id=person.activeReport, filter={owner,report:id};
      const saved=await owned(owner,id,session);
      const data=saved.kind==='csv'?JSON.parse(saved.csv):{type:'groww',name:saved.name,
        orders:(await Trade.find(filter).select('raw').sort({seq:1}).session(session).lean()).map(t=>JSON.parse(t.raw))};
      const notes=Object.create(null), overrides=Object.create(null);
      for(const a of await Annotation.find(filter).session(session).lean()) (a.kind==='note'?notes:overrides)[a.item]=a.value;
      const batches=await Batch.find(filter).sort({revision:-1}).session(session).lean();
      report={id,data,notes,overrides,batches,revision:saved.revision};
    }
    return {user:{name:person.name,email:person.email},reports,report,cache};
  }
  async function availableName(owner,name,session,except) {
    const list=await Report.find({owner,kind:'groww'}).select('name').session(session).lean();
    check(!list.some(r=>r._id!==except && r.name.trim().toLowerCase()===name.toLowerCase()),
      'That portfolio already exists. Choose Update existing portfolio or a different name.');
  }
  async function ingest(owner,data,target,session,now,options={}) {
    const fingerprint=hash(JSON.stringify(data));
    if(data.portfolioName) await availableName(owner,data.portfolioName,session);
    const saved=target?await owned(owner,target,session):await Report.findOne({owner,fingerprint}).session(session).lean();
    if(data.portfolioName && saved) check(false,'This workbook was already imported into '+saved.name+'. Choose Update existing portfolio.');
    if(target) check(saved.kind==='groww' && data.type==='groww','Only Groww workbooks can be merged.');
    const id=saved?._id||options.id||randomUUID();
    const filter={owner,report:id};
    const previous=saved?await Trade.find(filter).select('identity signature raw').sort({seq:1}).session(session).lean():[];
    const orders=data.type==='csv'?csvOrders(data):data.orders;
    const plan=compare(previous,orders);
    if(options.migrating) {
      // Keep even identical historical fills in their original order.
      plan.additions=orders.map(mapTrade);plan.skipped=0;plan.conflicts=[];
    }
    const token=hash(JSON.stringify([owner,saved?._id,saved?.revision,saved?.name,fingerprint,target]));
    if(options.preview) return {token,before:previous.length,added:plan.additions.length,skipped:plan.skipped,
      conflicts:plan.conflicts.length,review:plan.review,existing:saved?.name};
    if(options.token || target) check(options.token===token,'Report changed. Preview again.');
    check(!plan.conflicts.length,'Conflicting trade IDs or daily totals. Check the source file before importing.');
    if(saved && (!target || !plan.additions.length))return id;
    check(previous.length+plan.additions.length<=100000,'Maximum 100,000 executions per report.');
    const rev=(saved?.revision||0)+1;
    if(!saved){
      check(options.migrating || await Report.countDocuments({owner}).session(session)<30,'Maximum 30 saved reports.');
      await new Report({_id:id,owner,kind:data.type,name:data.portfolioName||data.name,fingerprint,
        saved:now,revision:rev,csv:data.type==='csv'?JSON.stringify(data):undefined}).save({session});
    } else await Report.updateOne({_id:id,owner},{$set:{revision:rev,saved:now}},{session});
    const batch=randomUUID();
    await new Batch({_id:batch,...filter,name:data.name,saved:now,revision:rev,
      added:plan.additions.length,skipped:plan.skipped}).save({session});
    for(let start=0;start<plan.additions.length;start+=1000){
      const docs=plan.additions.slice(start,start+1000).map((row,i)=>({
        _id:randomUUID(),...filter,batch,...row,seq:previous.length+start+i
      }));
      await Trade.insertMany(docs,{session,ordered:true});
    }
    return id;
  }
  async function annotate(owner,report,kind,item,value,session) {
    const key={_id:hash(JSON.stringify([owner,report,kind,item])),owner,report,kind,item};
    if(kind==='note'?!value.trim():value==='auto') await Annotation.deleteOne(key,{session});
    else await Annotation.updateOne(key,{$set:{value}},{upsert:true,session});
  }
  async function change(owner,action,body,session,now){
    const id=body.reportId;
    const doc=await owned(owner,id,session);
    const filter={owner,report:id};
    if(action==='rename'){
      const name=typeof body.name==='string'?body.name.trim():'';
      check(doc.kind==='groww' && name && name.length<=64,'Use a portfolio name of 1–64 characters.',400);
      await availableName(owner,name,session,id);
      await Report.updateOne({_id:id,owner},{$set:{name}},{session});
      return;
    }
    if (action==='delete') {
      for(const model of [Trade,Batch,Annotation])await model.deleteMany(filter,{session});
      await Report.deleteOne({owner,_id:id},{session});
      await User.updateOne({_id:owner,activeReport:id},{$set:{activeReport:null}},{session});
      return;
    }
    if(action==='undo'){
      const last=await Batch.findOne({...filter,undone:null}).sort({revision:-1}).session(session).lean();
      check(last && last.revision>1 && last._id===body.batch,'Only the latest merge can be undone.');
      await Trade.deleteMany({...filter,batch:last._id},{session});
      await Batch.updateOne({_id:last._id},{$set:{undone:now}},{session});
      await Report.updateOne({_id:id,owner},{$inc:{revision:1},$set:{saved:now}},{session});
    }
    await User.updateOne({_id:owner},{$set:{activeReport:id}},{session});
  }
  return {workspace,ingest,owned,change,annotate};
}
module.exports={ledger,compare,mapTrade,hash};
