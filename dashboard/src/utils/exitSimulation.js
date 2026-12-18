// One scenario uses a single observed close on or after the final sale.
// The 7/30/90 comparisons elsewhere use each sale's own date instead.
const whole = n => Number.isSafeInteger(n) && n > 0;
const price = n => Number.isFinite(n) && n > 0;
const cents = (n, reference) => {
  const magnitude = Math.abs(n) * 100;
  return Math.sign(n) * Math.round(magnitude + 8 * Number.EPSILON * Math.max(1, magnitude, reference * 100));
};

export function scenarioDates(plan, history) {
  if (!plan?.sales?.length || !Array.isArray(history?.candles) || history.hasSplit ||
      history.candles.some(c => !Number.isFinite(c.split) || c.split !== 0)) return [];
  const lastSale = plan.sales[plan.sales.length - 1].date;
  return history.candles.filter(c => c.date >= lastSale && c.date <= plan.endDate && price(c.close))
    .sort((a,b) => a.date.localeCompare(b.date));
}

// Allocate whole shares proportionally among fills. Give leftover shares
// to the largest fractional remainders, resolving ties by original order.
export function distributeShares(sales, held) {
  if (!Array.isArray(sales) || !sales.length || !sales.every(s => whole(s.qty))) return null;
  const total = sales.reduce((sum,s) => sum + s.qty, 0);
  if (!whole(total) || !Number.isSafeInteger(held) || held < 0 || held > total ||
      sales.some(s => !Number.isSafeInteger(held * s.qty))) return null;
  const counts = sales.map(s => Math.floor(held * s.qty / total));
  const left = held - counts.reduce((sum,n) => sum + n, 0);
  const ranking = sales.map((s,i) => ({ i, remainder: held * s.qty % total }))
    .sort((a,b) => b.remainder - a.remainder || a.i - b.i);
  for (let i = 0; i < left; i++) counts[ranking[i].i] += 1;
  return counts;
}

export function compareExit(plan, trade, history, date, counts) {
  if (!plan || !trade || trade.status !== 'FULLY EXITED' || !price(trade.soldCost) ||
      trade.symbol !== plan.security.symbol || !Number.isFinite(trade.realizedPnL) ||
      !price(trade.matchedSellValue) || !Array.isArray(counts) ||
      counts.length !== plan.sales.length || !whole(plan.totalQty) ||
      trade.totalSoldQty !== plan.totalQty || trade.matchedSoldQty !== plan.totalQty) return null;
  const target = scenarioDates(plan, history).find(c => c.date === date);
  if (!target) return null;
  let original = 0, adjusted = 0, held = 0, quantity = 0;
  for (let i = 0; i < plan.sales.length; i++) {
    const { price: executed, qty } = plan.sales[i];
    const n = counts[i];
    if (!whole(qty) || !price(executed) || !Number.isSafeInteger(n) || n < 0 || n > qty) return null;
    quantity += qty;
    original += executed * qty;
    adjusted += executed * (qty - n) + target.close * n;
    held += n;
  }
  // Keep an inconsistent or partially matched report from yielding a believable result.
  if (quantity !== plan.totalQty || Math.abs(original - trade.matchedSellValue) > 0.010001 ||
      Math.abs((original - trade.soldCost) - trade.realizedPnL) > 0.010001) return null;
  const actual = cents(trade.realizedPnL, trade.soldCost);
  const simulated = held === 0 ? actual : cents(adjusted - trade.soldCost, trade.soldCost);
  if (!Number.isSafeInteger(actual) || !Number.isSafeInteger(simulated)) return null;
  return {
    held, targetDate: target.date, close: target.close,
    gross: simulated / 100, difference: (simulated - actual) / 100,
    returnPct: (simulated / 100) / trade.soldCost * 100
  };
}
