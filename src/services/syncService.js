const cron = require('node-cron');
const pLimit = require('p-limit');
const config = require('../config');
const logger = require('../logger');
const store = require('../db');
const provider = require('../providers/eastmoney');
const { shiftDate, nextDate } = require('../utils/market');

const state = {
  running: false,
  phase: 'idle',
  trigger: null,
  startedAt: null,
  finishedAt: null,
  latestTradeDate: null,
  sourceHost: null,
  progress: {
    total: 0,
    completed: 0,
    success: 0,
    failed: 0,
  },
  lastError: null,
};

let activePromise = null;
let scheduledTask = null;

function updateProgress(patch) {
  Object.assign(state.progress, patch);
}

function deriveBackfillStart(lastDate, latestTradeDate, initialLookbackDays, firstDate = null) {
  const targetStart = initialLookbackDays > 0
    ? shiftDate(latestTradeDate, -initialLookbackDays)
    : null;

  if (targetStart && (!firstDate || firstDate > targetStart)) {
    if (!lastDate) return targetStart;
    if (lastDate < latestTradeDate) {
      const incrementalStart = nextDate(lastDate);
      return incrementalStart < targetStart ? incrementalStart : targetStart;
    }
    return targetStart;
  }

  if (!lastDate) return null;
  if (lastDate < latestTradeDate) return nextDate(lastDate);
  return null;
}

const SECTOR_SYNC_TYPES = ['industry', 'concept', 'region'];
const NESTED_SECTOR_LIMIT = 18;
const NESTED_MEMBER_LIMIT = 100;

async function syncSectorMarket(tradeDate) {
  let sectorCount = 0;
  let memberCount = 0;
  let failures = 0;
  const typeResults = await Promise.all(SECTOR_SYNC_TYPES.map(async (type) => {
    try {
      const result = await provider.fetchSectorList(type, 1000);
      store.upsertSectors(type, tradeDate, result.items);
      let sectors = result.items;
      if (type === 'industry') sectors = sectors.filter((sector) => !/[ⅡⅢ]$/.test(sector.name));
      const selected = sectors
        .slice()
        .sort((a, b) => Number(b.marketCap || 0) - Number(a.marketCap || 0))
        .slice(0, NESTED_SECTOR_LIMIT);
      return { type, sectors: result.items, selected };
    } catch (error) {
      failures += 1;
      logger.warn('Sector snapshot sync failed', { type, message: error.message });
      return { type, sectors: [], selected: [] };
    }
  }));

  const jobs = typeResults.flatMap((result) => result.selected.map((sector) => ({ type: result.type, sector })));
  const limiter = pLimit(Math.max(2, Math.min(4, config.syncConcurrency)));
  await Promise.all(jobs.map(({ type, sector }) => limiter(async () => {
    try {
      const members = await provider.fetchSectorMembers(sector.code, NESTED_MEMBER_LIMIT);
      store.upsertSectorMembers(sector.code, members);
      memberCount += members.length;
    } catch (error) {
      failures += 1;
      logger.warn('Sector members sync failed', { type, code: sector.code, name: sector.name, message: error.message });
    }
  })));

  sectorCount = typeResults.reduce((sum, result) => sum + result.sectors.length, 0);
  return { sectorCount, memberCount, failures };
}

