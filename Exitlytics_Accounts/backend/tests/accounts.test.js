'use strict';
// Run with node --test tests/accounts.test.js from the backend directory.
// Uses an isolated temporary database and a random loopback port.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createAccountApi } = require('../accounts/accountApi');

const origin = 'http://localhost:3001';
const alice = {name:'Alice Example',email:'ALICE@example.test',password:'example passphrase 123!'};
const bob = {name:'Bob Example',email:'bob@example.test',password:'other test passphrase 456!'};
const groww = {type:'groww',name:'orders.xlsx',orders:[
  {symbol:'DEMO',date:'2026-01-13',qty:20,type:'BUY',totalValue:15000},
  {symbol:'DEMO',date:'2026-01-14',qty:20,type:'SELL',totalValue:17000}
]};
const csv = { type:'csv', name:'orders.csv', cmpName:'cmp.csv',
  broker:'symbol,name,qty,buy,sell,buyDate,sellDate\nXYZ,Xample,12,100,110,2025-11-02,2025-11-05',
  cmp:'symbol,cmp\nXYZ,140' };
const key = 'exitlytics:journal:v1:sample-entry';

test('Exitlytics local accounts', async t => {
  const dir = fs.mkdtempSync(join(tmpdir(),'exitlytics-test-'));
  const file = join(dir, 'accounts.sqlite');
  let server, api, base;
  let now = Date.now();
  async function start() {
    api = createAccountApi({ file, origin, clock: () => now });
    server = http.createServer((req,res) => api(req,res,() => res.writeHead(404).end()));
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api/account/';
  }
  async function stop() {
    await new Promise(resolve => server.close(resolve));
    api.close();
  }
  t.after(async () => {
    if (server?.listening) await stop();
    fs.rmSync(dir,{recursive:true,force:true});
  });
  await start();
  let a = {}, b = {}, first;
  async function call(who, action, body, status = 200, extra = {}) {
    const headers = {origin, 'X-Exitlytics':'dashboard', 'Content-Type':'application/json', ...extra};
    if (who.cookie) headers.Cookie = who.cookie;
    if (who.scope) headers['X-Exitlytics-Session'] = who.scope;
    const res = await fetch(base + action,{method:body ? 'POST':'GET', headers, body:JSON.stringify(body)});
    const result = await res.json();
    assert.equal(res.status,status,action + ' ' + (result.error || ''));
    assert.equal(res.headers.get('cache-control'),'no-store');
    if (status === 403 && extra.origin) assert.equal(res.headers.get('access-control-allow-origin'),null);
    const cookie = res.headers.get('set-cookie');
    if (cookie) {
      assert.match(cookie,/HttpOnly; SameSite=Strict/);
      who.cookie = cookie.split(';')[0];
    }
    if (result.scope) who.scope = result.scope;
    return result;
  }

  await t.test('CORS allows the configured dashboard only and requires a custom header', async () => {
    const res = await fetch(base+'login',{method:'OPTIONS',headers:{origin}});
    assert.equal(res.status,204);
    assert.equal(res.headers.get('access-control-allow-origin'),origin);
    assert.equal(res.headers.get('access-control-allow-credentials'),'true');
    await call(a,'session',undefined,403,{origin:'http://localhost:3000'});
    await call(a,'session',undefined,403,{'X-Exitlytics':'other'});
    await call(a,'report',{report:groww},401);
    assert.deepEqual(await call(a,'session'),{user:null});
  });
  await t.test('Signup checks the password, normalizes email and rejects duplicates',async () => {
    await call(a,'signup',{...alice,password:'short'},400);
    const signedIn = await call(a,'signup',alice);
    assert.equal(signedIn.user.email,alice.email.toLowerCase());
    assert.deepEqual(signedIn.reports,[]);
    assert.equal(signedIn.report,null);
    await call({},'signup',{...alice,email:alice.email.toLowerCase()},409);
    assert.equal(JSON.stringify(signedIn).includes(alice.password),false);
    assert.equal(fs.readFileSync(file).includes(alice.password),false);
    assert.equal(fs.readFileSync(file).includes(a.cookie.split('=')[1]),false);
  });
  await t.test('Two import formats, deduplication, notes and manual IPO overrides',async () => {
    first = (await call(a,'report',{report:groww})).report.id;
    await call(a,'note',{reportId:first,key,value:'Planned exit'});
    await call(a,'classify',{reportId:first,key:'STOCK-DEMO',value:'ipo'});
    const duplicate = await call(a,'report',{report:groww});
    assert.equal(duplicate.reports.length,1);
    assert.equal(duplicate.report.notes[key],'Planned exit');
    await call(a,'report',{report:{...csv,cmp:'symbol,cmp\nOTHER,140'}},400);
    await call(a,'report',{report:{...groww,orders:[]}},400);
    assert.equal((await call(a,'session')).report.id,first);
    const second = await call(a,'report',{report:csv});
    assert.equal(second.reports.length,2);
    assert.deepEqual(second.report.data,csv);
    assert.deepEqual(second.report.notes,{});
    assert.equal((await call(a,'demo',{})).report,null);
    assert.equal((await call(a,'open',{reportId:first})).report.overrides['STOCK-DEMO'],'ipo');
    await call(a,'delete',{reportId:second.report.id});
  });
  await t.test('A second account cannot read, edit or delete the first account’s report',async () => {
    const result = await call(b,'signup',bob);
    assert.deepEqual(result.reports,[]);
    await call({...b,scope:a.scope},'identity',undefined,401);
    for (const path of ['open','delete','note','classify']) {
      await call(b,path,{reportId:first,key,value:'other'},404);
    }
    const other = await call(b,'report',{report:groww});
    assert.notEqual(other.report.id,first);
    assert.deepEqual(other.report.notes,{});
    assert.deepEqual(other.report.overrides,{});
  });
  await t.test('Restart preserves sessions and saved reports on disk',async () => {
    await stop();
    await start();
    const restored = await call(a,'session');
    assert.equal(restored.report.id,first);
    assert.deepEqual(restored.report.data,groww);
    assert.equal(restored.report.notes[key],'Planned exit');
    assert.equal(restored.reports.length,1);
    assert.equal(restored.report.overrides['STOCK-DEMO'],'ipo');
  });
  await t.test('Sign out invalidates the old cookie. Sign in restores only the correct report',async () => {
    const old = {...a};
    await call(a,'logout',{});
    await call(old,'open',{reportId:first},401);
    assert.deepEqual(await call(old,'session'),{user:null});
    await call(a,'login',{...alice,password:'wrong'},401);
    const fresh = await call(a,'login',alice);
    assert.equal(fresh.report.id,first);
    assert.notEqual(a.cookie,old.cookie);
    await call(a,'note',{reportId:first,key,value:''});
    await call(a,'classify',{reportId:first,key:'STOCK-DEMO',value:'auto'});
    const cleared = await call(a,'session');
    assert.deepEqual(cleared.report.notes,{});
    assert.deepEqual(cleared.report.overrides,{});
    assert.equal((await call(a,'delete',{reportId:first})).report,null);
    assert.equal((await call(b,'session')).reports.length,1);
  });
  await t.test('Sessions expire after twelve hours',async () => {
    now += 12 * 3600 * 1000;
    assert.deepEqual(await call(b,'session'),{user:null});
    await call(a,'identity',undefined,401);
  });
});
