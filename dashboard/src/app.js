import './styles/exitlyticsPolish.css';
import { AccountGate, useAccount } from './Components/accountAccess';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Navbar from './Components/navbar';
import Home from './Components/home';
import CombinedBooks from './Components/CombinedBooks';
import Footer from './Components/footer';
import ImportModal from './Components/importModal';
import { calculateStockAnalytics } from './utils/tradeCalculations';
import { parseGrowwExcel } from './utils/excelParser';
import './styles/dashboard.css';
import { classifyDashboardTrade, indexOrdersBySymbol } from './utils/ipoClassification';
import { fetchMarketPrices } from './utils/marketApi';
import { resolveMarketSnapshot } from './utils/marketCache';
import { SAMPLE_BROKER_CSV, SAMPLE_CMP_CSV } from './data/sampleData';

// Both import formats produce the same dashboard row structure.
function getCategory(stock) {
  if (stock.status === 'INCOMPLETE') return 'incomplete';
  if (!stock.totalSoldQty) return 'holding';
  if (stock.currentPrice == null || stock.averageSellPrice == null) return 'unknown';
  if (stock.currentPrice > stock.averageSellPrice * 1.05) return 'early';
  if (stock.realizedPnL < 0) return 'cutloss';
  return 'optimal';
}

function toDashboardTrade(stock) {
  return {
    ...stock,
    id: `STOCK-${stock.symbol}`,
    category: getCategory(stock)
  };
}

// Existing custom CSV format describes paired, completed trades.
function parseTrades(brokerText, cmpText) {
  const cmpMap = new Map();
  cmpText.trim().split('\n').slice(1).forEach((line) => {
    const [symbol, cmp] = line.split(',').map((s) => s.trim());
    if (symbol) cmpMap.set(symbol.toUpperCase(), Number(cmp));
  });

  return brokerText.trim().split('\n').slice(1).map((line, idx) => {
    const [rawSymbol, name, qty, buy, sell, buyDate, sellDate] =
      line.split(',').map((s) => s.trim());
    if (!rawSymbol) return null;
    const symbol = rawSymbol.toUpperCase();
    const quantity = Number(qty);
    const buyPrice = Number(buy);
    const sellPrice = Number(sell);
    const currentPrice = cmpMap.get(symbol);

    if (![buyPrice, sellPrice, currentPrice].every((v) => Number.isFinite(v) && v > 0)) {
      throw new Error(`Invalid or missing price data for ${symbol}`);
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error(`Invalid quantity for ${symbol}`);
    }

    const soldCost = buyPrice * quantity;
    const realizedPnL = (sellPrice - buyPrice) * quantity;
    const missedProfit = Math.max(0, (currentPrice - sellPrice) * quantity);
    const lossAvoided = Math.max(0, (sellPrice - currentPrice) * quantity);
    const averageGraph = [
      { label: 'Avg Buy', price: buyPrice, type: 'BUY', qty: quantity },
      { label: 'Avg Sell', price: sellPrice, type: 'SELL', qty: quantity },
      { label: 'CMP', price: currentPrice, type: 'CMP' }
    ];
    const transactionGraph = [
      { label: 'Buy 1', price: buyPrice, type: 'BUY', qty: quantity, startDate: buyDate, endDate: buyDate, orderCount: 1 },
      { label: 'Sell 1', price: sellPrice, type: 'SELL', qty: quantity, startDate: sellDate, endDate: sellDate, orderCount: 1 },
      { label: 'CMP', price: currentPrice, type: 'CMP' }
    ];
    const stock = {
      id: `TRD-${idx + 101}`, symbol, name: name || symbol,
      totalBoughtQty: quantity, totalSoldQty: quantity,
      matchedSoldQty: quantity, holdingQty: 0, holdingCost: 0,
      averageBuyPrice: buyPrice, averageSellPrice: sellPrice,
      averageSoldBuyPrice: buyPrice, averageHoldingPrice: null,
      currentPrice, soldCost, matchedSellValue: sellPrice * quantity,
      realizedPnL, unrealizedPnL: 0, totalPnL: realizedPnL,
      realizedReturn: realizedPnL / soldCost * 100,
      unrealizedReturn: null, holdingValue: 0,
      missedProfit, lossAvoided, unmatchedSellQty: 0,
      status: 'FULLY EXITED', averageGraph, transactionGraph
    };
    return { ...stock, category: getCategory(stock) };
  }).filter(Boolean);
}

