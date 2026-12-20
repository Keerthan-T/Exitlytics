import React, { useEffect, useMemo, useRef, useState } from 'react';
import { indianDate } from '../utils/exitAnalysis';
import { fetchExitHistory } from '../utils/historyApi';
import { readHistoryCache, saveHistoryCache } from '../utils/historyCache';
import { checkSplitInfo, compareListing, coversListing, listingInputs, listingRequest } from '../utils/listingComparison';
import { dateText, money, percent, signed, tone } from './exitDisplay';
import './listingDay.css';

function ListingResult({ input, selection }) {
  const [dayOnly, setDayOnly] = useState(false);
  const { date, issue, data } = selection;
  const result = compareListing(input, data, date, issue, dayOnly);
  const canSwitch = result.dayQty > 0 && result.dayQty < input.qty;
  const rows = [['Open', result.open], ['Close', result.close], ['High', result.high], ['Low', result.low]];
  const scale = Math.max(1, ...rows.map(([,p]) => Math.abs(p.delta)));
  const closeDelta = result.close.delta;
  const count = result.qty;
  const labels = ['All sales', 'Listing day only'];
  return <div className="ld-result">
    <div className="ld-heading">
      <div>
        <div className="ex-kicker">Your average exit · {count} {count === 1 ? 'share' : 'shares'}</div>
        <h4>{money(result.exit)} <span className={tone(result.returnOnIssue)}>{percent(result.returnOnIssue, 2, true)} vs issue</span></h4>
      </div>
      {canSwitch && <div className="ld-switch" role="group" aria-label="Sales included in comparison">
        {labels.map((name,i) => <button key={name} type="button" onClick={() => setDayOnly(i === 1)}
          aria-pressed={dayOnly === (i === 1)}>{name} ({i === 1 ? result.dayQty : input.qty})</button>)}
      </div>}
    </div>
    <p className="ld-story" aria-live="polite">
      {closeDelta === 0 ? 'Your sales matched the proceeds at the listing-day close.' :
        <>Your sales brought in <strong className={tone(closeDelta)}>{money(Math.abs(closeDelta))} {closeDelta > 0 ? 'more' : 'less'}</strong> than selling {count === 1 ? 'this share' : 'these shares'} at the listing-day close.</>}
    </p>
    {result.dayQty === 0 && <p className="ld-caption">You first sold on {dateText(input.first)}. This compares later sales with the date you selected.</p>}
    <div className="ld-matrix" role="table" aria-label="Exit compared with the selected session">
      <div role="row" className="ld-row ld-header">
        <span role="columnheader">Session</span><span role="columnheader">Price</span>
        <span role="columnheader">Vs issue</span><span role="columnheader">Exit difference</span>
      </div>
      {rows.map(([label,p]) =>
        <div role="row" className="ld-row" key={label}>
          <span role="rowheader">{label}</span>
          <span role="cell">{money(p.price)}</span>
          <span role="cell">{percent(p.change, 2, true)}<span className="ld-narrow" aria-hidden="true"> vs issue</span></span>
          <span role="cell" className={'ld-delta ' + tone(p.delta)}>
            <span aria-hidden="true" className="ld-track">
              <i style={{width: (Math.abs(p.delta)/scale*50) + '%', [p.delta < 0 ? 'right' : 'left']:'50%'}}/>
            </span><span className="ld-narrow" aria-hidden="true">Exit difference </span><b>{signed(p.delta)}</b>
          </span>
        </div>
      )}
    </div>
    <p className="ld-caption">A positive difference means your sales brought in more than selling at that price.
      {' '}High and low cover the full session. They may have occurred before your sale.</p>
    {(result.outside || input.mixedVenue) && <p className="ld-alert" role="status">
      {input.mixedVenue && 'Some sales used a different exchange. '}
      {result.outside && 'A sale on this date falls outside the reported daily range. '}
      Check the selected exchange and date before interpreting the differences.
    </p>}
    {input.latestBuy > date && <p className="ld-alert">Some purchases were recorded later. This is a price comparison only. You may not have held all these shares on listing day.</p>}
    <p className="ld-caption">{dateText(date)} · {input.security.exchange} · Yahoo Finance daily prices · {selection.source}</p>
  </div>;
}

