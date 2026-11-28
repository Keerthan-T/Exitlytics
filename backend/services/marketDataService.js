const { spawn } = require('node:child_process');
const path = require('node:path');

class MarketError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function validateSecurities(input) {
  if (!Array.isArray(input) || !input.length || input.length > 50) {
    throw new MarketError(400, 'Provide between 1 and 50 securities per request.');
  }
  const unique = new Map();
  for (const item of input) {
    const symbol = String(item?.symbol || '').trim().toUpperCase();
    const exchange = String(item?.exchange || '').trim().toUpperCase();
    const isin = String(item?.isin || '').trim().toUpperCase();
    const base = String(item?.yahooSymbol || symbol).trim().toUpperCase();
    if (!/^[A-Z0-9&_-]{1,40}$/.test(symbol) || !/^[A-Z0-9&_-]{1,40}$/.test(base) ||
        !['NSE', 'BSE'].includes(exchange) || (isin && !/^IN[A-Z0-9]{9}[0-9]$/.test(isin))) {
      throw new MarketError(400, 'Invalid symbol, exchange, ISIN or Yahoo ticker override.');
    }
    const ticker = `${base}.${exchange === 'NSE' ? 'NS' : 'BO'}`;
    const previous = unique.get(symbol);
    if (previous && (previous.ticker !== ticker || previous.isin !== isin)) {
      throw new MarketError(400, `Conflicting identities for ${symbol}. Choose one listing per symbol.`);
    }
    unique.set(symbol, { symbol, exchange, isin, ticker });
  }
  return [...unique.values()];
}

function runPython(securities) {
  return new Promise((resolve, reject) => {
    const executable = process.env.PYTHON_EXECUTABLE || 'python';
    const script = path.join(__dirname, '..', 'python', 'fetchQuotes.py');
    const child = spawn(executable, [script], { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new MarketError(504, 'Market price retrieval timed out. Try again later.'));
    }, 120000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 1000000) {
        child.kill();
        finish(new MarketError(502, 'Market data response exceeded the size limit.'));
      }
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
    child.on('error', () => finish(new MarketError(503, 'Could not start Python. Check PYTHON_EXECUTABLE in backend/.env.')));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (settled) return;
      if (code !== 0) {
        if (stderr) console.error('Market worker:', stderr);
        return finish(new MarketError(502, 'Python market worker failed. Check the backend terminal and yfinance installation.'));
      }
      try { finish(null, JSON.parse(stdout)); }
      catch { finish(new MarketError(502, 'Python returned invalid market data.')); }
    });
    child.stdin.end(JSON.stringify(securities));
  });
}

function createMarketDataService({ fetchQuotes = runPython } = {}) {
  let inFlight = false;
  async function getQuotes(input) {
    const securities = validateSecurities(input);
    if (inFlight) throw new MarketError(429, 'A price refresh is already running.');
    inFlight = true;
    try {
      const result = await fetchQuotes(securities);
      if (!result || !Array.isArray(result.rows)) throw new MarketError(502, 'Invalid market worker response.');
      const byTicker = new Map(result.rows.map(row => [row.ticker, row]));
      const prices = Object.create(null), quotes = Object.create(null), missing = [];
      for (const security of securities) {
        const row = byTicker.get(security.ticker);
        if (!row || !Number.isFinite(row.closePrice) || row.closePrice <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(row.priceDate || '')) {
          missing.push({ symbol: security.symbol, ticker: security.ticker, reason: 'No usable daily closing price returned' });
          continue;
        }
        prices[security.symbol] = row.closePrice;
        quotes[security.symbol] = {
          ...security, closePrice: row.closePrice, priceDate: row.priceDate,
          previousClose: Number.isFinite(row.previousClose) && row.previousClose > 0 ? row.previousClose : null,
          previousCloseDate: row.previousCloseDate || null
        };
      }
      return { source: 'Yahoo Finance', priceType: 'daily_close', fetchedAt: new Date().toISOString(), prices, quotes, missing,
        requestedCount: securities.length, pricedCount: Object.keys(prices).length };
    } finally { inFlight = false; }
  }
  return { getQuotes };
}
module.exports = { createMarketDataService, validateSecurities, MarketError };