async function runSync(trigger = 'manual', options = {}) {
  if (activePromise) {
    return { accepted: false, reason: 'sync-already-running', status: getStatus() };
  }

  activePromise = (async () => {
    Object.assign(state, {
      running: true,
      phase: 'starting',
      trigger,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      latestTradeDate: null,
      sourceHost: null,
      lastError: null,
      progress: { total: 0, completed: 0, success: 0, failed: 0 },
    });

    let runId = null;
    const startedAt = Date.now();
    let latestTradeDate = null;
    let snapshot = null;
    let failed = 0;
    let succeeded = 0;
    let snapshotBars = 0;

    try {
      runId = store.createSyncRun(trigger);
      state.phase = 'fetching-market';
      snapshot = await provider.fetchMarketSnapshot();
      latestTradeDate = snapshot.tradeDate;
      state.latestTradeDate = latestTradeDate;
      state.sourceHost = snapshot.sourceHost;
      logger.info('Market snapshot downloaded', {
        tradeDate: latestTradeDate,
        totalRows: snapshot.totalRows,
        mainBoardStocks: snapshot.stocks.length,
        bars: snapshot.bars.length,
        sourceHost: snapshot.sourceHost,
      });

      state.phase = 'saving-universe';
      const seenAt = new Date().toISOString();
      store.upsertStocks(snapshot.stocks, seenAt);

      const coverage = store.getCoverage();
      const coverageByCode = new Map(coverage.map((row) => [row.code, row]));
      const backfillPlan = [];
      for (const stock of snapshot.stocks) {
        const coverageRow = coverageByCode.get(stock.code);
        const backfillFrom = deriveBackfillStart(
          coverageRow && coverageRow.lastDate,
          latestTradeDate,
          config.initialLookbackDays,
          coverageRow && coverageRow.firstDate
        );
        if (backfillFrom) {
          backfillPlan.push({ code: stock.code, backfillFrom });
        }
      }
      store.queueBackfills(backfillPlan, seenAt);
      if (options.historyFrom) {
        const queued = store.queueFullHistory(options.historyFrom, seenAt);
        logger.info('Full history backfill queued', {
          from: options.historyFrom,
          stocksQueued: queued,
        });
      }

      state.phase = 'saving-snapshot';
      snapshotBars = store.upsertBars(snapshot.bars, new Date().toISOString(), 'eastmoney-clist');

      const jobs = store.getBackfillQueue();
      updateProgress({ total: jobs.length, completed: 0, success: 0, failed: 0 });
      state.phase = jobs.length ? 'backfilling-history' : 'finalizing';

      if (jobs.length) {
        const limit = pLimit(config.syncConcurrency);
        let lastLogAt = 0;

        await Promise.all(jobs.map((job) => limit(async () => {
          try {
            const result = await provider.fetchStockHistory(job.code, job.backfillFrom, latestTradeDate);
            if (!result.bars.length && job.backfillFrom !== latestTradeDate) {
              throw new Error('history source returned no klines');
            }
            if (result.bars.length) {
              store.upsertBars(result.bars, new Date().toISOString(), 'eastmoney-kline');
            }
            store.completeBackfill(job.code);
            succeeded += 1;
          } catch (error) {
            failed += 1;
            store.failBackfill(job.code, error.message);
            logger.warn('Stock history backfill failed', {
              code: job.code,
              name: job.name,
              from: job.backfillFrom,
              to: latestTradeDate,
              message: error.message,
            });
          } finally {
            updateProgress({
              completed: succeeded + failed,
              success: succeeded,
              failed,
            });
            const now = Date.now();
            if (now - lastLogAt > 5000) {
              lastLogAt = now;
              logger.info('Backfill progress', {
                completed: state.progress.completed,
                total: state.progress.total,
                failed: state.progress.failed,
              });
            }
          }
        })));
      }

      if (jobs.length) {
        store.optimize();
      }

      state.phase = 'syncing-sectors';
      const sectorSync = await syncSectorMarket(latestTradeDate);
      state.phase = 'finalizing';
      const totalFailures = failed + sectorSync.failures;
      const status = totalFailures > 0 ? 'partial' : 'success';
      const elapsedMs = Date.now() - startedAt;
      const details = {
        elapsedMs,
        sourceHost: snapshot.sourceHost,
        mainBoardStocks: snapshot.stocks.length,
        snapshotBars,
        historySuccess: succeeded,
        historyFailed: failed,
        historyFrom: options.historyFrom || null,
        sectorCount: sectorSync.sectorCount,
        sectorMemberCount: sectorSync.memberCount,
        sectorFailures: sectorSync.failures,
      };
      store.finishSyncRun({
        id: runId,
        status,
        finishedAt: new Date().toISOString(),
        latestTradeDate,
        stockCount: snapshot.stocks.length,
        barCount: snapshotBars,
        message: totalFailures > 0 ? `${totalFailures} sync operations failed` : 'sync completed',
        details,
      });

      Object.assign(state, {
        phase: status,
        finishedAt: new Date().toISOString(),
        lastError: totalFailures > 0 ? `${totalFailures} sync operations failed` : null,
      });
      logger.info('Daily sync completed', { status, ...details });

      return { accepted: true, status: getStatus() };
    } catch (error) {
      state.phase = 'failed';
      state.lastError = error.message;
      state.finishedAt = new Date().toISOString();
      if (runId) {
        try {
          store.failSyncRun(runId, error.message, state.finishedAt, {
            elapsedMs: Date.now() - startedAt,
            latestTradeDate,
            sourceHost: state.sourceHost,
            progress: state.progress,
          });
        } catch (recordError) {
          logger.error('Failed to record sync failure', { message: recordError.message });
        }
      }
      logger.error('Daily sync failed', { message: error.message, stack: error.stack });
      return { accepted: false, reason: 'sync-failed', error: error.message, status: getStatus() };
    } finally {
      state.running = false;
      activePromise = null;
    }
  })();

  return activePromise;
}

function getStatus() {
  return {
    running: state.running,
    phase: state.phase,
    trigger: state.trigger,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
    latestTradeDate: state.latestTradeDate,
    sourceHost: state.sourceHost,
    progress: { ...state.progress },
    lastError: state.lastError,
    database: store.getSyncStats(),
    recentRuns: store.getRecentSyncRuns(5),
  };
}

function startScheduler() {
  if (scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule(
    config.syncCron,
    () => {
      logger.info('Scheduled sync started', { cron: config.syncCron, timezone: config.timezone });
      runSync('schedule');
    },
    { timezone: config.timezone }
  );

  if (config.syncOnStartup) {
    setTimeout(() => {
      logger.info('Startup sync started');
      runSync('startup');
    }, 250);
  }

  return scheduledTask;
}

function stopScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}

function runFullHistory(fromDate) {
  if (activePromise) {
    return { accepted: false, reason: 'sync-already-running', status: getStatus() };
  }
  const completion = runSync('history-backfill', { historyFrom: fromDate });
  return {
    accepted: true,
    fromDate,
    status: getStatus(),
    completion,
  };
}

module.exports = {
  runSync,
  runFullHistory,
  getStatus,
  startScheduler,
  stopScheduler,
  _deriveBackfillStart: deriveBackfillStart,
};
