// Run from the extracted archive with node --test tests/journal.test.mjs.
// Read only the dependency-free module to support both CRA and ESM projects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../dashboard/src/utils/journalData.js', import.meta.url));
const { buildJournal, filterOrders, orderDay, calendarGrid, summarize, journalCSV } =
  await import('data:text/javascript;base64,' + source.toString('base64'));

const trade = {symbol:'TEST',name:'Example Ltd',tradeKind:'ipo'};
const order = (date,type,qty,totalValue,extra={}) => ({symbol:'TEST',date,type,qty,totalValue,exchange:'NSE',...extra});
const buy = (d,q,v,more) => order(d,'BUY',q,v,more);
const sell = (d,q,v,more) => order(d,'SELL',q,v,more);
const make = (orders, override={}, file='report.xlsx') => buildJournal([{...trade,...override}], orders, true, file);
const sample = [buy('2025-12-01',2,200),buy('2025-12-04',3,360),sell('2026-01-02',3,390),sell('2026-02-15',2,200)];

test('Calendar dates use IST and reject invalid days', () => {
  assert.equal(orderDay('2025-12-17T18:30:00Z'),'2025-12-18');
  assert.equal(orderDay(new Date('2025-12-17T18:29:59Z')),'2025-12-17');
  assert.equal(orderDay('17/12/2025'),'2025-12-17');
  assert.equal(orderDay('2025-02-29'),'');
  assert.equal(orderDay('2024-02-29'),'2024-02-29');
});
test('FIFO partial sales use full purchase history before date or side filtering',()=>{
  const rows=make([...sample].reverse(),{realizedPnL:30});
  assert.deepEqual(rows.map(r=>r.pnl),[-4000,7000,null,null]);
  const jan=filterOrders(rows,{from:'2026-01-02',to:'2026-01-02',side:'SELL'});
  assert.equal(jan.length,1);
  assert.equal(jan[0].pnl,7000);
  assert.equal(summarize(rows).total.pnl,3000);
});
test('Only sales contribute gross P&L, monthly and daily totals agree',()=>{
  const stats=summarize(make(sample));
  assert.equal(stats.months.get('2026-01').pnl,7000);
  assert.equal(stats.days.get('2026-02-15').pnl,-4000);
  assert.equal(stats.months.get('2025-12').matched,0);
  assert.equal([...stats.days.values()].reduce((n,x)=>n+x.pnl,0),stats.total.pnl);
});
test('Duplicate fills keep separate notes and do not depend on refreshed CMP',()=>{
  const two=Array(2).fill(buy('2026-03-01',1,100));
  const a=make(two), b=make(two,{currentPrice:152,tradeKind:'stock'});
  assert.notEqual(a[0].id,a[1].id);
  assert.deepEqual(a.map(r=>r.id),b.map(r=>r.id));
  assert.notEqual(a[0].id,make(two,{},'another.xlsx')[0].id);
});
test('Same-day ordering uses timestamps, then input order',()=>{
  const rows=make([sell('2026-04-01T10:00:00+05:30',1,144),buy('2026-04-01T09:15:00+05:30',1,100)]);
  assert.equal(rows[0].pnl,4400);
  assert.equal(make([sell('2026-04-01',1,144),buy('2026-04-01',1,100)])[1].pnl,null);
});
test('Partial quantities use cumulative cost rounding',()=>{
  const rows=make([buy('2026-05-01',3,10),sell('2026-05-02',1,4),sell('2026-05-03',1,4),sell('2026-05-04',1,4)]);
  assert.equal(summarize(rows).total.pnl,200);
});
test('Unmatched sales never generate fictitious profit',()=>{
  const rows=make([buy('2026-01-01',1,100),sell('2026-01-02',3,500)]);
  assert.equal(rows[0].pnl,null);
  assert.ok(rows[0].reason);
  assert.equal(summarize(rows).total.unknown,1);
});
test('Inconsistent dashboard P&L is flagged instead of guessing',()=>{
  const rows=make(sample,{realizedPnL:300});
  assert.ok(rows.filter(r=>r.side==='SELL').every(r=>r.pnl===null&&r.reason.includes('dashboard')));
});
test('Do not combine two ISINs or missing dates into one purchase history',()=>{
  const rows=make([buy('2026-01-01',2,100,{isin:'ONE'}),sell('2026-01-02',2,400,{isin:'TWO'})]);
  assert.equal(rows[0].pnl,null);
  const missing=make([buy('',2,100),sell('2026-01-02',2,400)]);
  assert.equal(summarize(missing).undated,1);
  assert.equal(filterOrders(missing,{to:'2026-01-10'}).length,1);
  assert.equal(missing[0].pnl,null);
});
test('Loss, break-even and unknown values remain distinct',()=>{
  const rows=make([buy('2026-05-01',2,2),sell('2026-05-01',1,1),sell('2026-05-02',1,0.99)]);
  assert.equal(rows[0].pnl,-1);
  assert.equal(rows[1].pnl,0);
  assert.equal(rows[2].pnl,null);
  assert.equal(summarize(rows).total.matched,2);
});
test('Company search, category, stock and side work together',()=>{
  const rows=make(sample);
  assert.equal(filterOrders(rows,{query:' example ',kind:'ipo',symbol:'TEST',side:'SELL'}).length,2);
  assert.equal(filterOrders(rows,{kind:'stock'}).length,0);
  assert.equal(filterOrders(rows,{from:'2026-03-02',to:'2026-01-01'}).length,0);
});
test('Paired CSV keeps each entry linked to the correct exit',()=>{
  const pair=(date,buyPrice,exitPrice)=>({...trade,totalBoughtQty:1,totalSoldQty:1,averageBuyPrice:buyPrice,averageSellPrice:exitPrice,
    transactionGraph:[{type:'BUY',startDate:'2026-05-01'},{type:'SELL',endDate:date}]});
  const rows=buildJournal([pair('2026-05-06',100,90),pair('2026-05-04',60,110)],[],false,'paired.csv');
  assert.equal(rows.length,4);
  assert.deepEqual(rows.map(r=>r.pnl),[-1000,5000,null,null]);
});
test('Calendar starts Monday, pads full weeks and handles leap years',()=>{
  assert.equal(calendarGrid('2024-02').filter(Boolean).length,29);
  assert.equal(calendarGrid('2024-02')[3],'2024-02-01');
  assert.equal(calendarGrid('2026-03').length,42);
  assert.equal(calendarGrid('2026-13').length,0);
});
test('CSV has a BOM, escapes user text, and excludes notes by default',()=>{
  const rows=make(sample,{name:'=BAD,"Quoted"'});
  const notes={[rows[0].id]:' +danger\nSecond line'};
  const csv=journalCSV(rows);
  assert.equal(csv.charCodeAt(0),0xFEFF);
  assert.ok(csv.includes("'=BAD,") && csv.includes('""Quoted""'));
  assert.ok(csv.includes(',-40.00,'));
  assert.ok(!csv.includes('Note')&&!csv.includes('danger'));
  const withNotes=journalCSV(rows,notes);
  assert.ok(withNotes.includes("' +danger\nSecond line"));
});
test('Empty results are safe',()=>{
  const empty=buildJournal();
  assert.equal(empty.length,0);
  assert.equal(summarize(empty).periods.length,0);
  assert.equal(journalCSV(empty).split('\r\n').length,2);
});
