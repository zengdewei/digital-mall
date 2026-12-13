# 系统架构

## 总体架构

```text
┌─────────────────────────────────────────────────────────────────────┐
│                          用户浏览器                                   │
│   ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐     │
│   │ 用户商城 web │  │ 管理后台 admin│  │ 移动端（同一响应式代码）│     │
│   └──────┬───────┘  └──────┬───────┘  └───────────┬───────────┘     │
└──────────┼─────────────────┼───────────────────────┼────────────────┘
           │  /api/*（REST + JWT）
┌──────────▼─────────────────▼───────────────────────▼────────────────┐
│                     API 服务（Hono + Node.js）                        │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│  │ 业务路由 │ │ 服务层    │ │ 状态机    │ │ RBAC/JWT │ │ 统一响应    │  │
│  │ 40+ 端点│ │ 12 个服务 │ │ 订单/采购 │ │ 会话管理  │ │ 错误码/限流 │  │
│  └─────────┘ └────┬─────┘ └──────────┘ └──────────┘ └────────────┘  │
│                   │ 基础设施抽象层（同一业务代码，多环境可换实现）        │
│  ┌────────────┐ ┌─▼──────────┐ ┌──────────┐ ┌────────────────────┐  │
│  │StorageProv │ │QueueProv   │ │CacheProv │ │SchedulerProv       │  │
│  │local/S3/R2 │ │memory/Bull │ │mem/Redis │ │内置cron/CF Cron    │  │
│  └────────────┘ └────────────┘ └──────────┘ └────────────────────┘  │
└──────┬───────────────┬──────────────┬─────────────────┬─────────────┘
       │Drizzle ORM    │队列          │HTTP             │
┌──────▼──────┐  ┌─────▼──────┐  ┌────▼─────────┐  ┌────▼────────────┐
│ PostgreSQL  │  │  Redis     │  │ Playwright   │  │  供应商适配器     │
│（生产）/    │  │（可选，    │  │ 自动化服务    │  │  mock/http/csv  │
│ PGlite(本地)│  │ 无则降级）  │  │ (独立进程)    │  │  统一接口        │
└─────────────┘  └────────────┘  └──────────────┘  └─────────────────┘
```

## Monorepo 结构与依赖方向

```text
apps/web ─────────┐
apps/admin ───────┼──> @digital-mall/shared（类型/枚举/金额工具）
                  │
apps/api ─────────┼──> shared + database + supplier-sdk + providers
apps/automation ──┘    + payment-sdk + storage-sdk + queue-sdk + config

packages/database ──> providers（种子需要模拟目录）、config、shared
packages/providers ──> supplier-sdk、shared
所有业务代码只依赖抽象接口，不直接依赖具体基础设施。
```

## 核心流程：订单履约状态机

```text
用户支付成功（支付回调 / mock 支付）
   │
   ├─ order: paid ──> pending_purchase
   │
   ├─ 每个明细按交付方式分流：
   │   ├─ card/text/file（本地交付）──> local_delivery 队列 ──> 卡密分配/模板渲染/文件 ──> 交付记录
   │   └─ supplier（供应商交付）──> 创建采购单 procurements + 任务 procurement_tasks 入队
   │
   ▼
采购流水线（procurement 队列，支持重试/切换供应商）
   1. 智能路由 chooseSupplier：
        映射(enabled) × 供应商(enabled+autoRoute+库存≥qty+限额)
        → 评分 = 价格(45) + 成功率(25) + 交付速度(15) + 优先级(10) + 稳定性(5)
        → 策略：balanced / lowest_price / priority / specified
   2. adapter.getPrice 实时价格同步（写 supplier_price_logs + 更新映射）
   3. adapter.createPurchase 创建供应商采购单
        ├─ 返回 payment（qr_manual/monthly）──> 生成付款任务 procurement_payments
        │     └─ 扫码付款工作台：人工确认 ──> adapter 侧收款确认 ──> 继续轮询
        └─ balance/api ──> 直接进入处理中
   4. 轮询 adapter.getPurchaseStatus（间隔可配）
        ├─ delivered ──> adapter.getDelivery ──> 交付服务发货 ──> 订单 delivered/completed
        ├─ failed ──> 重试（切换供应商）──> 超限 ──> 订单 purchase_failed（人工处理）
        └─ processing ──> 继续轮询（上限 60 次）
   5. 供应商统计回写：成功率 / 平均交付时长 / 失败计数 / 当日采购额
```

### 订单状态机（ORDER_TRANSITIONS 唯一入口）

```text
pending_payment ─┬─> paid ──> pending_purchase ──> purchasing ──> pending_delivery
                 ├─> cancelled                    │                  │
                 └─> disputed                     ▼                  ▼
                                          purchase_failed      delivered ──> completed
                                                │
                     refund_pending <──────────┴─────（退款流程）
                          │
                          ▼
                       refunded
```

## 多供应商能力矩阵

每个供应商的七项能力**独立配置**（api/web/csv/manual/none），某项不支持不影响其他能力：

| 能力 | mock | http | csv | 说明 |
|---|---|---|---|---|
| 商品同步 | api | api | csv | fetchProducts |
| 库存同步 | api | api | csv | getStock |
| 价格同步 | api | api | csv | getPrice（采购时实时校验） |
| 商品采购 | api | api | manual | createPurchase |
| 供应商付款 | balance/qr | api | manual | 余额自动 / 扫码人工 / 月结 |
| 订单查询 | api | api | manual | getPurchaseStatus |
| 商品交付 | api | api | manual | getDelivery |

## 数据加密与安全

- 供应商凭据、交付内容使用 **AES-256-GCM** 加密落库（`ENCRYPTION_KEY` 派生密钥），读取按权限解密
- 用户会话表 `user_sessions` 支持服务端吊销；JWT 双密钥（用户/管理员分离）
- RBAC：roles + permissions + role_permissions，路由级 `requirePermission('code')` 校验
- 管理操作写入 `audit_logs`（操作人/模块/目标/IP/详情）
- 金额全程 `numeric(14,2)` + bigint 分运算（`@digital-mall/shared/money`），杜绝浮点误差

## 双环境部署

| | 自托管（Docker Compose） | Cloudflare |
|---|---|---|
| 前端 | Nginx 托管 Vite 产物 | Pages |
| API | Node 容器（tsup 打包） | Workers（nodejs_compat） |
| 数据库 | PostgreSQL 16 | Hyperdrive / Neon（同一套 Drizzle SQL） |
| 队列 | BullMQ + Redis | CF Queues / 内存降级 |
| 存储 | MinIO（S3 兼容） | R2（S3 兼容，同一 StorageProvider） |
| 定时 | 进程内 scheduler（cron 表达式） | Cron Triggers 调 /api/cron/* |
| 自动化 | 独立容器（含 Chromium） | 独立主机（Workers 不能跑浏览器） |

本地开发默认使用 **PGlite**（真实 PostgreSQL 编译为 WASM，内嵌零依赖），
同一套 Drizzle schema 与迁移 SQL 在三种数据库形态（PGlite / PG / Neon）间完全一致。
