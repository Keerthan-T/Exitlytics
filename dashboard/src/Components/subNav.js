import React from 'react';
import { LineChart, Layers, FileSpreadsheet, RefreshCw, RotateCcw, AlertTriangle } from 'lucide-react';

const indiaDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata'
});

function snapshotInfo(snapshot) {
  const dates = [...new Set(Object.values(snapshot.quotes || {}).map(q => q.priceDate))]
    .filter(date => date && Number.isFinite(Date.parse(date))).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const shown = date => indiaDate.format(new Date(date));
  const range = !first ? null : first === last ? shown(first) : shown(first) + ' – ' + shown(last);
  const retrieved = new Date(snapshot.fetchedAt);
  const fetchedAt = snapshot.fetchedAt && Number.isFinite(retrieved.getTime())
    ? retrieved.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
    : null;

  // Compare calendar dates in India, including when the browser uses a different time zone.
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata'
  }).formatToParts(new Date());
  const part = type => parts.find(p => p.type === type).value;
  const today = [part('year'), part('month'), part('day')].join('-');
  const age = first ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(first)) / 86400000)) : null;
  return { range, fetchedAt, age };
}

function PriceStatus({ marketSnapshot: snapshot, refreshing, refreshError }) {
  if (!snapshot && !refreshing && !refreshError) return null;
  const { range, fetchedAt, age } = snapshot ? snapshotInfo(snapshot) : {};
  const cached = snapshot?.cachedSymbols?.length || 0;
  return (
    <div className="tl-market-status" aria-live="polite">
      {refreshing && <span>Retrieving closing prices…</span>}
      {snapshot && <div className="exd-snapshot">
        <span className="exd-coverage">{snapshot.pricedCount}/{snapshot.requestedCount} priced</span>
        {range && <span>Market date <b>{range}</b></span>}
        {fetchedAt && <span>Retrieved <b>{fetchedAt} IST</b></span>}
        {age != null && <span>Oldest close <b>{age === 0 ? 'today' : age + (age === 1 ? ' day ago' : ' days ago')}</b></span>}
      </div>}
      {cached > 0 && <span className="tl-market-warning exd-cache">
        <AlertTriangle size={15} aria-hidden="true" />
        <span>{cached} cached · {snapshot.freshCount} newly fetched. Saved prices may be outdated.</span>
      </span>}
      {snapshot?.cacheWriteFailed && <span className="tl-market-warning">Browser storage unavailable. New prices may not persist.</span>}
      {!!snapshot?.missing?.length && <span className="tl-market-warning">Missing (N/A): {snapshot.missing.map(item => item.symbol).join(', ')}</span>}
      {refreshError && <span role="alert" className="tl-market-warning">{refreshError} Previous price state retained. Retry using Refresh prices.</span>}
    </div>
  );
}

export default function SubNav({ activeTab, setActiveTab, tradesCount, journalCount = tradesCount, brokerFileName, cmpFileName, onReset,
  marketRefreshEnabled, onRefreshPrices, refreshing, marketSnapshot, refreshError }) {
  return (
    <div className="tl-subnav">
      <div className="tl-subnav-tabs" role="group" aria-label="Dashboard view">
        {[['overview', 'Dashboard Analytics', LineChart], ['journal', 'Trade Journal', Layers]].map(([id, label, Icon]) =>
          <button type="button" key={id} className={'tl-subnav-tab' + (activeTab === id ? ' is-active' : '')}
            aria-pressed={activeTab === id} onClick={() => setActiveTab(id)}>
            <Icon size={17} aria-hidden="true" />
            <span>{label}{id === 'journal' && ' (' + journalCount + ')'}</span>
          </button>)}
      </div>
      <div className="exd-sources">
        <span className="exd-file">
          <FileSpreadsheet size={17} aria-hidden="true" />
          <span className="exd-source-label">Orders</span>
          <strong title={brokerFileName}>{brokerFileName}</strong>
          <span className="exd-count">{tradesCount} {tradesCount === 1 ? 'trade' : 'trades'}</span>
        </span>
        <span className="exd-source"><span>CMP source</span> <strong title={cmpFileName}>{cmpFileName}</strong></span>
      </div>
      <div className="exd-actions">
        {marketRefreshEnabled && <button type="button" className="tl-market-refresh" onClick={onRefreshPrices}
          disabled={refreshing} aria-busy={!!refreshing}>
          <RefreshCw size={17} aria-hidden="true" className={refreshing ? 'tl-market-spin' : ''} />
          {refreshing ? 'Refreshing…' : 'Refresh prices'}
        </button>}
        <button type="button" className="tl-subnav-reset" onClick={onReset} title="Replace the current report with the sample trades">
          <RotateCcw size={17} aria-hidden="true" />Reset demo
        </button>
      </div>
      {marketRefreshEnabled && <PriceStatus marketSnapshot={marketSnapshot} refreshing={refreshing} refreshError={refreshError} />}
    </div>
  );
}
