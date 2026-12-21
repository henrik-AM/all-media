#!/bin/bash
# Prüflauf gegen die LOKALE Supabase (Plan „Prüfläufe auf lokale Supabase“, Schritt 4).
#
#   scripts/lokale-supabase/pruefen-lokal.sh test:schema
#   scripts/lokale-supabase/pruefen-lokal.sh test:rechte
#   scripts/lokale-supabase/pruefen-lokal.sh test:alles      # startet dazu den Website-Server auf SERVER_PORT (3300)
#
# - liest Adresse und Schlüssel aus `supabase status -o env` (Ordner mit supabase/config.toml)
# - bricht hart ab, wenn die Adresse nicht 127.0.0.1/localhost ist — kein stiller Rückfall auf Live
# - setzt alle Namen, die die Prüfläufe vor app/.env.local lesen (process.env gewinnt)
# - SUPABASE_TOKEN wird durch einen Platzhalter ersetzt: ein übersehener Live-Weg scheitert mit 401
# - startet die SQL-Weiche (sql-weiche.js) für die database/query-Aufrufe
#
# - startet den Website-Server dieses Worktrees auf SERVER_PORT (Claude 3200, Codex 3300 — nach KI_NAME; nie 3000 — der gehört
#   dem gemeinsamen Prüfserver) mit lokaler Supabase; ZIEL/AM_URL/BASIS/BASE zeigen darauf.
#   Bunny bleibt wie bei Live-Prüfläufen (web/.env.local, Prüfpfad). OHNE_SERVER=1 lässt ihn weg.
set -euo pipefail
WURZEL="$(cd "$(dirname "$0")/../.." && pwd)"
SKRIPT="${1:?Welcher npm-Lauf? z. B. test:schema}"
WEICHE_PORT="${WEICHE_PORT:-}"
# Spuren laut Zusammenarbeit.md: Claude 3200/3201, Codex 3300/3301.
case "${KI_NAME:-}" in codex|Codex) STD_SERVER=3300; STD_WEICHE=54398 ;; *) STD_SERVER=3200; STD_WEICHE=54399 ;; esac
SERVER_PORT="${SERVER_PORT:-$STD_SERVER}"
WEICHE_PORT="${WEICHE_PORT:-$STD_WEICHE}"
[ "$SERVER_PORT" != 3000 ] || { echo "ABBRUCH SERVER_PORT 3000 gehört dem gemeinsamen Prüfserver"; exit 2; }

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

# Vor dem Gesamtlauf: Testbestand neu (idempotent) — räumt Mitteilungen aus Einzelläufen weg,
# sonst bricht test:alles mit „alte Testmitteilungen ohne Laufjournal“ ab.
if [ "$SKRIPT" = "test:alles" ]; then
  DB="$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -1)"
  docker exec -i "$DB" psql -U postgres -q -v ON_ERROR_STOP=1 --single-transaction \
    < "$WURZEL/scripts/lokale-supabase/testbestand-lokal.sql" >/dev/null || { echo "ABBRUCH Testbestand"; exit 2; }
fi

node "$WURZEL/scripts/lokale-supabase/sql-weiche.js" "$WEICHE_PORT" &
WEICHE=$!
SERVER=""
trap 'kill $WEICHE $SERVER 2>/dev/null' EXIT
for _ in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://127.0.0.1:$WEICHE_PORT" && break; sleep 0.3; done

# ALL_MEDIA_EXPO_WEB=1: Website aus der App (Paket E). Adresse und Schlüssel sind ins Bundle
# eingebacken, deshalb app/dist hier neu gegen die lokale Supabase bauen (~2 s mit Metro-Cache).
# Ohne Bunny: Uploads der Abnahme bleiben im lokalen Speicher, nie im echten Medienbestand.
if [ "${ALL_MEDIA_EXPO_WEB:-}" = 1 ] && [ "${OHNE_SERVER:-}" != 1 ]; then
  export BUNNY_STORAGE_ZONE="" BUNNY_STORAGE_KEY="" BUNNY_STORAGE_HOST="" BUNNY_PULL_HOST="" BUNNY_TOKEN_KEY="" BUNNY_API_KEY=""
  mkdir -p "$WURZEL/pruefstand/lokale-supabase"
  (cd "$WURZEL/app" && EXPO_NO_DOTENV=1 EXPO_PUBLIC_WEBSITE_PAKET_D=1 EXPO_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA \
    npx --no-install expo export --platform web) > "$WURZEL/pruefstand/lokale-supabase/expo-web-build.log" 2>&1 \
    || { echo "ABBRUCH Expo-Web-Build, siehe pruefstand/lokale-supabase/expo-web-build.log"; exit 2; }
fi

if [ "${OHNE_SERVER:-}" != 1 ]; then
  if lsof -nP -tiTCP:"$SERVER_PORT" -sTCP:LISTEN >/dev/null; then echo "ABBRUCH Port $SERVER_PORT ist belegt"; exit 2; fi
  mkdir -p "$WURZEL/pruefstand/lokale-supabase"
  # Nicht als „node server/lokal.js“ starten: Aufräumen per Prozessname in einer anderen Sitzung beendete
  # diesen Server am 22.12.2026 zweimal mitten im Gesamtlauf.
  (cd "$WURZEL/web" && PORT="$SERVER_PORT" API_BREMSE_MAX=3000 exec node -e 'require(process.cwd() + "/server/lokal" + ".js")') > "$WURZEL/pruefstand/lokale-supabase/server.log" 2>&1 &
  SERVER=$!
  for _ in $(seq 1 60); do curl -sf -o /dev/null "http://localhost:$SERVER_PORT/api/konfiguration" && break; sleep 0.5; done
  KONF="$(curl -sf "http://localhost:$SERVER_PORT/api/konfiguration" || true)"
  case "$KONF" in *"\"supabaseUrl\":\"$URL\""*) ;; *) echo "ABBRUCH Server auf $SERVER_PORT meldet nicht die lokale Supabase: ${KONF:0:120}"; exit 2 ;; esac
  export ZIEL="http://localhost:$SERVER_PORT/" AM_URL="http://localhost:$SERVER_PORT" BASIS="http://localhost:$SERVER_PORT"
  export BASE="http://localhost:$SERVER_PORT" PAKET9_BASIS="http://localhost:$SERVER_PORT"
  echo "Website-Server lokal: http://localhost:$SERVER_PORT (PID $SERVER)"
fi

if [ "$SKRIPT" = "--" ]; then
  # Freier Befehl in app/, z. B. pruefen-lokal.sh -- node test/smoke.js
  shift; echo "Befehl $* gegen $URL (lokal)"
  cd "$WURZEL/app" && "$@"
else
  echo "Prüflauf $SKRIPT gegen $URL (lokal)"
  cd "$WURZEL/app" && npm run "$SKRIPT"
fi
