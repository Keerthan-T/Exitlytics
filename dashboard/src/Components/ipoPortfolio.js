import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildSecurities } from '../utils/marketApi';
import { buildExitPlan, analyzeExitHistory, indianDate } from '../utils/exitAnalysis';
import { readHistoryCache } from '../utils/historyCache';
import { summarizeIpos } from '../utils/ipoPortfolio';
import { dateText, money, signed, percent, duration, tone } from './exitDisplay';
import './historicalExitChart.css';

function ProfitTrend({ points }) {
  const [index, setIndex] = useState(null);
  if (!points.length) return null;
  const min = Math.min(0, ...points.map(p => p.total));
  const max = Math.max(0, ...points.map(p => p.total));
  const first = Date.parse(points[0].date);
  const span = Date.parse(points[points.length - 1].date) - first;
  const x = p => span ? 10 + 480 * (Date.parse(p.date) - first) / span : 250;
  const y = n => 88 - 76 * (n - min) / (max - min || 1);
  const current = points[index] || points[points.length - 1];
  const path = points.map((p,i) => (i ? 'H' + x(p) + ' V' : 'M' + x(p) + ' ') + y(p.total)).join(' ');
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = 500 * (e.clientX - box.left) / box.width;
    setIndex(points.reduce((best, p, i) => Math.abs(x(p)-px) < Math.abs(x(points[best])-px) ? i : best, 0));
  }
  return <div className="ex-trend">
    <div>Cumulative profit <strong>{dateText(current.date)} · {money(current.total)}</strong></div>
    <svg viewBox="0 0 500 100" preserveAspectRatio="none" role="img"
      aria-label="Cumulative gross profit at each final sale" onPointerMove={inspect}
      onPointerDown={inspect} onPointerLeave={() => setIndex(null)}>
      <path d={'M10 ' + y(0) + ' H490'} stroke="#50617c" strokeDasharray="4 5" />
      <path d={path} fill="none" stroke="#64c5ff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {points.map(p => <circle key={p.date} cx={x(p)} cy={y(p.total)} r={current === p ? 5 : 3} fill="#8cdaff" />)}
    </svg>
    <div><span>{dateText(points[0].date)}</span>{points.length > 1 && <span>{dateText(points[points.length-1].date)}</span>}</div>
  </div>;
}

