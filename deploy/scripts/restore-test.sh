#!/bin/sh
# Proves the newest backup can be restored: loads it into a throwaway database next to the real one,
# compares row counts with the live database, then deletes the throwaway copy. The real data is never touched.
set -eu
cd "$(dirname "$0")/../.."
latest=$(ls -t backups/myterra-*.dump 2>/dev/null | head -1)
[ -n "$latest" ] || { echo "No backup found in ./backups"; exit 1; }
test_db=myterra_restore_test
psql() { docker compose exec -T -e PGOPTIONS=--client-min-messages=warning db psql -U myterra -v ON_ERROR_STOP=1 -qtA "$@"; }

psql -d postgres -c "drop database if exists $test_db" -c "create database $test_db"
docker compose exec -T db pg_restore -U myterra -d "$test_db" --no-owner < "$latest"

count_sql="select string_agg(relname || '=' || n, ' ' order by relname) from (
  select c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I', c.relname), false, true, '')))[1]::text as n
  from pg_class c join pg_namespace s on s.oid = c.relnamespace where c.relkind = 'r' and s.nspname = 'public') t"
restored=$(psql -d "$test_db" -c "$count_sql")
live=$(psql -d myterra -c "$count_sql")
psql -d postgres -c "drop database $test_db"

echo "Backup: $latest"
echo "Restored: $restored"
if [ "$restored" = "$live" ]; then
  echo "RESTORE TEST PASSED: every table has the same number of rows as the live database."
else
  echo "Live:     $live"
  echo "Row counts differ. That is normal only if customers used the site since the backup was taken."
fi
