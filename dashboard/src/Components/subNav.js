import React from 'react';
import { LineChart, Layers, FileSpreadsheet, FileText, RotateCcw } from 'lucide-react';

export default function SubNav({ activeTab, setActiveTab, tradesCount, brokerFileName, cmpFileName, onReset,
  marketRefreshEnabled, onRefreshPrices, refreshing, marketSnapshot, refreshError }) {
  const dates = marketSnapshot ? [...new Set(Object.values(marketSnapshot.quotes).map(q => q.priceDate))].sort() : [];
  const dateRange = dates.length > 1 ? `${dates[0]} – ${dates[dates.length - 1]}` : dates[0];
  const fetchedAt = marketSnapshot && new Date(marketSnapshot.fetchedAt).toLocaleString('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  });
  return (
    <div className="tl-subnav">
      <div className="tl-subnav-tabs">
        <button type="button" className={`tl-subnav-tab ${activeTab === 'overview' ? 'is-active' : ''}`} onClick={() => setActiveTab('overview')}>
          <LineChart size={14} /><span>Dashboard Analytics</span>
        </button>
        <button type="button" className={`tl-subnav-tab ${activeTab === 'journal' ? 'is-active' : ''}`} onClick={() => setActiveTab('journal')}>
          <Layers size={14} /><span>Trade Journal ({tradesCount})</span>
        </button>
      </div>
      <div className="tl-subnav-badges">
        <span className="tl-subnav-badge"><FileSpreadsheet size={14} className="tl-point-buy" />Orders: <strong>{brokerFileName}</strong> ({tradesCount} trades)</span>
        <span className="tl-subnav-badge"><FileText size={14} className="tl-point-cmp" />CMP source: <strong>{cmpFileName}</strong></span>
        {marketRefreshEnabled && <button type="button" className="tl-market-refresh" onClick={onRefreshPrices} disabled={refreshing} aria-busy={refreshing}>
          <RotateCcw size={14} className={refreshing ? 'tl-market-spin' : ''} />
          {refreshing ? 'Fetching prices…' : 'Refresh Prices'}
        </button>}
        <button type="button" className="tl-subnav-reset" onClick={onReset} title="Reset to default sample files"><RotateCcw size={14} />Reset Demo</button>
      </div>
      {marketRefreshEnabled && <div className="tl-market-status" aria-live="polite">
        {refreshing && <span>Retrieving closing prices for all imported securities…</span>}
        {marketSnapshot && <span>{marketSnapshot.pricedCount}/{marketSnapshot.requestedCount} priced · Market date: {dateRange} · Retrieved: {fetchedAt} IST</span>}
        {!!marketSnapshot?.missing.length && <span className="tl-market-warning">Missing (N/A): {marketSnapshot.missing.map(item => item.symbol).join(', ')}</span>}
        {refreshError && <span role="alert" className="tl-market-warning">{refreshError} Previous price state retained. Retry using Refresh Prices.</span>}
      </div>}
    </div>
  );
}
