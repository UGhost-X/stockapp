"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDate, formatNumber } from "@/lib/format";
import type { MarketHistoryPoint, MarketSummary } from "@/lib/types";

type RangeKey = "5" | "20" | "60";

const rangeLabels: Record<RangeKey, string> = { "5": "5日", "20": "20日", "60": "60日" };
const chartWidth = 760;
const chartHeight = 196;
const paddingX = 12;
const paddingTop = 14;
const paddingBottom = 16;

interface MarketChartProps {
  history: MarketHistoryPoint[];
  summary: MarketSummary;
}

export default function MarketChart({ history, summary }: MarketChartProps) {
  const [range, setRange] = useState<RangeKey>("20");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const points = useMemo(() => {
    const count = Number(range);
    return history.slice(-count);
  }, [history, range]);

  const geometry = useMemo(() => {
    if (!points.length) return null;
    const ratios = points.map((point) => point.upRatio);
    const min = Math.max(0, Math.min(...ratios) - 5);
    const max = Math.min(100, Math.max(...ratios) + 5);
    const span = Math.max(1, max - min);
    const average = ratios.reduce((total, value) => total + value, 0) / ratios.length;
    const coords = points.map((point, index) => {
      const x = paddingX + (index / Math.max(1, points.length - 1)) * (chartWidth - paddingX * 2);
      const y = paddingTop + (1 - (point.upRatio - min) / span) * (chartHeight - paddingTop - paddingBottom);
      return { x, y };
    });
    const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
    const area = `${line} V${chartHeight} H${coords[0].x.toFixed(2)} Z`;
    const averageY = paddingTop + (1 - (average - min) / span) * (chartHeight - paddingTop - paddingBottom);
    return { coords, line, area, average, averageY };
  }, [points]);

  const latest = points.at(-1);
  const previous = points.at(-2);
  const latestRatio = latest?.upRatio ?? (summary.stockCount ? summary.upCount / summary.stockCount * 100 : 0);
  const dailyDelta = latest && previous ? latest.upRatio - previous.upRatio : 0;
  const rangeDelta = latest && points[0] ? latest.upRatio - points[0].upRatio : 0;
  const activeIndex = hoverIndex ?? -1;
  const activePoint = activeIndex >= 0 ? points[activeIndex] : undefined;
  const activeCoord = activeIndex >= 0 ? geometry?.coords[activeIndex] : undefined;
  const activeTooltipLeft = activeCoord ? Math.max(9, Math.min(91, activeCoord.x / chartWidth * 100)) : 50;
  const activeTooltipTop = activeCoord ? Math.max(82, activeCoord.y - 8) : 82;

  useEffect(() => {
    setHoverIndex(null);
  }, [points.length, range]);

  function updateHover(clientX: number) {
    const svg = svgRef.current;
    if (!svg || !points.length) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const localX = (clientX - rect.left) / rect.width * chartWidth;
    const ratio = Math.max(0, Math.min(1, (localX - paddingX) / (chartWidth - paddingX * 2)));
    setHoverIndex(Math.round(ratio * Math.max(0, points.length - 1)));
  }

  function handleKeyDown(event: React.KeyboardEvent<SVGSVGElement>) {
    if (!points.length) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setHoverIndex(Math.min(points.length - 1, activeIndex + 1));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setHoverIndex(Math.max(0, activeIndex - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setHoverIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setHoverIndex(points.length - 1);
    } else if (event.key === "Escape") {
      setHoverIndex(null);
      svgRef.current?.blur();
    }
  }

  const labelIndexes = points.length
    ? [...new Set([0, Math.floor((points.length - 1) / 4), Math.floor((points.length - 1) / 2), Math.floor((points.length - 1) * 3 / 4), points.length - 1])]
    : [];

  return (
    <article className="card hero-chart" id="market-overview">
      <div className="card-head">
        <div>
          <div className="card-kicker"><i className="live" /> 市场宽度 <span className="range-chip">上涨占比</span></div>
          <div className="index-value">
            <strong>{latestRatio.toFixed(1)}%</strong>
            <span className={`change-pill ${dailyDelta < 0 ? "down" : ""}`}>
              {dailyDelta >= 0 ? "+" : ""}{dailyDelta.toFixed(1)}pt
            </span>
          </div>
          <div className="index-caption">
            较前一交易日 <span>{previous ? formatDate(previous.tradeDate) : "--"}</span> · 区间变化 {rangeDelta >= 0 ? "+" : ""}{rangeDelta.toFixed(1)}pt · 日线数据
          </div>
        </div>
        <div className="chart-tabs" aria-label="市场宽度时间范围">
          {(Object.keys(rangeLabels) as RangeKey[]).map((key) => (
            <button key={key} type="button" aria-pressed={range === key} className={range === key ? "active" : ""} onClick={() => setRange(key)}>
              {rangeLabels[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-wrap">
        <svg
          ref={svgRef}
          className="chart-svg"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          preserveAspectRatio="none"
          tabIndex={0}
          role="img"
          aria-label={`近${rangeLabels[range]}市场上涨占比走势，使用左右方向键查看每日数据`}
          onPointerMove={(event) => updateHover(event.clientX)}
          onPointerLeave={() => {
            if (document.activeElement !== svgRef.current) setHoverIndex(null);
          }}
          onFocus={() => setHoverIndex(points.length ? points.length - 1 : null)}
          onKeyDown={handleKeyDown}
        >
          <defs>
            <linearGradient id="breadthArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#51d7ff" stopOpacity=".28" />
              <stop offset="1" stopColor="#51d7ff" stopOpacity="0" />
            </linearGradient>
            <filter id="breadthGlow"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            <pattern id="breadthGrid" width="76" height="39" patternUnits="userSpaceOnUse"><path d="M76 0H0V39" fill="none" stroke="#6985a6" strokeOpacity=".07" strokeWidth="1" /></pattern>
          </defs>
          <rect width={chartWidth} height={chartHeight} fill="url(#breadthGrid)" />
          {geometry ? (
            <>
              <path d={geometry.area} fill="url(#breadthArea)" />
              <line x1={paddingX} x2={chartWidth - paddingX} y1={geometry.averageY} y2={geometry.averageY} stroke="#60768d" strokeWidth="1" strokeDasharray="4 5" opacity=".72" />
              <path d={geometry.line} fill="none" stroke="#51d7ff" strokeWidth="1.8" filter="url(#breadthGlow)" />
              {activeCoord ? (
                <g>
                  <line x1={activeCoord.x} x2={activeCoord.x} y1="0" y2={chartHeight} stroke="#51d7ff" strokeOpacity=".34" strokeDasharray="3 4" />
                  <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill="#07101c" stroke="#51d7ff" strokeWidth="2" />
                </g>
              ) : null}
            </>
          ) : (
            <text x="380" y="102" fill="#75869b" textAnchor="middle" fontSize="12">暂无历史行情</text>
          )}
        </svg>

        {activePoint && geometry ? (
          <div className="chart-tooltip" style={{ left: `${activeTooltipLeft}%`, top: `${activeTooltipTop}px` }}>
            <div className="tip-head"><span>{activePoint.tradeDate}</span><span>{rangeLabels[range]}</span></div>
            <div className="tip-value">{activePoint.upRatio.toFixed(1)}%</div>
            <div className="tip-delta up">上涨 {formatNumber(activePoint.upCount)} / 下跌 {formatNumber(activePoint.downCount)}</div>
          </div>
        ) : null}
      </div>

      <div className="chart-labels">
        {labelIndexes.map((index) => <span key={`${points[index]?.tradeDate}-${index}`}>{formatDate(points[index]?.tradeDate)}</span>)}
      </div>
      <div className="chart-legend">
        <span><i /> 上涨占比</span>
        <span><i /> 区间均值 {geometry ? `${geometry.average.toFixed(1)}%` : "--"}</span>
        <span className="chart-hint"><kbd>←</kbd><kbd>→</kbd> 查看每日数据</span>
      </div>
    </article>
  );
}
