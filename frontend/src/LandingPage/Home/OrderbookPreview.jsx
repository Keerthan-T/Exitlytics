import React, { useRef, useState } from 'react';

// Fictional examples only. Values are in paise, including the sample CMP.
// The first trade matches the hero's 40-share example at day 90.
const samples = [
  ['SOLARA',   40, 10000, 12500, 16450],
  ['NORTHMILL',35, 41900, 58115, 54160],
  ['PEAKLABS', 24, 66000, 84250, 98125],
  ['BLUEMINT', 60, 25800, 23160, 21480],
  ['ARCVOLT',  30, 48500, 71560, 65420]
];
const filters = [
  ['all','All'], ['early','Sold Early'], ['optimal','Optimal'], ['cutloss','Cut Loss']
];
const trades = samples.map(([symbol, qty, buy, exit, cmp]) => {
  const realized = (exit - buy) * qty;
  const missed = Math.max(0, cmp - exit) * qty;
  // Match the main ledger's 5% threshold and precedence.
  const verdict = cmp * 100 > exit * 105 ? 'early' : realized < 0 ? 'cutloss' : 'optimal';
  return { symbol, qty, buy, exit, cmp, realized, missed, verdict };
});
const price = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR'});
const amount = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:0,minimumFractionDigits:0});
const quote = p => price.format(p / 100);
const money = p => amount.format(p / 100);
const sum = key => trades.reduce((v,t) => v + t[key],0);
const total = sum('realized');
const missed = sum('missed');
const wins = trades.filter(t => t.realized > 0).length;
const stats = [
  ['Total realized profit', money(total), wins + ' of ' + trades.length + ' profitable'],
  ['Missed post-sale profit', money(missed), 'At sample CMP'],
  ['Opportunity loss ratio', total ? Math.round(100 * missed / Math.abs(total)) + '%' : '—', 'Missed ÷ realized'],
  ['Completed positions', trades.length, 'Fully exited']
];

function Tour() {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const [playing, setPlaying] = useState(false);
  const file = './exitlytics-tour.mp4';
  function open() {
    const box = dialog.current;
    if (!box.showModal) {
      window.location.assign(file);
      return;
    }
    box.showModal();
    setPlaying(true);
  }
  return <>
    <button type="button" className="xl-watch" aria-haspopup="dialog" ref={trigger} onClick={open}>
      <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="9" stroke="currentColor" strokeWidth="1.6"/>
        <path d="M8 5.9v8.2l6-4.1z" fill="currentColor"/>
      </svg>
      Watch demo
    </button>
    <dialog ref={dialog} className="xl-tour" aria-labelledby="xl-tour-title"
      onClose={() => { setPlaying(false); trigger.current?.focus(); }}>
      <div><strong id="xl-tour-title">Exitlytics walkthrough</strong>
        <button type="button" onClick={() => dialog.current.close()}>Close <span aria-hidden="true">×</span></button>
      </div>
      {playing && <video controls autoPlay playsInline muted aria-label="Silent walkthrough of the sample trade simulator and orderbook filters">
        <source src={file} type="video/mp4" />
        <source src="./exitlytics-tour.webm" type="video/webm" />
      </video>}
      <p>Change the holding period, adjust the share count, then filter the ledger and open a trade. <a href={file} download>Download video</a></p>
    </dialog>
  </>;
}

