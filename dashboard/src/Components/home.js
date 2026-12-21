import React, { useEffect, useState } from 'react';
import TradeJournal from './tradeJournal';
import SubNav from './subNav';
import KpiCards from './kpiCards';
import TradeTable from './tradeTable';
import TradeChart from './tradeChart';
import IpoHistoryPanel from './ipoHistoryPanel';

export default function Home({
  activeTab, setActiveTab, tradesCount, brokerFileName, cmpFileName,
  onReset, summaryMetrics, filteredTrades, selectedTrade, clearLedger,
  setSelectedId, tableFilter, setTableFilter, priceSource,
  keyboardEnabled = true, tradeScope, setTradeScope, scopeCounts, onClassificationChange,
  marketRefreshEnabled, onRefreshPrices, refreshing, marketSnapshot, refreshError,
  rawTransactions, isExcelMode, journalTrades, journalSearch, setJournalSearch
}) {
  const journalOpen = activeTab === 'journal';
  const [visited, setVisited] = useState(journalOpen);
  function changeTab(tab) {
    if (tab === 'journal') setVisited(true);
    setActiveTab(tab);
  }

  useEffect(() => {
    if (!keyboardEnabled || journalOpen) return;
    const handleKeyDown = (event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.defaultPrevented) return;
      const target = event.target;
      // Do not intercept typing, menus, or other interactive controls.
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], button:not([data-stock-select]), a, [role="slider"]')) return;
      if (!filteredTrades.length) return;
      const current = filteredTrades.findIndex((t) => t.id === selectedTrade?.id);
      const next = current < 0 ? 0 : Math.max(0, Math.min(filteredTrades.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)));
      event.preventDefault();
      if (next !== current) setSelectedId(filteredTrades[next].id);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keyboardEnabled, journalOpen, filteredTrades, selectedTrade?.id, setSelectedId]);

  return (
    <div className={'container-fluid p-4' + (journalOpen ? ' tj-open' : '')}>
      <SubNav activeTab={activeTab} setActiveTab={changeTab} tradesCount={tradesCount}
        journalCount={isExcelMode ? tradesCount : tradesCount * 2} brokerFileName={brokerFileName} cmpFileName={cmpFileName} onReset={onReset}
        marketRefreshEnabled={marketRefreshEnabled} onRefreshPrices={onRefreshPrices}
        refreshing={refreshing} marketSnapshot={marketSnapshot} refreshError={refreshError} />
      {/* Both views retain their state. Never apply a ledger verdict filter to the journal. */}
      {visited && <TradeJournal active={journalOpen} trades={journalTrades} orders={rawTransactions}
        excel={isExcelMode} fileName={brokerFileName} query={journalSearch} setQuery={setJournalSearch} />}
      <div className="tl-scope-bar mt-4">
        <div className="tl-scope-tabs" role="group" aria-label="Trade type">
          {[['all', 'All Trades'], ['ipo', 'IPO Trades'], ['stock', 'Regular Stocks']].map(([key, label]) => (
            <button key={key} type="button" className={`tl-scope-tab ${tradeScope === key ? 'is-active' : ''}`}
              aria-pressed={tradeScope === key} onClick={() => setTradeScope(key)}>{label} ({scopeCounts[key]})</button>
          ))}
        </div>
        <span className="small text-secondary">IPO detection is estimated from cost and exit dates; use the ledger’s more options button to adjust a classification.</span>
      </div>
      {/* All three scopes share this layout. Only the trade data changes. */}
      <div className="mt-4"><KpiCards summaryMetrics={summaryMetrics} /></div>

      <div className="tl-dashboard-grid mt-4">
        <div className="tl-ledger-column">
          <div className="tl-ledger-frame">
            <TradeTable clearLedger={clearLedger} trades={filteredTrades} selectedId={selectedTrade?.id} onSelect={setSelectedId} tableFilter={tableFilter} setTableFilter={setTableFilter} onClassificationChange={onClassificationChange} />
          </div>
        </div>
        <div className="tl-chart-column">
          <TradeChart transactions={rawTransactions} trade={selectedTrade} priceSource={priceSource} />
        </div>
      </div>
      {/* Keep the updated exit analysis beneath the original dashboard. */}
      <IpoHistoryPanel trade={selectedTrade} transactions={rawTransactions} enabled={isExcelMode} />
    </div>
  );
}
