// Run from the extracted folder with Node 22.12 or later.
// The examples below are offline. All dates and candles are test fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, indianDate, analyzeExitHistory, buildExitPlan } from '../src/utils/exitAnalysis.js';
import { compareExit, distributeShares, scenarioDates } from '../src/utils/exitSimulation.js';

const start = '2026-01-05';
const day = offset => addDays(start, offset);
const now = new Date('2026-05-10T04:00:00Z');
const security = {symbol:'SAMPLE', exchange:'NSE'};
const candle = (i, close, high = close, low = close) =>
  ({date:day(i), open:close, high, low, close, split:0});
const feed = (...candles) => ({ candles });
function example(fills = [[1,100,0]], buy = 95) {
  const transactions = fills.map(([qty, price, when = 0]) => ({
    type:'SELL', symbol:security.symbol, qty, totalValue:Math.round(qty * price * 100)/100, date:day(when)
  }));
  // Independent whole-paise reference for the input trade. The import layer
  // is outside the scope of these post-import tests.
  const qty = fills.reduce((sum,[n]) => sum + n, 0);
  const paise = fills.reduce((sum,[n,p]) => sum + n * Math.round(p*100), 0);
  const trade = {symbol:security.symbol, status:'FULLY EXITED', tradeKind:'ipo',
    totalSoldQty:qty, matchedSoldQty:qty, matchedSellValue:paise / 100,
    realizedPnL:(paise - Math.round(buy * 100)*qty)/100, soldCost:buy*qty};
  const plan = buildExitPlan(trade, transactions, security, now);
  return {trade,plan,transactions};
}
function run(ex,hist,d,qty) {
  return compareExit(ex.plan,ex.trade,hist,day(d),qty);
}
const ss = example([[16,624],[5,662.32],[6,719.15],[4,766.90],[4,767.15]],424);
const park = example([[92,162.20]],162);
const parkHistory = feed(candle(0,148,175,130),candle(1,154,162.70,138.10),
  candle(7,148.36),candle(30,151.41),candle(85,202,208.72),candle(90,194.74));

