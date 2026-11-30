import { Suspense } from "react";
import AuroraDashboard from "@/components/aurora-dashboard";
import WorkspaceShell from "@/components/workspace-shell";
import { loadDashboardData } from "@/lib/backend";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function DashboardContent() {
  const data = await loadDashboardData();
  return <AuroraDashboard {...data} />;
}

function DashboardSkeleton() {
  return (
    <>
      <section className="page-head"><div><div className="eyebrow">Market Overview</div><h1>市场脉搏</h1><div className="page-sub">正在读取收盘快照与市场宽度…</div></div></section>
      <section className="hero-grid"><div className="p2-card skeleton" style={{ minHeight: 360 }} /><div className="p2-card skeleton" style={{ minHeight: 360 }} /></section>
      <section className="metric-row">{[1, 2, 3, 4].map((item) => <div className="p2-card skeleton" style={{ height: 70 }} key={item} />)}</section>
      <section className="content-grid"><div className="p2-card skeleton" style={{ minHeight: 430 }} /><div className="p2-card skeleton" style={{ minHeight: 430 }} /></section>
    </>
  );
}

export default function HomePage() {
  return (
    <WorkspaceShell active="overview" breadcrumbs={[{ label: "市场总览" }]}>
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </WorkspaceShell>
  );
}
