const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isMainBoardCode,
  exchangeForCode,
  secidForCode,
  shiftDate,
  nextDate,
} = require('../src/utils/market');
const { parseSnapshot, parseKlines, _eastmoneyDate } = require('../src/providers/eastmoney');

test('main board classification', () => {
  for (const code of ['600000', '601318', '603000', '605001', '000001', '001979', '002594', '003816']) {
    assert.equal(isMainBoardCode(code), true, code);
  }
  for (const code of ['300001', '301001', '688001', '830001', '900901']) {
    assert.equal(isMainBoardCode(code), false, code);
  }
});

test('exchange and secid mapping', () => {
  assert.equal(exchangeForCode('600000'), 'SH');
  assert.equal(exchangeForCode('000001'), 'SZ');
  assert.equal(secidForCode('600000'), '1.600000');
  assert.equal(secidForCode('000001'), '0.000001');
});

test('date helpers', () => {
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.equal(nextDate('2026-12-31'), '2027-01-01');
  assert.equal(_eastmoneyDate('1990-01-01'), '19900101');
});

test('snapshot parser keeps only main board and skips suspended bars', () => {
  const json = {
    rc: 0,
    data: {
      total: 4,
      diff: [
        { f12: '300001', f14: '特锐德', f2: 20, f3: 2, f297: 20261126 },
        { f12: '600000', f14: '浦发银行', f2: 10.5, f3: 1.2, f5: 100, f6: 1050 },
        { f12: '000001', f14: '平安银行', f2: '-', f3: '-' },
        { f12: '605000', f14: '退市占位', f2: 0, f3: 0 },
      ],
    },
  };
  const parsed = parseSnapshot(json);
  assert.deepEqual(parsed.stocks.map((item) => item.code), ['600000', '000001']);
  assert.equal(parsed.bars.length, 1);
  assert.equal(parsed.bars[0].close, 10.5);
  assert.equal(parsed.tradeDate, '2026-11-26');
});

test('kline parser maps OHLC fields', () => {
  const json = {
    rc: 0,
    data: {
      klines: ['2026-11-26,10,10.5,10.8,9.9,1000,10500,9.00,5.00,0.50,1.20'],
    },
  };
  const bars = parseKlines(json, '600000');
  assert.equal(bars.length, 1);
  assert.equal(bars[0].open, 10);
  assert.equal(bars[0].close, 10.5);
  assert.equal(bars[0].amount, 10500);
  assert.equal(bars[0].pctChange, 5);
});
