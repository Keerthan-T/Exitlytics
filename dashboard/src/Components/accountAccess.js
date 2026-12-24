import { loadCache, flushCache } from '../utils/accountCache';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { accountRequest } from '../utils/accountApi';
import '../styles/accounts.css';
import '../exitlytics13.css';

const Account = createContext(null);
export const useAccount = () => useContext(Account);
const channel = typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel('exitlytics:account-change') : null;
const guest = { user: null, reports: [], report: null };
function notifyTabs() {
  channel?.postMessage('changed');
}
function changeURL(view) {
  const url = new URL(window.location.href);
  if (view) url.searchParams.set('auth', view);
  else url.searchParams.delete('auth');
  window.history.replaceState(null, '', url);
}

function SignIn({ enter, message }) {
  const [signup, setSignup] = useState(() => new URLSearchParams(window.location.search).get('auth') === 'signup');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Exitlytics | ' + (signup ? 'Create account' : 'Sign in'); }, [signup]);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const data = await accountRequest(signup ? 'signup' : 'login', Object.fromEntries(form));
      notifyTabs();
      enter(data);
    } catch (err) { setError(err.message); setBusy(false); }
  }
  function switchMode() {
    changeURL(signup ? 'login' : 'signup');
    setSignup(!signup);
    setShow(false);
    setError('');
  }

  return <main className="ea-entry">
    <header>
      <a className="ea-logo" href={process.env.NODE_ENV === 'production' ? '/' : 'http://localhost:3000/'} aria-label="Exitlytics home">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <path fill="#68f0ca" d="M4 32 13 23h9l-9 9zM4 20l9-9h9l-9 9z"/>
          <path fill="#75bcff" d="M24 6h13v13l-4.2-4.2L19 28.6l-4.6-4.5 13.9-13.9z"/>
        </svg>Exit<span>lytics</span>
      </a>
      <button type="button" className="ea-link" onClick={() => enter(guest)} disabled={busy}>Explore demo <span aria-hidden="true">↗</span></button>
    </header>
    <div className="ea-columns">
      <section className="ea-story">
        <div className="ea-eyebrow">Post-trade analytics</div>
        <h2>Every exit<br/><span>tells a story.</span></h2>
        <p>Revisit your trades, compare IPO exits and keep your notes with each report.</p>
        <div className="ea-sample">
          <div><span>Sample IPO · 30 days</span><strong>+14.80%</strong></div>
          <svg viewBox="0 0 450 122" role="img" aria-label="Illustration of a sample IPO rising from a 125 rupee exit to 143 rupees and 50 paise after 30 days">
            <defs><linearGradient id="ea-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#53e4c3" stopOpacity=".25"/><stop offset="1" stopColor="#53e4c3" stopOpacity="0"/>
            </linearGradient></defs>
            <path d="M6 85H443" stroke="#eec16e" strokeDasharray="5 6"/>
            <path d="M6 85L26 78 43 92 65 101 90 62 102 69 128 62 152 78 193 53 210 60 236 43 259 50 273 40 293 58 308 52 326 57 354 29 382 36 395 28 418 32 442 12V120H6Z" fill="url(#ea-fill)"/>
            <path d="M6 85L26 78 43 92 65 101 90 62 102 69 128 62 152 78 193 53 210 60 236 43 259 50 273 40 293 58 308 52 326 57 354 29 382 36 395 28 418 32 442 12" fill="none" stroke="#6beed0" strokeWidth="2.6" strokeLinejoin="round"/>
            <circle cx="6" cy="85" r="5" fill="#eec16e"/><circle cx="442" cy="12" r="8" fill="#6beed0" opacity=".22"/><circle cx="442" cy="12" r="4" fill="#6beed0"/>
          </svg>
          <div><span>Exit ₹125</span><span>Day 30 ₹143.50</span></div>
        </div>
      </section>
      <section className="ea-card" aria-labelledby="ea-heading">
        <h1 id="ea-heading">{signup ? 'Create account' : 'Welcome back'}</h1>
        <p>{signup ? 'Save your reports and journal in your account.' : 'Sign in to your Exitlytics dashboard.'}</p>
        <form key={String(signup)} onSubmit={submit} aria-busy={busy}>
          {signup && <label>Full name<input name="name" required maxLength={64} autoComplete="name" placeholder="Your name"/></label>}
          <label>Email address<input type="email" name="email" required maxLength={254} autoComplete="username" placeholder="you@example.com"/></label>
          <label htmlFor="ea-password">Password</label>
          <div className="ea-password">
            <input name="password" id="ea-password" type={show ? 'text' : 'password'} minLength={signup ? 12 : 1} maxLength={128}
              required autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'At least 12 characters' : 'Your password'}/>
            <button className="ea-link" type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
          </div>
          {signup && <small>Choose a new password for Exitlytics. Never use your broker password.</small>}
          {(error || message) && <div role="alert" className="ea-error">{error || message}</div>}
          <button className="ea-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <span aria-hidden="true">→</span></button>
        </form>
        <div className="ea-alternate">{signup ? 'Already registered?' : 'New to Exitlytics?'}{' '}
          <button className="ea-link" onClick={switchMode} disabled={busy}>{signup ? 'Sign in' : 'Create account'}</button>
        </div>
      </section>
    </div>
  </main>;
}

