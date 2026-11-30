import fallbackData from "./fallback-data.json";
import type { MarketHistoryPoint, MarketOverview, SyncStatus } from "./types";

type FallbackPayload = {
  overview: MarketOverview;
  history: MarketHistoryPoint[];
  sync: SyncStatus;
  generatedAt: string;
};

const data = fallbackData as unknown as FallbackPayload;

export const fallbackOverview = data.overview;
export const fallbackHistory = data.history;
export const fallbackSync = data.sync;
export const fallbackGeneratedAt = data.generatedAt;