function PortfolioSummary({ trades, transactions }) {
  const [period, setPeriod] = useState(30);
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh(v => v + 1);
    window.addEventListener('tradelens-history-saved', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('tradelens-history-saved', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  const securities = useMemo(() => buildSecurities(transactions).securities, [transactions]);
  const result = summarizeIpos(trades, transactions, trade => {
    const plan = buildExitPlan(trade, transactions, securities.find(s => s.symbol === trade.symbol));
    const history = plan && readHistoryCache(plan);
    return history ? analyzeExitHistory(plan, history).windows.find(w => w.days === period) : null;
  });
  if (!result.rows.length) return null;
  return <section className="ex-box ex-summary" aria-label="Completed IPO portfolio">
    <dl className="ex-totals">
      <div><dt>Gross realized P&amp;L</dt><dd className={tone(result.profit)}>{money(result.profit)}</dd></div>
      <div><dt>Cost of shares sold</dt><dd>{money(result.cost)}</dd></div>
      <div><dt>Return on cost</dt><dd>{percent(result.returnPct, 2)}</dd></div>
      <div><dt>Win rate</dt><dd>{percent(result.winRate)} <small>· {result.rows.length} closed</small></dd></div>
      <div><dt>Avg. time held</dt><dd>{duration(result.holdingDays)}</dd></div>
    </dl>
    <details>
      <summary>Portfolio trend &amp; rankings</summary>
      <div className="ex-insights">
        <ProfitTrend points={result.curve} />
        <div>
          <p>Best return <strong>{result.best.symbol} · {percent(result.best.returnPct, 2)}</strong></p>
          {result.rows.length > 1 && <p>Lowest return <strong>{result.worst.symbol} · {percent(result.worst.returnPct, 2)}</strong></p>}
          <label>Mean exit percentile <select value={period} onChange={e => setPeriod(Number(e.target.value))}>
            {[7,30,90].map(d => <option key={d} value={d}>{d} days</option>)}
          </select></label>
          <p><strong>{percent(result.percentile)}</strong> · {result.historyCount} of {result.rows.length} complete histories saved</p>
        </div>
      </div>
      <p className="ex-note">All completed IPOs in the report, independent of filters. Gross P&amp;L is booked on each final sale date.
        {' '}The mean gives each eligible IPO equal weight. {result.excluded > 0 && result.excluded + ' incomplete or invalid positions excluded.'}</p>
    </details>
  </section>;
}

// One ledger replaces the separate portfolio table. Current price comparisons
// are neutral price changes, independent of the selected historical period.
export default function IpoPortfolio({ trades = [], transactions = [], visible = trades,
  selectedId, onSelect, filter = 'all', onFilter, onClassify }) {
  const [editor, setEditor] = useState(null);
  const [rupees, setRupees] = useState(false);
  const scroll = useRef(null);
  const row = useRef(null);
  const saleDates = useMemo(() => {
    const dates = new Map();
    transactions.forEach(order => {
      if (order.type !== 'SELL') return;
      const date = indianDate(order.date);
      if (date && date > (dates.get(order.symbol) || '')) dates.set(order.symbol, date);
    });
    return dates;
  }, [transactions]);
  const selected = visible.find(t => t.id === selectedId);
  const editing = !!selected && editor === selected.id;
  useEffect(() => {
    setEditor(null);
    const box = scroll.current;
    if (!box || !row.current) return;
    const bounds = box.getBoundingClientRect();
    const item = row.current.getBoundingClientRect();
    const top = bounds.top + box.querySelector('thead').offsetHeight;
    if (item.top < top) box.scrollTop += item.top - top;
    else if (item.bottom > bounds.bottom) box.scrollTop += item.bottom - bounds.bottom;
    if (box.contains(document.activeElement) && document.activeElement.matches('[data-stock-select]')) row.current.querySelector('button').focus({ preventScroll: true });
  }, [selectedId]);
  return <div className="ex-ui">
    <PortfolioSummary transactions={transactions} trades={trades} />
    <section className="ex-box ex-ledger" aria-label="IPO positions">
      <div className="ex-bar">
        <h3>IPO positions</h3>
        <div className="ex-tools">
          <select aria-label="Filter IPO positions" value={filter} onChange={e => onFilter(e.target.value)}>
            <option value="all">All positions</option>
            <option value="early">CMP over 5% above exit</option>
            <option value="optimal">Non-loss · CMP ≤ exit + 5%</option>
            <option value="cutloss">Loss · CMP ≤ exit + 5%</option>
          </select>
          <button type="button" disabled={!selected} className="ex-btn" aria-expanded={editing}
            onClick={() => setEditor(editing ? null : selectedId)}>Classify</button>
        </div>
      </div>
      {editing && <div className="ex-bar ex-editor">
        <span><strong>{selected.symbol}</strong> · {selected.classificationReason}</span>
        <select aria-label="Position classification" value={selected.classificationManual ? selected.tradeKind : 'auto'}
          onChange={e => { onClassify(selected.id, e.target.value); setEditor(null); }}>
          <option value="auto">Automatic</option><option value="ipo">IPO</option><option value="stock">Regular stock</option>
        </select>
      </div>}
      <div className="ex-scroll" ref={scroll}>
        <table>
          <thead><tr>{['Stock', 'Gross P&L', 'Return', 'Last sale', 'Qty sold', 'Avg. buy', 'Avg. exit', 'CMP'].map(h =>
            <th key={h} scope="col">{h}</th>)}
            <th scope="col">Since exit <button type="button" className="ex-unit" aria-pressed={rupees}
              aria-label="Show change since exit in rupees instead of percent"
              title="Switch between percentage and rupee change"
              onClick={() => setRupees(v => !v)}>{rupees ? '₹' : '%'}</button></th>
          </tr></thead>
          <tbody>
            {!visible.length && <tr><td colSpan={9}>No matching IPOs. Check your search or filters.</td></tr>}
            {visible.map(t => {
              const active = t.id === selectedId;
              const priced = t.currentPrice > 0 && t.averageSellPrice > 0 && t.totalSoldQty > 0;
              const change = priced ? (rupees ? (t.currentPrice - t.averageSellPrice) * t.totalSoldQty
                : 100 * (t.currentPrice / t.averageSellPrice - 1)) : null;
              const valid = t.status !== 'INCOMPLETE' && t.matchedSoldQty > 0;
              return <tr key={t.id} className={active ? 'is-current' : ''} ref={active ? row : null} onClick={() => onSelect(t.id)}>
                <th scope="row"><button type="button" data-stock-select aria-pressed={active} title={t.name}
                  onClick={e => { e.stopPropagation(); onSelect(t.id); }}>{t.symbol}</button>
                  {t.status !== 'FULLY EXITED' && <small>{t.status}</small>}</th>
                <td className={valid ? tone(t.realizedPnL) : ''}>{valid ? signed(t.realizedPnL) : '—'}</td>
                <td>{valid ? percent(t.realizedReturn, 2) : '—'}</td>
                <td>{dateText(saleDates.get(t.symbol))}</td><td>{t.totalSoldQty}</td>
                <td>{money(t.averageSoldBuyPrice ?? t.averageBuyPrice)}</td><td>{money(t.averageSellPrice)}</td>
                <td>{money(t.currentPrice)}</td><td className={tone(change)}>{rupees ? signed(change) : percent(change, 2, true)}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="ex-foot">Select a stock for exit history · ↑ ↓ to switch <span>{rupees ? 'Since exit shows the net change in proceeds at CMP for the shares sold.' : 'Since exit compares CMP with the average sale price.'}</span></div>
    </section>
  </div>;
}