export function AccountGate({ children }) {
  const [state, setState] = useState(undefined);
  const [message, setMessage] = useState('');
  const epoch = useRef(0);
  const switching = useRef(false);

  // Remount all report components on a switch so no previous account's data survives in React.
  const enter = useCallback((next, info = '') => {
    loadCache(next);
    epoch.current += 1;
    switching.current = false;
    setMessage(info);
    setState(next ? { ...next, revision: epoch.current } : null);
    changeURL(next ? '' : 'login');
  }, []);

  useEffect(() => {
    let live = true;
    accountRequest('session').then(result => {
      if (live) {
        if (result.user) enter(result);
        else setState(null);
      }
    }).catch(err => { if (live) { setState(null); setMessage(err.message); } });
    return () => { live = false; };
  }, [enter]);

  useEffect(() => {
    if (!state?.user) return undefined;
    const invalidate = message => {
      if (epoch.current === state.revision) enter(null, message);
    };
    function check() {
      accountRequest('identity', undefined, state.scope).catch(e => {
        if (e.status === 401) invalidate(e.message);
      });
    }
    function changed() {
      invalidate('Account changed in another tab. Reload to continue.');
    }
    const timer = setTimeout(() => invalidate('Your session expired. Sign in again.'), Math.max(0, state.expires - Date.now()));
    channel?.addEventListener('message', changed);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    return () => {
      clearTimeout(timer);
      channel?.removeEventListener('message', changed);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  }, [enter, state]);

  if (state === undefined) return <div className="ea-loading" role="status"><div className="x13-load">Opening Exitlytics…<i aria-hidden="true"/><i aria-hidden="true"/><i aria-hidden="true"/></div></div>;
  if (!state) return <SignIn enter={enter} message={message}/>;

  async function request(action, body) {
    const current = () => epoch.current === state.revision;
    if (!current()) throw new Error('The active report changed.');
    try {
      const result = await accountRequest(action, body, state.scope);
      if (!current()) throw new Error('The active report changed.');
      return result;
    } catch (err) {
      if (err.status === 401 && current()) enter(null, err.message);
      throw err;
    }
  }
  async function move(action, body = {}) {
    if (switching.current) throw new Error('Wait for the current request to finish.');
    switching.current = true;
    try {
      await flushCache();
      const next = await request(action, body);
      if (action === 'logout') { notifyTabs(); enter(null); }
      else enter(next);
    } finally { switching.current = false; }
  }
  const saved = Boolean(state.user && state.report);
  const access = {
    ...state, saved,
    combine: ids => request('combined',{ids}),
    classifySource: (reportId,key,value) => request('classify',{reportId,key,value}),
    preview: (report,mergeInto) => request('preview',{report,mergeInto}),
    undo: batch => move('undo',{reportId:state.report.id,batch}),
    saveReport: (report, mergeInto, token) => state.user ? move('report', { report,mergeInto,token })
      : enter({ ...guest, report: { data:report, notes:{}, overrides:{} } }),
    reset: () => state.user ? move('demo') : enter(guest),
    open: reportId => move('open', {reportId}),
    rename: (reportId,name) => move('rename',{reportId,name}),
    remove: reportId => move('delete', {reportId}),
    logout: () => state.user ? move('logout') : enter(null),
    note: (key, value) => saved && request('note', {reportId:state.report.id, key, value}),
    classify: (key, value) => saved && request('classify', {reportId:state.report.id, key, value})
  };
  return <Account.Provider key={state.revision} value={access}>{children}</Account.Provider>;
}

export function AccountMenu() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef(null);
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) { if (!root.current?.contains(event.target)) setOpen(false); }
    function escape(event) {
      if (event.key === 'Escape') { setOpen(false); toggle.current?.focus(); }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const history = account.report?.batches || [];
  const latest = history.find(row => !row.undone);
  if (!account.user) return <button className="ea-guest" type="button" onClick={() => {
    if (!account.report || window.confirm('Leave this temporary report and sign in? Unsaved changes will be lost.')) account.logout();
  }}>Sign in</button>;
  const initials = account.user.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <div className="ea-menu" ref={root}>
    <button className="ea-avatar" type="button" title="Account and saved reports" aria-expanded={open}
      aria-label="Account and saved reports" ref={toggle} onClick={() => setOpen(v => !v)}>{initials}</button>
    {open && <section className="ea-popover" aria-label="Account">
      <strong>{account.user.name}</strong><span>{account.user.email}</span>
      <h2>Portfolios & reports <span>{account.reports.length} / 30</span></h2>
      {!account.reports.length && <p>Import trades to save your first report. The sample data stays in demo mode.</p>}
      {account.reports.map(item => {
        const current = item.id === account.report?.id;
        return <div key={item.id} className={'ea-report' + (current ? ' ea-active' : '')}>
          <button type="button" disabled={busy || current} onClick={() => run(() => account.open(item.id))}>
            <strong>{item.name}</strong>
            <span>{current ? 'Current · ' : ''}{item.kind === 'csv' ? 'CSV' : 'Groww'} · {new Date(item.saved).toLocaleString('en-IN', { dateStyle:'medium', timeStyle:'short' })}</span>
          </button>
          {item.kind==='groww' && <button type="button" disabled={busy} className="mg-rename" aria-label={'Rename '+item.name} onClick={()=>{
            const name=window.prompt('Portfolio name (up to 64 characters)',item.name)?.trim();
            if(name && name!==item.name) run(()=>account.rename(item.id,name));
          }}>Rename</button>}
          <button type="button" disabled={busy} aria-label={'Delete ' + item.name} onClick={() => {
            if (window.confirm('Permanently delete “' + item.name + '” and its notes from this account?')) run(() => account.remove(item.id));
          }}>Delete</button>
        </div>;
      })}
      {!!history.length && <details className="mg-history">
        <summary>Import history · {history.length}</summary>
        {history.map(row => <div key={row._id}>
          <strong>{row.name}</strong>
          <span>{new Date(row.saved).toLocaleString('en-IN')}</span>
          <span>{row.undone ? 'Undone' : row.added + ' executions added · ' + row.skipped + ' skipped'}</span>
          {latest===row && row.revision>1 && <button className="ea-logout" disabled={busy}
            onClick={()=>{if(window.confirm('Remove only the executions added by this merge? Notes on removed trades will be hidden.'))run(()=>account.undo(row._id));}}>
            Undo latest merge</button>}
        </div>)}
      </details>}
      {error && <div role="alert" className="ea-error">{error}</div>}
      <button type="button" className="ea-logout" disabled={busy} onClick={() => run(account.logout)}>Sign out</button>
    </section>}
  </div>;
}
