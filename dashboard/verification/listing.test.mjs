// All market prices, dates and identities below are test fixtures.
// Run from the extracted folder with Node 22.12+.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listingInputs, listingRequest, coversListing, compareListing, checkSplitInfo
} from '../src/utils/listingComparison.js';

const day = '2026-01-05';
const later = '2026-01-26';
const after = new Date('2026-02-05T05:00:00Z');
const security = { symbol:'SAMPLE', exchange:'NSE', isin:'INE000000000' };
const order = (qty, price, date = day, exchange = 'NSE') => ({
  symbol:'SAMPLE', type:'SELL', day:date, exchange, qty, value:Math.round(qty*price*100)/100
});
const fills = [order(16,624), order(5,662.32), order(6,719.15), order(4,766.90), order(4,767.15)];
const trade = { symbol:'SAMPLE', tradeKind:'ipo', status:'FULLY EXITED',
  totalSoldQty:35, matchedSoldQty:35, soldCost:14840, matchedSellValue:23746.70 };
const sample = listingInputs(trade, fills, security);
const bar = { date:day, open:624, high:780, low:610, close:750, split:0 };
const daily = (candle = bar, endDate = day) => ({
  startDate:day, endDate, security, candles:[candle]
});
const splitSales = listingInputs({
  ...trade, totalSoldQty:92, matchedSoldQty:92, soldCost:14904, matchedSellValue:14280
}, [order(50,165,later),order(12,140),order(30,145)], security);
const path = daily({...bar, open:147, high:175, low:138, close:148},later);
path.candles.push({...bar, date:later, open:164, high:170, low:155, close:160});

