#!/bin/sh
# 数据库备份脚本（PostgreSQL 环境）。用法：
#   ./scripts/backup-db.sh                    # 本地默认连接
#   DATABASE_URL=postgres://... ./scripts/backup-db.sh
# Docker 环境由 compose 中的 db-backup 服务定时调用
set -e
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

if [ -n "$DATABASE_URL" ]; then
  pg_dump "$DATABASE_URL" -Fc > "$BACKUP_DIR/digital_mall_$TIMESTAMP.dump"
else
  pg_dump -U "${PGUSER:-digital}" -h "${PGHOST:-127.0.0.1}" -d "${PGDATABASE:-digital_mall}" -Fc > "$BACKUP_DIR/digital_mall_$TIMESTAMP.dump"
fi

echo "备份完成: $BACKUP_DIR/digital_mall_$TIMESTAMP.dump"

# 仅保留最近 14 份
ls -1t "$BACKUP_DIR"/digital_mall_*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
echo "已清理过期备份（保留 14 份）"
