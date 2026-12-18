require('dotenv').config();
const express = require('express');
const cors = require('cors');
const marketRoutes = require('./routes/marketRoutes');
const app = express();
const PORT = Number(process.env.PORT || 3002);
// Allow both frontend and dashboard development ports
const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  process.env.DASHBOARD_ORIGIN
].filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));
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
