'use strict';
const { ledger, hash } = require('./ledger');
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);
const id = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const passwordKey = (password, salt) => derive(password, salt, 64, {
  N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024
});
const COOKIE = 'exitlytics_session';
const PREFIX = '/api/account/';
const TTL = 12 * 60 * 60 * 1000;
function insist(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { publicStatus: status });
}
const text = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function validateReport(report) {
  insist(object(report) && text(report.name, 255), 400, 'A valid report name is required.');
  if (report.type === 'groww') {
    const orders = report.orders;
    insist(Array.isArray(orders) && orders.length && orders.length <= 50000, 400, 'Choose a report with 1 to 50,000 orders.');
    insist(orders.every(o => object(o) && text(o.symbol, 100) && ['BUY','SELL'].includes(o.type)
      && ['number','string'].includes(typeof o.qty) && ['number','string'].includes(typeof o.totalValue)
      && Number.isSafeInteger(Number(o.qty)) && Number(o.qty) > 0
      && Number.isFinite(Number(o.totalValue)) && Number(o.totalValue) > 0
      && Object.keys(o).every(key => !['__proto__','constructor','prototype'].includes(key))
      && Object.values(o).every(v => v === null || ['number','string','boolean'].includes(typeof v))),
    400, 'Check the symbol, quantity and value of each imported order.');
    return { type: 'groww', name: report.name, orders };
  }
  insist(report.type === 'csv' && text(report.broker, 6400000) && text(report.cmp, 6400000) &&
    text(report.cmpName, 255), 400, 'Provide both CSV files.');
  // Match the paired CSV parser in dashboard/src/app.js so saved data can reopen.
  const prices = new Map();
  for (const line of report.cmp.trim().split('\n').slice(1)) {
    const [symbol, price] = line.split(',').map(v => v.trim());
    if (symbol) prices.set(symbol.toUpperCase(), Number(price));
  }
  let rows = 0;
  for (const line of report.broker.trim().split('\n').slice(1)) {
    const [symbol, , qty, buy, sell] = line.split(',').map(v => v.trim());
    if (!symbol) continue;
    insist(Number.isSafeInteger(Number(qty)) && Number(qty) > 0 &&
      [Number(buy),Number(sell),prices.get(symbol.toUpperCase())].every(v => Number.isFinite(v) && v > 0),
      400, 'Check CSV quantities, prices and matching symbols.');
    rows++;
  }
  insist(rows > 0 && rows <= 50000, 400, 'Choose a CSV with 1 to 50,000 trades.');
  return { type:'csv', name: report.name, cmpName:report.cmpName, broker:report.broker, cmp:report.cmp };
}

async function readBody(req, limit) {
  insist(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), 415, 'JSON required.');
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size <= limit) chunks.push(part);
  }
  insist(size <= limit, 413, 'The upload is too large. Use a smaller report (8 MB maximum after parsing).');
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { insist(false, 400, 'Invalid JSON.'); }
  insist(object(data), 400, 'A JSON object is required.');
  return data;
}

