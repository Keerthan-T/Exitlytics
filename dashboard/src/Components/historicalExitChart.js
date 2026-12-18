import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildHistoricalView, assessExit } from '../utils/advancedExit';
import { addDays } from '../utils/exitAnalysis';
import { dateText, duration, money, percent, signed, tone } from './exitDisplay';
import './historicalExitChart.css';

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const axis = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });

function usePlotWidth(ref) {
  const [width, setWidth] = useState(740);
  useLayoutEffect(() => {
    const update = () => setWidth(Math.max(1, ref.current.clientWidth));
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

// Measured pixels keep typography, the pointer position and the line in sync
// when the chart moves from a wide desktop to a phone.
function scaleFor(candles, orders, averageExit, width) {
  const prices = [averageExit, ...candles.flatMap(c => [c.low,c.high]), ...orders.map(o => o.price)];
  const min = Math.min(...prices), max = Math.max(...prices);
  const target = Math.max(max - min, max * 0.003, 0.04) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 2.5, 5, 10].find(v => v * magnitude >= target) || 10) * magnitude;
  const low = Math.max(0, Math.floor(min / step) * step - (max - min < step ? step : 0));
  const count = Math.max(2, Math.ceil((max - low) / step));
  const ticks = Array.from({length: count + 1}, (_, i) => low + step * i);
  const height = width < 530 ? 242 : 296;
  const left = 16 + Math.max(...ticks.map(t => axis.format(t).length)) * 7.5;
  const right = Math.max(left + 1, width - 15);
  const top = 18, bottom = height - 38;
  const y = price => bottom - (price - low) / (step * count) * (bottom - top);
  const stamps = candles.map(c => Date.parse(c.date));
  const span = stamps[stamps.length-1] - stamps[0];
  const xs = stamps.map(t => span ? left + (t - stamps[0]) / span * (right - left) : (left + right)/2);
  const path = candles.map((c,i) => (i ? 'L' : 'M') + xs[i] + ' ' + y(c.close)).join(' ');
  // Pick labels by pixel distance rather than by sample count (weekends and gaps).
  const labels = [0];
  const spacing = width < 460 ? 76 : 105;
  for (let i=1; i < xs.length - 1; i++) {
    if (xs[i] - xs[labels[labels.length-1]] >= spacing && xs[xs.length-1] - xs[i] >= spacing) labels.push(i);
  }
  if (xs.length > 1 && xs[xs.length-1] - xs[0] > 78) labels.push(xs.length-1);
  return { left, right, top, bottom, y, xs, ticks, path, labels, height };
}

function nearest(xs, pixel) {
  let start = 0, end = xs.length - 1;
  while (start < end) {
    const mid = (start + end) >> 1;
    if (pixel < (xs[mid] + xs[mid+1]) / 2) end = mid;
    else start = mid + 1;
  }
  return start;
}

function Readout({ candle, average, orders, locked, style }) {
  const gap = candle.close - average;
  return <div className="ex-tip" style={style} aria-hidden="true">
    <div><strong>{dateText(candle.date)}</strong>{locked && <span>Pinned</span>}</div>
    <div>Close <b>{money(candle.close)}</b></div>
    <div>vs avg. exit <b className={tone(gap)}>{percent(gap / average * 100, 2, true)}</b></div>
    <div>Open <b>{money(candle.open)}</b></div>
    <div>High <b>{money(candle.high)}</b></div>
    <div>Low <b>{money(candle.low)}</b></div>
    {orders.map(order => <div className="ex-sell" key={order.type}>{order.type} × {order.qty}
      <b>{money(order.value / order.qty)}</b></div>)}
  </div>;
}

function Outcome({ period, stats, view, jump, activeDate }) {
  return <aside className="ex-outcome" aria-label="Exit outcome assessment">
    <h4>Exit outcome</h4>
    {stats ? <>
      <div className="ex-edge-list">
        {[
          ['Missed upside', period.peakMissed, view.peak, 'high', 'ex-high'],
          ['Downside avoided', period.troughAvoided, view.trough, 'low', 'ex-low']
        ].map(([name, value, candle, side, colour]) =>
          <div className="ex-edge" key={side}>
            <div>{name}<strong>{money(value)}</strong></div>
            {candle && <button type="button" className={colour}
              aria-label={'Inspect ' + side + ' on ' + dateText(candle.date)}
              aria-pressed={activeDate === candle.date} onClick={() => jump(candle.date)}>
              <i/>{side === 'high' ? 'High' : 'Low'} {money(candle[side])} · {dateText(candle.date, false)} ↗
            </button>}
          </div>)}
      </div>
      <dl className="ex-facts">
        <div><dt>Exit percentile</dt><dd>{percent(period.percentile)}</dd></div>
        <div><dt>Profit captured</dt><dd>{percent(stats.captured)}</dd></div>
        <div><dt>Weighted time held</dt><dd>{duration(stats.holdingDays)}</dd></div>
      </dl>
    </> : <p className="ex-note">Some sales have no later prices in this period. Try a different period or refresh after the next close.</p>}
  </aside>;
}

function Timeline({ view, period, stats, band, onBand }) {
  const { candles, averageExit, orders, peak, trough } = view;
  const host = useRef(null);
  const graph = useRef(null);
  const width = usePlotWidth(host);
  const id = 'ex-fill-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [index, setIndex] = useState(null);
  const [locked, setLocked] = useState(false);
  const data = useMemo(() => {
    // No empty months before the first sale. Older buys stay in the order list.
    const byDate = new Map(candles.map((c,i) => [c.date, i]));
    const grouped = candles.map(() => []);
    for (const o of orders) {
      const bucket = grouped[byDate.get(o.date)];
      if (!bucket) continue;
      let item = bucket.find(a => a.type === o.type);
      if (!item) { item = { type:o.type, qty:0, value:0 }; bucket.push(item); }
      item.qty += o.qty;
      item.value += o.qty * o.price;
    }
    const scale = scaleFor(candles, orders.filter(o => byDate.has(o.date)), averageExit, width);
    return { ...scale, byDate, grouped };
  }, [candles, orders, averageExit, width]);
  const { xs, left, right, top, bottom, ticks, labels, height, path, y, grouped, byDate } = data;
  const last = candles.length-1;
  const active = candles[index];
  const pos = active ? xs[index] : 0;
  const tipWidth = Math.min(206, Math.max(width - 8, 1));
  const tipLeft = clamp(pos > width / 2 ? pos - tipWidth - 16 : pos + 16, 4, width - tipWidth - 4);
  const clear = () => { setLocked(false); setIndex(null); };
  useEffect(() => {
    if (!locked) return undefined;
    const unpin = e => { if (e.key === 'Escape') { setLocked(false); setIndex(null); } };
    window.addEventListener('keydown', unpin);
    return () => window.removeEventListener('keydown', unpin);
  }, [locked]);
  const select = i => {
    if (locked && index === i) { clear(); return; }
    setIndex(i);
    setLocked(true);
  };
  function fromPointer(e) {
    const box = e.currentTarget.getBoundingClientRect();
    return nearest(xs, (e.clientX - box.left) * width / box.width);
  }
  function keyDown(e) {
    if (e.key === 'Escape') { clear(); return; }
    const jumps = { ArrowRight: (index ?? -1)+1, ArrowLeft: (index ?? last+1)-1,
      ArrowUp: (index ?? -1)+1, ArrowDown: (index ?? last+1)-1, Home: 0, End: last };
    if (!Object.prototype.hasOwnProperty.call(jumps, e.key)) return;
    e.preventDefault();
    setLocked(true);
    setIndex(clamp(jumps[e.key], 0, last));
  }
  const cursor = index ?? last;
  const focused = candles[cursor];
  function goToDay(date) {
    const i = byDate.get(date);
    graph.current.focus({ preventScroll: true });
    setIndex(i);
    setLocked(true);
    const rect = graph.current.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      graph.current.scrollIntoView({ block: 'center' });
    }
  }
  const bandPath = candles.map((c,i) => xs[i] + ',' + y(c.high)).concat(
    candles.map((c,i) => xs[i] + ',' + y(c.low)).reverse()).join(' ');
  return <div className="ex-body">
    <div className="ex-market">
      <div className="ex-legend">
        <span><i/>Daily close</span>
        <span><i/>Avg. exit {money(averageExit)}</span>
        <label><input type="checkbox" checked={band} onChange={e => onBand(e.target.checked)}/>Daily range</label>
      </div>
      <div ref={host} className="ex-plot">
        <svg ref={graph} width="100%" height={height} viewBox={'0 0 ' + width + ' ' + height}
          role="slider" tabIndex={0} aria-label="Daily prices. Arrow keys inspect dates. Escape clears selection."
          aria-valuemin={0} aria-valuemax={last} aria-valuenow={cursor}
          aria-valuetext={dateText(focused.date) + ', close ' + money(focused.close) + ', open ' + money(focused.open) +
            ', high ' + money(focused.high) + ', low ' + money(focused.low)}
          onKeyDown={keyDown}
          onPointerMove={e => { if (!locked && e.pointerType !== 'touch') setIndex(fromPointer(e)); }}
          onPointerLeave={() => { if (!locked) setIndex(null); }}
          onFocus={() => { if (index === null) setIndex(last); }}
          onBlur={() => { if (!locked) setIndex(null); }}
          onClick={e => select(fromPointer(e))}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#55baff" stopOpacity=".23"/>
            <stop offset="100%" stopColor="#55baff" stopOpacity=".015"/>
          </linearGradient></defs>
          {ticks.map(t => <g key={t}>
            <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="#25334a" />
            <text x={left-10} y={y(t)+4} textAnchor="end">₹{axis.format(t)}</text>
          </g>)}
          {labels.map(i => <text key={i} x={xs[i]} y={height-10}
            textAnchor={last === 0 ? 'middle' : i === 0 ? 'start' : i === last ? 'end' : 'middle'}>
            {dateText(candles[i].date, false)}</text>)}
          {band && <polygon points={bandPath} fill="#83c3ff" opacity=".12" stroke="#9cd8ff" />}
          {last > 0 && <path d={path + ' L' + xs[last] + ' ' + bottom + ' H' + xs[0] + ' Z'} fill={'url(#' + id + ')'}/>}
          <line x1={left} x2={right} y1={y(averageExit)} y2={y(averageExit)} stroke="#f9be61" strokeWidth="1.5" strokeDasharray="6 5" />
          <path d={path} stroke="#64c5ff" fill="none" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
          {candles.map((c,i) => (i === last || last < 12) &&
            <circle key={c.date} cx={xs[i]} cy={y(c.close)} r={i === last ? 4.4 : 3.4} fill="#7bd4ff" stroke="#101a2a" strokeWidth="1.5" />)}
          {grouped.map((list,i) => list.map(o =>
            <path key={i + o.type} d={o.type === 'SELL' ? 'M-6 -5H6L0 6Z' : 'M-6 5H6L0 -6Z'}
              transform={'translate(' + xs[i] + ' ' + y(o.value/o.qty) + ')'}
              fill={o.type === 'SELL' ? '#f9be61' : '#56e2b6'} stroke="#101a2a" strokeWidth="1.3" />))}
          {stats && [[peak,'high','#52e3b4'],[trough,'low','#ff939a']].map(([c,side,color]) => c && (
            <g key={side}>
              <line x1={xs[byDate.get(c.date)]} x2={xs[byDate.get(c.date)]} y1={y(c.close)} y2={y(c[side])} stroke={color} strokeDasharray="2 2"/>
              <circle cx={xs[byDate.get(c.date)]} cy={y(c[side])} r="4.5" fill={color} stroke="#101a2a" strokeWidth="2"/>
            </g>
          ))}
          {active && <g>
            <line x1={pos} x2={pos} y1={top} y2={bottom} stroke="#b4c7e2" strokeDasharray="4 4"/>
            <line x1={left} x2={right} y1={y(active.close)} y2={y(active.close)} stroke="#8fc4f1" strokeOpacity=".55" strokeDasharray="3 4"/>
            <line x1={pos} x2={pos} y1={y(active.high)} y2={y(active.low)} stroke="#a2dcff" strokeWidth="2"/>
            <circle cx={pos} cy={y(active.close)} r="5" stroke="white" fill="#298ce8" strokeWidth="2"/>
          </g>}
        </svg>
        {active && <Readout candle={active} average={averageExit} orders={grouped[index]} locked={locked}
          style={width < 460 ? {position:'relative',top:0,marginTop:8} : {left:tipLeft, width:tipWidth}} />}
      </div>
      <div className="ex-caption">
        {locked ? <><span>{dateText(active.date)} · Pinned</span>
          <button type="button" className="ex-link" onClick={clear}>Clear selection</button></>
          : <><span>Hover or tap to inspect · ← → move</span><span className="ex-sell">▼ Sale</span></>}
      </div>
    </div>
    <Outcome period={period} stats={stats} view={view} activeDate={locked ? active?.date : null}
      jump={goToDay} />
  </div>;
}

