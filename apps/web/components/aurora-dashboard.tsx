"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatAmount, formatDate, formatDateTime, formatNumber, formatPct } from "@/lib/format";
import type { DashboardData } from "@/lib/types";
import MarketChart from "./market-chart";
import RankingsPanel from "./rankings-panel";
import { ArrowDownIcon, ArrowUpIcon, ChartIcon, PulseIcon } from "./icons";

export default function AuroraDashboard({ overview, history, sync, backendOnline }: DashboardData) {
  const router = useRouter();
  const lastHistory = history.at(-1);
  const upRatio = overview.summary.stockCount ? overview.summary.upCount / overview.summary.stockCount * 100 : 0;
  const downRatio = overview.summary.stockCount ? overview.summary.downCount / overview.summary.stockCount * 100 : 0;
  const flatRatio = Math.max(0, 100 - upRatio - downRatio);
  const database = sync?.database;
  const lastRun = sync?.recentRuns?.[0];
  const coverage = database?.active ? database.historyComplete / database.active * 100 : 0;

  return (
    <>
      <section className="page-head">
        <div><div className="eyebrow">Market Overview</div><h1>市场脉搏</h1><div className="page-sub">沪深主板今日 <strong>{formatNumber(overview.summary.upCount)} 家上涨</strong>，成交额 {formatAmount(overview.summary.amount)}。</div></div>
        <div className="head-actions">{!backendOnline ? <div className="offline-badge">API 未连接 · 离线快照</div> : null}<div className="demo-tag"><i /> 收盘数据 · {overview.date || "--"}</div></div>
      </section>

      <section className="hero-grid">
        <MarketChart history={history} summary={overview.summary} />
        <article className="card breadth-card">
          <div className="card-title">涨跌分布</div><div className="card-caption">全市场 {formatNumber(overview.summary.stockCount)} 只活跃主板股票</div>
          <div className="donut-wrap"><div className="donut" style={{ background: `conic-gradient(var(--up) 0 ${upRatio}%, #4a566a ${upRatio}% ${upRatio + flatRatio}%, var(--down) ${upRatio + flatRatio}% 100%)` }}><div className="donut-center"><strong>{upRatio.toFixed(1)}%</strong><span>上涨占比</span></div></div><div className="breadth-legend"><div className="breadth-row"><i className="legend-up" /><span>上涨</span><b>{formatNumber(overview.summary.upCount)}</b></div><div className="breadth-row"><i className="legend-flat" /><span>平盘</span><b>{formatNumber(overview.summary.flatCount)}</b></div><div className="breadth-row"><i className="legend-down" /><span>下跌</span><b>{formatNumber(overview.summary.downCount)}</b></div></div></div>
          <div className="breadth-bar"><div className="breadth-bar-head"><span>涨跌家数对比</span><span>涨跌比 {overview.summary.downCount ? (overview.summary.upCount / overview.summary.downCount).toFixed(1) : "--"} : 1</span></div><div className="breadth-track"><i className="up" style={{ width: `${upRatio}%` }} /><i className="flat" style={{ width: `${flatRatio}%` }} /><i className="down" style={{ width: `${downRatio}%` }} /></div></div>
        </article>
      </section>

      <section className="metric-row">
        <div className="metric"><div className="metric-icon up"><ArrowUpIcon width="16" height="16" /></div><div><div className="metric-label">上涨家数</div><div className="metric-value">{formatNumber(overview.summary.upCount)}</div></div><div className="metric-meta">{upRatio.toFixed(1)}%</div></div>
        <div className="metric"><div className="metric-icon down"><ArrowDownIcon width="16" height="16" /></div><div><div className="metric-label">下跌家数</div><div className="metric-value">{formatNumber(overview.summary.downCount)}</div></div><div className="metric-meta">{downRatio.toFixed(1)}%</div></div>
        <div className="metric"><div className="metric-icon gold"><ChartIcon width="16" height="16" /></div><div><div className="metric-label">成交额</div><div className="metric-value">{formatAmount(overview.summary.amount)}</div></div><div className="metric-meta">{formatDate(overview.date)}</div></div>
        <div className="metric"><div className="metric-icon"><PulseIcon width="16" height="16" /></div><div><div className="metric-label">平均涨跌幅</div><div className="metric-value">{formatPct(lastHistory?.averagePctChange ?? 0)}</div></div><div className="metric-meta">全市场</div></div>
      </section>

      <section className="content-grid">
        <RankingsPanel overview={overview} query="" onSelect={(stock) => router.push(`/stocks/${stock.code}`)} />
        <div className="right-stack">
          <article className="card active-card"><div className="card-title">成交额前列</div><div className="card-caption">大资金关注标的 · 点击查看详情</div><div className="active-list">{overview.active.slice(0, 4).map((stock) => <Link key={stock.code} className="active-row" href={`/stocks/${stock.code}`}><div><div className="active-name">{stock.name}</div><div className="active-code">{stock.code}.{stock.exchange}</div></div><div className="active-amount">{formatAmount(stock.amount)}</div><div className={`active-pct ${stock.pctChange >= 0 ? "up-text" : "down-text"}`}>{formatPct(stock.pctChange)}</div></Link>)}</div></article>
          <article className="card status-card" id="data-pulse"><div className="status-header"><div className="card-title">数据脉搏</div><div className={sync?.lastError ? "status-good warning" : "status-good"}><i /> {sync?.running ? "同步中" : sync?.lastError ? "需关注" : "正常"}</div></div><div className="status-main"><div className="status-orbit"><span /></div><div className="status-value"><strong>{formatNumber(database?.active)} / {formatNumber(database?.count)}</strong><span>活跃股票 / 股票总数</span></div></div><div className="status-grid"><div className="status-cell"><span>最近同步</span><b>{formatDateTime(lastRun?.finishedAt || lastRun?.startedAt || sync?.finishedAt)}</b></div><div className="status-cell"><span>历史覆盖</span><b>{formatNumber(database?.bars.tradingDays)} 个交易日</b></div><div className="status-cell"><span>板块缓存</span><b>{formatNumber(coverage)}% 完成</b></div><div className="status-cell"><span>数据源</span><b>{database?.active ? "Eastmoney" : "本地快照"}</b></div></div></article>
        </div>
      </section>
    </>
  );
}
