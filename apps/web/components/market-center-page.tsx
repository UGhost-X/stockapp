"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { formatAmount, formatPct } from "@/lib/format";
import type { MarketCenterData, MarketSector, NestedSector, SectorMember, SectorMembersResponse, SectorType, SnapshotResponse, SnapshotStock } from "@/lib/types";
import NestedSectorTreemap from "./nested-sector-treemap";

type SortKey = "close" | "pctChange" | "amount" | "turnover";

interface MarketCenterPageProps {
  data: MarketCenterData;
  initialNested: NestedSector[];
  initialSearch?: string;
  initialBoard?: string;
}

interface DisplayRow {
  code: string;
  name: string;
  exchange: "SH" | "SZ";
  price: number;
  pctChange: number;
  amount: number;
  turnover: number;
  pe: number | null;
  industry: string | null;
}

function topSectors(sectors: MarketSector[], type: SectorType): MarketSector[] {
  let rows = sectors.slice();
  if (type === "industry") rows = rows.filter((sector) => !/[ⅡⅢ]$/.test(sector.name));
  return rows.sort((a, b) => Number(b.marketCap || 0) - Number(a.marketCap || 0)).slice(0, 22);
}

function pctClass(value: number): string {
  return value > 0 ? "p2-up" : value < 0 ? "p2-down" : "p2-flat";
}

