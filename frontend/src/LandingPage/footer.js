import React from 'react';
import { Brand } from './shared';

export default function Footer() {
  return (
    <footer className="xl-wrap xl-footer">
      <Brand/>
      <span>Historical comparisons only. No trade execution.</span>
      <a href="#top">Back to top ↑</a>
    </footer>
  );
}
