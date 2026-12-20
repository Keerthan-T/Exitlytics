import React, { useEffect, useRef, useState } from 'react';
import './exitlytics.css';

// Change this address if the dashboard runs on a different port or host.
const DASHBOARD = 'http://localhost:3001/';
const currency = new Intl.NumberFormat('en-IN', {
  style:'currency', currency:'INR', minimumFractionDigits:0, maximumFractionDigits:2
});
const exactCurrency = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'});
const money = value => (Number.isInteger(value) ? currency : exactCurrency).format(value);

// Illustrative closes at fixed calendar offsets. No imported orders or live prices.
const sale = 125;
const quantity = 40;
const prices = [
  [0,120],[1,123],[2,119],[3,116],[4,121],[7,118],[8,123],[9,126],
  [10,124],[11,125],[14,129],[15,127],[16,133],[17,136],[18,134],
  [21,131],[22,135],[23,134],[24,139],[25,136],[28,141],[29,140],[30,143.5],
  [31,142],[32,139],[35,142],[36,146],[37,143],[38,149],[39,146],[42,150],
  [43,146],[44,149],[45,148],[46,145],[49,141],[50,144],[51,143],[52,147],
  [53,145],[56,152],[57,153],[58,150],[59,154],[60,152],[63,156],[64,161],
  [65,159],[66,153],[67,154],[70,151],[71,154],[72,153],[73,156],[74,155],
  [77,158],[78,162],[79,160],[80,163],[81,166],[84,165],[85,161],[86,158],
  [87,162],[88,160],[90,164.5]
];

function Mark() {
  return <a className="xl-wordmark" href="#top" aria-label="Exitlytics home">
    <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
      <path fill="#68f0ca" d="M4 32 13 23h9l-9 9zM4 20l9-9h9l-9 9z"/>
      <path fill="#75bcff" d="M24 6h13v13l-4.2-4.2L19 28.6l-4.6-4.5 13.9-13.9z"/>
    </svg>
    <span>Exit<span>lytics</span></span>
  </a>;
}

function DashboardLink({ solid = false }) {
  return <a className={'xl-launch' + (solid ? ' xl-solid' : '')} href={DASHBOARD}>
    Open dashboard
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10h14m-6-6 6 6-6 6"/>
    </svg>
  </a>;
}

function ExampleChart({ rows }) {
  const [index, setIndex] = useState(null);
  const last = rows.length - 1;
  const horizon = rows[last][0];
  const edge = horizon === 90 ? 175 : horizon === 30 ? 150 : 130;
  const base = horizon === 90 ? 100 : horizon === 30 ? 112.5 : 115;
  const scale = Array.from({length:4}, (_,i) => edge - i*(edge-base)/3);
  const x = day => day / horizon * 100;
  const y = price => (edge - price) / (edge - base) * 100;
  const line = rows.map(([day, price],i) => (i ? 'L' : 'M') + x(day) + ',' + y(price)).join(' ');
  const current = index == null ? last : index;
  const [day, price] = rows[current];
  const dayName = day ? 'Day ' + day : 'Listing day';
  function inspect(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width * horizon;
    let closest = 0;
    rows.forEach(([offset],i) => {
      if (Math.abs(offset-at) < Math.abs(rows[closest][0]-at)) closest = i;
    });
    setIndex(closest);
  }
  function keys(e) {
    const next = {ArrowLeft:current-1,ArrowDown:current-1,ArrowRight:current+1,ArrowUp:current+1,Home:0,End:last};
    if (e.key === 'Escape') { setIndex(null); return; }
    if (!Object.prototype.hasOwnProperty.call(next,e.key)) return;
    e.preventDefault();
    setIndex(Math.max(0,Math.min(last,next[e.key])));
  }
  return <div className="xl-graph">
    <div className="xl-chart-key">
      <span><i/>Exit {money(sale)}</span>
      <strong>{dayName} close {money(price)}</strong>
    </div>
    <div className="xl-field" role="slider" aria-label="Sample prices by trading session"
      aria-valuemin={0} aria-valuemax={last} aria-valuenow={current}
      aria-valuetext={dayName + ' close ' + money(price)} tabIndex={0}
      onPointerMove={inspect} onPointerDown={inspect} onKeyDown={keys}
      onPointerLeave={e => { if (e.pointerType !== 'touch') setIndex(null); }}
      onBlur={() => setIndex(null)}>
      {scale.map(tick => <div key={tick} className="xl-gridline" style={{top:y(tick)+'%'}}>
        <span>{currency.format(tick)}</span>
      </div>)}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs><linearGradient id="xl-price-fill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#51f1c6" stopOpacity=".28" />
          <stop offset="1" stopColor="#51f1c6" stopOpacity=".014" />
        </linearGradient></defs>
        <path d={line+'V100 H0 Z'} fill="url(#xl-price-fill)"/>
        <path d={'M0 '+y(sale)+' H100'} stroke="#f7bc67" strokeWidth="1.7" strokeDasharray="6 5" vectorEffect="non-scaling-stroke"/>
        <path d={line} stroke="#69ebce" strokeWidth="3" fill="none" strokeLinejoin="round"
          strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      </svg>
      {index != null && <span className="xl-cursor" style={{left:x(day)+'%'}}/>}
      <span className="xl-dot" style={{left:x(day)+'%',top:y(price)+'%'}}/>
    </div>
    <div className="xl-axis"><span>Listing day</span><span>Day {horizon}</span></div>
  </div>;
}

