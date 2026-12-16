# 1Panel 部署指南（Linux 服务器 · 1Panel 面板）

适用于已安装 **1Panel** 的 Linux 服务器：由 1Panel 的 OpenResty 负责域名、HTTPS 证书与 80/443 入口，本项目以 Docker Compose 运行在 1Panel 的 Docker 里，**不占用 80/443**，不需要 Caddy。

> 相关文件：
> - `docker-compose.1panel.yml` —— 1Panel 专用编排
> - `deploy/1panel/nginx.conf` —— 网关 Nginx（同源分发前端 + `/api`）
> - `.env.1panel.example` —— 生产环境变量模板
> - `scripts/setup-1panel.sh` —— 一键初始化 + 构建 + 启动 + 健康检查
> - `scripts/pack-1panel.sh` / `scripts/pack-1panel.ps1` —— 本地打包（Git Bash / PowerShell）
> - 纯 Docker（无 1Panel）部署见 `docs/DEPLOY_SELF_HOSTED.md`

## 1. 拓扑与端口

```text
浏览器
  │  http/https :80/:443
  ▼
1Panel OpenResty（host 网络，负责域名 + HTTPS 证书）
  ├─ 商城域名  shop.example.com   → 反代 http://127.0.0.1:18080 ─┐
  └─ 后台域名  admin.example.com  → 反代 http://127.0.0.1:18081 ─┤
                                                                 ▼
                                   gateway（nginx，仅绑定宿主机 127.0.0.1）
                                     ├─ 容器 80 → web:80     （用户商城静态）
                                     ├─ 容器 81 → admin:80   （管理后台静态）
                                     └─ /api/*  → api:3001   （Hono API）
                                                     │
                              ┌──────────────────────┼──────────────────────┐
                              ▼                      ▼                      ▼
                      postgres:5432          automation:3010          uploads 卷
                      （内部网络）            （Playwright）          （文件持久化）
```

要点：

- 只有 `gateway` 映射宿主机端口，且只绑 `127.0.0.1`（公网扫不到 18080/18081）。
- 默认网关端口 **18080（商城）/ 18081（后台）**，由 `.env` 的 `GATEWAY_SHOP_PORT` / `GATEWAY_ADMIN_PORT` 控制；用 18080/18081 是为了避开 1Panel 自带 phpMyAdmin 常占用的 8081 等常见端口。若端口被占，改 `.env` 对应变量后重建 gateway 并同步 1Panel 反代即可。
- 1Panel 的 OpenResty 默认是 **host 网络**，容器内 `127.0.0.1` 就是宿主机回环，所以反代直接填 `http://127.0.0.1:18080` / `:18081`。
- 前端与 API 同源（各自域名下走 `/api/*`），不需要配置 CORS。
- 队列 / 定时任务 / 缓存走进程内实现，单机不需要 Redis。

## 2. 前置条件

| 项 | 要求 |
| --- | --- |
| 1Panel | 已安装，且应用商店已安装 **OpenResty**（默认占用 80/443） |
| Docker | 1Panel 自带 Docker 与 Compose v2（`docker compose version` 有输出） |
| 服务器配置 | 2C4G 起步；Playwright 跑真实 Chromium 建议 4C8G，磁盘 ≥ 30G |
| 域名（可选） | 商城、后台两个域名 A 记录指向服务器 IP；中国大陆服务器需 ICP 备案 |
| 端口 | 只对公网放通 80/443；**不要**放通 18080/18081/3001/3010/5432 |

> 没有域名也能先跑起来：1Panel 创建网站时主域名直接填服务器 IP，或用 SSH 隧道访问（见第 6 节）。

## 3. 上传代码到服务器

目标目录约定为 `/opt/digital-mall`（可改，下文命令同步替换）。

**方式 A：本地打包上传（推荐，当前仓库未配置远程）**

在本地项目根目录执行打包脚本：

```bash
# Windows Git Bash / macOS / Linux
bash scripts/pack-1panel.sh
```

