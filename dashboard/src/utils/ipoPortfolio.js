import { indianDate } from './exitAnalysis';

// Completed IPO positions only; gross FIFO results before taxes and charges.
export function summarizeIpos(trades, transactions, historyFor = () => null) {
  const rows = trades.filter(t => t.tradeKind === 'ipo' && t.status === 'FULLY EXITED' && Number.isFinite(t.realizedPnL) && Number.isFinite(t.soldCost) && t.soldCost > 0).map(t => {
    const sales = transactions.filter(o => o.symbol === t.symbol && o.type === 'SELL').map(o => indianDate(o.date)).filter(Boolean).sort();
    const matches = (t.completedTrades || []).filter(m => Number.isFinite(m.qty) && m.qty > 0 && indianDate(m.buyDate) && indianDate(m.sellDate) && indianDate(m.buyDate) <= indianDate(m.sellDate));
    const qty = matches.reduce((s,m) => s + m.qty, 0);
    const holdingDays = qty > 0 && qty === t.matchedSoldQty ? matches.reduce((s,m) => s + m.qty * (Date.parse(indianDate(m.sellDate)) - Date.parse(indianDate(m.buyDate))) / 86400000, 0) / qty : null;
    const w = historyFor(t);
    const percentile = w && w.fullWindow && w.totalQty > 0 && w.coveredQty === w.totalQty && Number.isFinite(w.percentile) ? w.percentile : null;
    return {symbol:t.symbol, id:t.id, profit:t.realizedPnL, cost:t.soldCost, returnPct:100*t.realizedPnL/t.soldCost, exitDate:sales[sales.length-1] || null, holdingDays, percentile};
  });
  const sum = (a,k) => a.reduce((s,r) => s+r[k],0);
  const mean = k => {const a=rows.filter(r=>Number.isFinite(r[k])); return a.length ? sum(a,k)/a.length : null;};
  const ranked = [...rows].sort((a,b)=>b.returnPct-a.returnPct);
  const byDate = new Map();
  for(const r of rows) if(r.exitDate) byDate.set(r.exitDate,(byDate.get(r.exitDate)||0)+r.profit);
  let running=0;
  const curve=[...byDate].sort(([a],[b])=>a.localeCompare(b)).map(([date,profit])=>({date,total:running+=profit}));
  const cost=sum(rows,'cost'), profit=sum(rows,'profit');
  return {rows, profit, cost, returnPct:cost?100*profit/cost:null, winRate:rows.length?100*rows.filter(r=>r.profit>0).length/rows.length:null, holdingDays:mean('holdingDays'), percentile:mean('percentile'), historyCount:rows.filter(r=>r.percentile!==null).length, best:ranked[0], worst:ranked[ranked.length-1], curve, excluded:trades.length-rows.length};
}
