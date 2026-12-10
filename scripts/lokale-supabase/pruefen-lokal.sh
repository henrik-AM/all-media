#!/bin/bash
# Prüflauf gegen die LOKALE Supabase (Plan „Prüfläufe auf lokale Supabase“, Schritt 4).
#
#   scripts/lokale-supabase/pruefen-lokal.sh test:schema
#   scripts/lokale-supabase/pruefen-lokal.sh test:rechte
#
# - liest Adresse und Schlüssel aus `supabase status -o env` (Ordner mit supabase/config.toml)
# - bricht hart ab, wenn die Adresse nicht 127.0.0.1/localhost ist — kein stiller Rückfall auf Live
# - setzt alle Namen, die die Prüfläufe vor app/.env.local lesen (process.env gewinnt)
# - SUPABASE_TOKEN wird durch einen Platzhalter ersetzt: ein übersehener Live-Weg scheitert mit 401
# - startet die SQL-Weiche (sql-weiche.js) für die database/query-Aufrufe
#
# Noch NICHT abgedeckt: Läufe über den Website-Server (Port 3000 / Kontenpool). Der lädt web/.env.local
# und spricht damit Live an. Solche Läufe hier nicht starten, bis ein lokaler Server-Start ergänzt ist.
set -euo pipefail
WURZEL="$(cd "$(dirname "$0")/../.." && pwd)"
SKRIPT="${1:?Welcher npm-Lauf? z. B. test:schema}"
WEICHE_PORT="${WEICHE_PORT:-54399}"

UMG="$(cd "$WURZEL" && supabase status -o env 2>/dev/null)" || { echo "ABBRUCH lokale Supabase läuft nicht (supabase start)"; exit 2; }
holen() { printf '%s\n' "$UMG" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}$/\1/p" | head -1; }
URL="$(holen API_URL)"
ANON="$(holen PUBLISHABLE_KEY)"; [ -n "$ANON" ] || ANON="$(holen ANON_KEY)"
ADMIN="$(holen SECRET_KEY)"; [ -n "$ADMIN" ] || ADMIN="$(holen SERVICE_ROLE_KEY)"

case "$URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "ABBRUCH API_URL ist nicht lokal: '$URL'"; exit 2 ;;
esac
[ -n "$ANON" ] && [ -n "$ADMIN" ] || { echo "ABBRUCH Schlüssel fehlen in supabase status"; exit 2; }

export SUPABASE_URL="$URL" EXPO_PUBLIC_SUPABASE_URL="$URL"
export SUPABASE_ANON_KEY="$ANON" EXPO_PUBLIC_SUPABASE_ANON_KEY="$ANON"
export SUPABASE_SERVICE_ROLE_KEY="$ADMIN"
export SUPABASE_API_BASIS="http://127.0.0.1:$WEICHE_PORT"
export SUPABASE_TOKEN="lokal-kein-live-token"
export SUPABASE_PROJEKT=lokal PRUEF_ZIEL=lokal

# app/.env.local dieses Worktrees zeigt nur auf lokal (gitignored); Passwörter aus dem Hauptordner.
HAUPT_ENV="${AM_ENV_DATEI:-$HOME/Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik/All-Media/app/.env.local}"
[ "$(cd "$WURZEL" && pwd -P)" != "$(cd "$(dirname "$HAUPT_ENV")/.." && pwd -P)" ] || { echo "ABBRUCH nicht im Hauptordner laufen lassen (würde dessen .env.local überschreiben)"; exit 2; }
{
  echo "# Erzeugt von pruefen-lokal.sh — LOKALE Supabase, nie Live"
  echo "EXPO_PUBLIC_SUPABASE_URL=$URL"
  echo "EXPO_PUBLIC_SUPABASE_ANON_KEY=$ANON"
  grep -E '^AM_(TESTKONTO|PRUEFKONTO|POOL)_PASS=' "$HAUPT_ENV"
} > "$WURZEL/app/.env.local"
set -a; . <(grep -E '^AM_(TESTKONTO|PRUEFKONTO|POOL)_PASS=' "$HAUPT_ENV"); set +a

node "$WURZEL/scripts/lokale-supabase/sql-weiche.js" "$WEICHE_PORT" &
WEICHE=$!
trap 'kill $WEICHE 2>/dev/null' EXIT
for _ in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://127.0.0.1:$WEICHE_PORT" && break; sleep 0.3; done

echo "Prüflauf $SKRIPT gegen $URL (lokal)"
cd "$WURZEL/app" && npm run "$SKRIPT"
