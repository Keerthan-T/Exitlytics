import React from 'react';

// Change this address if the dashboard runs on a different port or host.
export const DASHBOARD = process.env.NODE_ENV === 'production' ? '/dashboard/' : 'http://localhost:3001/';

export function Brand() {
  return <a className="xl-wordmark" href="#top" aria-label="Exitlytics home">
    <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
      <path fill="#68f0ca" d="M4 32 13 23h9l-9 9zM4 20l9-9h9l-9 9z"/>
      <path fill="#75bcff" d="M24 6h13v13l-4.2-4.2L19 28.6l-4.6-4.5 13.9-13.9z"/>
    </svg>
    <span>Exit<span>lytics</span></span>
  </a>;
}

export function DashboardLink({ solid = false }) {
  return <a className={'xl-launch' + (solid ? ' xl-solid' : '')} href={DASHBOARD}>
    Open dashboard
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10h14m-6-6 6 6-6 6"/>
    </svg>
  </a>;
}
