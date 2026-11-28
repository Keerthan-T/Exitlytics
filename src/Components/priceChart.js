import React from 'react';

const COLORS = { BUY: '#10b981', SELL: '#ef4444', CMP: '#60a5fa' };
const fmt = (v) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const dateLabel = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'Asia/Kolkata' }) : '';
};
function midpoint(start, end) {
  if (!start || !end) return null;
  const a = new Date(start).getTime();
  const b = new Date(end).getTime();
  return Number.isFinite(a) && Number.isFinite(b) ? new Date(a + (b - a) / 2) : null;
}

export default function PriceChart({ title, subtitle, points = [], priceSource }) {
  const valid = points.filter((p) => Number.isFinite(p.price) && p.price > 0);
  const width = Math.max(500, (valid.length - 1) * 86 + 120);
  const height = 185;
  const left = 60, right = 60, top = 27, bottom = 55;
  const plotHeight = height - top - bottom;
  const prices = valid.map((p) => p.price);
  const min = valid.length ? Math.min(...prices) : 0;
  const max = valid.length ? Math.max(...prices) : 1;
  const pad = Math.max((max - min) * 0.18, max * 0.025, 1);
  const low = Math.max(0, min - pad), high = max + pad;
  const getY = (p) => top + (high - p) / (high - low) * plotHeight;
  const coords = valid.map((p, i) => ({ ...p, x: valid.length === 1 ? width / 2 : left + i * (width - left - right) / (valid.length - 1), y: getY(p.price), date: midpoint(p.startDate, p.endDate) }));
  const hasDates = coords.some((p) => p.date);
  return (
    <div className="rounded-3 border border-secondary p-3" style={{ backgroundColor: '#0b0f19', minWidth: 0 }}>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
        <h4 className="h6 text-light mb-0">{title}</h4>
        <div className="d-flex gap-2 small font-monospace">
          {Object.entries(COLORS).filter(([type]) => valid.some((p) => p.type === type)).map(([type, color]) => <span key={type} style={{ color }}>● {type}</span>)}
        </div>
      </div>
      <p className="small text-secondary mb-1">{subtitle}</p>
      {valid.length ? <div className="tl-price-scroll">
        <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', minWidth: valid.length > 4 ? width : 300, height: 185 }}>
          {[0, 0.5, 1].map((fraction) => {
            const value = low + (high - low) * fraction;
            return <line key={fraction} x1={25} x2={width - 25} y1={getY(value)} y2={getY(value)} stroke="#1f2937" strokeDasharray="4 4" />;
          })}
          {coords.map((p, i) => i > 0 && (() => {
            const prev = coords[i - 1];
            const isCmp = p.type === 'CMP';
            const stroke = isCmp ? '#3b82f6' : p.price >= prev.price ? '#10b981' : '#ef4444';
            return <path key={`line-${i}`} d={`M ${prev.x} ${prev.y} L ${p.x} ${p.y}`} fill="none" stroke={stroke} strokeWidth="2.8" strokeDasharray={isCmp ? '5 5' : undefined} strokeLinecap="round" />;
          })())}
          {coords.map((p, i) => <g key={`point-${i}`}>
            {p.type === 'SELL' && <line x1={p.x} x2={p.x} y1={top - 8} y2={height - bottom + 10} stroke="#ef4444" strokeDasharray="3 3" opacity="0.5" />}
            <circle cx={p.x} cy={p.y} r={6} fill={COLORS[p.type] || '#94a3b8'} stroke={p.type === 'CMP' ? '#ffffff' : '#0b0f19'} strokeWidth="1.5">
              <title>{[p.label, fmt(p.price), p.qty != null ? `Quantity: ${p.qty}` : '', p.orderCount != null ? `Orders: ${p.orderCount}` : '', p.startDate ? `First trade: ${dateLabel(p.startDate)}` : '', p.endDate ? `Last trade: ${dateLabel(p.endDate)}` : '', p.date ? `Representative date: ${dateLabel(p.date)}` : '', p.type === 'CMP' ? priceSource : ''].filter(Boolean).join('\n')}</title>
            </circle>
            <text x={p.x} y={p.y - 12} textAnchor="middle" fill={COLORS[p.type] || '#94a3b8'} fontSize="12" fontWeight="bold">{fmt(p.price)}</text>
            <text x={p.x} y={height - 30} textAnchor="middle" fill="#94a3b8" fontSize="11">{p.label}</text>
            <text x={p.x} y={height - 12} textAnchor="middle" fill="#94a3b8" fontSize="10">{p.type === 'CMP' ? (priceSource?.includes('live') || priceSource?.includes('fictional') || priceSource?.includes('Demo') ? 'Snapshot' : '') : dateLabel(p.date)}</text>
          </g>)}
        </svg>
      </div> : <p className="text-secondary small p-3 mb-0">No price data available.</p>}
      {hasDates && <p className="text-secondary small mb-0">Dates mark the midpoint of each group; hover for the full period. Dashed line compares with CMP, not market history.</p>}
    </div>
  );
}
