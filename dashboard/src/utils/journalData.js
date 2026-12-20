// Prices and P&L are gross INR amounts. Internally all totals are integer paise.
// No quotes, holdings snapshots or network requests are needed for this view.
const asPaise = rupees => {
  const v = Math.abs(rupees) * 100;
  return Math.sign(rupees) * Math.round(v + 4 * Number.EPSILON * v);
};
const symbolOf = value => String(value || '').trim().toUpperCase();
const positive = n => Number.isFinite(n) && n > 0;

function makeDay(y, m, d) {
  const key = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0');
  const stamp = Date.parse(key + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === key ? key : '';
}

// Indian calendar days for timestamped Excel orders. Local date strings keep their
// stated day, including when the browser is running outside India.
export function orderDay(value) {
  if (value == null || value === '') return '';
  if (typeof value === 'string') {
    const input = value.trim();
    const local = input.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/);
    if (local) return makeDay(local[1], local[2], local[3]);
    const indian = input.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (indian) return makeDay(indian[3], indian[2], indian[1]);
    if (!/^\d{4}-\d{2}-\d{2}T/.test(input) && !/\b[a-zA-Z]{3,9}\b/.test(input)) return '';
    if (/^\d{4}-\d{2}-\d{2}T/.test(input) && !orderDay(input.slice(0,10))) return '';
  }
  const stamp = new Date(value).getTime();
  if (!Number.isFinite(stamp)) return '';
  const local = new Date(stamp + 330 * 60000);
  return Number.isFinite(local.getTime()) ? local.toISOString().slice(0,10) : '';
}

function baseRow(order, trade, index) {
  const qty = Number(order.qty);
  const amount = Number(order.totalValue);
  const symbol = symbolOf(order.symbol);
  const day = orderDay(order.date);
  const side = symbolOf(order.type);
  const valid = Boolean(symbol && Number.isSafeInteger(qty) && qty > 0 && positive(amount)
    && Number.isSafeInteger(asPaise(amount)) && ['BUY', 'SELL'].includes(side));
  const timestamp = new Date(order.date).getTime();
  const hasTime = order.date instanceof Date || typeof order.date === 'number' || /\d:\d/.test(String(order.date));
  return {
    index, symbol: symbol || 'Unknown', name: trade?.name || order.name || symbol,
    kind: trade?.tradeKind || 'unknown', manual: Boolean(trade?.classificationManual),
    exchange: symbolOf(order.exchange), side, day, time: hasTime && Number.isFinite(timestamp) ? timestamp : null,
    qty: valid ? qty : null, value: valid ? asPaise(amount) : null,
    price: valid ? amount / qty : null, pnl: null, valid, reason: valid ? '' : 'Invalid order details',
    sourceId: String(order.orderId ?? order.tradeId ?? ''), isin: symbolOf(order.isin)
  };
}

// Match purchases before filtering. A July sale may consume a November purchase.
// Allocate partial lot costs by cumulative rounding so the final share absorbs any rounding difference.
function matchSymbol(rows, trade) {
  const lots = [];
  let head = 0;
  const completeTimes = rows.every(row => row.time != null);
  rows.sort((a, b) => a.day.localeCompare(b.day)
    || (completeTimes ? a.time - b.time : 0) || a.index - b.index);
  const unreliable = rows.some(row => !row.day || !row.valid) || new Set(rows.map(r => r.isin).filter(Boolean)).size > 1;
  const sales = rows.filter(row => row.side === 'SELL');
  if (unreliable) {
    sales.forEach(row => { row.reason = 'Missing or inconsistent order details'; });
    return;
  }

  for (const row of rows) {
    if (row.side === 'BUY') {
      lots.push({ qty: row.qty, cost: row.value, used: 0 });
      continue;
    }
    let left = row.qty;
    let cost = 0;
    while (left && head < lots.length) {
      const lot = lots[head];
      const take = Math.min(left, lot.qty - lot.used);
      cost += Math.round(lot.cost * (lot.used + take) / lot.qty) - Math.round(lot.cost * lot.used / lot.qty);
      lot.used += take;
      left -= take;
      if (lot.used === lot.qty) head += 1;
    }
    if (left) row.reason = 'Missing purchase for part or all of this sale';
    else row.pnl = row.value - cost;
  }

  // Avoid publishing a different realized total from the existing analytics engine.
  if (sales.length && sales.every(row => row.pnl != null) && Number.isFinite(trade?.realizedPnL)) {
    const calculated = sales.reduce((total, row) => total + row.pnl, 0);
    if (Math.abs(calculated - asPaise(trade.realizedPnL)) > 1) {
      sales.forEach(row => {
        row.pnl = null;
        row.reason = 'Order matching differs from the dashboard total';
      });
    }
  }
}

