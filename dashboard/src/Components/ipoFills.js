// Keep the source order for tied timestamps. Never infer fills within a workbook row.
export function ipoFills(trade, rows) {
  if (trade.tradeKind !== 'ipo' || !rows?.length) return null;
  const counts = { BUY:0, SELL:0 };
  const fills = rows.filter(o => o.symbol === trade.symbol &&
    ['BUY','SELL'].includes(o.type) && +o.qty > 0 && +o.totalValue > 0)
    .map(o => ({ ...o, time:new Date(o.date).getTime() }))
    .sort((a,b) => (Number.isFinite(a.time)?a.time:Infinity) - (Number.isFinite(b.time)?b.time:Infinity))
    .map(o => ({
      type:o.type, label:(o.type==='BUY'?'Buy ':'Sell ')+(++counts[o.type]),
      price:o.totalValue/o.qty, qty:+o.qty, value:+o.totalValue,
      startDate:o.date, endDate:o.date
    }));
  if (!fills.length) return null;
  if (trade.currentPrice > 0) fills.push({type:'CMP', label:'CMP', price:trade.currentPrice});
  return fills;
}
