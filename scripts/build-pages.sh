#!/usr/bin/env bash
# 构建前端并把 Pages 高级模式 _worker.js 注入产物（同源反代 /api -> API Worker）
#
# 用法：
#   bash scripts/build-pages.sh web   https://api.example.com
#   bash scripts/build-pages.sh admin https://api.example.com
#
# 产物：apps/<app>/dist（含 index.html、assets、_worker.js）
set -euo pipefail

APP="${1:?用法: build-pages.sh <web|admin> <api-origin>}"
API_ORIGIN="${2:?缺少 API 地址，例如 https://api.example.com}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$ROOT/apps/$APP"
DIST="$APP_DIR/dist"

[ -d "$APP_DIR" ] || { echo "没有这个前端: $APP"; exit 1; }

# 前端走同源 /api（由 _worker.js 反代），所以不注入 VITE_API_BASE_URL
echo "== 构建 $APP =="
( cd "$APP_DIR" && ./node_modules/.bin/vite build )

echo "== 注入 _worker.js（API_ORIGIN=$API_ORIGIN）=="
sed "s#__API_ORIGIN__#${API_ORIGIN}#" \
  "$ROOT/deploy/cloudflare/pages/_worker.js" > "$DIST/_worker.js"

echo "== 完成 =="
echo "  产物目录: $DIST"
ls -1 "$DIST" | sed 's/^/    /'
