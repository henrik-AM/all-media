#!/bin/bash
# Metro + lokaler Server im Hintergrund. Nicht CI=1: Damit überwacht Metro keine Dateien und liefert altes Bündel.
cd "$(dirname "$0")/../.." || exit 1
ALL_MEDIA_EXPO_WEB=1 EXPO_PUBLIC_WEB_URL=http://localhost:3200 AM_PLATZ=1 nohup scripts/lokale-supabase/pruefen-lokal.sh -- npx expo start --localhost --port 8094 --clear > "$1/metro.log" 2>&1 < /dev/null &
echo $! > "$1/metro.pid"
