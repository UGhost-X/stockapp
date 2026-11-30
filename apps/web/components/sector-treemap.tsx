"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatAmount, formatPct } from "@/lib/format";
import type { MarketSector } from "@/lib/types";

interface Rect { x: number; y: number; w: number; h: number }
interface WeightedSector { data: MarketSector; value: number; area: number }
interface Tile { data: MarketSector; x: number; y: number; w: number; h: number }

function worstRatio(row: WeightedSector[], side: number): number {
  if (!row.length) return Infinity;
  const sum = row.reduce((total, item) => total + item.area, 0);
  const max = Math.max(...row.map((item) => item.area));
  const min = Math.min(...row.map((item) => item.area));
  if (!min || !sum || !side) return Infinity;
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

function squarify(sectors: MarketSector[], width: number, height: number, sizeBy: "marketCap" | "turnover"): Tile[] {
  if (!sectors.length || width <= 0 || height <= 0) return [];
  const total = sectors.reduce((sum, sector) => sum + Math.max(1, Number(sizeBy === "turnover" ? sector.turnover : sector.marketCap) || 1), 0);
  const areaScale = width * height / total;
  const queue: WeightedSector[] = sectors
    .map((sector) => ({ data: sector, value: Math.max(1, Number(sizeBy === "turnover" ? sector.turnover : sector.marketCap) || 1), area: 0 }))
    .sort((a, b) => b.value - a.value)
    .map((item) => ({ ...item, area: Math.max(1, item.value * areaScale) }));
  const tiles: Tile[] = [];

  function layoutRow(row: WeightedSector[], rect: Rect): Rect {
    const rowArea = row.reduce((sum, item) => sum + item.area, 0);
    if (rect.w >= rect.h) {
      const rowWidth = Math.min(rect.w, rowArea / Math.max(1, rect.h));
      let y = rect.y;
      row.forEach((item) => {
        const tileHeight = Math.min(rect.h, item.area / Math.max(1, rowWidth));
        tiles.push({ data: item.data, x: rect.x, y, w: rowWidth, h: tileHeight });
        y += tileHeight;
      });
      return { x: rect.x + rowWidth, y: rect.y, w: Math.max(0, rect.w - rowWidth), h: rect.h };
    }
    const rowHeight = Math.min(rect.h, rowArea / Math.max(1, rect.w));
    let x = rect.x;
    row.forEach((item) => {
      const tileWidth = Math.min(rect.w, item.area / Math.max(1, rowHeight));
      tiles.push({ data: item.data, x, y: rect.y, w: tileWidth, h: rowHeight });
      x += tileWidth;
    });
    return { x: rect.x, y: rect.y + rowHeight, w: rect.w, h: Math.max(0, rect.h - rowHeight) };
  }

  function recurse(remaining: WeightedSector[], rect: Rect) {
    if (!remaining.length || rect.w <= 0 || rect.h <= 0) return;
    if (remaining.length === 1) {
      tiles.push({ data: remaining[0].data, ...rect });
      return;
    }
    const side = Math.min(rect.w, rect.h);
    const row: WeightedSector[] = [];
    let index = 0;
    while (index < remaining.length) {
      const candidate = [...row, remaining[index]];
      if (!row.length || worstRatio(candidate, side) <= worstRatio(row, side)) {
        row.push(remaining[index]);
        index += 1;
      } else break;
    }
    recurse(remaining.slice(index), layoutRow(row, rect));
  }

  recurse(queue, { x: 0, y: 0, w: width, h: height });
  return tiles;
}

function heatColor(value: number | null): string {
  const pct = Number(value || 0);
  const strength = Math.min(1, Math.abs(pct) / 6);
  if (pct > 0) return `rgba(${Math.round(112 + 56 * strength)},${Math.round(29 + 12 * strength)},${Math.round(43 + 15 * strength)},${.34 + strength * .56})`;
  if (pct < 0) return `rgba(${Math.round(12 + 12 * strength)},${Math.round(88 + 54 * strength)},${Math.round(68 + 44 * strength)},${.32 + strength * .54})`;
  return "rgba(77,90,109,.55)";
}

interface SectorTreemapProps {
  sectors: MarketSector[];
  selectedCode?: string | null;
  sizeBy?: "marketCap" | "turnover";
  onSelect: (sector: MarketSector) => void;
  full?: boolean;
}

export default function SectorTreemap({ sectors, selectedCode, sizeBy = "marketCap", onSelect, full = false }: SectorTreemapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const tiles = useMemo(() => squarify(sectors, size.width, size.height, sizeBy), [sectors, size, sizeBy]);

  return (
    <div ref={containerRef} className={`p2-treemap ${full ? "full" : ""}`}>
      {tiles.map((tile) => {
        const width = Math.max(0, tile.w - 2);
        const height = Math.max(0, tile.h - 2);
        if (width < 4 || height < 4) return null;
        const compact = width < 145 || height < 76;
        const tiny = width < 90 || height < 52;
        return (
          <button
            key={tile.data.code}
            type="button"
            className={`p2-heat-tile ${compact ? "small" : ""} ${tiny ? "tiny" : ""} ${selectedCode === tile.data.code ? "selected" : ""}`}
            style={{ left: tile.x + 1, top: tile.y + 1, width, height, background: heatColor(tile.data.pctChange) }}
            title={`${tile.data.name} ${formatPct(tile.data.pctChange)} · ${formatAmount(tile.data.marketCap)}`}
            aria-label={`${tile.data.name} ${formatPct(tile.data.pctChange)}`}
            onClick={() => onSelect(tile.data)}
          >
            <span className="p2-tile-name">{tile.data.name}</span>
            <span className="p2-tile-pct">{formatPct(tile.data.pctChange)}</span>
            <span className="p2-tile-meta">{formatAmount(tile.data.marketCap)} · {tile.data.upCount}涨/{tile.data.downCount}跌</span>
          </button>
        );
      })}
    </div>
  );
}