function ListingForm({ input, history, busy, onBusy }) {
  const [date, setDate] = useState(input.first);
  const [issue, setIssue] = useState(input.unitCost.toFixed(2));
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(null);
  // A refreshed chart may have new split information. Keep the user's IPO
  // details, but require a new comparison against the fresh data.
  useEffect(() => {
    setSelection(null);
    setError('');
  }, [history?.fetchedAt]);

  useEffect(() => () => {
    if (active.current) {
      active.current.abort();
      active.current = null;
      onBusy(false);
    }
  }, [onBusy]);

  function edit(setter, value) {
    setter(value);
    setSelection(null);
    setError('');
  }

  async function compare(event) {
    event.preventDefault();
    if (busy || active.current) return;
    setError('');
    const controller = new AbortController();
    active.current = controller;
    let awaitingPrices = false;
    try {
      const price = Number(issue);
      const request = listingRequest(input, date, price);
      checkSplitInfo(history);
      // A second comparison of the same inputs explicitly refreshes the session.
      let data = null;
      let source = 'Fresh request';
      if (!selection) {
        if (coversListing(history, request) && history.candles.some(c => c.date === date)) {
          data = history;
          source = 'Loaded history';
        } else {
          data = readHistoryCache(request);
          if (data) source = 'Saved prices';
        }
      }
      if (!data) {
        setLoading(true);
        onBusy(true);
        awaitingPrices = true;
        data = await fetchExitHistory(request, controller.signal);
        awaitingPrices = false;
      }
      if (active.current !== controller) return;
      if (!data.candles.length) throw new Error('No prices were returned for this session. Check your listing date and exchange.');
      compareListing(input, data, date, price);
      if (source === 'Fresh request') saveHistoryCache(request, data);
      setSelection({ data, issue:price, date, source });
    } catch (err) {
      if (active.current !== controller) return;
      const keep = selection && awaitingPrices;
      if (!keep) setSelection(null);
      const message = err instanceof TypeError ? 'Could not reach the history service. Check your backend and retry.' : err.message;
      setError(message + (keep ? ' Showing the previous comparison.' : ''));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLoading(false);
        onBusy(false);
      }
    }
  }

  return <>
    <p className="ld-caption">Check the IPO details for <strong>{input.security.symbol} · {input.security.exchange}</strong>.
      {' '}We filled in your first sale date and average purchase cost. Edit either if it differs from the IPO.</p>
    <form className="ld-form" onSubmit={compare} aria-busy={loading}>
      <label>Listing date
        <input type="date" value={date} required max={input.first} disabled={loading}
          onChange={e => edit(setDate,e.target.value)}/>
      </label>
      <label>Issue price (₹)
        <input type="number" inputMode="decimal" value={issue} min="0.01" step="0.01" required disabled={loading}
          onChange={e => edit(setIssue,e.target.value)}/>
      </label>
      <button className="ex-btn" type="submit" disabled={loading || busy}>
        {loading ? 'Loading prices…' : selection ? 'Refresh comparison' : 'Compare this date'}
      </button>
    </form>
    {error && <p className="ld-alert" role="alert">{error}</p>}
    {selection && <ListingResult key={selection.date + selection.data.fetchedAt} input={input} selection={selection}/>}
  </>;
}

export default function ListingDay({ trade, transactions, security, history, busy, onBusy }) {
  const input = useMemo(() => {
    const orders = transactions.filter(o => o.symbol === trade.symbol).map(o => ({
      symbol:o.symbol, type:o.type, day:indianDate(o.date), exchange:o.exchange,
      qty:Number(o.qty), value:Number(o.totalValue)
    }));
    return listingInputs(trade, orders, security);
  }, [trade, transactions, security]);
  if (!input) return null;
  return <details className="ld-panel">
    <summary>
      <svg className="ld-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M3 4v16h18M7 15l4-5 4 3 6-8M16 5h5v5"/>
      </svg>
      <span>Listing-day comparison
        <small>Compare your exit with the open, close, high and low.</small>
      </span>
    </summary>
    <div className="ld-content">
      <ListingForm key={JSON.stringify([input.security,input.sales,input.unitCost])}
        input={input} history={history} busy={busy} onBusy={onBusy}/>
    </div>
  </details>;
}
