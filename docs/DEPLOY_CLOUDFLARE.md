# Cloudflare 部署指南（Workers + 静态资源）

本项目做了基础设施 Provider 抽象（数据库/存储/队列/缓存/调度），API 与两个前端都能部署到 Cloudflare。
但要说清楚一个边界：**Cloudflare 没有托管 PostgreSQL**。

- 计算层（Workers）、静态托管、对象存储（R2）、异步队列（Queues）、定时（Cron）、证书/DNS —— 全部在 Cloudflare 内，无需外部服务。
- **关系型数据库只能放在 Cloudflare 之外**（Neon / Supabase / 自建 PG），由 **Hyperdrive 做连接池与查询缓存代理**接入。
  Hyperdrive 本身**不存数据**，它前面必须挂一个真实 Postgres。
- 不想用外部 PG 的话，唯一替代是 D1（SQLite），但那是**换数据库方言**，需要重写 schema / SQL / 事务模型，见第 10 节。

Playwright 自动化同样必须独立 Linux 服务器（Workers 跑不了 Chromium）。

API 有**两个入口**，不要混淆：

| 入口 | 文件 | 运行环境 | 构建命令 |
| --- | --- | --- | --- |
| Node | `apps/api/src/index.ts` | 本机 / Docker / 任意 Linux | `pnpm --filter @digital-mall/api build` |
| Workers | `apps/api/src/cloudflare.ts` | Cloudflare Workers | `pnpm --filter @digital-mall/api build:cloudflare` |

Workers 入口导出 `fetch` / `scheduled` / `queue` 三个事件，路由与中间件与 Node 入口完全共用同一份代码。

## 1. 组件映射

| 本地/自托管组件 | Cloudflare 对应 | 配置位置 |
| --- | --- | --- |
| PostgreSQL（自建/Neon） | **Hyperdrive** + Serverless Postgres（Neon/Supabase…） | `wrangler.api.toml [[hyperdrive]]` |
| MinIO / S3 | **R2**（走 S3 兼容接口，`STORAGE_DRIVER=s3`） | `[[r2_buckets]]` + S3 密钥 |
| BullMQ 队列 | **Cloudflare Queues**（代码内 `CloudflareQueueProvider`） | `[[queues.producers/consumers]]` |
| 进程内 setInterval 定时 | **Cron Triggers** → `scheduled()` → `runScheduledJobs()` | `[triggers] crons` |
| 用户商城/管理后台 | **Workers 静态资源**（`[assets]`），绑自定义域名 | `wrangler.web.toml` / `wrangler.admin.toml` |
| Playwright 自动化 | ⚠️ **不支持**，需独立 Linux 服务器 | 见第 6 节 |

## 0. 已上线的实际配置（照此复现即可）

| 角色 | 地址 | 实现 |
| --- | --- | --- |
| API | `https://dm-api.baitiane.top` | Worker `digital-mall-api` + Hyperdrive `2d1e1f8c…` |
| 用户商城 | `https://dm.baitiane.top` | Worker `digital-mall-web`（静态资源） |
| 管理后台 | `https://dm-admin.baitiane.top` | Worker `digital-mall-admin-web`（静态资源） |

**为什么前端不用 Pages**：Pages 自定义域名要求先在 DNS 建好 CNAME（需要 DNS 编辑权限），
而 Workers 自定义域名在 `wrangler deploy` 时会自动创建 DNS 记录和证书。用 `[assets]` 托管静态资源，
等于把「静态托管 + 域名 + 证书」一步做完，SPA 用 `not_found_handling = "single-page-application"` 回落。

**为什么必须用自定义域名**：`*.workers.dev` 在国内被 DNS 污染（实测解析到 `157.240.10.36` 等境外无关 IP），
`*.pages.dev` 则完全无解析。绑自有域名（NS 在 Cloudflare）才能访问。

> **关键约束**：Workers 上**不能跑 PGlite**（需要 WASM + 本地文件系统）。`packages/database/src/client.ts` 在检测到 Workers 运行时会对 pglite 连接串直接抛错；构建时 `@electric-sql/pglite` 也被 alias 成占位模块，不会打进产物。

## 2. 准备资源

```bash
npm i -g wrangler && wrangler login

# 1) Serverless PostgreSQL（以 Neon 免费库为例，控制台建库后复制连接串）
# 2) Hyperdrive（注意 wrangler 要求数组表 [[hyperdrive]]）
wrangler hyperdrive create digital-mall-db \
  --connection-string="postgres://user:pass@ep-xxx.neon.tech/neondb?sslmode=require"
# 把输出的 id 填入 wrangler.api.toml 的 [[hyperdrive]] id

# 3) 队列
wrangler queues create digital-mall-procurement

# 4) R2（可选：付款凭证/交付附件需要）
#    首次使用必须先在控制台启用 R2（需绑定支付方式），否则 API 返回 code 10042
wrangler r2 bucket create digital-mall
```

## 3. 配置密钥（Secrets）