function createAccountApi({ models, origin='http://localhost:3001', clock=Date.now }) {
  const {db,User,Session,Cache}=models;
  const store=ledger(models);
  const fakeSalt = randomBytes(16);
  const attempts = new Map();
  let deriving = 0;

  function throttle(key, limit) {
    const now = clock();
    for (const [k, record] of attempts) if (now >= record.until) attempts.delete(k);
    const record = attempts.get(key) || { count:0, until:now + 5 * 60 * 1000 };
    insist(record.count < limit, 429, 'Too many attempts. Try again in five minutes.');
    record.count += 1;
    attempts.set(key, record);
  }

  async function authenticate(body, registering, ip) {
    throttle('ip:' + ip, 40);
    const email = String(body.email || '').trim().toLowerCase();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const password = body.password;
    insist(email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Enter a valid email address.');
    insist(typeof password === 'string' && password.length <= 128 && password.length, 400, 'Enter your password (up to 128 characters).');
    if (registering) {
      insist(text(name, 64), 400, 'Enter your name (up to 64 characters).');
      insist(password.length >= 12, 400, 'Use at least 12 characters for your password.');
    }
    throttle('email:' + email, 8);
    insist(deriving < 2, 429, 'The server is busy. Try again shortly.');
    const user = await User.findOne({email}).lean();
    const salt = registering ? randomBytes(16) : user ? Buffer.from(user.salt,'hex') : fakeSalt;
    let key;
    deriving += 1;
    try { key = await passwordKey(password, salt); }
    finally { deriving -= 1; }
    let uid;
    if (registering) {
      uid=id();
      try {
        await User.create({_id:uid,email,name,salt:salt.toString('hex'),passwordKey:key.toString('hex')});
      } catch (err) {
        insist(err.code!==11000,409,'Could not create this account. Try signing in or use another email.');
        throw err;
      }
    } else {
      const match = timingSafeEqual(key, user ? Buffer.from(user.passwordKey,'hex') : Buffer.alloc(64));
      insist(user && match, 401, 'Incorrect email or password.');
      uid = user._id;
    }
    attempts.delete('email:' + email);
    return uid;
  }

  const state=async (auth,tx)=>({...await store.workspace(auth.owner,tx),scope:auth.scope,expires:+auth.expires});
  async function update(auth,path,body,tx) {
    const owner=auth.owner;
    if (path==='combined') return require('./combined.cjs')(models,store,owner,body.ids,tx);
    if (path==='preview' || path==='report') {
      const report=validateReport(body.report);
      if(report.type==='groww' && !body.mergeInto && body.report.portfolioName!==undefined){
        insist(text(body.report.portfolioName,64) && body.report.portfolioName.trim(),400,'Choose a portfolio name.');
        report.portfolioName=body.report.portfolioName.trim();
      }
      const result=await store.ingest(owner,report,body.mergeInto,tx,clock(),{preview:path==='preview',token:body.token});
      if(path==='preview') return result;
      await User.updateOne({_id:owner},{$set:{activeReport:result}},{session:tx});
    } else if (path==='demo') {
      await User.updateOne({_id:owner},{$set:{activeReport:null}},{session:tx});
    } else if(path==='cache'){
      const {kind,data}=body;
      insist(['quotes','history'].includes(kind) && text(data,6000000),400,'Invalid cache.');
      let value;
      try{value=JSON.parse(data);}catch{insist(false,400,'Invalid cache JSON.');}
      insist(value?.version===1 && (kind==='quotes'?object(value.entries):Array.isArray(value.entries)),400,'Invalid cache entries.');
      await Cache.updateOne({_id:hash(owner+kind),owner,kind},{$set:{data}},{session:tx,upsert:true});
      return {ok:true};
    } else if(path==='note'||path==='classify'){
      await store.owned(owner,body.reportId,tx);
      const note=path==='note';
        const { key, value } = body;
        insist(text(key, note ? 2048 : 150) && !['__proto__','constructor','prototype'].includes(key)
          && (note ? key.startsWith('exitlytics:journal:v1:') : /^(STOCK-|TRD-)/.test(key)),
          400, 'Invalid order or position.');
        insist(typeof value === 'string' && (note ? value.length <= 2000 : ['ipo','stock','auto'].includes(value)),
          400, 'Invalid note or classification.');
      await store.annotate(owner,body.reportId,path,key,value,tx);
      return {ok:true};
    } else await store.change(owner,path,body,tx,clock());
    return state(auth,tx);
  }

  async function handler(req, res, next) {
    if (!req.url.startsWith(PREFIX)) return next();
    const path = req.url.slice(PREFIX.length);
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Origin');
    try {
      const localRead = origin.startsWith('https://') && req.method==='GET' &&
        req.headers.origin===undefined && req.headers['sec-fetch-site']==='same-origin';
      insist(localRead || req.headers.origin === origin, 403, 'Use the configured dashboard origin.');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials','true');
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Exitlytics, X-Exitlytics-Session');
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      insist(req.headers['x-exitlytics'] === 'dashboard', 403, 'Dashboard header required.');
      const read = path === 'session' || path === 'identity';
      insist(req.method === (read ? 'GET' : 'POST'), 405, 'Unsupported method.');
      const body = read ? {} : await readBody(req, ['preview','report','cache'].includes(path) ? 8388608 : 32768);
      const rawToken = (req.headers.cookie || '').split(';').map(v => v.trim())
        .find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
      const tokenHash = digest(rawToken);
      const setCookie = (token, seconds) => res.setHeader('Set-Cookie',
        COOKIE + '=' + token + '; Path=' + PREFIX + '; HttpOnly; SameSite=Strict; Max-Age=' + seconds + (origin.startsWith('https://') ? '; Secure' : ''));
      if (path==='signup' || path==='login'){
        const owner=await authenticate(body,path==='signup',req.socket.remoteAddress);
        const token=id();
        const auth={_id:digest(token),owner,scope:id(),expires:new Date(clock()+TTL)};
        const result=await db.transaction(async tx=>{
          await Session.deleteOne({_id:tokenHash},{session:tx});
          await new Session(auth).save({session:tx});
          return state(auth,tx);
        });
        setCookie(token,TTL/1000);
        return send(200,result);
      }
      const valid={_id:tokenHash,expires:{$gt:new Date(clock())}};
      const auth=rawToken && await Session.findOne(valid).lean();
      if (path==='session') return send(200,auth ? await db.transaction(tx=>state(auth,tx)) : {user:null});
      insist(auth,401,'Session expired. Sign in again.');
      insist(req.headers['x-exitlytics-session']===auth.scope,401,'Account changed. Sign in again.');
      if(path==='identity')return send(200,{ok:true});
      if(path==='logout'){
        await Session.deleteOne(valid);
        setCookie('',0);
        return send(200,{ok:true});
      }
      insist(['preview','report','rename','open','delete','demo','note','classify','undo','cache','combined'].includes(path),404,'Unknown route.');
      const result=await db.transaction(async tx=>{
        insist(await Session.exists(valid).session(tx),401,'Session expired.');
        return update(auth,path,body,tx);
      });
      return send(200,result);
    } catch (err) {
      if (!res.headersSent && !res.destroyed) {
        send(err.publicStatus || 500, { error: err.publicStatus ? err.message : 'The account service could not complete this request.' });
      }
    }
  }

  return handler;
}

module.exports = { createAccountApi, validateReport };
