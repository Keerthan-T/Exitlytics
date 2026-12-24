import React, {useRef,useState} from 'react';
import {useAccount} from './accountAccess';
import {calculateStockAnalytics} from '../utils/tradeCalculations';
import {positions,summary} from '../utils/combined';
import './combined.css';

const fmt=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=n=>n===null?'N/A':fmt.format(n/100);
const date=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});
const label=row=>row.manual==='ipo'?'IPO':row.manual==='stock'?'Regular':row.detected?'Probable IPO':'Review';

export default function CombinedBooks({onSaved}) {
  const account=useAccount();
  const modal=useRef(null);
  const [ids,select]=useState([]);
  const [rows,setRows]=useState(null);
  const [busy,wait]=useState(false);
  const [error,fail]=useState('');
  const [mode,tab]=useState('ipo');
  const [query,search]=useState('');
  const books=(account.reports||[]).filter(b=>b.kind==='groww');
  if(!account.user || books.length<2)return null;
  const {groups,totals}=summary(rows||[],mode,query);
  async function load(){
    fail('');wait(true);
    try{
      const result=await account.combine(ids);
      setRows(positions(result.books,calculateStockAnalytics));
      search('');tab('ipo');
    }catch(e){fail(e.message);}
    finally{wait(false);}
  }
  async function change(row,value){
    wait(true);fail('');
    try{
      await account.classifySource(row.id,row.key,value);
      if(row.id===account.report?.id)onSaved(row.key,value);
      setRows(prev=>prev.map(item=>item===row?{...row,manual:value}:item));
    }catch(e){fail(e.message);}
    finally{wait(false);}
  }
  return <>
    <button className="cb-launch" type="button" aria-haspopup="dialog" disabled={busy}
      onClick={()=>{setRows(null);fail('');modal.current.showModal();}}>Combined order book ↗</button>
    <dialog className="cb-panel" ref={modal} aria-labelledby="cb-title" onKeyDown={e=>e.stopPropagation()}>
      <header><h2 id="cb-title">Combined order book</h2>
        <button type="button" onClick={()=>modal.current.close()}>Close</button></header>
      {error && <p role="alert">{error}</p>}
      {!rows ? <>
        <p>Select one original Groww portfolio per trading account. Exclude any merged report or duplicate copy to avoid counting trades twice.</p>
        <div className="cb-picks">{books.map(b=><label key={b.id}>
          <input type="checkbox" checked={ids.includes(b.id)} disabled={busy}
            onChange={e=>select(e.target.checked?[...ids,b.id]:ids.filter(id=>id!==b.id))}/>
          {b.name} {/^combined$/i.test(b.name.trim()) && <small>Check for overlap</small>}
        </label>)}</div>
        <p>Each book is calculated separately. This view creates no copies and leaves your active portfolio unchanged.</p>
        <button className="cb-main" type="button" disabled={busy||ids.length<2} onClick={load}>{busy?'Loading…':'Combine selected ('+ids.length+')'}</button>
      </> : <>
        <div className="cb-tools">
          <button type="button" disabled={busy} onClick={()=>setRows(null)}>Change portfolios ({ids.length})</button>
          {[['ipo','IPO trades'],['review','Review / regular'],['all','All positions']].map(([key,name])=>
            <button type="button" key={key} aria-pressed={mode===key} onClick={()=>tab(key)}>{name}</button>)}
          <input type="search" aria-label="Search symbol or portfolio" placeholder="Symbol or portfolio" value={query} onChange={e=>search(e.target.value)}/>
        </div>
        <p>Estimates include matching lots at 15:30 IST and some split exits within 30 days. Check Review / regular for other positions. Changing a classification saves it to that original portfolio for the entire ticker.</p>
        <div className="cb-totals"><strong>{groups.length} symbols · {totals.count} account positions</strong>
          <span>Buy value <b>{money(totals.cost)}</b></span><span>Realized <b>{money(totals.profit)}</b></span>
        </div>
        {!groups.length && <p>No matching positions. Check the other tabs or clear search.</p>}
        {groups.map(g=><details key={g.symbol} className="cb-group">
          <summary><b>{g.symbol}</b> · {g.count} {g.count===1?'portfolio':'portfolios'}
            <span>{g.qty} bought · {g.sold} sold · {g.held??'—'} held</span>
            <strong>{money(g.profit)}</strong></summary>
          {g.rows.map(row=><div className="cb-source" key={row.id}>
            <div className="cb-tools"><b>{row.book}</b><span>{label(row)}</span>
              <select aria-label={'Classification for '+row.symbol+' in '+row.book} disabled={busy}
                value={row.manual} onChange={e=>change(row,e.target.value)}>
                <option value="auto">Automatic</option><option value="ipo">IPO</option><option value="stock">Regular stock</option>
              </select>
            </div>
            <p>{row.reason}</p>
            <p>Buy value {money(row.cost)} · Realized {money(row.profit)} · Held {row.held??'—'}</p>
            <details><summary>Orders ({row.items.length})</summary>
              {row.items.map((o,i)=><div className="cb-fill" key={i}>
                <span>{Number.isFinite(+o.date)?date.format(o.date):'Check date'}</span>
                <b>{o.type} {o.qty}</b><span>{money(Math.round(o.totalValue*100))}</span>
              </div>)}
            </details>
          </div>)}
        </details>)}
      </>}
    </dialog>
  </>;
}