test('Five fills are weighted by actual shares, with no per-share rounding of proceeds', () => {
  const result = compareListing(sample, daily(), day, 424);
  assert.equal(result.saleCount,5);
  assert.equal(result.qty,35);
  assert.equal(result.dayQty,35);
  assert.equal(sample.unitCost,424);
  assert.equal(result.exit.toFixed(2),'678.48');
  assert.equal(result.returnOnIssue,60.02);
  assert.deepEqual(result.open,{price:624,change:47.17,delta:1906.70});
  assert.equal(result.high.delta,-3553.30);
  assert.equal(result.low.delta,2396.70);
  assert.equal(result.close.delta,-2503.30);
  assert.equal(result.outside,false);
});
test('Unsorted sales produce distinct all-sale and same-session results', () => {
  assert.equal(splitSales.first,day);
  assert.equal(splitSales.last,later);
  const all = compareListing(splitSales,path,day,162);
  const first = compareListing(splitSales,path,day,162,true);
  assert.equal(all.qty,92);
  assert.equal(all.exit.toFixed(2),'155.22');
  assert.equal(all.close.delta,664);
  assert.equal(first.qty,42);
  assert.equal(first.exit.toFixed(2),'143.57');
  assert.equal(first.close.delta,-186);
});
test('User-confirmed listing date may precede every sale', () => {
  const data = {...daily(),startDate:'2026-01-02',candles:[{...bar,date:'2026-01-02',close:650},bar]};
  const result = compareListing(sample,data,'2026-01-02',424);
  assert.equal(result.dayQty,0);
  assert.equal(result.close.delta,996.70);
  assert.throws(()=>compareListing(sample,data,'2026-01-02',424,true),/No sales/);
});
test('Missing dates never advance to the next available session', () => {
  const data = {...daily(),startDate:'2026-01-02'};
  assert.throws(()=>compareListing(sample,data,'2026-01-02',424),/No unique/);
  assert.throws(()=>compareListing(sample,{...daily(),candles:[bar,bar]},day,424),/No unique/);
});
test('Only matched, supported IPO trades are eligible', () => {
  for (const changes of [{tradeKind:'stock'},{status:'INCOMPLETE'},{matchedSoldQty:34},
      {totalSoldQty:36,matchedSoldQty:36},{soldCost:0},{matchedSellValue:23746.75}]) {
    assert.equal(listingInputs({...trade,...changes},fills,security),null);
  }
  assert.equal(listingInputs(trade,fills,null),null);
  assert.equal(listingInputs(trade,fills,{...security,exchange:'OTHER'}),null);
  assert.equal(listingInputs(trade,null,security),null);
  assert.equal(listingInputs(trade,[order(1,625),...fills],security),null);
});
test('Partial position uses only executed sells and ignores other symbols', () => {
  const trades = [...fills,{...order(2,200),symbol:'OTHER'},{...order(40,424),type:'BUY'}];
  const partial = listingInputs({...trade,status:'PARTIALLY SOLD',holdingQty:5}, trades, security);
  assert.equal(partial.qty,35);
  assert.equal(compareListing(partial,daily(),day,424).close.delta,-2503.30);
});
test('Invalid dates, prices and fractional share counts cannot enter the comparison', () => {
  for (const edit of [{day:'2026-02-29'},{qty:16.5},{value:NaN},{value:0}]) {
    assert.equal(listingInputs(trade,[{...fills[0],...edit},...fills.slice(1)],security), null);
  }
  for (const issue of [0,NaN,-1,Infinity]) {
    assert.throws(()=>listingRequest(sample,day,issue,after),/issue price/);
  }
  assert.throws(()=>listingRequest(sample,'2025-02-29',424,after),/valid listing/);
  assert.throws(()=>listingRequest(sample,later,424,after),/first sale/);
});
test('Single-day history can load at the backend cutoff of 4 pm IST', () => {
  assert.throws(()=>listingRequest(sample,day,424,new Date(day+'T10:29:59Z')),/4 pm IST/);
  assert.deepEqual(listingRequest(sample,day,424,new Date(day+'T10:30:00Z')),
    {security,startDate:day,endDate:day});
});
test('The full requested period includes the final sale and fits the 366-day backend limit', () => {
  assert.deepEqual(listingRequest(splitSales,day,162,after),{security,startDate:day,endDate:later});
  assert.equal(listingRequest(sample,'2025-01-05',424,after).endDate,day);
  assert.throws(()=>listingRequest(sample,'2025-01-04',424,after),/366-day/);
});
test('Wrong stock, ISIN, exchange or date range cannot supply cached prices', () => {
  const req = listingRequest(splitSales,day,162,after);
  assert.equal(coversListing(path,req),true);
  assert.equal(coversListing(daily(),req),false);
  for (const changes of [{symbol:'WRONG'},{isin:''},{exchange:'BSE'}]) {
    const wrong = {...path,security:{...security,...changes}};
    assert.equal(coversListing(wrong,req),false);
    assert.throws(()=>compareListing(splitSales,wrong,day,162),/does not match/);
  }
});
test('Split, unavailable split field or a flag from a broader range blocks comparisons', () => {
  for (const split of [2,null,undefined]) {
    assert.throws(()=>compareListing(sample,daily({...bar,split}),day,424),/split/);
  }
  assert.throws(()=>checkSplitInfo({...daily(),hasSplit:true}),/split/);
  assert.throws(()=>compareListing(splitSales,{...path,candles:[...path.candles,
    {...bar,date:'2026-01-08',split:2}]},day,162),/split/);
});
test('Bad market data cannot become a price benchmark', () => {
  for (const bad of [{open:0},{close:NaN},{low:670},{high:700}]) {
    assert.throws(()=>compareListing(sample,daily({...bar,...bad}),day,424),/invalid daily/);
  }
});
test('Exchange differences, later purchases and out-of-range executions can be flagged', () => {
  const input = listingInputs(trade,[{...fills[0],exchange:'BSE'},...fills.slice(1),
    {...order(1,430,later),type:'BUY'}],security);
  assert.equal(input.mixedVenue,true);
  assert.equal(input.latestBuy,later);
  assert.equal(compareListing(input,daily({...bar,high:755}),day,424).outside,true);
  const lower = {...path,candles:[{...path.candles[0],high:150},path.candles[1]]};
  assert.equal(compareListing(splitSales,lower,day,162).outside,false);
});
test('Issue-price edits change percentages only and round half-steps consistently', () => {
  const p = listingInputs({...trade,totalSoldQty:92,matchedSoldQty:92,soldCost:14904,
    matchedSellValue:14922.40},[order(92,162.20)],security);
  const a = compareListing(p,path,day,162);
  const b = compareListing(p,path,day,160);
  assert.equal(a.returnOnIssue,0.12);
  assert.equal(b.returnOnIssue,1.38);
  assert.equal(a.close.delta,1306.40);
  assert.equal(a.close.delta,b.close.delta);
  assert.equal(compareListing(p,daily({...path.candles[0],open:157.8}),day,160).open.change,-1.38);
});
test('Exact ties do not introduce negative zero or a fake gain', () => {
  const p = listingInputs({...trade,totalSoldQty:5,matchedSoldQty:5,soldCost:3311.60,
    matchedSellValue:3311.60},[order(5,662.32)],security);
  const prices = daily({...bar,open:662.32,close:662.32,high:662.32,low:662.32});
  const tie = compareListing(p,prices,day,662.32);
  assert.equal(tie.returnOnIssue,0);
  for (const key of ['open','high','low','close']) assert.equal(tie[key].delta,0);
});
