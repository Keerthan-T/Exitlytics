// Optional one-time importer. The regular backend never loads SQLite.
'use strict';
const {DatabaseSync}=require('node:sqlite');
const {join}=require('node:path');
const {homedir}=require('node:os');
const {connect}=require('./accounts/models');
const {ledger,hash}=require('./accounts/ledger');
const {validateReport}=require('./accounts/accountApi');
require('dotenv').config({path:join(__dirname,'.env')});

async function migrate(file,models,apply=false) {
  const old=new DatabaseSync(file,{readOnly:true});
  try {
    const users=old.prepare('SELECT * FROM users').all();
    const reports=old.prepare('SELECT * FROM reports WHERE user_id=?');
    const entries=old.prepare('SELECT * FROM annotations WHERE report_id=?');
    const totals={users:0,reports:0,annotations:0,skipped:0};
    const store=ledger(models);
    for(const user of users){
      const owner=hash('legacy:'+user.id+':'+user.email);
      const matching=await models.User.findOne({email:user.email}).lean();
      if(matching?._id===owner){totals.skipped++;continue;}
      if(matching)throw Error('An email is already registered in this database. No automatic account merge.');
      const rows=reports.all(user.id);
      for(const row of rows){
        validateReport(JSON.parse(row.payload));
        totals.annotations+=entries.all(row.id).length;
      }
      totals.users++;totals.reports+=rows.length;
      if(!apply)continue;
      await models.db.transaction(async tx=>{
        await new models.User({_id:owner,email:user.email,name:user.name,activeReport:user.active_report,
          salt:Buffer.from(user.salt).toString('hex'),passwordKey:Buffer.from(user.password_key).toString('hex')}).save({session:tx});
        for(const row of rows){
          const id=await store.ingest(owner,JSON.parse(row.payload),null,tx,row.saved,{id:row.id,migrating:true});
          if(id!==row.id) throw Error('Report identity mismatch');
          for(const item of entries.all(row.id))await store.annotate(owner,id,item.type,item.item,item.value,tx);
        }
      });
    }
    return totals;
  } finally {old.close();}
}
if(require.main===module)(async()=>{
  const file=join(homedir(),'.exitlytics','accounts.sqlite');
  const apply=process.argv.includes('--apply');
  const models=await connect(process.env.MONGODB_URI);
  try{
    const plan=await migrate(file,models,false);
    console.log('Migration preview',plan);
    if(apply)console.log('Migration complete',await migrate(file,models,true));
    else console.log('No accounts copied. Use --apply to copy to the configured exitlytics database.');
  }finally{await models.db.close();}
})().catch(e=>{console.error('Migration stopped.',e.name,e.code||'',e.message.startsWith('An email')?'Email already exists. Use a fresh database.':'Check the source file, Atlas access and report data.');process.exitCode=1;});
module.exports={migrate};
