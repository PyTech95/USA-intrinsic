#!/usr/bin/env bash
# Daily backup of the client platform: the database and the uploaded files.
# Run as the service user from cron or a systemd timer, for example at 02:30 every night:
#   30 2 * * *  /var/www/client-platform/current/deploy/backup.sh >> /var/log/client-platform-backup.log 2>&1
#
# Settings come from /etc/client-platform/api.env (MONGO_URL, DB_NAME, LOCAL_STORAGE_DIR).
# Optional, in /etc/client-platform/backup.env:
#   BACKUP_DIR=/var/backups/client-platform      where backups are kept
#   BACKUP_KEEP_DAYS=14                          how long they are kept
#   BACKUP_GPG_RECIPIENT=                        encrypt for this GPG key before anything leaves the server
#   BACKUP_REMOTE=                               rsync target on another machine, for example backup@host:/srv/cp
# The restore steps, and how to test them, are in docs/RUNBOOK.md.
set -euo pipefail

ENV_FILE="${ENV_FILE:-/etc/client-platform/api.env}"
[ -f "$ENV_FILE" ] && set -a && . "$ENV_FILE" && set +a
[ -f /etc/client-platform/backup.env ] && set -a && . /etc/client-platform/backup.env && set +a

: "${MONGO_URL:?MONGO_URL is not set}"
DB_NAME="${DB_NAME:-intrinsic_client_platform}"
UPLOADS="${LOCAL_STORAGE_DIR:-/var/lib/client-platform/uploads}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/client-platform}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"

stamp="$(date -u +%Y%m%d-%H%M%S)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
umask 077
mkdir -p "$BACKUP_DIR"

echo "[$(date -u +%FT%TZ)] backup $stamp starts"
# The address may contain a password, so it is passed in a config file, not on the command line.
printf 'uri: "%s"\n' "$MONGO_URL" > "$work/mongo.yaml"
mongodump --config "$work/mongo.yaml" --db "$DB_NAME" --gzip --archive="$work/database.archive.gz" --quiet
[ -d "$UPLOADS" ] && tar -C "$UPLOADS" -czf "$work/uploads.tar.gz" . || echo "no uploads folder at $UPLOADS"
( cd "$work" && sha256sum database.archive.gz uploads.tar.gz 2>/dev/null > SHA256SUMS )
rm -f "$work/mongo.yaml"

out="$BACKUP_DIR/client-platform-$stamp.tar"
tar -C "$work" -cf "$out" .
if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  gpg --batch --yes --recipient "$BACKUP_GPG_RECIPIENT" --output "$out.gpg" --encrypt "$out"
  rm -f "$out"
  out="$out.gpg"
fi
echo "[$(date -u +%FT%TZ)] written $out ($(du -h "$out" | cut -f1))"

if [ -n "${BACKUP_REMOTE:-}" ]; then
  rsync -a "$out" "$BACKUP_REMOTE/"
  echo "[$(date -u +%FT%TZ)] copied to $BACKUP_REMOTE"
fi

find "$BACKUP_DIR" -name 'client-platform-*.tar*' -mtime +"$KEEP_DAYS" -delete
echo "[$(date -u +%FT%TZ)] backup $stamp done"