test('Five executed fills reconcile to 35 shares at a weighted 678.48',()=>{
  const {sales,totalQty}=ss.plan;
  const proceeds=sales.reduce((a,s)=>a+s.qty*s.price,0);
  assert.equal(totalQty,35);
  assert.equal(proceeds.toFixed(2),'23746.70');
  assert.equal((proceeds/totalQty).toFixed(2),'678.48');
  assert.equal((proceeds-ss.trade.soldCost).toFixed(2),'8906.70');
  assert.equal((100*(proceeds/ss.trade.soldCost-1)).toFixed(2),'60.02');
});
test('Multiple sales at one later close aggregate in rupees',()=>{
  const rows=analyzeExitHistory(ss.plan,feed(candle(2,700))).windows;
  assert.equal(rows[0].lastDelta,753.30);
  assert.equal(rows[0].peakMissed,1404.40);
  assert.equal(rows[0].troughAvoided,651.10);
  assert.equal(rows[0].percentile,40);
});
test('A reconstructed execution of 3311.60 / 5 ties a 662.32 close',()=>{
  const ex=example([[5,662.32]]);
  const rank = value=>analyzeExitHistory(ex.plan,feed(candle(1,value))).windows[0].percentile;
  assert.equal(rank(662.32),50);
  assert.equal(rank(662.3201),0);
  assert.equal(rank(662.3199),100);
});
test('Each fill has its own end date and quantity weight',()=>{
  const ex=example([[1,120,10],[3,100,0]]);
  const {windows}=analyzeExitHistory(ex.plan,feed(candle(17,105),candle(8,999),candle(7,110)));
  assert.equal(windows[0].lastDelta,15);
  assert.equal(windows[0].highest,110);
  assert.equal(windows[0].percentile,25);
});
test('No post-sale prices for one fill suppresses a misleading total',()=>{
  const ex=example([[1,120,10],[3,100,0]]);
  const first=analyzeExitHistory(ex.plan,feed(candle(7,110))).windows[0];
  assert.equal(first.coveredQty,3);
  for (const key of ['highest','lowest','lastDelta','peakMissed','troughAvoided','percentile']) assert.equal(first[key],null);
});
test('The sale day does not contribute to subsequent highs, lows or ranks',()=>{
  const windows=analyzeExitHistory(park.plan,parkHistory).windows;
  assert.deepEqual(windows.map(w=>w.highest),[162.7,162.7,208.72]);
  assert.deepEqual(windows.map(w=>w.lowest),[138.1,138.1,138.1]);
  assert.deepEqual(windows.map(w=>w.percentile),[100,100,60]);
});
test('7, 30 and 90 day differences agree with the historical example',()=>{
  const windows=analyzeExitHistory(park.plan,parkHistory).windows;
  assert.deepEqual(windows.map(w=>w.lastDelta),[-1273.28,-992.68,2993.68]);
  assert.equal(windows[2].peakMissed,4279.84);
  assert.equal(windows[2].troughAvoided,2217.2);
});
test('Last available close is used when the horizon falls on a non-trading day',()=>{
  const hist=feed(candle(3,103),candle(4,109),candle(8,210));
  assert.equal(analyzeExitHistory(example().plan,hist).windows[0].lastDelta,9);
});
test('Split or missing split history disables both comparisons',()=>{
  for (const split of [2,null]) {
    const h=feed({...candle(1,110),split});
    assert.deepEqual(analyzeExitHistory(park.plan,h).windows,[]);
    assert.deepEqual(scenarioDates(park.plan,h),[]);
    assert.equal(run(park,h,1,[1]),null);
  }
});
test('An open trade, unmatched sale, regular stock or wrong security is ineligible',()=>{
  const {trade,transactions}=park;
  for (const fields of [{status:'PARTIALLY SOLD'},{matchedSoldQty:91},{tradeKind:'stock'}])
    assert.equal(buildExitPlan({...trade,...fields},transactions,security,now),null);
  assert.equal(buildExitPlan(trade,transactions,{symbol:'OTHER'},now),null);
});
test('Indian calendar dates are preserved across midnight and month end',()=>{
  assert.equal(indianDate('2026-01-31T18:30:00Z'),'2026-02-01');
  assert.equal(indianDate('2026-01-31T18:29:59Z'),'2026-01-31');
  assert.equal(indianDate('2026-02-29'),null);
  assert.equal(addDays('2024-02-28',1),'2024-02-29');
});
test('Recent exits mark unfinished periods and ignore future candles',()=>{
  const plan=buildExitPlan(park.trade,park.transactions,security,new Date(day(8)));
  const {windows}=analyzeExitHistory(plan,parkHistory);
  assert.deepEqual(windows.map(w=>w.fullWindow),[true,false,false]);
  assert.equal(windows[2].lastDelta,-1273.28);
  assert.equal(run({...park,plan},parkHistory,90,[10]),null);
});
test('A sale on the current day does not request an unavailable future range',()=>{
  assert.equal(buildExitPlan(park.trade,park.transactions,security,new Date(start)),null);
});
test('Zero held shares exactly retain the realized result',()=>{
  const result=run(park,parkHistory,90,[0]);
  assert.equal(result.gross,18.40);
  assert.equal(result.difference,0);
});
test('Holding half of 92 shares at 194.74 adds 1496.84',()=>{
  const result=run(park,parkHistory,90,[46]);
  assert.equal(result.gross,1515.24);
  assert.equal(result.difference,1496.84);
  assert.equal(result.returnPct.toFixed(2),'10.17');
});
test('All held shares reconcile to the main 90 day estimate',()=>{
  const result=run(park,parkHistory,90,[92]);
  assert.equal(result.gross,3012.08);
  assert.equal(result.difference,analyzeExitHistory(park.plan,parkHistory).windows[2].lastDelta);
});
test('The final sale-day close is a separate available reference',()=>{
  assert.equal(run(park,parkHistory,0,[92]).gross,-1288);
  assert.equal(run(park,parkHistory,0,[46]).difference,-653.2);
});
test('A chosen earlier date cannot be applied to shares sold later',()=>{
  const multi=example([[2,101,0],[3,112,4]]);
  const h=feed(candle(1,120),candle(4,110),candle(7,115));
  assert.equal(run(multi,h,1,[2,3]),null);
  assert.equal(run(multi,h,4,[2,0]).difference,18);
  assert.equal(run(multi,h,5,[2,0]),null);
});
test('A 17 share scenario distributes whole shares with no extra shares',()=>{
  const counts=distributeShares(ss.plan.sales,17);
  assert.deepEqual(counts,[8,2,3,2,2]);
  const result=run(ss,feed(candle(1,700)),1,counts);
  assert.equal(result.difference,357.81);
  assert.equal(result.gross,9264.51);
});
test('Deferring the same quantity from different sales gives different results',()=>{
  const h=feed(candle(1,700));
  assert.equal(run(ss,h,1,[4,0,0,0,0]).difference,304);
  assert.equal(run(ss,h,1,[0,0,0,0,4]).difference,-268.6);
});
test('Invalid or unbalanced quantities never produce a scenario',()=>{
  for (const n of [-1,93,1.1,NaN]) {
    assert.equal(distributeShares(park.plan.sales,n),null);
    assert.equal(run(park,parkHistory,7,[n]),null);
  }
  assert.equal(run(park,parkHistory,7,[]),null);
  assert.equal(run({...park,trade:{...park.trade,realizedPnL:1500}},parkHistory,7,[20]),null);
});
test('All 36 possible totals conserve shares and stay inside each execution',()=>{
  for(let n=0;n<=35;n++){
    const counts=distributeShares(ss.plan.sales,n);
    assert.equal(counts.reduce((a,b)=>a+b,0),n);
    assert(counts.every((q,i)=>Number.isInteger(q)&&q>=0&&q<=ss.plan.sales[i].qty));
  }
});
test('Half a paise rounds consistently when subtracting nearly equal totals',()=>{
  const ex=example([[1,100]],100);
  for(const [close,expected] of [[100.005,0.01],[99.995,-0.01]]){
    const h=feed(candle(1,close));
    assert.equal(analyzeExitHistory(ex.plan,h).windows[0].lastDelta,expected);
    assert.equal(run(ex,h,1,[1]).gross,expected);
  }
});
test('A missing sale-day candle is never backfilled or invented',()=>{
  const prices=feed(candle(3,153),candle(1,146));
  assert.deepEqual(scenarioDates(park.plan,prices).map(c=>c.date),[day(1),day(3)]);
  assert.equal(run(park,prices,0,[46]),null);
});
