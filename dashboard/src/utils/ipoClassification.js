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
  // Exitlytics: repeated lots and phased exits
  const inRange = amount => Number.isFinite(amount) && amount >= rules.minCost && amount <= rules.maxCost;
  const quick = days >= 0 && days <= rules.maxDays;
  if (quick && inRange(cost)) {
    return { kind: 'ipo', reason: 'Probable IPO: single-lot cost and full exit within ' + rules.maxDays + ' days.', cost, days };
  }

  // Extra evidence for exceptions only. Interpret 15:30 in India regardless of browser timezone.
  const first = buys[0];
  const stamp = new Date(first.date).getTime();
  const atClose = (stamp + 330 * 60000) % DAY === (15 * 60 + 30) * 60000;
  const sameLots = buys.every(b =>
    new Date(b.date).getTime() === stamp && b.qty === first.qty &&
    inRange(Number(b.totalValue)) && Math.round(Number(b.totalValue)*100) === Math.round(Number(first.totalValue)*100));
  const firstExit = dayIndex(sales[0].date) - firstDay;
  if (atClose && sameLots && firstExit >= 1 && firstExit <= rules.maxDays) {
    const earlyQty = sales.reduce((n,s) => n + (dayIndex(s.date)-firstDay <= rules.maxDays ? s.qty : 0), 0);
    const bought = first.qty * buys.length;
    // Only extend the window if most shares sold early and the entire position closed within 30 days.
    if (quick || (days <= 30 && earlyQty * 2 > bought)) {
      return {kind:'ipo', cost, days, reason:'Probable IPO: ' + buys.length +
        ' matching lot(s) at 15:30 IST, ' + earlyQty + '/' + bought + ' sold within ' +
        rules.maxDays + ' days, full exit in ' + days + ' days.'};
    }
  }
  if (!inRange(cost)) return normal('Cost outside the single-lot range without matching allocation rows.');
  return normal('Exit timing outside the estimated IPO window.');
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
