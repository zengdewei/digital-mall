#!/usr/bin/env bash
# ============================================================
# 数字优选 Digital Mall —— 1Panel 一键部署脚本
#
# 在服务器项目根目录执行（1Panel 终端或 SSH 均可）：
#   bash scripts/setup-1panel.sh
#
# 做的事情（幂等，可重复执行用于升级）：
#   1. 检查 docker / docker compose
#   2. 没有 .env 时从 .env.1panel.example 生成，并自动补全缺失/占位的密钥
#   3. docker compose up -d --build
#   4. 等待网关健康检查通过，打印访问地址与 1Panel 反代配置提示
# ============================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE_FILE="docker-compose.1panel.yml"
ENV_FILE=".env"
ENV_EXAMPLE=".env.1panel.example"

info() { printf '\033[32m[setup-1panel]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[setup-1panel]\033[0m %s\n' "$*"; }
die()  { printf '\033[31m[setup-1panel]\033[0m %s\n' "$*" >&2; exit 1; }

# ---------- 1. 前置检查 ----------
command -v docker >/dev/null 2>&1 || die "未找到 docker，请先在 1Panel 应用商店安装 Docker"
docker compose version >/dev/null 2>&1 || die "未找到 docker compose v2，请升级 Docker / Compose 插件"
command -v openssl >/dev/null 2>&1 || die "未找到 openssl，无法生成密钥（可手动编辑 .env 后重试）"

[ -f "$COMPOSE_FILE" ] || die "缺少 $COMPOSE_FILE，请在项目根目录执行"
[ -f "$ENV_EXAMPLE" ] || die "缺少 $ENV_EXAMPLE"

if [ "$(id -u)" -ne 0 ] && ! docker info >/dev/null 2>&1; then
  die "当前用户无权访问 Docker，请用 root 执行（1Panel 终端默认即 root）"
fi

# ---------- 2. 生成 / 补全 .env ----------
if [ ! -f "$ENV_FILE" ]; then
  cp "$ENV_EXAMPLE" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  info "已从 $ENV_EXAMPLE 生成 $ENV_FILE"
else
  info "已存在 $ENV_FILE，保留现有配置，仅补全缺失/占位密钥"
fi

# 读取 .env 中某个键的值（去掉 CR 与首尾空白）
env_get() {
  local key="$1"
  local line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n1 || true)"
  printf '%s' "${line#*=}" | tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'
}

# 写入/替换 .env 中的键（用 awk 避免密钥里的特殊字符被 sed 解释）
env_set() {
  local key="$1" value="$2"
  local tmp="${ENV_FILE}.tmp.$$"
  awk -v k="$key" -v v="$value" 'BEGIN { FS=OFS="=" } $1 == k { print k "=" v; next } { print }' "$ENV_FILE" > "$tmp"
  mv "$tmp" "$ENV_FILE"
}

# 缺失或仍是 change-me 占位符时生成随机密钥
ensure_secret() {
  local key="$1" len="$2"
  local cur
  cur="$(env_get "$key")"
  if [ -z "$cur" ] || [[ "$cur" == change-me* ]]; then
    local val
    val="$(openssl rand -hex "$len")"
    if grep -qE "^${key}=" "$ENV_FILE"; then
      env_set "$key" "$val"
    else
      printf '\n%s=%s\n' "$key" "$val" >> "$ENV_FILE"
    fi
    info "已生成 $key（${len} 字节 hex）"
  else
    info "$key 已配置，保持不变"
  fi
}

ensure_secret POSTGRES_PASSWORD 24
ensure_secret JWT_SECRET 32
ensure_secret ADMIN_JWT_SECRET 32
ensure_secret ENCRYPTION_KEY 32
ensure_secret AUTOMATION_INTERNAL_TOKEN 16

# 端口兜底
[ -n "$(env_get GATEWAY_SHOP_PORT)" ]  || env_set GATEWAY_SHOP_PORT 18080
[ -n "$(env_get GATEWAY_ADMIN_PORT)" ] || env_set GATEWAY_ADMIN_PORT 18081

# 备份目录（bind mount 用）
mkdir -p backups

# ---------- 3. 构建并启动 ----------
info "开始构建并启动容器（首次含前端构建与 Chromium 下载，约 5-10 分钟）..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build

# ---------- 4. 等待健康检查 ----------
SHOP_PORT="$(env_get GATEWAY_SHOP_PORT)";  SHOP_PORT="${SHOP_PORT:-18080}"
ADMIN_PORT="$(env_get GATEWAY_ADMIN_PORT)"; ADMIN_PORT="${ADMIN_PORT:-18081}"

HEALTH_OK=0
if command -v curl >/dev/null 2>&1; then
  info "等待服务就绪（健康检查 http://127.0.0.1:${SHOP_PORT}/api/health）..."
  for _ in $(seq 1 100); do
    if HEALTH_BODY="$(curl -fsS --max-time 3 "http://127.0.0.1:${SHOP_PORT}/api/health" 2>/dev/null)"; then
      HEALTH_OK=1
      break
    fi
    sleep 3
  done
else
  warn "宿主机没有 curl，跳过自动健康检查，请稍后手动执行 docker compose ps 查看状态"
fi

echo
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" ps || true
echo

if [ "$HEALTH_OK" = "1" ]; then
  info "健康检查通过：${HEALTH_BODY}"
  echo
  info "部署完成！下一步在 1Panel 面板配置反向代理："
  echo "    1) 「网站 → 创建网站 → 反向代理」"
  echo "       商城域名  →  http://127.0.0.1:${SHOP_PORT}"
  echo "       后台域名  →  http://127.0.0.1:${ADMIN_PORT}"
  echo "    2) 站点「HTTPS」里申请 / 选择证书并开启强制 HTTPS"
  echo "    3) 中国大陆服务器域名需完成 ICP 备案，且云安全组放通 80/443"
  echo
  echo "  默认账号：后台 admin / admin123（首次登录后请立即改密），演示用户 demo / demo123456"
  echo "  若还没有域名：可直接用服务器 IP 访问上述反代站点，或临时用 SSH 隧道："
  echo "    ssh -L ${SHOP_PORT}:127.0.0.1:${SHOP_PORT} -L ${ADMIN_PORT}:127.0.0.1:${ADMIN_PORT} root@<服务器IP>"
  echo "  拿到数据后建议把 .env 的 AUTO_SEED 改为 false，再执行："
  echo "    docker compose -f ${COMPOSE_FILE} up -d"
else
  if [ "$HEALTH_OK" = "0" ] && command -v curl >/dev/null 2>&1; then
    warn "等待超时：网关健康检查未通过，最近日志如下："
    docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" logs --tail=60 api gateway || true
    die "请根据日志排查（常见：.env 缺密钥、数据库密码与已有数据卷不一致、构建失败）"
  fi
fi
