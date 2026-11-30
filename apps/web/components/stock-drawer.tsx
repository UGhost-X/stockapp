"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatAmount, formatCompactNumber, formatPct, formatPrice } from "@/lib/format";
import type { Bar, BarsResponse, SnapshotStock, StockQuote } from "@/lib/types";
import { CloseIcon, CopyIcon, InfoIcon } from "./icons";

interface StockDrawerProps {
  stock: StockQuote;
  watched: boolean;
  onClose: () => void;
  onToggleWatch: (stock: StockQuote) => void;
  onToast: (message: string) => void;
}

function sparkline(bars: Bar[]) {
  if (bars.length < 2) return null;
  const width = 360;
  const height = 110;
  const padding = 8;
  const closes = bars.map((bar) => bar.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = Math.max(0.01, max - min);
  const coords = bars.map((bar, index) => ({
    x: padding + index / (bars.length - 1) * (width - padding * 2),
    y: padding + (1 - (bar.close - min) / span) * (height - padding * 2),
  }));
  const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  return { line, area: `${line} V${height} H${padding} Z`, min, max };
}

export default function StockDrawer({ stock, watched, onClose, onToggleWatch, onToast }: StockDrawerProps) {
  const [bars, setBars] = useState<Bar[]>([]);
  const [loading, setLoading] = useState(true);
  const [barsError, setBarsError] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const details = stock as Partial<SnapshotStock>;

  useEffect(() => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add("drawer-open");
    drawerRef.current?.querySelector<HTMLButtonElement>(".drawer-close")?.focus();
    return () => {
      document.body.classList.remove("drawer-open");
      previousFocus.current?.focus();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setBarsError(false);
    fetch(`/api/v1/stocks/${stock.code}/bars?limit=60`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`bars ${response.status}`);
        return (await response.json()) as BarsResponse;
      })
      .then((data) => setBars([...data.items].reverse()))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setBars([]);
        setBarsError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [stock.code]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const buttons = [...drawerRef.current.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const chart = useMemo(() => sparkline(bars), [bars]);

  async function copyCode() {
    const code = `${stock.code}.${stock.exchange}`;
    try {
      await navigator.clipboard.writeText(code);
      onToast(`已复制股票代码 ${code}`);
    } catch {
      onToast(`股票代码：${code}`);
    }
  }

  return (
    <>
      <div className="drawer-backdrop" aria-hidden="true" onClick={onClose} />
      <aside ref={drawerRef} className="stock-drawer is-open" role="dialog" aria-modal="true" aria-labelledby="drawerStockName">
        <div className="drawer-top">
          <span className="drawer-eyebrow">EQUITY SNAPSHOT</span>
          <button type="button" className="drawer-close" aria-label="关闭个股详情" onClick={onClose}><CloseIcon width="16" height="16" /></button>
        </div>
        <div className="drawer-stock">
          <div className="drawer-avatar" aria-hidden="true">{stock.name.replace("*", "").slice(0, 1)}</div>
          <div>
            <div className="drawer-name" id="drawerStockName">{stock.name}</div>
            <div className="drawer-code">{stock.code}.{stock.exchange} · {stock.tradeDate}</div>
          </div>
        </div>
        <div className="drawer-quote">
          <div className="drawer-quote-label">最新价 · 收盘</div>
          <div className="drawer-price-row">
            <strong className="drawer-price">{formatPrice(stock.close)}</strong>
            <span className={`drawer-change ${stock.pctChange >= 0 ? "up-text" : "down-text"}`}>{formatPct(stock.pctChange)}</span>
          </div>
          <div className="drawer-quote-meta">涨跌额 {stock.changeAmount >= 0 ? "+" : ""}{stock.changeAmount.toFixed(2)} · 数据来自收盘快照</div>
        </div>
        <section className="drawer-section">
          <div className="drawer-section-title">关键指标<span>{stock.exchange === "SH" ? "上证主板" : "深证主板"} · 人民币</span></div>
          <div className="drawer-stats">
            <div className="drawer-stat"><span>成交额</span><strong>{formatAmount(stock.amount)}</strong></div>
            <div className="drawer-stat"><span>换手率</span><strong>{formatPct(stock.turnover, 2, false)}</strong></div>
            <div className="drawer-stat"><span>总市值</span><strong>{formatCompactNumber(stock.marketCap)}</strong></div>
            <div className="drawer-stat"><span>振幅</span><strong>{details.amplitude != null ? formatPct(details.amplitude, 2, false) : "--"}</strong></div>
          </div>
        </section>
        <section className="drawer-section drawer-chart-section">
          <div className="drawer-section-title">近 60 个交易日<span>{loading ? "读取日线…" : barsError ? "日线不可用" : "真实日线"}</span></div>
          <div className="drawer-sparkline">
            {chart ? (
              <svg viewBox="0 0 360 110" preserveAspectRatio="none" role="img" aria-label={`${stock.name}近60个交易日收盘走势`}>
                <defs><linearGradient id={`stockArea-${stock.code}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={stock.pctChange >= 0 ? "#ff6472" : "#2bd19a"} stopOpacity=".22" /><stop offset="1" stopColor={stock.pctChange >= 0 ? "#ff6472" : "#2bd19a"} stopOpacity="0" /></linearGradient></defs>
                <path d={chart.area} fill={`url(#stockArea-${stock.code})`} />
                <path d={chart.line} fill="none" stroke={stock.pctChange >= 0 ? "#ff6472" : "#2bd19a"} strokeWidth="1.8" />
              </svg>
            ) : <div className="drawer-chart-empty">{loading ? "正在加载日线数据" : "暂无可用日线数据"}</div>}
          </div>
          {chart ? <div className="drawer-chart-scale"><span>低 {formatPrice(chart.min)}</span><span>高 {formatPrice(chart.max)}</span></div> : null}
        </section>
        <div className="drawer-note"><InfoIcon width="14" height="14" /><span>本页使用最近收盘快照与历史日线，不构成实时行情或投资建议。</span></div>
        <div className="drawer-actions">
          <button type="button" className={`drawer-action primary ${watched ? "is-watched" : ""}`} onClick={() => onToggleWatch(stock)}>{watched ? "已加入观察 · 点击移出" : "加入观察"}</button>
          <button type="button" className="drawer-action secondary" onClick={copyCode}><CopyIcon width="14" height="14" /> 复制代码</button>
        </div>
      </aside>
    </>
  );
}
