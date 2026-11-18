#!/bin/bash
set -euo pipefail
umask 077
backup_dir=/srv/music/eyecatcher/backups
mkdir -p "$backup_dir"
backup_file="$backup_dir/eyecatcher-$(date -u +%Y%m%dT%H%M%SZ).sql.age"
backup_temp="$backup_file.tmp"
trap 'rm -f "$backup_temp"' EXIT
# Stream directly to age so plaintext dumps never land on disk.
podman exec eyecatcher-db pg_dump -U eyecatcher -d eyecatcher --no-owner --no-acl \
  | age -R /etc/pi-backup/recipient.txt -o "$backup_temp"
test -s "$backup_temp"
mv "$backup_temp" "$backup_file"
find "$backup_dir" -maxdepth 1 -type f -name 'eyecatcher-*.sql.age' -mtime +14 -delete
printf 'Encrypted eyecatcher database backup completed.\n'
