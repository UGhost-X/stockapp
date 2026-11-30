# 东方财富网页行情接口调研

> 验证日期：2026-11-29
> 样本交易日：2026-11-27
> 用途：Aurora 行情中心、板块热力图、个股研究原型

## 1. 已确认可用接口

| 能力 | 接口 | 关键参数 |
| --- | --- | --- |
| 行业板块 | `https://push2.eastmoney.com/api/qt/clist/get` | `fs=m:90+t:2` |
| 概念板块 | 同上 | `fs=m:90+t:3` |
| 地域板块 | 同上 | `fs=m:90+t:1` |
| 板块成分股 | 同上 | `fs=b:BK0459` |
| 板块资金流 | 同上 | `fid=f62`，`fs=m:90+t:2` |
| 个股快照 | `https://push2.eastmoney.com/api/qt/stock/get` | `secid=0.002384` |
| 个股分时 | `https://push2his.eastmoney.com/api/qt/stock/trends2/get` | `secid`、`ndays=1` |
| 个股日/周/月 K | `https://push2his.eastmoney.com/api/qt/stock/kline/get` | `klt=101/102/103`，`fqt=1` |
| 个股资金流 | `https://push2.eastmoney.com/api/qt/stock/fflow/kline/get` | `secid`、`klt=101` |
| 公告 | `https://np-anotice-stock.eastmoney.com/api/security/ann` | `stock_list=002384` |
| 主要财务指标 | `https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew` | `code=SZ002384` |
| 公司概况 | `https://emweb.securities.eastmoney.com/PC_HSF10/CompanySurvey/PageAjax` | `code=SZ002384` |

这些地址来自东方财富网页实际调用，属于网页接口，不是正式公开开发者 API。正式接入时应控制频率、增加缓存、超时和重试，并保留数据来源与抓取时间。

## 2. 关键字段

### 个股快照 `stock/get`

| 字段 | 含义 | 缩放 |
| --- | --- | --- |
| `f57` / `f58` | 股票代码 / 名称 | - |
| `f43` | 最新价 | `/100` |
| `f44` / `f45` | 最高 / 最低 | `/100` |
| `f46` / `f60` | 今开 / 昨收 | `/100` |
| `f47` / `f48` | 成交量 / 成交额 | - |
| `f116` / `f117` | 总市值 / 流通市值 | - |
| `f127` / `f128` | 行业 / 地域 | - |
| `f129` | 概念标签，逗号分隔 | - |
| `f162` / `f167` | 市盈率 / 市净率 | `/100` |
| `f168` | 换手率 | `/100` |
| `f169` / `f170` | 涨跌额 / 涨跌幅 | `/100` |
| `f171` | 振幅 | `/100` |
| `f198` | 所属行业板块代码 | - |

### 板块列表 `clist/get`

| 字段 | 含义 |
| --- | --- |
| `f12` / `f14` | 板块代码 / 名称 |
| `f2` / `f3` | 板块指数 / 涨跌幅 |
| `f8` / `f20` | 换手率 / 总市值 |
| `f104` / `f105` | 上涨家数 / 下跌家数 |
| `f128` / `f136` | 领涨股 / 领涨股涨跌幅 |
| `f62` / `f184` | 主力净流入 / 主力净流入占比 |

### 分时 `trends2/get`

`trends` 每项格式：

```text
日期 时间,开,收,高,低,成交量,成交额,均价
```

### 日 K `kline/get`

`klines` 每项格式：

```text
日期,开,收,高,低,成交量,成交额,振幅,涨跌幅,涨跌额,换手率
```

### 财务 `ZYZBAjaxNew`

主要映射：

- `REPORT_DATE` / `REPORT_DATE_NAME`：报告期。
- `EPSJB`：基本每股收益。
- `TOTALOPERATEREVE` / `PARENTNETPROFIT`：营收 / 归母净利润。
- `TOTALOPERATEREVETZ` / `PARENTNETPROFITTZ`：营收 / 净利润同比。
- `ROEJQ`：加权 ROE。
- `XSMLL`：销售毛利率。
- `ZCFZL`：资产负债率。

## 3. SQLite 模型建议

保留现有 `stocks`、`daily_bars`、`stock_sync_state`、`sync_runs`，新增：

```text
sectors
  code PK, name, type(industry/concept/region), level, updated_at

sector_snapshots
  sector_code, trade_date, index_value, pct_change, turnover,
  up_count, down_count, leader_code, leader_name, leader_pct,
  market_cap, main_net_inflow, source, fetched_at
  PK(sector_code, trade_date)

sector_members
  sector_code, stock_code, is_primary, updated_at
  PK(sector_code, stock_code)

intraday_bars
  code, trade_date, minute, price, avg_price, volume, amount, fetched_at
  PK(code, trade_date, minute)

company_profiles
  code PK, org_name, industry, region, website, employees,
  listing_date, profile, fetched_at

financial_reports
  code, report_date, report_name, eps, revenue, net_profit,
  revenue_yoy, profit_yoy, roe, gross_margin, debt_ratio,
  source, fetched_at
  PK(code, report_date)
```

## 4. Express 接口建议

```text
GET /api/market/sectors?type=industry&date=2026-11-27
GET /api/market/sectors/:code
GET /api/market/sectors/:code/members
GET /api/stocks/:code/overview
GET /api/stocks/:code/intraday?date=2026-11-27
GET /api/stocks/:code/bars?period=day|week|month
GET /api/stocks/:code/financials
GET /api/stocks/:code/announcements
```

所有接口继续由 Express 提供，Next.js 仅负责页面与 BFF 转发，不再引入 PostgreSQL。
