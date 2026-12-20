import React from 'react';
import { DashboardLink } from '../shared';
import TradeExample from './TradeExample';
import OrderbookPreview from './OrderbookPreview';

const steps = [
  ['Import your orders', 'Open the dashboard and upload a Groww order history workbook. Select an IPO and check the matched sales.'],
  ['Compare listing prices', 'Confirm the listing date and issue price. Compare your actual sales with that session’s open, close, high and low.'],
  ['Replay your exit', 'Load the price history to see the next 7, 30 or 90 days. Choose a later close and change how many shares you would have kept.']
];

export default function HomePage() {
  return (
    <main className="xl-wrap" id="overview">
      <div className="xl-hero">
        <div className="xl-intro">
          <div className="xl-eyebrow"><span/>Post-trade analytics</div>
          <h1>Every exit<br/><span>tells a story.</span></h1>
          <p>Compare your IPO exits with listing-day prices. See how much more or less you could have earned by holding a few shares longer.</p>
          <div className="xl-actions">
            <DashboardLink solid/>
            <a href="#how-it-works" className="xl-more-link">How it works <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        <div className="xl-preview">
          <TradeExample/>
          <p>Illustrative prices. Change the time frame or drag the slider to try a different exit.</p>
        </div>
      </div>
      <OrderbookPreview/>
      <section className="xl-guide" id="how-it-works" aria-labelledby="xl-how">
        <h2 id="xl-how">How it works</h2>
        <ol>{steps.map(([title,copy],i) => <li key={title}>
          <span aria-hidden="true">0{i+1}</span>
          <h3>{title}</h3><p>{copy}</p>
        </li>)}</ol>
        <p className="xl-note">Sign in to save parsed orders, CSV imports and notes on this computer. Guest reports are temporary. Market requests use security details and the dates you choose.</p>
      </section>
    </main>
  );
}
