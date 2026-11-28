const config = require('../config');
const logger = require('../logger');
const {
  isMainBoardCode,
  exchangeForCode,
  secidForCode,
  parseNumber,
} = require('../utils/market');

const SNAPSHOT_QUERY = [
  'pn=1',
  'pz=12000',
  'po=1',
  'np=1',
  'fltt=2',
  'invt=0',
  'dect=1',
  'fid=f3',
  'fs=m:0+t:6,m:0+t:80,m:1+t:2',
  'fields=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23,f24,f25,f22,f11,f62,f128,f136,f115,f152,f297',
].join('&');

const HISTORY_FIELDS = 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeFetchError(error) {
  const code = error && error.cause && error.cause.code;
  const detail = code ? `${error.message} (${code})` : error.message;
  const wrapped = new Error(detail);
  wrapped.code = code || error.code;
  wrapped.cause = error;
  return wrapped;
}

async function fetchJsonOnce(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        Referer: 'https://quote.eastmoney.com/',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON response: ${text.slice(0, 120)}`);
    }
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(`request timed out after ${config.requestTimeoutMs}ms`);
      timeoutError.code = 'ETIMEDOUT';
      throw timeoutError;
    }
    throw normalizeFetchError(error);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithRetry(url) {
  let lastError;
  for (let attempt = 1; attempt <= config.requestRetries; attempt += 1) {
    try {
      return await fetchJsonOnce(url);
    } catch (error) {
      lastError = error;
      logger.warn('Eastmoney request failed', {
        attempt,
        retries: config.requestRetries,
        code: error.code,
        message: error.message,
      });
      if (attempt < config.requestRetries) {
        await sleep(250 * 2 ** (attempt - 1) + Math.floor(Math.random() * 150));
      }
    }
  }
  throw lastError;
}

async function fetchFromHosts(hosts, pathname, validate) {
  const errors = [];
  for (const host of hosts) {
    const url = `${host}${pathname}`;
    try {
      const json = await fetchJsonWithRetry(url);
      validate(json);
      logger.debug('Eastmoney source selected', { host, pathname: pathname.split('?')[0] });
      return { json, host };
    } catch (error) {
      errors.push(`${host}: ${error.message}`);
      logger.warn('Eastmoney source unavailable', { host, message: error.message });
    }
  }
  throw new Error(`All Eastmoney sources failed: ${errors.join(' | ')}`);
}

function assertApiResponse(json) {
  if (!json || json.rc !== 0) {
    throw new Error(`Eastmoney API error rc=${json && json.rc}`);
  }
  if (!json.data) {
    throw new Error('Eastmoney response has no data');
  }
}

function parseSnapshot(json, tradeDate) {
  assertApiResponse(json);
  if (!Array.isArray(json.data.diff)) {
    throw new Error('Eastmoney snapshot has no diff array');
  }

  const stocks = [];
  const bars = [];
  const seen = new Set();
  let resolvedTradeDate = tradeDate || null;

  for (const item of json.data.diff) {
    const code = String(item.f12 || '');
    if (!isMainBoardCode(code)) continue;

    if (!resolvedTradeDate && /^\d{8}$/.test(String(item.f297 || ''))) {
      const rawDate = String(item.f297);
      resolvedTradeDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
    }

    const name = String(item.f14 || code).trim();
    const exchange = exchangeForCode(code);
    const close = parseNumber(item.f2);

    if (!seen.has(code)) {
      seen.add(code);
      stocks.push({
        code,
        exchange,
        name,
        secid: secidForCode(code),
      });
    }

    if (close == null) continue;

    bars.push({
      code,
      tradeDate: resolvedTradeDate,
      open: parseNumber(item.f17),
      close,
      high: parseNumber(item.f15),
      low: parseNumber(item.f16),
      preClose: parseNumber(item.f18),
      changeAmount: parseNumber(item.f4),
      pctChange: parseNumber(item.f3),
      volume: parseNumber(item.f5),
      amount: parseNumber(item.f6),
      amplitude: parseNumber(item.f7),
      turnover: parseNumber(item.f8),
      pe: parseNumber(item.f9),
      pb: parseNumber(item.f23),
      marketCap: parseNumber(item.f20),
      floatMarketCap: parseNumber(item.f21),
    });
  }

  if (!resolvedTradeDate) {
    throw new Error('Eastmoney snapshot has no trade date field f297');
  }

  return { tradeDate: resolvedTradeDate, stocks, bars, totalRows: json.data.total || json.data.diff.length };
}

async function fetchMarketSnapshot(tradeDate) {
  const result = await fetchFromHosts(
    config.snapshotHosts,
    `/api/qt/clist/get?${SNAPSHOT_QUERY}`,
    assertApiResponse
  );
  return {
    ...parseSnapshot(result.json, tradeDate),
    sourceHost: result.host,
  };
}

async function fetchLatestTradeDate() {
  const result = await fetchFromHosts(
    config.historyHosts,
    '/api/qt/stock/kline/get?secid=1.000001&fields1=f1&fields2=f51&klt=101&fqt=1&end=20500101&lmt=1',
    assertApiResponse
  );
  const klines = result.json.data.klines;
  const latest = Array.isArray(klines) && klines.length ? String(klines[klines.length - 1]).slice(0, 10) : null;
  if (!latest) {
    throw new Error('Eastmoney returned no latest trade date');
  }
  return latest;
}

function parseKlines(json, code) {
  assertApiResponse(json);
  const klines = Array.isArray(json.data.klines) ? json.data.klines : [];
  return klines
    .map((line) => {
      const fields = String(line).split(',');
      if (fields.length < 11) return null;
      return {
        code,
        tradeDate: fields[0],
        open: parseNumber(fields[1]),
        close: parseNumber(fields[2]),
        high: parseNumber(fields[3]),
        low: parseNumber(fields[4]),
        volume: parseNumber(fields[5]),
        amount: parseNumber(fields[6]),
        amplitude: parseNumber(fields[7]),
        pctChange: parseNumber(fields[8]),
        changeAmount: parseNumber(fields[9]),
        turnover: parseNumber(fields[10]),
        preClose: null,
        pe: null,
        pb: null,
        marketCap: null,
        floatMarketCap: null,
      };
    })
    .filter(Boolean);
}

async function fetchStockHistory(code, fromDate, toDate) {
  const secid = secidForCode(code);
  const query = [
    `secid=${encodeURIComponent(secid)}`,
    'fields1=f1,f3,f6',
    `fields2=${HISTORY_FIELDS}`,
    'klt=101',
    'fqt=1',
    `end=${encodeURIComponent(toDate)}`,
    `beg=${encodeURIComponent(fromDate)}`,
    'lmt=10000',
  ].join('&');

  const result = await fetchFromHosts(
    config.historyHosts,
    `/api/qt/stock/kline/get?${query}`,
    assertApiResponse
  );

  return {
    bars: parseKlines(result.json, code),
    sourceHost: result.host,
  };
}

module.exports = {
  fetchMarketSnapshot,
  fetchLatestTradeDate,
  fetchStockHistory,
  parseSnapshot,
  parseKlines,
};
