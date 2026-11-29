#!/bin/sh
# Daily database backup. Run from the MyTerra folder on the server (cron does this; see docs/DEPLOY.md).
# Keeps the last 14 days in ./backups. Copy that folder off the server too (see DEPLOY.md, step 6).
set -eu
cd "$(dirname "$0")/../.."
mkdir -p backups
file="backups/myterra-$(date +%Y%m%d-%H%M).dump"
docker compose exec -T db pg_dump -U myterra -d myterra -Fc > "$file.part"
mv "$file.part" "$file"
find backups -name 'myterra-*.dump' -mtime +14 -delete
echo "Backup saved: $file ($(du -h "$file" | cut -f1))"