Windows PowerShell 下 `bash` 不在 PATH 时：`.\scripts\pack-1panel.ps1`（或 `powershell -ExecutionPolicy Bypass -File .\scripts\pack-1panel.ps1`）。

产物：`release/digital-mall-1panel-<时间戳>.tar.gz`（约 300KB），自动排除 `node_modules`、`*.stale`、`dist`、`.git`、本地 `data/`、`backups/`、本地 `.env`、旧压缩包等，并校验必需文件齐全、无敏感/垃圾文件，最后打印 SHA256。

> 注意：项目根目录原来的 `digital-mall-complete.zip` 是早期旧整包（已删除），**不要**拿它部署；1Panel 部署只用 `release/` 下最新的 `.tar.gz`。

上传二选一：

- 1Panel 面板：**文件** → 进入 `/opt/digital-mall` → 上传该 `.tar.gz`；
- 或 `scp release/digital-mall-1panel-<时间戳>.tar.gz root@<服务器IP>:/opt/digital-mall/`。

服务器解压（1Panel 左侧「终端」或 SSH）：

```bash
cd /opt/digital-mall
tar xzf digital-mall-1panel-<时间戳>.tar.gz
ls docker-compose.1panel.yml scripts/setup-1panel.sh   # 确认文件在
```

> 压缩包是**平铺结构**（没有顶层目录），用 `tar xzf` 解压不会多出目录。
> 如果用 1Panel「文件 → 解压」按钮，面板会按压缩包名自动新建一层子目录（如 `/opt/digital-mall/digital-mall/`）：
> - 直接进子目录部署：`cd /opt/digital-mall/digital-mall && bash scripts/setup-1panel.sh`；
> - 或提到外层：`cd /opt/digital-mall && cp -a digital-mall/. . && rm -rf digital-mall`（`cp -a 源/. 目标` 会连隐藏文件一起复制）。

**方式 B：git 仓库**

```bash
mkdir -p /opt/digital-mall && cd /opt/digital-mall
git clone <仓库地址> .
```

## 4. 一键部署

在服务器项目根目录执行（root 身份）：

```bash
cd /opt/digital-mall
bash scripts/setup-1panel.sh
```

脚本幂等，重复执行可用于升级：

1. 检查 `docker` 与 `docker compose`；
2. 首次运行时从 `.env.1panel.example` 生成 `.env`，并把仍是 `change-me*` 的占位符替换为随机密钥：
   `POSTGRES_PASSWORD`、`JWT_SECRET`、`ADMIN_JWT_SECRET`、`ENCRYPTION_KEY`、`AUTOMATION_INTERNAL_TOKEN`（已有 `.env` 则保留，只补缺失项）；
3. `docker compose -f docker-compose.1panel.yml up -d --build`；
4. 轮询 `http://127.0.0.1:$(GATEWAY_SHOP_PORT)/api/health` 直到就绪，打印容器状态与下一步提示。

成功时最后会输出：

```text
[setup-1panel] 健康检查通过：{"code":0,"message":"ok","data":{"status":"healthy","driver":"postgres",...}}
[setup-1panel] 部署完成！下一步在 1Panel 面板配置反向代理：
    1) 「网站 → 创建网站 → 反向代理」
       商城域名  →  http://127.0.0.1:18080
       后台域名  →  http://127.0.0.1:18081
```

> 可重复执行：升级代码后（`tar` 覆盖或 `git pull`）再跑同一脚本即可，`.env` 中真实密钥保持不变。
> **`ENCRYPTION_KEY` 上线后不要再改**，否则已加密的交付内容 / 供应商密钥无法解密。

### 4.1 终端别断：长构建放后台

首次构建约 5–10 分钟，**1Panel 网页终端可能中途超时断开**（提示「连接已断开 / 会话已失效」），前台进程会随会话被杀。推荐本机 SSH 执行，或在服务器上放后台：

```bash
cd /opt/digital-mall
setsid nohup bash scripts/setup-1panel.sh > deploy.log 2>&1 < /dev/null &
tail -f deploy.log        # Ctrl+C 只退出日志跟踪；终端断了重连后继续 tail -n 50 deploy.log
```

