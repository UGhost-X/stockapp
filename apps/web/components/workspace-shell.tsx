"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DashboardIcon, MarketIcon, ResearchIcon, SearchIcon, SyncIcon, TasksIcon } from "./icons";

type PageKey = "overview" | "market" | "heatmap" | "research" | "ops";
type Crumb = { label: string; href?: string };

interface WorkspaceShellProps {
  active: PageKey;
  asOf?: string | null;
  breadcrumbs: Crumb[];
  children: React.ReactNode;
}

const navItems: Array<{ key: PageKey; label: string; href: string; icon: typeof DashboardIcon }> = [
  { key: "overview", label: "市场总览", href: "/", icon: DashboardIcon },
  { key: "market", label: "行情中心", href: "/market", icon: MarketIcon },
  { key: "heatmap", label: "板块热力图", href: "/sectors", icon: TasksIcon },
  { key: "research", label: "个股研究", href: "/stocks/002384", icon: ResearchIcon },
  { key: "ops", label: "同步任务", href: "/#data-pulse", icon: SyncIcon },
];

export default function WorkspaceShell({ active, asOf, breadcrumbs, children }: WorkspaceShellProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  function submitSearch() {
    const value = query.trim();
    if (!value) return;
    if (/^\d{6}$/.test(value)) router.push(`/stocks/${value}`);
    else router.push(`/market?search=${encodeURIComponent(value)}`);
  }

  async function syncNow() {
    if (syncing) return;
    setSyncing(true);
    try {
      const response = await fetch("/api/v1/sync/trigger", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error(`sync ${response.status}`);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      router.refresh();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="p2-shell">
      <aside className="p2-rail">
        <Link className="p2-brand" href="/" aria-label="返回市场总览" />
        <nav className="p2-nav" aria-label="主导航">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.key} href={item.href} className={`p2-nav-link ${active === item.key ? "active" : ""}`} data-label={item.label} aria-label={item.label}>
                <Icon />
              </Link>
            );
          })}
        </nav>
        <div className="p2-rail-bottom"><i className="p2-data-dot" title="行情服务正常" /><div className="p2-avatar">SL</div></div>
      </aside>

      <div className="p2-workspace">
        <header className="p2-topbar">
          <div className="p2-breadcrumbs">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} style={{ display: "contents" }}>
                {index > 0 ? <span>/</span> : null}
                {crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <b>{crumb.label}</b>}
              </span>
            ))}
          </div>
          <label className="p2-search">
            <SearchIcon />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submitSearch();
                if (event.key === "Escape") setQuery("");
              }}
              placeholder="搜索股票代码、名称或板块"
              aria-label="全局搜索"
            />
            <span className="hotkey">Ctrl K</span>
          </label>
          <div className="p2-top-meta">
            <span className="p2-chip"><i /> 已收盘</span>
            <span className="p2-chip p2-source">{asOf ? `${asOf} · 东方财富` : "东方财富"}</span>
            <button className="p2-top-action" type="button" disabled={syncing} onClick={syncNow}><SyncIcon /><span>{syncing ? "同步中" : "同步数据"}</span></button>
          </div>
        </header>
        <main className="p2-page">{children}</main>
      </div>
    </div>
  );
}
