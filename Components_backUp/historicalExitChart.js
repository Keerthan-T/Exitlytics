import React, { useState } from 'react';
import { buildHistoricalView, assessExit } from '../utils/advancedExit';
import './historicalExitChart.css';

const money = n => Number.isFinite(n) ? new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n) : 'N/A';
const pct = n => Number.isFinite(n) ? `${n.toFixed(1)}%` : 'N/A';
const day = d => Date.parse(d + 'T00:00:00Z');
const label = d => new Date(day(d)).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});

export default function HistoricalExitChart({ plan, history, analysis, transactions, trade }) {
  const [days,setDays] = useState(90);
  const [hover,setHover] = useState(null);
  if (!plan || !analysis.windows.length) return null;
  const view = buildHistoricalView(plan,history,transactions,days);
  const w = analysis.windows.find(v => v.days === days);
  const assessment = assessExit(trade,w);
  const { candles,orders,averageExit,peak,trough } = view;
  if (!candles.length) return null;
  const W=960,H=300,L=84,R=24,T=35,B=46;
  const dates = [...candles.map(c=>day(c.date)),...orders.map(o=>day(o.date))];
  const first=Math.min(...dates), last=Math.max(...dates);
  const prices=[...candles.flatMap(c=>[c.high,c.low]),...orders.map(o=>o.price),averageExit];
  const min=Math.min(...prices), max=Math.max(...prices), pad=Math.max((max-min)*0.08,1);
  const bottom=Math.max(0,min-pad), top=max+pad;
  const x=d=>L+(day(d)-first)/Math.max(last-first,86400000)*(W-L-R);
  const y=p=>T+(top-p)/(top-bottom)*(H-T-B);
  const path=candles.map((c,i)=>`${i?'L':'M'} ${x(c.date)} ${y(c.close)}`).join(' ');
  const active=hover===null?null:candles[Math.min(hover,candles.length-1)];
  function pointer(e){
    const rect=e.currentTarget.getBoundingClientRect();
    const pos=(e.clientX-rect.left)*W/rect.width;
    const idx=candles.reduce((best,c,i)=>Math.abs(x(c.date)-pos)<Math.abs(x(candles[best].date)-pos)?i:best,0);
    setHover(idx);
  }
  return <div className="tl-history-extra mt-4">
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
      <h4 className="h6 text-white mb-0">Market history & execution prices</h4>
      <div className="btn-group btn-group-sm" role="group" aria-label="Historical time horizon">{[7,30,90].map(n=><button key={n} type="button" aria-pressed={days===n} className={`btn ${days===n?'btn-info':'btn-outline-info'}`} onClick={()=>{setDays(n);setHover(null);}}>{n} days</button>)}</div>
    </div>
    <p className="small text-secondary mb-2">Daily closes from the first sale onward. Earlier purchases are shown as execution markers only; no earlier market prices are assumed. Window ends {days} calendar days after the final sale or at the last available candle.</p>
    <div className="tl-history-legend"><span>● Daily close</span><span className="tl-h-buy">▲ Buy</span><span className="tl-h-sell">▼ Sell</span><span className="tl-h-range">│ Daily low–high (intraday)</span><span>– – Average exit</span></div>
    <svg viewBox={`0 0 ${W} ${H}`} className="tl-history-svg" role="img" aria-label="Daily market close and actual buy and sell executions" onPointerMove={pointer} onPointerLeave={()=>setHover(null)}>
      {Array.from({length:5},(_,i)=>bottom+(top-bottom)*i/4).map((p,i)=><g key={i}><line x1={L} x2={W-R} y1={y(p)} y2={y(p)} stroke="#334155" strokeDasharray="3 5"/><text x={L-8} y={y(p)+4} textAnchor="end" fill="#94a3b8" fontSize="11">{money(p)}</text></g>)}
      {Array.from(new Set([0,Math.floor((candles.length-1)/2),candles.length-1])).map(i=><text key={i} x={x(candles[i].date)} y={H-15} textAnchor="middle" fontSize="11" fill="#94a3b8">{label(candles[i].date)}</text>)}
      <line x1={L} x2={W-R} y1={y(averageExit)} y2={y(averageExit)} stroke="#fbbf24" strokeDasharray="7 5"/>
      {candles.map(c=><line key={c.date} x1={x(c.date)} x2={x(c.date)} y1={y(c.high)} y2={y(c.low)} stroke="#475569"/>)}
      <path d={path} fill="none" stroke="#38bdf8" strokeWidth="2.3"/>
      {candles.map(c=><circle key={c.date} cx={x(c.date)} cy={y(c.close)} r="2" fill="#38bdf8"/>)}
      {orders.map((o,i)=><g key={i} transform={`translate(${x(o.date)},${y(o.price)})`}><path d={o.type==='BUY'?'M0 -7 L-6 5 L6 5 Z':'M0 7 L-6 -5 L6 -5 Z'} fill={o.type==='BUY'?'#34d399':'#fb7185'} stroke="#0b0f19"><title>{o.type} {o.qty} shares at {money(o.price)} on {o.date}</title></path></g>)}
      {[peak&&{c:peak,p:peak.high,txt:'High'},trough&&{c:trough,p:trough.low,txt:'Low'}].filter(Boolean).map(v=>{
        const px=x(v.c.date), py=y(v.p);
        const isHigh=v.txt==='High';
        const direction=isHigh?-1:1;
        const left=px>W-R-105;
        const textX=px+(left?-8:8);
        const textY=Math.max(13,Math.min(H-B+20,py+direction*15));
        return <g key={v.txt}>
          <title>{v.txt} {money(v.p)} on {v.c.date} (intraday)</title>
          {/* Highlight the actual daily range: the marker is at its endpoint, not the closing-price line. */}
          <line x1={px} x2={px} y1={y(v.c.high)} y2={y(v.c.low)} stroke="#fbbf24" strokeWidth="1.5"/>
          <line x1={px-4} x2={px+4} y1={py} y2={py} stroke="#fbbf24" strokeWidth="1.5"/>
          <circle cx={px} cy={py} r="3.5" fill="#fbbf24" stroke="#0b1220" strokeWidth="0.8"/>
          <path d={`M ${px} ${py+direction*4} L ${px} ${textY-3} L ${px+(left?-5:5)} ${textY-3}`} fill="none" stroke="#fbbf24" strokeWidth="0.8"/>
          <text x={textX} y={textY} textAnchor={left?'end':'start'} fill="#fbbf24" fontSize="10" stroke="#0b1220" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">{v.txt} {money(v.p)}</text>
        </g>;
      })}
      {active&&<g><line x1={x(active.date)} x2={x(active.date)} y1={T} y2={H-B} stroke="#e2e8f0" strokeDasharray="4 4"/><circle cx={x(active.date)} cy={y(active.close)} r="5" fill="#38bdf8" stroke="white"/></g>}
    </svg>
    <div className="tl-history-readout small" aria-live="off">{active?`${active.date} · Open ${money(active.open)} · High ${money(active.high)} · Low ${money(active.low)} · Close ${money(active.close)}`:`Average exit ${money(averageExit)} · Later high ${money(peak?.high)} · Later low ${money(trough?.low)} · Hover over chart for OHLC`}</div>
    <h4 className="h6 text-white mt-4">Exit outcome assessment · {days} days {w&&!w.fullWindow?'(to date)':''}</h4>
    {assessment?<><div className="tl-history-metrics">{[['Later close vs exit',pct(assessment.returnPct)],['Observed profit captured',pct(assessment.captured)],['Weighted holding period',assessment.holdingDays==null?'N/A':`${assessment.holdingDays.toFixed(1)} days`],['Exit percentile',pct(w.percentile)],['Potential upside missed',money(w.peakMissed)],['Potential downside avoided',money(w.troughAvoided)]].map(([title,value])=><div key={title}><span>{title}</span><strong>{value}</strong></div>)}</div><p className="mt-3 mb-1 text-white fw-semibold">{assessment.outcome}</p><p className="small text-secondary mb-1">{assessment.balance}. This describes observed outcomes, not the quality of the original decision.</p></>:<p className="small text-warning">Insufficient matched historical data for this horizon.</p>}
    <p className="small text-secondary mb-0">Profit captured = positive realized profit ÷ (realized profit + maximum observed missed upside). Later-close return is the gross change in proceeds relative to executed sale proceeds. The chart uses a shared timeline; table calculations retain each sale’s own horizon. No fees, dividends or taxes included. The ledger’s existing CMP-based labels are unchanged.</p>
  </div>;
}