export default function HistoricalExitChart({ plan, history, analysis, transactions, trade }) {
  const [days,setDays] = useState(90);
  const [band,setBand] = useState(false);
  const period = analysis.windows.find(w => w.days === days) || analysis.windows[0];
  const view = useMemo(() => {
    if (!period) return null;
    const result = buildHistoricalView(plan, history, transactions, period.days);
    // A gap between sales can be longer than the selected horizon. Do not
    // highlight a high or low that could not contribute to the result.
    const ranges = plan.sales.map(s => ({ start:s.date, end:addDays(s.date, period.days) }));
    const eligible = result.candles.filter(c => ranges.some(r => c.date > r.start && c.date <= r.end));
    return { ...result, peak: eligible.find(c => c.high === period.highest), trough: eligible.find(c => c.low === period.lowest) };
  }, [plan, history, transactions, period]);
  if (!period) return null;
  const stats = assessExit(trade, period);
  const candles = view.candles;
  const delta = period.lastDelta;
  const hypothetical = stats && Number.isFinite(trade.realizedPnL) ? trade.realizedPnL + delta : null;
  const several = plan.sales[0].date !== plan.sales[plan.sales.length-1].date;
  return <div className="ex-analysis">
    <div className="ex-compare">
      <div className="ex-answer" aria-live="polite">
        <div className="ex-kicker">If held · {period.days} days{!period.fullWindow && ' · To date'}</div>
        {stats ? <>
          <h4>Gross P&amp;L <strong className={tone(hypothetical)}>{signed(hypothetical)}</strong></h4>
          <p>{delta === 0 ? 'Sale proceeds would have been unchanged.' : Number.isFinite(stats.returnPct)
            ? 'Sale proceeds would have been ' + percent(Math.abs(stats.returnPct), 2) + (delta > 0 ? ' higher.' : ' lower.')
            : 'Compared with actual sale proceeds.'}</p>
        </> : <h4>Waiting for later prices</h4>}
      </div>
      <div className="ex-choice">
        <div>Change in proceeds vs. your exit</div>
        <div className="ex-periods" role="group" aria-label="Calendar days after each sale">
          {analysis.windows.map(w => <button key={w.days} type="button" aria-pressed={period.days === w.days}
            onClick={() => setDays(w.days)}>
            <span>{w.days} days{!w.fullWindow && <small> · To date</small>}</span>
            <b className={tone(w.lastDelta)}>{signed(w.lastDelta)}</b>
          </button>)}
        </div>
      </div>
    </div>
    {several && <p className="ex-message">Each sale has its own comparison period. The chart shows the combined timeline.</p>}
    {candles.length ? <>
      <Timeline key={period.days + history.fetchedAt} view={view} period={period} stats={stats} band={band} onBand={setBand}/>
      <div className="ex-foot"><span>{dateText(candles[0].date)} – {dateText(candles[candles.length-1].date)} · Yahoo Finance</span>
        <span>Historical comparison · Excludes fees, taxes and dividends</span></div>
    </> : <p className="ex-message">No daily prices for this period. Choose another range.</p>}
  </div>;
}
