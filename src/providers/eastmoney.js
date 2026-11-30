const config = require('../config');
const logger = require('../logger');
const pLimit = require('p-limit');
const {
  isMainBoardCode,
  exchangeForCode,
  secidForCode,
  parseNumber,
} = require('../utils/market');

const SNAPSHOT_PAGE_SIZE = 100;
const SNAPSHOT_FIELDS = 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23,f24,f25,f22,f11,f62,f128,f136,f115,f152,f297';

const HISTORY_FIELDS = 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61';

function eastmoneyDate(dateText) {
  return String(dateText || '').replace(/-/g, '');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function snapshotPath(page) {
  return `/api/qt/clist/get?${[
    `pn=${page}`,
    `pz=${SNAPSHOT_PAGE_SIZE}`,
    'po=1',
    'np=1',
    'fltt=2',
    'invt=0',
    'dect=1',
    'fid=f3',
    'fs=m:0+t:6,m:0+t:80,m:1+t:2',
    `fields=${SNAPSHOT_FIELDS}`,
  ].join('&')}`;
}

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
    if (!resolvedTradeDate && /^\d{8}$/.test(String(item.f297 || ''))) {
      const rawDate = String(item.f297);
      resolvedTradeDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
    }

    const code = String(item.f12 || '');
    if (!isMainBoardCode(code)) continue;

    const name = String(item.f14 || code).trim();
    const exchange = exchangeForCode(code);
    const close = parseNumber(item.f2);
    if (close === 0) continue;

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
  let resolvedTradeDate = tradeDate || null;
  if (!resolvedTradeDate) {
    try {
      resolvedTradeDate = await fetchLatestTradeDate();
    } catch (error) {
      logger.warn('Could not resolve latest trade date before snapshot', {
        message: error.message,
      });
    }
  }

  const firstPage = await fetchFromHosts(
    config.snapshotHosts,
    snapshotPath(1),
    assertApiResponse
  );
  const firstDiff = firstPage.json.data.diff;
  if (!Array.isArray(firstDiff)) {
    throw new Error('Eastmoney snapshot has no diff array');
  }

  const reportedTotal = Number(firstPage.json.data.total);
  const totalRows = Math.min(
    Number.isFinite(reportedTotal) && reportedTotal > 0 ? reportedTotal : firstDiff.length,
    config.maxSnapshotRows
  );
  const pageCount = Math.ceil(totalRows / SNAPSHOT_PAGE_SIZE);
  const pages = [firstPage.json];

  if (pageCount > 1) {
    const limit = pLimit(config.syncConcurrency);
    const remainingPages = await Promise.all(
      Array.from({ length: pageCount - 1 }, (_, index) => index + 2).map((page) =>
        limit(async () => {
          const result = await fetchFromHosts(
            config.snapshotHosts,
            snapshotPath(page),
            assertApiResponse
          );
          if (!Array.isArray(result.json.data.diff)) {
            throw new Error(`Eastmoney snapshot page ${page} has no diff array`);
          }
          return result.json;
        })
      )
    );
    pages.push(...remainingPages);
  }

  const combined = {
    rc: 0,
    data: {
      total: totalRows,
      diff: pages.flatMap((page) => page.data.diff),
    },
  };

  return {
    ...parseSnapshot(combined, resolvedTradeDate),
    sourceHost: firstPage.host,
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
    `end=${encodeURIComponent(eastmoneyDate(toDate))}`,
    `beg=${encodeURIComponent(eastmoneyDate(fromDate))}`,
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


const SECTOR_FIELDS = 'f12,f14,f2,f3,f8,f20,f104,f105,f128,f136,f140,f141';
const SECTOR_FS = {
  industry: 'm:90+t:2',
  concept: 'm:90+t:3',
  region: 'm:90+t:1',
};

function sectorTypeForCode(code) {
  if (!/^BK\d+$/.test(String(code || ''))) return null;
  return 'industry';
}

async function fetchSectorList(type = 'industry', limit = 1000) {
  const fs = SECTOR_FS[type];
  if (!fs) throw new Error(`Unsupported sector type: ${type}`);
  const maxRows = Math.max(20, Math.min(2000, Number(limit) || 1000));
  const pageSize = 100;
  const buildPath = (page) => `/api/qt/clist/get?pn=${page}&pz=${pageSize}&po=1&np=1&fltt=2&invt=2&fid=f20&fs=${fs}&fields=${SECTOR_FIELDS}`;
  const first = await fetchFromHosts(config.snapshotHosts, buildPath(1), assertApiResponse);
  const total = Math.min(maxRows, Number(first.json.data.total) || pageSize);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pages = [first];
  if (pageCount > 1) {
    const limiter = pLimit(3);
    const remaining = await Promise.all(
      Array.from({ length: pageCount - 1 }, (_, index) => index + 2).map((page) =>
        limiter(async () => fetchFromHosts(config.snapshotHosts, buildPath(page), assertApiResponse))
      )
    );
    pages.push(...remaining);
  }
  const rows = pages.flatMap((page) => Array.isArray(page.json.data.diff) ? page.json.data.diff : []).slice(0, total);
  return {
    type,
    total,
    sourceHost: first.host,
    items: rows.map((row) => ({
      code: String(row.f12 || ''),
      name: String(row.f14 || row.f12 || ''),
      type,
      indexValue: parseNumber(row.f2),
      pctChange: parseNumber(row.f3),
      turnover: parseNumber(row.f8),
      marketCap: parseNumber(row.f20),
      upCount: parseNumber(row.f104),
      downCount: parseNumber(row.f105),
      leaderName: row.f128 ? String(row.f128) : null,
      leaderCode: row.f140 ? String(row.f140) : null,
      leaderPct: parseNumber(row.f136),
    })).filter((row) => row.code && row.name),
  };
}

async function fetchSectorMembers(code, limit = 300) {
  if (!/^BK\d+$/.test(String(code || ''))) throw new Error('Invalid sector code');
  const maxRows = Math.max(10, Math.min(1000, Number(limit) || 300));
  const pageSize = 100;
  const fields = 'f12,f14,f2,f3,f4,f5,f6,f8,f9,f20,f100';
  const buildPath = (page) => `/api/qt/clist/get?pn=${page}&pz=${pageSize}&po=1&np=1&fltt=2&invt=2&fid=f6&fs=b:${code}&fields=${fields}`;
  const first = await fetchFromHosts(config.snapshotHosts, buildPath(1), assertApiResponse);
  const total = Math.min(maxRows, Number(first.json.data.total) || pageSize);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pages = [first];
  if (pageCount > 1) {
    const limiter = pLimit(3);
    const remaining = await Promise.all(
      Array.from({ length: pageCount - 1 }, (_, index) => index + 2).map((page) =>
        limiter(async () => fetchFromHosts(config.snapshotHosts, buildPath(page), assertApiResponse))
      )
    );
    pages.push(...remaining);
  }
  return pages.flatMap((page) => Array.isArray(page.json.data.diff) ? page.json.data.diff : []).slice(0, total).map((row) => {
    const stockCode = String(row.f12 || '');
    return {
      code: stockCode,
      name: String(row.f14 || stockCode),
      exchange: exchangeForCode(stockCode),
      price: parseNumber(row.f2),
      pctChange: parseNumber(row.f3),
      changeAmount: parseNumber(row.f4),
      volume: parseNumber(row.f5),
      amount: parseNumber(row.f6),
      turnover: parseNumber(row.f8),
      pe: parseNumber(row.f9),
      marketCap: parseNumber(row.f20),
      industry: row.f100 ? String(row.f100) : null,
    };
  }).filter((row) => row.code && row.name);
}


function scaled(value) {
  const number = parseNumber(value);
  return number == null ? null : number / 100;
}

async function fetchStockOverview(code) {
  if (!isMainBoardCode(code) && !/^\d{6}$/.test(String(code || ''))) {
    throw new Error('Invalid stock code');
  }
  const secid = secidForCode(code);
  const fields = 'f43,f44,f45,f46,f47,f48,f49,f50,f51,f52,f57,f58,f59,f60,f71,f84,f85,f86,f92,f107,f116,f117,f127,f128,f129,f135,f136,f137,f138,f139,f140,f141,f142,f143,f144,f145,f146,f147,f148,f149,f152,f162,f167,f168,f169,f170,f171,f198,f199';
  const path = `/api/qt/stock/get?secid=${encodeURIComponent(secid)}&fields=${fields}`;
  const result = await fetchFromHosts(config.snapshotHosts, path, assertApiResponse);
  const row = result.json.data;
  return {
    code: String(row.f57 || code),
    name: String(row.f58 || code),
    exchange: exchangeForCode(code),
    secid,
    price: scaled(row.f43),
    high: scaled(row.f44),
    low: scaled(row.f45),
    open: scaled(row.f46),
    preClose: scaled(row.f60),
    volume: parseNumber(row.f47),
    amount: parseNumber(row.f48),
    turnover: scaled(row.f168),
    pe: scaled(row.f162),
    pb: scaled(row.f167),
    amplitude: scaled(row.f171),
    changeAmount: scaled(row.f169),
    pctChange: scaled(row.f170),
    marketCap: parseNumber(row.f116),
    floatMarketCap: parseNumber(row.f117),
    industry: row.f127 ? String(row.f127) : null,
    region: row.f128 ? String(row.f128) : null,
    concepts: String(row.f129 || '').split(',').map((item) => item.trim()).filter(Boolean),
    boardCode: row.f198 ? String(row.f198) : null,
    mainNetInflow: parseNumber(row.f137),
    sourceHost: result.host,
  };
}

async function fetchStockIntraday(code, days = 1) {
  const secid = secidForCode(code);
  const nDays = Math.max(1, Math.min(5, Number(days) || 1));
  const fields1 = 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13';
  const fields2 = 'f51,f52,f53,f54,f55,f56,f57,f58';
  const path = `/api/qt/stock/trends2/get?secid=${encodeURIComponent(secid)}&fields1=${fields1}&fields2=${fields2}&iscr=0&ndays=${nDays}`;
  const result = await fetchFromHosts(config.historyHosts, path, assertApiResponse);
  const trends = Array.isArray(result.json.data.trends) ? result.json.data.trends : [];
  const items = trends.map((line) => {
    const fields = String(line).split(',');
    if (fields.length < 8) return null;
    const stamp = fields[0];
    return {
      code,
      tradeDate: stamp.slice(0, 10),
      minute: stamp.slice(11, 16),
      open: parseNumber(fields[1]),
      price: parseNumber(fields[2]),
      high: parseNumber(fields[3]),
      low: parseNumber(fields[4]),
      volume: parseNumber(fields[5]),
      amount: parseNumber(fields[6]),
      average: parseNumber(fields[7]),
    };
  }).filter(Boolean);
  return { code, name: result.json.data.name || code, preClose: parseNumber(result.json.data.preClose), items, sourceHost: result.host };
}

async function fetchStockProfile(code) {
  const market = code.startsWith('6') ? 'SH' : 'SZ';
  const url = `https://emweb.securities.eastmoney.com/PC_HSF10/CompanySurvey/PageAjax?code=${market}${code}`;
  const json = await fetchJsonWithRetry(url);
  const basic = Array.isArray(json.jbzl) && json.jbzl.length ? json.jbzl[0] : {};
  const extra = Array.isArray(json.fxxg) && json.fxxg.length ? json.fxxg[0] : {};
  return {
    code,
    name: basic.SECURITY_NAME_ABBR || basic.STR_NAMEA || code,
    orgName: basic.ORG_NAME || null,
    industry: basic.EM2016 || null,
    csrcIndustry: basic.INDUSTRYCSRC1 || null,
    region: basic.PROVINCE || null,
    website: basic.ORG_WEB || null,
    email: basic.ORG_EMAIL || null,
    phone: basic.ORG_TEL || null,
    address: basic.ADDRESS || null,
    employees: parseNumber(basic.EMP_NUM),
    listingDate: extra.LISTING_DATE ? String(extra.LISTING_DATE).slice(0, 10) : null,
    profile: basic.ORG_PROFILE ? String(basic.ORG_PROFILE).trim() : null,
    businessScope: basic.BUSINESS_SCOPE ? String(basic.BUSINESS_SCOPE).trim() : null,
  };
}

async function fetchStockFinancials(code) {
  const market = code.startsWith('6') ? 'SH' : 'SZ';
  const url = `https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=${market}${code}`;
  const json = await fetchJsonWithRetry(url);
  const rows = Array.isArray(json.data) ? json.data : [];
  return rows.map((row) => ({
    code,
    reportDate: String(row.REPORT_DATE || '').slice(0, 10),
    reportName: row.REPORT_DATE_NAME ? String(row.REPORT_DATE_NAME) : null,
    eps: parseNumber(row.EPSJB),
    revenue: parseNumber(row.TOTALOPERATEREVE),
    netProfit: parseNumber(row.PARENTNETPROFIT),
    revenueYoY: parseNumber(row.TOTALOPERATEREVETZ),
    profitYoY: parseNumber(row.PARENTNETPROFITTZ),
    roe: parseNumber(row.ROEJQ),
    grossMargin: parseNumber(row.XSMLL),
    debtRatio: parseNumber(row.ZCFZL),
  })).filter((row) => row.reportDate);
}

async function fetchStockAnnouncements(code, limit = 20) {
  const pageSize = Math.max(1, Math.min(100, Number(limit) || 20));
  const url = `https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=${pageSize}&page_index=1&ann_type=A&client_source=web&stock_list=${code}`;
  const json = await fetchJsonWithRetry(url);
  const list = json && json.data && Array.isArray(json.data.list) ? json.data.list : [];
  return list.map((item) => ({
    id: String(item.art_code || ''),
    code,
    noticeDate: String(item.notice_date || '').slice(0, 10),
    title: item.title_ch || item.title || '',
    column: item.columns && item.columns[0] ? item.columns[0].column_name : null,
    url: item.art_code ? `https://data.eastmoney.com/notices/detail/${code}/${item.art_code}.html` : null,
  })).filter((item) => item.id && item.title);
}

module.exports = {
  fetchMarketSnapshot,
  fetchLatestTradeDate,
  fetchStockHistory,
  fetchSectorList,
  fetchSectorMembers,
  sectorTypeForCode,
  fetchStockOverview,
  fetchStockIntraday,
  fetchStockProfile,
  fetchStockFinancials,
  fetchStockAnnouncements,
  parseSnapshot,
  parseKlines,
  _eastmoneyDate: eastmoneyDate,
};
