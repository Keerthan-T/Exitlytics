require('dotenv').config();
const express = require('express');
const cors = require('cors');
const marketRoutes = require('./routes/marketRoutes');
const app = express();
const PORT = Number(process.env.PORT || 3002);
const origin = process.env.DASHBOARD_ORIGIN || 'http://localhost:3000';
app.use((req, res, next) => {
  if (req.headers.origin && req.headers.origin !== origin) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  next();
});
app.use(cors({ origin }));
app.use(express.json({ limit: '128kb' }));
app.get('/api/health', (req, res) => res.json({
  status: 'ok', provider: 'Yahoo Finance', priceType: 'daily_close', tokenRequired: false
}));
app.use('/api/market', marketRoutes);
app.use((err, req, res, next) => {
  if (err.status === 400 || err.status === 413) {
    return res.status(err.status).json({ error: 'Invalid or oversized JSON request.' });
  }
  res.status(500).json({ error: 'Unexpected server error.' });
});
app.listen(PORT, '127.0.0.1', () => console.log(`TradeLens backend running at http://127.0.0.1:${PORT}`));