敏感项一律用 secret 注入，不要写进 toml：

```bash
wrangler secret put JWT_SECRET
wrangler secret put ADMIN_JWT_SECRET
wrangler secret put ENCRYPTION_KEY            # 32 字节 hex 或长口令
wrangler secret put AUTOMATION_INTERNAL_TOKEN  # 与自动化服务一致
# 仅当启用 R2 时需要：
wrangler secret put S3_ACCESS_KEY_ID           # R2 Access Key ID
wrangler secret put S3_SECRET_ACCESS_KEY       # R2 Secret Access Key
wrangler secret put S3_ENDPOINT                # https://<account-id>.r2.cloudflarestorage.com
```

> `DATABASE_URL` **不需要**单独设置：Worker 优先使用 `env.HYPERDRIVE.connectionString`，
> 由 `src/cloudflare.ts` 注入 `process.env.DATABASE_URL`（`nodejs_compat_populate_process_env` 也会把 vars/secrets 注入 `process.env`）。

## 4. 迁移与种子（在本地连库跑，不要放进 Worker）

Worker 内不做迁移（`AUTO_MIGRATE=false`），升级时用 CLI 直连 Serverless Postgres：

```bash
cd packages/database
DATABASE_URL="postgres://user:pass@ep-xxx.neon.tech/neondb?sslmode=require" \
  ../../node_modules/.bin/tsx src/cli.ts migrate
DATABASE_URL="postgres://user:pass@ep-xxx.neon.tech/neondb?sslmode=require" \
  ../../node_modules/.bin/tsx src/cli.ts seed     # 可选：演示数据
```

> 注意：`src/cli.ts` **不读 `.env`**，必须显式传 `DATABASE_URL`，否则会退回 cwd 相对的 PGlite 目录。

## 5. 部署 API（Workers）

```bash
# 1) 构建 Workers 入口（产出 apps/api/dist/index.cloudflare.js）
pnpm --filter @digital-mall/api build:cloudflare

# 2) 预检（不消耗资源，只做打包校验）
npx wrangler deploy -c deploy/cloudflare/wrangler.api.toml --dry-run --outdir /tmp/wr-dry

# 3) 部署
npx wrangler deploy -c deploy/cloudflare/wrangler.api.toml
```

产物约 3.3 MB / gzip 610 KB，在 Workers 免费额度（1 MiB 压缩后）以内。

### Workers 环境行为差异（代码已适配）

- **队列**：`getQueue()` 被替换为 `CloudflareQueueProvider`（见 `packages/queue-sdk/src/queue.ts`）。
  `enqueue()` 写入 `PROCUREMENT_QUEUE` 绑定，消息体为 `{ id, queue, payload }`；
  `consume()` 只登记处理器，真正执行发生在 Worker 的 `queue()` 事件，按 `queue` 字段路由。
- **定时**：`registerBackgroundJobs({ startScheduler: false })` 不启动 `setInterval`（Workers 无此 API），
  改由 Cron Triggers 触发 `scheduled()` → `scheduler.runMatching(now)`，执行命中的 cron 表达式。
- **数据库**：postgres.js 每 isolate 单连接 `{ max: 1, prepare: false, fetch_types: false }`；
  Hyperdrive/事务池不支持预处理语句所以必须 `prepare: false`。
- **连接必须按请求隔离**（重要）：Workers 禁止跨请求复用 I/O 对象，把 postgres 客户端缓存在模块全局会报
  `Cannot perform I/O on behalf of a different request`。因此 `src/cloudflare.ts` 在**每个 fetch / scheduled / queue**
  里 `createDb()` + `setDbHandle()`，结束后 `setDbHandle(null)` 并 `close()`。Hyperdrive 负责底层连接复用。
- **环境注入**：`process.env` 在 Workers 上是只读快照，绑定通过 `globalThis.__DIGITAL_MALL_ENV_OVERRIDE__`
  传给 `@digital-mall/config` 与 `packages/database`，不依赖写 `process.env`；`DATABASE_URL` 取
  `env.HYPERDRIVE.connectionString`。
- **存储**：`STORAGE_DRIVER=s3`；未配 R2 时仅上传/下载接口报错，不影响主流程。
- **未绑定 Queues 时**：`queue()` 事件直接 ack 丢弃消息，避免毒消息堆积（本地 `wrangler dev` 常见）。

## 6. Playwright 自动化服务（不在 Workers 上）

Workers 无法运行 Chromium，`apps/automation` 需独立 Linux 服务器（1C1G 即可）：

```bash
docker build -f deploy/self-hosted/Dockerfile.automation -t digital-mall-automation .
docker run -d --restart unless-stopped -p 3010:3010 \
  -e DATABASE_URL="<同一个 Serverless Postgres 连接串>" \
  -e AUTOMATION_INTERNAL_TOKEN="<与 wrangler secret 一致>" \
  -e ENCRYPTION_KEY="<与 wrangler secret 一致>" \
  -e AUTOMATION_MOCK_BROWSER=false \
  digital-mall-automation
```

