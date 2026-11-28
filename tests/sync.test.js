const test = require('node:test');
const assert = require('node:assert/strict');
const { _deriveBackfillStart } = require('../src/services/syncService');

test('incremental start is the day after the local latest date', () => {
  assert.equal(_deriveBackfillStart('2026-11-20', '2026-11-26', 0), '2026-11-21');
});

test('new stocks use configured lookback window', () => {
  assert.equal(_deriveBackfillStart(null, '2026-11-26', 30), '2026-10-27');
  assert.equal(_deriveBackfillStart(null, '2026-11-26', 0), null);
});

test('existing short history is extended when lookback is configured', () => {
  assert.equal(_deriveBackfillStart('2026-11-26', '2026-11-26', 30, '2026-11-26'), '2026-10-27');
});

test('up-to-date stocks with enough history do not enter the backfill queue', () => {
  assert.equal(_deriveBackfillStart('2026-11-26', '2026-11-26', 30, '2026-10-01'), null);
  assert.equal(_deriveBackfillStart('2026-11-26', '2026-11-26', 0, '2026-11-26'), null);
});