已有镜像层会命中缓存，中断后重跑通常 1–2 分钟完成。

### 4.2 Chromium 下载与构建加速

`Dockerfile.automation` 已把 apt 依赖、playwright-core、Chromium 安装层放在 COPY 业务代码之前：**只改业务代码重建时这些层是 `CACHED`，不会重复下载 Chromium**（约 170MB）。只有首次构建、`docker builder prune` / `docker system prune` 清掉构建缓存、升级基础镜像或改动这些安装行时才重新下载。

国内服务器可在 `.env` 设置（改完重跑 `setup-1panel.sh`）：

```ini
NPM_REGISTRY=https://registry.npmmirror.com
PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
```

不需要真实浏览器自动化时，可完全跳过 Chromium 下载（约省 170MB 流量与几分钟）：

```ini
INSTALL_CHROMIUM=false
AUTOMATION_MOCK_BROWSER=true
```

### 4.3 手动执行（等价）

```bash
cp .env.1panel.example .env
# 编辑 .env 填好所有 change-me* 密钥
openssl rand -hex 32   # 分别生成 JWT_SECRET / ADMIN_JWT_SECRET / ENCRYPTION_KEY
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 16   # AUTOMATION_INTERNAL_TOKEN
docker compose -f docker-compose.1panel.yml up -d --build
```

首次启动 `AUTO_MIGRATE=true` 自动建表；`AUTO_SEED=true` 在空库写入种子数据。**拿到种子数据后把 `.env` 的 `AUTO_SEED` 改为 `false`**，执行 `docker compose -f docker-compose.1panel.yml up -d` 生效（防止误清库后自动灌回演示数据）。

默认账号：

| 端 | 账号 | 密码 | 说明 |
| --- | --- | --- | --- |
| 管理后台 | `admin` | `admin123` | 超级管理员，**首次登录后立即改密** |
| 管理后台 | `ops` | `ops123456` | 采购专员 |
| 用户商城 | `demo` | `demo123456` | 演示用户，上线后建议禁用或改密 |

## 5. 在 1Panel 配置反向代理与 HTTPS

> 前置：1Panel 应用商店已安装 OpenResty；「系统 → 防火墙」放通 `80`、`443`（云服务器安全组同步放通）。
> 先确认实际端口：`grep '^GATEWAY_' /opt/digital-mall/.env`（默认 `18080` / `18081`，下文按默认写）。

### 5.1 商城站点

1. 1Panel 左侧 **网站 → 创建网站 → 反向代理**；
2. 主域名填 `shop.example.com`（无域名时填服务器 IP）；
3. 代理地址填 `http://127.0.0.1:18080`；
4. 其余保持默认，确认创建。

### 5.2 后台站点

同样再建一个：

- 主域名：`admin.example.com`（建议独立子域名，后台不公开更好）
- 代理地址：`http://127.0.0.1:18081`

### 5.3 开启 HTTPS

1. 商城站点 **配置 → HTTPS**；
2. 启用 HTTPS，证书来源选 **Let's Encrypt**（填邮箱自动申请；需域名已解析到本机且 80 可从公网访问）或上传已有证书；
3. 保存后开启「HTTP 自动跳转到 HTTPS」；
4. 后台站点同样操作。

### 5.4 上传大小限制（重要）

网关层已设 `client_max_body_size 20m`，但 1Panel OpenResty 默认约 1MB。上传凭证图片、自动化截图超过 1MB 会报 **413 Request Entity Too Large**，需放宽：

1. 站点 **配置 → 配置文件**；
2. 在 `server { ... }` 块内加一行 `client_max_body_size 20m;`；
3. 保存（1Panel 会自动 reload OpenResty）；两个站点都加。

## 6. 验证

服务器上先验证容器链路（绕开域名）：

```bash
curl -fsS http://127.0.0.1:18080/api/health     # {"code":0,"message":"ok","data":{"status":"healthy","driver":"postgres",...}}
curl -sI http://127.0.0.1:18080/ | head -n1      # HTTP/1.1 200 OK（商城）
curl -sI http://127.0.0.1:18081/ | head -n1      # HTTP/1.1 200 OK（后台）
docker compose -f docker-compose.1panel.yml ps    # 全部 Up (healthy)
```

