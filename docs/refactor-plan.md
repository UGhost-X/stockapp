# 行情应用全栈重构方案

> 状态：方案建议稿
> 调研基线：当前 `backend-nodejs` 分支，Express + SQLite 数据服务
> 原型入口：`ui-prototypes/index.html`

> **2026-11-29 架构决策更新**：数据层确定继续使用 **Express + SQLite**，不迁移 PostgreSQL / Drizzle。下文涉及 PostgreSQL 的段落仅作为历史调研保留；正式实施以 `docs/eastmoney-api-notes.md`、`docs/implementation-phase-1.md` 和 Aurora 阶段 2 原型为准。

## 1. 当前系统判断

当前仓库的职责非常集中：

- 从东方财富抓取沪深主板快照与历史日线。
- 使用 SQLite 保存股票、日线、同步状态和同步记录。
- 通过 Express 暴露市场总览、快照分页、个股、K 线和同步接口。
- 通过 `node-cron` 在 Web 进程内执行每日同步。
- 配置文件中的前端产物目录指向仓库外的 `stockfrontend/frontapp/dist`，说明前后端目前是手工拼接部署。

已经具备的良好基础：

- 数据结构清晰，`stocks + daily_bars + stock_sync_state + sync_runs` 能覆盖核心闭环。
- 同步支持增量回补、失败记录、并发限制和运行状态。
- API 已经围绕“总览、榜单、详情、同步”形成基本领域边界。
- 测试覆盖了代码识别、数据解析、SQLite 幂等写入和回补日期计算。

主要问题：

1. **部署边界不清**：前端产物来自仓库外目录，缺少统一构建、路由和类型契约。
2. **同步任务与 Web 同进程**：抓取失败、长任务和进程重启会相互影响，也无法水平扩展。
3. **接口缺少契约层**：查询参数、响应结构和错误码主要靠手写约定，没有共享类型或运行时校验。
4. **数据库能力受限**：SQLite 适合单机 MVP，但并发写入、分析查询和后续多用户能力有限。
5. **运行时版本不一致**：`better-sqlite3@13` 要求 Node `>=22`，项目 `engines` 仍声明 `>=20`；当前机器 Node 20 打开数据库时会触发原生模块崩溃，必须先统一 Node 版本。
6. **前端信息架构缺失**：当前没有本仓库内的正式 UI 源码，无法直接对比页面结构与交互。
7. **接口暴露过宽**：CORS 为 `*`，同步触发接口没有鉴权；即使只在本机使用，也建议收紧。
8. **数据源强耦合**：采集逻辑和业务服务尚未通过 provider 接口彻底隔离，未来更换数据源成本较高。

## 2. 推荐目标技术栈

| 层级 | 推荐 | 选择原因 |
| --- | --- | --- |
| 全栈框架 | Next.js App Router + TypeScript | 同仓完成页面、服务端查询和 API；SSR 适合行情首屏；生态成熟 |
| 样式与组件 | Tailwind CSS + Radix UI / shadcn 基础组件 | 设计自由度高于成品组件库，同时保留可访问性 |
| 图表 | Apache ECharts | K 线、分时、成交量、热力图能力完整，A 股适配成本低 |
| 数据访问 | PostgreSQL + Drizzle ORM | 类型安全、迁移清晰；分析查询与并发能力优于 SQLite |
| 参数校验 | Zod | 同时服务 Route Handler、Server Action 和表单 |
| 后台任务 | 独立 Worker：node-cron + BullMQ/Redis，或 PostgreSQL advisory lock | 让抓取和 Web 请求隔离；单机阶段可先不引入 Redis |
| 测试 | Vitest + Playwright | 领域逻辑单测 + 核心页面端到端测试 |
| 部署 | Docker Compose | Web、Worker、PostgreSQL 一条命令启动，适合个人/小团队环境 |

### 2.1 为什么建议 Next.js

