"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatAmount, formatCompactNumber, formatNumber, formatPct } from "@/lib/format";
import type { StockResearchResponse } from "@/lib/types";
import StockPriceChart, { type ChartPeriod } from "./stock-price-chart";

type ResearchTab = "finance" | "company" | "announcements" | "notes";
type ChartRange = "3m" | "1y" | "3y" | "all";

interface StockResearchPageProps {
  data: StockResearchResponse;
}

function pctClass(value: number): string {
  return value > 0 ? "p2-up" : value < 0 ? "p2-down" : "p2-flat";
}

export default function StockResearchPage({ data }: StockResearchPageProps) {
  const { overview, profile, financials, announcements, intraday, bars } = data;
  const [period, setPeriod] = useState<ChartPeriod>("intraday");
  const [tab, setTab] = useState<ResearchTab>("finance");
  const [range, setRange] = useState<ChartRange>("1y");
  const [allBars, setAllBars] = useState(bars);
  const [maPeriods, setMaPeriods] = useState([5, 10, 20]);
  const [note, setNote] = useState("");
  const [watched, setWatched] = useState(false);
  const [toast, setToast] = useState("");
  const latestFinance = financials[0];
  const flow = Number(overview.mainNetInflow || 0);
  const flowRatio = overview.amount ? flow / overview.amount * 100 : 0;
  const noteKey = `aurora-note-${overview.code}`;
  const watchKey = "aurora-watchlist-v1";

  useEffect(() => {
    setNote(window.localStorage.getItem(noteKey) || "");
    try {
      const list = JSON.parse(window.localStorage.getItem(watchKey) || "[]") as Array<{ code?: string }>;
      setWatched(list.some((item) => item.code === overview.code));
    } catch {
      setWatched(false);
    }
  }, [noteKey, overview.code]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/stocks/${overview.code}/bars?period=day&limit=10000&order=asc`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`bars ${response.status}`);
        return (await response.json()) as { items: typeof bars };
      })
      .then((result) => {
        if (!cancelled && result.items.length) setAllBars(result.items);
      })
      .catch(() => undefined);
    try {
      const saved = JSON.parse(window.localStorage.getItem("aurora-ma-periods") || "[5,10,20]") as number[];
      if (Array.isArray(saved) && saved.length === 3 && saved.every((value) => Number.isFinite(value))) {
        setMaPeriods(saved.map((value) => Math.max(2, Math.min(500, Math.round(value)))));
      }
    } catch {
      // Keep defaults when local settings are invalid.
    }
    return () => { cancelled = true; };
  }, [bars, overview.code]);

  const visibleBars = useMemo(() => {
    const count = range === "3m" ? 63 : range === "1y" ? 250 : range === "3y" ? 750 : allBars.length;
    return count >= allBars.length ? allBars : allBars.slice(-count);
  }, [allBars, range]);

  function updateMa(index: number, value: number) {
    const next = maPeriods.map((item, itemIndex) => itemIndex === index ? Math.max(2, Math.min(500, Number(value) || 2)) : item);
    setMaPeriods(next);
    window.localStorage.setItem("aurora-ma-periods", JSON.stringify(next));
  }

  const conceptList = overview.concepts || [];
  const industry = overview.industry || profile.industry || "未分类";

  const periodLabel = useMemo(() => ({
    intraday: "分时",
    day: "日 K",
    week: "周 K",
    month: "月 K",
  })[period], [period]);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(""), 2400);
  }

  function toggleWatch() {
    let list: Array<Record<string, unknown>> = [];
    try { list = JSON.parse(window.localStorage.getItem(watchKey) || "[]"); } catch { list = []; }
    const exists = list.some((item) => item.code === overview.code);
    const next = exists ? list.filter((item) => item.code !== overview.code) : [...list, { code: overview.code, name: overview.name, price: overview.price, pct: overview.pctChange }];
    window.localStorage.setItem(watchKey, JSON.stringify(next));
    setWatched(!exists);
    showToast(exists ? "已移出观察列表" : "已加入观察列表");
  }

  return (
    <>
      <section className="p2-page-heading" style={{ marginBottom: 14 }}>
        <div><div className="p2-eyebrow">Equity Research / Independent Page</div><h1>{overview.name}</h1><p>{overview.code}.{overview.exchange} · {industry} · 独立个股研究页面</p></div>
        <div className="p2-heading-actions"><span className="p2-tag cyan">{data.date}</span><span className="p2-tag">前复权</span><Link className="p2-btn secondary" href="/market">返回行情中心</Link></div>
      </section>

      <section className="p2-card p2-stock-hero">
        <div className="p2-stock-identity"><div className="p2-stock-logo">{overview.name.slice(0, 1)}</div><div><div className="p2-stock-title"><h1>{overview.name}</h1><span className="p2-tag cyan">{overview.exchange === "SH" ? "上证主板" : "深证主板"}</span><span className="p2-tag">{industry}</span></div><div className="p2-stock-code">{overview.code}.{overview.exchange} · {overview.region || "沪深主板"}</div><div className="p2-stock-tags">{conceptList.slice(0, 5).map((concept) => <span className="p2-tag" key={concept}>{concept}</span>)}</div></div></div>
        <div className="p2-quote-block"><div className="p2-quote-main"><div className="p2-quote-price">{overview.price.toFixed(2)}</div><div className="p2-quote-change"><b className={pctClass(overview.pctChange)}>{formatPct(overview.pctChange)}</b><span className={pctClass(overview.changeAmount)}>{overview.changeAmount >= 0 ? "+" : ""}{overview.changeAmount.toFixed(2)}</span></div></div><div className="p2-quote-grid"><div><span>今开</span><b>{overview.open.toFixed(2)}</b></div><div><span>最高</span><b className="p2-up">{overview.high.toFixed(2)}</b></div><div><span>最低</span><b>{overview.low.toFixed(2)}</b></div><div><span>成交额</span><b>{formatAmount(overview.amount)}</b></div><div><span>换手率</span><b>{formatPct(overview.turnover, 2, false)}</b></div><div><span>总市值</span><b>{formatAmount(overview.marketCap)}</b></div></div></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button className="p2-btn primary" type="button" onClick={toggleWatch}>{watched ? "已加入观察 · 移出" : "＋ 加入观察"}</button><button className="p2-icon-btn" type="button" title="复制股票代码" onClick={() => { navigator.clipboard?.writeText(`${overview.code}.${overview.exchange}`); showToast("已复制股票代码"); }}>⧉</button></div>
      </section>

      <section className="p2-grid-stock">
        <article className="p2-card p2-chart-card">
          <div className="p2-card-head"><div><div className="p2-card-title"><i /> 价格走势</div><div className="p2-card-sub">真实分时与日线数据 · 悬停查看详情</div></div><div className="p2-chart-toolbar"><div className="p2-seg">{(["intraday", "day", "week", "month"] as ChartPeriod[]).map((item) => <button key={item} type="button" className={period === item ? "active" : ""} onClick={() => setPeriod(item)}>{({ intraday: "分时", day: "日 K", week: "周 K", month: "月 K" })[item]}</button>)}</div><div className="p2-seg">{(["3m", "1y", "3y", "all"] as ChartRange[]).map((item) => <button key={item} type="button" className={range === item ? "active" : ""} onClick={() => setRange(item)}>{({ "3m": "3月", "1y": "1年", "3y": "3年", all: "全量" })[item]}</button>)}</div><details className="p2-ma-settings"><summary>MA 设置</summary><div className="p2-ma-popover">{maPeriods.map((value, index) => <label key={index}>MA{index + 1}<input type="number" min="2" max="500" value={value} onChange={(event) => updateMa(index, Number(event.target.value))} /></label>)}</div></details><div className="p2-chart-legend">{maPeriods.map((value, index) => <span key={`${value}-${index}`}><i style={{ background: ["#f7c96b", "#5d8cff", "#a476ff"][index] }} />MA{value}</span>)}</div></div></div>
          <div className="p2-card-body"><StockPriceChart intraday={intraday.items} bars={visibleBars} preClose={intraday.preClose || overview.preClose} period={period} maPeriods={maPeriods} /><div className="p2-chart-note"><span>{data.date} · {periodLabel} · 滚轮缩放 / 拖拽平移 · 数据来自 SQLite / Eastmoney</span><span>{period === "intraday" ? `${intraday.items.length} 个分时点` : `${visibleBars.length} / ${allBars.length} 根日线`}</span></div></div>
        </article>

        <aside className="p2-side-stack">
          <article className="p2-card"><div className="p2-card-head"><div><div className="p2-card-title"><i /> 资金与估值</div><div className="p2-card-sub">收盘快照 · 单位人民币</div></div></div><div className="p2-card-body"><div className="p2-flow-main"><span>主力净流入</span><strong>{flow >= 0 ? "+" : ""}{formatAmount(flow)}</strong><div className="p2-flow-track"><i style={{ width: `${Math.max(2, Math.min(100, Math.abs(flowRatio) * 2.4))}%` }} /></div><div className="p2-flow-meta"><span>占成交额 {formatPct(flowRatio, 2, false)}</span><span>{flow >= 0 ? "净流入" : "净流出"}</span></div></div><div className="p2-valuation-grid" style={{ marginTop: 10 }}><div className="p2-valuation"><span>市盈率 TTM</span><b>{overview.pe?.toFixed(2) || "--"}</b></div><div className="p2-valuation"><span>市净率</span><b>{overview.pb?.toFixed(2) || "--"}</b></div><div className="p2-valuation"><span>流通市值</span><b>{formatAmount(overview.floatMarketCap)}</b></div><div className="p2-valuation"><span>振幅</span><b>{formatPct(overview.amplitude, 2, false)}</b></div></div></div></article>
          <article className="p2-card"><div className="p2-card-head"><div><div className="p2-card-title"><i /> 数据完整性</div><div className="p2-card-sub">SQLite 缓存状态</div></div><span className="p2-tag cyan">已同步</span></div><div className="p2-card-body"><div className="p2-valuation-grid"><div className="p2-valuation"><span>最新交易日</span><b>{overview.tradeDate}</b></div><div className="p2-valuation"><span>日线覆盖</span><b>{data.stock.barCount} 条</b></div><div className="p2-valuation"><span>分时样本</span><b>{intraday.items.length} 点</b></div><div className="p2-valuation"><span>财务报告</span><b>{financials.length} 期</b></div></div><div className="p2-source-note"><span>ⓘ</span><span>完整日线来自现有 SQLite；分时、财务、公告和公司概况按需抓取并缓存。</span></div></div></article>
        </aside>
      </section>

      <section className="p2-lower-grid">
        <article className="p2-card">
          <div className="p2-data-tabs">{([["finance", "财务概览"], ["company", "公司概况"], ["announcements", "公告与事件"], ["notes", "研究笔记"]] as Array<[ResearchTab, string]>).map(([key, label]) => <button key={key} type="button" className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</div>
          <div className={`p2-tab-panel ${tab === "finance" ? "active" : ""}`}><div className="p2-fin-summary"><div className="p2-valuation"><span>最新营收</span><b>{latestFinance ? formatAmount(latestFinance.revenue) : "--"}</b></div><div className="p2-valuation"><span>归母净利润</span><b>{latestFinance ? formatAmount(latestFinance.netProfit) : "--"}</b></div><div className="p2-valuation"><span>净利同比</span><b className={latestFinance && Number(latestFinance.profitYoY) >= 0 ? "p2-up" : "p2-down"}>{latestFinance ? formatPct(latestFinance.profitYoY) : "--"}</b></div><div className="p2-valuation"><span>ROE</span><b>{latestFinance ? formatPct(latestFinance.roe, 2, false) : "--"}</b></div></div><div className="p2-table-wrap"><table className="p2-data-table"><thead><tr><th className="left">报告期</th><th>EPS</th><th>营收</th><th>归母净利</th><th>营收同比</th><th>净利同比</th><th>ROE</th><th>毛利率</th><th>负债率</th></tr></thead><tbody>{financials.map((report) => <tr key={report.reportDate}><td className="left">{report.reportName || report.reportDate}<br /><small style={{ color: "var(--subtle)" }}>{report.reportDate}</small></td><td>{report.eps?.toFixed(2) || "--"}</td><td>{formatAmount(report.revenue)}</td><td>{formatAmount(report.netProfit)}</td><td className={pctClass(Number(report.revenueYoY || 0))}>{formatPct(report.revenueYoY)}</td><td className={pctClass(Number(report.profitYoY || 0))}>{formatPct(report.profitYoY)}</td><td>{formatPct(report.roe, 2, false)}</td><td>{formatPct(report.grossMargin, 2, false)}</td><td>{formatPct(report.debtRatio, 2, false)}</td></tr>)}</tbody></table></div></div>
          <div className={`p2-tab-panel ${tab === "company" ? "active" : ""}`}><div className="p2-company-copy">{profile.profile || "暂无公司概况。"}</div><div className="p2-company-meta"><div><span>公司全称</span><b>{profile.orgName || "--"}</b></div><div><span>上市日期</span><b>{profile.listingDate || "--"}</b></div><div><span>官方网站</span><b>{profile.website || "--"}</b></div><div><span>员工人数</span><b>{profile.employees ? formatNumber(profile.employees) : "--"}</b></div></div></div>
          <div className={`p2-tab-panel ${tab === "announcements" ? "active" : ""}`}><div className="p2-ann-list">{announcements.map((item) => <div className="p2-ann-row" key={item.id}><time>{item.noticeDate}</time>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a> : <span>{item.title}</span>}</div>)}</div></div>
          <div className={`p2-tab-panel ${tab === "notes" ? "active" : ""}`}><textarea className="p2-note-editor" value={note} onChange={(event) => setNote(event.target.value)} placeholder="记录估值判断、风险点、后续跟踪指标…" /><div className="p2-note-footer"><span>笔记保存在当前浏览器 localStorage，正式版写入 SQLite。</span><button className="p2-btn primary" type="button" onClick={() => { window.localStorage.setItem(noteKey, note); showToast("研究笔记已保存"); }}>保存笔记</button></div></div>
        </article>

        <aside className="p2-card p2-profile-card">
          <div className="p2-card-head" style={{ margin: "-15px -15px 14px" }}><div><div className="p2-card-title"><i /> 行业与概念</div><div className="p2-card-sub">板块归属与核心标签</div></div><Link className="p2-tag cyan" href={`/sectors?board=${overview.boardCode || ""}`}>查看热力图</Link></div>
          <div className="p2-industry-head"><span>{industry}</span><b className={pctClass(overview.pctChange)}>{formatPct(overview.pctChange)}</b></div>
          <div className="p2-concept-cloud">{conceptList.map((concept) => <span className="p2-tag" key={concept}>{concept}</span>)}</div>
          <div className="p2-card-sub" style={{ marginTop: 18 }}>公司业务</div>
          <div className="p2-company-copy" style={{ marginTop: 7 }}>{profile.businessScope || "--"}</div>
          <div className="p2-source-note"><span>ⓘ</span><span>行业、概念、分时、财务、公告和公司概况接口已接入 Express + SQLite。</span></div>
        </aside>
      </section>
      {toast ? <div className="p2-toast" role="status">{toast}</div> : null}
    </>
  );
}
