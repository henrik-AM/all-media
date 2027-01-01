#!/bin/bash
# Website-Server (3201, unterschreibt Medienadressen) und Metro (8173) gegen die lokale Supabase, Prüfplatz 1. $1 = Logdatei.
cd "$(dirname "$0")/../.." || exit 1
AM_PLATZ=1 SERVER_PORT=3201 WEICHE_PORT=54391 nohup scripts/lokale-supabase/pruefen-lokal.sh -- env EXPO_PUBLIC_WEB_URL=http://localhost:3201 npx expo start --localhost --port 8173 > "$1" 2>&1 < /dev/null &
