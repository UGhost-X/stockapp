const config = require('../config');
const logger = require('../logger');
const store = require('../db');
const syncService = require('../services/syncService');
const { isValidDate } = require('../utils/market');

function readArg(name, fallback) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);

  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

async function main() {
  const fromDate = readArg('from', config.historyStartDate);
  if (!isValidDate(fromDate)) {
    throw new Error(`Invalid --from date: ${fromDate}. Expected YYYY-MM-DD`);
  }

  const stats = store.getSyncStats();
  if (!stats.active) {
    throw new Error('Stock universe is empty. Start the service once so it can sync the stock list first.');
  }

  logger.info('Starting full history backfill', {
    fromDate,
    activeStocks: stats.active,
    existingBars: stats.bars.count,
  });

  const result = syncService.runFullHistory(fromDate);
  if (!result.accepted) {
    throw new Error(`Cannot start backfill: ${result.reason}`);
  }

  const finished = await result.completion;
  const status = syncService.getStatus();
  store.optimize();

  logger.info('Full history backfill finished', {
    fromDate,
    accepted: finished.accepted,
    phase: status.phase,
    completed: status.progress.completed,
    success: status.progress.success,
    failed: status.progress.failed,
    bars: status.database.bars.count,
    firstDate: status.database.bars.firstDate,
    latestDate: status.database.bars.latestDate,
  });

  if (!finished.accepted || status.phase === 'failed') {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    logger.error('Full history backfill command failed', {
      message: error.message,
      stack: error.stack,
    });
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      store.close();
    } catch {
      // The store may already be closed after a fatal initialization error.
    }
  });
