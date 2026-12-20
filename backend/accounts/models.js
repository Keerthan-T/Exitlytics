'use strict';
const mongoose = require('mongoose');
const { Schema } = mongoose;
const str = {type:String, required:true};

function models(db) {
  function register(name, fields, indexes = []) {
    const schema = new Schema({_id: str, ...fields}, { versionKey:false, strict:'throw' });
    for (const [keys, options] of indexes) schema.index(keys, options);
    return db.model(name, schema);
  }
  const User = register('User', {
    email:{...str,unique:true}, name:str, salt:str, passwordKey:str, activeReport:String
  });
  const Session = register('Session', {owner:str,scope:str,expires:Date},
    [[{expires:1},{expireAfterSeconds:0}]]);
  const Report = register('Report', {
    owner:str,name:str,kind:str,saved:Number,fingerprint:str,csv:String,revision:Number
  },[[{owner:1,fingerprint:1},{unique:true}]]);
  const Annotation = register('Annotation',{owner:str,report:str,kind:str,item:str,value:str},
    [[{owner:1,report:1},{}]]);
  const Trade = register('Trade', {
    owner:str,report:str,batch:str,seq:Number,symbol:str,side:str,qty:Number,value:Number,
    date:String,identity:str,signature:str,raw:str
  },[[{owner:1,report:1,seq:1},{unique:true}],[{report:1,batch:1},{}]]);
  const Batch = register('ImportBatch', {
    owner:str,report:str,name:str,saved:Number,added:Number,skipped:Number,revision:Number,undone:Number
  },[[{owner:1,report:1,revision:-1},{}]]);
  const Cache = register('MarketCache',{owner:str,kind:str,data:str},[[{owner:1,kind:1},{unique:true}]]);
  return {User,Session,Report,Annotation,Trade,Batch,Cache};
}

async function connect(uri, dbName='exitlytics') {
  if (!uri) throw Error('Set MONGODB_URI in backend/.env');
  const db = await mongoose.createConnection(uri,{dbName,serverSelectionTimeoutMS:10000}).asPromise();
  try {
    const info=await db.db.admin().command({hello:1});
    if (!info.setName && info.msg!=='isdbgrid') throw Error('Use Atlas or a MongoDB replica set.');
    const tables=models(db);
    for (const model of Object.values(tables)) await model.init();
    return {db,...tables};
  } catch (err) { await db.close(); throw err; }
}
module.exports={connect};
