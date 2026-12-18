import React, { useEffect, useState } from 'react';
import { buildSecurities } from '../utils/marketApi';
import { buildExitPlan, analyzeExitHistory } from '../utils/exitAnalysis';
import { readHistoryCache } from '../utils/historyCache';
import { summarizeIpos } from '../utils/ipoPortfolio';
const money = n => n == null ? 'N/A' : new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
const pct = n => n == null ? 'N/A' : `${n.toFixed(1)}%`;
function ProfitChart({points}) {
  if(!points.length) return null;
  const min=Math.min(0,...points.map(p=>p.total)), max=Math.max(0,...points.map(p=>p.total));
  const y=v=>155-(v-min)/(max-min||1)*125;
  const first=Date.parse(points[0].date), last=Date.parse(points[points.length-1].date);
  const x=p=>points.length===1?350:65+(Date.parse(p.date)-first)/(last-first||1)*605;
  return <svg viewBox="0 0 710 200" role="img" aria-label="Cumulative gross IPO profit by final exit date" style={{width:'100%',maxHeight:240}}>
    <line x1="65" x2="670" y1={y(0)} y2={y(0)} stroke="#64748b" strokeDasharray="5 5"/>
    <polyline points={points.map(p=>`${x(p)},${y(p.total)}`).join(' ')} fill="none" stroke="#22d3ee" strokeWidth="2.5"/>
    {points.map(p=><circle key={p.date} cx={x(p)} cy={y(p.total)} r="4" fill="#22d3ee"><title>{p.date}: {money(p.total)}</title></circle>)}
    <text x="5" y="20" fill="#94a3b8" fontSize="12">{money(max)}</text><text x="5" y="170" fill="#94a3b8" fontSize="12">{money(min)}</text>
    <text x="65" y="190" fill="#94a3b8" fontSize="12">{points[0].date}</text><text x="670" y="190" textAnchor="end" fill="#94a3b8" fontSize="12">{points[points.length-1].date}</text>
  </svg>;
}
export default function IpoPortfolio({trades,transactions}) {
  const [,refresh]=useState(0);
  const [days,setDays]=useState(30);
  useEffect(()=>{const update=()=>refresh(n=>n+1);window.addEventListener('tradelens-history-saved',update);window.addEventListener('storage',update);return()=>{window.removeEventListener('tradelens-history-saved',update);window.removeEventListener('storage',update);};},[]);
  const securities=buildSecurities(transactions).securities;
  const result=summarizeIpos(trades,transactions,t=>{try{const plan=buildExitPlan(t,transactions,securities.find(s=>s.symbol===t.symbol));const history=plan&&readHistoryCache(plan);return history?analyzeExitHistory(plan,history).windows.find(w=>w.days===days):null;}catch{return null;}});
  const cards=[['Gross realized profit',money(result.profit)],['Completed IPO positions',result.rows.length],['Win rate',pct(result.winRate)],['Return on sold cost',pct(result.returnPct)],['Mean holding period',result.holdingDays==null?'N/A':`${result.holdingDays.toFixed(1)} days`],['Mean exit percentile',pct(result.percentile)]];
  return <section className="card rounded-4 border-secondary tl-panel mt-4"><div className="card-body p-3 p-xl-4">
    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2"><h3 className="h6 text-white fw-bold mb-0">IPO Portfolio Analytics</h3><div className="btn-group btn-group-sm" aria-label="Exit percentile horizon">{[7,30,90].map(d=><button key={d} type="button" className={`btn ${days===d?'btn-info':'btn-outline-info'}`} onClick={()=>setDays(d)}>{d} days</button>)}</div></div>
    <p className="small text-secondary mt-2">All completed IPO-classified positions in this report, independent of ledger filters. Historical coverage: {result.historyCount}/{result.rows.length}. {result.excluded} non-completed or invalid positions excluded.</p>
    <div className="row g-2">{cards.map(([label,value])=><div key={label} className="col-6 col-lg-4"><div className="border border-secondary rounded p-3 h-100"><div className="small text-secondary">{label}</div><div className="fs-5 text-info fw-bold">{value}</div></div></div>)}</div>
    <p className="small mt-3 text-secondary">Best return: {result.best?`${result.best.symbol} (${pct(result.best.returnPct)})`:'N/A'} · Worst return: {result.worst?`${result.worst.symbol} (${pct(result.worst.returnPct)})`:'N/A'}</p>
    <h4 className="h6 text-white">Cumulative profit by final exit date</h4><ProfitChart points={result.curve}/>
    <div className="table-responsive"><table className="table table-dark small align-middle"><thead><tr>{['IPO','Final exit','Gross P&L','Return','Holding days','Exit percentile'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.rows.map(r=><tr key={r.id}><td>{r.symbol}</td><td>{r.exitDate||'N/A'}</td><td className={r.profit>=0?'text-success':'text-danger'}>{money(r.profit)}</td><td>{pct(r.returnPct)}</td><td>{r.holdingDays==null?'N/A':r.holdingDays.toFixed(1)}</td><td>{pct(r.percentile)}</td></tr>)}</tbody></table></div>
    <p className="small text-secondary mb-0">Gross returns exclude fees and taxes. The curve books each completed position at its final sale date, not each partial execution. Mean percentile uses only saved histories with full calendar horizons and all sold shares covered; it weights IPO positions equally. Missing data stays N/A. IPO classification is estimated, not verified listing-day status. No automatic market requests.</p>
  </div></section>;
}