再验证域名（经 1Panel OpenResty）：

```bash
curl -fsS https://shop.example.com/api/health
curl -sI https://admin.example.com/ | head -n1
```

浏览器验证：商城首页出商品 → 注册/登录 → 下一单走完「支付 → 采购 → 交付」；后台 `admin / admin123` 能登录，「扫码付款工作台」「供应商」正常。

**暂无域名 / 不想暴露公网时**，用 SSH 端口转发在本机访问：

```bash
ssh -L 18080:127.0.0.1:18080 -L 18081:127.0.0.1:18081 root@<服务器IP>
# 本机浏览器打开 http://127.0.0.1:18080（商城） / http://127.0.0.1:18081（后台）
```

### 上线收尾清单

- [ ] 修改后台 `admin` 密码；处理 `ops` / 演示用户 `demo`
- [ ] `.env` 设 `AUTO_SEED=false` 并 `docker compose -f docker-compose.1panel.yml up -d`
- [ ] 只对公网放通 80/443（以及你的 1Panel 面板端口）；不要放通 18080/18081
- [ ] 两个站点开启 HTTPS 并强制跳转；站点配置加 `client_max_body_size 20m;`
- [ ] 云服务器安全组与 1Panel 防火墙规则一致

## 7. 日常运维

| 场景 | 操作 |
| --- | --- |
| 看状态 / 启停 / 重启 | 1Panel **容器 → 容器列表** 筛选 `digital-mall-*`；或 `docker compose -f docker-compose.1panel.yml ps` |
| 看日志 | 1Panel 容器详情「日志」，或 `docker logs -f digital-mall-api`（另有 `-gateway` / `-automation` / `-web` / `-admin`） |
| 升级发布 | 本地重新打包 → 上传 → 服务器 `tar xzf 新包` 覆盖 → 后台执行 `setsid nohup bash scripts/setup-1panel.sh > deploy.log 2>&1 < /dev/null &`（只重建有变化的镜像，数据卷与 `.env` 保留） |
| 修改配置 | 改 `.env` 后 `docker compose -f docker-compose.1panel.yml up -d`（仅重建受影响容器） |
| 手动备份数据库 | `docker compose -f docker-compose.1panel.yml exec db-backup /bin/sh /backup.sh`，产物在 `./backups/*.dump`，保留最近 14 份（容器每日 03:00 自动执行） |
| 备份上传文件 | `docker run --rm -v digital-mall_uploads:/data:ro -v "$PWD/backups:/backup" alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .` |
| 恢复数据库 | 见下方命令块 |
| 卸载（保留数据） | `docker compose -f docker-compose.1panel.yml down` |
| 彻底清空（含数据） | `docker compose -f docker-compose.1panel.yml down -v`（**不可恢复**，先备份） |

恢复数据库：

```bash
cd /opt/digital-mall
docker compose -f docker-compose.1panel.yml stop api
docker compose -f docker-compose.1panel.yml exec -T postgres \
  pg_restore -U digital -d digital_mall --clean --if-exists < backups/digital_mall_YYYYMMDD_HHMMSS.dump
docker compose -f docker-compose.1panel.yml start api
```

（`POSTGRES_USER` / `POSTGRES_DB` 改过的话替换 `-U` / `-d` 参数。）

