import { calculateStockAnalytics } from './tradeCalculations';

const fill = (day, type, qty, price) => ({
  id: String(day), symbol: 'DEMO', type, qty, price, totalValue: qty * price,
  date: '2026-01-0' + day, exchange: 'NSE'
});
const transactions = [
  fill(1, 'BUY', 10, 100), fill(2, 'BUY', 10, 120),
  fill(3, 'SELL', 12, 130), fill(4, 'SELL', 3, 110)
];

test('FIFO matches sales across lots and retains the remaining cost', () => {
  const [row] = calculateStockAnalytics([...transactions].reverse(), {DEMO: 125});
  expect(row).toMatchObject({soldCost:1600, realizedPnL:290, holdingQty:5, holdingCost:600, unrealizedPnL:25});
});
test('A later price between two exits keeps upside and decline separate', () => {
  const [row] = calculateStockAnalytics(transactions, {DEMO:125});
  expect(row.missedProfit).toBeCloseTo(45);
  expect(row.lossAvoided).toBeCloseTo(60);
});
test('Missing market data preserves realized gains and leaves comparisons unknown', () => {
  const [row] = calculateStockAnalytics(transactions);
  expect(row).toMatchObject({realizedPnL:290, missedProfit:null, lossAvoided:null, unrealizedPnL:null});
});
test('A sale without an imported purchase is flagged', () => {
  const [row] = calculateStockAnalytics([fill(1,'SELL',5,125)], {DEMO:150});
  expect(row).toMatchObject({unmatchedSellQty:5, matchedSoldQty:0, realizedPnL:0});
});
