const express = require('express');
const pLimit = require('p-limit');
const config = require('../config');
const store = require('../db');
const syncService = require('../services/syncService');
const provider = require('../providers/eastmoney');
const { isValidDate } = require('../utils/market');

const router = express.Router();


const sectorTypes = new Set(['industry', 'concept', 'region']);
const SECTOR_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const RESEARCH_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const wantsRefresh = (req) => String(req.query.refresh || '') === '1';
const cacheIsStale = (timestamp, ttlMs) => {
  if (!timestamp) return true;
  const value = new Date(timestamp).getTime();
  return !Number.isFinite(value) || Date.now() - value > ttlMs;
};

const currentTradeDate = (date) => store.resolveTradeDate(date || null);

async function ensureSectors(type, tradeDate, refresh = false) {
  let items = store.getSectors(type, tradeDate);
  const needsRefresh = refresh || !items.length || items.some((item) => item.pctChange == null || cacheIsStale(item.fetchedAt, SECTOR_CACHE_TTL_MS));
  if (needsRefresh) {
    const result = await provider.fetchSectorList(type, 1000);
    store.upsertSectors(type, tradeDate, result.items);
    items = store.getSectors(type, tradeDate);
  }
  return items;
}

async function ensureSectorMembers(code, refresh = false, limit = 300) {
  let items = store.getSectorMembers(code, limit);
  if (refresh || !items.length || items.some((item) => cacheIsStale(item.updatedAt, RESEARCH_CACHE_TTL_MS))) {
    const members = await provider.fetchSectorMembers(code, Math.max(limit, 100));
    store.upsertSectorMembers(code, members);
    items = store.getSectorMembers(code, limit);
  }
  return items;
}

async function ensureStockOverview(code, tradeDate, refresh = false) {
  let overview = store.getStockOverview(code);
  if (refresh || !overview || overview.tradeDate !== tradeDate || cacheIsStale(overview.fetchedAt, RESEARCH_CACHE_TTL_MS)) {
    overview = await provider.fetchStockOverview(code);
    store.upsertStockOverview(overview, tradeDate);
    overview = store.getStockOverview(code);
  }
  return overview;
}

async function ensureIntraday(code, refresh = false) {
  const overview = store.getStockOverview(code);
  const expectedDate = overview && overview.tradeDate || currentTradeDate();
  let tradeDate = store.getLatestIntradayDate(code);
  let items = tradeDate ? store.getIntradayBars(code, tradeDate, 1000) : [];
  if (refresh || !items.length || tradeDate !== expectedDate || items.some((item) => cacheIsStale(item.fetchedAt, RESEARCH_CACHE_TTL_MS))) {
    const result = await provider.fetchStockIntraday(code, 1);
    const resultDate = result.items.length ? result.items[result.items.length - 1].tradeDate : currentTradeDate();
    store.upsertIntradayBars(code, resultDate, result.items);
    tradeDate = resultDate;
    items = store.getIntradayBars(code, tradeDate, 1000);
    return { code, name: result.name, preClose: result.preClose, tradeDate, items };
  }
  const latestOverview = store.getStockOverview(code);
  return { code, name: latestOverview && latestOverview.name, preClose: latestOverview && latestOverview.preClose, tradeDate, items };
}

async function ensureProfile(code, refresh = false) {
  let profile = store.getCompanyProfile(code);
  if (refresh || !profile || cacheIsStale(profile.fetchedAt, RESEARCH_CACHE_TTL_MS)) {
    const fetched = await provider.fetchStockProfile(code);
    store.upsertCompanyProfile(fetched);
    profile = store.getCompanyProfile(code);
  }
  return profile;
}

async function ensureFinancials(code, refresh = false) {
  let items = store.getFinancialReports(code, 20);
  if (refresh || !items.length || cacheIsStale(items[0].fetchedAt, RESEARCH_CACHE_TTL_MS)) {
    const fetched = await provider.fetchStockFinancials(code);
    store.upsertFinancialReports(code, fetched);
    items = store.getFinancialReports(code, 20);
  }
  return items;
}

