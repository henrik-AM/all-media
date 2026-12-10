#!/bin/bash
# Vergleicht den Katalog (Funktionen, Regeln, Rechte, Spalten, Auslöser, Constraints, Buckets)
# der lokalen Supabase mit live. Live wird NUR GELESEN (eine SELECT-Abfrage über die Verwaltungs-API).
#   SUPABASE_TOKEN=sbp_… scripts/lokale-supabase/katalog-vergleich.sh
# Ergebnis: Zusammenfassung + $ZIEL/diff.json
set -euo pipefail
HIER="$(cd "$(dirname "$0")" && pwd)"; WURZEL="$(cd "$HIER/../.." && pwd)"
: "${SUPABASE_TOKEN:?SUPABASE_TOKEN fehlt (Vault Zugangsdaten/Supabase.md)}"
ZIEL="$WURZEL/pruefstand/lokale-supabase/katalog"; mkdir -p "$ZIEL"
DB=$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1); [ -n "$DB" ] || { echo "ABBRUCH lokale Supabase läuft nicht"; exit 2; }
docker exec -i "$DB" psql -U postgres -tAX < "$HIER/katalog.sql" > "$ZIEL/lokal.json"
python3 -c "import json,sys;print(json.dumps({'query':open(sys.argv[1]).read()}))" "$HIER/katalog.sql" > "$ZIEL/q.json"
curl -sf -X POST "https://api.supabase.com/v1/projects/ijztosbjfybdgotpdixw/database/query" \
  -H "Authorization: Bearer $SUPABASE_TOKEN" -H "Content-Type: application/json" --data-binary @"$ZIEL/q.json" > "$ZIEL/live_raw.json"
rm -f "$ZIEL/q.json"
python3 "$HIER/katalog-diff.py" "$ZIEL"
