const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('../config');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS stocks (
  code TEXT PRIMARY KEY,
  exchange TEXT NOT NULL,
  name TEXT NOT NULL,
  secid TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_bars (
  code TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  open REAL,
  close REAL,
  high REAL,
  low REAL,
  pre_close REAL,
  change_amount REAL,
  pct_change REAL,
  volume REAL,
  amount REAL,
  amplitude REAL,
  turnover REAL,
  pe REAL,
  pb REAL,
  market_cap REAL,
  float_market_cap REAL,
  source TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (code, trade_date),
  FOREIGN KEY (code) REFERENCES stocks(code) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_daily_bars_date ON daily_bars(trade_date);
CREATE INDEX IF NOT EXISTS idx_daily_bars_date_pct ON daily_bars(trade_date, pct_change DESC);
CREATE INDEX IF NOT EXISTS idx_daily_bars_date_amount ON daily_bars(trade_date, amount DESC);

CREATE TABLE IF NOT EXISTS stock_sync_state (
  code TEXT PRIMARY KEY,
  backfill_from TEXT,
  last_success_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (code) REFERENCES stocks(code) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL,
  trigger TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  latest_trade_date TEXT,
  stock_count INTEGER NOT NULL DEFAULT 0,
  bar_count INTEGER NOT NULL DEFAULT 0,
  message TEXT,
  details TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at DESC);
`;

function openDatabase(filename = config.dbPath) {
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }

  const db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('temp_store = MEMORY');
  db.exec(SCHEMA);

  const statements = {
    upsertStock: db.prepare(`
      INSERT INTO stocks (code, exchange, name, secid, active, updated_at)
      VALUES (@code, @exchange, @name, @secid, 1, @updatedAt)
      ON CONFLICT(code) DO UPDATE SET
        exchange = excluded.exchange,
        name = excluded.name,
        secid = excluded.secid,
        active = 1,
        updated_at = excluded.updated_at
    `),
    upsertBar: db.prepare(`
      INSERT INTO daily_bars (
        code, trade_date, open, close, high, low, pre_close, change_amount,
        pct_change, volume, amount, amplitude, turnover, pe, pb,
        market_cap, float_market_cap, source, fetched_at
      ) VALUES (
        @code, @tradeDate, @open, @close, @high, @low, @preClose, @changeAmount,
        @pctChange, @volume, @amount, @amplitude, @turnover, @pe, @pb,
        @marketCap, @floatMarketCap, @source, @fetchedAt
      )
      ON CONFLICT(code, trade_date) DO UPDATE SET
        open = excluded.open,
        close = excluded.close,
        high = excluded.high,
        low = excluded.low,
        pre_close = excluded.pre_close,
        change_amount = excluded.change_amount,
        pct_change = excluded.pct_change,
        volume = excluded.volume,
        amount = excluded.amount,
        amplitude = excluded.amplitude,
        turnover = excluded.turnover,
        pe = COALESCE(excluded.pe, daily_bars.pe),
        pb = COALESCE(excluded.pb, daily_bars.pb),
        market_cap = COALESCE(excluded.market_cap, daily_bars.market_cap),
        float_market_cap = COALESCE(excluded.float_market_cap, daily_bars.float_market_cap),
        source = excluded.source,
        fetched_at = excluded.fetched_at
    `),
    queueBackfill: db.prepare(`
      INSERT INTO stock_sync_state (code, backfill_from, updated_at)
      VALUES (@code, @backfillFrom, @updatedAt)
      ON CONFLICT(code) DO UPDATE SET
        backfill_from = CASE
          WHEN stock_sync_state.backfill_from IS NULL THEN excluded.backfill_from
          WHEN excluded.backfill_from IS NULL THEN stock_sync_state.backfill_from
          WHEN excluded.backfill_from < stock_sync_state.backfill_from THEN excluded.backfill_from
          ELSE stock_sync_state.backfill_from
        END,
        updated_at = excluded.updated_at
    `),
  };

  const upsertStocks = db.transaction((stocks, seenAt) => {
    db.prepare('UPDATE stocks SET active = 0').run();
    for (const stock of stocks) {
      statements.upsertStock.run({ ...stock, updatedAt: seenAt });
    }
    return stocks.length;
  });

  const upsertBars = db.transaction((bars, fetchedAt, source = 'eastmoney') => {
    for (const bar of bars) {
      statements.upsertBar.run({
        ...bar,
        source,
        fetchedAt,
      });
    }
    return bars.length;
  });

  const queueBackfills = db.transaction((items, updatedAt) => {
    for (const item of items) {
      statements.queueBackfill.run({
        code: item.code,
        backfillFrom: item.backfillFrom,
        updatedAt,
      });
    }
    return items.length;
  });

  const latestTradeDateStmt = db.prepare('SELECT MAX(trade_date) AS tradeDate FROM daily_bars');

  const getLatestTradeDate = () => latestTradeDateStmt.get().tradeDate || null;

  const resolveTradeDate = (requestedDate) => requestedDate || getLatestTradeDate();

  const getOverview = (requestedDate) => {
    const date = resolveTradeDate(requestedDate);
    if (!date) {
      return {
        date: null,
        summary: {
          stockCount: 0,
          upCount: 0,
          downCount: 0,
          flatCount: 0,
          amount: 0,
          volume: 0,
        },
        gainers: [],
        losers: [],
        active: [],
      };
    }

    const summary = db.prepare(`
      SELECT
        COUNT(*) AS stockCount,
        COALESCE(SUM(CASE WHEN pct_change > 0 THEN 1 ELSE 0 END), 0) AS upCount,
        COALESCE(SUM(CASE WHEN pct_change < 0 THEN 1 ELSE 0 END), 0) AS downCount,
        COALESCE(SUM(CASE WHEN pct_change = 0 OR pct_change IS NULL THEN 1 ELSE 0 END), 0) AS flatCount,
        COALESCE(SUM(amount), 0) AS amount,
        COALESCE(SUM(volume), 0) AS volume
      FROM daily_bars
      WHERE trade_date = ?
    `).get(date);

    const selectRanking = (orderBy, direction) => db.prepare(`
      SELECT
        s.code, s.name, s.exchange,
        b.trade_date AS tradeDate, b.close, b.pct_change AS pctChange,
        b.change_amount AS changeAmount, b.volume, b.amount,
        b.turnover, b.market_cap AS marketCap
      FROM daily_bars b
      JOIN stocks s ON s.code = b.code
      WHERE b.trade_date = ? AND s.active = 1
      ORDER BY ${orderBy} ${direction}
      LIMIT 10
    `).all(date);

    return {
      date,
      summary,
      gainers: selectRanking('b.pct_change', 'DESC'),
      losers: selectRanking('b.pct_change', 'ASC'),
      active: selectRanking('b.amount', 'DESC'),
    };
  };

  const getSnapshot = ({ requestedDate, page = 1, pageSize = 50, search = '', sortBy = 'pctChange', order = 'desc' }) => {
    const date = resolveTradeDate(requestedDate);
    if (!date) {
      return { date: null, page, pageSize, total: 0, items: [] };
    }

    const sortColumns = {
      code: 's.code',
      name: 's.name',
      close: 'b.close',
      pctChange: 'b.pct_change',
      changeAmount: 'b.change_amount',
      volume: 'b.volume',
      amount: 'b.amount',
      turnover: 'b.turnover',
      marketCap: 'b.market_cap',
    };
    const sortColumn = sortColumns[sortBy] || sortColumns.pctChange;
    const sortOrder = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const offset = (page - 1) * pageSize;
    const searchText = String(search || '').trim();
    const like = `%${searchText}%`;

    const where = `
      WHERE b.trade_date = @date
        AND s.active = 1
        AND (@search = '' OR s.code LIKE @like OR s.name LIKE @like)
    `;
    const params = { date, search: searchText, like, limit: pageSize, offset };

    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM daily_bars b
      JOIN stocks s ON s.code = b.code
      ${where}
    `).get(params).count;

    const items = db.prepare(`
      SELECT
        s.code, s.name, s.exchange,
        b.trade_date AS tradeDate, b.open, b.close, b.high, b.low,
        b.pre_close AS preClose, b.change_amount AS changeAmount,
        b.pct_change AS pctChange, b.volume, b.amount, b.amplitude,
        b.turnover, b.pe, b.pb, b.market_cap AS marketCap,
        b.float_market_cap AS floatMarketCap
      FROM daily_bars b
      JOIN stocks s ON s.code = b.code
      ${where}
      ORDER BY ${sortColumn} ${sortOrder}, s.code ASC
      LIMIT @limit OFFSET @offset
    `).all(params);

    return { date, page, pageSize, total, items };
  };

  const getStock = (code) => db.prepare(`
    SELECT s.code, s.name, s.exchange, s.secid,
      MIN(b.trade_date) AS firstTradeDate,
      MAX(b.trade_date) AS lastTradeDate,
      COUNT(b.trade_date) AS barCount
    FROM stocks s
    LEFT JOIN daily_bars b ON b.code = s.code
    WHERE s.code = ?
    GROUP BY s.code
  `).get(code) || null;

  const getBars = (code, { from, to, limit = 250 }) => db.prepare(`
    SELECT
      b.trade_date AS tradeDate, b.open, b.close, b.high, b.low,
      b.pre_close AS preClose, b.change_amount AS changeAmount,
      b.pct_change AS pctChange, b.volume, b.amount, b.amplitude,
      b.turnover, b.pe, b.pb, b.market_cap AS marketCap,
      b.float_market_cap AS floatMarketCap
    FROM daily_bars b
    WHERE b.code = @code
      AND (@from = '' OR b.trade_date >= @from)
      AND (@to = '' OR b.trade_date <= @to)
    ORDER BY b.trade_date DESC
    LIMIT @limit
  `).all({ code, from: from || '', to: to || '', limit });

  const getCoverage = () => db.prepare(`
    SELECT s.code, MIN(b.trade_date) AS firstDate, MAX(b.trade_date) AS lastDate
    FROM stocks s
    LEFT JOIN daily_bars b ON b.code = s.code
    WHERE s.active = 1
    GROUP BY s.code
  `).all();

  const getBackfillQueue = () => db.prepare(`
    SELECT s.code, s.name, s.secid, state.backfill_from AS backfillFrom
    FROM stock_sync_state state
    JOIN stocks s ON s.code = state.code
    WHERE state.backfill_from IS NOT NULL
      AND s.active = 1
    ORDER BY s.code
  `).all();

  const completeBackfill = db.prepare(`
    UPDATE stock_sync_state
    SET backfill_from = NULL, last_success_at = ?, last_error = NULL, updated_at = ?
    WHERE code = ?
  `);

  const failBackfill = db.prepare(`
    UPDATE stock_sync_state
    SET last_error = ?, updated_at = ?
    WHERE code = ?
  `);

  const getSyncStats = () => {
    const stocks = db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(active), 0) AS active FROM stocks').get();
    const bars = db.prepare(`
      SELECT COUNT(*) AS count, MIN(trade_date) AS firstDate, MAX(trade_date) AS latestDate,
        COUNT(DISTINCT trade_date) AS tradingDays
      FROM daily_bars
    `).get();
    const pendingBackfills = db.prepare('SELECT COUNT(*) AS count FROM stock_sync_state WHERE backfill_from IS NOT NULL').get().count;
    return { ...stocks, bars, pendingBackfills };
  };

  const getRecentSyncRuns = (limit = 5) => db.prepare(`
    SELECT id, status, trigger, started_at AS startedAt, finished_at AS finishedAt,
      latest_trade_date AS latestTradeDate, stock_count AS stockCount,
      bar_count AS barCount, message, details
    FROM sync_runs
    ORDER BY id DESC
    LIMIT ?
  `).all(limit).map((row) => {
    let details = null;
    if (row.details) {
      try {
        details = JSON.parse(row.details);
      } catch {
        details = { parseError: true };
      }
    }
    return { ...row, details };
  });

  const startSyncRun = db.prepare(`
    INSERT INTO sync_runs (status, trigger, started_at)
    VALUES ('running', ?, ?)
  `);

  const finishSyncRun = db.prepare(`
    UPDATE sync_runs
    SET status = @status, finished_at = @finishedAt, latest_trade_date = @latestTradeDate,
      stock_count = @stockCount, bar_count = @barCount, message = @message, details = @details
    WHERE id = @id
  `);

  const failSyncRun = db.prepare(`
    UPDATE sync_runs
    SET status = 'failed', finished_at = ?, message = ?, details = ?
    WHERE id = ?
  `);

  return {
    db,
    close: () => db.close(),
    ping: () => db.prepare('SELECT 1 AS ok').get().ok === 1,
    upsertStocks,
    upsertBars,
    queueBackfills,
    getLatestTradeDate,
    resolveTradeDate,
    getOverview,
    getSnapshot,
    getStock,
    getBars,
    getCoverage,
    getBackfillQueue,
    completeBackfill: (code, at = new Date().toISOString()) => completeBackfill.run(at, at, code),
    failBackfill: (code, error, at = new Date().toISOString()) => failBackfill.run(String(error).slice(0, 500), at, code),
    getSyncStats,
    getRecentSyncRuns,
    createSyncRun: (trigger, at = new Date().toISOString()) => Number(startSyncRun.run(trigger, at).lastInsertRowid),
    finishSyncRun: (data) => finishSyncRun.run({
      ...data,
      details: data.details ? JSON.stringify(data.details) : null,
    }),
    failSyncRun: (id, error, at = new Date().toISOString(), details = null) =>
      failSyncRun.run(at, String(error).slice(0, 1000), details ? JSON.stringify(details) : null, id),
    getDateList: (limit = 250) => db.prepare(`
      SELECT trade_date AS tradeDate, COUNT(*) AS stockCount
      FROM daily_bars
      GROUP BY trade_date
      ORDER BY trade_date DESC
      LIMIT ?
    `).all(limit),
  };
}

const defaultStore = openDatabase();

module.exports = defaultStore;
module.exports.openDatabase = openDatabase;
