import { indianDate, addDays } from './exitAnalysis';

export function buildHistoricalView(plan, history, transactions, days) {
  const end = addDays(plan.sales[plan.sales.length - 1].date, days);
  const candles = history.candles.filter(c => c.date >= plan.startDate && c.date <= end).sort((a,b) => a.date.localeCompare(b.date));
  const orders = transactions.filter(o => o.symbol === plan.security.symbol && (o.type === 'BUY' || o.type === 'SELL'))
    .map(o => ({ date: indianDate(o.date), type: o.type, qty: Number(o.qty), price: Number(o.totalValue) / Number(o.qty) }))
    .filter(o => o.date && o.date <= end && o.qty > 0 && Number.isFinite(o.price) && o.price > 0);
  const saleValue = plan.sales.reduce((sum,s) => sum + s.price*s.qty,0);
  const later = candles.filter(c => c.date > plan.sales[0].date);
  const peak = later.reduce((best,c) => !best || c.high > best.high ? c : best, null);
  const trough = later.reduce((best,c) => !best || c.low < best.low ? c : best, null);
  return { candles, orders, averageExit: saleValue / plan.totalQty, peak, trough };
}

export function assessExit(trade, window) {
  if (!window || window.coveredQty !== window.totalQty || !Number.isFinite(window.percentile) || !Number.isFinite(window.lastDelta)) return null;
  const gain = trade.realizedPnL;
  const captured = Number.isFinite(gain) && gain > 0 && Number.isFinite(window.peakMissed) ? 100*gain/(gain+window.peakMissed) : null;
  const proceeds = trade.matchedSellValue;
  const returnPct = Number.isFinite(proceeds) && proceeds > 0 ? 100*window.lastDelta/proceeds : null;
  const matches = trade.completedTrades || [];
  const valid = matches.filter(t => Number.isFinite(t.qty) && t.qty > 0 && indianDate(t.buyDate) && indianDate(t.sellDate) && indianDate(t.sellDate) >= indianDate(t.buyDate));
  const qty = valid.reduce((s,t) => s+t.qty,0);
  const holdingDays = qty > 0 && qty === window.totalQty ? valid.reduce((s,t) => s+t.qty*(Date.parse(indianDate(t.sellDate))-Date.parse(indianDate(t.buyDate)))/86400000,0)/qty : null;
  const balance = window.peakMissed > window.troughAvoided ? 'More observed upside than downside' : window.peakMissed < window.troughAvoided ? 'More observed downside than upside' : 'Equal observed upside and downside';
  const outcome = window.lastDelta > 0 ? 'Later close favored waiting' : window.lastDelta < 0 ? 'Later close favored your exit' : 'Later close matched your exit';
  return { captured, returnPct, holdingDays, balance, outcome };
}
