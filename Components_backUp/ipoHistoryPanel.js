import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildSecurities } from '../utils/marketApi';
import { fetchExitHistory } from '../utils/historyApi';
import { readHistoryCache, saveHistoryCache } from '../utils/historyCache';
import { buildExitPlan, analyzeExitHistory } from '../utils/exitAnalysis';
import HistoricalExitChart from './historicalExitChart';

const money = value => value == null ? 'N/A' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
const pct = value => value == null ? 'N/A' : `${value.toFixed(1)}%`;

export default function IpoHistoryPanel({ trade, transactions = [], enabled }) {
  const [entries, setEntries] = useState({});
  const [pending, setPending] = useState(null);
  const requestRef = useRef(null);
  const securities = useMemo(() => buildSecurities(transactions).securities, [transactions]);
  const security = securities.find(s => s.symbol === trade?.symbol);
  const plan = enabled ? buildExitPlan(trade, transactions, security) : null;
  const cachedHistory = plan ? readHistoryCache(plan) : null;
  const cachedEntry = cachedHistory ? { history: cachedHistory, analysis: analyzeExitHistory(plan, cachedHistory), cached: true } : null;
  const sessionEntry = plan ? entries[plan.key] : null;
  const entry = plan ? { ...cachedEntry, ...sessionEntry } : null;

  // Clear session state on a new report; persistent candles are reused by exact range.
  useEffect(() => {
    setEntries({});
    setPending(null);
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [transactions]);

  async function loadHistory() {
    if (!plan || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const key = plan.key;
    setPending(key);
    setEntries(previous => ({ ...previous, [key]: { ...previous[key], error: null } }));
    try {
      const history = await fetchExitHistory(plan, controller.signal);
      if (requestRef.current !== controller) return;
      if (!history.candles.length) throw new Error(history.warning || 'No completed daily candles returned.');
      const analysis = analyzeExitHistory(plan, history);
      const saved = saveHistoryCache(plan, history);
      if (saved) window.dispatchEvent(new Event("tradelens-history-saved"));
      setEntries(previous => ({ ...previous, [key]: { history, analysis, error: null, cached: false, saved } }));
    } catch (error) {
      if (requestRef.current !== controller) return;
      const message = error instanceof TypeError ? 'Cannot reach history backend. Start the Express server and retry.' : error.message || 'Historical data retrieval failed.';
      setEntries(previous => ({ ...previous, [key]: { ...previous[key], error: message } }));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending(null);
      }
    }
  }

  if (!enabled || trade?.tradeKind !== 'ipo') return null;
  const analysis = entry?.analysis;
  return (
    <section className="card rounded-4 border-secondary shadow-lg tl-panel mt-4" aria-label="IPO historical exit analysis">
      <div className="card-body p-3 p-xl-4">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
          <div>
            <h3 className="h6 fw-bold text-white mb-1">IPO Historical Exit Analysis · {trade.symbol}</h3>
            <p className="small text-secondary mb-0">Compare each sale with subsequent daily market prices over 7, 30 and 90 calendar days.</p>
          </div>
          <button type="button" className="btn btn-sm btn-outline-info" disabled={!plan || pending !== null} onClick={loadHistory}>
            {pending === plan?.key && pending !== null ? 'Fetching history…' : entry?.history ? 'Refresh History' : 'Analyze Exit History'}
          </button>
        </div>
        {!plan && <p className="small text-warning mb-0">Requires a fully exited IPO, matched sale orders, a supported security and at least one later completed calendar day. The requested history range must fit within 366 days; older exits are supported.</p>}
        {plan && !entry?.history && !entry?.error && <p className="small text-secondary mb-0">No historical request has been made for this exit. Prices are fetched only when you click the button.</p>}
        {entry?.error && <div className="alert alert-warning py-2 small" role="alert">{entry.error}{entry.history ? ' Previous historical results are retained.' : ''}</div>}
        {entry?.history && <>
          <p className="small text-secondary">Yahoo Finance · {entry.cached ? 'Saved history (cache)' : 'Fetched this session'} · {entry.history.security.ticker} · {entry.history.firstDate} to {entry.history.lastDate} · {entry.history.candles.length} daily candles · Retrieved {new Date(entry.history.fetchedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
          {entry.saved === false && <p className="small text-warning">History is available for this session, but browser storage could not save it.</p>}
          {analysis.warning && <p className="small text-warning">{analysis.warning}</p>}
          {analysis.windows.length > 0 && <div className="table-responsive">
            <table className="table table-dark align-middle small mb-0">
              <thead><tr><th scope="col">Metric</th>{analysis.windows.map(w => <th scope="col" key={w.days}>{w.days} days{!w.fullWindow && <div className="text-warning small">To date</div>}</th>)}</tr></thead>
              <tbody>
                <tr><th scope="row">Highest observed price</th>{analysis.windows.map(w => <td key={w.days}>{money(w.highest)}</td>)}</tr>
                <tr><th scope="row">Lowest observed price</th>{analysis.windows.map(w => <td key={w.days}>{money(w.lowest)}</td>)}</tr>
                <tr><th scope="row">Maximum missed upside*</th>{analysis.windows.map(w => <td className="text-warning" key={w.days}>{money(w.peakMissed)}</td>)}</tr>
                <tr><th scope="row">Maximum decline avoided*</th>{analysis.windows.map(w => <td className="text-success" key={w.days}>{money(w.troughAvoided)}</td>)}</tr>
                <tr><th scope="row">Later close vs exit (gross)</th>{analysis.windows.map(w => <td className={w.lastDelta == null ? '' : w.lastDelta > 0 ? 'text-warning' : w.lastDelta < 0 ? 'text-success' : ''} key={w.days}>{money(w.lastDelta)}</td>)}</tr>
                <tr><th scope="row">Exit percentile vs later closes</th>{analysis.windows.map(w => <td className="text-info" key={w.days}>{pct(w.percentile)}</td>)}</tr>
                <tr><th scope="row">Shares with later data</th>{analysis.windows.map(w => <td key={w.days}>{w.coveredQty}/{w.totalQty}</td>)}</tr>
                <tr><th scope="row">Observed sessions per covered sale</th>{analysis.windows.map(w => <td key={w.days}>{w.countMin === w.countMax ? w.countMin : `${w.countMin}–${w.countMax}`}</td>)}</tr>
              </tbody>
            </table>
          </div>}
          <HistoricalExitChart key={plan.key} plan={plan} history={entry.history} analysis={analysis} transactions={transactions} trade={trade} />
          <p className="small text-secondary mt-3 mb-1">* Hypothetical gross amounts, calculated separately for each sale and summed. Peaks or troughs can occur on different days; they are not necessarily executable or attainable together. Positive later-close difference means waiting would have produced more sale proceeds; negative means less.</p>
          <p className="small text-secondary mb-0">Exit percentile compares the sale price against subsequent observed closes (ties count half), weighted by shares sold. Higher means a relatively higher exit price, not proof of a better decision. Sale-day candles are excluded. Incomplete horizons are marked To date. Missing sessions, corporate actions (including splits after the requested range) and provider revisions may affect comparisons; dividends, charges and taxes are excluded.</p>
        </>}
      </div>
    </section>
  );
}
