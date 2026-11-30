"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatAmount, formatCompactNumber, formatPct } from "@/lib/format";
import type { Bar, IntradayBar } from "@/lib/types";

export type ChartPeriod = "intraday" | "day" | "week" | "month";

interface ChartBar extends Bar {
  pct: number;
  volumeValue: number;
}

interface StockPriceChartProps {
  intraday: IntradayBar[];
  bars: Bar[];
  preClose: number | null;
  period: ChartPeriod;
  maPeriods: number[];
}

interface ChartView { start: number; end: number }

const WIDTH = 980;
const HEIGHT = 430;
const LEFT = 14;
const RIGHT = 72;
const TOP = 18;
const PRICE_BOTTOM = 300;
const VOLUME_TOP = 322;
const VOLUME_BOTTOM = 407;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PRICE_HEIGHT = PRICE_BOTTOM - TOP;
const VOLUME_HEIGHT = VOLUME_BOTTOM - VOLUME_TOP;
const MA_COLORS = ["#f7c96b", "#5d8cff", "#a476ff", "#51d7ff"];

function aggregateBars(bars: Bar[], groupSize: number): ChartBar[] {
  const result: ChartBar[] = [];
  for (let index = 0; index < bars.length; index += groupSize) {
    const group = bars.slice(index, index + groupSize);
    const first = group[0];
    const last = group[group.length - 1];
    result.push({
      ...last,
      open: first.open,
      close: last.close,
      high: Math.max(...group.map((item) => item.high)),
      low: Math.min(...group.map((item) => item.low)),
      volume: group.reduce((sum, item) => sum + (item.volume || 0), 0),
      amount: group.reduce((sum, item) => sum + (item.amount || 0), 0),
      pct: first.open ? (last.close - first.open) / first.open * 100 : 0,
      volumeValue: group.reduce((sum, item) => sum + (item.volume || 0), 0),
    });
  }
  return result;
}

function movingAverage(bars: ChartBar[], length: number): Array<number | null> {
  let rolling = 0;
  return bars.map((bar, index) => {
    rolling += bar.close;
    if (index >= length) rolling -= bars[index - length].close;
    return index >= length - 1 ? rolling / length : null;
  });
}

function pathFromPoints(points: Array<[number, number] | null>): string {
  let started = false;
  return points.map((point) => {
    if (!point) return "";
    const command = started ? "L" : "M";
    started = true;
    return `${command}${point[0].toFixed(2)} ${point[1].toFixed(2)}`;
  }).join(" ");
}

