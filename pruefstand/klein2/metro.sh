#!/bin/bash
# Bremse, Website-Server (3201, für Medienadressen) und Metro (8141), lokale Supabase, Prüfplatz 1. $1 = Ordner für Logs.
# umleiten.sh: Die App muss über die Bremse gehen.
cd "$(dirname "$0")/../.." || exit 1
nohup node pruefstand/klein2/bremse.cjs > "$1/bremse.log" 2>&1 < /dev/null & echo $! > "$1/bremse.pid"
ALL_MEDIA_EXPO_WEB=1 AM_PLATZ=1 SERVER_PORT=3201 WEICHE_PORT=54391 nohup scripts/lokale-supabase/pruefen-lokal.sh -- ../pruefstand/klein2/umleiten.sh env EXPO_PUBLIC_WEB_URL=http://localhost:3201 EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54341 npx expo start --localhost --port 8141 --clear > "$1/metro.log" 2>&1 < /dev/null & echo $! > "$1/metro.pid"
