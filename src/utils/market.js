const MAIN_BOARD_PATTERN = /^(600|601|603|605|000|001|002|003)\d{3}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isMainBoardCode = (code) => MAIN_BOARD_PATTERN.test(String(code || ''));

const exchangeForCode = (code) => (String(code).startsWith('6') ? 'SH' : 'SZ');

const secidForCode = (code) => `${exchangeForCode(code) === 'SH' ? '1' : '0'}.${code}`;

const parseNumber = (value) => {
  if (value == null || value === '' || value === '-') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const shiftDate = (dateText, days) => {
  const date = new Date(`${dateText}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const nextDate = (dateText) => shiftDate(dateText, 1);

const isValidDate = (value) => DATE_PATTERN.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));

const shanghaiToday = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

module.exports = {
  isMainBoardCode,
  exchangeForCode,
  secidForCode,
  parseNumber,
  shiftDate,
  nextDate,
  isValidDate,
  shanghaiToday,
};
