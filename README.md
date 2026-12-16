# 数字优选 Digital Mall —— 多供应商数字商品聚合分销商城

一个完整的、可运行的**多供应商数字商品聚合分销商城**：前台商城 + 管理后台 + 多供应商接入 + 商品同步 + 自动采购 + 扫码付款工作台 + 自动交付 + 财务统计 + 双环境部署。

> 参考业务模式：ludamao / chuhai91 类聚合发卡商城，独立重设计实现。所有外部依赖（供应商 API、支付渠道）均提供**可运行的模拟实现**，本地零外部账号即可跑通全流程。

---

## 功能总览

| 模块 | 能力 |
|---|---|
| 用户商城 | 首页（轮播/分类/公告/热门/推荐/最新）、商品列表（搜索/排序/筛选/分页）、商品详情、注册登录、购物车、下单支付（模拟扫码）、订单跟踪、交付内容查看、退款申请、售后工单、优惠券、消息通知、账户流水，移动端自适应 |
| 管理后台 | 数据仪表盘（ECharts）、商品/分类管理、用户管理、订单管理、**扫码付款工作台**、供应商管理（七项能力独立配置/连通性测试）、供应商商品与映射、商品同步、采购管理（日志/重试/手动到货）、交付管理（人工交付/重发）、财务报表（利润=销售-成本-手续费-退款）、优惠券、工单、管理员与角色权限（RBAC）、操作日志、自动化任务 |
| 多供应商 | 统一 `SupplierAdapter` 接口；内置 mock（全流程模拟）/ http（官方 API 模板）/ csv（导入）三类适配器；每供应商独立配置七项能力（商品同步/库存/价格/采购/付款/订单查询/交付）；一商品多供应商映射；智能路由（价格/成功率/交付速度/优先级综合评分，支持最低价/优先级/指定策略）；失败自动重试并切换供应商 |
| 自动采购 | 支付成功 → 生成采购单+任务入队 → 路由供应商 → 实时价格 → 下采购单 → 付款（余额自动/接口自动/**扫码人工**）→ 轮询 → 拉取交付 → 自动发货 → 订单完成，全链路日志 |
| 扫码付款工作台 | 付款任务队列卡片：二维码 + 倒计时 + 确认付款 + 凭证上传 + 刷新二维码 + 付款记录，与采购单/订单完整关联 |
| 自动交付 | 卡密库存自动分配 / 固定文本模板 / 文件下载 / 供应商 API 交付 / 网页自动化交付（Playwright）/ 人工交付；内容 AES-GCM 加密落库 |
| 自动化服务 | 独立 Playwright 服务：任务队列、并发控制、失败重试、截图、日志、按供应商脚本隔离、无浏览器环境自动降级 mock 驱动 |
| 支付 | `PaymentProvider` 适配器架构，内置 mock 模拟支付（明确标注，不伪装真实）；预留微信/支付宝/Stripe 接入位 |
| 基础设施抽象 | StorageProvider（local/R2/S3/MinIO）、QueueProvider（memory/BullMQ）、CacheProvider（memory/Redis）、SchedulerProvider（内置 cron/Cloudflare Cron） |
| 部署 | Docker Compose 一键自托管（Nginx/前端×2/API/PostgreSQL/Redis/MinIO/自动化/每日备份）；Cloudflare Workers+Pages+R2+Queues+Cron 配置 |

## 技术栈

- **前端**：React 18 + TypeScript + Vite + Tailwind CSS + React Router + Zustand + TanStack Query + ECharts + Axios
- **后端**：Node.js + Hono + Drizzle ORM + PostgreSQL（生产）/ PGlite（本地内嵌，同一套 SQL）+ Zod + JWT
- **队列**：BullMQ + Redis（可选，无 Redis 自动降级内存队列）
- **自动化**：Playwright（独立服务）
- **工程**：pnpm Monorepo + Turborepo + Vitest + tsup

## 快速开始（本地开发，无需 Docker/Redis/Postgres 服务器）

```bash
# 1. 安装依赖（Node >= 20.10，需 pnpm）
npm i -g pnpm@9
pnpm install

# 2. 配置环境（可选，缺省即可跑通）
cp .env.example .env

# 3. 初始化数据库（本地未配置 DATABASE_URL 时使用内嵌 PGlite，数据落盘 ./data）
pnpm db:migrate     # 生成表结构（真实 PostgreSQL 迁移 SQL）
pnpm db:seed        # 种子数据（分类/商品/卡密/双供应商/映射/管理员/演示用户）

# 4. 启动服务（三个终端，或 pnpm dev 全部并行）
pnpm dev:api         # API       http://127.0.0.1:3001
pnpm dev:web         # 用户商城  http://localhost:5173
pnpm dev:admin       # 管理后台  http://localhost:5174
pnpm dev:automation  # 自动化服务 http://127.0.0.1:3010（可选）

# 5. 一键全流程测试（注册→下单→支付→自动采购→交付→完成 + 扫码工作台链路）
pnpm e2e
```

**首次启动自动迁移**：`.env` 中 `AUTO_MIGRATE=true`（默认开启）会在 API 启动时自动执行迁移；`AUTO_SEED=true` 时空库自动写入种子数据。

## 默认账号

| 端 | 账号 | 密码 | 说明 |
|---|---|---|---|
| 管理后台 | `admin` | `admin123` | 超级管理员（全部权限） |
| 管理后台 | `ops` | `ops123456` | 采购专员（供应商/采购/付款工作台权限） |
| 用户商城 | `demo` | `demo123456` | 演示用户（含新人优惠券） |

## 种子供应商

| 供应商 | 适配器 | 付款方式 | 用途 |
|---|---|---|---|
| 星云供货中心（nebula） | mock | 余额自动付款 | 全自动闭环：支付后无需人工，约 8 秒自动发货 |
| 闪发直供仓（flashsend） | mock | 扫码人工付款 | 演示扫码付款工作台：路由到它时需管理员扫码确认 |

## 项目结构

```text
digital-mall/
├── apps/
│   ├── web/            # 用户商城（React + Vite）
│   ├── admin/          # 管理后台（React + Vite + ECharts）
│   ├── api/            # 后端 API（Hono + Drizzle）
│   └── automation/     # Playwright 自动化服务
├── packages/
│   ├── shared/         # 类型/枚举/金额/工具（前后端共用）
│   ├── database/       # Drizzle schema + 迁移 + 种子
│   ├── providers/      # 供应商适配器（mock/http/csv）+ 二维码
│   ├── supplier-sdk/   # 统一供应商接口
│   ├── payment-sdk/    # 统一支付接口（mock 渠道）
│   ├── storage-sdk/    # 存储（local/S3/R2/MinIO）
│   ├── queue-sdk/      # 队列/缓存/定时（memory/BullMQ/Redis）
│   └── config/         # 环境变量加载与校验
├── deploy/
│   ├── cloudflare/     # Workers/Pages/R2/Queues/Cron 配置
│   └── self-hosted/    # Dockerfile + Nginx
├── scripts/            # E2E / 备份 / 恢复脚本
├── docs/               # 完整文档
└── docker-compose.yml  # 自托管一键部署（无 1Panel 时用；1Panel 用 docker-compose.1panel.yml）
```

## 文档索引

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) —— 系统架构与核心流程
- [docs/DATABASE.md](docs/DATABASE.md) —— 数据库设计（30+ 表）
- [docs/API.md](docs/API.md) —— 接口文档
- [docs/DEPLOY_SELF_HOSTED.md](docs/DEPLOY_SELF_HOSTED.md) —— Linux Docker 自托管部署
- [docs/DEPLOY_1PANEL.md](docs/DEPLOY_1PANEL.md) —— 1Panel 面板部署（OpenResty 反代 + HTTPS）
- [docs/DEPLOY_CLOUDFLARE.md](docs/DEPLOY_CLOUDFLARE.md) —— Cloudflare 部署
- [docs/SUPPLIER_INTEGRATION.md](docs/SUPPLIER_INTEGRATION.md) —— 供应商接入指南
- [docs/PAYMENT.md](docs/PAYMENT.md) —— 支付系统与真实渠道接入
- [docs/AUTOMATION.md](docs/AUTOMATION.md) —— 自动化服务
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) —— 开发指南
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) —— 实测报告

## 核心业务闭环

```text
用户访问商城 → 浏览商品 → 下单 → 支付成功
   → 系统生成采购任务（队列）
   → 智能路由选择供应商（价格/库存/成功率/速度/优先级）
   → 创建供应商采购订单
   → 付款：余额/接口自动扣款，或生成付款任务进入【扫码付款工作台】人工确认
   → 轮询供应商订单状态 → 获取交付内容（卡密/文本/文件）
   → 自动交付给用户（AES 加密落库）→ 订单完成
   失败自动重试并切换供应商 → 超限进入人工处理（后台可重试/手动到货/人工交付）
```

## 需要外部资源才能完成的联调（已提供模拟实现）

| 项 | 现状 | 接入真实资源时 |
|---|---|---|
| 供应商 API | 内置 mock/http/csv 适配器，全流程可运行 | 实现 `SupplierAdapter` 并在 `packages/providers` 注册（见 SUPPLIER_INTEGRATION.md） |
| 支付渠道 | mock 模拟支付（明确标注，非真实） | 实现 `PaymentProvider` 注册 `wechat/alipay/stripe`（见 PAYMENT.md） |
| Redis/BullMQ | 无 Redis 自动降级内存队列，功能一致 | `.env` 配置 `REDIS_URL` 即自动启用 |
| MinIO/R2 | 默认本地磁盘存储 | `.env` 配置 `STORAGE_DRIVER=s3` + S3 参数 |
| Cloudflare | 提供 wrangler 完整配置与文档 | 按 DEPLOY_CLOUDFLARE.md 创建资源后部署 |