export function buildJournal(trades = [], orders = [], excel = false, fileName = '') {
  const result = [];
  if (excel) {
    const tradesBySymbol = new Map(trades.map(trade => [symbolOf(trade.symbol), trade]));
    const groups = new Map();
    orders.forEach((order, index) => {
      const symbol = symbolOf(order.symbol);
      const row = baseRow(order, tradesBySymbol.get(symbol), index);
      if (!groups.has(symbol)) groups.set(symbol, []);
      groups.get(symbol).push(row);
      result.push(row);
    });
    groups.forEach((group, symbol) => matchSymbol(group, tradesBySymbol.get(symbol)));
  } else {
    // Paired CSV rows specify their own purchase. Never combine two pairs for the same ticker.
    trades.forEach(trade => {
      const rows = ['BUY', 'SELL'].map((type, i) => {
        const point = trade.transactionGraph?.find(p => p.type === type);
        const qty = i ? trade.totalSoldQty : trade.totalBoughtQty;
        const price = i ? trade.averageSellPrice : trade.averageBuyPrice;
        return baseRow({
          type, symbol: trade.symbol, qty, date: point?.startDate || point?.endDate,
          totalValue: i ? trade.matchedSellValue ?? price * qty : trade.soldCost ?? price * qty
        }, trade, result.length + i);
      });
      const [buy, sell] = rows;
      if (buy.valid && sell.valid && buy.qty === sell.qty && !(buy.day && sell.day && buy.day > sell.day)) {
        sell.pnl = Number.isFinite(trade.realizedPnL) ? asPaise(trade.realizedPnL) : sell.value - buy.value;
      } else sell.reason = 'Check the paired order dates, values and quantities';
      result.push(...rows);
    });
  }

  const occurrences = new Map();
  for (const row of result) {
    // Stable across quote refreshes and reclassification. Preserve identical repeated fills.
    const identity = JSON.stringify([excel ? 'excel' : 'paired',fileName,row.symbol,row.isin,row.exchange,
      row.day,row.time,row.side,row.qty,row.value,row.sourceId]);
    const occurrence = occurrences.get(identity) || 0;
    occurrences.set(identity, occurrence + 1);
    row.id = 'exitlytics:journal:v1:' + identity + ':' + occurrence;
  }
  return result.sort((a, b) => b.day.localeCompare(a.day)
    || (b.time ?? 0) - (a.time ?? 0) || b.index - a.index);
}

export function filterOrders(rows, { from, to, side, kind, symbol, query = '' }) {
  const q = query.trim().toLowerCase();
  return rows.filter(row => (!from || (row.day && row.day >= from))
    && (!to || (row.day && row.day <= to))
    && (!side || row.side === side) && (!kind || row.kind === kind)
    && (!symbol || row.symbol === symbol)
    && (!q || (row.symbol + ' ' + row.name).toLowerCase().includes(q)));
}

export function summarize(rows) {
  const months = new Map();
  const days = new Map();
  const create = () => ({ count: 0, matched: 0, unknown: 0, pnl: 0 });
  const total = create();
  let undated = 0;
  function add(summary, row) {
    summary.count += 1;
    if (row.pnl != null) {
      summary.matched += 1;
      summary.pnl += row.pnl;
    } else if (row.side === 'SELL') summary.unknown += 1;
  }
  function accumulate(map, key, row) {
    if (!map.has(key)) map.set(key, create());
    add(map.get(key), row);
  }
  for (const row of rows) {
    add(total, row);
    if (!row.day) { undated += 1; continue; }
    accumulate(months, row.day.slice(0, 7), row);
    accumulate(days, row.day, row);
  }
  return { months, days, total, undated, periods: [...months.keys()].sort().reverse() };
}

export function calendarGrid(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return Array.from({length: Math.ceil((offset + last.getUTCDate()) / 7) * 7}, (_, i) => {
    const d = i - offset + 1;
    return d < 1 || d > last.getUTCDate() ? '' : month + '-' + String(d).padStart(2, '0');
  });
}

// Treat imported labels and notes as untrusted text in spreadsheet programs.
function csvText(value) {
  let s = String(value ?? '');
  let i = 0;
  while (i < s.length && (s.charCodeAt(i) < 32 || !s[i].trim())) i += 1;
  if (/^[=+@＝＋－＠-]/.test(s.slice(i)) || /^[\r\n\t]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export function journalCSV(rows, notes = null) {
  const headers = ['Date (IST)', 'Stock', 'Company', 'Exchange', 'Category', 'Side', 'Quantity',
    'Average execution price (INR)', 'Order value (INR)', 'Gross realized P&L (INR)', 'Matching issue'];
  if (notes) headers.push('Note');
  const lines = rows.map(r => {
    const fields = [r.day, r.symbol, r.name, r.exchange, r.kind === 'ipo' ? 'IPO' :
      r.kind === 'stock' ? 'Regular stock' : 'Unknown', r.side].map(csvText);
    fields.push(r.qty ?? '', r.price == null ? '' : r.price.toFixed(6),
      r.value == null ? '' : (r.value / 100).toFixed(2), r.pnl == null ? '' : (r.pnl / 100).toFixed(2),
      csvText(r.reason));
    if (notes) fields.push(csvText(notes[r.id]));
    return fields.join(',');
  });
  return '\uFEFF' + [headers.join(','), ...lines].join('\r\n') + '\r\n';
}
