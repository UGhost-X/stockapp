const test = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');

test('sqlite store is idempotent and supports incremental queueing', () => {
  const store = openDatabase(':memory:');
  const stocks = [
    { code: '600000', exchange: 'SH', name: '浦发银行', secid: '1.600000' },
    { code: '000001', exchange: 'SZ', name: '平安银行', secid: '0.000001' },
  ];
  store.upsertStocks(stocks, '2026-11-26T00:00:00.000Z');
  store.queueBackfills([{ code: '600000', backfillFrom: '2026-11-20' }], '2026-11-26T00:00:00.000Z');

  const bars = [{
    code: '600000', tradeDate: '2026-11-26', open: 10, close: 10.5, high: 11,
    low: 9.9, preClose: 10, changeAmount: 0.5, pctChange: 5, volume: 100,
    amount: 1050, amplitude: 11, turnover: 1.2, pe: 6, pb: 0.8,
    marketCap: 100000, floatMarketCap: 90000,
  }];
  store.upsertBars(bars, '2026-11-26T00:00:00.000Z', 'test');
  store.upsertBars(bars, '2026-11-26T00:01:00.000Z', 'test');

  assert.equal(store.getLatestTradeDate(), '2026-11-26');
  assert.equal(store.getSyncStats(0).bars.count, 1);
  assert.equal(store.getBackfillQueue().length, 1);
  assert.equal(store.getSnapshot({ page: 1, pageSize: 10 }).total, 1);
  assert.equal(store.getOverview().summary.upCount, 1);

  store.completeBackfill('600000', '2026-11-26T00:02:00.000Z');
  assert.equal(store.getBackfillQueue().length, 0);

  assert.equal(store.queueFullHistory('1990-01-01', '2026-11-26T00:03:00.000Z'), 2);
  assert.equal(store.getSyncStats(0).fullHistoryPending, 2);
  store.completeBackfill('600000', '2026-11-26T00:04:00.000Z');
  assert.equal(store.getSyncStats(0).historyComplete, 1);
  assert.equal(store.queueFullHistory('1990-01-01', '2026-11-26T00:05:00.000Z'), 1);

  store.completeBackfill('000001', '2026-11-26T00:06:00.000Z');
  assert.equal(store.queueFullHistory('1990-01-01', '2026-11-26T00:07:00.000Z'), 0);
  assert.equal(store.queueFullHistory('1980-01-01', '2026-11-26T00:08:00.000Z'), 2);
  store.close();
});


test('market history aggregates breadth ratios by trade date', () => {
  const store = openDatabase(':memory:');
  store.upsertStocks([
    { code: '600000', exchange: 'SH', name: '浦发银行', secid: '1.600000' },
    { code: '000001', exchange: 'SZ', name: '平安银行', secid: '0.000001' },
  ], '2026-11-26T00:00:00.000Z');
  store.upsertBars([
    { code: '600000', tradeDate: '2026-11-26', open: 10, close: 10.2, high: 10.3, low: 9.9, preClose: 10, changeAmount: 0.2, pctChange: 2, volume: 100, amount: 1000, amplitude: 4, turnover: 1, pe: 6, pb: 0.8, marketCap: 100000, floatMarketCap: 90000 },
    { code: '000001', tradeDate: '2026-11-26', open: 10, close: 9.8, high: 10.1, low: 9.7, preClose: 10, changeAmount: -0.2, pctChange: -2, volume: 100, amount: 900, amplitude: 4, turnover: 1, pe: 6, pb: 0.8, marketCap: 100000, floatMarketCap: 90000 },
    { code: '600000', tradeDate: '2026-11-27', open: 10.2, close: 10.7, high: 10.8, low: 10.1, preClose: 10.2, changeAmount: 0.5, pctChange: 4.9, volume: 100, amount: 1100, amplitude: 6.8, turnover: 1, pe: 6, pb: 0.8, marketCap: 100000, floatMarketCap: 90000 },
    { code: '000001', tradeDate: '2026-11-27', open: 9.8, close: 9.8, high: 9.9, low: 9.7, preClose: 9.8, changeAmount: 0, pctChange: 0, volume: 100, amount: 950, amplitude: 2, turnover: 1, pe: 6, pb: 0.8, marketCap: 100000, floatMarketCap: 90000 },
  ], '2026-11-27T00:00:00.000Z', 'test');

  const history = store.getMarketHistory(2);
  assert.equal(history.length, 2);
  assert.equal(history[0].tradeDate, '2026-11-26');
  assert.equal(history[0].upCount, 1);
  assert.equal(history[0].downCount, 1);
  assert.equal(history[0].upRatio, 50);
  assert.equal(history[1].tradeDate, '2026-11-27');
  assert.equal(history[1].upCount, 1);
  assert.equal(history[1].flatCount, 1);
  assert.equal(history[1].upRatio, 50);
  store.close();
});


