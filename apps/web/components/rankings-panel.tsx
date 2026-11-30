"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { formatAmount, formatPct, formatPrice } from "@/lib/format";
import type { MarketOverview, RankKey, SnapshotResponse, SnapshotStock, SortKey, StockQuote } from "@/lib/types";
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "./icons";

const pageSize = 12;
const rankLabels: Record<RankKey, string> = { gainers: "涨幅榜", losers: "跌幅榜", active: "成交额" };

interface RankingsPanelProps {
  overview: MarketOverview;
  query: string;
  onSelect: (stock: StockQuote) => void;
}

function defaultSort(rank: RankKey): SortKey {
  return rank === "active" ? "amount" : "pctChange";
}

function defaultOrder(rank: RankKey): "asc" | "desc" {
  return rank === "losers" ? "asc" : "desc";
}

function overviewRows(overview: MarketOverview, rank: RankKey): StockQuote[] {
  return overview[rank];
}

function localFallback(overview: MarketOverview, rank: RankKey, query: string, sort: SortKey, order: "asc" | "desc"): StockQuote[] {
  const search = query.trim().toLowerCase();
  const rows = overviewRows(overview, rank).filter((stock) => !search || stock.name.toLowerCase().includes(search) || stock.code.includes(search));
  return [...rows].sort((a, b) => {
    const left = a[sort] as number | string;
    const right = b[sort] as number | string;
    const comparison = typeof left === "string" ? left.localeCompare(String(right), "zh-CN") : Number(left) - Number(right);
    return order === "asc" ? comparison : -comparison;
  });
}

export default function RankingsPanel({ overview, query, onSelect }: RankingsPanelProps) {
  const [rank, setRank] = useState<RankKey>("gainers");
  const [sort, setSort] = useState<SortKey>("pctChange");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockQuote[]>(overview.gainers);
  const [total, setTotal] = useState(overview.summary.stockCount);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    setPage(1);
  }, [deferredQuery]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy: sort,
      order,
      search: deferredQuery.trim(),
    });

    setLoading(true);
    fetch(`/api/v1/market/snapshot?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`snapshot ${response.status}`);
        return (await response.json()) as SnapshotResponse;
      })
      .then((data) => {
        setRows(data.items);
        setTotal(data.total);
        setOffline(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRows(localFallback(overview, rank, deferredQuery, sort, order));
        setTotal(overviewRows(overview, rank).length);
        setOffline(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [deferredQuery, order, overview, page, rank, sort]);

  const maxAmount = useMemo(() => Math.max(1, ...rows.map((stock) => stock.amount || 0)), [rows]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const pageStart = (page - 1) * pageSize;

  function selectRank(nextRank: RankKey) {
    setRank(nextRank);
    setSort(defaultSort(nextRank));
    setOrder(defaultOrder(nextRank));
    setPage(1);
    setRows(overviewRows(overview, nextRank));
    setTotal(overview.summary.stockCount);
    setOffline(false);
  }

  function toggleSort(nextSort: SortKey) {
    if (sort === nextSort) setOrder((current) => current === "asc" ? "desc" : "asc");
    else {
      setSort(nextSort);
      setOrder(nextSort === "name" || nextSort === "code" ? "asc" : "desc");
    }
    setPage(1);
  }

  function sortAria(nextSort: SortKey): "ascending" | "descending" | "none" {
    if (sort !== nextSort) return "none";
    return order === "asc" ? "ascending" : "descending";
  }

  const headers: Array<{ key: SortKey; label: string; align?: "left" }> = [
    { key: "name", label: "股票", align: "left" },
    { key: "close", label: "最新价" },
    { key: "pctChange", label: "涨跌幅" },
    { key: "amount", label: "成交额" },
    { key: "turnover", label: "换手" },
  ];

  return (
    <article className="card ranking-card" id="ranking-panel">
      <div className="ranking-head">
        <div className="section-heading"><h2>个股排行</h2><span>{overview.date || "--"} · 收盘</span></div>
        <div className="rank-tabs" aria-label="榜单类型">
          {(Object.keys(rankLabels) as RankKey[]).map((key) => (
            <button key={key} type="button" className={rank === key ? "active" : ""} aria-pressed={rank === key} onClick={() => selectRank(key)}>
              {rankLabels[key]}
            </button>
          ))}
        </div>
      </div>
      <div className="table-meta">
        <span className="table-count">{deferredQuery ? `搜索 “${deferredQuery}” · 找到 ${total} 只` : `${total.toLocaleString("zh-CN")} 只股票 · ${rankLabels[rank]}`}</span>
        <span className={offline ? "table-hint offline-hint" : "table-hint"}>{offline ? "API 未连接，显示离线快照" : loading ? "正在更新…" : "点击表头排序 · Enter 查看详情"}</span>
      </div>

      <div className="table-shell">
        {loading ? <div className="table-loading" aria-label="行情加载中"><i /></div> : null}
        <table className="data-table" aria-label="个股行情排行">
          <thead>
            <tr>
              <th scope="col" className="rank-column"><span>#</span></th>
              {headers.map((header) => (
                <th key={header.key} scope="col" aria-sort={sortAria(header.key)} className={header.align === "left" ? "left" : ""}>
                  <button type="button" className="sort-button" onClick={() => toggleSort(header.key)}>
                    {header.label}<span className="sort-indicator" aria-hidden="true">{sort === header.key ? (order === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((stock, index) => (
              <tr key={`${stock.code}-${pageStart + index}`} data-code={stock.code} onClick={() => onSelect(stock)}>
                <td className={`rank-no ${pageStart + index < 3 ? "top" : ""}`}>{String(pageStart + index + 1).padStart(2, "0")}</td>
                <td>
                  <div className="stock-cell">
                    <div className="stock-avatar">{stock.name.replace("*", "").slice(0, 1)}</div>
                    <button type="button" className="stock-link" aria-label={`查看${stock.name}详情`}>
                      <span className="stock-name">{stock.name}</span>
                      <span className="stock-code">{stock.code}.{stock.exchange}</span>
                    </button>
                  </div>
                </td>
                <td>{formatPrice(stock.close)}</td>
                <td className={stock.pctChange >= 0 ? "up-text" : "down-text"}>{formatPct(stock.pctChange)}</td>
                <td>
                  <span className="amount-bar">
                    <i style={{ width: `${Math.max(16, stock.amount / maxAmount * 100)}%` }} />
                    {formatAmount(stock.amount)}
                  </span>
                </td>
                <td>{formatPct(stock.turnover, 2, false)}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state">
                    <div className="empty-state-icon"><SearchIcon width="19" height="19" /></div>
                    <strong>没有匹配的股票</strong>
                    <p>试试股票名称或 6 位代码，也可以清除当前搜索。</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="table-footer">
        <span>第 {page} / {pageCount} 页</span>
        <div className="pagination">
          <button type="button" aria-label="上一页" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeftIcon width="14" height="14" /></button>
          <button type="button" aria-label="下一页" disabled={page >= pageCount || loading} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}><ChevronRightIcon width="14" height="14" /></button>
        </div>
      </div>
    </article>
  );
}
