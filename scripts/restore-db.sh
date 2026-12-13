#!/bin/sh
# 数据库恢复脚本。用法：
#   ./scripts/restore-db.sh ./backups/digital_mall_20260101_030000.dump
set -e
FILE="$1"
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "用法: ./scripts/restore-db.sh <backup.dump>"; exit 1
fi

if [ -n "$DATABASE_URL" ]; then
  pg_restore --clean --if-exists -d "$DATABASE_URL" "$FILE"
else
  pg_restore --clean --if-exists -U "${PGUSER:-digital}" -h "${PGHOST:-127.0.0.1}" -d "${PGDATABASE:-digital_mall}" "$FILE"
fi
echo "恢复完成: $FILE"