// KPIs use all rows, not just the filtered table.
function buildPortfolioMetrics(trades) {
  const exited = trades.filter((t) => t.status === 'FULLY EXITED');
  const wins = exited.filter((t) => t.realizedPnL > 0).length;
  const losses = exited.filter((t) => t.realizedPnL < 0).length;
  const breakEven = exited.length - wins - losses;
  const sold = trades.filter((t) => t.totalSoldQty > 0);
  const pricedSales = sold.filter((t) => t.missedProfit != null && t.status !== 'INCOMPLETE');
  const incompleteCount = trades.filter((t) => t.status === 'INCOMPLETE').length;
  const totalRealized = trades.reduce((sum, t) => sum + t.realizedPnL, 0);
  const totalMissed = pricedSales.length || !sold.length
    ? pricedSales.reduce((sum, t) => sum + t.missedProfit, 0)
    : null;
  const fullCoverage = pricedSales.length === sold.length && incompleteCount === 0;
  return {
    totalRealized, totalMissed, totalTrades: exited.length,
    wins, losses, breakEven, incompleteCount,
    winRate: exited.length ? Math.round(wins / exited.length * 100) : null,
    oppRatio: fullCoverage && totalMissed != null && totalRealized !== 0
      ? Math.round(totalMissed / Math.abs(totalRealized) * 100) : null,
    pricedSalesCount: pricedSales.length,
    soldCount: sold.length,
    fullCoverage
  };
}

// Rebuild the existing analytics from saved inputs. Test quotes are only used on explicit import.
function prepareReport(report) {
  const data = report?.data;
  if (data?.type === 'groww') {
    const orders = data.orders.map(order => {
      if (!order.__exitDate) return order;
      const rest = { ...order };
      delete rest.__exitDate;
      return { ...rest, date:new Date(order.date) };
    });
    const cached = resolveMarketSnapshot(orders);
    return {
      rawTransactions: orders, isExcelMode:true, csvTrades:[], brokerFileName:data.name,
      prices:(cached?.prices || {}), snapshot:cached,
      cmpName:cached ? 'Yahoo Finance · cached daily close' : 'Not fetched',
      source:cached ? 'Yahoo Finance — cached closing prices, not live' : 'Market prices not fetched — use Refresh Prices'
    };
  }
  return {
    rawTransactions:[], isExcelMode:false,
    csvTrades:parseTrades(data?.broker || SAMPLE_BROKER_CSV, data?.cmp || SAMPLE_CMP_CSV),
    brokerFileName:data?.name || 'Zerodha_Trades_Q1.csv (demo)', prices:{}, snapshot:null,
    cmpName:data?.cmpName || 'Demo CMP (sample)',
    source:data ? 'Imported CMP — not a live feed' : 'Demo prices — not live'
  };
}

export default function App() {
  return <AccountGate><ReportApp/></AccountGate>;
}

