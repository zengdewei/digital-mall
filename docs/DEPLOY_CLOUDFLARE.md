# Cloudflare 部署指南（Workers + Pages）

本项目做了基础设施 Provider 抽象（数据库/存储/队列/缓存/调度），API 与两个前端都能部署到 Cloudflare。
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
| 用户商城/管理后台 | **Pages**（静态托管，`VITE_API_BASE_URL` 指向 Worker） | `wrangler.pages.*.toml` |
| Playwright 自动化 | ⚠️ **不支持**，需独立 Linux 服务器 | 见第 6 节 |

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

## 7. 部署前端（Pages）

前端 `baseURL` 支持 `VITE_API_BASE_URL`（见 `apps/web/src/api/client.ts`、`apps/admin/src/api/client.ts`）：
同域时留空走相对 `/api`，跨域时填 Worker 地址（Worker 已配 CORS 白名单）。

```bash
# 构建（把 Worker 地址换成你部署出来的实际域名）
VITE_API_BASE_URL="https://digital-mall-api.<subdomain>.workers.dev" \
  pnpm --filter @digital-mall/web build
VITE_API_BASE_URL="https://digital-mall-api.<subdomain>.workers.dev" \
  pnpm --filter @digital-mall/admin build

# 部署
npx wrangler pages deploy apps/web/dist   -c deploy/cloudflare/wrangler.pages.web.toml   --project-name digital-mall-web
npx wrangler pages deploy apps/admin/dist -c deploy/cloudflare/wrangler.pages.admin.toml --project-name digital-mall-admin
```

部署后记得把 `wrangler.api.toml` 的 `CORS_ORIGINS` 改成真实的 Pages 域名并重新部署 Worker。

> `deploy/cloudflare/functions/api/[[route]].ts` 是「同源反代」备选方案：只有把 `functions/` 目录放到部署根目录时
> Pages Functions 才会生效。走 `VITE_API_BASE_URL` 直连 Worker 更简单可控，推荐后者。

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
