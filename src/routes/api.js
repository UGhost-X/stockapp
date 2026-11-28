const express = require('express');
const store = require('../db');
const syncService = require('../services/syncService');
const { isValidDate } = require('../utils/market');

const router = express.Router();


const parsePositiveInt = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
};

router.get('/health', (req, res) => {
  res.json({
    ok: store.ping(),
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.get('/market/overview', (req, res) => {
  if (req.query.date && !isValidDate(req.query.date)) {
    return res.status(400).json({ error: 'invalid date, expected YYYY-MM-DD' });
  }
  const overview = store.getOverview(req.query.date || null);
  res.json({ ...overview, sync: syncService.getStatus() });
});

router.get('/market/snapshot', (req, res) => {
  if (req.query.date && !isValidDate(req.query.date)) {
    return res.status(400).json({ error: 'invalid date, expected YYYY-MM-DD' });
  }
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const pageSize = parsePositiveInt(req.query.pageSize, 50, 200);
  const sortBy = String(req.query.sortBy || 'pctChange');
  const order = String(req.query.order || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const data = store.getSnapshot({
    requestedDate: req.query.date || null,
    page,
    pageSize,
    search: req.query.search || '',
    sortBy,
    order,
  });
  res.json(data);
});

router.get('/market/dates', (req, res) => {
  const limit = parsePositiveInt(req.query.limit, 120, 1000);
  res.json({ items: store.getDateList(limit) });
});

router.get('/stocks/:code', (req, res) => {
  const stock = store.getStock(req.params.code);
  if (!stock) return res.status(404).json({ error: 'stock not found' });
  res.json(stock);
});

router.get('/stocks/:code/bars', (req, res) => {
  if (req.query.from && !isValidDate(req.query.from)) {
    return res.status(400).json({ error: 'invalid from date' });
  }
  if (req.query.to && !isValidDate(req.query.to)) {
    return res.status(400).json({ error: 'invalid to date' });
  }
  const stock = store.getStock(req.params.code);
  if (!stock) return res.status(404).json({ error: 'stock not found' });
  const limit = parsePositiveInt(req.query.limit, 250, 2000);
  const items = store.getBars(req.params.code, {
    from: req.query.from || '',
    to: req.query.to || '',
    limit,
  });
  res.json({ stock, items });
});

router.get('/sync/status', (req, res) => {
  res.json(syncService.getStatus());
});

router.post('/sync/trigger', (req, res) => {
  if (syncService.getStatus().running) {
    return res.status(409).json({ accepted: false, reason: 'sync-already-running', status: syncService.getStatus() });
  }
  syncService.runSync('manual');
  res.status(202).json({ accepted: true, status: syncService.getStatus() });
});

module.exports = router;
