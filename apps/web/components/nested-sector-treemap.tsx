"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatAmount, formatPct } from "@/lib/format";
import type { NestedSector, SectorMember } from "@/lib/types";

interface Rect { x: number; y: number; w: number; h: number }
interface Item { data: NestedSector | SectorMember; value: number; area: number }
interface Tile { data: NestedSector | SectorMember; x: number; y: number; w: number; h: number }

function worst(row: Item[], side: number): number {
  if (!row.length) return Infinity;
  const sum = row.reduce((total, item) => total + item.area, 0);
  const max = Math.max(...row.map((item) => item.area));
  const min = Math.min(...row.map((item) => item.area));
  if (!sum || !min) return Infinity;
  return Math.max(side * side * max / (sum * sum), sum * sum / (side * side * min));
}

function squarify<T extends NestedSector | SectorMember>(data: T[], valueOf: (item: T) => number, rect: Rect): Tile[] {
  if (!data.length || rect.w <= 0 || rect.h <= 0) return [];
  const values = data.map((item) => ({ data: item, value: Math.max(1, valueOf(item)), area: 0 })).sort((a, b) => b.value - a.value);
  const total = values.reduce((sum, item) => sum + item.value, 0);
  const scale = rect.w * rect.h / total;
  values.forEach((item) => { item.area = Math.max(1, item.value * scale); });
  const tiles: Tile[] = [];

  function placeRow(row: Item[], areaRect: Rect): Rect {
    const area = row.reduce((sum, item) => sum + item.area, 0);
    if (areaRect.w >= areaRect.h) {
      const width = Math.min(areaRect.w, area / Math.max(1, areaRect.h));
      let y = areaRect.y;
      row.forEach((item) => {
        const height = Math.min(areaRect.h, item.area / Math.max(1, width));
        tiles.push({ data: item.data, x: areaRect.x, y, w: width, h: height });
        y += height;
      });
      return { x: areaRect.x + width, y: areaRect.y, w: Math.max(0, areaRect.w - width), h: areaRect.h };
    }
    const height = Math.min(areaRect.h, area / Math.max(1, areaRect.w));
    let x = areaRect.x;
    row.forEach((item) => {
      const width = Math.min(areaRect.w, item.area / Math.max(1, height));
      tiles.push({ data: item.data, x, y: areaRect.y, w: width, h: height });
      x += width;
    });
    return { x: areaRect.x, y: areaRect.y + height, w: areaRect.w, h: Math.max(0, areaRect.h - height) };
  }

  function recurse(items: Item[], areaRect: Rect) {
    if (!items.length || areaRect.w <= 0 || areaRect.h <= 0) return;
    if (items.length === 1) {
      tiles.push({ data: items[0].data, ...areaRect });
      return;
    }
    const side = Math.min(areaRect.w, areaRect.h);
    const row: Item[] = [];
    let index = 0;
    while (index < items.length) {
      const candidate = [...row, items[index]];
      if (!row.length || worst(candidate, side) <= worst(row, side)) {
        row.push(items[index]);
        index += 1;
      } else break;
    }
    recurse(items.slice(index), placeRow(row, areaRect));
  }

  recurse(values, rect);
  return tiles;
}

function colorFor(pct: number): string {
  const strength = Math.min(1, Math.abs(pct) / 6);
  if (pct > 0) return `rgba(${Math.round(112 + 56 * strength)},${Math.round(29 + 12 * strength)},${Math.round(43 + 15 * strength)},${.38 + strength * .54})`;
  if (pct < 0) return `rgba(${Math.round(12 + 12 * strength)},${Math.round(88 + 54 * strength)},${Math.round(68 + 44 * strength)},${.36 + strength * .52})`;
  return "rgba(77,90,109,.55)";
}

interface NestedSectorTreemapProps {
  sectors: NestedSector[];
  sectorSizeBy?: "marketCap" | "turnover";
  memberSizeBy?: "marketCap" | "amount";
  selectedSectorCode?: string | null;
  onSelectSector: (sector: NestedSector) => void;
  onSelectMember: (member: SectorMember) => void;
  full?: boolean;
}

export default function NestedSectorTreemap({
  sectors,
  sectorSizeBy = "marketCap",
  memberSizeBy = "marketCap",
  selectedSectorCode,
  onSelectSector,
  onSelectMember,
  full = false,
}: NestedSectorTreemapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = ref.current;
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

  const sectorTiles = useMemo(
    () => squarify(sectors, (sector) => Number(sectorSizeBy === "turnover" ? sector.turnover : sector.marketCap) || 1, { x: 0, y: 0, w: size.width, h: size.height }),
    [sectorSizeBy, sectors, size],
  );

  return (
    <div ref={ref} className={`p2-treemap p2-nested-treemap ${full ? "full" : ""}`}>
      {sectorTiles.map((tile) => {
        const sector = tile.data as NestedSector;
        const outerWidth = Math.max(0, tile.w - 2);
        const outerHeight = Math.max(0, tile.h - 2);
        if (outerWidth < 8 || outerHeight < 8) return null;
        const headerHeight = Math.min(24, Math.max(15, outerHeight * .08));
        const innerRect = { x: tile.x + 2, y: tile.y + headerHeight + 1, w: Math.max(0, outerWidth - 2), h: Math.max(0, outerHeight - headerHeight - 2) };
        const members = sector.members.slice(0, full ? 16 : 10);
        const memberTiles = squarify(members, (member) => Number(memberSizeBy === "marketCap" ? member.marketCap : member.amount) || 1, innerRect);
        const selected = selectedSectorCode === sector.code;
        return (
          <div key={sector.code} className={`p2-nested-sector ${selected ? "selected" : ""}`} style={{ left: tile.x + 1, top: tile.y + 1, width: outerWidth, height: outerHeight }}>
            <button type="button" className="p2-nested-sector-head" onClick={() => onSelectSector(sector)} title={`${sector.name} ${formatPct(sector.pctChange)}`}>
              <span>{sector.name}</span><b className={Number(sector.pctChange || 0) >= 0 ? "p2-up" : "p2-down"}>{formatPct(sector.pctChange)}</b>
            </button>
            {memberTiles.map((memberTile) => {
              const member = memberTile.data as SectorMember;
              const width = Math.max(0, memberTile.w - 1);
              const height = Math.max(0, memberTile.h - 1);
              if (width < 3 || height < 3) return null;
              const tiny = width < 58 || height < 28;
              const compact = width < 95 || height < 45;
              return (
                <button
                  key={`${sector.code}-${member.code}`}
                  type="button"
                  className={`p2-nested-member ${tiny ? "tiny" : compact ? "small" : ""}`}
                  style={{ left: memberTile.x - (tile.x + 1), top: memberTile.y - (tile.y + 1), width, height, background: colorFor(member.pctChange) }}
                  title={`${member.name} ${formatPct(member.pctChange)} · ${formatAmount(member.amount)}`}
                  aria-label={`${member.name} ${formatPct(member.pctChange)}`}
                  onClick={() => onSelectMember(member)}
                >
                  {!tiny ? <span className="p2-nested-member-name">{member.name}</span> : null}
                  {!compact ? <span className="p2-nested-member-pct">{formatPct(member.pctChange)}</span> : null}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
