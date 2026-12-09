#!/usr/bin/env bash
# Creates a compressed, verified MySQL backup from the ecgbc-db Docker container
# into apps/backend/backups/ (mounted into ecgbc-api so the Backup Hub UI displays it).
#
# Usage:
#   bash vps-backup-db.sh [--type SCHEDULED|MANUAL|PRE_DEPLOY] [--retention 14]
set -euo pipefail

BACKUP_TYPE="SCHEDULED"
RETENTION_COUNT=14

while [ $# -gt 0 ]; do
  case "$1" in
    --type)
      BACKUP_TYPE="${2:-SCHEDULED}"
      shift 2
      ;;
    --retention)
      RETENTION_COUNT="${2:-14}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$BACKEND_DIR/backups}"
DB_CONTAINER="${DB_CONTAINER:-ecgbc-db}"
MIN_SIZE_BYTES="${MIN_SIZE_BYTES:-50000}"

mkdir -p "$BACKUP_DIR"

case "$BACKUP_TYPE" in
  PRE_DEPLOY) PREFIX="ecgbc_db-predeploy" ;;
  MANUAL)     PREFIX="ecgbc_db-manual" ;;
  *)          PREFIX="ecgbc_db-daily" ;;
esac

STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILENAME="${PREFIX}-${STAMP}.sql.gz"
FINAL_PATH="$BACKUP_DIR/$FILENAME"
TMP_PATH="${FINAL_PATH}.tmp"

cleanup() {
  rm -f "$TMP_PATH"
}
trap cleanup EXIT

echo "==> Dumping database from container $DB_CONTAINER -> $FILENAME"
docker exec "$DB_CONTAINER" sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --triggers --quick --default-character-set=utf8mb4 "$MYSQL_DATABASE"' \
  | gzip -6 > "$TMP_PATH"

SIZE_BYTES=$(wc -c < "$TMP_PATH")
if [ "$SIZE_BYTES" -lt "$MIN_SIZE_BYTES" ]; then
  echo "ERROR: Backup archive too small (${SIZE_BYTES} bytes < ${MIN_SIZE_BYTES}). Aborting." >&2
  exit 1
fi

gzip -t "$TMP_PATH"
SHA256=$(sha256sum "$TMP_PATH" | awk '{print $1}')

mv "$TMP_PATH" "$FINAL_PATH"
echo "$SHA256  $FILENAME" > "${FINAL_PATH}.sha256"

echo "==> Backup verified: $FINAL_PATH (${SIZE_BYTES} bytes, sha256=${SHA256})"

# Prune older files beyond RETENTION_COUNT (always keeps the newest one)
mapfile -t ALL_BACKUPS < <(ls -1t "$BACKUP_DIR"/*.sql.gz 2>/dev/null || true)
if [ "${#ALL_BACKUPS[@]}" -gt "$RETENTION_COUNT" ]; then
  for ((i=RETENTION_COUNT; i<${#ALL_BACKUPS[@]}; i++)); do
    OLD_FILE="${ALL_BACKUPS[$i]}"
    echo "Pruning old backup: $OLD_FILE"
    rm -f "$OLD_FILE" "${OLD_FILE}.sha256"
  done
fi