## 8. 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| `gateway` 启动失败：`Bind for 127.0.0.1:xxxx failed: port is already allocated` | 端口被占用（很常见：1Panel 的 `1Panel-phpmyadmin-*` 占用 8081）。改 `.env` 的 `GATEWAY_SHOP_PORT` / `GATEWAY_ADMIN_PORT` 为空闲端口（默认已是 18080/18081），执行 `docker compose -f docker-compose.1panel.yml up -d` 重建 gateway，并把 1Panel 反代地址同步改掉 |
| `api` / `automation` 容器反复 `Restarting`，日志有 `ERR_MODULE_NOT_FOUND`、`Cannot find package '@digital-mall/...'` 或 `未找到数据库迁移目录` | 旧版镜像构建缺陷（运行层缺依赖 / 缺迁移目录），**最新代码已修复**（`apps/*/tsup.config.ts` 全量打包、`Dockerfile.automation` 补 drizzle）。更新到最新包后重跑 `setup-1panel.sh` 重建镜像 |
| `api` 容器反复重启（其他原因） | `docker logs digital-mall-api --tail 100`：多为建库后改过 `POSTGRES_PASSWORD`（已有数据卷不会同步新密码，需库内 `ALTER USER` 或备份后 `down -v` 重建），或 `.env` 缺密钥 |
| 1Panel 终端部署到一半「连接已断开 / 会话已失效」 | 网页终端会话时限短于构建时间。改用本机 SSH 或 `setsid nohup bash scripts/setup-1panel.sh > deploy.log 2>&1 < /dev/null &`；缓存命中后重跑很快 |
| 每次重新部署都重新下载 Chromium | 仅旧版 `Dockerfile.automation` 会（COPY 代码在浏览器安装层之前）。最新代码已把浏览器层前置，只改代码重建会显示 `CACHED`；也可在 `.env` 设 `INSTALL_CHROMIUM=false` 跳过（同时 `AUTOMATION_MOCK_BROWSER=true`） |
| 构建慢 / `pnpm install` 超时 / `docker pull` 拉不动基础镜像 | `.env` 设 `NPM_REGISTRY=https://registry.npmmirror.com`、`PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`；基础镜像在 1Panel「容器 → 配置 → 镜像加速」配国内源后重试 |
| 自动化镜像里 Chromium 没装上 | 不影响启动，运行时自动回落模拟驱动；想显式降级设 `AUTOMATION_MOCK_BROWSER=true` |
| 上传文件报 413 | 见 5.4，在 1Panel 两个站点的配置里加 `client_max_body_size 20m;` |
| 域名访问 502 | ① `curl -fsS http://127.0.0.1:18080/api/health` 确认容器正常；② 检查 1Panel 反代地址是否为 `http://127.0.0.1:18080`（商城）/ `http://127.0.0.1:18081`（后台）；③ 若 OpenResty 被改成了非 host 网络，可把 compose 的 `gateway.ports` 改成 `"0.0.0.0:18080:80"` / `"0.0.0.0:18081:81"`，反代改 `http://<服务器内网IP>:18080` 等（防火墙仅放行内网/本机） |
| 服务器本机 `curl 127.0.0.1:18080` 正常但浏览器打不开域名 | 1Panel 防火墙 / 云安全组未放通 80/443，或未在 1Panel 创建网站并反代 |
| Let's Encrypt 申请证书失败 | 域名 A 记录未生效、80 被安全组/防火墙挡住、国内域名未备案被拦截 |
| 解压后目录多了一层（如 `/opt/digital-mall/digital-mall`） | 用了 1Panel「文件 → 解压」按钮（按压缩包名建子目录）或上传了旧 zip。用 `tar xzf` 解压到 `/opt/digital-mall`，或直接进子目录执行 `bash scripts/setup-1panel.sh` |
| 想用 1Panel「容器 → 编排」管理 | 不推荐：编排会把 YAML 放进 1Panel 自己的 compose 目录，`build.context: .`、`./deploy/...`、`./backups` 与 `.env` 会指错位置。用脚本部署后容器同样出现在「容器列表」，可正常启停、看日志、看监控 |

## 9. 与现有部署方式的关系

- `docker-compose.yml` + Caddy：适用于**没有 1Panel、80/443 空闲**的纯 Docker 服务器，见 `docs/DEPLOY_SELF_HOSTED.md`。
- `docker-compose.1panel.yml`：适用于 **1Panel 已占用 80/443** 的服务器，由 1Panel OpenResty 做入口，文档即本文件。
- Cloudflare 方案：见 `docs/DEPLOY_CLOUDFLARE.md`。
- 三者选一，不要同时启动占用同一批数据卷 / 域名。
