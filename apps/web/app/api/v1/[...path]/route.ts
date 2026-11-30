import { z } from "zod";

export const dynamic = "force-dynamic";

const backendUrl = (process.env.BACKEND_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const snapshotQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  sortBy: z.enum(["code", "name", "close", "pctChange", "changeAmount", "volume", "amount", "turnover", "marketCap"]).default("pctChange"),
  order: z.enum(["asc", "desc"]).default("desc"),
  search: z.string().trim().max(100).default(""),
  exchange: z.enum(["SH", "SZ", ""]).default(""),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const stockPathSchema = z.string().regex(/^\d{6}$/);

type RouteContext = { params: Promise<{ path: string[] }> };

function isAllowedGet(path: string): boolean {
  if (["market/overview", "market/snapshot", "market/dates", "market/history", "market/sectors", "sync/status"].includes(path)) return true;
  if (/^market\/sectors\/[A-Za-z0-9]+(\/members)?$/.test(path)) return true;
  const stockMatch = path.match(/^stocks\/(\d{6})\/(bars|overview|intraday|profile|financials|announcements|research)$/);
  return Boolean(stockMatch && stockPathSchema.safeParse(stockMatch[1]).success);
}

async function proxy(request: Request, context: RouteContext): Promise<Response> {
  const { path: segments } = await context.params;
  const path = segments.join("/");
  const method = request.method.toUpperCase();
  if (method === "GET" && !isAllowedGet(path)) {
    return Response.json({ error: { code: "NOT_FOUND", message: "API route not found" } }, { status: 404 });
  }
  if (method === "POST" && path !== "sync/trigger") {
    return Response.json({ error: { code: "NOT_FOUND", message: "API route not found" } }, { status: 404 });
  }
  if (!["GET", "POST"].includes(method)) {
    return Response.json({ error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" } }, { status: 405 });
  }

  const incomingUrl = new URL(request.url);
  if (method === "GET" && path === "market/snapshot") {
    const parsed = snapshotQuerySchema.safeParse(Object.fromEntries(incomingUrl.searchParams));
    if (!parsed.success) {
      return Response.json({ error: { code: "INVALID_QUERY", message: "Invalid snapshot query", details: parsed.error.issues } }, { status: 400 });
    }
  }

  const target = new URL(`/api/${path}`, backendUrl);
  incomingUrl.searchParams.forEach((value, key) => target.searchParams.set(key, value));

  try {
    const body = method === "POST" ? await request.text() : undefined;
    const backendResponse = await fetch(target, {
      method,
      body: body || undefined,
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": request.headers.get("content-type") || "application/json" } : {}),
      },
      cache: "no-store",
    });
    const responseBody = await backendResponse.text();
    return new Response(responseBody, {
      status: backendResponse.status,
      headers: {
        "Content-Type": backendResponse.headers.get("content-type") || "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json({ error: { code: "BACKEND_UNAVAILABLE", message: "行情服务暂不可用，请确认 API 已启动。" } }, { status: 502 });
  }
}

export function GET(request: Request, context: RouteContext): Promise<Response> {
  return proxy(request, context);
}

export function POST(request: Request, context: RouteContext): Promise<Response> {
  return proxy(request, context);
}
