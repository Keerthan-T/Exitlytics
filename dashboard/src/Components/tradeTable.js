import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Layers, MoreHorizontal } from 'lucide-react';
import { formatINR } from '../utils/formatINR';

const FILTERS = [
  { key: 'all', label: 'All' }, { key: 'early', label: 'Sold Early' },
  { key: 'optimal', label: 'Optimal' }, { key: 'cutloss', label: 'Cut Loss' }
];
const VERDICT = {
  early: { label: 'Sold Early', className: 'bg-warning bg-opacity-10 text-warning border-warning' },
  cutloss: { label: 'Cut Loss', className: 'bg-danger bg-opacity-10 text-danger border-danger' },
  optimal: { label: 'Optimal', className: 'bg-success bg-opacity-10 text-success border-success' },
  holding: { label: 'Holding', className: 'bg-info bg-opacity-10 text-info border-info' },
  unknown: { label: 'No CMP', className: 'bg-secondary bg-opacity-10 text-light border-secondary' },
  incomplete: { label: 'Incomplete', className: 'bg-danger bg-opacity-10 text-danger border-danger' }
};
const price = (v) => v == null || !Number.isFinite(v) ? 'N/A' : `₹${v.toFixed(2)}`;
const money = (v) => v == null ? 'N/A' : formatINR(v);
const signedMoney = (v) => v == null ? 'N/A' : `${v > 0 ? '+' : ''}${formatINR(v)}`;

