import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StockResearchPage from "@/components/stock-research-page";
import WorkspaceShell from "@/components/workspace-shell";
import { loadStockResearch } from "@/lib/backend";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  return { title: `${code} · 个股研究 · 星图终端 Aurora` };
}

export default async function StockPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^\d{6}$/.test(code)) notFound();
  const data = await loadStockResearch(code);
  return (
    <WorkspaceShell active="research" asOf={data.date} breadcrumbs={[{ label: "行情中心", href: "/market" }, { label: `${data.overview.name} · ${code}` }]}>
      <StockResearchPage data={data} />
    </WorkspaceShell>
  );
}
