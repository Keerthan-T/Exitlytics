// Heuristic only: a broker order report does not prove IPO allotment.
export const IPO_RULES = Object.freeze({ minCost: 12000, maxCost: 18000, maxDays: 7 });
const DAY = 86400000;
const dayIndex = (value) => {
  if (!value) return NaN;
  const time = new Date(value).getTime();
  return Math.floor((time + 330 * 60000) / DAY); // Indian calendar dates
};

export function classifyOrders(orders, rules = IPO_RULES) {
  const normal = (reason) => ({ kind: 'stock', reason });
  if (!orders.length) return normal('No dated transaction history to classify.');
  const sorted = [...orders].sort((a, b) => new Date(a.date) - new Date(b.date));
  if (sorted.some((o) => !Number.isFinite(dayIndex(o.date)) || !Number.isFinite(o.qty) || o.qty <= 0 || !['BUY', 'SELL'].includes(o.type))) {
    return normal('Missing or invalid order details; review manually.');
  }
  const buys = sorted.filter((o) => o.type === 'BUY');
  const sales = sorted.filter((o) => o.type === 'SELL');
  if (!buys.length || !sales.length) return normal('No completed buy-and-sell position.');
  const firstDay = dayIndex(buys[0].date);
  const cost = buys.reduce((sum, o) => sum + Number(o.totalValue), 0);
  let remaining = 0;
  let seenSale = false;
  for (const o of sorted) {
    if (o.type === 'BUY') {
      if (seenSale || dayIndex(o.date) !== firstDay) return normal('Multiple acquisition dates or rebuys; review possible mixed history.');
      remaining += o.qty;
    } else {
      seenSale = true;
      remaining -= o.qty;
      if (remaining < 0) return normal('Unmatched sales; review manually.');
    }
  }
  if (remaining !== 0) return normal('Position not fully exited.');
  const days = dayIndex(sales[sales.length - 1].date) - firstDay;
  if (!Number.isFinite(cost) || cost < rules.minCost || cost > rules.maxCost) return normal('Acquisition cost outside the estimated single-lot range.');
  if (days < 0 || days > rules.maxDays) return normal('Full exit was outside the seven-calendar-day window.');
  return { kind: 'ipo', reason: `Probable IPO: ₹${cost.toFixed(2)} initial cost; full exit in ${days} calendar day(s).`, cost, days };
}

export function indexOrdersBySymbol(orders) {
  const map = new Map();
  for (const order of orders) {
    if (!map.has(order.symbol)) map.set(order.symbol, []);
    map.get(order.symbol).push(order);
  }
  return map;
}

export function classifyDashboardTrade(trade, orders, override) {
  let result;
  if (orders) result = classifyOrders(orders);
  else {
    // Legacy paired rows may not contain dates. Never infer from cost alone.
    const buy = trade.transactionGraph?.find((p) => p.type === 'BUY');
    const sell = trade.transactionGraph?.find((p) => p.type === 'SELL');
    result = buy && sell ? classifyOrders([
      { type: 'BUY', date: buy.startDate, qty: trade.totalBoughtQty, totalValue: trade.soldCost },
      { type: 'SELL', date: sell.endDate, qty: trade.totalSoldQty }
    ]) : classifyOrders([]);
  }
  if (trade.status === 'INCOMPLETE') result = { kind: 'stock', reason: 'Incomplete order history; review manually.' };
  return { ...trade, autoKind: result.kind, tradeKind: override || result.kind, classificationReason: result.reason, classificationManual: Boolean(override) };
}
