const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const rootDir = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(rootDir, '.env') });

const readInt = (name, fallback) => {
  const value = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(value) ? value : fallback;
};

const readBool = (name, fallback) => {
  const value = process.env[name];
  if (value == null) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const readList = (name, fallback) => {
  const value = process.env[name];
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean);
};

const resolveFromRoot = (value) =>
  path.isAbsolute(value) ? value : path.resolve(rootDir, value);

const dbPath = resolveFromRoot(process.env.SQLITE_PATH || 'data/stock.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(path.join(rootDir, 'logs'), { recursive: true });

module.exports = {
  rootDir,
  env: process.env.NODE_ENV || 'development',
  port: readInt('PORT', 3000),
  dbPath,
  syncOnStartup: readBool('SYNC_ON_STARTUP', true),
  syncCron: process.env.SYNC_CRON || '35 16 * * 1-5',
  timezone: process.env.SYNC_TIMEZONE || 'Asia/Shanghai',
  initialLookbackDays: Math.max(0, readInt('INITIAL_LOOKBACK_DAYS', 0)),
  historyStartDate: process.env.HISTORY_START_DATE || '1990-01-01',
  syncConcurrency: Math.max(1, readInt('SYNC_CONCURRENCY', 3)),
  requestTimeoutMs: Math.max(1000, readInt('REQUEST_TIMEOUT_MS', 15000)),
  requestRetries: Math.max(1, readInt('REQUEST_RETRIES', 2)),
  maxSnapshotRows: Math.max(1000, readInt('MAX_SNAPSHOT_ROWS', 20000)),
  snapshotHosts: readList('EASTMONEY_SNAPSHOT_HOSTS', [
    'https://push2.eastmoney.com',
    'https://push2test.eastmoney.com',
  ]),
  historyHosts: readList('EASTMONEY_HISTORY_HOSTS', [
    'https://push2his.eastmoney.com',
  ]),
  frontendDist: path.resolve(rootDir, '..', 'stockfrontend', 'frontapp', 'dist'),
  apiCacheSeconds: Math.max(0, readInt('API_CACHE_SECONDS', 5)),
};
