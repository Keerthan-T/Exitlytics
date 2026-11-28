import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { makePriceScale } from '../utils/chartScale';

const TYPES = ['BUY', 'SELL', 'CMP'];
const pointClass = (type) => `tl-point-${TYPES.includes(type) ? type.toLowerCase() : 'neutral'}`;
const fmt = (value) => `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: '2-digit', timeZone: 'Asia/Kolkata'
      })
    : '';
}

function midpoint(start, end) {
  if (!start || !end) return null;
  const a = new Date(start).getTime();
  const b = new Date(end).getTime();
  return Number.isFinite(a) && Number.isFinite(b)
    ? new Date(a + (b - a) / 2)
    : null;
}

// Keep every transaction point, but only print as many labels as fit.
function getLabelIndexes(count, plotWidth) {
  const maxLabels = Math.max(2, Math.floor(plotWidth / 82) + 1);
  const visible = Math.min(count, maxLabels);
  if (visible <= 1) return new Set(count ? [0] : []);
  return new Set(Array.from({ length: visible }, (_, i) =>
    Math.round(i * (count - 1) / (visible - 1))));
}

// Place the tooltip beside the selected point, not in a fixed corner.
// Prefer nearby positions that avoid data markers, line segments and axis labels.
export function getTooltipPosition(active, coords, bounds, box) {
  const { left, right, top, bottom } = bounds;
  const w = box.width;
  const h = box.height;
  const gap = 12;
  const clamp = (value, min, max) => Math.min(Math.max(min, max), Math.max(min, value));
  const { x, y } = active;
  const candidates = [
    [x + gap, y - h / 2], [x - w - gap, y - h / 2],
    [x - w / 2, y - h - gap], [x - w / 2, y + gap],
    [x + gap, y - h - gap], [x - w - gap, y - h - gap],
    [x + gap, y + gap], [x - w - gap, y + gap]
  ];
  let best = null;
  for (const [cx, cy] of candidates) {
    const px = clamp(cx, left, right - w);
    const py = clamp(cy, top, bottom - h);
    const contains = (a, b, margin = 0) =>
      a >= px - margin && a <= px + w + margin && b >= py - margin && b <= py + h + margin;
    const dx = Math.max(px - x, x - (px + w), 0);
    const dy = Math.max(py - y, y - (py + h), 0);
    let score = Math.hypot(dx, dy);
    // The selected marker and its crosshair intersection must stay readable.
    if (contains(x, y, 8)) score += 100000;
    // Avoid obscuring other points or the plotted line when space permits.
    for (let i = 0; i < coords.length; i++) {
      const p = coords[i];
      if (contains(p.x, p.y, 5)) score += 300;
      if (i === 0) continue;
      const a = coords[i - 1];
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 8));
      for (let j = 0; j <= n; j++) {
        const f = j / n;
        if (contains(a.x + (p.x - a.x) * f, a.y + (p.y - a.y) * f, 2)) score += 12;
      }
    }
    if (!best || score < best.score) best = { left: px, top: py, score };
  }
  return { left: best.left, top: best.top };
}

export default function PriceChart({
  title, subtitle, points = [], priceSource, size = 'normal', onActivate
}) {
  const plotRef = useRef(null);
  const tooltipRef = useRef(null);
  const [tooltipBox, setTooltipBox] = useState({ width: 160, height: 56 });
  const [dimensions, setDimensions] = useState({ width: 440, height: 195 });
  const { width, height } = dimensions;
  const [activeIndex, setActiveIndex] = useState(null);

  // Measure the actual available width, rather than growing the SVG with data.
  useEffect(() => {
    const node = plotRef.current;
    if (!node) return undefined;
    const measure = () => {
      const next = { width: Math.max(1, node.clientWidth), height: Math.max(1, node.clientHeight) };
      setDimensions((old) => old.width === next.width && old.height === next.height ? old : next);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const valid = points.filter((p) => Number.isFinite(p.price) && p.price > 0);
  const compact = size === 'compact';
  const left = Math.min(58, width * 0.21);
  const right = Math.min(40, width * 0.14);
  const top = 19;
  const bottom = 39;
  const plotWidth = Math.max(1, width - left - right);
  const plotHeight = Math.max(1, height - top - bottom);
  const prices = valid.map((p) => p.price);
  const min = valid.length ? Math.min(...prices) : 0;
  const max = valid.length ? Math.max(...prices) : 1;
  // Keep price bounds fixed while both chart heights animate.
  const { low, high, ticks, step } = makePriceScale(min, max, 7);
  // During the animation, omit only labels that would overlap vertically.
  const tickStride = Math.max(1, Math.ceil((ticks.length - 1) * 16 / plotHeight));
  const tickDecimals = Math.max(0, Math.ceil(-Math.log10(step)));
  const getY = (price) => top + (high - price) / (high - low) * plotHeight;
  const coords = valid.map((p, i) => ({
    ...p,
    x: valid.length === 1 ? left + plotWidth / 2 : left + i * plotWidth / (valid.length - 1),
    y: getY(p.price),
    date: midpoint(p.startDate, p.endDate)
  }));
  const labelIndexes = getLabelIndexes(coords.length, plotWidth);
  const markerRadius = coords.length > 24 ? 2 : coords.length > 10 ? 3 : 4.5;
  const showPriceLabels = !compact && coords.length <= 3 &&
    (coords.length <= 1 || plotWidth / (coords.length - 1) >= 96);
  const active = activeIndex == null ? null : coords[activeIndex] || null;
  const hasDates = coords.some((p) => p.date);

  // Measure the real tooltip, including wrapped dates, as the chart animates.
  useLayoutEffect(() => {
    const node = tooltipRef.current;
    if (!node) return;
    const next = { width: node.offsetWidth, height: node.offsetHeight };
    setTooltipBox((old) => old.width === next.width && old.height === next.height ? old : next);
  }, [activeIndex, width, height, points, priceSource]);

  const tooltipPosition = active ? getTooltipPosition(active, coords, {
    left: left + 4,
    right: width - 4,
    top: 3,
    bottom: Math.max(3 + tooltipBox.height, height - bottom - 4)
  }, tooltipBox) : null;

  // At the first/last point, align text inward so it never crosses the Y axis
  // or the right edge. Middle labels stay centered over their markers.
  function priceLabelPosition(p, i) {
    const y = p.y - 10 < 11 ? p.y + 15 : p.y - 10;
    if (coords.length === 1) return { x: p.x, y, textAnchor: 'middle' };
    if (i === 0) return { x: p.x + 7, y, textAnchor: 'start' };
    if (i === coords.length - 1) return { x: p.x - 7, y, textAnchor: 'end' };
    return { x: p.x, y, textAnchor: 'middle' };
  }

  // Any vertical position over the plot selects the closest transaction in X.
  function selectNearest(event) {
    if (!coords.length) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const x = (event.clientX - bounds.left) * width / bounds.width;
    const fraction = Math.max(0, Math.min(1, (x - left) / plotWidth));
    setActiveIndex(Math.round(fraction * (coords.length - 1)));
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setActiveIndex(null);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !coords.length) return;
    event.preventDefault();
    event.stopPropagation();
    onActivate?.();
    setActiveIndex((previous) => {
      if (event.key === 'Home') return 0;
      if (event.key === 'End') return coords.length - 1;
      if (previous == null) return event.key === 'ArrowLeft' ? coords.length - 1 : 0;
      return Math.max(0, Math.min(coords.length - 1, previous + (event.key === 'ArrowRight' ? 1 : -1)));
    });
  }

  return (
    <div className="rounded-3 border border-secondary p-3 tl-price-card tl-inner">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
        <h4 className="h6 text-light mb-0">{title}</h4>
        <div className="d-flex gap-2 small font-monospace">
          {TYPES.filter((type) => valid.some((p) => p.type === type)).map((type) => (
            <span key={type} className={pointClass(type)}>● {type}</span>
          ))}
        </div>
      </div>
      <p className="small text-secondary mb-1">{subtitle}</p>

      <div ref={plotRef} className={`tl-price-plot tl-plot-${size}`}>
        {!coords.length ? (
          <div className="d-flex h-100 align-items-center justify-content-center text-secondary small">No price data available.</div>
        ) : (
          <>
            <svg
              width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"
              role="img" aria-label={`${title}. ${coords.length} points. Use Left and Right arrows to inspect prices.`}
              tabIndex={0} className="tl-price-svg"
              onPointerMove={(event) => { if (event.pointerType !== 'touch') selectNearest(event); }}
              onPointerDown={(event) => { onActivate?.(); selectNearest(event); }}
              onPointerLeave={(event) => { if (event.pointerType !== 'touch') setActiveIndex(null); }}
              onPointerCancel={() => setActiveIndex(null)}
              onFocus={() => { onActivate?.(); setActiveIndex((i) => i ?? 0); }}
              onBlur={() => setActiveIndex(null)}
              onKeyDown={handleKeyDown}
            >
              {/* A transparent background makes the entire chart interactive. */}
              <rect x="0" y="0" width={width} height={height} fill="transparent" />
              {ticks.map((value, index) => {
                if (index % tickStride !== 0) return null;
                const y = getY(value);
                return <g key={value}>
                  <line x1={left} x2={width - right} y1={y} y2={y} className="tl-grid-line" />
                  <text x={left - 5} y={y + 3} textAnchor="end" className="tl-axis-y">{value.toLocaleString('en-IN', { maximumFractionDigits: tickDecimals })}</text>
                </g>;
              })}
              {coords.map((p, i) => {
                if (i === 0) return null;
                const prev = coords[i - 1];
                const isCmp = p.type === 'CMP';
                const strokeClass = isCmp ? 'tl-line-cmp' : p.price >= prev.price ? 'tl-line-up' : 'tl-line-down';
                return <line key={`line-${i}`} x1={prev.x} y1={prev.y} x2={p.x} y2={p.y}
                  className={`tl-series-line ${strokeClass}`} />;
              })}
              {coords.map((p, i) => (
                <g key={`point-${i}`}>
                  <circle cx={p.x} cy={p.y} r={markerRadius} className={pointClass(p.type)} />
                  {showPriceLabels && i !== activeIndex && <text {...priceLabelPosition(p, i)} className={`tl-price-label ${pointClass(p.type)}`}>{fmt(p.price)}</text>}
                  {labelIndexes.has(i) && <>
                    <text x={p.x} y={height - 22} textAnchor="middle" className="tl-axis-x">{p.label}</text>
                    <text x={p.x} y={height - 8} textAnchor="middle" className="tl-axis-date">{p.type === 'CMP' ? 'Snapshot' : dateLabel(p.date)}</text>
                  </>}
                </g>
              ))}
              {active && <g pointerEvents="none">
                <line x1={active.x} x2={active.x} y1={top - 5} y2={height - bottom} className="tl-crosshair-x" />
                <line x1={left} x2={width - right} y1={active.y} y2={active.y} className="tl-crosshair-y" />
                <circle cx={active.x} cy={active.y} r="6" className={`tl-active-point ${pointClass(active.type)}`} />
              </g>}
            </svg>
            {active && (
              <div ref={tooltipRef} className="tl-chart-tooltip" style={tooltipPosition} role="status">
                <div className={`fw-semibold ${pointClass(active.type)}`}>{active.label} · {fmt(active.price)}</div>
                {active.date && <div>{dateLabel(active.date)}{active.orderCount > 1 ? ' (midpoint)' : ''}</div>}
                {active.qty != null && <div>Quantity: {active.qty}{active.orderCount != null ? ` · Orders: ${active.orderCount}` : ''}</div>}
                {active.orderCount > 1 && active.startDate && active.endDate && <div>Period: {dateLabel(active.startDate)} – {dateLabel(active.endDate)}</div>}
                {active.type === 'CMP' && <div>{priceSource || 'Price snapshot'}</div>}
              </div>
            )}
          </>
        )}
      </div>
      {hasDates && <p className="text-secondary small mb-0">Dates are group midpoints. Hover or tap anywhere on the graph for full details.</p>}
    </div>
  );
}