async function ensureAnnouncements(code, refresh = false) {
  let items = store.getAnnouncements(code, 20);
  if (refresh || !items.length || cacheIsStale(items[0].fetchedAt, RESEARCH_CACHE_TTL_MS)) {
    const fetched = await provider.fetchStockAnnouncements(code, 20);
    store.upsertAnnouncements(code, fetched);
    items = store.getAnnouncements(code, 20);
  }
  return items;
}

function aggregateBars(rows, groupSize) {
  const result = [];
  for (let index = 0; index < rows.length; index += groupSize) {
    const group = rows.slice(index, index + groupSize);
    const first = group[0];
    const last = group[group.length - 1];
    result.push({
      code: last.code,
      tradeDate: last.tradeDate,
      open: first.open,
      close: last.close,
      high: Math.max(...group.map((item) => item.high).filter(Number.isFinite)),
      low: Math.min(...group.map((item) => item.low).filter(Number.isFinite)),
      preClose: first.preClose,
      changeAmount: first.open == null ? null : last.close - first.open,
      pctChange: first.open ? (last.close - first.open) / first.open * 100 : null,
      volume: group.reduce((sum, item) => sum + (item.volume || 0), 0),
      amount: group.reduce((sum, item) => sum + (item.amount || 0), 0),
      amplitude: last.amplitude,
      turnover: group.reduce((sum, item) => sum + (item.turnover || 0), 0),
      pe: last.pe,
      pb: last.pb,
      marketCap: last.marketCap,
      floatMarketCap: last.floatMarketCap,
    });
  }
  return result;
}



const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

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

router.get('/market/history', (req, res) => {
  const limit = parsePositiveInt(req.query.limit, 60, 120);
  res.json({ items: store.getMarketHistory(limit) });
});

router.get('/market/sectors', asyncRoute(async (req, res) => {
  const type = String(req.query.type || 'industry');
  if (!sectorTypes.has(type)) {
    return res.status(400).json({ error: 'invalid sector type, expected industry, concept or region' });
  }
  const tradeDate = currentTradeDate(req.query.date);
  if (!tradeDate) return res.json({ date: null, type, items: [] });
  const items = await ensureSectors(type, tradeDate, wantsRefresh(req));
  return res.json({ date: tradeDate, type, items });
}));

router.get('/market/sectors/nested', asyncRoute(async (req, res) => {
  const type = String(req.query.type || 'industry');
  if (!sectorTypes.has(type)) {
    return res.status(400).json({ error: 'invalid sector type, expected industry, concept or region' });
  }
  const tradeDate = currentTradeDate(req.query.date);
  if (!tradeDate) return res.json({ date: null, type, items: [] });
  const sectorLimit = parsePositiveInt(req.query.sectorLimit, 16, 30);
  const memberLimit = parsePositiveInt(req.query.memberLimit, 12, 40);
  const refresh = wantsRefresh(req);
  let sectors = await ensureSectors(type, tradeDate, refresh);
  if (type === 'industry') sectors = sectors.filter((sector) => !/[ⅡⅢ]$/.test(sector.name));
  const selected = sectors
    .slice()
    .sort((a, b) => Number(b.marketCap || 0) - Number(a.marketCap || 0))
    .slice(0, sectorLimit);
  const limiter = pLimit(4);
  const items = await Promise.all(selected.map((sector) => limiter(async () => ({
    ...sector,
    members: await ensureSectorMembers(sector.code, refresh, Math.max(memberLimit, 100)),
  }))));
  return res.json({
    date: tradeDate,
    type,
    items: items.map((sector) => ({ ...sector, members: sector.members.slice(0, memberLimit) })),
  });
}));

router.get('/market/sectors/:code', (req, res) => {
  const tradeDate = currentTradeDate(req.query.date);
  const sector = tradeDate ? store.getSector(req.params.code, tradeDate) : null;
  if (!sector) return res.status(404).json({ error: 'sector not found' });
  return res.json(sector);
});

