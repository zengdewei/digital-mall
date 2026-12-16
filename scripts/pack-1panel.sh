#!/usr/bin/env bash
# ============================================================
# 数字优选 —— 1Panel 部署包打包脚本
#
# 用法（本地 Windows Git Bash / macOS / Linux 均可，在任意目录执行）：
#   bash scripts/pack-1panel.sh                # 输出到项目根目录 release/
#   bash scripts/pack-1panel.sh /path/to/dir   # 自定义输出目录
#
# 产物：<输出目录>/digital-mall-1panel-<时间戳>.tar.gz
# 包内只含源码与部署配置，不含：
#   node_modules / *.stale / dist / .git / 本地 .env / 本地数据库 data /
#   backups / release / 日志 / zip 等
# ============================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

OUT_DIR="${1:-$ROOT_DIR/release}"
mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
NAME="digital-mall-1panel-${STAMP}.tar.gz"
OUT_FILE="$OUT_DIR/$NAME"

info() { printf '\033[32m[pack-1panel]\033[0m %s\n' "$*"; }
die()  { printf '\033[31m[pack-1panel]\033[0m %s\n' "$*" >&2; exit 1; }

command -v tar >/dev/null 2>&1 || die "未找到 tar"

# ---------- 1. 必需文件检查 ----------
for f in \
  docker-compose.1panel.yml \
  .env.1panel.example \
  deploy/1panel/nginx.conf \
  scripts/setup-1panel.sh \
  deploy/self-hosted/Dockerfile.api \
  deploy/self-hosted/Dockerfile.automation \
  deploy/self-hosted/Dockerfile.frontend; do
  [ -f "$f" ] || die "缺少必需文件: $f"
done

# ---------- 2. 打包（排除开发/本地运行产物）----------
# 说明：tar 的 exclude 模式不带路径分隔符时会按各级文件名匹配，因此
#       node_modules / *.stale 等可以匹配到子目录里的同名项。
EXCLUDES=(
  --exclude='.git'
  --exclude='node_modules'
  --exclude='node_modules.stale'
  --exclude='*.stale'
  --exclude='.pnpm-store'
  --exclude='.turbo'
  --exclude='.wrangler'
  --exclude='.workbuddy'
  --exclude='./data'
  --exclude='./apps/api/data'
  --exclude='./backups'
  --exclude='./release'
  --exclude='./.env'
  --exclude='./.env.local'
  --exclude='./.env.*.local'
  --exclude='dist'
  --exclude='.vite'
  --exclude='*.log'
  --exclude='./logs'
  --exclude='*.zip'
  --exclude='*.tar.gz'
  --exclude='*.tsbuildinfo'
  --exclude='.DS_Store'
  --exclude='Thumbs.db'
  --exclude='./.idea'
  --exclude='./.vscode'
  --exclude='playwright-report'
  --exclude='test-results'
  --exclude='./digital-mall-complete.zip'
)

info "正在打包项目源码 → $OUT_FILE"
tar -czf "$OUT_FILE" "${EXCLUDES[@]}" .

# ---------- 3. 校验产物 ----------
LISTING="$(tar -tzf "$OUT_FILE")"

# 3.1 必需条目都在包里
for need in \
  ./docker-compose.1panel.yml \
  ./.env.1panel.example \
  ./deploy/1panel/nginx.conf \
  ./scripts/setup-1panel.sh \
  ./scripts/backup-db.sh \
  ./deploy/self-hosted/Dockerfile.api \
  ./deploy/self-hosted/Dockerfile.automation \
  ./deploy/self-hosted/Dockerfile.frontend; do
  printf '%s\n' "$LISTING" | grep -qx "$need" || { rm -f "$OUT_FILE"; die "打包结果缺少 $need"; }
done

# 3.2 不能混入本地依赖、构建产物、密钥与数据
if printf '%s\n' "$LISTING" | grep -Eq '(^|/)(node_modules|node_modules\.stale|\.git|data|backups|release|dist|\.turbo|\.wrangler|\.workbuddy|\.vite)(/|$)|(^|/)\.env$|\.stale(/|$)|\.log$|\.zip$|\.tar\.gz$'; then
  BAD="$(printf '%s\n' "$LISTING" | grep -E '(^|/)(node_modules|node_modules\.stale|\.git|data|backups|release|dist|\.turbo|\.wrangler|\.workbuddy|\.vite)(/|$)|(^|/)\.env$|\.stale(/|$)|\.log$|\.zip$|\.tar\.gz$' | head -5)"
  rm -f "$OUT_FILE"
  die "打包结果包含不应打包的路径，已删除产物：$(printf '%s' "$BAD" | tr '\n' ' ')"
fi

COUNT="$(printf '%s\n' "$LISTING" | wc -l | tr -d ' ')"
COUNT="$(($COUNT - 1))" # 去掉 "." 自身
SIZE="$(du -h "$OUT_FILE" | cut -f1 | tr -d ' ')"
if command -v sha256sum >/dev/null 2>&1; then
  HASH="$(sha256sum "$OUT_FILE" | awk '{print $1}')"
elif command -v shasum >/dev/null 2>&1; then
  HASH="$(shasum -a 256 "$OUT_FILE" | awk '{print $1}')"
else
  HASH="(未找到 sha256sum / shasum)"
fi

info "打包完成：$OUT_FILE"
info "文件数：${COUNT}    大小：${SIZE}"
info "SHA256：${HASH}"
cat <<EOF

下一步（上传并部署到 1Panel 服务器）：
  1) 上传（任选其一）：
       scp "$OUT_FILE" root@<服务器IP>:/opt/digital-mall/
     或：1Panel 面板 →「文件」→ 进入 /opt/digital-mall → 上传该文件
  2) 服务器 1Panel 终端 / SSH 执行（注意用 tar 解压到 /opt/digital-mall，不要用面板「解压」调用）：
       cd /opt/digital-mall
       tar xzf ${NAME}
       bash scripts/setup-1panel.sh
     若已用 1Panel「文件 → 解压」解到 /opt/digital-mall/digital-mall 这类子目录：
     直接进入该子目录执行 bash scripts/setup-1panel.sh 即可（脚本按自身位置定位项目根）。
  3) 之后按 docs/DEPLOY_1PANEL.md 第 5 节，在 1Panel「网站」里为
     商城 / 后台域名配置反向代理（127.0.0.1:8080 / 127.0.0.1:8081）与 HTTPS

说明：包内不含本地 .env（避免把开发密钥带到服务器）；服务器首次运行
      setup-1panel.sh 会从 .env.1panel.example 生成 .env 并自动填随机密钥。
      已部署过的服务器再次覆盖升级时，原 .env 会保留不变。
EOF
