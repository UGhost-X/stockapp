export interface BarRow {
  code?: string;
  name?: string;
  exchange?: string;
  tradeDate: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  preClose: number | null;
  changeAmount: number | null;
  pctChange: number | null;
  volume: number | null;
  amount: number | null;
  amplitude: number | null;
  turnover: number | null;
  pe: number | null;
  pb: number | null;
  marketCap: number | null;
  floatMarketCap: number | null;
}

export interface MarketSummary {
  stockCount: number;
  upCount: number;
  downCount: number;
  flatCount: number;
  amount: number;
  volume: number;
}

export interface RankingRow extends BarRow {
  code: string;
  name: string;
  exchange: string;
}

export interface RecentSyncRun {
  id: number;
  status: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  latestTradeDate: string | null;
  stockCount: number;
  barCount: number;
  message: string | null;
  details: Record<string, unknown> | null;
}

export interface SyncStatus {
  running: boolean;
  phase: string;
  trigger: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  latestTradeDate: string | null;
  sourceHost: string | null;
  progress: {
    total: number;
    completed: number;
    success: number;
    failed: number;
  };
  lastError: string | null;
  database: {
    count: number;
    active: number;
    pendingBackfills: number;
    bars: {
      count: number;
      firstDate: string | null;
      latestDate: string | null;
      tradingDays: number;
    };
  };
  recentRuns: RecentSyncRun[];
}

export interface OverviewResponse {
  date: string | null;
  summary: MarketSummary;
  gainers: RankingRow[];
  losers: RankingRow[];
  active: RankingRow[];
  sync: SyncStatus;
}

export interface SnapshotResponse {
  date: string | null;
  page: number;
  pageSize: number;
  total: number;
  items: RankingRow[];
}

export interface StockInfo {
  code: string;
  name: string;
  exchange: string;
  secid: string;
  firstTradeDate: string | null;
  lastTradeDate: string | null;
  barCount: number;
}

export interface BarsResponse {
  stock: StockInfo;
  items: BarRow[];
}