router.get('/market/sectors/:code/members', asyncRoute(async (req, res) => {
  const tradeDate = currentTradeDate(req.query.date);
  const sector = tradeDate ? store.getSector(req.params.code, tradeDate) : null;
  if (!sector) return res.status(404).json({ error: 'sector not found' });
  const items = await ensureSectorMembers(req.params.code, wantsRefresh(req));
  return res.json({ sector, items });
}));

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
    exchange: String(req.query.exchange || '').toUpperCase(),
    sortBy,
    order,
  });
  res.json(data);
});

router.get('/market/dates', (req, res) => {
  const limit = parsePositiveInt(req.query.limit, 120, 1000);
  res.json({ items: store.getDateList(limit) });
});

router.get('/stocks/:code/overview', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  const tradeDate = currentTradeDate(req.query.date);
  const overview = await ensureStockOverview(code, tradeDate, wantsRefresh(req));
  return res.json({ ...overview, date: tradeDate });
}));

router.get('/stocks/:code/intraday', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  await ensureStockOverview(code, currentTradeDate(), false);
  const data = await ensureIntraday(code, wantsRefresh(req));
  return res.json(data);
}));

router.get('/stocks/:code/profile', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  const profile = await ensureProfile(code, wantsRefresh(req));
  return res.json(profile);
}));

router.get('/stocks/:code/financials', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  const items = await ensureFinancials(code, wantsRefresh(req));
  return res.json({ code, items });
}));

router.get('/stocks/:code/announcements', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  const items = await ensureAnnouncements(code, wantsRefresh(req));
  return res.json({ code, items });
}));

router.get('/stocks/:code/research', asyncRoute(async (req, res) => {
  const code = String(req.params.code);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid stock code' });
  const tradeDate = currentTradeDate(req.query.date);
  const refresh = wantsRefresh(req);
  const [overview, intraday, profile, financials, announcements] = await Promise.all([
    ensureStockOverview(code, tradeDate, refresh),
    ensureIntraday(code, refresh),
    ensureProfile(code, refresh),
    ensureFinancials(code, refresh),
    ensureAnnouncements(code, refresh),
  ]);
  const stock = store.getStock(code);
  if (!stock) return res.status(404).json({ error: 'stock not found' });
  const bars = store.getBars(code, { from: '', to: '', limit: 250 }).reverse();
  return res.json({
    date: tradeDate,
    overview,
    stock,
    profile,
    financials,
    announcements,
    intraday,
    bars,
  });
}));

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
  const period = String(req.query.period || 'day');
  if (!['day', 'week', 'month'].includes(period)) {
    return res.status(400).json({ error: 'invalid period, expected day, week or month' });
  }
  const limit = parsePositiveInt(req.query.limit, 250, 10000);
  const rawLimit = period === 'week' ? Math.min(10000, limit * 5) : period === 'month' ? Math.min(10000, limit * 20) : limit;
  const raw = store.getBars(req.params.code, {
    from: req.query.from || '',
    to: req.query.to || '',
    limit: rawLimit,
  }).reverse();
  let items = raw;
  if (period !== 'day') {
    items = aggregateBars(raw, period === 'week' ? 5 : 20).slice(-limit);
  }
  if (String(req.query.order || 'desc').toLowerCase() === 'desc') items = items.slice().reverse();
  res.json({ stock, period, items });
});

router.get('/sync/status', (req, res) => {
  res.json(syncService.getStatus());
});

router.post('/sync/history', (req, res) => {
  const fromDate = String(req.body && req.body.from || config.historyStartDate);
  if (!isValidDate(fromDate)) {
    return res.status(400).json({ error: 'invalid from date, expected YYYY-MM-DD' });
  }
  const result = syncService.runFullHistory(fromDate);
  if (!result.accepted) {
    return res.status(409).json(result);
  }
  return res.status(202).json({
    accepted: true,
    fromDate,
    status: result.status,
  });
});

router.post('/sync/trigger', (req, res) => {
  if (syncService.getStatus().running) {
    return res.status(409).json({ accepted: false, reason: 'sync-already-running', status: syncService.getStatus() });
  }
  syncService.runSync('manual');
  res.status(202).json({ accepted: true, status: syncService.getStatus() });
});

module.exports = router;