function ReportApp() {
  const account = useAccount();
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice || notice.error) return undefined;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [initial] = useState(() => prepareReport(account.report));
  const { rawTransactions, isExcelMode, csvTrades, brokerFileName } = initial;
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [journalSearch, setJournalSearch] = useState('');
  const [tradeScope, setTradeScope] = useState('all');
  const [classOverrides, setClassOverrides] = useState(account.report?.overrides || {});
  const [tableFilter, setTableFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('');
  const [cmpData, setCmpData] = useState(initial.prices);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [marketSnapshot, setMarketSnapshot] = useState(initial.snapshot);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const refreshRef = useRef(null);
  useEffect(() => {
    const warn = () => setRefreshError('Could not save the market cache. Prices may be unavailable after reload.');
    window.addEventListener('exitlytics-cache-error', warn);
    return () => window.removeEventListener('exitlytics-cache-error', warn);
  }, []);
  const [cmpFileName, setCmpFileName] = useState(initial.cmpName);
  const [priceSource, setPriceSource] = useState(initial.source);

  // Recompute all analytics when the imported transactions or price map changes.
  const trades = useMemo(() => isExcelMode
    ? calculateStockAnalytics(rawTransactions, cmpData).map(toDashboardTrade)
    : csvTrades, [isExcelMode, rawTransactions, cmpData, csvTrades]);

  const classifiedTrades = useMemo(() => {
    const orders = indexOrdersBySymbol(rawTransactions);
    return trades.map((trade) => classifyDashboardTrade(trade,
      isExcelMode ? (orders.get(trade.symbol) || []) : null,
      classOverrides[trade.id]));
  }, [trades, rawTransactions, isExcelMode, classOverrides]);

  const scopeCounts = useMemo(() => ({ all: classifiedTrades.length,
    ipo: classifiedTrades.filter((t) => t.tradeKind === 'ipo').length,
    stock: classifiedTrades.filter((t) => t.tradeKind === 'stock').length
  }), [classifiedTrades]);
  const scopedTrades = useMemo(() => tradeScope === 'all' ? classifiedTrades :
    classifiedTrades.filter((t) => t.tradeKind === tradeScope), [classifiedTrades, tradeScope]);
  const summaryMetrics = useMemo(() => buildPortfolioMetrics(scopedTrades), [scopedTrades]);

  const changeScope = (scope) => {
    setTradeScope(scope);
    setSelectedId('');
    setTableFilter('all');
    setSearchQuery('');
  };
  const changeClassification = async (id, value) => {
    try { await account.classify(id, value); }
    catch (err) { setNotice({ error:true, text:err.message }); return false; }
    setNotice({text:account.saved ? 'Classification saved.' : 'Classification updated for this session.'});
    setClassOverrides((previous) => {
      const next = { ...previous };
      if (value === 'auto') delete next[id];
      else next[id] = value;
      return next;
    });
  };

  const filteredTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTrades.filter((t) => {
      const matchesSearch = t.symbol.toLowerCase().includes(q) || (t.name || '').toLowerCase().includes(q);
      return matchesSearch && (tableFilter === 'all' || t.category === tableFilter);
    });
  }, [scopedTrades, searchQuery, tableFilter]);

  // Never show a stock that is hidden by the current search/filter.
  const selectedTrade = filteredTrades.find((t) => t.id === selectedId) || filteredTrades[0];

  useEffect(() => () => {
    refreshRef.current?.abort();
    refreshRef.current = null;
  }, []);

  const handleRefreshPrices = async () => {
    if (!isExcelMode || !rawTransactions.length || refreshRef.current) return;
    const controller = new AbortController();
    refreshRef.current = controller;
    setRefreshing(true);
    setRefreshError('');
    try {
      const timeout = setTimeout(() => controller.abort(), 90000);
      let fresh;
      try { fresh = await fetchMarketPrices(rawTransactions, controller.signal); }
      finally { clearTimeout(timeout); }
      if (controller.signal.aborted) throw new Error('Price refresh timed out.');
      if (refreshRef.current !== controller) return;
      const snapshot = resolveMarketSnapshot(rawTransactions, fresh);
      if (!snapshot) throw new Error('No usable market prices returned.');
      // Only real provider quotes are eligible for the cache..
      setCmpData(snapshot.prices);
      setMarketSnapshot(snapshot);
      setCmpFileName(snapshot.cachedSymbols.length ? 'Yahoo Finance · includes cached closes' : 'Yahoo Finance · daily close');
      setPriceSource('Yahoo Finance — daily closing price, not live');
    } catch (error) {
      if (refreshRef.current !== controller) return;
      setRefreshError(controller.signal.aborted ? 'Price refresh timed out.' : error instanceof TypeError
        ? 'Cannot reach market backend. Start it with npm start and check the dashboard origin.'
        : (error.message || 'Market refresh failed.'));
    } finally {
      if (refreshRef.current === controller) {
        refreshRef.current = null;
        setRefreshing(false);
      }
    }
  };

  const selectedQuote = marketSnapshot?.quotes[selectedTrade?.symbol];
  const selectedPriceSource = marketSnapshot
    ? selectedQuote
      ? `Yahoo Finance · ${selectedQuote.ticker} · Close: ${selectedQuote.priceDate}${marketSnapshot.cachedSymbols.includes(selectedTrade.symbol) ? " · Cached" : ""}`
      : 'Yahoo Finance — closing price unavailable for this security'
    : priceSource;

  const handleReset = async () => {
    try { await account.reset(); } catch (err) { setNotice({ error:true, text:err.message }); }
  };
  const handleImportClick = () => setIsImportModalOpen(true);
  const handleExcelImport = async (file) => {
    if (!file || !/\.xlsx$/i.test(file.name)) throw new Error('Select a Groww order history .xlsx file.');
    if (file.size === 0) throw new Error('This workbook is empty. Choose the downloaded Groww order history.');
    const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (signature[0] !== 80 || signature[1] !== 75 || signature[2] !== 3 || signature[3] !== 4)
      throw new Error('This is not a readable XLSX workbook. Export a fresh copy from Groww.');
    const transactions = await parseGrowwExcel(file);
    const cached = resolveMarketSnapshot(transactions);
    const prices = (cached?.prices || {});
    const analytics = calculateStockAnalytics(transactions, prices);
    if (!analytics.length) throw new Error('No valid stock analytics found.');

    // Preserve dates while passing the parsed orders through JSON.
    const orders = transactions.map(row => row.date instanceof Date
      ? { ...row, date:row.date.toISOString(), __exitDate:true } : row);
    return { type:'groww', name:file.name, orders };
  };

  const handleImport = async (brokerText, cmpText, brokerName, cmpName) => {
    if (!parseTrades(brokerText, cmpText).length) throw new Error('No valid trades found in the CSV file.');
    return { type:'csv', name:brokerName, cmpName, broker:brokerText, cmp:cmpText };
  };

  return (
    <div className="tl-app">
      {notice && <div className="x13-notice" role={notice.error ? 'alert' : 'status'}>
        <span>{notice.text}</span><button type="button" onClick={() => setNotice(null)}>Dismiss</button>
      </div>}
      <Navbar searchQuery={activeTab === 'journal' ? journalSearch : searchQuery}
        setSearchQuery={activeTab === 'journal' ? setJournalSearch : setSearchQuery}
        onImportClick={handleImportClick} />

      {!account.report && (
        <aside className="ex-demo-note" aria-label="Demo mode">
          <div><strong>Sample portfolio</strong>
            {account.user
              ? (account.reports?.length ? 'Open a saved portfolio from your account menu or import trades.' : 'Import your first workbook to see your own trades.')
              : 'Guest imports last only for this session. Sign in to save a portfolio.'}
          </div>
          <button type="button" aria-haspopup="dialog" onClick={handleImportClick}>Import workbook</button>
        </aside>
      )}

      {/* One Home component for both data sources. */}
      <CombinedBooks onSaved={(key,value)=>setClassOverrides(previous=>{
        const next={...previous};
        if(value==='auto') delete next[key];
        else next[key]=value;
        return next;
      })}/>
      <Home
        clearLedger={() => changeScope('all')}
        journalTrades={classifiedTrades} journalSearch={journalSearch} setJournalSearch={setJournalSearch}
        activeTab={activeTab} setActiveTab={setActiveTab}
        tradesCount={isExcelMode ? rawTransactions.length : trades.length}
        brokerFileName={brokerFileName} cmpFileName={cmpFileName}
        onReset={handleReset} summaryMetrics={summaryMetrics}
        filteredTrades={filteredTrades} selectedTrade={selectedTrade}
        setSelectedId={setSelectedId} tableFilter={tableFilter}
        setTableFilter={setTableFilter} priceSource={selectedPriceSource}
        marketRefreshEnabled={isExcelMode && rawTransactions.length > 0}
        onRefreshPrices={handleRefreshPrices} refreshing={refreshing}
        marketSnapshot={marketSnapshot} refreshError={refreshError}
        rawTransactions={rawTransactions} isExcelMode={isExcelMode}
        ipoTrades={classifiedTrades.filter(t => t.tradeKind === "ipo")}
        keyboardEnabled={!isImportModalOpen}
        tradeScope={tradeScope} setTradeScope={changeScope} scopeCounts={scopeCounts}
        onClassificationChange={changeClassification}
      />
      <Footer />
      {isImportModalOpen && (
        <ImportModal
          onClose={() => setIsImportModalOpen(false)}
          onExcelImport={handleExcelImport}
          onCsvImport={handleImport}
        />
      )}
    </div>
  );
}
