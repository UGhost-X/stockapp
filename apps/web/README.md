# Aurora Web

Next.js App Router 前端，当前通过 BFF Route Handler 代理现有 Express 行情 API。

## 本地运行

后端使用 Node 22，Next.js 可使用 Node 20.9+。启动 API 前可关闭启动同步：

```powershell
$env:SYNC_ON_STARTUP = "false"
npx -y node@22 src/index.js
```

另开终端启动 Next.js：

```powershell
npm --prefix apps/web run dev
```

打开 `http://localhost:3100`。可在 `apps/web/.env.local` 配置 `BACKEND_URL`，默认值为 `http://127.0.0.1:3000`。

## 当前范围

- `/`：Aurora 市场总览、真实市场宽度、涨跌分布和核心指标。
- `/market`：行情中心、板块热力图、板块下钻成分股、搜索排序和分页。
- `/sectors`：行业 / 概念 / 地域两级 Treemap，板块可下钻成分股。
- `/stocks/[code]`：独立个股研究页，不再使用侧边抽屉。
- 个股页包含真实分时、日 / 周 / 月 K、财务、公告、公司概况和研究笔记。
- Express + SQLite 按需缓存板块、成分股、分时、财务和公告数据。
- `/api/v1/*` BFF 代理层及查询参数校验。
- 桌面与移动端响应式布局。

## 验证

```powershell
npx -y node@22 --test "tests/*.test.js"
npm --prefix apps/web run typecheck
npm --prefix apps/web run build
node apps/web/scripts/e2e-smoke.mjs
```

生产模式：

```powershell
npm --prefix apps/web run build
npm --prefix apps/web start
```

## 下一步

- 将 Express 查询迁移为 Next.js Server Component 与 Route Handler 内的 Drizzle 数据层。
- 拆分行情中心、个股研究和同步任务为独立 App Router 路由。
- 接入 PostgreSQL、Zod 共享契约和独立同步 Worker。
