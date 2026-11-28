const test = require('node:test');
const assert = require('node:assert/strict');
const { createMarketDataService, validateSecurities } = require('../services/marketDataService');
const copper = { symbol: 'HINDCOPPER', exchange: 'NSE' };
const silver = { symbol: 'SILVERBEES', exchange: 'NSE' };
test('NSE, BSE override and deduplication', () => {
  assert.equal(validateSecurities([copper, copper]).length, 1);
  assert.equal(validateSecurities([copper])[0].ticker, 'HINDCOPPER.NS');
  assert.equal(validateSecurities([{symbol:'RELIANCE', exchange:'BSE', yahooSymbol:'500325'}])[0].ticker, '500325.BO');
});
test('rejects invalid and conflicting input', () => {
  assert.throws(() => validateSecurities([]), { status: 400 });
  assert.throws(() => validateSecurities([{symbol:'bad;cmd', exchange:'NSE'}]), { status: 400 });
  assert.throws(() => validateSecurities([copper, {...copper, exchange:'BSE'}]), { status: 400 });
});
test('maps quotes by ticker, separates closing prices and reports missing', async () => {
  const service = createMarketDataService({ fetchQuotes: async () => ({ rows: [
    {ticker:'HINDCOPPER.NS', closePrice:418.5, priceDate:'2026-11-27', previousClose:411.15, previousCloseDate:'2026-11-26'}
  ] }) });
  const result = await service.getQuotes([copper, silver]);
  assert.equal(result.prices.HINDCOPPER,418.5);
  assert.equal(result.quotes.HINDCOPPER.previousClose,411.15);
  assert.equal(result.pricedCount,1);
  assert.equal(result.missing[0].symbol,'SILVERBEES');
  assert.equal(result.prices.SILVERBEES,undefined);
  assert.equal(result.priceType,'daily_close');
});
test('invalid prices are not returned as zero', async () => {
  const service = createMarketDataService({fetchQuotes: async () => ({rows:[{ticker:'HINDCOPPER.NS',closePrice:0,priceDate:'2026-11-27'}]})});
  const result = await service.getQuotes([copper]);
  assert.equal(result.pricedCount,0);
  assert.equal(result.missing.length,1);
});
test('blocks overlapping refreshes and releases lock after failure', async () => {
  let reject;
  const service = createMarketDataService({fetchQuotes: () => new Promise((_, r) => {reject = r;})});
  const first = service.getQuotes([copper]);
  await assert.rejects(service.getQuotes([copper]), {status:429});
  reject(new Error('offline'));
  await assert.rejects(first, /offline/);
  const next = service.getQuotes([copper]);
  reject(new Error('offline again'));
  await assert.rejects(next, /offline again/);
});
