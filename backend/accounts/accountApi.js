'use strict';
// Local account API for Node 22.19+. This module also runs under node:http for tests.
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const { mkdirSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, dirname } = require('node:path');

const derive = promisify(scrypt);
const id = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const passwordKey = (password, salt) => derive(password, salt, 64, {
  N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024
});
const COOKIE = 'exitlytics_session';
const PREFIX = '/api/account/';
const TTL = 12 * 60 * 60 * 1000;
const defaultFile = () => join(homedir(), '.exitlytics', 'accounts.sqlite');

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

function database(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 4000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt BLOB NOT NULL, password_key BLOB NOT NULL, active_report TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
      fingerprint TEXT NOT NULL, saved INTEGER NOT NULL, UNIQUE(user_id, fingerprint)
    );
    CREATE TABLE IF NOT EXISTS annotations (
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      type TEXT NOT NULL, item TEXT NOT NULL, value TEXT NOT NULL,
      PRIMARY KEY(report_id, type, item)
    );
  `);
  return db;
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

function createAccountApi({ file = defaultFile(), origin = 'http://localhost:3001', clock = Date.now } = {}) {
  const db = database(file);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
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
    const user = get('SELECT * FROM users WHERE email = ?', email);
    const salt = registering ? randomBytes(16) : user?.salt || fakeSalt;
    let key;
    deriving += 1;
    try { key = await passwordKey(password, salt); }
    finally { deriving -= 1; }
    let uid;
    if (registering) {
      const inserted = run('INSERT OR IGNORE INTO users(email,name,salt,password_key) VALUES(?,?,?,?)', email, name, salt, key);
      insist(inserted.changes === 1, 409, 'Could not create this account. Try signing in or use a different email.');
      uid = inserted.lastInsertRowid;
    } else {
      const match = timingSafeEqual(key, user?.password_key || Buffer.alloc(64));
      insist(user && match, 401, 'Incorrect email or password.');
      uid = user.id;
    }
    attempts.delete('email:' + email);
    return uid;
  }

  function reportFor(uid, reportId) {
    insist(text(reportId, 64), 400, 'Choose a saved report.');
    // Never accept a user ID from React. Both conditions are required for every report lookup.
    const row = get('SELECT * FROM reports WHERE id = ? AND user_id = ?', reportId, uid);
    insist(row, 404, 'Saved report not found.');
    return row;
  }

  function workspace(session) {
    const uid = session.user_id;
    const person = get('SELECT name,email,active_report FROM users WHERE id=?', uid);
    const reports = all('SELECT id,name,kind,saved FROM reports WHERE user_id=? ORDER BY saved DESC, rowid DESC', uid);
    let report = null;
    if (person.active_report) {
      const row = reportFor(uid, person.active_report);
      const notes = Object.create(null), overrides = Object.create(null);
      for (const entry of all('SELECT type,item,value FROM annotations WHERE report_id=?', row.id)) {
        (entry.type === 'note' ? notes : overrides)[entry.item] = entry.value;
      }
      report = { id:row.id, data:JSON.parse(row.payload), notes, overrides };
    }
    return { user:{ name:person.name, email:person.email }, scope:session.scope, expires:session.expires, reports, report };
  }

  function updateWorkspace(session, path, body) {
    const uid = session.user_id;
    let current;
    if (path === 'report') {
      const report = validateReport(body.report);
      const payload = JSON.stringify(report);
      const fingerprint = digest(payload);
      const existing = get('SELECT id FROM reports WHERE user_id=? AND fingerprint=?', uid, fingerprint);
      current = existing?.id || id();
      if (!existing) {
        insist(get('SELECT COUNT(*) AS n FROM reports WHERE user_id=?', uid).n < 30, 409,
          'This account has 30 saved reports. Delete one from Saved reports before importing another.');
        run('INSERT INTO reports(id,user_id,name,kind,payload,fingerprint,saved) VALUES(?,?,?,?,?,?,?)',
          current, uid, report.name, report.type, payload, fingerprint, clock());
      }
    } else if (path === 'demo') {
      current = null;
    } else {
      const row = reportFor(uid, body.reportId);
      if (path === 'delete') {
        run('DELETE FROM reports WHERE user_id=? AND id=?', uid, row.id);
        run('UPDATE users SET active_report=NULL WHERE id=? AND active_report=?', uid, row.id);
        return workspace(session);
      }
      if (path === 'open') current = row.id;
      else {
        const note = path === 'note';
        const { key, value } = body;
        insist(text(key, note ? 2048 : 150) && !['__proto__','constructor','prototype'].includes(key)
          && (note ? key.startsWith('exitlytics:journal:v1:') : /^(STOCK-|TRD-)/.test(key)),
          400, 'Invalid order or position.');
        insist(typeof value === 'string' && (note ? value.length <= 2000 : ['ipo','stock','auto'].includes(value)),
          400, 'Invalid note or classification.');
        if (note ? !value.trim() : value === 'auto') {
          run('DELETE FROM annotations WHERE report_id=? AND type=? AND item=?', row.id, path, key);
        } else {
          run('INSERT OR REPLACE INTO annotations(report_id,type,item,value) VALUES(?,?,?,?)', row.id, path, key, value);
        }
        return { ok:true };
      }
    }
    run('UPDATE users SET active_report=? WHERE id=?', current, uid);
    return workspace(session);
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
      insist(req.headers.origin === origin, 403, 'Use the configured dashboard origin.');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials','true');
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Exitlytics, X-Exitlytics-Session');
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      insist(req.headers['x-exitlytics'] === 'dashboard', 403, 'Dashboard header required.');
      const read = path === 'session' || path === 'identity';
      insist(req.method === (read ? 'GET' : 'POST'), 405, 'Unsupported method.');
      const body = read ? {} : await readBody(req, path === 'report' ? 8388608 : 32768);
      const rawToken = (req.headers.cookie || '').split(';').map(v => v.trim())
        .find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
      const tokenHash = digest(rawToken);
      const setCookie = (token, seconds) => res.setHeader('Set-Cookie',
        COOKIE + '=' + token + '; Path=' + PREFIX + '; HttpOnly; SameSite=Strict; Max-Age=' + seconds);
      run('DELETE FROM sessions WHERE expires<=?', clock());
      if (path === 'signup' || path === 'login') {
        const uid = await authenticate(body, path === 'signup', req.socket.remoteAddress);
        const token = id(), scope = id(), expires = clock() + TTL;
        run('DELETE FROM sessions WHERE token_hash=?', tokenHash);
        run('INSERT INTO sessions(token_hash,user_id,scope,expires) VALUES(?,?,?,?)',digest(token),uid,scope,expires);
        setCookie(token, TTL / 1000);
        return send(200, workspace({user_id:uid,scope,expires}));
      }
      const session = rawToken && get('SELECT * FROM sessions WHERE token_hash=? AND expires>?', tokenHash, clock());
      if (path === 'session') return send(200, session ? workspace(session) : { user:null });
      insist(session, 401, 'Session expired. Sign in again.');
      // This extra check prevents an old tab using another account's newer cookie.
      insist(req.headers['x-exitlytics-session'] === session.scope, 401, 'The signed-in account changed. Sign in again.');
      if (path === 'identity') return send(200, { ok:true });
      if (path === 'logout') {
        run('DELETE FROM sessions WHERE token_hash=?', tokenHash);
        setCookie('',0);
        return send(200, { ok:true });
      }
      insist(['report','open','delete','demo','note','classify'].includes(path), 404, 'Unknown route.');
      db.exec('BEGIN IMMEDIATE');
      let result;
      try { result = updateWorkspace(session, path, body); db.exec('COMMIT'); }
      catch (err) { db.exec('ROLLBACK'); throw err; }
      return send(200, result);
    } catch (err) {
      if (!res.headersSent && !res.destroyed) {
        send(err.publicStatus || 500, { error: err.publicStatus ? err.message : 'The account service could not complete this request.' });
      }
    }
  }
  handler.close = () => db.close();
  return handler;
}

module.exports = { createAccountApi };
