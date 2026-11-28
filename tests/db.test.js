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
  assert.equal(store.getSyncStats().bars.count, 1);
  assert.equal(store.getBackfillQueue().length, 1);
  assert.equal(store.getSnapshot({ page: 1, pageSize: 10 }).total, 1);
  assert.equal(store.getOverview().summary.upCount, 1);

  store.completeBackfill('600000', '2026-11-26T00:02:00.000Z');
  assert.equal(store.getBackfillQueue().length, 0);
  store.close();
});