export default function MarketCenterPage({ data, initialNested, initialSearch = "", initialBoard = "" }: MarketCenterPageProps) {
  const router = useRouter();
  const initialSector = initialBoard ? Object.values(data.sectors).flat().find((sector) => sector.code === initialBoard) || null : null;
  const [type, setType] = useState<SectorType>(initialSector?.type || "industry");
  const [selectedBoard, setSelectedBoard] = useState<MarketSector | null>(initialSector);
  const [members, setMembers] = useState<SectorMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberSizeBy, setMemberSizeBy] = useState<"marketCap" | "amount">("marketCap");
  const [nestedByType, setNestedByType] = useState<Record<SectorType, NestedSector[]>>({ industry: initialNested, concept: [], region: [] });
  const [nestedLoading, setNestedLoading] = useState(false);
  const [query, setQuery] = useState(initialSearch);
  const deferredQuery = useDeferredValue(query);
  const [exchange, setExchange] = useState<"all" | "SH" | "SZ">("all");
  const [sortBy, setSortBy] = useState<SortKey>("amount");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SnapshotStock[]>([]);
  const [total, setTotal] = useState(data.overview.summary.stockCount);
  const [loading, setLoading] = useState(false);
  const pageSize = 20;

  useEffect(() => {
    if (!selectedBoard) {
      setMembers([]);
      return;
    }
    const controller = new AbortController();
    setMembersLoading(true);
    fetch(`/api/v1/market/sectors/${selectedBoard.code}/members`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`members ${response.status}`);
        return (await response.json()) as SectorMembersResponse;
      })
      .then((result) => setMembers(result.items))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setMembers([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMembersLoading(false);
      });
    return () => controller.abort();
  }, [selectedBoard]);

  useEffect(() => {
    if (nestedByType[type].length) return;
    const controller = new AbortController();
    setNestedLoading(true);
    fetch(`/api/v1/market/sectors/nested?type=${type}&sectorLimit=16&memberLimit=12`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`nested sectors ${response.status}`);
        return (await response.json()) as { items: NestedSector[] };
      })
      .then((result) => setNestedByType((current) => ({ ...current, [type]: result.items })))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setNestedByType((current) => ({ ...current, [type]: [] }));
      })
      .finally(() => {
        if (!controller.signal.aborted) setNestedLoading(false);
      });
    return () => controller.abort();
  }, [nestedByType, type]);

  useEffect(() => {
    if (selectedBoard) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      order,
      search: deferredQuery.trim(),
      exchange: exchange === "all" ? "" : exchange,
    });
    setLoading(true);
    fetch(`/api/v1/market/snapshot?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`snapshot ${response.status}`);
        return (await response.json()) as SnapshotResponse;
      })
      .then((result) => {
        setRows(result.items);
        setTotal(result.total);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setRows([]);
          setTotal(0);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [deferredQuery, exchange, order, page, selectedBoard, sortBy]);

  useEffect(() => { setPage(1); }, [deferredQuery, exchange]);

  const sectors = topSectors(data.sectors[type] || [], type);
  const focusBoard = selectedBoard || sectors.slice().sort((a, b) => Number(b.pctChange || 0) - Number(a.pctChange || 0))[0] || null;
  const pulseSectors = sectors.slice().sort((a, b) => Number(b.pctChange || 0) - Number(a.pctChange || 0));

  const displayRows = useMemo<DisplayRow[]>(() => {
    const search = deferredQuery.trim().toLowerCase();
    if (!selectedBoard) {
      return rows
        .filter((member) => exchange === "all" || member.exchange === exchange)
        .filter((member) => !search || member.name.toLowerCase().includes(search) || member.code.includes(search))
        .map((member) => ({
          code: member.code,
          name: member.name,
          exchange: member.exchange,
          price: member.close,
          pctChange: member.pctChange,
          amount: member.amount,
          turnover: member.turnover,
          pe: member.pe,
          industry: null,
        }));
    }
    return members
      .filter((member) => exchange === "all" || member.exchange === exchange)
      .filter((member) => !search || member.name.toLowerCase().includes(search) || member.code.includes(search) || (member.industry || "").toLowerCase().includes(search))
      .map((member) => ({
        code: member.code,
        name: member.name,
        exchange: member.exchange,
        price: member.price,
        pctChange: member.pctChange,
        amount: member.amount,
        turnover: member.turnover,
        pe: member.pe,
        industry: member.industry,
      }))
      .sort((a, b) => {
        const left = sortBy === "close" ? a.price : Number(a[sortBy] || 0);
        const right = sortBy === "close" ? b.price : Number(b[sortBy] || 0);
        return order === "asc" ? left - right : right - left;
      });
  }, [deferredQuery, exchange, members, order, rows, selectedBoard, sortBy]);

  const rowTotal = selectedBoard ? displayRows.length : total;
  const pageCount = Math.max(1, Math.ceil(rowTotal / pageSize));
  const visibleRows = selectedBoard ? displayRows.slice((page - 1) * pageSize, page * pageSize) : displayRows;
  const isLoading = selectedBoard ? membersLoading : loading;
  const upRatio = data.overview.summary.stockCount ? data.overview.summary.upCount / data.overview.summary.stockCount * 100 : 0;
  const downRatio = data.overview.summary.stockCount ? data.overview.summary.downCount / data.overview.summary.stockCount * 100 : 0;

  function selectBoard(sector: MarketSector | null) {
    setSelectedBoard(sector);
    setPage(1);
  }

  function toggleSort(key: SortKey) {
    if (sortBy === key) setOrder((current) => current === "asc" ? "desc" : "asc");
    else {
      setSortBy(key);
      setOrder("desc");
    }
    setPage(1);
  }

  function sortMark(key: SortKey) {
    return sortBy === key ? (order === "asc" ? " ↑" : " ↓") : " ↕";
  }

  return (
    <>
      <section className="p2-page-heading">
        <div><div className="p2-eyebrow">Market Center / Full Universe</div><h1>行情中心</h1><p>板块与个股统一扫描。点击板块聚焦成分股，点击股票进入独立研究页。</p></div>
        <div className="p2-heading-actions"><span className="p2-tag cyan">{data.overview.summary.stockCount} 只活跃股票</span><Link className="p2-btn secondary" href="/sectors">打开板块热力图</Link></div>
      </section>

      <section className="p2-stat-strip">
        <div className="p2-stat"><div className="p2-stat-icon up">↑</div><div><div className="p2-stat-label">上涨家数</div><div className="p2-stat-value p2-up">{data.overview.summary.upCount}</div></div><span className="p2-stat-note">{upRatio.toFixed(1)}%</span></div>
        <div className="p2-stat"><div className="p2-stat-icon down">↓</div><div><div className="p2-stat-label">下跌家数</div><div className="p2-stat-value p2-down">{data.overview.summary.downCount}</div></div><span className="p2-stat-note">{downRatio.toFixed(1)}%</span></div>
        <div className="p2-stat"><div className="p2-stat-icon">▥</div><div><div className="p2-stat-label">两市成交额</div><div className="p2-stat-value">{formatAmount(data.overview.summary.amount)}</div></div><span className="p2-stat-note">{data.overview.date}</span></div>
        <div className="p2-stat"><div className="p2-stat-icon gold">↗</div><div><div className="p2-stat-label">领涨板块</div><div className="p2-stat-value">{pulseSectors[0]?.name || "--"}</div></div><span className="p2-stat-note">{formatPct(pulseSectors[0]?.pctChange)}</span></div>
        <div className="p2-stat"><div className="p2-stat-icon">◆</div><div><div className="p2-stat-label">板块覆盖</div><div className="p2-stat-value">{data.sectors.industry.length}</div></div><span className="p2-stat-note">行业板块</span></div>
      </section>

      <section className="p2-grid-market">
        <article className="p2-card p2-heatmap-card">
          <div className="p2-card-head"><div><div className="p2-card-title"><i /> 板块热力图</div><div className="p2-card-sub">每个板块内部直接展示成分股，颜色代表涨跌幅</div></div><div className="p2-toolbar"><div className="p2-seg">{(["industry", "concept", "region"] as SectorType[]).map((item) => <button key={item} type="button" className={type === item ? "active" : ""} onClick={() => { setType(item); setSelectedBoard(null); }}>{item === "industry" ? "行业" : item === "concept" ? "概念" : "地域"}</button>)}</div><div className="p2-seg"><button type="button" className={memberSizeBy === "marketCap" ? "active" : ""} onClick={() => setMemberSizeBy("marketCap")}>成分股市值</button><button type="button" className={memberSizeBy === "amount" ? "active" : ""} onClick={() => setMemberSizeBy("amount")}>成分股成交额</button></div><Link className="p2-btn secondary" href={`/sectors?type=${type}`}>完整热力图 ↗</Link></div></div>
          <div className="p2-card-body">{nestedLoading && !nestedByType[type].length ? <div className="p2-treemap p2-heatmap-loading">正在加载板块与成分股…</div> : <NestedSectorTreemap sectors={nestedByType[type]} memberSizeBy={memberSizeBy} selectedSectorCode={selectedBoard?.code} onSelectSector={selectBoard} onSelectMember={(member) => router.push(`/stocks/${member.code}`)} />}<div className="p2-heatmap-footer"><div className="p2-heat-legend"><span>-5%</span><i className="p2-legend-scale" /><span>+5%</span></div><span>点击板块标题查看成分列表，点击股票进入研究页</span></div></div>
        </article>
        <aside className="p2-card">
          <div className="p2-card-head"><div><div className="p2-card-title"><i /> 板块脉搏</div><div className="p2-card-sub">领涨、领跌与成交聚焦</div></div><span className="p2-tag">{type === "industry" ? "行业" : type === "concept" ? "概念" : "地域"}</span></div>
          <div className="p2-card-body">
            {focusBoard ? <div className="p2-focus-board"><div className="p2-focus-head"><div><div className="p2-focus-name">{focusBoard.name}</div><div className="p2-focus-meta">{focusBoard.code} · {focusBoard.upCount + focusBoard.downCount} 只成分股</div></div><div className={`p2-mono ${pctClass(Number(focusBoard.pctChange || 0))}`} style={{ fontSize: 18 }}>{formatPct(focusBoard.pctChange)}</div></div><div className="p2-focus-grid"><div><span>总市值</span><b>{formatAmount(focusBoard.marketCap)}</b></div><div><span>领涨股</span><b>{focusBoard.leaderName} {formatPct(focusBoard.leaderPct)}</b></div><div><span>上涨 / 下跌</span><b><i className="p2-up">{focusBoard.upCount}</i> / <i className="p2-down">{focusBoard.downCount}</i></b></div><div><span>换手率</span><b>{formatPct(focusBoard.turnover, 2, false)}</b></div></div></div> : null}
            <div className="p2-sector-list">{pulseSectors.slice(0, 5).concat(pulseSectors.slice(-3)).map((sector, index) => <button key={sector.code} type="button" className={`p2-sector-row ${selectedBoard?.code === sector.code ? "selected" : ""}`} onClick={() => selectBoard(sector)}><span className="p2-sector-rank">{String(index < 5 ? index + 1 : 8 - index).padStart(2, "0")}</span><span><span className="p2-sector-name">{sector.name}</span><span className="p2-sector-meta">{sector.leaderName} · {sector.upCount}涨/{sector.downCount}跌</span></span><span className="p2-sector-cap">{formatAmount(sector.marketCap)}</span><span className={`p2-sector-pct ${pctClass(Number(sector.pctChange || 0))}`}>{formatPct(sector.pctChange)}</span></button>)}</div>
          </div>
        </aside>
      </section>

      <section className="p2-card" style={{ marginTop: 14 }}>
        <div className="p2-card-head"><div><div className="p2-card-title"><i /> {selectedBoard ? `${selectedBoard.name} · 成分股` : "股票行情"}</div><div className="p2-card-sub">{selectedBoard ? "按成交额排序，点击进入个股研究" : "全市场快照，支持搜索、排序与分页"}</div></div><div className="p2-toolbar"><div className="p2-seg">{(["all", "SH", "SZ"] as const).map((item) => <button key={item} type="button" className={exchange === item ? "active" : ""} onClick={() => setExchange(item)}>{item === "all" ? "全部" : item === "SH" ? "沪市" : "深市"}</button>)}</div><input className="p2-filter" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="筛选股票 / 代码 / 行业" /></div></div>
        {selectedBoard ? <div className="p2-board-banner"><span>已聚焦：{selectedBoard.name} · {selectedBoard.code} · {formatPct(selectedBoard.pctChange)}</span><button type="button" onClick={() => selectBoard(null)}>清除板块筛选</button></div> : null}
        <div className="p2-table-wrap"><table className="p2-data-table"><thead><tr><th className="left" style={{ width: "22%" }}>股票</th><th><button type="button" onClick={() => toggleSort("close")}>最新价{sortMark("close")}</button></th><th><button type="button" onClick={() => toggleSort("pctChange")}>涨跌幅{sortMark("pctChange")}</button></th><th><button type="button" onClick={() => toggleSort("amount")}>成交额{sortMark("amount")}</button></th><th><button type="button" onClick={() => toggleSort("turnover")}>换手{sortMark("turnover")}</button></th><th>市盈率</th><th className="left" style={{ width: "14%" }}>行业</th></tr></thead><tbody>
          {visibleRows.length ? visibleRows.map((stock) => <tr key={stock.code} onClick={() => router.push(`/stocks/${stock.code}`)}><td className="left"><div className="p2-stock-cell"><span className="p2-stock-badge">{stock.name.slice(0, 1)}</span><span><b>{stock.name}</b><small>{stock.code}.{stock.exchange || (stock.code.startsWith("6") ? "SH" : "SZ")}</small></span></div></td><td>{stock.price.toFixed(2)}</td><td className={pctClass(Number(stock.pctChange || 0))}>{formatPct(stock.pctChange)}</td><td>{formatAmount(stock.amount)}</td><td>{formatPct(stock.turnover, 2, false)}</td><td>{stock.pe ?? "--"}</td><td className="left"><span className="p2-tag">{stock.industry || selectedBoard?.name || "--"}</span></td></tr>) : <tr><td colSpan={7} style={{ padding: 42, textAlign: "center", color: "var(--subtle)" }}>{isLoading ? "正在加载行情…" : "当前筛选条件下没有股票"}</td></tr>}
        </tbody></table></div>
        <div className="p2-table-footer"><span>{rowTotal} 只结果 · 第 {page} / {pageCount} 页</span><div className="p2-pagination"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>←</button><button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>→</button></div></div>
      </section>
      <div className="p2-source-note"><span>ⓘ</span><span>板块与成分股由 Express 从东方财富抓取后写入 SQLite；股票快照和日线继续读取现有 SQLite 数据。</span></div>
    </>
  );
}