export default function TradeTable({ clearLedger, trades = [], selectedId, onSelect = () => {}, tableFilter = 'all', setTableFilter = () => {}, onClassificationChange = () => {} }) {
  const scrollRef = useRef(null);
  const selectedRow = useRef(null);
  const headerRef = useRef(null);
  const [classificationOpen, setClassificationOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const preserve = useRef(null);
  const dialogRef = useRef(null);
  const openedFrom = useRef(null);
  const edited = editing === null ? null : trades.find(t => t.id === editing);
  const currentType = edited?.classificationManual ? edited.tradeKind : 'auto';

  function editRow(event, trade) {
    event.stopPropagation();
    openedFrom.current = event.currentTarget;
    setClassificationOpen(false);
    setSaveError('');
    setEditing(trade.id);
  }

  function dismissEditor() {
    dialogRef.current?.close();
    setEditing(null);
  }

  useLayoutEffect(() => {
    if (!edited) return undefined;
    const panel = dialogRef.current;
    const anchor = openedFrom.current;
    if (!panel || !anchor) return undefined;
    function place() {
      const box = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const left = Math.max(10, Math.min(box.right - width, window.innerWidth - width - 10));
      const above = box.top - height - 6;
      const below = box.bottom + 6;
      const limit = window.innerHeight - height - 10;
      const top = Math.max(10, below <= limit ? below : above >= 10 ? above : limit);
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
    }
    if (!panel.open) panel.showModal();
    place();
    panel.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      if (panel.open) panel.close();
    };
  }, [edited, saveError]);

  async function chooseType(value) {
    if (!edited || saving) return;
    if (value === currentType) { dismissEditor(); return; }
    const container = scrollRef.current;
    const marker = { id: edited.id, top: container.scrollTop, left: container.scrollLeft,
      index: trades.findIndex(t => t.id === edited.id), value };
    preserve.current = marker;
    setSaving(true);
    try {
      const result = await onClassificationChange(edited.id, value);
      if (result === false) {
        preserve.current = null;
        setSaveError('Could not save this change. Try again or close to see the error.');
        return;
      }
      dismissEditor();
    } catch (err) {
      preserve.current = null;
      setSaveError(err.message || 'Could not save this classification.');
    } finally { setSaving(false); }
  }

  const activeTrade = trades.find((trade) => trade.id === selectedId);

  // Close the small editor when keyboard navigation, search, or tabs change the selection.
  useEffect(() => { setClassificationOpen(false); }, [selectedId]);


  // Scroll only the table, not the entire webpage.
  useLayoutEffect(() => {
    const container = scrollRef.current;
    const row = selectedRow.current;
    const marker = preserve.current;
    if (marker && container) {
      const changed = trades.find(t => t.id === marker.id);
      if (!changed || (marker.value === 'auto' ? !changed.classificationManual :
          changed.classificationManual && changed.tradeKind === marker.value)) {
        preserve.current = null;
        container.scrollTop = marker.top;
        container.scrollLeft = marker.left;
        if (!changed) {
          const buttons = container.querySelectorAll('[data-classify-row]');
          const target = buttons[Math.min(marker.index, buttons.length - 1)] || container;
          target.focus({preventScroll:true});
        }
      }
      return;
    }
    if (!container || !row) return;
    // If the user is navigating from a row button, move keyboard focus as well.
    if (container.contains(document.activeElement) && document.activeElement?.matches('[data-stock-select]')) {
      row.querySelector('[data-stock-select]')?.focus({ preventScroll: true });
    }
    const bounds = container.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    const top = bounds.top + (headerRef.current?.offsetHeight || 0);
    if (item.top < top) container.scrollTop += item.top - top;
    else if (item.bottom > bounds.bottom) container.scrollTop += item.bottom - bounds.bottom;
  }, [selectedId, trades]);

  return (
    <div className="card h-100 rounded-4 border-secondary shadow-lg overflow-hidden tl-ledger-card tl-panel">
      <div className="card-header border-secondary d-flex flex-column flex-xl-row align-items-xl-center justify-content-between gap-3 p-3 p-sm-4 tl-toolbar">
        <div>
          <h3 className="h6 fw-bold text-white d-flex align-items-center gap-2 mb-1"><Layers size={18} className="text-success" />Broker Orderbook Analytics Ledger</h3>
          <p className="small text-secondary mb-0">Select a stock to audit its trades · ↑ ↓ to switch</p>
        </div>
        <div className="tl-ledger-actions">
          <div className="btn-group btn-group-sm" role="group" aria-label="Filter trades">
            {FILTERS.map((f) => <button key={f.key} type="button" aria-pressed={tableFilter === f.key} className={`btn ${tableFilter === f.key ? 'btn-primary fw-semibold' : 'btn-outline-secondary'}`} onClick={() => setTableFilter(f.key)}>{f.label}</button>)}
          </div>
          <button type="button" className="tl-class-menu-button"
            title="Change selected stock classification" aria-label="Change selected stock classification"
            aria-expanded={classificationOpen && Boolean(activeTrade)} aria-controls={classificationOpen && activeTrade ? 'tl-ledger-classification' : undefined}
            disabled={!activeTrade} onClick={() => setClassificationOpen((open) => !open)}>
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {classificationOpen && activeTrade && (
        <div id="tl-ledger-classification" className="tl-classification-editor" onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setClassificationOpen(false);
            event.preventDefault();
          }
        }}>
          <div className="tl-classification-copy">
            <div><strong>{activeTrade.symbol}</strong> · {activeTrade.tradeKind === 'ipo' ? 'IPO' : 'Regular stock'}</div>
            <div className="tl-classification-reason">{activeTrade.classificationReason}</div>
          </div>
          <label className="tl-classification-field">
            <span className="visually-hidden">Classification for {activeTrade.symbol}</span>
            <select className="form-select form-select-sm tl-class-select"
              value={activeTrade.classificationManual ? activeTrade.tradeKind : 'auto'}
              onChange={(event) => {
                onClassificationChange(activeTrade.id, event.target.value);
                setClassificationOpen(false);
              }}>
              <option value="auto">Automatic</option>
              <option value="ipo">IPO</option>
              <option value="stock">Regular stock</option>
            </select>
          </label>
        </div>
      )}
      {edited && <dialog className="xl-row-editor" ref={dialogRef} aria-labelledby="xl-row-title"
        onCancel={event => { event.preventDefault(); if (!saving) dismissEditor(); }}
        onClick={event => {
          if (event.target !== event.currentTarget || saving) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right ||
              event.clientY < rect.top || event.clientY > rect.bottom) dismissEditor();
        }}>
        <header><strong id="xl-row-title">{edited.symbol} · Trade type</strong>
          <button type="button" aria-label="Close classification" disabled={saving} onClick={dismissEditor}>×</button>
        </header>
        {[['auto', 'Automatic'], ['ipo', 'IPO'], ['stock', 'Regular stock']].map(([value, title]) => (
          <button key={value} type="button" className="xl-row-choice" aria-pressed={currentType === value}
            disabled={saving} onClick={() => chooseType(value)}>
            {title}<span aria-hidden="true">{currentType === value ? '✓' : ''}</span>
          </button>
        ))}
        {saving && <p role="status">Saving…</p>}
        {!!saveError && <p role="alert">{saveError}</p>}
        {!saving && !saveError && <p>Automatic uses the IPO estimate. The selling verdict stays unchanged.</p>}
      </dialog>}
      {trades.length > 0 && <div className="x13-swipe">Swipe sideways to see prices and returns →</div>}
      <div className="table-responsive tl-ledger-scroll" ref={scrollRef} role="region" tabIndex={0} aria-label="Trade ledger">
        <table className="table table-dark table-hover align-middle mb-0 small font-monospace tl-ledger-table">
          <thead ref={headerRef} className="text-uppercase text-secondary"><tr>
            <th scope="col" className="px-3 py-3">Stock</th>
            <th scope="col" className="px-3 py-3 text-end">Buy / Exit</th>
            <th scope="col" className="px-3 py-3 text-end">CMP Feed</th>
            <th scope="col" className="px-3 py-3 text-end">Realized P&amp;L</th>
            <th scope="col" className="px-3 py-3 text-end">Missed P&amp;L</th>
            <th scope="col" className="px-3 py-3 text-center">Verdict</th>
          </tr></thead>
          <tbody>
            {!trades.length && <tr><td colSpan={6} className="x13-empty"><strong>No matching trades</strong>Try another ticker or clear the search and filters.
              {clearLedger && <button type="button" onClick={clearLedger}>Show all trades</button>}</td></tr>}
            {trades.map((t) => {
              const isSelected = t.id === selectedId;
              const verdict = VERDICT[t.category] || VERDICT.unknown;
              const realized = t.realizedPnL;
              return (
                <tr key={t.id} ref={isSelected ? selectedRow : null} onClick={() => onSelect(t.id)} className={`tl-ledger-row ${isSelected ? 'table-active' : ''}`}>
                  <td className="px-3 py-3">
                    <div className="d-flex align-items-center gap-2">
                      <span className="d-inline-flex align-items-center justify-content-center rounded-2 bg-secondary bg-opacity-25 border border-secondary fw-bold text-white flex-shrink-0 tl-stock-avatar">{t.symbol.substring(0, 2)}</span>
                      <div>
                        <div className="fw-bold text-white font-sans d-flex align-items-center gap-2">
                          <button type="button" data-stock-select aria-pressed={isSelected} className="btn btn-link text-white text-decoration-none p-0 fw-bold tl-stock-select" onClick={(e) => { e.stopPropagation(); onSelect(t.id); }}>{t.symbol}</button>
                          {isSelected && <span className="badge bg-primary-subtle text-primary-emphasis">Active</span>}
                        </div>
                        <div className="text-secondary font-sans tl-stock-detail">{t.holdingQty ? `${t.holdingQty} held / ${t.totalSoldQty} sold` : `${t.totalSoldQty} shares sold`}</div>
                        {t.tradeKind === 'ipo' && <div className="tl-stock-status text-info">{t.classificationManual ? 'IPO (manual)' : 'Probable IPO'}</div>}
                        {t.status === 'PARTIALLY SOLD' && <div className="text-warning font-sans tl-stock-status">Partially sold</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-end"><div className="text-light">{price(t.averageBuyPrice)}</div><div className="text-secondary tl-stock-detail">→ {price(t.averageSellPrice)}</div></td>
                  <td className="px-3 py-3 text-end fw-bold text-info">{price(t.currentPrice)}</td>
                  <td className={`px-3 py-3 text-end fw-bold ${realized > 0 ? 'text-success' : realized < 0 ? 'text-danger' : 'text-secondary'}`}>{signedMoney(realized)}</td>
                  <td className="px-3 py-3 text-end fw-bold text-warning">{money(t.missedProfit)}</td>
                  <td className="px-3 py-3 text-center"><div className="xl-verdict-actions"><span className={`badge rounded-pill border px-2 py-1 fw-semibold font-sans ${verdict.className}`}>{verdict.label}</span>
                    <button type="button" className="tl-class-menu-button" data-classify-row
                      aria-haspopup="dialog" aria-expanded={editing === t.id}
                      aria-label={'Change trade type for ' + t.symbol} title={'Change trade type for ' + t.symbol}
                      onClick={event => editRow(event, t)}>
                      <MoreHorizontal size={19} aria-hidden="true" />
                    </button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
