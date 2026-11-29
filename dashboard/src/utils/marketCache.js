import { buildSecurities } from './marketApi.js';

// Only provider quotes are persisted. Never store broker orders or test prices here.
export const MARKET_CACHE_KEY = 'tradelens:yahoo:daily-close:v1';
const identityKey = ({ symbol, exchange, isin }) => JSON.stringify([symbol, exchange, isin || '']);

function getStorage(storage) {
  if (storage !== undefined) return storage;

  try {
    return typeof window !== 'undefined'
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
}

function readEntries(storage) {
  try {
    const data = JSON.parse(getStorage(storage)?.getItem(MARKET_CACHE_KEY) || '{}');
    return data?.version === 1 && data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries)
      ? data.entries : {};
  } catch { return {}; }
}

function validQuote(quote, security) {
  return quote && quote.symbol === security.symbol && quote.exchange === security.exchange &&
    (quote.isin || '') === (security.isin || '') && Number.isFinite(quote.closePrice) && quote.closePrice > 0 &&
    typeof quote.ticker === 'string' && quote.ticker.endsWith(security.exchange === 'NSE' ? '.NS' : '.BO') &&
    /^\d{4}-\d{2}-\d{2}$/.test(quote.priceDate || '') && Number.isFinite(Date.parse(quote.priceDate)) &&
    Number.isFinite(Date.parse(quote.retrievedAt));
}

// Import: cache only, zero network requests. Refresh: fresh quotes win unless older
// than an existing close; retain matching cached quotes for missing responses.
export function resolveMarketSnapshot(transactions, fresh = null, storage) {
  const { securities, skipped } = buildSecurities(transactions);
  const entries = readEntries(storage);
  const prices = Object.create(null), quotes = Object.create(null), missing = [...skipped];
  const cachedSymbols = [];
  let freshCount = 0;
  for (const security of securities) {
    const key = identityKey(security);
    const old = entries[key];
    const cached = validQuote(old, security) ? old : null;
    const candidate = fresh?.quotes?.[security.symbol];
    const incoming = validQuote(candidate, security) ? candidate : null;
    let chosen;
    if (incoming && (!cached || incoming.priceDate >= cached.priceDate)) {
      chosen = incoming;
      entries[key] = incoming;
      freshCount++;
    } else if (cached) {
      chosen = cached;
      cachedSymbols.push(security.symbol);
    }
    if (!chosen) {
      missing.push({ symbol: security.symbol, reason: fresh?.missing?.find(item => item.symbol === security.symbol)?.reason || 'No saved daily close' });
      continue;
    }
    quotes[security.symbol] = chosen;
    prices[security.symbol] = chosen.closePrice;
  }
  const pricedCount = Object.keys(prices).length;
  if (!pricedCount) return null;
  let cacheWriteFailed = false;
  if (fresh && freshCount) {
    try {
      const target = getStorage(storage);
      if (!target) throw new Error('Browser storage unavailable');
      // Bound the cache; old entries will be refetched if needed.
      const recent = Object.entries(entries).filter(([, q]) => Number.isFinite(Date.parse(q?.retrievedAt)))
        .sort((a, b) => Date.parse(b[1].retrievedAt) - Date.parse(a[1].retrievedAt)).slice(0, 1000);
      target.setItem(MARKET_CACHE_KEY, JSON.stringify({ version: 1, entries: Object.fromEntries(recent) }));
    } catch { cacheWriteFailed = true; }
  }
  const fetchedAt = Object.values(quotes).map(q => q.retrievedAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  return { prices, quotes, missing, fetchedAt, requestedCount: securities.length + skipped.length,
    pricedCount, freshCount, cachedSymbols, cacheWriteFailed };
}