function TradeExample() {
  const [days, setDays] = useState(30);
  const [held, setHeld] = useState(20);
  const rows = prices.filter(([day]) => day <= days);
  const difference = (rows[rows.length - 1][1] - sale) * held;
  return <section className="xl-example" id="example" aria-label="Interactive IPO example">
    <div className="xl-topline">
      <div>
        <div className="xl-label">Sample IPO</div>
        <h2>Sold {quantity} shares at {money(sale)}</h2>
      </div>
      <div role="group" aria-label="Days after sale" className="xl-period">
        {[7,30,90].map(n => <button type="button" key={n} onClick={() => setDays(n)}
          aria-label={n+' days'} aria-pressed={days===n}>{n}D</button>)}
      </div>
    </div>
    <ExampleChart key={days} rows={rows}/>
    <div className="xl-slider">
      <label htmlFor="xl-held">What if you held some shares?</label>
      <strong>{held} of {quantity}</strong>
      <input id="xl-held" type="range" value={held} min="0" max={quantity} step="1"
        aria-valuetext={held+' shares out of '+quantity} style={{'--portion':held/quantity*100+'%'}}
        onChange={e => setHeld(Number(e.target.value))}/>
    </div>
    <div className="xl-result" role="status" aria-live="polite" aria-atomic="true">
      <span>Change in proceeds on day {days}</span>
      <strong className={difference < 0 ? 'xl-less' : difference ? 'xl-more' : ''}>
        {difference === 0 ? 'No change' : money(Math.abs(difference))+(difference > 0 ? ' more' : ' less')}
      </strong>
    </div>
  </section>;
}

const steps = [
  ['Import your orders', 'Open the dashboard and upload a Groww order history workbook. Select an IPO and check the matched sales.'],
  ['Compare listing prices', 'Confirm the listing date and issue price. Compare your actual sales with that session’s open, close, high and low.'],
  ['Replay your exit', 'Load the price history to see the next 7, 30 or 90 days. Choose a later close and change how many shares you would have kept.']
];

export default function ExitlyticsLanding() {
  const demo = useRef(null);
  useEffect(() => {
    const title = document.title;
    document.title = 'Exitlytics | Intelligent Post-Trade Analytics';
    return () => { document.title = title; };
  }, []);
  function tryExample(event) {
    event.preventDefault();
    demo.current.querySelector('button[aria-pressed=true]').focus({preventScroll:true});
    demo.current.scrollIntoView({block:'center'});
  }
  return <div className="xl-page" id="top">
    <a className="xl-skip" href="#overview">Skip to introduction</a>
    <header className="xl-head">
      <div className="xl-wrap xl-nav">
        <Mark/>
        <nav aria-label="Main">
          <a href="#example" onClick={tryExample}>Try an example</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <DashboardLink/>
      </div>
    </header>
    <main className="xl-wrap" id="overview">
      <div className="xl-hero">
        <div className="xl-intro">
          <div className="xl-eyebrow"><span/>Post-trade analytics</div>
          <h1>Every exit<br/><span>tells a story.</span></h1>
          <p>Compare your IPO exits with listing-day prices. See how much more or less you could have earned by holding a few shares longer.</p>
          <div className="xl-actions">
            <DashboardLink solid/>
            <a href="#how-it-works" className="xl-more-link">How it works <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        <div ref={demo} className="xl-preview">
          <TradeExample/>
          <p>Illustrative prices. Change the time frame or drag the slider to try a different exit.</p>
        </div>
      </div>
      <section className="xl-guide" id="how-it-works" aria-labelledby="xl-how">
        <h2 id="xl-how">How it works</h2>
        <ol>{steps.map(([title,copy],i) => <li key={title}>
          <span aria-hidden="true">0{i+1}</span>
          <h3>{title}</h3><p>{copy}</p>
        </li>)}</ol>
        <p className="xl-note">The dashboard reads your workbook in the browser. When you request market data, it sends security details and any requested dates to your market backend.</p>
      </section>
    </main>
    <footer className="xl-wrap xl-footer">
      <Mark/><span>Historical comparisons only. No trade execution.</span><a href="#top">Back to top ↑</a>
    </footer>
  </div>;
}
