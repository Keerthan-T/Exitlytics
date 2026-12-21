import React,{useEffect,useRef,useState} from 'react';
import {listFiles,workbook} from './gmailFiles';
import './gmailPicker.css';

const clientId=process.env.REACT_APP_GOOGLE_CLIENT_ID;
const scope='https://www.googleapis.com/auth/gmail.readonly';
function Search({choose}){
  const [sender,setSender]=useState('noreply@groww.in');
  const [selected,select]=useState([]);
  const [ready,setReady]=useState(false);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [files,setFiles]=useState([]);
  const token=useRef('');
  const request=useRef(null);
  useEffect(()=>{
    const script=document.createElement('script');
    if(window.google?.accounts?.oauth2)setReady(true);
    else {
      script.src='https://accounts.google.com/gsi/client';
      script.onload=()=>setReady(true);
      script.onerror=()=>setStatus('Google sign-in could not load. Check your connection.');
      document.head.appendChild(script);
    }
    return ()=>{script.remove();request.current?.abort();token.current='';};
  },[]);
  const run=async task=>{
    request.current?.abort();
    const ctrl=new AbortController();
    request.current=ctrl;
    setBusy(true);
    setStatus('');
    try{await task(ctrl.signal);}
    catch(error){if(!ctrl.signal.aborted)setStatus(error.message||'Try connecting again.');}
    finally{if(!ctrl.signal.aborted)setBusy(false);}
  };
  function search(){
    const address=sender.trim();
    setFiles([]);select([]);
    token.current='';
    run(async signal=>{
      const response=await new Promise((resolve,reject)=>{
        const client=window.google.accounts.oauth2.initTokenClient({
          client_id:clientId,scope,include_granted_scopes:false,
          callback:resolve,error_callback:()=>reject(new Error('Google sign-in was closed or blocked.'))
        });
        client.requestAccessToken({prompt:'select_account'});
      });
      if(signal.aborted)return;
      if(!response.access_token || !window.google.accounts.oauth2.hasGrantedAllScopes(response,scope))
        throw new Error('Gmail read permission was not granted.');
      token.current=response.access_token;
      const results=await listFiles(token.current,address,signal);
      if(signal.aborted)return;
      setFiles(results);
      setStatus(results.length?'Check the sender and portfolio before using a file.':'No matching attachments found in the last 90 days.');
    });
  }
  return <>
    <p>Google grants mailbox-wide read access. This search checks up to 15 recent messages from the address you enter. Choose Excel or up to five contract notes for one portfolio.</p>
    <label>Groww sender address
      <input type="text" inputMode="email" autoComplete="off" disabled={busy} value={sender}
        placeholder="Copy from a trusted Groww email" onChange={e=>{setSender(e.target.value);setFiles([]);select([]);setStatus('');token.current='';}}
        onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
    </label>
    <button type="button" disabled={!ready||busy||!sender.trim()} onClick={search}>Connect Google &amp; search</button>
    <div role="status">{busy?'Waiting for Google…':status}</div>
    {files.map((file,i)=><div className="gm-file" key={i}>
      <span>{file.pdf?'Contract note · '+file.name.replace(/^.*?\d{7,}[ _-]*/,''):file.name}<small>{file.date}</small></span>
      {!file.attachment?'Inline · review in Gmail':file.pdf?
      <label><input type="checkbox" checked={selected.includes(i)} disabled={busy||(!selected.includes(i)&&selected.length>=5)}
        onChange={e=>select(e.target.checked?[...selected,i]:selected.filter(x=>x!==i))}/> Select</label>:
        <button type="button" disabled={busy} onClick={()=>run(async signal=>{
          const excel=await workbook(token.current,file,signal);
          if(!signal.aborted)choose(excel);
        })}>Use Excel</button>}
    </div>)}
    {selected.length>0 && <button type="button" disabled={busy} onClick={()=>run(async signal=>{
      const docs=[];
      for(const i of selected) docs.push(await workbook(token.current,files[i],signal));
      if(!signal.aborted)choose(docs);
    })}>Review {selected.length} selected PDF{selected.length>1?'s':''}</button>}
    <small>Closing this panel clears the local token. Remove Google access in your Google Account connections.</small>
  </>;
}
export default function GmailPicker({choose}){
  const [open,setOpen]=useState(false);
  return <div className="gm-box">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close Gmail':'Find a file in Gmail'}</button>
    {open && (clientId ? <Search choose={choose}/> : <p>Set REACT_APP_GOOGLE_CLIENT_ID in dashboard/.env.local and restart the dashboard. See the setup guide.</p>)}
  </div>;
}