部署后把 `wrangler.api.toml` 的 `AUTOMATION_BASE_URL` 改成该地址（建议加 IP 白名单或反代鉴权）。
在此之前保持 `AUTOMATION_MOCK_BROWSER=true` 即可跑通全流程（无人值守的模拟驱动）。

## 7. 部署前端（Workers 静态资源）

前端 `baseURL` 支持 `VITE_API_BASE_URL`（见 `apps/web/src/api/client.ts`）：
同域留空走相对 `/api`，跨域填 API 域名。构建时必须注入，否则产物里是相对路径。

```bash
# 构建（注入线上 API 地址）
VITE_API_BASE_URL="https://dm-api.baitiane.top" pnpm --filter @digital-mall/web build
VITE_API_BASE_URL="https://dm-api.baitiane.top" pnpm --filter @digital-mall/admin build

# 部署（自定义域名在 toml 里声明，首次部署自动建 DNS + 证书，约 1-3 分钟生效）
npx wrangler deploy -c deploy/cloudflare/wrangler.web.toml
npx wrangler deploy -c deploy/cloudflare/wrangler.admin.toml
```

`wrangler.web.toml` 关键配置：

```toml
name = "digital-mall-web"
[assets]
directory = "../../apps/web/dist"
not_found_handling = "single-page-application"   # React Router 深链接回落 index.html

[[routes]]
pattern = "dm.baitiane.top"
custom_domain = true
```

> **坑**：同一个主机名不要同时挂在 Pages 自定义域名和 Worker 上，会互相抢路由，
> 表现为 HTTPS 证书不匹配 + HTTP 523。曾经出现的 `dm` 冲突就是先删掉 Pages 的域名再重新 deploy 才恢复。
>
> `wrangler.pages.*.toml` 与 `deploy/cloudflare/functions/` 保留作备选（同源反代），当前未使用。


## 8. 验证清单

1. `https://digital-mall-api.<subdomain>.workers.dev/api/health` 返回 `status: healthy` 且 `driver: postgres`。
2. Pages 首页商品列表正常（能读到 Hyperdrive 里的数据）。
3. 管理后台 `admin/admin123` 登录成功，供应商连通性测试可选。
4. 下一笔单：Queues 控制台出现 `digital-mall-procurement` 消息，订单经采购→交付→完成。
5. 等 5 分钟看 Cron 是否按时触发（Observability 里看 scheduled 调用）。
6. 扫码付款任务出现在后台付款工作台。

## 9. 成本与限制

- Neon 免费额度足够演示；Hyperdrive 免费额度 100k 查询/天。
- Queues 消费者 `max_retries=3`，失败任务仍会落数据库任务表，可在后台重试或人工处理。
- Workers 免费版：请求 10 万/天、CPU 10ms/请求，cron 触发也算请求。
- R2 未开通时，付款凭证上传与交付附件下载不可用（其余功能正常）。

## 10. 为什么数据库必须放 Cloudflare 之外

Cloudflare 的存储产品里**没有关系型数据库**：

| 产品 | 类型 | 能否顶替本项目的 PG |
| --- | --- | --- |
| D1 | SQLite（serverless） | ❌ 方言不同，需整体移植 |
| KV | 键值存储 | ❌ 无 SQL、无事务、最终一致 |
| R2 | 对象存储 | ❌ |
| Durable Objects | 单对象内的 SQLite | ❌ 单对象作用域，不适合全局订单库 |
| **Hyperdrive** | **连接池/查询缓存代理** | ⚠️ 不是数据库，必须指向外部 Postgres |

本项目是**深度绑定 PostgreSQL 方言**的，换成 D1 不是改连接串，而是重写数据层：

- `pgEnum` × 22 处（迁移里的 `CREATE TYPE ... AS ENUM`），D1 只有 TEXT，需改成文本 + CHECK 约束
- `jsonb` × 29 处，SQLite 只能存 TEXT 再手动序列化
- PG 专有 SQL × 101 处（`::int` / `::text` / `now()` / `interval` 等）
- **交互式事务 × 21 处**（`db.transaction(async (tx) => { 读 → 判断 → 写 })`）。
  D1 只支持事先确定好的 `batch()`，不支持事务内“读-改-写”，而订单状态机、采购幂等、库存扣减全依赖它
- 迁移文件整套是 PG 方言产物，需重新生成

所以“全部跑在 Cloudflare 上”只在两种前提下成立，且都不推荐做订单库：

1. **Cloudflare Containers 里跑 Postgres**（付费、Beta）：单实例 + 持久盘，无高可用，冷启动慢；
2. **PGlite(WASM) 塞进 Durable Object**：可持久化，但单点、性能与并发都不适合商城。

官方推荐路径就是「Serverless Postgres（Neon/Supabase）+ Hyperdrive」，与本文一致。
换算成本：Neon 免费额度 + Hyperdrive 免费 100k 查询/天，演示环境基本 0 成本，实测下单到交付 3 秒完成。

