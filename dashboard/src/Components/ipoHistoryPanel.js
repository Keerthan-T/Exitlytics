import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildSecurities } from '../utils/marketApi';
import { fetchExitHistory } from '../utils/historyApi';
import { readHistoryCache, saveHistoryCache } from '../utils/historyCache';
import { buildExitPlan, analyzeExitHistory, indianDate } from '../utils/exitAnalysis';
import HistoricalExitChart from './historicalExitChart';
import ExitSimulator from './exitSimulator';
import ListingDay from './listingDay';
import { dateText, money } from './exitDisplay';
import './historicalExitChart.css';

function Orders({ transactions, symbol }) {
  const orders = transactions.filter(o => o.symbol === symbol && ['BUY', 'SELL'].includes(o.type))
    .map(o => ({ ...o, day: indianDate(o.date) })).filter(o => o.day && o.qty > 0)
    .sort((a,b) => a.day.localeCompare(b.day));
  if (!orders.length) return null;
  return <details>
    <summary>Buy and sell orders ({orders.length})</summary>
    <ol className="ex-orders">{orders.map((o,i) =>
      <li key={i}><time dateTime={o.day}>{dateText(o.day)}</time>
        <strong className={o.type === 'BUY' ? 'ex-up' : 'ex-sell'}>{o.type}</strong>
        <span>{o.qty} × {money(o.totalValue / o.qty)}</span><b>{money(Number(o.totalValue))}</b></li>)}</ol>
  </details>;
}

export default function IpoHistoryPanel({ trade, transactions = [], enabled }) {
  const [entries, setEntries] = useState({});
  const [listingBusy, setListingBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const requestRef = useRef(null);
  const securities = useMemo(() => buildSecurities(transactions).securities, [transactions]);
  const security = securities.find(s => s.symbol === trade?.symbol);
  const plan = useMemo(() => enabled ? buildExitPlan(trade, transactions, security) : null,
    [enabled, trade, transactions, security]);
  const key = plan?.key;
  const session = entries[key];
  const history = useMemo(() => session?.history || (plan && readHistoryCache(plan)), [plan, session]);
  const analysis = useMemo(() => history && analyzeExitHistory(plan, history), [plan, history]);

  useEffect(() => { setEntries({}); }, [transactions]);
  // Switching IPOs must immediately free the refresh button. A stale response
  // must never replace the newly selected IPO or its cached history.
  useEffect(() => {
    setPending(null);
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [key, transactions]);

  async function loadHistory() {
    if (!plan || listingBusy || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(key);
    setEntries(prev => ({ ...prev, [key]: { ...prev[key], error: null } }));
    try {
      const next = await fetchExitHistory(plan, controller.signal);
      if (requestRef.current !== controller) return;
      if (!next.candles.length) throw new Error(next.warning || 'No completed daily prices were returned.');
      const saved = saveHistoryCache(plan, next);
      if (saved) window.dispatchEvent(new Event('tradelens-history-saved'));
      setEntries(prev => ({ ...prev, [key]: { history: next, saved } }));
    } catch (err) {
      if (requestRef.current !== controller) return;
      const error = err instanceof TypeError ? 'Could not reach the history service. Check the backend and retry.'
        : err.message || 'Unable to retrieve history.';
      setEntries(prev => ({ ...prev, [key]: { ...prev[key], error } }));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending(null);
      }
    }
  }

  if (!enabled || trade?.tradeKind !== 'ipo') return null;
  const busy = !!key && pending === key;
  // Keep the dashboard's up/down ledger shortcuts off native disclosure rows.
  function keepSummaryFocus(event) {
    if (event.target.closest('summary') && ['ArrowUp', 'ArrowDown'].includes(event.key)) event.stopPropagation();
  }
  return <section className="ex-ui ex-box ex-history" aria-label="IPO historical exit analysis"
    onKeyDown={keepSummaryFocus}>
    <div className="ex-bar">
      <div>
        <div className="ex-kicker">IPO exit history</div>
        <h3>{trade.symbol} {trade.name && trade.name !== trade.symbol && <span>{trade.name}</span>}</h3>
      </div>
      {plan && <button type="button" className={'ex-btn' + (history ? '' : ' ex-primary')}
        disabled={busy || listingBusy} onClick={loadHistory} aria-busy={busy}>
        {busy ? 'Loading history…' : history ? 'Refresh history' : 'Analyze exit history'}
      </button>}
    </div>
    {/* Separate sibling keys prevent a stale comparison after changing stocks. */}
    <ListingDay key={'listing-' + trade.id} trade={trade} transactions={transactions} security={security}
      history={history} busy={busy} onBusy={setListingBusy} />
    {!plan && <p className="ex-message">{trade.status !== 'FULLY EXITED'
      ? 'The 7, 30 and 90 day comparisons become available after all shares have been sold.'
      : 'The 7, 30 and 90 day comparisons need a supported listing, matched sales and a completed day after the first sale. The requested range must fit within 366 days.'}</p>}
    {plan && !history && !session?.error && <p className="ex-message" role="status">
      {busy ? 'Fetching daily prices from Yahoo Finance…' : 'Compare your sale proceeds with holding for 7, 30 or 90 days. Select Analyze exit history to load daily prices.'}
    </p>}
    {session?.error && <p className="ex-message ex-warn" role="alert">{session.error}{history ? ' Showing the previous results.' : ''}</p>}
    {session?.saved === false && <p className="ex-message ex-warn">History is available this session only. Browser storage was unavailable.</p>}
    {analysis?.warning && <p className="ex-message ex-warn" role="status">{analysis.warning}</p>}
    {!!analysis?.windows.length && <HistoricalExitChart key={key} plan={plan} history={history}
      transactions={transactions} analysis={analysis} trade={trade} />}
    <div key={'extras-' + trade.id} className="ex-extras">
      {!!analysis?.windows.length && <ExitSimulator key={key} plan={plan} trade={trade} history={history} />}
      <Orders transactions={transactions} symbol={trade.symbol}/>
      {history && <details>
        <summary>Data source &amp; calculations</summary>
        <div className="ex-note">
          <p>Yahoo Finance · {history.security.ticker || trade.symbol} · {session?.history ? 'Fetched this session' : 'Saved history'} ·
            {' '}{new Date(history.fetchedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
          <p>Each sale is compared with the last available close in its own calendar window, starting the next day. Differences are multiplied by shares and added together. The percentage uses actual sale proceeds as the base. Estimated gross P&amp;L adds that difference to your realized P&amp;L.</p>
          <p>The chart shows daily closes on one timeline, from the first sale through the selected period after the final sale. The 7, 30 and 90 day windows exclude the sale day. The optional simulator can use its close as a separate benchmark. The dashed line is your quantity-weighted average exit. Only execution dates with a daily price have chart markers. All executions appear in the order list.</p>
          <p>Missed upside and avoided downside use each sale’s later intraday extremes. These theoretical amounts can involve different days and may have been impossible to achieve together. The high and low shown use the combined comparison periods.</p>
          <p>Exit percentile ranks each sale against later closes, with half credit for ties, weighted by shares. Profit captured divides positive gross profit by that profit plus missed upside. Holding time weights each matched purchase by quantity. A dash means the measure is unavailable or inapplicable.</p>
          <p>Incomplete windows are marked “To date”. Missing sessions, price revisions and corporate actions can affect comparisons. Fees, taxes and dividends are excluded.</p>
        </div>
      </details>}
    </div>
  </section>;
}
