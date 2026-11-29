const test = require('node:test');
const assert = require('node:assert/strict');
const { createHistoryService, validateHistoryRequest } = require('../services/historyService');
const now = () => new Date('2026-11-29T08:00:00Z');
const req = { security: { symbol: 'INDOMIM', exchange: 'NSE' }, startDate: '2026-11-20', endDate: '2026-11-29' };
const row = (date, extra = {}) => ({ date, open: 100, high: 120, low: 90, close: 110, volume: 10, dividend: 0, split: 0, ...extra });
const worker = candles => async () => ({ ticker: 'INDOMIM.NS', candles });
test('validates listing and inclusive range', () => {
  assert.equal(validateHistoryRequest(req, now()).security.ticker, 'INDOMIM.NS');
  for (const extra of [{ startDate: '2026-02-30' }, { endDate: '2026-11-30' }, { startDate: '2024-01-01' }, { startDate: '2026-11-30' }]) {
    assert.throws(() => validateHistoryRequest({ ...req, ...extra }, now()), { status: 400 });
  }
});
test('sorts and deduplicates, rejects incomplete day, invalid prices and outside range', async () => {
  const service = createHistoryService({ now, fetchHistory: worker([row('2026-11-27', { split: 2 }), row('2026-11-25'), row('2026-11-25'), row('2026-11-29'), row('2026-11-19'), row('2026-11-26', { high: 80 })]) });
  const result = await service.getHistory(req);
  assert.deepEqual(result.candles.map(c => c.date), ['2026-11-25', '2026-11-27']);
  assert.equal(result.hasSplit, true);
  assert.equal(result.candleCount, 2);
});
test('empty data has warning and no invented prices', async () => {
  const result = await createHistoryService({ now, fetchHistory: worker([]) }).getHistory(req);
  assert.equal(result.candleCount, 0);
  assert.ok(result.warning);
  assert.equal(result.firstDate, null);
});
test('rejects wrong ticker and permits retry after failure', async () => {
  let tries = 0;
  const service = createHistoryService({ now, fetchHistory: async () => ++tries === 1 ? { ticker: 'OTHER.NS', candles: [] } : { ticker: 'INDOMIM.NS', candles: [] } });
  await assert.rejects(service.getHistory(req), { status: 502 });
  assert.equal((await service.getHistory(req)).candleCount, 0);
});
test('rejects simultaneous history requests', async () => {
  let done;
  const service = createHistoryService({ now, fetchHistory: () => new Promise(resolve => { done = resolve; }) });
  const first = service.getHistory(req);
  await assert.rejects(service.getHistory(req), { status: 429 });
  done({ ticker: 'INDOMIM.NS', candles: [] });
  await first;
});
