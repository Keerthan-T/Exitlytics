const express = require('express');
const { createMarketDataService, MarketError } = require('../services/marketDataService');
const router = express.Router();
const service = createMarketDataService();

router.post('/quotes', async (req, res) => {
  try {
    const result = await service.getQuotes(req.body?.securities);
    res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    const known = error instanceof MarketError;
    res.status(known ? error.status : 500).json({ error: known ? error.message : 'Unexpected market data error.' });
  }
});
module.exports = router;