export default function StockPriceChart({ intraday, bars, preClose, period, maPeriods }: StockPriceChartProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; view: ChartView } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{ index: number; left: number; top: number } | null>(null);
  const [view, setView] = useState<ChartView>({ start: 0, end: 0 });

  const base = useMemo(() => {
    if (period === "intraday") {
      return {
        type: "intraday" as const,
        rows: intraday,
        maSeries: [] as Array<Array<number | null>>,
      };
    }
    const source = period === "day"
      ? bars.map((bar) => ({ ...bar, pct: bar.pctChange, volumeValue: bar.volume }))
      : aggregateBars(bars, period === "week" ? 5 : 20);
    return {
      type: "bars" as const,
      rows: source,
      maSeries: maPeriods.map((length) => movingAverage(source, Math.max(2, Math.min(500, length)))),
    };
  }, [bars, intraday, maPeriods, period]);

  useEffect(() => {
    setView({ start: 0, end: base.rows.length });
    setHover(null);
    dragRef.current = null;
    setDragging(false);
  }, [base.rows.length, bars, period]);

  const total = base.rows.length;
  const start = Math.max(0, Math.min(view.start, Math.max(0, total - 1)));
  const end = Math.max(start + 1, Math.min(view.end || total, total));
  const visibleRows = base.rows.slice(start, end);

  const chart = useMemo(() => {
    if (!visibleRows.length) return null;
    if (base.type === "intraday") {
      const rows = visibleRows as IntradayBar[];
      const floor = Math.min(...rows.map((row) => row.price), ...rows.map((row) => row.average), preClose || Infinity);
      const ceiling = Math.max(...rows.map((row) => row.price), ...rows.map((row) => row.average), preClose || -Infinity);
      const span = Math.max(0.01, ceiling - floor);
      const y = (value: number) => TOP + (1 - (value - floor) / span) * PRICE_HEIGHT;
      const step = PLOT_WIDTH / Math.max(1, rows.length - 1);
      const pricePoints: Array<[number, number]> = rows.map((row, index) => [LEFT + index * step, y(row.price)]);
      const averagePoints: Array<[number, number]> = rows.map((row, index) => [LEFT + index * step, y(row.average)]);
      const line = pathFromPoints(pricePoints);
      return {
        type: "intraday" as const,
        rows,
        y,
        step,
        xOf: (index: number) => LEFT + index * step,
        yOf: (index: number) => y(rows[index].price),
        floor,
        ceiling,
        priceLine: line,
        area: `${line} V${PRICE_BOTTOM} H${LEFT} Z`,
        averageLine: pathFromPoints(averagePoints),
        preCloseY: preClose ? y(preClose) : null,
        maSeries: [] as Array<Array<number | null>>,
      };
    }
    const rows = visibleRows as ChartBar[];
    const visibleMa = base.maSeries.map((series) => series.slice(start, end));
    const values = rows.flatMap((bar, index) => [bar.high, bar.low, ...visibleMa.map((series) => series[index])].filter((value): value is number => value != null));
    const floor = Math.min(...values);
    const ceiling = Math.max(...values);
    const span = Math.max(0.01, ceiling - floor);
    const y = (value: number) => TOP + (1 - (value - floor) / span) * PRICE_HEIGHT;
    const step = PLOT_WIDTH / rows.length;
    return {
      type: "bars" as const,
      rows,
      y,
      step,
      xOf: (index: number) => LEFT + step * (index + 0.5),
      yOf: (index: number) => y(rows[index].close),
      floor,
      ceiling,
      maSeries: visibleMa,
    };
  }, [base.maSeries, base.type, preClose, start, end, visibleRows]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || base.type !== "bars") return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const count = end - start;
      if (!count || total < 20) return;
      const rect = svg.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const factor = event.deltaY < 0 ? .78 : 1.28;
      const nextCount = Math.max(20, Math.min(total, Math.round(count * factor)));
      if (nextCount === count) return;
      const anchor = start + fraction * (count - 1);
      const nextStart = Math.max(0, Math.min(total - nextCount, Math.round(anchor - fraction * (nextCount - 1))));
      setView({ start: nextStart, end: nextStart + nextCount });
      setHover(null);
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [base.type, end, start, total]);

  function applyView(nextStart: number, count: number) {
    if (base.type !== "bars" || !total) return;
    const nextCount = Math.max(20, Math.min(total, Math.round(count)));
    const clampedStart = Math.max(0, Math.min(total - nextCount, Math.round(nextStart)));
    setView({ start: clampedStart, end: clampedStart + nextCount });
    setHover(null);
  }

  function zoomAt(fraction: number, factor: number) {
    const count = end - start;
    const nextCount = Math.max(20, Math.min(total, Math.round(count * factor)));
    if (nextCount === count) return;
    const anchor = start + Math.max(0, Math.min(1, fraction)) * (count - 1);
    applyView(anchor - fraction * (nextCount - 1), nextCount);
  }

  function resetView() {
    applyView(0, total);
  }

  function handleMove(clientX: number, rect: DOMRect) {
    if (!chart || dragging) return;
    const x = (clientX - rect.left) / rect.width * WIDTH;
    const offset = chart.type === "bars" ? 0.5 : 0;
    const index = Math.max(0, Math.min(chart.rows.length - 1, Math.round((x - LEFT) / chart.step - offset)));
    const shell = shellRef.current?.getBoundingClientRect();
    if (!shell) return;
    const px = chart.xOf(index) / WIDTH * rect.width + rect.left - shell.left;
    const py = chart.yOf(index) / HEIGHT * rect.height + rect.top - shell.top;
    setHover({ index, left: Math.max(4, Math.min(shell.width - 183, px + 12)), top: Math.max(4, Math.min(shell.height - 90, py - 54)) });
  }

  if (!chart) return <div className="p2-chart-shell" style={{ display: "grid", placeItems: "center", color: "var(--subtle)", fontSize: 11 }}>暂无图表数据</div>;

  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const value = chart.ceiling - (chart.ceiling - chart.floor) * index / 4;
    const y = TOP + PRICE_HEIGHT * index / 4;
    return <g key={index}><line x1={LEFT} x2={WIDTH - RIGHT} y1={y} y2={y} stroke="#6985a6" strokeOpacity=".1" /><text x={WIDTH - RIGHT + 7} y={y + 3} fill="#52657c" fontSize="9">{value.toFixed(2)}</text></g>;
  });
  const hoveredRow = hover ? chart.rows[hover.index] : null;
  const hoveredIntraday = hoveredRow as IntradayBar | null;
  const hoveredBar = hoveredRow as ChartBar | null;
  const hoverX = hover ? chart.xOf(hover.index) : 0;
  const hoverY = hover ? chart.yOf(hover.index) : 0;
  const visibleCount = end - start;

  return (
    <div ref={shellRef} className={`p2-chart-shell ${base.type === "bars" ? "zoomable" : ""} ${dragging ? "dragging" : ""}`}>
      {base.type === "bars" ? (
        <div className="p2-chart-zoom-controls">
          <span>{visibleCount} / {total}</span>
          <button type="button" onClick={() => zoomAt(.5, 1.35)} title="缩小">−</button>
          <button type="button" onClick={() => zoomAt(.5, .74)} title="放大">＋</button>
          <button type="button" onClick={resetView} title="显示当前区间全部数据">重置</button>
        </div>
      ) : null}
      <svg
        ref={svgRef}
        className="p2-chart-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        tabIndex={0}
        aria-label="个股价格走势图，滚轮缩放，拖拽平移，悬停查看详细行情"
        onPointerDown={(event) => {
          if (base.type !== "bars") return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { x: event.clientX, view: { start, end } };
          setDragging(true);
          setHover(null);
        }}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          if (dragRef.current && base.type === "bars") {
            const drag = dragRef.current;
            const deltaBars = Math.round((event.clientX - drag.x) / Math.max(1, rect.width) * (drag.view.end - drag.view.start));
            applyView(drag.view.start - deltaBars, drag.view.end - drag.view.start);
          } else {
            handleMove(event.clientX, rect);
          }
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          dragRef.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => { dragRef.current = null; setDragging(false); }}
        onPointerLeave={() => { if (!dragging) setHover(null); }}
        onKeyDown={(event) => {
          if (base.type === "bars" && (event.key === "+" || event.key === "=")) { event.preventDefault(); zoomAt(.5, .74); }
          if (base.type === "bars" && event.key === "-") { event.preventDefault(); zoomAt(.5, 1.35); }
          if (base.type === "bars" && event.key === "0") { event.preventDefault(); resetView(); }
          if (!hover) return;
          if (event.key === "ArrowRight") setHover({ ...hover, index: Math.min(chart.rows.length - 1, hover.index + 1) });
          if (event.key === "ArrowLeft") setHover({ ...hover, index: Math.max(0, hover.index - 1) });
        }}
      >
        <defs><linearGradient id="p2-intraday-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#51d7ff" stopOpacity=".26" /><stop offset="1" stopColor="#51d7ff" stopOpacity="0" /></linearGradient><filter id="p2-chart-glow"><feGaussianBlur stdDeviation="2.5" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        {gridLines}
        {chart.type === "intraday" ? (
          <>{chart.preCloseY ? <line x1={LEFT} x2={WIDTH - RIGHT} y1={chart.preCloseY} y2={chart.preCloseY} stroke="#72859b" strokeOpacity=".45" strokeDasharray="4 5" /> : null}<path d={chart.area} fill="url(#p2-intraday-area)" /><path d={chart.priceLine} fill="none" stroke="#51d7ff" strokeWidth="2" filter="url(#p2-chart-glow)" /><path d={chart.averageLine} fill="none" stroke="#f7c96b" strokeWidth="1.2" opacity=".85" /></>
        ) : (
          <><line x1={LEFT} x2={WIDTH - RIGHT} y1={VOLUME_TOP} y2={VOLUME_TOP} stroke="#6985a6" strokeOpacity=".1" />
            {chart.rows.map((bar, index) => {
              const x = chart.xOf(index);
              const candleWidth = Math.max(1, Math.min(14, chart.step * .58));
              const color = bar.close >= bar.open ? "#ff6472" : "#2bd19a";
              const bodyY = chart.y(Math.max(bar.open, bar.close));
              const bodyHeight = Math.max(1, Math.abs(chart.y(bar.open) - chart.y(bar.close)));
              const volumeMax = Math.max(...chart.rows.map((item) => item.volumeValue));
              const volumeHeight = Math.max(1, bar.volumeValue / volumeMax * VOLUME_HEIGHT);
              return <g key={`${bar.tradeDate}-${index}`}><line x1={x} x2={x} y1={chart.y(bar.high)} y2={chart.y(bar.low)} stroke={color} /><rect x={x - candleWidth / 2} y={bodyY} width={candleWidth} height={bodyHeight} fill={color} opacity=".82" /><rect x={x - candleWidth / 2} y={VOLUME_BOTTOM - volumeHeight} width={candleWidth} height={volumeHeight} fill={color} opacity=".42" /></g>;
            })}
            {chart.maSeries.map((series, maIndex) => <path key={`${maPeriods[maIndex]}-${maIndex}`} d={pathFromPoints(series.map((value, index) => value == null ? null : [chart.xOf(index), chart.y(value)]))} fill="none" stroke={MA_COLORS[maIndex]} strokeWidth="1.2" opacity=".86" />)}
          </>
        )}
        <text data-chart-start x={LEFT} y="426" fill="#52657c" fontSize="9">{chart.type === "intraday" ? chart.rows[0].minute : chart.rows[0].tradeDate.slice(5)}</text>
        <text data-chart-end x={WIDTH - RIGHT} y="426" fill="#52657c" fontSize="9" textAnchor="end">{chart.type === "intraday" ? chart.rows[chart.rows.length - 1].minute : chart.rows[chart.rows.length - 1].tradeDate.slice(5)}</text>
        {hover ? <g><line x1={hoverX} x2={hoverX} y1={TOP} y2={VOLUME_BOTTOM} stroke="#51d7ff" strokeOpacity=".38" strokeDasharray="3 4" /><line x1={LEFT} x2={WIDTH - RIGHT} y1={hoverY} y2={hoverY} stroke="#51d7ff" strokeOpacity=".25" strokeDasharray="3 4" /><circle cx={hoverX} cy={hoverY} r="4" fill="#07101c" stroke="#51d7ff" strokeWidth="2" /></g> : null}
      </svg>
      {hover && chart.type === "intraday" && hoveredIntraday ? <div className="p2-chart-tip" style={{ left: hover.left, top: hover.top }}><strong>{hoveredIntraday.minute}</strong><span>价格 <b>{hoveredIntraday.price.toFixed(2)}</b> · 均价 <b>{hoveredIntraday.average.toFixed(2)}</b></span><span>成交量 {formatCompactNumber(hoveredIntraday.volume)} · 成交额 {formatAmount(hoveredIntraday.amount)}</span></div> : null}
      {hover && chart.type === "bars" && hoveredBar ? <div className="p2-chart-tip" style={{ left: hover.left, top: hover.top }}><strong>{hoveredBar.tradeDate}</strong><span>开 <b>{hoveredBar.open.toFixed(2)}</b> 高 <b>{hoveredBar.high.toFixed(2)}</b></span><span>低 <b>{hoveredBar.low.toFixed(2)}</b> 收 <b>{hoveredBar.close.toFixed(2)}</b></span><span className={hoveredBar.pct >= 0 ? "p2-up" : "p2-down"}>涨跌 {formatPct(hoveredBar.pct)}</span><span>成交额 {formatAmount(hoveredBar.amount)}</span></div> : null}
    </div>
  );
}
