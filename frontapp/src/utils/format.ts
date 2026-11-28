export const compactNumber = (value: number | null | undefined): string => {
  if (value == null || !Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${(value / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(value / 1e4).toFixed(2)}万`;
  return value.toFixed(0);
};

export const price = (value: number | null | undefined): string =>
  value == null || !Number.isFinite(value) ? '-' : value.toFixed(2);

export const pct = (value: number | null | undefined): string => {
  if (value == null || !Number.isFinite(value)) return '-';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
};

export const changeClass = (value: number | null | undefined): string => {
  if (value == null || value === 0) return 'flat';
  return value > 0 ? 'rise' : 'fall';
};

export const formatTime = (value: string | null | undefined): string => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
};

export const phaseLabel = (phase: string): string => {
  const labels: Record<string, string> = {
    idle: '待命',
    starting: '准备中',
    'fetching-latest-date': '获取交易日',
    'fetching-market': '拉取全市场行情',
    'saving-universe': '更新股票列表',
    'saving-snapshot': '写入当日快照',
    'backfilling-history': '补齐历史数据',
    finalizing: '整理数据',
    success: '同步完成',
    partial: '部分完成',
    failed: '同步失败',
  };
  return labels[phase] || phase;
};
