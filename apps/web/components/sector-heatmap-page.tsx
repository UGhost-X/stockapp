"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { formatAmount, formatPct } from "@/lib/format";
import type { MarketSector, NestedSector, SectorMember, SectorMembersResponse, SectorType } from "@/lib/types";
import NestedSectorTreemap from "./nested-sector-treemap";

interface SectorHeatmapPageProps {
  sectors: Record<SectorType, MarketSector[]>;
  initialNested: NestedSector[];
  initialType?: SectorType;
  initialBoard?: string;
}

function labelFor(type: SectorType): string {
  return type === "industry" ? "行业" : type === "concept" ? "概念" : "地域";
}

function cleanSectors(rows: MarketSector[], type: SectorType): MarketSector[] {
  return type === "industry" ? rows.filter((sector) => !/[ⅡⅢ]$/.test(sector.name)) : rows;
}

function pctClass(value: number): string {
  return value > 0 ? "p2-up" : value < 0 ? "p2-down" : "p2-flat";
}

export default function SectorHeatmapPage({ sectors, initialNested, initialType = "industry", initialBoard = "" }: SectorHeatmapPageProps) {
  const router = useRouter();
  const initial = Object.values(sectors).flat().find((sector) => sector.code === initialBoard) || null;
  const [type, setType] = useState<SectorType>(initial?.type || initialType);
  const [sizeBy, setSizeBy] = useState<"marketCap" | "turnover">("marketCap");
  const [memberSizeBy, setMemberSizeBy] = useState<"marketCap" | "amount">("marketCap");
  const [nestedByType, setNestedByType] = useState<Record<SectorType, NestedSector[]>>({
    industry: initialType === "industry" ? initialNested : [],
    concept: initialType === "concept" ? initialNested : [],
    region: initialType === "region" ? initialNested : [],
  });
  const [nestedLoading, setNestedLoading] = useState(false);
  const [selected, setSelected] = useState<MarketSector | null>(initial);
  const [members, setMembers] = useState<SectorMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const sectorRows = useMemo(() => cleanSectors(sectors[type] || [], type), [sectors, type]);
  const heatSectors = useMemo(() => sectorRows.slice().sort((a, b) => Number(b.marketCap || 0) - Number(a.marketCap || 0)).slice(0, 42), [sectorRows]);
  const leader = sectorRows.slice().sort((a, b) => Number(b.pctChange || 0) - Number(a.pctChange || 0))[0] || null;
  const upCount = sectorRows.filter((sector) => Number(sector.pctChange || 0) > 0).length;
  const downCount = sectorRows.filter((sector) => Number(sector.pctChange || 0) < 0).length;
  const totalCap = sectorRows.reduce((sum, sector) => sum + Number(sector.marketCap || 0), 0);

  useEffect(() => {
    if (nestedByType[type].length) return;
    const controller = new AbortController();
    setNestedLoading(true);
    fetch(`/api/v1/market/sectors/nested?type=${type}&sectorLimit=18&memberLimit=16`, { signal: controller.signal })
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
    if (!selected) return;
    const controller = new AbortController();
    setMembersLoading(true);
    fetch(`/api/v1/market/sectors/${selected.code}/members`, { signal: controller.signal })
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
  }, [selected]);

  const ranked = sectorRows
    .filter((sector) => !deferredSearch || sector.name.toLowerCase().includes(deferredSearch.toLowerCase()) || sector.code.toLowerCase().includes(deferredSearch.toLowerCase()))
    .sort((a, b) => Number(b.pctChange || 0) - Number(a.pctChange || 0));
  const visibleRanked = ranked.slice(0, 24);

  function changeType(next: SectorType) {
    setType(next);
    setSelected(null);
    setMembers([]);
  }

  return (
    <>
      <section className="p2-page-heading">
        <div><div className="p2-eyebrow">Sector Heatmap / Market Structure</div><h1>板块热力图</h1><p>以市值面积和涨跌颜色观察市场结构，支持行业、概念和地域板块切换。</p></div>
        <div className="p2-heading-actions"><span className="p2-tag cyan">{sectorRows.length} 个板块</span><span className="p2-tag gold">{labelFor(type)} · 收盘快照</span></div>
      </section>

      <section className="p2-stat-strip" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
        <div className="p2-stat"><div className="p2-stat-icon up">↑</div><div><div className="p2-stat-label">上涨板块</div><div className="p2-stat-value p2-up">{upCount}</div></div><span className="p2-stat-note">当前分类</span></div>
        <div className="p2-stat"><div className="p2-stat-icon down">↓</div><div><div className="p2-stat-label">下跌板块</div><div className="p2-stat-value p2-down">{downCount}</div></div><span className="p2-stat-note">当前分类</span></div>
        <div className="p2-stat"><div className="p2-stat-icon gold">◆</div><div><div className="p2-stat-label">领涨板块</div><div className="p2-stat-value">{leader?.name || "--"}</div></div><span className="p2-stat-note">{formatPct(leader?.pctChange)}</span></div>
        <div className="p2-stat"><div className="p2-stat-icon">▦</div><div><div className="p2-stat-label">覆盖市值</div><div className="p2-stat-value">{formatAmount(totalCap)}</div></div><span className="p2-stat-note">板块合计</span></div>
      </section>

      <section className="p2-grid-heatmap">
        <article className="p2-card">
          <div className="p2-card-head"><div><div className="p2-card-title"><i /> 全市场板块地图</div><div className="p2-card-sub">板块内部直接展示成分股 · 面积和颜色同步市场表现</div></div><div className="p2-toolbar"><div className="p2-seg">{(["industry", "concept", "region"] as SectorType[]).map((item) => <button key={item} type="button" className={type === item ? "active" : ""} onClick={() => changeType(item)}>{labelFor(item)}</button>)}</div><div className="p2-seg"><button type="button" className={sizeBy === "marketCap" ? "active" : ""} onClick={() => setSizeBy("marketCap")}>板块市值</button><button type="button" className={sizeBy === "turnover" ? "active" : ""} onClick={() => setSizeBy("turnover")}>板块换手</button></div><div className="p2-seg"><button type="button" className={memberSizeBy === "marketCap" ? "active" : ""} onClick={() => setMemberSizeBy("marketCap")}>成分股市值</button><button type="button" className={memberSizeBy === "amount" ? "active" : ""} onClick={() => setMemberSizeBy("amount")}>成分股成交额</button></div><div className="p2-heat-legend"><span>-5%</span><i className="p2-legend-scale" /><span>+5%</span></div></div></div>
          <div className="p2-card-body">{nestedLoading && !nestedByType[type].length ? <div className="p2-treemap full p2-heatmap-loading">正在加载板块与成分股…</div> : <NestedSectorTreemap sectors={nestedByType[type]} sectorSizeBy={sizeBy} memberSizeBy={memberSizeBy} selectedSectorCode={selected?.code} onSelectSector={setSelected} onSelectMember={(member) => router.push(`/stocks/${member.code}`)} full />}</div>
        </article>
        <aside className="p2-card">
          <div className="p2-card-head"><div><div className="p2-card-title"><i /> 板块详情</div><div className="p2-card-sub">领涨与核心成分</div></div><span className="p2-tag">{labelFor(type)}</span></div>
          <div className="p2-card-body">
            {selected ? <><div className="p2-focus-board"><div className="p2-focus-head"><div><div className="p2-focus-name">{selected.name}</div><div className="p2-focus-meta">{selected.code} · {selected.upCount + selected.downCount} 只成分股</div></div><div className={`p2-mono ${pctClass(Number(selected.pctChange || 0))}`} style={{ fontSize: 20 }}>{formatPct(selected.pctChange)}</div></div><div className="p2-focus-grid"><div><span>总市值</span><b>{formatAmount(selected.marketCap)}</b></div><div><span>换手率</span><b>{formatPct(selected.turnover, 2, false)}</b></div><div><span>上涨 / 下跌</span><b><i className="p2-up">{selected.upCount}</i> / <i className="p2-down">{selected.downCount}</i></b></div><div><span>领涨股</span><b>{selected.leaderName}</b></div></div></div>
              <div className="p2-card-sub" style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}><span>成交额前列成分</span><span>{membersLoading ? "加载中…" : `${members.length} 只`}</span></div>
              <div className="p2-members">{members.slice(0, 8).map((member) => <button key={member.code} type="button" className="p2-member-row" onClick={() => router.push(`/stocks/${member.code}`)}><span><span className="p2-member-name">{member.name}</span><span className="p2-member-code">{member.code}.{member.exchange}</span></span><span className="p2-member-amount">{formatAmount(member.amount)}</span><span className={`p2-member-pct ${pctClass(member.pctChange)}`}>{formatPct(member.pctChange)}</span></button>)}</div>
              <Link className="p2-btn secondary" href={`/market?board=${selected.code}`} style={{ width: "100%", marginTop: 12 }}>在行情中心查看</Link>
            </> : <div style={{ color: "var(--subtle)", padding: 30, textAlign: "center", fontSize: 11 }}>点击左侧板块查看成分股热力图</div>}
          </div>
        </aside>
      </section>

      <section className="p2-card" style={{ marginTop: 14 }}>
        <div className="p2-card-head"><div><div className="p2-card-title"><i /> 板块排行</div><div className="p2-card-sub">点击任意板块切换上方热力图详情</div></div><div className="p2-toolbar"><input className="p2-filter" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索板块" /><span className="p2-tag">{labelFor(type)}</span></div></div>
        <div className="p2-table-wrap"><table className="p2-data-table"><thead><tr><th style={{ width: 42 }}>#</th><th className="left">板块</th><th>涨跌幅</th><th>换手</th><th>上涨</th><th>下跌</th><th className="left">领涨股</th><th>总市值</th></tr></thead><tbody>{visibleRanked.map((sector, index) => <tr key={sector.code} onClick={() => setSelected(sector)}><td>{String(index + 1).padStart(2, "0")}</td><td className="left"><div className="p2-stock-cell"><span className="p2-stock-badge">{sector.name.slice(0, 1)}</span><span><b>{sector.name}</b><small>{sector.code}</small></span></div></td><td className={pctClass(Number(sector.pctChange || 0))}>{formatPct(sector.pctChange)}</td><td>{formatPct(sector.turnover, 2, false)}</td><td className="p2-up">{sector.upCount}</td><td className="p2-down">{sector.downCount}</td><td className="left">{sector.leaderName} <span className={pctClass(Number(sector.leaderPct || 0))}>{formatPct(sector.leaderPct)}</span></td><td>{formatAmount(sector.marketCap)}</td></tr>)}</tbody></table></div>
        <div className="p2-table-footer"><span>匹配 {ranked.length} 个板块</span><span>展示涨幅前 24 个板块</span></div>
      </section>
      <div className="p2-source-note"><span>ⓘ</span><span>板块列表和成分股通过 Express 按需抓取并缓存到 SQLite。数据源为东方财富网页接口，接口变化时需要更新 provider。</span></div>
    </>
  );
}
