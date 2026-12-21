import '../exitlytics13.css';
import React, { useEffect, useRef, useState } from 'react';
import { Brand, DASHBOARD } from './shared';

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const header = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (!header.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <header className="xl-head" ref={header} onClick={event => {
      if (event.target.closest('a')) setOpen(false);
    }}>
      <div className="xl-wrap xl-nav">
        <Brand/>
        <button type="button" className="xl-menu" ref={toggle} onClick={() => setOpen(value => !value)}
          aria-controls="xl-main-nav" aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d={open ? 'M5 5l14 14M19 5L5 19' : 'M3 5h18M3 12h18M3 19h18'} />
          </svg>
        </button>
        <nav aria-label="Main" id="xl-main-nav" className={open ? 'xl-menu-open' : ''}>
          <a href="#example">Try an example</a>
          <a href="#orderbook">Orderbook preview</a>
          <a href="#how-it-works">How it works</a>
          <a href={DASHBOARD + '?auth=login'}>Sign in</a>
        </nav>
        <a className="xl-launch" href={DASHBOARD + '?auth=signup'}>Create account</a>
      </div>
    </header>
  );
}