test('sector and stock research caches round-trip through sqlite', () => {
  const store = openDatabase(':memory:');
  store.upsertSectors('industry', '2026-11-27', [{
    code: 'BK0001', name: '测试行业', indexValue: 100, pctChange: 2.5,
    turnover: 3.1, marketCap: 1000000, upCount: 8, downCount: 1,
    leaderCode: '600000', leaderName: '浦发银行', leaderPct: 10,
  }]);
  store.upsertSectorMembers('BK0001', [{
    code: '600000', name: '浦发银行', exchange: 'SH', price: 10.5,
    pctChange: 1.2, changeAmount: 0.1, volume: 100, amount: 1000,
    turnover: 1.1, pe: 6.2, marketCap: 200000, industry: '银行',
  }]);
  store.upsertStockOverview({
    code: '600000', name: '浦发银行', exchange: 'SH', secid: '1.600000',
    price: 10.5, high: 10.6, low: 10.1, open: 10.2, preClose: 10.4,
    volume: 100, amount: 1000, turnover: 1.1, pe: 6.2, pb: 0.8,
    amplitude: 4.8, changeAmount: 0.1, pctChange: 1.2, marketCap: 200000,
    floatMarketCap: 180000, industry: '银行', region: '上海',
    concepts: ['测试概念'], boardCode: 'BK0001', mainNetInflow: 120,
  }, '2026-11-27');
  store.upsertIntradayBars('600000', '2026-11-27', [{
    minute: '09:30', open: 10.2, price: 10.3, high: 10.3, low: 10.2,
    volume: 10, amount: 103, average: 10.3,
  }]);
  store.upsertCompanyProfile({
    code: '600000', name: '浦发银行', orgName: '上海浦东发展银行股份有限公司',
    industry: '银行', csrcIndustry: '金融业', region: '上海', website: 'example.com',
    email: null, phone: null, address: '上海', employees: 100,
    listingDate: '1999-11-10', profile: '测试简介', businessScope: '测试业务',
  });
  store.upsertFinancialReports('600000', [{
    reportDate: '2026-09-30', reportName: '2026三季报', eps: 1.2,
    revenue: 100000, netProfit: 20000, revenueYoY: 5, profitYoY: 8,
    roe: 9.5, grossMargin: 20, debtRatio: 60,
  }]);
  store.upsertAnnouncements('600000', [{
    id: 'ANN-1', noticeDate: '2026-11-27', title: '测试公告', column: '其他', url: 'https://example.com',
  }]);

  const sectors = store.getSectors('industry', '2026-11-27');
  assert.equal(sectors.length, 1);
  assert.equal(sectors[0].name, '测试行业');
  assert.equal(sectors[0].pctChange, 2.5);
  assert.equal(store.getSectorMembers('BK0001')[0].name, '浦发银行');
  assert.equal(store.getStockOverview('600000').concepts[0], '测试概念');
  assert.equal(store.getIntradayBars('600000', '2026-11-27').length, 1);
  assert.equal(store.getCompanyProfile('600000').orgName, '上海浦东发展银行股份有限公司');
  assert.equal(store.getFinancialReports('600000')[0].roe, 9.5);
  assert.equal(store.getAnnouncements('600000')[0].title, '测试公告');
  store.close();
});
