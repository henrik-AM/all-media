#!/bin/bash
# OF Allein 23: Metro 8181 und Prüfserver 3210 gegen die lokale Supabase.
cd "$(dirname "$0")/../.." || exit 1
unset CI
ALL_MEDIA_EXPO_WEB=1 EXPO_PUBLIC_WEB_URL=http://localhost:3210 SERVER_PORT=3210 WEICHE_PORT=54410 exec scripts/lokale-supabase/pruefen-lokal.sh -- npx expo start --localhost --port 8181 --clear
