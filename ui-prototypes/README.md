# 行情工作台 UI 原型

打开 `index.html` 即可查看三套方向、横向对比和重构要点。原型为纯静态 HTML，不依赖网络或构建工具。

## 原型列表

| 文件 | 风格 | 适合场景 |
| --- | --- | --- |
| `aurora-terminal.html` | 深色、高密度、专业终端 | 高频看盘、多屏场景 |
| `paper-research.html` | 米白、编辑感、研究刊物 | 每日复盘、研究笔记 |
| `pulse-dashboard.html` | 明亮、圆角、强可视化 | 日常查看、轻量决策 |

## 已实现的交互

- 股票名称 / 代码搜索。
- 涨幅、跌幅、成交额榜单切换。
- 表格行点击反馈。
- 图表区间切换。
- 同步任务演示按钮。
- 自适应桌面宽度布局。

## A 版当前迭代：个股排行

- 支持按序号、名称、最新价、涨跌幅、成交额和换手率排序。
- 切换榜单时保留搜索条件，无结果时可一键清除。
- 点击股票或按 `Enter` 打开个股详情抽屉，支持 `Esc` 关闭。
- 详情抽屉可加入 / 移出观察列表，并复制股票代码。
- 支持 `Ctrl / ⌘ + K` 聚焦搜索，表格排序状态同步无障碍属性。
- 预览图：`screenshots/aurora.png`、`screenshots/aurora-detail.png`。

## A 版最新迭代：行情图卡

- 分时、5 日、20 日切换会同步更新曲线、区间涨跌幅、时间轴和均线说明。
- 图表支持悬停十字光标与数值提示，并可用左右方向键、Home / End 浏览数据点。
- 成交额前列与观察列表共用个股详情抽屉，支持点击和键盘操作。
- 预览图：`screenshots/aurora-chart.png`。

## 阶段 2：Aurora 页面深化

| 文件 | 页面 | 核心功能 |
| --- | --- | --- |
| `aurora-market-center.html` | 行情中心 | 板块热力图、股票筛选、排序、分页、板块聚焦 |
| `aurora-sector-heatmap.html` | 板块热力图 | 行业/概念/地域切换、Treemap、板块成分股 |
| `aurora-stock-research.html` | 个股研究 | 独立页面、分时/日周月 K、财务、公告、公司概况、研究笔记 |

共享文件：

- `aurora-pages.css`：三页共用 Aurora 视觉系统。
- `aurora-pages.js`：搜索命令面板、Treemap 布局、板块悬浮提示。
- `data/aurora-phase2-data.js`：东方财富真实接口样本数据。
- `docs/eastmoney-api-notes.md`：接口验证、字段映射与 SQLite 模型建议。

预览图：

- `screenshots/phase2-market-center.png`
- `screenshots/phase2-sector-heatmap.png`
- `screenshots/phase2-stock-research.png`
- `screenshots/phase2-market-center-mobile.png`

## 数据说明

原型使用 2026-11-27 收盘快照中的真实数据结构与抽样数据，页面均标注“演示数据”。K 线趋势和部分分布图为视觉演示，不代表实时行情。

## 下一步

确认行情中心、板块热力图和个股研究的原型结构。确认后再按 Express + SQLite 数据约束进入正式页面实施。
