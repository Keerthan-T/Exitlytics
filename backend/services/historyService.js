const { spawn } = require('node:child_process');
const path = require('node:path');
const { MarketError, validateSecurities } = require('./marketDataService');

const DAY = 86400000;
function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new MarketError(400, 'Dates must use YYYY-MM-DD.');
  }
  const ms = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new MarketError(400, 'Invalid calendar date.');
  }
  return ms;
}
function validateHistoryRequest(input, now = new Date()) {
  const security = validateSecurities([input?.security])[0];
  const startDate = input?.startDate, endDate = input?.endDate;
  const start = parseDate(startDate), end = parseDate(endDate);
  const todayIST = new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
  if (start > end || endDate > todayIST || (end - start) / DAY + 1 > 366) {
    throw new MarketError(400, 'Choose an inclusive date range of at most 366 days, ending no later than today (IST).');
  }
  return { security, startDate, endDate };
}

function runHistoryWorker(request) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON_EXECUTABLE || 'python',
      [path.join(__dirname, '..', 'python', 'fetchHistory.py')],
      { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', settled = false;
    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(result);
    }
    const timer = setTimeout(() => {
      finish(new MarketError(504, 'Historical data request timed out.'));
      child.kill();
    }, 120000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 1000000) {
        finish(new MarketError(502, 'Historical response too large.'));
        child.kill();
      }
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
    child.on('error', () => finish(new MarketError(503, 'Could not start Python. Check Python installation or PYTHON_EXECUTABLE.')));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (settled) return;
      if (code !== 0) {
        if (stderr) console.error('History worker:', stderr);
        return finish(new MarketError(502, 'Historical data retrieval failed. Check the backend terminal.'));
      }
      try { finish(null, JSON.parse(stdout)); }
      catch { finish(new MarketError(502, 'Python returned invalid historical data.')); }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

function createHistoryService({ fetchHistory = runHistoryWorker, now = () => new Date() } = {}) {
  let inFlight = false;
  async function getHistory(input) {
    const request = validateHistoryRequest(input, now());
    if (inFlight) throw new MarketError(429, 'A historical request is already running.');
    inFlight = true;
    try {
      const result = await fetchHistory(request);
      if (result?.ticker !== request.security.ticker || !Array.isArray(result.candles)) {
        throw new MarketError(502, 'Invalid history worker response.');
      }
      const seen = new Set();
      const candles = [];
      const time = now();
      const ist = new Date(time.getTime() + 330 * 60000);
      const today = ist.toISOString().slice(0, 10);
      for (const row of result.candles) {
        if (!row || typeof row !== 'object') continue;
        const { date, open, high, low, close, volume, dividend, split } = row;
        try { parseDate(date); } catch { continue; }
        if (date < request.startDate || date > request.endDate || date > today ||
          (date === today && ist.getUTCHours() < 16) || seen.has(date) ||
          ![open, high, low, close].every(v => Number.isFinite(v) && v > 0) ||
          high < Math.max(open, low, close) || low > Math.min(open, close)) continue;
        seen.add(date);
        candles.push({ date, open, high, low, close,
          volume: Number.isSafeInteger(volume) && volume >= 0 ? volume : null,
          dividend: Number.isFinite(dividend) && dividend >= 0 ? dividend : null,
          split: Number.isFinite(split) && split >= 0 ? split : null });
      }
      candles.sort((a, b) => a.date.localeCompare(b.date));
      return {
        source: 'Yahoo Finance', interval: '1d', autoAdjust: false,
        ...request, fetchedAt: time.toISOString(), candleCount: candles.length,
        firstDate: candles[0]?.date ?? null, lastDate: candles.at(-1)?.date ?? null,
        hasSplit: candles.some(c => c.split > 0),
        warning: candles.length ? null : 'No usable completed daily candles returned for this date range.',
        candles
      };
    } finally { inFlight = false; }
  }
  return { getHistory };
}
module.exports = { createHistoryService, validateHistoryRequest };
