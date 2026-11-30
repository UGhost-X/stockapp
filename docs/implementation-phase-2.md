# 改造实施记录：阶段 2

## 页面路由

| 路由 | 页面 | 状态 |
| --- | --- | --- |
| `/` | 市场总览 | 保留现有 Aurora 总览 |
| `/market` | 行情中心 | 独立页面，板块聚焦 + 全市场快照 |
| `/sectors` | 板块热力图 | 行业 / 概念 / 地域 Treemap |
| `/stocks/[code]` | 个股研究 | 独立页面，不再使用侧边抽屉 |

## SQLite 新增表

- `sectors`
- `sector_snapshots`
- `sector_members`
- `stock_overviews`
- `intraday_bars`
- `company_profiles`
- `financial_reports`
- `announcements`

所有表由 `src/db/index.js` 自动创建，无需额外迁移工具。

## Express 新增接口

```text
GET /api/market/sectors?type=industry|concept|region&refresh=1
GET /api/market/sectors/:code
GET /api/market/sectors/:code/members
GET /api/stocks/:code/overview
GET /api/stocks/:code/intraday
GET /api/stocks/:code/profile
GET /api/stocks/:code/financials
GET /api/stocks/:code/announcements
GET /api/stocks/:code/research
```

板块和个股扩展数据采用按需抓取 + SQLite 缓存策略：

1. 优先读取 SQLite。
2. 数据缺失或 `refresh=1` 时调用东方财富网页接口。
3. 写入 SQLite 后返回。
4. 页面刷新不会重复抓取，除非显式刷新。

## 东方财富分页

东方财富单页最多返回 100 条，provider 已自动分页：

- 行业板块：496 个。
- 概念板块：562 个。
- 地域板块：31 个。
- 板块成分股：按需分页缓存，最多 300 只。

## 前端组件

- `components/workspace-shell.tsx`：独立页面共享导航和搜索。
- `components/sector-treemap.tsx`：板块级 React Treemap。
- `components/member-treemap.tsx`：板块下钻后的成分股 Treemap。
- `components/market-center-page.tsx`：行情中心。
- `components/sector-heatmap-page.tsx`：板块热力图。
- `components/stock-research-page.tsx`：个股研究。
- `components/stock-price-chart.tsx`：分时 / 日 / 周 / 月图表。

## 板块热力图

- 行业 / 概念 / 地域板块直接展示成分股，不再使用下钻交互。
- 每个板块内部按成分股规模划分面积，颜色表示个股涨跌幅。
- 板块面积支持市值或换手率，成分股面积支持市值或成交额。
- 点击板块标题聚焦右侧成分列表，点击成分股进入独立研究页。

## 全量 K 线

- `/stocks/[code]` 支持 3 月、1 年、3 年和全量历史区间。
- 全量日线通过 `/api/stocks/:code/bars?limit=10000&period=day&order=asc` 读取。
- 支持日、周、月 K 聚合。
- MA 周期可自定义为 3 组，并保存在浏览器本地。
- K 线支持鼠标滚轮缩放、拖拽平移、缩放按钮与重置。
- 缩放锚点跟随鼠标位置，最小显示 20 根 K 线。

## 验证

- Express + SQLite 测试：12 项通过。
- Next.js TypeScript 检查通过。
- Next.js 生产构建通过。
- Playwright 覆盖：
  - 总览行情图表。
  - 行情中心板块切换和搜索。
  - 板块热力图和成分股。
  - 独立个股页、K 线悬停、公司概况和研究笔记。
  - 390px 移动端无页面级横向溢出。
