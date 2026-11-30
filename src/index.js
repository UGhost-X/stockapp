const config = require('./config');
const logger = require('./logger');
const app = require('./app');
const store = require('./db');
const syncService = require('./services/syncService');

store.getSyncStats();

const server = app.listen(config.port, () => {
  logger.info('Stock API started', {
    port: config.port,
    dbPath: config.dbPath,
    syncOnStartup: config.syncOnStartup,
    cron: config.syncCron,
    timezone: config.timezone,
  });
});

syncService.startScheduler();

let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down', { signal });
  syncService.stopScheduler();
  server.close(() => {
    try {
      store.close();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (error) => {
  logger.error('Unhandled promise rejection', { message: error.message, stack: error.stack });
});
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { message: error.message, stack: error.stack });
  shutdown('uncaughtException');
});

module.exports = server;
