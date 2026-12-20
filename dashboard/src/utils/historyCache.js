import { accountCache } from './accountCache';
import { validateHistory } from './historyApi';

export const HISTORY_CACHE_KEY = 'tradelens:yahoo:daily-history:v1';
const MAX_ENTRIES = 30;
function getStorage(storage) {
  return storage === undefined ? accountCache('history') : storage;
}
// Cache market candles, not order history or computed personal trade metrics.
function keyFor({ security, startDate, endDate }) {
  return JSON.stringify([security.symbol, security.exchange, security.isin || '', security.yahooSymbol || '', startDate, endDate]);
}
function readEntries(storage) {
  try {
    const data = JSON.parse(storage?.getItem(HISTORY_CACHE_KEY) || '{}');
    return data?.version === 1 && Array.isArray(data.entries) ? data.entries : [];
  } catch { return []; }
}
export function readHistoryCache(plan, storage = getStorage()) {
  if (!plan) return null;
  try {
    const entry = readEntries(storage).find(e => e?.key === keyFor(plan));
    if (!entry) return null;
    const history = validateHistory(plan, entry.history);
    return history.candles.length ? history : null;
  } catch { return null; }
}
export function saveHistoryCache(plan, history, storage = getStorage()) {
  try {
    if (!storage) return false;
    const validated = validateHistory(plan, history);
    if (!validated.candles.length) return false;
    const key = keyFor(plan);
    const entries = readEntries(storage).filter(e => e && e.key !== key);
    entries.unshift({ key, history: validated });
    storage.setItem(HISTORY_CACHE_KEY, JSON.stringify({ version: 1, entries: entries.slice(0, MAX_ENTRIES) }));
    return true;
  } catch { return false; }
}
