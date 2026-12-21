// Keep the provider and network logic separate from dashboard calculations.
const BASE_URL = process.env.NODE_ENV === 'production' ? '' : (process.env.REACT_APP_MARKET_API_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');

export function buildSecurities(transactions) {
  const bySymbol = new Map();
  for (const order of transactions) {
    const symbol = String(order.symbol || '').trim().toUpperCase();
    const exchange = String(order.exchange || '').trim().toUpperCase();
    const isin = String(order.isin || '').trim().toUpperCase();
    if (!bySymbol.has(symbol)) bySymbol.set(symbol, { exchanges: new Set(), isins: new Set() });
    const entry = bySymbol.get(symbol);
    if (['NSE', 'BSE'].includes(exchange)) entry.exchanges.add(exchange);
    if (isin) entry.isins.add(isin);
  }
  const securities = [], skipped = [];
  for (const [symbol, entry] of bySymbol) {
    if (!/^[A-Z0-9&_-]{1,40}$/.test(symbol) || !entry.exchanges.size || entry.isins.size > 1 || [...entry.isins].some(v => !/^IN[A-Z0-9]{9}[0-9]$/.test(v))) {
      skipped.push({ symbol, reason: 'Unsupported or conflicting security identity' });
      continue;
    }
    const isin = [...entry.isins][0] || '';
    // NSE Ltd is a company listed on BSE, not an NSE-listed equity.
    // Preserve the orderbook symbol; change only the market-data listing.
    const isNseLtd = isin === 'INE721I01024' || (symbol === 'NSE' && !isin);
    if (isNseLtd) {
      securities.push({ symbol, exchange: 'BSE', isin, yahooSymbol: 'NSE' });
      continue;
    }
    // The analytics engine groups by symbol. Choose NSE if it appears in the report.
    securities.push({ symbol, exchange: entry.exchanges.has('NSE') ? 'NSE' : 'BSE', isin });
  }
  return { securities, skipped };
}

export async function fetchMarketPrices(transactions, signal) {
  const { securities, skipped } = buildSecurities(transactions);
  if (!securities.length) throw new Error('No supported NSE or BSE securities found in the imported report.');
  const prices = Object.create(null), quotes = Object.create(null), missing = [...skipped];
  let fetchedAt = null;
  // The backend accepts at most 50 securities per request. Run batches sequentially.
  for (let i = 0; i < securities.length; i += 50) {
    const batch = securities.slice(i, i + 50);
    const response = await fetch(`${BASE_URL}/api/market/quotes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ securities: batch }), signal
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error || `Market backend returned HTTP ${response.status}.`);
    if (result?.source !== 'Yahoo Finance' || result.priceType !== 'daily_close' || !result.quotes || !result.prices || !Number.isFinite(Date.parse(result.fetchedAt))) {
      throw new Error('Unexpected market data response. Check the Yahoo Finance backend version.');
    }
    fetchedAt = result.fetchedAt;
    for (const security of batch) {
      const { symbol, exchange } = security;
      const quote = result.quotes[symbol];
      const price = result.prices[symbol];
      if (!Number.isFinite(price) || price <= 0 || quote?.closePrice !== price || quote?.symbol !== symbol || quote?.exchange !== exchange || (quote?.isin || '') !== security.isin || !/^\d{4}-\d{2}-\d{2}$/.test(quote?.priceDate || '')) {
        missing.push({ symbol, reason: result.missing?.find(item => item.symbol === symbol)?.reason || 'No usable daily close' });
        continue;
      }
      prices[symbol] = price;
      quotes[symbol] = { ...quote, retrievedAt: result.fetchedAt };
    }
  }
  if (!Object.keys(prices).length) throw new Error('Yahoo Finance returned no usable prices. Existing dashboard prices were not changed.');
  return { prices, quotes, missing, fetchedAt, requestedCount: securities.length + skipped.length, pricedCount: Object.keys(prices).length };
}