- 当前业务以只读行情和研究工作台为主，SSR 能减少首屏白屏。
- 页面与 API 可以共享 TypeScript 类型和 Zod schema。
- 后续做自选股、笔记、同步任务管理时，不需要再拆一套前端工程。
- 如果部署环境更偏好 Vue，Nuxt 是等价替代；技术选型的关键是“同仓全栈 + 独立 Worker”，不是具体品牌。

### 2.2 建议部署拓扑

```text
Browser
  │
  ▼
Next.js Web (SSR / Route Handlers / Auth)
  │                 │
  │ reads           │ enqueue / status
  ▼                 ▼
PostgreSQL ◀──── Sync Worker (cron + provider adapters)
                    │
                    ▼
              Eastmoney / future providers
```

Web 只负责查询数据和触发任务；Worker 负责抓取、回补和写入。两者可独立重启和扩缩容。

## 3. 目标目录结构

```text
stockapp/
  apps/
    web/
      app/
        (dashboard)/
          page.tsx                 # 市场总览
          market/page.tsx          # 行情中心
          stocks/[code]/page.tsx   # 个股研究
          operations/page.tsx      # 同步任务
        api/v1/
          market/overview/route.ts
          market/snapshot/route.ts
          stocks/[code]/route.ts
          stocks/[code]/bars/route.ts
          sync/status/route.ts
          sync/trigger/route.ts
      components/
        charts/
        market/
        ui/
      lib/
        db/
        services/
        schemas/
    worker/
      src/
        index.ts
        jobs/sync-market.ts
        providers/eastmoney.ts
  packages/
    db/                            # schema、migration、seed
    domain/                        # 纯领域类型和市场计算
    config/                        # env 校验和共享常量
  docs/
  ui-prototypes/
```

如果暂不采用 monorepo，也可以保留单 Next.js 工程，把 `worker/` 和 `db/` 作为普通目录；不建议第一阶段就为拆包付出过多工程成本。

## 4. 领域与数据模型调整

### 保留

- `stocks`
- `daily_bars`
- `stock_sync_state`
- `sync_runs`

### 建议新增

- `trading_calendar`：交易日期、是否开市、数据是否完整。
- `market_daily_summary`：每日涨跌家数、成交额、涨跌停等聚合结果，避免每次实时扫描全表。
- `sector_daily`：行业/概念维度聚合，为热力图和轮动分析提供数据。
- `watchlists` / `watchlist_items`：自选股。
- `research_notes`：个股笔记和标签（若产品确定需要研究功能）。
- `users` / `sessions`：仅当需要多用户或公网访问时加入。

### 关键约束

- `daily_bars` 使用 `(code, trade_date)` 唯一约束。
- 金额字段使用 `NUMERIC(20, 2)` 或 `BIGINT` 表示分，避免 JavaScript 浮点精度问题。
- 所有时间字段统一 UTC 存储，业务展示统一使用 `Asia/Shanghai`。
- 所有同步写入使用幂等 upsert，并保留 `source` 与 `fetched_at`。
- 对 `trade_date`、`pct_change`、`amount` 建立组合索引，与当前查询模式保持一致。

## 5. 接口与服务设计

第一阶段继续保留现有 REST 语义，降低迁移风险：

```text
GET  /api/v1/market/overview?date=YYYY-MM-DD
GET  /api/v1/market/snapshot?date=&page=&pageSize=&search=&sortBy=&order=
GET  /api/v1/market/dates
GET  /api/v1/stocks/:code
GET  /api/v1/stocks/:code/bars?from=&to=&limit=
GET  /api/v1/sync/status
POST /api/v1/sync/trigger
```

改进点：

- Route Handler 入口统一用 Zod 校验查询参数。
- 错误响应统一为 `{ error: { code, message, details? } }`。
- 公开接口和内部接口分组；`sync/trigger` 加入本地会话或管理令牌校验。
- 榜单页使用游标分页或在稳定排序中追加 `code` 作为第二排序字段，避免分页漂移。
- 响应中增加 `asOf`、`dataStatus`（完整/部分回补）和 `source`，避免用户误读数据。

