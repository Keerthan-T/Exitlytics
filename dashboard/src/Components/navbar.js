import React, { useEffect, useRef } from 'react';
import { Search, Upload, X } from 'lucide-react';
import '../styles/exitlyticsDashboard.css';
import { AccountMenu } from './accountAccess';

// The landing page runs separately. Opening it in another tab keeps the current report in memory.
const LANDING_URL = process.env.NODE_ENV === 'production' ? '/' : 'http://localhost:3000/';

export default function Navbar({ searchQuery = '', setSearchQuery, onImportClick }) {
  const search = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Exitlytics | Dashboard';
    return () => { document.title = previousTitle; };
  }, []);

  function clearSearch() {
    setSearchQuery('');
    search.current?.focus();
  }

  return (
    <header className="exd-header">
      <div className="exd-bar">
        <a href={LANDING_URL} className="exd-brand" target="_blank" rel="noopener noreferrer"
          aria-label="Exitlytics home (opens in a new tab)" title="Open the landing page in a new tab">
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
            <path fill="#68f0ca" d="M4 32 13 23h9l-9 9zM4 20l9-9h9l-9 9z"/>
            <path fill="#75bcff" d="M24 6h13v13l-4.2-4.2L19 28.6l-4.6-4.5 13.9-13.9z"/>
          </svg>
          <span>Exit<span>lytics</span></span>
        </a>
        <div className="exd-search" role="search">
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Search ticker or company" aria-label="Search ticker or company"
            value={searchQuery} ref={search} onChange={event => setSearchQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape' && searchQuery && !event.nativeEvent.isComposing) {
                event.preventDefault();
                clearSearch();
              }
            }} />
          {searchQuery && <button type="button" aria-label="Clear search" onClick={clearSearch}>
            <X size={17} aria-hidden="true" />
          </button>}
        </div>
        <div className="ea-tools">
          <button className="exd-import" title="Import trades" type="button" onClick={onImportClick}
            aria-haspopup="dialog" aria-label="Import trades">
            <Upload size={18} aria-hidden="true" />
            <span>Import<span className="exd-import-extra"> trades</span></span>
          </button>
          <AccountMenu/>
        </div>
      </div>
    </header>
  );
}
