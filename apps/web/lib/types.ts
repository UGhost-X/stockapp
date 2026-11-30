export type Exchange = "SH" | "SZ";
export type RankKey = "gainers" | "losers" | "active";
export type SortKey = "code" | "name" | "close" | "pctChange" | "amount" | "turnover";

export interface StockQuote {
  code: string;
  name: string;
  exchange: Exchange;
  tradeDate: string;
  close: number;
  pctChange: number;
  changeAmount: number;
  volume: number;
  amount: number;
  turnover: number;
  marketCap: number;
}

export interface SnapshotStock extends StockQuote {
  open: number;
  high: number;
  low: number;
  preClose: number;
  amplitude: number;
  pe: number | null;
  pb: number | null;
  floatMarketCap: number;
}

export interface MarketSummary {
  stockCount: number;
  upCount: number;
  downCount: number;
  flatCount: number;
  amount: number;
  volume: number;
}

export interface MarketOverview {
  date: string | null;
  summary: MarketSummary;
  gainers: StockQuote[];
  losers: StockQuote[];
  active: StockQuote[];
}

export interface MarketHistoryPoint {
  tradeDate: string;
  stockCount: number;
  upCount: number;
  downCount: number;
  flatCount: number;
  amount: number;
  averagePctChange: number;
  upRatio: number;
  downRatio: number;
  flatRatio: number;
}

export interface SyncRun {
  id: number;
  status: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  latestTradeDate: string | null;
  stockCount: number;
  barCount: number;
  message: string | null;
}

export interface SyncStatus {
  running: boolean;
  phase: string;
  trigger: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  latestTradeDate: string | null;
  sourceHost: string | null;
  lastError: string | null;
  progress: {
    total: number;
    completed: number;
    success: number;
    failed: number;
  };
  database: {
    count: number;
    active: number;
    bars: {
      count: number;
      firstDate: string | null;
      latestDate: string | null;
      tradingDays: number;
    };
    pendingBackfills: number;
    fullHistoryPending: number;
    historyComplete: number;
  };
  recentRuns: SyncRun[];
}

export interface SnapshotResponse {
  date: string | null;
  page: number;
  pageSize: number;
  total: number;
  items: SnapshotStock[];
}

export interface Bar {
  tradeDate: string;
  open: number;
  close: number;
  high: number;
  low: number;
  preClose: number;
  changeAmount: number;
  pctChange: number;
  volume: number;
  amount: number;
  amplitude: number;
  turnover: number;
  pe: number | null;
  pb: number | null;
  marketCap: number;
  floatMarketCap: number;
}

export interface BarsResponse {
  stock: {
    code: string;
    name: string;
    exchange: Exchange;
    secid: string;
    firstTradeDate: string;
    lastTradeDate: string;
    barCount: number;
  };
  items: Bar[];
}

export interface DashboardData {
  overview: MarketOverview;
  history: MarketHistoryPoint[];
  sync: SyncStatus | null;
  backendOnline: boolean;
}


export type SectorType = "industry" | "concept" | "region";

export interface MarketSector {
  code: string;
  name: string;
  type: SectorType;
  indexValue: number | null;
  pctChange: number | null;
  turnover: number | null;
  marketCap: number | null;
  upCount: number;
  downCount: number;
  leaderCode: string | null;
  leaderName: string | null;
  leaderPct: number | null;
  fetchedAt: string;
}

export interface SectorResponse {
  date: string | null;
  type: SectorType;
  items: MarketSector[];
}

export interface SectorMember {
  code: string;
  name: string;
  exchange: Exchange;
  price: number;
  pctChange: number;
  changeAmount: number;
  volume: number;
  amount: number;
  turnover: number;
  pe: number | null;
  marketCap: number;
  industry: string | null;
}

export interface SectorMembersResponse {
  sector: MarketSector;
  items: SectorMember[];
}

export interface StockOverview {
  code: string;
  tradeDate: string;
  name: string;
  exchange: Exchange;
  secid: string;
  price: number;
  high: number;
  low: number;
  open: number;
  preClose: number;
  volume: number;
  amount: number;
  turnover: number;
  pe: number | null;
  pb: number | null;
  amplitude: number;
  changeAmount: number;
  pctChange: number;
  marketCap: number;
  floatMarketCap: number;
  industry: string | null;
  region: string | null;
  concepts: string[];
  boardCode: string | null;
  mainNetInflow: number | null;
  fetchedAt: string;
}

export interface IntradayBar {
  code: string;
  tradeDate: string;
  minute: string;
  open: number;
  price: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  average: number;
}

export interface IntradayResponse {
  code: string;
  name: string | null;
  preClose: number | null;
  tradeDate: string;
  items: IntradayBar[];
}

export interface CompanyProfile {
  code: string;
  name: string;
  orgName: string | null;
  industry: string | null;
  csrcIndustry: string | null;
  region: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  employees: number | null;
  listingDate: string | null;
  profile: string | null;
  businessScope: string | null;
}

export interface FinancialReport {
  code: string;
  reportDate: string;
  reportName: string | null;
  eps: number | null;
  revenue: number | null;
  netProfit: number | null;
  revenueYoY: number | null;
  profitYoY: number | null;
  roe: number | null;
  grossMargin: number | null;
  debtRatio: number | null;
}

export interface Announcement {
  id: string;
  code: string;
  noticeDate: string;
  title: string;
  column: string | null;
  url: string | null;
}

export interface ResearchStockInfo {
  code: string;
  name: string;
  exchange: Exchange;
  secid: string;
  firstTradeDate: string;
  lastTradeDate: string;
  barCount: number;
}

export interface StockResearchResponse {
  date: string;
  overview: StockOverview;
  stock: ResearchStockInfo;
  profile: CompanyProfile;
  financials: FinancialReport[];
  announcements: Announcement[];
  intraday: IntradayResponse;
  bars: Bar[];
}

export interface MarketCenterData {
  overview: MarketOverview;
  sectors: Record<SectorType, MarketSector[]>;
}


export interface NestedSector extends MarketSector {
  members: SectorMember[];
}

export interface NestedSectorResponse {
  date: string | null;
  type: SectorType;
  items: NestedSector[];
}
