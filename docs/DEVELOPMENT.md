# 开发指南

## 1. 环境要求

- Node.js ≥ 20（推荐 22）、pnpm ≥ 9（`npm i -g pnpm`）
- 本地开发**零外部依赖**：数据库用 PGlite（内嵌 PostgreSQL/WASM），队列/缓存无 Redis 时自动降级内存实现，浏览器自动化默认 Mock 驱动
- 可选：Docker（自托管部署）、Redis、真实 PostgreSQL

## 2. 快速开始

```bash
pnpm install                       # 安装依赖
cp .env.example .env               # 本地默认值即可运行（.env 可不建，代码有默认值）
pnpm dev                           # 并行启动 api(:3001) web(:5173) admin(:5174)
```

首次启动 API 自动执行迁移 + 种子（`AUTO_MIGRATE/AUTO_SEED=true`）。演示账号：

| 端 | 账号 | 密码 |
| --- | --- | --- |
| 管理后台（:5174，超级管理员） | `admin` | `admin123` |
| 管理后台（采购运营） | `ops` | `ops123456` |
| 用户商城（:5173） | `demo` | `demo123456` |

> 种子定义见 `packages/database/src/seed.ts`；生产环境上线后请立即在管理后台修改默认密码。

## 3. 目录结构与职责

```
apps/
  api/         Hono REST API（:3001）——路由/服务/队列 worker/cron
  web/         用户商城（React + Vite，:5173）
  admin/       管理后台（React + Vite，:5174）
  automation/  Playwright 自动化服务（:3010）
packages/
  shared/      枚举/DTO/金额工具/常量（前后端唯一来源）
  config/      zod 环境变量
  database/    Drizzle schema/迁移/种子/CLI
  supplier-sdk/   供应商适配器接口与工具
  providers/   mock/http/csv 供应商适配器 + 二维码
  payment-sdk/ 支付 Provider（mock + 注册表）
  storage-sdk/ 存储抽象（local/S3）
  queue-sdk/   队列/缓存/调度抽象（memory/BullMQ/KV）
deploy/        cloudflare / self-hosted 部署配置
scripts/       e2e-flow.ts、备份恢复脚本
docs/          全部文档
```

## 4. 常用命令

```bash
pnpm dev                # 全部开发服务
pnpm build              # 四端构建（turbo）
pnpm test               # 单元测试（vitest）
pnpm e2e                # 全流程 E2E（需 api 运行中；scripts/e2e-flow.ts，23 项断言）
pnpm --filter @digital-mall/database cli migrate   # 手动迁移
pnpm --filter @digital-mall/database cli seed      # 种子（幂等）
pnpm --filter @digital-mall/database cli reset     # 重置数据库
pnpm typecheck          # 全仓类型检查
```

## 5. 必须遵守的架构约定

1. **状态机唯一入口**：订单/任务状态变更一律走 `applyStatusTransition`（`ORDER_TRANSITIONS` 表驱动），禁止直接 update 状态字段。
2. **金额运算**：一律以分（bigint number）计算（`packages/shared/src/money.ts`），落库存 `numeric(14,2)` 字符串；禁止浮点直接参与金额运算。
3. **统一响应**：`{code, message, data}` 包络 + `ApiError`；业务错误码在 `ERROR_CODES`。
4. **PGlite 单连接约束**（本地开发数据库）：
   - 事务回调内**不得**再经主连接 `db()` 发起新查询（会死锁）——需要事务内查询时使用事务参数 `tx`；全局配置读取放到事务外。
   - 数据目录进程独占：`tsx watch` 热重启时若旧进程未完全退出就启动新进程，会出现 `Aborted()` WASM 崩溃；遇到时杀干净 node 进程（Windows：`netstat -ano | grep :3001` + `taskkill //F //PID <pid>`），仍不行则删除 `apps/api/data/pglite` 重建（迁移+种子自动重跑）。生产 PostgreSQL 无此限制。
5. **凭据与交付内容加密**：供应商凭据、交付内容落库前经 AES-256-GCM 加密（`ENCRYPTION_KEY`），禁止明文。
6. **权限点**：管理端新增接口必须挂 `requirePermission(...)`，权限点在 `PERMISSIONS` 常量并同步到角色预设。

## 6. 常见开发任务

### 新增一个 API

1. `apps/api/src/services/xxx.service.ts` 写业务逻辑（输入用 zod 校验）。
2. `apps/api/src/routes/xxx.route.ts` 挂路由；在 `routes/index.ts` 注册；路径统一以 `/api` 开头。
3. `packages/shared/src/dto.ts` 补 DTO 类型供前端使用。

### 新增一个页面

用户商城：`apps/web/src/pages/` 新建组件 → `App.tsx` 加 `<Route>`；数据获取用 `api/hooks.ts` 里现有的 react-query 模式（`useQuery/useMutation` + `apiGet/apiPost`）。
管理后台：`apps/admin/src/pages/` 同理，表格/表单优先复用 `components/ui.tsx`。

### 新增一张表

1. `packages/database/src/schema/xxx.ts` 定义并加入 `schema/index.ts` 导出。
2. `cd packages/database && pnpm drizzle-kit generate` 生成迁移 SQL 到 `drizzle/`。
3. 需要演示数据时在 `seed.ts` 补充（保持幂等守卫风格）。

### 接入新供应商

见 `docs/SUPPLIER_INTEGRATION.md`；接入新支付渠道见 `docs/PAYMENT.md`。

## 7. Windows 开发提示

- pnpm 不在默认 PATH 时：`export PATH="/d/Develop/nodejs/node_global:$PATH"`（按实际安装位置调整）。
- 清理端口占用：`netstat -ano | grep :3001` 后 `taskkill //F //PID <pid>`。
- Vite 默认绑定 localhost（IPv6），浏览器访问 `http://localhost:5173` 而非 127.0.0.1。

## 8. 代码风格

- 全仓 TypeScript ESM（`"type": "module"`），packages 以 `main: src/index.ts` 直出源码（apps 构建时经 tsup/Vite 打包）。
- 注释密度与现有代码保持一致：模块头部一行职责注释，关键业务处一行说明（中文）。
- 提交前运行 `pnpm typecheck && pnpm test`。
