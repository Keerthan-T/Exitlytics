import { useAccount } from './accountAccess';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight,
  Download, FileText, Pencil, RotateCcw, X
} from 'lucide-react';
import { buildJournal, calendarGrid, filterOrders, journalCSV, summarize } from '../utils/journalData';
import './tradeJournal.css';

const EMPTY = { from: '', to: '', symbol: '', kind: '', side: '' };
const PAGE_SIZE = 12;
const dateFmt = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month:'long', year:'numeric', timeZone:'UTC' });
const amount = new Intl.NumberFormat('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });
const unitPrice = new Intl.NumberFormat('en-IN', { minimumFractionDigits:2, maximumFractionDigits:4 });
const monthText = key => monthFmt.format(new Date(key + '-01T00:00:00Z'));
const dayText = key => key ? dateFmt.format(new Date(key + 'T00:00:00Z')) : 'Undated';
const periodText = key => key.length === 7 ? monthText(key) : dayText(key);
const money = value => value == null ? '—' : (value < 0 ? '−' : '') + '₹' + amount.format(Math.abs(value) / 100);
const signed = value => (value > 0 ? '+' : '') + money(value);
const tone = value => value > 0 ? 'tj-gain' : value < 0 ? 'tj-loss' : '';
const countText = n => n + (n === 1 ? ' order' : ' orders');
const totalText = s => s.matched ? signed(s.pnl) + (s.unknown ? '*' : '') : s.unknown ? 'N/A' : '—';

function compact(value) {
  const n = Math.abs(value) / 100;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  if (n && n < 1) return sign + '<1';
  const [scale, suffix] = n >= 1e7 ? [1e7, 'Cr'] : n >= 1e5 ? [1e5, 'L'] : n >= 1000 ? [1000, 'k'] : [1, ''];
  return sign + Number((n / scale).toFixed(scale > 1 && n / scale < 10 ? 1 : 0)) + suffix;
}

function exportOrders(rows, notes) {
  const file = new Blob([journalCSV(rows, notes)], { type:'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Exitlytics-orders.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function Performance({ stats, focus, setFocus, slice, narrow }) {
  const { periods, days, months, total } = stats;
  const month = periods.includes(focus) ? focus : periods[0];
  const monthIndex = periods.indexOf(month);
  const peak = periods.reduce((n, key) => Math.max(n, Math.abs(months.get(key).pnl)), 1);
  const [hover, setHover] = useState('');
  const visible = hover && hover.startsWith(month) && days.has(hover) ? hover :
    slice.length === 10 && slice.startsWith(month) ? slice : '';
  const details = visible && days.get(visible);
  function cycle(step) {
    setHover('');
    setFocus(periods[monthIndex + step]);
    narrow('');
  }
  return <aside className="tj-side" aria-label="Daily and monthly performance">
    <section className="tj-panel tj-calendar">
      <div className="tj-title">
        <h3><CalendarDays size={18} aria-hidden="true"/>Trading calendar</h3>
      </div>
      {!month ? <p className="tj-muted">No dated orders match this view.</p> : <>
        <div className="tj-pager">
          <button type="button" className="tj-icon" disabled={monthIndex >= periods.length - 1}
            onClick={() => cycle(1)} aria-label="Previous month with orders"><ChevronLeft size={18}/></button>
          <strong aria-live="polite">{monthText(month)}</strong>
          <button type="button" className="tj-icon" disabled={monthIndex <= 0}
            onClick={() => cycle(-1)} aria-label="Next month with orders"><ChevronRight size={18}/></button>
        </div>
        <div className="tj-week" aria-hidden="true">
          {['Mo','Tu','We','Th','Fr','Sa','Su'].map(label => <span key={label}>{label}</span>)}
        </div>
        <div className="tj-days" onMouseLeave={() => setHover('')}>
          {calendarGrid(month).map((key, i) => {
            if (!key) return <span key={'space' + i}/>;
            const d = days.get(key);
            const label = Number(key.slice(-2));
            if (!d) return <span key={key} className="tj-day">{label}</span>;
            const text = dayText(key) + ', ' + countText(d.count) + ', ' + (d.matched ? totalText(d) : d.unknown ? 'Unmatched sale' : 'Buy only');
            return <button type="button" className={'tj-day ' + (d.matched ? tone(d.pnl) : 'tj-neutral')}
              key={key} title={text} aria-label={text} aria-pressed={slice === key} data-day={key}
              onMouseEnter={() => setHover(key)} onFocus={() => setHover(key)} onBlur={() => setHover('')}
              onClick={() => narrow(key === slice ? '' : key)}>
              {label}<small>{d.matched ? compact(d.pnl) + (d.unknown ? '*' : '') : d.unknown ? 'N/A' : 'Buy'}</small>
            </button>;
          })}
        </div>
        <div className="tj-day-info" aria-live="polite">
          {details ? <><span>{dayText(visible)} · {countText(details.count)}</span>
            <strong className={tone(details.pnl)}>{details.matched || details.unknown ? totalText(details) : 'Buy only'}</strong></> :
            <span>Select a trading day to filter orders. Amounts in ₹.</span>}
        </div>
      </>}
    </section>
    <section className="tj-panel tj-months">
      <div className="tj-title"><h3>Monthly P&amp;L</h3><span className="tj-muted">Gross realized</span></div>
      {periods.length ? <div className="tj-period-list">
        {periods.map(key => {
          const group = months.get(key);
          return <button type="button" key={key} data-month={key} aria-pressed={slice === key}
            onClick={() => { setFocus(key); setHover(''); narrow(key === slice ? '' : key); }}>
            <span>{monthText(key)}</span>
            <span aria-hidden="true" className="tj-track"><i className={tone(group.pnl)}
              style={{ width:Math.abs(group.pnl) / peak * 100 + '%' }}/></span>
            <strong className={tone(group.pnl)}>{totalText(group)}</strong>
          </button>;
        })}
      </div> : <p className="tj-muted">No monthly activity to show.</p>}
      <div className="tj-total"><span>All filtered orders</span><b className={tone(total.pnl)}>{totalText(total)}</b></div>
      <p className="tj-help">Select a month to see its orders. Totals use the filters above the journal, before you select a day or month.</p>
    </section>
  </aside>;
}

function OrderRow({ row, text, open, edit, save }) {
  const trigger = useRef(null);
  const input = useRef(null);
  const [draft, setDraft] = useState(text);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  function close() {
    edit('');
    trigger.current?.focus({ preventScroll:true });
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function write(next) {
    if (saving) return;
    setSaving(true);
    setError('');
    try { await save(row.id, next); close(); }
    catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  const isSale = row.side === 'SELL';
  const label = row.kind === 'ipo' ? 'IPO' : row.kind === 'stock' ? 'Regular' : 'Unclassified';
  const desc = row.symbol + ' on ' + dayText(row.day) + ', ' + row.side;
  return <>
    <tr className={'tj-order' + (open ? ' tj-editing' : '')}>
      <td className="tj-date">{dayText(row.day)}</td>
      <td className="tj-symbol"><strong title={row.name}>{row.symbol}</strong>
        <small>{label}{row.manual ? ' · manual' : ''}{row.exchange && ' · ' + row.exchange}</small>
      </td>
      <td className="tj-side-cell"><span className={isSale ? 'tj-sell' : 'tj-buy'}>{row.side}</span></td>
      <td data-label="Quantity">{row.qty == null ? '—' : row.qty.toLocaleString('en-IN')}</td>
      <td data-label="Price">{row.price == null ? '—' : '₹' + unitPrice.format(row.price)}</td>
      <td data-label="Order value">{money(row.value)}</td>
      <td data-label="Realized P&L" className={'tj-profit ' + tone(row.pnl)} title={row.reason || undefined}>
        {isSale ? row.pnl == null ? 'N/A' : signed(row.pnl) : '—'}
      </td>
      <td className="tj-note-cell">
        <button type="button" className={'tj-note' + (text ? ' tj-has-note' : '')}
          ref={trigger} aria-label={(text ? 'Edit note for ' : 'Add note for ') + desc}
          aria-expanded={open} title={text || 'Add note'} onClick={() => {
            if (open) close();
            else { setError(''); setDraft(text); edit(row.id); }
          }}>
          {text ? <FileText size={17}/> : <Pencil size={16}/>}<span>{text ? 'Edit note' : 'Add note'}</span>
        </button>
      </td>
    </tr>
    {open && <tr className="tj-note-row"><td colSpan={8}>
      <form onSubmit={event => { event.preventDefault(); write(draft.trim()); }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
      }}>
        <label>Note for {desc}
          <textarea ref={input} rows={3} disabled={saving} maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)}
            placeholder="What was your plan? What would you do differently?" />
        </label>
        {error && <p className="tj-alert" role="alert">{error}</p>}
        <div className="tj-note-actions">
          {text && <button type="button" disabled={saving} className="tj-delete" onClick={() => write('')}>Delete note</button>}
          <button type="button" className="tj-button" onClick={close}>Cancel</button>
          <button type="submit" className="tj-button tj-primary" disabled={saving || !draft.trim()}>Save note</button>
        </div>
      </form>
    </td></tr>}
  </>;
}

export default function TradeJournal({ active, trades, orders, excel, fileName, query = '', setQuery }) {
  const rows = useMemo(() => buildJournal(trades, orders, excel, fileName), [trades, orders, excel, fileName]);
  const symbols = useMemo(() => Array.from(new Set(rows.map(row => row.symbol))).sort(), [rows]);
  const [filters, setFilters] = useState(EMPTY);
  const [showCalendar, setShowCalendar] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [focus, setFocus] = useState('');
  const [slice, setSlice] = useState('');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState('');
  const account = useAccount();
  const [saved, setSaved] = useState(() => ({ notes:account.report?.notes || {} }));
  const [includeNotes, setIncludeNotes] = useState(false);
  const [message, setMessage] = useState('');
  const filtered = useMemo(() => filterOrders(rows, { ...filters, query }), [rows, filters, query]);
  const stats = useMemo(() => summarize(filtered), [filtered]);
  const selection = (slice.length === 7 ? stats.months : stats.days).has(slice) ? slice : '';
  const visible = useMemo(() => {
    const matches = selection ? filtered.filter(row => row.day.startsWith(selection)) : filtered;
    return ascending ? [...matches].reverse() : matches;
  }, [filtered, selection, ascending]);
  const lastPage = Math.max(0, Math.ceil(visible.length / PAGE_SIZE) - 1);
  const current = Math.min(lastPage, page);
  const pageRows = visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const reversedDates = Boolean(filters.to && filters.from && filters.from > filters.to);
  const invalid = filtered.filter(row => !row.valid).length;
  const results = useRef(null);

  function pageTo(next) {
    setPage(next);
    setEditing('');
    results.current?.scrollIntoView({ block: 'start' });
  }

  function narrow(next) {
    if (next && showCalendar) {
      setShowCalendar(false);
      window.requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'start' }));
    }
    setSlice(next);
    setPage(0);
    setEditing('');
    setMessage('');
  }

  useEffect(() => {
    setSlice('');
    setPage(0);
    setEditing('');
    setMessage('');
    setFocus('');
  }, [query, filters]);

  function reset() {
    setQuery('');
    setShowCalendar(false);
    setFilters(EMPTY);
    setFocus('');
    narrow('');
  }

  function control(name) {
    return { value:filters[name], onChange:event => setFilters({ ...filters, [name]:event.target.value }) };
  }

  async function save(id, value) {
    await account.note(id, value);
    setSaved(previous => {
      const notes = { ...previous.notes };
      if (value) notes[id] = value;
      else delete notes[id];
      return { notes };
    });
    setMessage(value ? (account.saved ? 'Note saved to this report.' : 'Temporary note saved for this view.') : 'Note deleted.');
  }

  const stocks = new Set(visible.map(r => r.symbol)).size;
  if (!active) return null;
  return <section className="tj" aria-label="Trade Journal">
    <div className="tj-filters">
      <label>From<input type="date" {...control('from')} aria-invalid={reversedDates}/></label>
      <label>To<input type="date" {...control('to')} aria-invalid={reversedDates}/></label>
      <label>Stock<select {...control('symbol')}><option value="">All stocks</option>
        {symbols.map(symbol => <option key={symbol}>{symbol}</option>)}
      </select></label>
      <label>Category<select {...control('kind')}><option value="">All categories</option>
        <option value="ipo">IPO trades</option><option value="stock">Regular stocks</option>
      </select></label>
      <label>Side<select {...control('side')}><option value="">Buy &amp; sell</option>
        <option value="BUY">Buy</option><option value="SELL">Sell</option>
      </select></label>
      <button type="button" className="tj-button tj-clear" onClick={reset}><RotateCcw size={16}/>Clear filters</button>
    </div>
    {reversedDates && <p className="tj-alert" role="alert">Choose a start date on or before the end date.</p>}
    {stats.undated > 0 && <p className="tj-alert">{countText(stats.undated)} without a valid date. These appear only outside date filters and calendar totals.</p>}
    {(stats.total.unknown > 0 || invalid > 0) && <p className="tj-alert">
      {stats.total.unknown > 0 && <>P&amp;L unavailable for {stats.total.unknown} {stats.total.unknown === 1 ? 'sale' : 'sales'}. Check the order history and purchase quantities. </>}
      {invalid > 0 && <>{countText(invalid)} with incomplete details. </>}* Partial totals include matched sales only.
    </p>}
    <div className="tj-switch" role="group" aria-label="Journal view">
      <button type="button" aria-pressed={!showCalendar} onClick={() => setShowCalendar(false)}>
        Orders ({visible.length})
      </button>
      <button type="button" aria-pressed={showCalendar} onClick={() => setShowCalendar(true)}>Calendar &amp; P&amp;L</button>
    </div>
    <div className={'tj-layout' + (showCalendar ? ' tj-calendar-open' : '')}>
      <section className="tj-panel tj-ledger" ref={results} aria-label="Filtered orders">
        <div className="tj-heading">
          <div><h2>Order history</h2>
            <div className="tj-sub" aria-live="polite">{countText(visible.length)} · {stocks} {stocks === 1 ? 'stock' : 'stocks'}
              {selection && <button type="button" className="tj-chip" onClick={() => narrow('')} aria-label="Clear calendar selection">
                {periodText(selection)} <X size={14}/></button>}
            </div>
          </div>
          <div className="tj-export">
            {Object.keys(saved.notes).length > 0 && <label><input type="checkbox" checked={includeNotes}
              onChange={event => setIncludeNotes(event.target.checked)} />Include notes</label>}
            <button type="button" className="tj-button tj-download" disabled={!visible.length}
              onClick={() => exportOrders(visible, includeNotes ? saved.notes : null)}>
              <Download size={17}/>Export CSV
            </button>
          </div>
        </div>
        <p className="tj-feedback" role="status">{message}</p>
        {pageRows.length ? <>
          <div className="tj-scroll">
            <table aria-label="Buy and sell executions">
              <thead><tr>
                <th scope="col" aria-sort={ascending ? 'ascending' : 'descending'}>
                  <button type="button" className="tj-sort" onClick={() => { setAscending(!ascending); setPage(0); setEditing(''); }}>
                    Date {ascending ? <ArrowUp size={15}/> : <ArrowDown size={15}/>}
                  </button>
                </th>
                {['Stock','Side','Qty','Price','Order value','Realized P&L','Note'].map(label => <th scope="col" key={label}>{label}</th>)}
              </tr></thead>
              <tbody>{pageRows.map(row => <OrderRow key={row.id} row={row} text={saved.notes[row.id] || ''}
                open={editing === row.id} edit={setEditing} save={save}/>)}</tbody>
            </table>
          </div>
          {lastPage > 0 && <div className="tj-pagination">
            <button type="button" className="tj-button" disabled={!current} onClick={() => pageTo(current - 1)}>Previous</button>
            <span>Page {current + 1} of {lastPage + 1}</span>
            <button type="button" className="tj-button" disabled={current >= lastPage} onClick={() => pageTo(current + 1)}>Next</button>
          </div>}
        </> : <div className="tj-empty"><strong>No orders match your filters.</strong>
          <button type="button" onClick={reset} className="tj-button">Show all orders</button></div>}
        <div className="tj-foot">
          <span>{excel ? 'Gross P&L matches sales to the earliest available purchases (FIFO).' :
            'Each paired trade appears as a buy and a sell.'} Dates use IST.</span>
          <span>{account.saved ? 'Notes are saved with this report.' : 'Demo and guest notes are temporary.'} CSV exports include every filtered page.</span>
        </div>
      </section>
      <Performance stats={stats} focus={focus} setFocus={setFocus} slice={selection} narrow={narrow}/>
    </div>
  </section>;
}
