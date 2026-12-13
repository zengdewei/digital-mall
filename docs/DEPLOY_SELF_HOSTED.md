# 自托管部署指南（Linux + Docker Compose）

本文覆盖在一台 Linux 服务器（2C4G 起步，推荐 4C8G）上，用 Docker Compose 一键拉起整套系统：PostgreSQL、Redis、MinIO、API、用户商城、管理后台、Playwright 自动化服务、Nginx 与每日数据库备份。

## 1. 前置要求

| 组件 | 版本 | 说明 |
| --- | --- | --- |
| Docker | ≥ 24 | 含 Docker Compose v2（`docker compose` 子命令） |
| 操作系统 | 任意支持 Docker 的 Linux | Ubuntu 22.04 / Debian 12 均已验证可用 |
| 端口 | 80 | 对外入口；5432/6379/9000/9001/3001/3010 可不对外暴露 |
| 域名（可选） | - | 生产建议配置域名与 HTTPS |

自动化服务镜像基于 `mcr.microsoft.com/playwright`（Chromium），首次构建需要下载约 1GB 镜像层。

## 2. 一键启动

```bash
# 1) 解压项目包后进入目录
cd digital-mall

# 2) 准备环境变量（必须修改三个密钥）
cp .env.example .env
vim .env
```

`.env` 中必须修改的生产项：

```dotenv
JWT_SECRET=<随机 32+ 字符，用户端登录令牌签名>
ADMIN_JWT_SECRET=<随机 32+ 字符，管理端登录令牌签名>
ENCRYPTION_KEY=<随机 32+ 字符，供应商凭据/交付内容加密>
AUTOMATION_INTERNAL_TOKEN=<随机字符串，API↔自动化服务内部鉴权>
```

生成随机密钥的快捷方式：`openssl rand -hex 24`。

```bash
# 3) 启动全部服务（首次构建约 3-8 分钟）
docker compose up -d

# 4) 观察启动状态（api 与 automation 有 30s 健康检查宽限期）
docker compose ps
docker compose logs -f api
```

启动完成后的入口：

| 服务 | 地址 | 说明 |
| --- | --- | --- |
| 用户商城 | `http://<服务器IP>/` | Nginx 统一入口 |
| 管理后台 | `http://<服务器IP>/admin/` | 默认账号 `admin / admin123` |
| API | `http://<服务器IP>/api/health` | 健康检查 |
| MinIO 控制台 | `http://<服务器IP>:9001` | `digitalminio / digitalminio_pass` |
| 自动化服务 | `http://<服务器IP>:3010/health` | Playwright 独立服务 |

> 首次启动时 API 容器自动执行数据库迁移与种子数据（`AUTO_MIGRATE=true`、`AUTO_SEED=true`，见 `.env` 可关闭）。种子数据包含演示分类、商品、两家模拟供应商（余额自动付款 + 扫码人工付款各一家）与 135 张卡密库存。

## 3. 服务拓扑（docker-compose.yml）

```
nginx:80 ──┬── web        (用户商城静态资源, nginx:1.27-alpine)
           ├── admin      (管理后台静态资源)
           └── /api/* ─── api:3001 (Hono, node:22-slim)
                              ├── postgres:5432 (Drizzle 迁移)
                              ├── redis:6379    (BullMQ 队列 + 缓存)
                              ├── minio:9000    (S3 兼容对象存储)
                              └── automation:3010 (Playwright 服务)
db-backup      每日 03:00 pg_dump 到 ./backups/（保留最近 14 份）
```

前端镜像构建参数 `APP=web|admin` 复用同一个 `Dockerfile.frontend`（构建产物由内置 nginx 托管，并把 `/api` 反代到 api 容器）。

## 4. 数据库初始化与种子

容器内已自动完成，如需手动重置：

```bash
# 迁移 + 种子（幂等，已有数据时跳过种子）
docker compose exec api node dist/cli.js migrate
docker compose exec api node dist/cli.js seed

# 完全重置（危险：清空全部业务数据）
docker compose exec api node dist/cli.js reset
```

生产环境关闭自动迁移：`.env` 中设 `AUTO_MIGRATE=false`，升级时手动执行 `migrate`。

## 5. 首次上线检查清单

1. `GET http://<IP>/api/health` 返回 `{"code":0,...,"status":"healthy"}`。
2. 打开商城首页能看到分类与商品；打开 `/admin/` 用 `admin/admin123` 登录后**立即修改默认密码**（管理后台 → 管理员 → 修改密码）。
3. 管理后台 → 供应商管理：确认两家模拟供应商存在，点击「测试连通」均成功。
4. 用演示账号 `demo/demo123456` 在商城下单走通一轮自动采购（模拟支付按钮已明确标注为演示）。
5. 供应商扫码付款工作台（管理后台 → 付款工作台）确认二维码任务卡正常渲染。

## 6. 域名与 HTTPS

编辑 `deploy/self-hosted/nginx.conf` 中的 `server_name`，将 `proxy_pass` 保持不变，套一层 TLS：

```bash
# 推荐：宿主机安装 certbot，宿主 443 → 容器 80
sudo certbot --nginx -d your-domain.com
```

或直接在 nginx.conf 中挂载证书并监听 443。前端资源为静态文件，开启 CDN 缓存时排除 `/api/*` 即可。

## 7. 备份与恢复

```bash
# 手动触发一次备份（生成的文件在 ./backups/）
docker compose exec postgres pg_dump -U digital digital_mall > backups/manual_$(date +%F).sql

# 恢复（先停 api 避免写入竞争）
docker compose stop api
cat backups/<文件>.sql | docker compose exec -T postgres psql -U digital -d digital_mall
docker compose start api
```

`scripts/backup-db.sh` / `scripts/restore-db.sh` 与 `db-backup` 容器内置了同样的逻辑（gzip 压缩、保留 14 份）。

## 8. 升级发布

```bash
git pull            # 或解压新版本包覆盖
docker compose build api web admin automation
docker compose up -d
docker compose exec api node dist/cli.js migrate   # 如有新迁移
```

## 9. 常见问题

| 现象 | 处理 |
| --- | --- |
| `api` 容器健康检查失败 | `docker compose logs api` 查看；多为 `DATABASE_URL`/密钥未配置或 Postgres 未就绪 |
| 管理后台登录后接口 401 | `ADMIN_JWT_SECRET` 与登录时不一致（改密钥后旧令牌失效，重新登录即可） |
| 商品图片不显示 | MinIO 未创建桶或 `S3_PUBLIC_BASE_URL` 不对；管理后台 → 系统设置里检查资产地址 |
| 自动化任务一直 pending | `docker compose logs automation`；确认 `AUTOMATION_INTERNAL_TOKEN` 与 api 侧一致 |
| 80 端口被宿主占用 | 修改 compose 中 nginx 端口映射，如 `"8080:80"` |

## 10. 资源占用参考

空载全套服务约占用：内存 1.6GB（其中 Playwright/Chromium 约 500MB）、磁盘（镜像）约 2.5GB。低配服务器可把 `db-backup`、`minio` 改为宿主机定时任务/本地存储驱动（`STORAGE_DRIVER=local`）以节省资源。
