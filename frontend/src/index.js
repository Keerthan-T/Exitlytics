import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import './index.css';
import './LandingPage/exitlytics.css';
import Navbar from './LandingPage/navbar.js';
import HomePage from './LandingPage/Home/homePage.js';
import Footer from './LandingPage/footer.js';

// Keep the top and bottom navigation in one place, only on the home route.
function LandingPage() {
  useEffect(() => {
    const oldTitle = document.title;
    document.title = 'Exitlytics | Intelligent Post-Trade Analytics';

    // React may mount after the browser first tries to follow a section URL.
    function followSection() {
      const hash = window.location.hash.slice(1);
      if (!hash) return;
      const target = document.getElementById(hash);
      if (!target || !target.closest('.xl-page')) return;
      if (hash === 'example') {
        target.querySelector('button[aria-pressed="true"]')?.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'center' });
      } else {
        target.scrollIntoView({ block: 'start' });
      }
    }

    followSection();
    window.addEventListener('hashchange', followSection);
    return () => {
      document.title = oldTitle;
      window.removeEventListener('hashchange', followSection);
    };
  }, []);

  return (
    <div className="xl-page" id="top">
      <a className="xl-skip" href="#overview">Skip to introduction</a>
      <Navbar />
      <HomePage />
      <Footer />
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<LandingPage />} />
    </Routes>
  </BrowserRouter>
);
