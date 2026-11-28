import type {
  BarsResponse,
  OverviewResponse,
  SnapshotResponse,
  SyncStatus,
} from './types';

const API_BASE = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const TIMEOUT_MS = 12000;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(init.headers || {}),
        },
      });
      if (!response.ok) {
        let message = `请求失败 (${response.status})`;
        try {
          const body = await response.json();
          message = body.error || body.message || message;
        } catch {
          // Ignore non-JSON error bodies.
        }
        throw new ApiError(message, response.status);
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      const retryable = !(error instanceof ApiError) || error.status >= 500;
      if (attempt >= retries || !retryable) break;
      await new Promise((resolve) => window.setTimeout(resolve, 250 * (attempt + 1)));
    } finally {
      window.clearTimeout(timer);
    }
  }

  if (lastError instanceof DOMException && lastError.name === 'AbortError') {
    throw new ApiError('请求超时，请检查后端服务');
  }
  throw lastError instanceof Error ? lastError : new ApiError('网络请求失败');
}

const queryString = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const api = {
  getOverview(date?: string) {
    return request<OverviewResponse>(`/api/market/overview${queryString({ date })}`);
  },

  getSnapshot(params: {
    date?: string;
    page: number;
    pageSize: number;
    search?: string;
    sortBy?: string;
    order?: 'asc' | 'desc';
  }) {
    return request<SnapshotResponse>(`/api/market/snapshot${queryString(params)}`, {}, 1);
  },

  getBars(code: string, params: { from?: string; to?: string; limit?: number } = {}) {
    return request<BarsResponse>(`/api/stocks/${encodeURIComponent(code)}/bars${queryString(params)}`);
  },

  getSyncStatus() {
    return request<SyncStatus>('/api/sync/status', {}, 0);
  },

  triggerSync() {
    return request<{ accepted: boolean; status: SyncStatus }>('/api/sync/trigger', {
      method: 'POST',
    }, 0);
  },
};
