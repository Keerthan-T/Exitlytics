// Calendar dates use Indian time. Never compare a daily high/low on the sale day:
// the price may have occurred before the execution.
const DAY = 86400000;
const HORIZONS = [7, 30, 90];
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export function indianDate(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? value : null;
  }
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms + 330 * 60000).toISOString().slice(0, 10) : null;
}
export function addDays(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
}
export function buildExitPlan(trade, transactions, security, now = new Date()) {
  if (!trade || trade.tradeKind !== 'ipo' || trade.status !== 'FULLY EXITED' || !security) return null;
  const orders = transactions.filter(o => o.symbol === trade.symbol && o.type === 'SELL');
  const sales = orders.map(o => ({ date: indianDate(o.date), qty: o.qty, price: o.totalValue / o.qty }));
  if (!sales.length || sales.some(s => !s.date || !Number.isFinite(s.qty) || s.qty <= 0 || !Number.isFinite(s.price) || s.price <= 0)) return null;
  sales.sort((a, b) => a.date.localeCompare(b.date));
  const totalQty = sales.reduce((sum, s) => sum + s.qty, 0);
  if (totalQty !== trade.matchedSoldQty || totalQty !== trade.totalSoldQty) return null;
  const startDate = sales[0].date;
  const lastCompletedDay = addDays(indianDate(now), -1);
  // The backend limits the length of a request, not the age of a trade.
  // Only fetch the data needed for the longest post-sale analysis window.
  const horizonEnd = addDays(sales[sales.length - 1].date, Math.max(...HORIZONS));
  const endDate = horizonEnd < lastCompletedDay ? horizonEnd : lastCompletedDay;
  if (startDate >= endDate || Date.parse(endDate) - Date.parse(startDate) > 365 * DAY) return null;
  return { security, startDate, endDate, sales, totalQty,
    key: JSON.stringify([security, startDate, endDate, sales]) };
}

// Quantity-weighted ranking of each execution price among later daily closes.
// 100 = at or above every observed close, 0 = below every close; ties count half.
// This is hindsight comparison, not a predictive score or probability.
export function analyzeExitHistory(plan, history) {
  if (!plan || !history || !Array.isArray(history.candles)) throw new Error('No historical data available.');
  if (history.hasSplit || history.candles.some(c => c.split > 0 || c.split == null)) {
    return { warning: 'Stock split detected or split information unavailable. Price comparisons are disabled until the execution prices can be normalized.', windows: [] };
  }
  const rows = history.candles.filter(c => c.date >= plan.startDate && c.date <= plan.endDate);
  const windows = HORIZONS.map(days => {
    let coveredQty = 0, peakMissed = 0, troughAvoided = 0, lastDelta = 0, rankSum = 0;
    let highest = -Infinity, lowest = Infinity, countMin = Infinity, countMax = 0;
    const fullWindow = plan.sales.every(s => addDays(s.date, days) <= plan.endDate);
    for (const sale of plan.sales) {
      const horizon = addDays(sale.date, days);
      const candles = rows.filter(c => c.date > sale.date && c.date <= horizon);
      if (!candles.length) continue;
      const hi = Math.max(...candles.map(c => c.high));
      const lo = Math.min(...candles.map(c => c.low));
      const last = candles[candles.length - 1].close;
      const rank = 100 * candles.reduce((sum, c) => sum + (c.close < sale.price ? 1 : c.close === sale.price ? 0.5 : 0), 0) / candles.length;
      coveredQty += sale.qty;
      highest = Math.max(highest, hi);
      lowest = Math.min(lowest, lo);
      countMin = Math.min(countMin, candles.length);
      countMax = Math.max(countMax, candles.length);
      peakMissed += Math.max(0, hi - sale.price) * sale.qty;
      troughAvoided += Math.max(0, sale.price - lo) * sale.qty;
      lastDelta += (last - sale.price) * sale.qty;
      rankSum += rank * sale.qty;
    }
    const completeSales = coveredQty === plan.totalQty;
    return { days, fullWindow, coveredQty, totalQty: plan.totalQty,
      countMin: coveredQty ? countMin : 0, countMax,
      highest: completeSales ? highest : null, lowest: completeSales ? lowest : null,
      peakMissed: completeSales ? round(peakMissed) : null,
      troughAvoided: completeSales ? round(troughAvoided) : null,
      lastDelta: completeSales ? round(lastDelta) : null,
      percentile: completeSales ? round(rankSum / coveredQty) : null };
  });
  return { warning: rows.length ? null : 'No daily prices were returned for this range.', windows };
}
