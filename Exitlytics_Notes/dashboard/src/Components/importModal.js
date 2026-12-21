import {readNote} from './noteReader';
import GmailPicker from './GmailPicker';
import './mongoImport.css';
import { useAccount } from './accountAccess';
import React, { useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X, AlertCircle } from 'lucide-react';


export default function ImportModal({ onClose, onExcelImport, onCsvImport }) {
  const account = useAccount();
  const [preview,setPreview]=useState(null);
  const portfolios=(account.reports||[]).filter(r=>r.kind==='groww');
  const [destination,setDestination]=useState(()=>portfolios.find(p=>p.id===account.report?.id)?.id || '');
  const [merge,setMerge]=useState(portfolios.length>0);
  const [name,setName]=useState('');
  const [page,setPage]=useState(0);
  const [mode, setMode] = useState('excel');
  const [excelFile, setExcelFile] = useState(null);
  const [brokerFile, setBrokerFile] = useState(null);
  const [cmpFile, setCmpFile] = useState(null);
  const [docs,setDocs]=useState([]);
  const [fills,setFills]=useState([]);
  const [symbols,setSymbols]=useState({});
  const secret=useRef(null);
  const clearDocs=()=>{setDocs([]);setFills([]);setSymbols({});setError('');};
  const pick=files=>{
    clearDocs();
    if(!Array.isArray(files)){setExcelFile(files);return;}
    if(!files.length||files.length>5||files.some(f=>!f.name.toLowerCase().endsWith('.pdf'))) {
      setError('Select one to five contract note PDFs.');return;
    }
    const accounts=new Set(files.map(f=>f.name.match(/[_ -](\d{7,})[_ -]/)?.[1]).filter(Boolean));
    if(accounts.size>1){setError('Select documents from one Groww account at a time.');return;}
    setDocs(files);
  };
  const [drag,setDrag]=useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);

  const busyRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Keep keyboard focus inside the modal and restore it after closing.
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';


    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) onCloseRef.current();
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [tabindex="0"]'
      )].filter((node) => node.getClientRects().length > 0);
      if (!items.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialogRef.current.contains(document.activeElement) || document.activeElement === dialogRef.current || document.activeElement?.id==='tl-import-title') {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(()=>{
    const panel=dialogRef.current;
    if(panel) {
      panel.scrollTop=0;
      panel.querySelector('h2')?.focus();
    }
  },[preview,mode]);

  const close = () => {
    if (!busyRef.current) onClose();
  };

  const selectFile = (event, extension, setter) => {
    if (busyRef.current) return;
    const files=event.dataTransfer?.files || event.target.files;
    const file=files?.[0] || null;
    if (!file) return;
    if (!event.dataTransfer) event.target.value='';
    if (files.length>1 && event.dataTransfer) {
      setter(null);
      setError('Choose one workbook at a time.');
      return;
    }
    setError('');
    setPreview(null);
    if (file && !file.name.toLowerCase().endsWith(extension)) {
      setter(null);

      setError(`Choose a valid ${extension} file.`);
      return;
    }
    setter(file);
  };

  const switchMode = () => {
    if (busyRef.current) return;
    clearDocs();
    setMode((current) => current === 'excel' ? 'csv' : 'excel');
    setExcelFile(null);
    setBrokerFile(null);
    setCmpFile(null);

    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    if (mode === 'excel' && !excelFile && !docs.length) {
      setError('Select your Groww order history workbook first.');
      return;
    }
    if (mode === 'csv' && (!brokerFile || !cmpFile)) {
      setError('Select both CSV files for the optional legacy import.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      if(docs.length && !fills.length){
        const password=secret.current.value;
        secret.current.value='';
        const rows=[];
        try {
          for(const file of docs) rows.push(...await readNote(file,password));
          const known={};
          for(const row of account.report?.data?.orders||[]){
            const id=String(row.isin||'').toUpperCase();
            if(id && row.symbol)known[id]=known[id]===undefined||known[id]===row.symbol?row.symbol:'';
          }
          if(merge && account.report?.id===destination)setSymbols(known);
          setFills(rows.sort((a,b)=>a.date.localeCompare(b.date)));
        } finally {busyRef.current=false;setBusy(false);}
        return;
      }
      if(preview){
        await account.saveReport(preview.report, preview.mergeInto, preview.token);
      } else {
        const report=docs.length?{
          type:'groww',name:'Contract notes · '+fills[0].date.slice(0,10)+' · '+docs.length+' PDF',
          orders:fills.map(f=>{
            const symbol=(symbols[f.isin]||'').trim().toUpperCase();
            if(!/^[A-Z0-9&_-]{1,35}$/.test(symbol))throw new Error('Enter the matching ticker used in your workbook for each ISIN.');
            return {...f,symbol};
          })
        }:mode==='excel'?await onExcelImport(excelFile)
          :await onCsvImport(await brokerFile.text(),await cmpFile.text(),brokerFile.name,cmpFile.name);
        if(account.user){
          const mergeInto=mode==='excel' && merge ? destination : undefined;
          if(mode==='excel'){
            if(merge && !portfolios.some(p=>p.id===destination)) throw new Error('Select a portfolio to update.');
            if(!merge && !name.trim()) throw new Error('Enter a portfolio name.');
            if(!merge) report.portfolioName=name.trim();
          }
          if(docs.length && new Set(report.orders.map(o=>o.symbol)).size!==new Set(report.orders.map(o=>o.isin)).size)
            throw new Error('Use a distinct ticker for each ISIN.');
          const result=await account.preview(report,mergeInto);
          setPreview({...result,report,mergeInto});
          setPage(0);
          busyRef.current=false;
          setBusy(false);
          return;
        }
        await account.saveReport(report);
      }
    } catch (err) {
      setTimeout(()=>dialogRef.current?.querySelector('.im-error')?.scrollIntoView({block:'nearest'}),0);
      setError(err?.message || 'Import failed. Check the report and try again.');
      busyRef.current = false;
      setBusy(false);
      return;
    }
    busyRef.current = false;
    onCloseRef.current();
  };

  return (
    <div className="d-flex align-items-center justify-content-center p-3 tl-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="tl-import-title"
        tabIndex={-1} aria-busy={busy} className={'tl-modal-panel im-panel'+(preview?' im-review':'')}>
        <header className="im-header">
          <span className="im-mark"><FileSpreadsheet size={23}/></span>
          <h2 id="tl-import-title" tabIndex={-1}>{preview?'Review import':'Import trades'}</h2>
          <button type="button" aria-label="Close import dialog" disabled={busy} onClick={close}><X size={20}/></button>
        </header>
        <form onSubmit={submit}>
          <div className="im-body">
          {preview ? <div className="mg-preview">
            <strong>{preview.report.name}</strong>
            <p>{preview.mergeInto ? 'Merge into '+preview.existing : preview.report.portfolioName ? 'Create portfolio · '+preview.report.portfolioName : preview.existing ? 'Reopen existing report' : 'Save a separate report'}</p>
            <div className="mg-counts">
              <span>New<b>{preview.added}</b></span><span>Duplicates<b>{preview.skipped}</b></span><span>Conflicts<b>{preview.conflicts}</b></span>
            </div>
            {preview.mergeInto && !preview.conflicts && <>
              <p>{preview.added ? 'Executions after update · '+preview.before+' → '+(preview.before+preview.added) : 'No new trades. Nothing will be added.'}</p>
              {preview.added>0 && <label className="pf-check"><input type="checkbox" required/> I checked that this file belongs to {preview.existing}.</label>}
              {preview.added>0 && !preview.skipped && <p role="alert">No matching executions. Check the account and date range before merging.</p>}
            </>}
            {preview.conflicts>0 && <p role="alert">An execution ID or daily total conflicts with existing trades. Check the trade history before importing.</p>}
            <details><summary>Review {preview.review.length} executions</summary>
              <div className="mg-scroll"><table><thead><tr><th>Stock</th><th>Date</th><th>Side</th><th>Qty</th><th>Value</th><th>Result</th></tr></thead>
              <tbody>{preview.review.slice(page*25,page*25+25).map((r,i)=>
                <tr key={i}><td>{r.symbol}</td><td>{r.date.slice(0,10)}</td><td>{r.side}</td><td>{r.qty}</td>
                <td>₹{r.value.toLocaleString('en-IN',{maximumFractionDigits:2})}</td><td>{r.status}</td></tr>)}</tbody></table></div>
              {preview.review.length>25 && <div>
                <button type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</button>
                {' '}{page+1} / {Math.ceil(preview.review.length/25)}{' '}
                <button type="button" disabled={(page+1)*25>=preview.review.length} onClick={()=>setPage(page+1)}>Next</button>
              </div>}
            </details>
          </div> : <>
          {mode === 'excel' ? <>
            {account.user && <fieldset className="pf-picker" disabled={busy}>
              {portfolios.length>0 && <div className="pf-options" role="radiogroup" aria-label="Portfolio action">
                <label className={merge?'chosen':''}><input type="radio" name="destination" checked={merge} onChange={()=>setMerge(true)}/>Update existing</label>
                <label className={!merge?'chosen':''}><input type="radio" name="destination" checked={!merge} onChange={()=>setMerge(false)}/>Create new</label>
              </div>}
              {merge ? <label>Portfolio
                <select required={!docs.length||!!fills.length} value={destination} onChange={e=>{setDestination(e.target.value);if(fills.length)setSymbols({});}}>
                  <option value="">Choose a portfolio</option>
                  {portfolios.map(p=><option key={p.id} value={p.id}>{p.name}{p.id===account.report?.id?' (current)':''} · {new Date(p.saved).toLocaleDateString('en-IN')}</option>)}
                </select>
              </label> : <label>New portfolio name
                <input required={!docs.length||!!fills.length} maxLength={64} placeholder="e.g. Savitha" value={name} onChange={e=>setName(e.target.value)}/>
              </label>}
            </fieldset>}
            {docs.length>0 ? <div className="cn-box">
              <div><strong>{docs.length} contract note{docs.length===1?'':'s'}</strong>
                <button type="button" disabled={busy} onClick={clearDocs}>Change files</button></div>
              {!fills.length?<label>PDF password
                <input ref={secret} type="password" autoComplete="off" disabled={busy} placeholder="Leave empty if unlocked"/>
                <small>Read locally in this browser. The password and PDF stay out of MongoDB.</small>
              </label>:<>
                <p>Check the account and enter each ticker exactly as in your Groww order history. Only gross trade values are used.</p>
                {Array.from(new Set(fills.map(f=>f.isin))).map(id=><label key={id}>{fills.find(f=>f.isin===id).name} · {id}
                  <input required maxLength={35} placeholder="Ticker" value={symbols[id]||''} onChange={e=>setSymbols({...symbols,[id]:e.target.value.toUpperCase()})}/>
                </label>)}
                <div className="cn-list">{fills.map((f,i)=><p key={i}>
                  <b>{f.type} · {f.qty} × ₹{f.price} · {f.exchange}</b> {f.name}
                  <small>{new Date(f.date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:false})} IST · ₹{f.totalValue.toFixed(2)}</small>
                </p>)}</div>
                <label><input type="checkbox" required/> I verified these trades and the portfolio. IPO allotment buys must already be recorded for accurate returns.</label>
              </>}
            </div> : <>
            <label className={'im-drop'+(drag?' dragging':'')+(excelFile?' selected':'')}
              onDragOver={e=>{e.preventDefault();if(!busy)setDrag(true);}}
              onDragLeave={()=>setDrag(false)}
              onDrop={e=>{e.preventDefault();setDrag(false);selectFile(e,'.xlsx',setExcelFile);}}>
              <input id="tl-groww-file" type="file" accept=".xlsx" disabled={busy} aria-label="Choose Groww order history workbook"
                onChange={e=>selectFile(e,'.xlsx',setExcelFile)}/>
              {excelFile ? <FileSpreadsheet size={26}/> : <Upload size={26}/>}
              <strong>{excelFile?.name || 'Drop your Groww order history here'}</strong>
              <span>{excelFile ? (excelFile.size/1024).toFixed(1)+' KB' : 'Excel workbook (.xlsx)'} · <b>{excelFile?'Change file':'Browse files'}</b></span>
            </label>
            {account.user && !excelFile && !busy && <GmailPicker choose={pick}/>}
            {account.user && !excelFile && <label className="cn-local">Choose local contract note PDFs
              <input type="file" accept=".pdf" multiple disabled={busy} onChange={e=>{if(e.target.files.length)pick(Array.from(e.target.files));e.target.value='';}}/>
            </label>}
            </>}
            <p className="im-note">Use <strong>Refresh Prices</strong> after import to update Yahoo Finance closing prices.</p>
          </> : <div className="im-csv">
            <label>Broker trades (.csv)<span>{brokerFile?.name || 'Browse files'}</span><input type="file" accept=".csv" disabled={busy} onChange={e=>selectFile(e,'.csv',setBrokerFile)}/></label>
            <label>Closing prices (.csv)<span>{cmpFile?.name || 'Browse files'}</span><input type="file" accept=".csv" disabled={busy} onChange={e=>selectFile(e,'.csv',setCmpFile)}/></label>
            <p className="im-note">For paired trades with a separate price file.</p>
          </div>}
          {!account.user && <p className="im-note">Guest imports are temporary. Sign in to save your trades.</p>}
          </>}
          {error && <div className="im-error" role="alert"><AlertCircle size={18}/> {error}</div>}
          </div>
          <div className="im-actions">
            {!preview && <button type="button" className="im-mode" onClick={switchMode} disabled={busy}>{mode==='excel'?'Use CSV files':'Use Excel'}</button>}
            <button type="button" className="im-back" disabled={busy} onClick={preview ? ()=>{setPreview(null);setError('');} : close}>{preview?'Back':'Cancel'}</button>
            <button type="submit" className="im-next" disabled={busy || preview?.conflicts>0 || (mode==='excel' ? !excelFile && !docs.length : !brokerFile || !cmpFile)}>
              {busy ? 'Working…' : docs.length && !fills.length ? 'Read PDFs' : preview ? preview.added ? (preview.mergeInto ? 'Add '+preview.added+(preview.added===1?' trade':' trades') : 'Confirm import') : 'Open report' : account.user ? 'Preview import' : 'Import trades'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
