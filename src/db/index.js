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

CREATE TABLE IF NOT EXISTS stock_sync_state (
  code TEXT PRIMARY KEY,
  backfill_from TEXT,
  history_target_from TEXT,
  history_from TEXT,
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

CREATE TABLE IF NOT EXISTS sectors (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sectors_type ON sectors(type);

CREATE TABLE IF NOT EXISTS sector_snapshots (
  sector_code TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  index_value REAL,
  pct_change REAL,
  turnover REAL,
  market_cap REAL,
  up_count INTEGER,
  down_count INTEGER,
  leader_code TEXT,
  leader_name TEXT,
  leader_pct REAL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (sector_code, trade_date),
  FOREIGN KEY (sector_code) REFERENCES sectors(code) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_sector_snapshots_date ON sector_snapshots(trade_date);

CREATE TABLE IF NOT EXISTS sector_members (
  sector_code TEXT NOT NULL,
  stock_code TEXT NOT NULL,
  stock_name TEXT NOT NULL,
  exchange TEXT,
  price REAL,
  pct_change REAL,
  change_amount REAL,
  volume REAL,
  amount REAL,
  turnover REAL,
  pe REAL,
  market_cap REAL,
  industry TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (sector_code, stock_code),
  FOREIGN KEY (sector_code) REFERENCES sectors(code) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS stock_overviews (
  code TEXT PRIMARY KEY,
  trade_date TEXT,
  name TEXT NOT NULL,
  exchange TEXT,
  secid TEXT,
  price REAL,
  high REAL,
  low REAL,
  open REAL,
  pre_close REAL,
  volume REAL,
  amount REAL,
  turnover REAL,
  pe REAL,
  pb REAL,
  amplitude REAL,
  change_amount REAL,
  pct_change REAL,
  market_cap REAL,
  float_market_cap REAL,
  industry TEXT,
  region TEXT,
  concepts TEXT,
  board_code TEXT,
  main_net_inflow REAL,
  fetched_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS intraday_bars (
  code TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  minute TEXT NOT NULL,
  open REAL,
  price REAL,
  high REAL,
  low REAL,
  volume REAL,
  amount REAL,
  average REAL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (code, trade_date, minute)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_intraday_code_date ON intraday_bars(code, trade_date);

CREATE TABLE IF NOT EXISTS company_profiles (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  org_name TEXT,
  industry TEXT,
  csrc_industry TEXT,
  region TEXT,
  website TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  employees INTEGER,
  listing_date TEXT,
  profile TEXT,
  business_scope TEXT,
  fetched_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS financial_reports (
  code TEXT NOT NULL,
  report_date TEXT NOT NULL,
  report_name TEXT,
  eps REAL,
  revenue REAL,
  net_profit REAL,
  revenue_yoy REAL,
  profit_yoy REAL,
  roe REAL,
  gross_margin REAL,
  debt_ratio REAL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (code, report_date)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  notice_date TEXT NOT NULL,
  title TEXT NOT NULL,
  column_name TEXT,
  url TEXT,
  fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_announcements_code_date ON announcements(code, notice_date DESC);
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
  db.pragma('cache_size = -65536');
  db.pragma('mmap_size = 268435456');
  db.pragma('wal_autocheckpoint = 10000');
  db.pragma('journal_size_limit = 67108864');
  db.exec(SCHEMA);

  const syncStateColumns = new Set(
    db.prepare('PRAGMA table_info(stock_sync_state)').all().map((column) => column.name)
  );
  if (!syncStateColumns.has('history_target_from')) {
    db.exec('ALTER TABLE stock_sync_state ADD COLUMN history_target_from TEXT');
  }
  if (!syncStateColumns.has('history_from')) {
    db.exec('ALTER TABLE stock_sync_state ADD COLUMN history_from TEXT');
  }
  db.exec('DROP INDEX IF EXISTS idx_daily_bars_date_pct');
  db.exec('DROP INDEX IF EXISTS idx_daily_bars_date_amount');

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
    queueHistoryBackfill: db.prepare(`
      INSERT INTO stock_sync_state (code, backfill_from, history_target_from, updated_at)
      VALUES (@code, @backfillFrom, @backfillFrom, @updatedAt)
      ON CONFLICT(code) DO UPDATE SET
        backfill_from = CASE
          WHEN stock_sync_state.backfill_from IS NULL THEN excluded.backfill_from
          WHEN excluded.backfill_from < stock_sync_state.backfill_from THEN excluded.backfill_from
          ELSE stock_sync_state.backfill_from
        END,
        history_target_from = CASE
          WHEN stock_sync_state.history_target_from IS NULL THEN excluded.history_target_from
          WHEN excluded.history_target_from < stock_sync_state.history_target_from THEN excluded.history_target_from
          ELSE stock_sync_state.history_target_from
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

  const queueFullHistory = db.transaction((fromDate, updatedAt) => {
    const candidates = db.prepare(`
      SELECT s.code
      FROM stocks s
      LEFT JOIN stock_sync_state state ON state.code = s.code
      WHERE s.active = 1
        AND (state.history_from IS NULL OR state.history_from > ?)
      ORDER BY s.code
    `).all(fromDate);

    for (const { code } of candidates) {
      statements.queueHistoryBackfill.run({
        code,
        backfillFrom: fromDate,
        updatedAt,
      });
    }
    return candidates.length;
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
        COALESCE(SUM(CASE WHEN b.pct_change > 0 THEN 1 ELSE 0 END), 0) AS upCount,
        COALESCE(SUM(CASE WHEN b.pct_change < 0 THEN 1 ELSE 0 END), 0) AS downCount,
        COALESCE(SUM(CASE WHEN b.pct_change = 0 OR b.pct_change IS NULL THEN 1 ELSE 0 END), 0) AS flatCount,
        COALESCE(SUM(b.amount), 0) AS amount,
        COALESCE(SUM(b.volume), 0) AS volume
      FROM daily_bars b
      JOIN stocks s ON s.code = b.code
      WHERE b.trade_date = ? AND s.active = 1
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


  const getMarketHistory = (limit = 60) => {
    const safeLimit = Math.max(1, Math.min(120, Number.parseInt(limit, 10) || 60));
    const rows = db.prepare(`
      WITH recent_dates AS (
        SELECT DISTINCT trade_date
        FROM daily_bars
        ORDER BY trade_date DESC
        LIMIT ?
      )
      SELECT
        b.trade_date AS tradeDate,
        COUNT(*) AS stockCount,
        COALESCE(SUM(CASE WHEN b.pct_change > 0 THEN 1 ELSE 0 END), 0) AS upCount,
        COALESCE(SUM(CASE WHEN b.pct_change < 0 THEN 1 ELSE 0 END), 0) AS downCount,
        COALESCE(SUM(CASE WHEN b.pct_change = 0 OR b.pct_change IS NULL THEN 1 ELSE 0 END), 0) AS flatCount,
        COALESCE(SUM(b.amount), 0) AS amount,
        COALESCE(AVG(b.pct_change), 0) AS averagePctChange
      FROM daily_bars b
      JOIN stocks s ON s.code = b.code
      WHERE b.trade_date IN (SELECT trade_date FROM recent_dates)
        AND s.active = 1
      GROUP BY b.trade_date
      ORDER BY b.trade_date ASC
    `).all(safeLimit);

    return rows.map((row) => ({
      ...row,
      upRatio: row.stockCount > 0 ? row.upCount / row.stockCount * 100 : 0,
      downRatio: row.stockCount > 0 ? row.downCount / row.stockCount * 100 : 0,
      flatRatio: row.stockCount > 0 ? row.flatCount / row.stockCount * 100 : 0,
    }));
  };


  const upsertSectors = (type, tradeDate, items, at = new Date().toISOString()) => {
    const sectorStatement = db.prepare(`
      INSERT INTO sectors (code, name, type, source, updated_at)
      VALUES (@code, @name, @type, 'eastmoney', @updatedAt)
      ON CONFLICT(code) DO UPDATE SET
        name = excluded.name,
        type = excluded.type,
        source = excluded.source,
        updated_at = excluded.updated_at
    `);
    const snapshotStatement = db.prepare(`
      INSERT INTO sector_snapshots (
        sector_code, trade_date, index_value, pct_change, turnover, market_cap,
        up_count, down_count, leader_code, leader_name, leader_pct, fetched_at
      ) VALUES (
        @code, @tradeDate, @indexValue, @pctChange, @turnover, @marketCap,
        @upCount, @downCount, @leaderCode, @leaderName, @leaderPct, @fetchedAt
      )
      ON CONFLICT(sector_code, trade_date) DO UPDATE SET
        index_value = excluded.index_value,
        pct_change = excluded.pct_change,
        turnover = excluded.turnover,
        market_cap = excluded.market_cap,
        up_count = excluded.up_count,
        down_count = excluded.down_count,
        leader_code = excluded.leader_code,
        leader_name = excluded.leader_name,
        leader_pct = excluded.leader_pct,
        fetched_at = excluded.fetched_at
    `);
    const run = db.transaction((rows) => {
      for (const item of rows) {
        sectorStatement.run({
          code: item.code,
          name: item.name,
          type,
          updatedAt: at,
        });
        snapshotStatement.run({
          code: item.code,
          tradeDate,
          indexValue: item.indexValue,
          pctChange: item.pctChange,
          turnover: item.turnover,
          marketCap: item.marketCap,
          upCount: item.upCount,
          downCount: item.downCount,
          leaderCode: item.leaderCode,
          leaderName: item.leaderName,
          leaderPct: item.leaderPct,
          fetchedAt: at,
        });
      }
    });
    run(items);
    return items.length;
  };

  const getSectors = (type, tradeDate) => db.prepare(`
    SELECT s.code, s.name, s.type,
      snap.index_value AS indexValue, snap.pct_change AS pctChange,
      snap.turnover, snap.market_cap AS marketCap, snap.up_count AS upCount,
      snap.down_count AS downCount, snap.leader_code AS leaderCode,
      snap.leader_name AS leaderName, snap.leader_pct AS leaderPct,
      snap.fetched_at AS fetchedAt
    FROM sectors s
    LEFT JOIN sector_snapshots snap
      ON snap.sector_code = s.code AND snap.trade_date = @tradeDate
    WHERE s.type = @type
    ORDER BY COALESCE(snap.market_cap, 0) DESC
  `).all({ type, tradeDate });

  const getSector = (code, tradeDate) => db.prepare(`
    SELECT s.code, s.name, s.type,
      snap.index_value AS indexValue, snap.pct_change AS pctChange,
      snap.turnover, snap.market_cap AS marketCap, snap.up_count AS upCount,
      snap.down_count AS downCount, snap.leader_code AS leaderCode,
      snap.leader_name AS leaderName, snap.leader_pct AS leaderPct,
      snap.fetched_at AS fetchedAt
    FROM sectors s
    LEFT JOIN sector_snapshots snap
      ON snap.sector_code = s.code AND snap.trade_date = @tradeDate
    WHERE s.code = @code
  `).get({ code, tradeDate }) || null;

  const upsertSectorMembers = (sectorCode, items, at = new Date().toISOString()) => {
    const statement = db.prepare(`
      INSERT INTO sector_members (
        sector_code, stock_code, stock_name, exchange, price, pct_change,
        change_amount, volume, amount, turnover, pe, market_cap, industry, updated_at
      ) VALUES (
        @sectorCode, @code, @name, @exchange, @price, @pctChange,
        @changeAmount, @volume, @amount, @turnover, @pe, @marketCap, @industry, @updatedAt
      )
      ON CONFLICT(sector_code, stock_code) DO UPDATE SET
        stock_name = excluded.stock_name,
        exchange = excluded.exchange,
        price = excluded.price,
        pct_change = excluded.pct_change,
        change_amount = excluded.change_amount,
        volume = excluded.volume,
        amount = excluded.amount,
        turnover = excluded.turnover,
        pe = excluded.pe,
        market_cap = excluded.market_cap,
        industry = excluded.industry,
        updated_at = excluded.updated_at
    `);
    const run = db.transaction((rows) => {
      for (const item of rows) statement.run({ ...item, sectorCode, updatedAt: at });
    });
    run(items);
    return items.length;
  };

  const getSectorMembers = (sectorCode, limit = 200) => db.prepare(`
    SELECT stock_code AS code, stock_name AS name, exchange, price,
      pct_change AS pctChange, change_amount AS changeAmount, volume, amount,
      turnover, pe, market_cap AS marketCap, industry, updated_at AS updatedAt
    FROM sector_members
    WHERE sector_code = ?
    ORDER BY amount DESC, stock_code ASC
    LIMIT ?
  `).all(sectorCode, limit);

  const upsertStockOverview = (overview, tradeDate, at = new Date().toISOString()) => db.prepare(`
    INSERT INTO stock_overviews (
      code, trade_date, name, exchange, secid, price, high, low, open, pre_close,
      volume, amount, turnover, pe, pb, amplitude, change_amount, pct_change,
      market_cap, float_market_cap, industry, region, concepts, board_code,
      main_net_inflow, fetched_at
    ) VALUES (
      @code, @tradeDate, @name, @exchange, @secid, @price, @high, @low, @open, @preClose,
      @volume, @amount, @turnover, @pe, @pb, @amplitude, @changeAmount, @pctChange,
      @marketCap, @floatMarketCap, @industry, @region, @concepts, @boardCode,
      @mainNetInflow, @fetchedAt
    )
    ON CONFLICT(code) DO UPDATE SET
      trade_date = excluded.trade_date,
      name = excluded.name,
      exchange = excluded.exchange,
      secid = excluded.secid,
      price = excluded.price,
      high = excluded.high,
      low = excluded.low,
      open = excluded.open,
      pre_close = excluded.pre_close,
      volume = excluded.volume,
      amount = excluded.amount,
      turnover = excluded.turnover,
      pe = excluded.pe,
      pb = excluded.pb,
      amplitude = excluded.amplitude,
      change_amount = excluded.change_amount,
      pct_change = excluded.pct_change,
      market_cap = excluded.market_cap,
      float_market_cap = excluded.float_market_cap,
      industry = excluded.industry,
      region = excluded.region,
      concepts = excluded.concepts,
      board_code = excluded.board_code,
      main_net_inflow = excluded.main_net_inflow,
      fetched_at = excluded.fetched_at
  `).run({
    ...overview,
    tradeDate,
    concepts: JSON.stringify(overview.concepts || []),
    fetchedAt: at,
  });

  const getStockOverview = (code) => {
    const row = db.prepare('SELECT * FROM stock_overviews WHERE code = ?').get(code);
    if (!row) return null;
    let concepts = [];
    try {
      concepts = JSON.parse(row.concepts || '[]');
    } catch {
      concepts = [];
    }
    return {
      code: row.code,
      tradeDate: row.trade_date,
      name: row.name,
      exchange: row.exchange,
      secid: row.secid,
      price: row.price,
      high: row.high,
      low: row.low,
      open: row.open,
      preClose: row.pre_close,
      volume: row.volume,
      amount: row.amount,
      turnover: row.turnover,
      pe: row.pe,
      pb: row.pb,
      amplitude: row.amplitude,
      changeAmount: row.change_amount,
      pctChange: row.pct_change,
      marketCap: row.market_cap,
      floatMarketCap: row.float_market_cap,
      industry: row.industry,
      region: row.region,
      concepts,
      boardCode: row.board_code,
      mainNetInflow: row.main_net_inflow,
      fetchedAt: row.fetched_at,
    };
  };

  const upsertIntradayBars = (code, tradeDate, items, at = new Date().toISOString()) => {
    const statement = db.prepare(`
      INSERT INTO intraday_bars (
        code, trade_date, minute, open, price, high, low, volume, amount, average, fetched_at
      ) VALUES (
        @code, @tradeDate, @minute, @open, @price, @high, @low, @volume, @amount, @average, @fetchedAt
      )
      ON CONFLICT(code, trade_date, minute) DO UPDATE SET
        open = excluded.open,
        price = excluded.price,
        high = excluded.high,
        low = excluded.low,
        volume = excluded.volume,
        amount = excluded.amount,
        average = excluded.average,
        fetched_at = excluded.fetched_at
    `);
    const run = db.transaction((rows) => {
      for (const item of rows) statement.run({ ...item, code, tradeDate, fetchedAt: at });
    });
    run(items);
    return items.length;
  };

  const getIntradayBars = (code, tradeDate, limit = 500) => db.prepare(`
    SELECT code, trade_date AS tradeDate, minute, open, price, high, low,
      volume, amount, average, fetched_at AS fetchedAt
    FROM intraday_bars
    WHERE code = @code AND (@tradeDate = '' OR trade_date = @tradeDate)
    ORDER BY trade_date ASC, minute ASC
    LIMIT @limit
  `).all({ code, tradeDate: tradeDate || '', limit });

  const getLatestIntradayDate = (code) => db.prepare(`
    SELECT MAX(trade_date) AS tradeDate FROM intraday_bars WHERE code = ?
  `).get(code).tradeDate || null;

  const upsertCompanyProfile = (profile, at = new Date().toISOString()) => db.prepare(`
    INSERT INTO company_profiles (
      code, name, org_name, industry, csrc_industry, region, website, email,
      phone, address, employees, listing_date, profile, business_scope, fetched_at
    ) VALUES (
      @code, @name, @orgName, @industry, @csrcIndustry, @region, @website, @email,
      @phone, @address, @employees, @listingDate, @profile, @businessScope, @fetchedAt
    )
    ON CONFLICT(code) DO UPDATE SET
      name = excluded.name,
      org_name = excluded.org_name,
      industry = excluded.industry,
      csrc_industry = excluded.csrc_industry,
      region = excluded.region,
      website = excluded.website,
      email = excluded.email,
      phone = excluded.phone,
      address = excluded.address,
      employees = excluded.employees,
      listing_date = excluded.listing_date,
      profile = excluded.profile,
      business_scope = excluded.business_scope,
      fetched_at = excluded.fetched_at
  `).run({ ...profile, fetchedAt: at });

  const getCompanyProfile = (code) => {
    const row = db.prepare('SELECT * FROM company_profiles WHERE code = ?').get(code);
    if (!row) return null;
    return {
      code: row.code, name: row.name, orgName: row.org_name, industry: row.industry,
      csrcIndustry: row.csrc_industry, region: row.region, website: row.website,
      email: row.email, phone: row.phone, address: row.address, employees: row.employees,
      listingDate: row.listing_date, profile: row.profile, businessScope: row.business_scope,
      fetchedAt: row.fetched_at,
    };
  };

  const upsertFinancialReports = (code, rows, at = new Date().toISOString()) => {
    const statement = db.prepare(`
      INSERT INTO financial_reports (
        code, report_date, report_name, eps, revenue, net_profit, revenue_yoy,
        profit_yoy, roe, gross_margin, debt_ratio, fetched_at
      ) VALUES (
        @code, @reportDate, @reportName, @eps, @revenue, @netProfit, @revenueYoY,
        @profitYoY, @roe, @grossMargin, @debtRatio, @fetchedAt
      )
      ON CONFLICT(code, report_date) DO UPDATE SET
        report_name = excluded.report_name,
        eps = excluded.eps,
        revenue = excluded.revenue,
        net_profit = excluded.net_profit,
        revenue_yoy = excluded.revenue_yoy,
        profit_yoy = excluded.profit_yoy,
        roe = excluded.roe,
        gross_margin = excluded.gross_margin,
        debt_ratio = excluded.debt_ratio,
        fetched_at = excluded.fetched_at
    `);
    const run = db.transaction((items) => {
      for (const item of items) statement.run({ ...item, code, fetchedAt: at });
    });
    run(rows);
    return rows.length;
  };

  const getFinancialReports = (code, limit = 12) => db.prepare(`
    SELECT code, report_date AS reportDate, report_name AS reportName, eps, revenue,
      net_profit AS netProfit, revenue_yoy AS revenueYoY, profit_yoy AS profitYoY,
      roe, gross_margin AS grossMargin, debt_ratio AS debtRatio, fetched_at AS fetchedAt
    FROM financial_reports
    WHERE code = ?
    ORDER BY report_date DESC
    LIMIT ?
  `).all(code, limit);

  const upsertAnnouncements = (code, rows, at = new Date().toISOString()) => {
    const statement = db.prepare(`
      INSERT INTO announcements (id, code, notice_date, title, column_name, url, fetched_at)
      VALUES (@id, @code, @noticeDate, @title, @column, @url, @fetchedAt)
      ON CONFLICT(id) DO UPDATE SET
        notice_date = excluded.notice_date,
        title = excluded.title,
        column_name = excluded.column_name,
        url = excluded.url,
        fetched_at = excluded.fetched_at
    `);
    const run = db.transaction((items) => {
      for (const item of items) statement.run({ ...item, code, fetchedAt: at });
    });
    run(rows);
    return rows.length;
  };

  const getAnnouncements = (code, limit = 20) => db.prepare(`
    SELECT id, code, notice_date AS noticeDate, title, column_name AS column, url,
      fetched_at AS fetchedAt
    FROM announcements
    WHERE code = ?
    ORDER BY notice_date DESC
    LIMIT ?
  `).all(code, limit);

  const getSnapshot = ({ requestedDate, page = 1, pageSize = 50, search = '', exchange = '', sortBy = 'pctChange', order = 'desc' }) => {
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
        AND (@exchange = '' OR s.exchange = @exchange)
    `;
    const params = { date, search: searchText, like, exchange: exchange === 'SH' || exchange === 'SZ' ? exchange : '', limit: pageSize, offset };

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
    SET history_from = CASE
          WHEN history_target_from IS NOT NULL
            AND (history_from IS NULL OR history_target_from < history_from)
          THEN history_target_from
          ELSE history_from
        END,
      history_target_from = NULL,
      backfill_from = NULL,
      last_success_at = @at,
      last_error = NULL,
      updated_at = @at
    WHERE code = @code
  `);

  const failBackfill = db.prepare(`
    UPDATE stock_sync_state
    SET last_error = ?, updated_at = ?
    WHERE code = ?
  `);

  let syncStatsCache = null;
  let syncStatsCachedAt = 0;

  const getSyncStats = (maxAgeMs = 60000) => {
    const now = Date.now();
    if (syncStatsCache && now - syncStatsCachedAt < maxAgeMs) {
      return syncStatsCache;
    }

    const stocks = db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(active), 0) AS active FROM stocks').get();
    const bars = db.prepare(`
      SELECT COUNT(*) AS count, MIN(trade_date) AS firstDate, MAX(trade_date) AS latestDate,
        COUNT(DISTINCT trade_date) AS tradingDays
      FROM daily_bars
    `).get();
    const backfills = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN state.backfill_from IS NOT NULL THEN 1 ELSE 0 END), 0) AS pendingBackfills,
        COALESCE(SUM(CASE WHEN state.history_target_from IS NOT NULL THEN 1 ELSE 0 END), 0) AS fullHistoryPending,
        COALESCE(SUM(CASE WHEN state.history_from IS NOT NULL THEN 1 ELSE 0 END), 0) AS historyComplete
      FROM stocks s
      LEFT JOIN stock_sync_state state ON state.code = s.code
      WHERE s.active = 1
    `).get();
    syncStatsCache = { ...stocks, bars, ...backfills };
    syncStatsCachedAt = Date.now();
    return syncStatsCache;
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
    optimize: () => {
      db.pragma('wal_checkpoint(PASSIVE)');
      db.pragma('optimize');
      syncStatsCache = null;
    },
    upsertStocks,
    upsertBars,
    queueBackfills,
    queueFullHistory: (fromDate, at = new Date().toISOString()) => queueFullHistory(fromDate, at),
    getLatestTradeDate,
    resolveTradeDate,
    getOverview,
    upsertSectors,
    getSectors,
    getSector,
    upsertSectorMembers,
    getSectorMembers,
    upsertStockOverview,
    getStockOverview,
    upsertIntradayBars,
    getIntradayBars,
    getLatestIntradayDate,
    upsertCompanyProfile,
    getCompanyProfile,
    upsertFinancialReports,
    getFinancialReports,
    upsertAnnouncements,
    getAnnouncements,
    getMarketHistory,
    getSnapshot,
    getStock,
    getBars,
    getCoverage,
    getBackfillQueue,
    completeBackfill: (code, at = new Date().toISOString()) => completeBackfill.run({ code, at }),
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