## 6. 前端信息架构

建议一级导航收敛为 5 项：

1. **市场总览**：市场温度、涨跌分布、成交额趋势、领涨/领跌、数据新鲜度。
2. **行情中心**：可搜索、可排序、可分页的全市场快照。
3. **个股研究**：K 线、成交量、关键估值、同步状态、研究笔记。
4. **数据任务**：最近同步、回补进度、失败原因、手动触发。
5. **设置**：数据源、时区、缓存、访问控制。

设计原则：

- 红涨绿跌作为全局语义色，但不要只依赖颜色表达状态。
- 金额、百分比、代码采用等宽数字，提升扫描效率。
- 默认页面先回答“今天市场发生了什么”，再提供下钻入口。
- 原型数据应继续保持真实数据日期和“演示数据”标识，避免误认为实时行情。
- 移动端优先保留总览与榜单，K 线和运维功能可降级为二级页面。

## 7. 迁移步骤

### 阶段 0：确认视觉方向（当前）

- 打开 `ui-prototypes/index.html`。
- 在三套方向中选择主方案，并记录需要融合的元素。
- 确认核心页面：总览、行情中心、个股详情、同步任务。

### 阶段 1：统一运行环境与脚手架

- 固定 Node 22/24 LTS，修正 `engines`。
- 建立 Next.js + TypeScript + Tailwind 工程。
- 把现有 API 以 `/api/v1` 原样迁移，先保证功能等价。
- 加入 ESLint、Prettier、Vitest 和 Zod。

### 阶段 2：数据层迁移

- 编写 Drizzle schema 和 migration。
- 编写 SQLite → PostgreSQL 一次性导入脚本。
- 用仓库中的真实数据做校验：股票数、交易日数、最新日期、抽样 K 线一致。
- 保留 SQLite 作为本地演示模式或直接退役，避免双写。

### 阶段 3：同步任务解耦

- 抽取 `MarketDataProvider` 接口。
- 把抓取、回补、重试和状态更新移到 Worker。
- 用数据库锁或队列保证同一时刻只有一个同步任务。
- Web 的 `sync/status` 改为读取任务状态，不再依赖进程内变量。

### 阶段 4：UI 功能重建

- 先完成总览和行情中心，再完成个股详情。
- 加入骨架屏、空状态、错误状态和数据完整性提示。
- 用 TanStack Query 或服务端缓存处理轮询与筛选状态。
- 完成响应式布局和键盘可访问性。

### 阶段 5：质量与部署

- 单测覆盖市场计算、参数校验、同步状态机。
- Playwright 覆盖搜索、排序、分页、个股跳转和同步触发。
- Docker Compose 启动 Web、Worker、PostgreSQL。
- 增加健康检查、日志字段规范和基础监控。

## 8. 验收标准

- 现有 6 类 API 的数据语义在新系统中保持一致。
- 3488 只股票的日线数据迁移后数量与抽样结果一致。
- 同步任务在 Web 重启时不会丢失，失败原因可在页面查看。
- 行情首页在 1440px 和 390px 宽度下都能完成核心操作。
- 用户可以在 3 次点击内从总览进入任一榜单股票的个股详情。
- 所有空状态、加载状态和同步失败状态都有明确反馈。

## 9. 三套原型定位

| 原型 | 关键词 | 更适合 |
| --- | --- | --- |
| A / 极光终端 | 深色、高密度、专业 | 高频看盘、终端型用户 |
| B / 晨汐研究 | 米白、编辑感、重阅读 | 复盘、研究、笔记型用户 |
| C / 跃迁面板 | 明亮、圆润、强可视化 | 日常查看、轻量决策用户 |

建议最终产品以其中一套为主视觉，同时吸收另外两套在图表和专业表格上的优点，避免三套风格混杂成“拼装感”。
