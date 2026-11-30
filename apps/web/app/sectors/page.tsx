import SectorHeatmapPage from "@/components/sector-heatmap-page";
import WorkspaceShell from "@/components/workspace-shell";
import { loadNestedSectors, loadSectorHeatmapData } from "@/lib/backend";
import type { SectorType } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const validTypes = new Set<SectorType>(["industry", "concept", "region"]);

export default async function SectorsPage({ searchParams }: { searchParams: Promise<{ type?: string; board?: string }> }) {
  const [sectors, params] = await Promise.all([loadSectorHeatmapData(), searchParams]);
  const type = validTypes.has(params.type as SectorType) ? params.type as SectorType : "industry";
  const initialNested = await loadNestedSectors(type, 18, 16);
  const asOf = sectors[type][0]?.fetchedAt?.slice(0, 10) || null;
  return (
    <WorkspaceShell active="heatmap" asOf={asOf} breadcrumbs={[{ label: "行情中心", href: "/market" }, { label: "板块热力图" }]}>
      <SectorHeatmapPage sectors={sectors} initialNested={initialNested} initialType={type} initialBoard={params.board || ""} />
    </WorkspaceShell>
  );
}
