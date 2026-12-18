// Historical prices come from the selected market listing. Order dates are
// already converted to Indian calendar dates by the caller.
const positive = n => Number.isFinite(n) && n > 0;
const shares = n => Number.isSafeInteger(n) && n > 0;
const validDay = day => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return false;
  const stamp = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10) === day;
};
const near = (a,b) => Math.abs(a-b) <= Math.max(1, Math.abs(a), Math.abs(b)) * Number.EPSILON * 8;
// Percentages here are display values only. A 1.375% return should read
// 1.38% even when dividing the execution total introduces binary noise.
function percent(a,b) {
  if (near(a,b)) return 0;
  const points = (a / b - 1) * 10000;
  const rounded = Math.round(Math.abs(points) + 8 * Number.EPSILON * Math.max(10000, Math.abs(points)));
  return rounded ? Math.sign(points) * rounded / 100 : points / 100;
}

export function listingInputs(trade, orders, security) {
  if (trade?.tradeKind !== 'ipo' || !security || trade.symbol !== security.symbol || !Array.isArray(orders) ||
      !['NSE','BSE'].includes(security.exchange) || trade.status === 'INCOMPLETE' ||
      !shares(trade.totalSoldQty) || trade.totalSoldQty !== trade.matchedSoldQty ||
      !positive(trade.soldCost) || !positive(trade.matchedSellValue)) return null;
  const relevant = orders.filter(o => o.symbol === trade.symbol);
  const sales = relevant.filter(o => o.type === 'SELL').sort((a,b) => String(a.day).localeCompare(String(b.day)));
  if (!sales.length || sales.some(o => !validDay(o.day) || !shares(o.qty) || !positive(o.value))) return null;
  const qty = sales.reduce((sum,o) => sum + o.qty,0);
  const proceeds = sales.reduce((sum,o) => sum + o.value,0);
  if (qty !== trade.totalSoldQty || Math.abs(proceeds - trade.matchedSellValue) > 0.010001) return null;
  const first = sales[0].day, last = sales[sales.length - 1].day;
  return {
    first, last, qty, sales, security,
    unitCost: trade.soldCost / qty,
    mixedVenue: sales.some(s => s.exchange && s.exchange.trim().toUpperCase() !== security.exchange),
    latestBuy: relevant.filter(o => o.type === 'BUY' && validDay(o.day))
      .reduce((latest,o) => o.day > latest ? o.day : latest, '')
  };
}

export function listingRequest(input, date, issue, now = new Date()) {
  if (!input || !validDay(date)) throw new Error('Choose a valid listing date.');
  if (!positive(issue)) throw new Error('Enter an issue price greater than zero.');
  if (date > input.first) throw new Error('The listing date cannot follow the first sale.');
  const ist = new Date(now.getTime() + 330 * 60000);
  const today = ist.toISOString().slice(0,10);
  if (input.last > today || (input.last === today && ist.getUTCHours() < 16)) {
    throw new Error('The last sale day is still open. Retry after 4 pm IST when completed daily prices are available.');
  }
  // Cover the intervening period as well so a known split blocks a comparison.
  if (Date.parse(input.last) - Date.parse(date) > 365 * 86400000) {
    throw new Error('The listing date and final sale must fit within the 366-day history limit.');
  }
  return { security: input.security, startDate: date, endDate: input.last };
}

export function coversListing(history, request) {
  const a = history?.security, b = request.security;
  return !!a && a.symbol === b.symbol && a.exchange === b.exchange &&
    (a.isin || '') === (b.isin || '') && history.startDate <= request.startDate &&
    history.endDate >= request.endDate && Array.isArray(history.candles);
}

export function checkSplitInfo(history) {
  if (history?.hasSplit || history?.candles?.some(c => c.split !== 0)) {
    throw new Error('A split was reported or split information is missing. The prices cannot be compared reliably.');
  }
}

// Each comparison is actual proceeds minus benchmark proceeds. Positive
// therefore means the sales brought in more, irrespective of the issue price.
export function compareListing(input, history, date, issue, onlyDay = false) {
  if (!input || !validDay(date) || date > input.first || !positive(issue)) {
    throw new Error('Review the listing date and issue price.');
  }
  const request = { security:input.security, startDate:date, endDate:input.last };
  if (!coversListing(history, request)) throw new Error('The market data does not match this stock and date range.');
  checkSplitInfo(history);
  const entries = history.candles.filter(c => c.date === date);
  if (entries.length !== 1) throw new Error('No unique daily price record for this date. Check the date and exchange or retry later.');
  const { open, high, low, close } = entries[0];
  if (![open, high, low, close].every(positive) || high < Math.max(open, close) || low > Math.min(open, close)) {
    throw new Error('The market returned an invalid daily range.');
  }
  const onDay = input.sales.filter(s => s.day === date);
  const sales = onlyDay ? onDay : input.sales;
  if (!sales.length) throw new Error('No sales took place on the selected listing date.');
  const qty = sales.reduce((sum,s) => sum + s.qty, 0);
  const proceeds = sales.reduce((sum,s) => sum + s.value, 0);
  const exit = proceeds / qty;
  const benchmark = p => {
    const total = p * qty;
    const diff = near(proceeds, total) ? 0 : proceeds - total;
    const amount = Math.abs(diff) * 100;
    const rounded = Math.round(amount + 8 * Number.EPSILON * Math.max(1, proceeds, total) * 100);
    return { price:p, change:percent(p, issue), delta:rounded ? Math.sign(diff) * rounded / 100 : 0 };
  };
  return {
    qty, exit, returnOnIssue:percent(exit, issue), saleCount:sales.length,
    dayQty:onDay.reduce((sum,s) => sum + s.qty,0),
    open:benchmark(open), high:benchmark(high), low:benchmark(low), close:benchmark(close),
    // A whole-day range describes the session. It says nothing about
    // whether the high or low occurred before or after an execution.
    outside: onDay.some(s => s.value / s.qty > high + 0.005 || s.value / s.qty < low - 0.005)
  };
}
