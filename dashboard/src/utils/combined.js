import {classifyOrders, indexOrdersBySymbol} from './ipoClassification';

// Use the dashboard's existing FIFO engine independently for each portfolio.
export function positions(books, calculate) {
  const rows=[];
  for(const book of books) {
    const orders=book.orders.map(o=>({...o,date:new Date(o.date)}));
    const indexed=indexOrdersBySymbol(orders);
    const analytics=new Map(calculate(orders,{}).map(t=>[t.symbol,t]));
    for(const [symbol,items] of indexed) {
      const trade=analytics.get(symbol);
      const key='STOCK-'+symbol;
      const buys=items.filter(o=>o.type==='BUY');
      const sold=items.filter(o=>o.type==='SELL').reduce((n,o)=>n+o.qty,0);
      const qty=buys.reduce((n,o)=>n+o.qty,0);
      const cost=buys.reduce((n,o)=>n+Math.round(o.totalValue*100),0);
      const auto=classifyOrders(items);
      const incomplete=!trade || trade.status==='INCOMPLETE' || trade.unmatchedSellQty>0 || sold>qty;
      const manual=book.overrides[key] || 'auto';
      const detected=!incomplete && auto.kind==='ipo';
      const reason=incomplete?'Unmatched or incomplete orders. Check the source.':auto.reason;
      rows.push({symbol,key,id:book.id,book:book.name,items,qty,sold,cost,manual,detected,reason,
        held:incomplete?null:qty-sold,
        profit:incomplete || !Number.isFinite(trade.realizedPnL)?null:Math.round(trade.realizedPnL*100)});
    }
  }
  return rows;
}

export function summary(rows,mode,query) {
  const groups=new Map();
  const totals={qty:0,sold:0,held:0,cost:0,profit:0,count:0};
  const needle=query.trim().toLowerCase();
  for(const row of rows){
    const ipo=row.manual==='auto'?row.detected:row.manual==='ipo';
    if((mode==='ipo' && !ipo)||(mode==='review' && ipo)) continue;
    if(![row.symbol,row.book].some(v=>v.toLowerCase().includes(needle))) continue;
    if(!groups.has(row.symbol)) groups.set(row.symbol,{symbol:row.symbol,rows:[],qty:0,sold:0,held:0,cost:0,profit:0,count:0});
    const group=groups.get(row.symbol);
    group.rows.push(row);
    for(const dest of [group,totals]){
      dest.count++;
      for(const field of ['qty','sold','held','cost','profit']){
        dest[field]=dest[field]===null || row[field]===null?null:dest[field]+row[field];
      }
    }
  }
  return {totals,groups:Array.from(groups.values()).sort((a,b)=>a.symbol.localeCompare(b.symbol))};
}
