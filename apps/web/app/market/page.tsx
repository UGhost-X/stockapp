import MarketCenterPage from "@/components/market-center-page";
import WorkspaceShell from "@/components/workspace-shell";
import { loadMarketCenterData, loadNestedSectors } from "@/lib/backend";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ search?: string; board?: string }> }) {
  const [data, params, initialNested] = await Promise.all([
    loadMarketCenterData(),
    searchParams,
    loadNestedSectors("industry", 16, 12),
  ]);
  return (
    <WorkspaceShell active="market" asOf={data.overview.date} breadcrumbs={[{ label: "市场总览", href: "/" }, { label: "行情中心" }]}>
      <MarketCenterPage data={data} initialNested={initialNested} initialSearch={params.search || ""} initialBoard={params.board || ""} />
    </WorkspaceShell>
  );
}
