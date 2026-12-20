import React, { useMemo, useState } from 'react';
import { compareExit, distributeShares, scenarioDates } from '../utils/exitSimulation';
import { dateText, money, percent, signed, tone } from './exitDisplay';
import './exitSimulator.css';

function Scenario({ plan, trade, history, dates }) {
  const { sales, totalQty } = plan;
  const lastSale = sales[sales.length - 1].date;
  const half = Math.floor(totalQty / 2);
  const [date, setDate] = useState(dates[0].date);
  const [counts, setCounts] = useState(() => distributeShares(sales, half || totalQty));
  const result = compareExit(plan, trade, history, date, counts);
  if (!result) return <p className="ex-note" role="status">The matched sales and cost totals could not be reconciled. Check the imported orders.</p>;
  function choose(n) {
    const next = distributeShares(sales, n);
    if (next) setCounts(next);
  }
  function setFill(i, value) {
    const n = Number(value);
    if (value === '' || !Number.isSafeInteger(n) || n < 0 || n > sales[i].qty) return;
    setCounts(old => old.map((count, j) => i === j ? n : count));
  }
  const comparison = result.difference === 0 ? 'Same gross profit as your actual exit'
    : money(Math.abs(result.difference)) + (result.difference > 0 ? ' more' : ' less') + ' than your actual exit';
  return <div className="ex-sim-body">
    <div className="ex-sim-controls">
      <label className="ex-sim-date">Sell the held shares at this close
        <span className="ex-sim-picker">
          <select value={date} onChange={e => setDate(e.target.value)}>
            {dates.map(c => <option value={c.date} key={c.date}>
              {dateText(c.date)} · {money(c.close)}{c.date === lastSale ? ' (final sale day)' : ''}
            </option>)}
          </select>
          {/* Native selection and keyboard behavior, with a wrapping face on small screens. */}
          <span className="ex-sim-selected" aria-hidden="true">
            <span>{dateText(date)}{date === lastSale ? ' · Final sale' : ''}</span>
            <b>{money(result.close)}</b>
          </span>
        </span>
      </label>
      <div className="ex-sim-quantity">
        <label>Shares held back
          <input type="number" min="0" max={totalQty} step="1" value={result.held}
            onFocus={e => e.target.select()} onChange={e => choose(Number(e.target.value))} />
          <span>of {totalQty}</span>
        </label>
        <div className="ex-sim-presets">
          <button type="button" onClick={() => choose(0)}>None</button>
          {half > 0 && <button type="button" onClick={() => choose(half)}>Half ({half})</button>}
          <button type="button" onClick={() => choose(totalQty)}>All</button>
        </div>
      </div>
      <input aria-label="Shares held back" type="range" min="0" max={totalQty} step="1"
        value={result.held} onChange={e => choose(Number(e.target.value))}/>
      {sales.length > 1 && <details className="ex-sim-fills">
        <summary>Adjust quantities across {sales.length} sales</summary>
        <p>Changing the total redistributes whole shares proportionally. Edit any sale below to choose which shares to hold.</p>
        {sales.map((s,i) => <label key={i}>
          <span>{dateText(s.date)} · {money(s.price)} × {s.qty}</span>
          <input type="number" min="0" max={s.qty} step="1" value={counts[i]}
            aria-label={'Held from sale ' + (i+1)} onFocus={e => e.target.select()}
            onChange={e => setFill(i, e.target.value)}/>
        </label>)}
      </details>}
    </div>
    <div className="ex-sim-result" role="status" aria-live="polite" aria-atomic="true">
      <div className="ex-kicker">Hypothetical gross P&amp;L</div>
      <div className="ex-sim-amount">{signed(result.gross)} <span>{percent(result.returnPct, 2, true)}</span></div>
      <strong className={tone(result.difference)}>{comparison}</strong>
      <p>{result.held ? result.held + (result.held === 1 ? ' share' : ' shares') + ' at ' + money(result.close) + ' on ' + dateText(date) + '. ' : ''}
        {result.held < totalQty && (result.held ? 'Other shares keep their actual sale prices.' : 'All shares keep their actual sale prices.')}</p>
      {date === lastSale && result.held > 0 && <p>The closing price is a comparison point. Execution at that price was not guaranteed.</p>}
    </div>
  </div>;
}

export default function ExitSimulator({ plan, trade, history }) {
  const [visited, setVisited] = useState(false);
  const dates = useMemo(() => scenarioDates(plan, history), [plan, history]);
  if (!dates.length) return null;
  return <details className="ex-sim" onToggle={e => { if (e.currentTarget.open) setVisited(true); }}>
    <summary>What if I held some shares?</summary>
    {visited && <>
      <p className="ex-note">Choose one available close on or after your final sale. This comparison uses the full loaded history and excludes fees, taxes and dividends.</p>
      <Scenario key={plan.key + history.fetchedAt} plan={plan} trade={trade} history={history} dates={dates}/>
    </>}
  </details>;
}
