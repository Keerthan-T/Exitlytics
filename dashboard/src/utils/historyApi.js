const BASE_URL = process.env.NODE_ENV === 'production' ? '' : (process.env.REACT_APP_MARKET_API_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
const validDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

export async function fetchExitHistory(plan, signal) {
  const { security, startDate, endDate } = plan;
  const response = await fetch(`${BASE_URL}/api/market/history`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ security, startDate, endDate }), signal
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || `Historical backend returned HTTP ${response.status}.`);
  return validateHistory(plan, result);
}

export function validateHistory(plan, result) {
  const { security, startDate, endDate } = plan;
  if (result?.source !== 'Yahoo Finance' || result.interval !== '1d' || result.autoAdjust !== false ||
      result.security?.symbol !== security.symbol || result.security?.exchange !== security.exchange ||
      (result.security?.isin || '') !== (security.isin || '') || result.startDate !== startDate || result.endDate !== endDate ||
      !Array.isArray(result.candles) || !Number.isFinite(Date.parse(result.fetchedAt))) {
    throw new Error('Unexpected historical market response. Check the backend version.');
  }
  const seen = new Set();
  const candles = result.candles.map(c => {
    if (!c || !validDate(c.date) || c.date < startDate || c.date > endDate || seen.has(c.date) ||
        ![c.open, c.high, c.low, c.close].every(v => Number.isFinite(v) && v > 0) ||
        c.high < Math.max(c.open, c.low, c.close) || c.low > Math.min(c.open, c.close) ||
        (c.split !== null && (!Number.isFinite(c.split) || c.split < 0))) {
      throw new Error('Invalid daily candle received; historical analysis was not updated.');
    }
    seen.add(c.date);
    return c;
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { ...result, candles };
}