function TradeRow({ trade:t, expanded, toggle, onMove }) {
  const { symbol, qty, buy, exit, cmp, realized, missed, verdict } = t;
  const label = filters.find(([key]) => key === verdict)[1];
  const change = (cmp - exit) * qty;
  const pct = (exit / buy - 1) * 100;
  const id = 'xl-detail-' + symbol;
  return <>
    <tr className={'xl-entry' + (expanded ? ' xl-chosen' : '')} onClick={toggle}>
      <th scope="row">
        <button type="button" className="xl-stock" aria-expanded={expanded}
          aria-controls={expanded ? id : undefined} onKeyDown={onMove}
          onClick={e => { e.stopPropagation(); toggle(); }}>
          <span className="xl-avatar" aria-hidden="true">{symbol.slice(0,2)}</span>
          <span>{symbol}<small>{qty} shares sold</small></span>
          <span className="xl-chevron" aria-hidden="true"/>
        </button>
      </th>
      <td className="xl-pair"><span className="xl-mob">Buy / Exit</span>
        <span>{quote(buy)} <span className="xl-exit">→ {quote(exit)}</span></span></td>
      <td className="xl-cmp"><span className="xl-mob">CMP</span>{quote(cmp)}</td>
      <td className={realized >= 0 ? 'xl-more' : 'xl-less'}><span className="xl-mob">Realized P&amp;L</span>
        {realized > 0 ? '+' : ''}{money(realized)}</td>
      <td className={missed ? 'xl-amber' : ''}><span className="xl-mob">Missed P&amp;L</span>{money(missed)}</td>
      <td className="xl-verdict"><span className={'xl-tag xl-'+verdict}>{label}</span></td>
    </tr>
    {expanded && <tr className="xl-detail" id={id}>
      <td colSpan="6">
        <strong>{symbol} · {pct > 0 ? '+' : ''}{pct.toFixed(2)}% return</strong>
        <span>You sold {qty} shares for {quote(qty * exit)}. At the sample CMP, they would be worth {quote(qty * cmp)}
          {' '}({quote(Math.abs(change))} {change > 0 ? 'more' : 'less'}).</span>
      </td>
    </tr>}
  </>;
}

export default function OrderbookPreview() {
  const [filter,setFilter] = useState('all');
  const [selected,setSelected] = useState(null);
  const table = useRef(null);
  const visible = trades.filter(t => filter === 'all' || t.verdict === filter);
  function move(event,i) {
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const j = Math.max(0, Math.min(visible.length-1,i+(event.key === 'ArrowDown' ? 1 : -1)));
    table.current.querySelectorAll('.xl-stock')[j].focus();
  }
  return <section className="xl-book" id="orderbook" aria-labelledby="xl-book-title">
    <div className="xl-booktop">
      <div>
        <div className="xl-eyebrow"><span/>Dashboard preview</div>
        <h2 id="xl-book-title">Broker Orderbook Analytics Ledger</h2>
      </div>
      <Tour/>
    </div>
    <div className="xl-sheet">
      <dl className="xl-stats" aria-label="Totals for all sample positions">
        {stats.map(([title,value,detail]) => <div key={title}>
          <dt>{title}</dt><dd>{value}<small>{detail}</small></dd>
        </div>)}
      </dl>
      <div className="xl-toolbar">
        <div>
          <strong aria-live="polite">{visible.length} of {trades.length} sample trades</strong>
          <p>Select a stock to review the sale. Totals include every sample trade.</p>
        </div>
        <div className="xl-filters" role="group" aria-label="Filter sample trades">
          {filters.map(([key,label]) => <button type="button" key={key} aria-pressed={filter===key}
            onClick={()=>{setFilter(key);setSelected(null);}}>{label}</button>)}
        </div>
      </div>
      <table ref={table} className="xl-orders" aria-label="Sample orderbook">
        <thead><tr>
          <th scope="col">Stock</th><th scope="col">Buy / Exit</th><th scope="col">CMP feed</th>
          <th scope="col">Realized P&amp;L</th><th scope="col">Missed P&amp;L</th><th scope="col">Verdict</th>
        </tr></thead>
        <tbody>
          {visible.map((t,i) => <TradeRow trade={t} key={t.symbol} expanded={selected===t.symbol}
            toggle={()=>setSelected(old=>old===t.symbol?null:t.symbol)} onMove={e=>move(e,i)}/>)}
        </tbody>
      </table>
      <p className="xl-disclaimer">Fictional trades and prices. CMP means current market price. The verdict compares the sale with this sample price.</p>
    </div>
  </section>;
}
