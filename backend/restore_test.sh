#!/bin/sh
# Prove that a backup can be restored: back up, damage the data, restore, and compare.
# For the local demo only. It replaces the contents of the database it is run against.
set -eu
db() { docker compose exec -T db "$@"; }
state() {
  db psql -U peerloom -Atc "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1" \
    | while read -r table; do
        db psql -U peerloom -Atc "SELECT '$table', count(*), md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) FROM \"$table\" t" </dev/null
      done
}
file=$(mktemp)
trap 'rm -f "$file"' EXIT

docker compose stop api
before=$(state)
db pg_dump -U peerloom --format=custom peerloom > "$file"
db psql -U peerloom -qc "DROP TABLE seats CASCADE; UPDATE users SET display_name = 'Damaged'"
test "$(state)" != "$before"
db dropdb -U peerloom --force peerloom
db createdb -U peerloom peerloom
db pg_restore -U peerloom --dbname=peerloom --exit-on-error < "$file"
test "$(state)" = "$before"
docker compose start api
docker compose up --wait
echo "The backup was restored: $(echo "$before" | wc -l) tables are exactly as before."
