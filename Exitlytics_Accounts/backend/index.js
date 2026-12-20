require('dotenv').config();
const express = require('express');
const cors = require('cors');
const marketRoutes = require('./routes/marketRoutes');
const { createAccountApi } = require('./accounts/accountApi');

const app = express();
const port = Number(process.env.PORT || 3002);
const origin = (process.env.DASHBOARD_ORIGIN || 'http://localhost:3001').trim().replace(/\/+$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/.test(origin)) {
  throw new Error('Use a local dashboard URL such as DASHBOARD_ORIGIN=http://localhost:3001');
}
app.disable('x-powered-by');
// The account handler has its own credentials, origin, validation and request limits.
const accounts = createAccountApi({ origin });
app.use(accounts);

// Preserve the separate Yahoo Finance quote and history endpoints.
app.use((req, res, next) => {
  if (req.headers.origin && req.headers.origin !== origin) return res.status(403).json({ error: 'Origin not allowed' });
  next();
});
app.use(cors({ origin }));
app.use(express.json({ limit: '128kb' }));
app.get('/api/health', (req, res) => res.json({
  status:'ok', provider:'Yahoo Finance', priceType:'daily_close', tokenRequired:false, accounts:true
}));
app.use('/api/market', marketRoutes);
app.use((err, req, res, next) => {
  if (err.status === 400 || err.status === 413) return res.status(err.status).json({ error: 'Invalid or oversized JSON request.' });
  res.status(500).json({ error: 'Unexpected server error.' });
});
const server = app.listen(port, '127.0.0.1', () => console.log('Exitlytics backend running at http://127.0.0.1:' + port));
server.on('close', () => accounts.close());
