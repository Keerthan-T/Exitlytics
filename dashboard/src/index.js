import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';


import './index.css';

import App from './app';

const root = ReactDOM.createRoot(
  document.getElementById('root')
);

root.render(
 <BrowserRouter basename={process.env.PUBLIC_URL || '/'}>
    <Routes>
      <Route path="/" element={<App />} />
    </Routes>
  </BrowserRouter>
);