import { fallbackHistory, fallbackOverview, fallbackSync } from "./fallback";
import type { DashboardData, MarketCenterData, MarketHistoryPoint, MarketOverview, MarketSector, NestedSector, NestedSectorResponse, SectorResponse, SectorType, StockResearchResponse, SyncStatus } from "./types";

const backendUrl = (process.env.BACKEND_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

export async function backendGet<T>(path: string, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${backendUrl}${path}`, {
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Backend responded with ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

let dashboardCache: { expiresAt: number; data: DashboardData } | null = null;
let dashboardRequest: Promise<DashboardData> | null = null;

async function fetchDashboardData(): Promise<DashboardData> {
  const [overviewResult, historyResult, syncResult] = await Promise.allSettled([
    backendGet<MarketOverview>("/api/market/overview"),
    backendGet<{ items: MarketHistoryPoint[] }>("/api/market/history?limit=60"),
    backendGet<SyncStatus>("/api/sync/status"),
  ]);

  const backendOnline = overviewResult.status === "fulfilled";
  return {
    overview: overviewResult.status === "fulfilled" ? overviewResult.value : fallbackOverview,
    history: historyResult.status === "fulfilled" ? historyResult.value.items : fallbackHistory,
    sync: syncResult.status === "fulfilled" ? syncResult.value : fallbackSync,
    backendOnline,
  };
}

export async function loadDashboardData(): Promise<DashboardData> {
  if (dashboardCache && dashboardCache.expiresAt > Date.now()) return dashboardCache.data;
  if (dashboardRequest) return dashboardRequest;
  dashboardRequest = fetchDashboardData()
    .then((data) => {
      dashboardCache = { data, expiresAt: Date.now() + 15000 };
      return data;
    })
    .finally(() => {
      dashboardRequest = null;
    });
  return dashboardRequest;
}


async function loadSector(type: SectorType): Promise<MarketSector[]> {
  const result = await backendGet<SectorResponse>(`/api/market/sectors?type=${type}`);
  return result.items;
}

export async function loadNestedSectors(type: SectorType, sectorLimit = 16, memberLimit = 12): Promise<NestedSector[]> {
  const result = await backendGet<NestedSectorResponse>(`/api/market/sectors/nested?type=${type}&sectorLimit=${sectorLimit}&memberLimit=${memberLimit}`, 60000);
  return result.items;
}

export async function loadMarketCenterData(): Promise<MarketCenterData> {
  const [overview, industry, concept, region] = await Promise.all([
    backendGet<MarketOverview>("/api/market/overview"),
    loadSector("industry"),
    loadSector("concept"),
    loadSector("region"),
  ]);
  return { overview, sectors: { industry, concept, region } };
}

export async function loadSectorHeatmapData(): Promise<Record<SectorType, MarketSector[]>> {
  const [industry, concept, region] = await Promise.all([
    loadSector("industry"),
    loadSector("concept"),
    loadSector("region"),
  ]);
  return { industry, concept, region };
}

export async function loadStockResearch(code: string): Promise<StockResearchResponse> {
  return backendGet<StockResearchResponse>(`/api/stocks/${code}/research`);
}
