# 自托管部署指南（单机 Linux · Docker Compose）

本机部署整套系统：PostgreSQL、API、用户商城、管理后台、Playwright 自动化、Caddy（自动 HTTPS）、每日备份。
**不需要 Cloudflare，也不需要对象存储** —— 文件落在本机磁盘的 `uploads` 卷。

推荐配置：2C4G 起步（Playwright 跑真实浏览器时 4C8G 更稳）。

> 服务器上装了 **1Panel** 面板？80/443 已被 1Panel 的 OpenResty 占用，请改用 `docker-compose.1panel.yml`，见 [DEPLOY_1PANEL.md](DEPLOY_1PANEL.md)。

## 1. 拓扑

```
                 Caddy (80/443, 自动证书)
   shop.example.com   ──/api/*──► api:3001 ──► postgres:5432
        └─ 其余 ─────► web:80                  └─► automation:3010
   admin.example.com  ──/api/*──► api:3001
        └─ 其余 ─────► admin:80

   nginx (仅调试用): :8080 → 商城, :8081 → 后台（IP 直连、无证书）
   文件: uploads 卷 → /app/data/uploads（API 与 automation 共用）
   队列/定时: 进程内（memory），无需 Redis
```

前端与 API **同源**（都走各自域名下的 `/api`），所以不需要配 CORS。

## 2. 前置要求

- Docker 24+ 与 Compose v2（`docker compose version` 有输出即可）
- 三个域名 A 记录指向本机：`SHOP_DOMAIN`、`ADMIN_DOMAIN`、`API_DOMAIN`
- 放通 80/443（Caddy 首次申请证书走 80 的 HTTP-01 校验）
- 若用云服务器安全组，记得同时放通这两个端口

> 暂时没有域名也能跑，见第 7 节「无域名调试」。

## 3. 配置

```bash
cp .env.example .env
openssl rand -hex 32   # 执行 3 次，分别填 JWT_SECRET / ADMIN_JWT_SECRET / ENCRYPTION_KEY
openssl rand -hex 16   # 填 AUTOMATION_INTERNAL_TOKEN
```

`.env` 必填项（缺任意一项 compose 会拒绝启动，这是故意的）：

```ini
SHOP_DOMAIN=example.com
ADMIN_DOMAIN=admin.example.com
API_DOMAIN=api.example.com
POSTGRES_PASSWORD=换成强口令
JWT_SECRET=...
ADMIN_JWT_SECRET=...
ENCRYPTION_KEY=...
AUTOMATION_INTERNAL_TOKEN=...
```

`ENCRYPTION_KEY` 用于加密交付内容。**上线后不要再改**，改了旧的交付内容将无法解密。

## 4. 启动

```bash
docker compose up -d --build     # 首次构建约 5-10 分钟（含 Chromium 下载）
docker compose ps                # 等所有服务 healthy
docker compose logs -f api       # 观察迁移与种子写入
```

首次启动时：`AUTO_MIGRATE=true` 自动建表；`AUTO_SEED=true` 在空库写入种子数据（幂等，已有数据会跳过）。

默认账号：

| 端 | 账号 | 密码 |
| --- | --- | --- |
| 管理后台 | `admin` | `admin123` |
| 管理后台 | `ops` | `ops123456` |
| 用户商城 | `demo` | `demo123456` |

**拿到种子数据后建议把 `AUTO_SEED` 改回 `false`**（防止误清库后自动灌回演示数据）。

## 5. 验证清单

```bash
curl https://api.example.com/api/health      # {"status":"healthy","driver":"postgres"}
curl -s https://example.com/ | head -c 100   # 商城 HTML
curl -s https://admin.example.com/ | head -c 100
```

浏览器验证：商城首页有商品；后台能登录；下一笔单走完「支付 → 采购 → 交付」。

## 6. 日常运维

```bash
docker compose logs -f api automation caddy   # 看日志
docker compose restart api                    # 重启单个服务
docker compose down && docker compose up -d   # 全量重启（数据在卷里，不会丢）

# 升级
git pull && docker compose up -d --build

# 备份（每日 03:00 自动跑，产物在 ./backups，保留 14 份）
docker compose exec db-backup /bin/sh /backup.sh

# 恢复（先停 api 避免写入竞争）
docker compose stop api
docker compose exec -T postgres pg_restore -U digital -d digital_mall --clean --if-exists < backups/xxx.dump
docker compose start api
```

文件数据在 `uploads` 卷里，备份数据库**不会**带上附件，需要单独备份：

```bash
docker run --rm -v digital-mall_uploads:/data -v $PWD/backups:/backup alpine \
  tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

## 7. 无域名调试（IP 直连）

不用改任何配置，`docker compose up -d` 之后：

- 商城：`http://<服务器IP>:8080`
- 后台：`http://<服务器IP>:8081`
- API：`http://<服务器IP>:3001` 不对外暴露，只能通过上面两个入口的 `/api`

此时 Caddy 仍会尝试签证书，域名未解析会失败重试但不影响 8080/8081。
不想要 Caddy 可以 `docker compose up -d --scale caddy=0`。

## 8. 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| Caddy 日志报 `no such host` / 证书一直 pending | 域名未解析到本机，或 80 端口被占用/未放通 |
| `port 80 already in use` | 宿主机已有 nginx/apache，先停掉或改用 8080/8081 调试入口 |
| automation 日志出现「真实浏览器启动失败，回落到模拟驱动」 | Chromium 没装成功。镜像构建日志里搜 `Chromium`；也可显式降级 `AUTOMATION_MOCK_BROWSER=true` |
| api 反复重启 | 看 `docker compose logs api`，多半是 `.env` 缺密钥或数据库密码不一致 |
| 磁盘涨得快 | `docker system df` 清理旧镜像；`backups/` 与 `uploads` 卷单独关注 |
| 想加 Redis 做队列 | 单机不需要；要多实例时再加 Redis 并设 `QUEUE_DRIVER=bullmq`（注意需在 API 镜像里补 bullmq 依赖） |

## 9. 与 Cloudflare 方案的关系

`docs/DEPLOY_CLOUDFLARE.md` 是另一条路线（Workers + Pages + Hyperdrive + R2 + Queues）。
两条路线并行存在，但**不要混用**：本文件的 compose 已经把存储改成 `local`、队列改成 `memory`，
与 Cloudflare 那套的 `r2` / `queues` 配置互不影响，按需二选一即可。
