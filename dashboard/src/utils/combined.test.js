import { calculateStockAnalytics } from './tradeCalculations';
import { positions, summary } from './combined';
test('separate account costs and partial fills survive the combined view',()=>{
 const fill=(day,type,qty,price)=>({id:String(day),date:'2026-01-0'+day,qty,price,totalValue:qty*price,type,symbol:'DEMO',exchange:'NSE'});
 const books=[425,425,400].map((price,i)=>({id:String(i),name:'Portfolio '+i,overrides:{},
   orders:[fill(1,'BUY',35,price),fill(2,'SELL',15,450),fill(3,'SELL',20,450)]}));
 const {groups,totals}=summary(positions(books,calculateStockAnalytics),'ipo','');
 expect(groups).toHaveLength(1);
 expect(totals).toEqual({qty:105,sold:105,held:0,profit:350000,cost:4375000,count:3});
});
