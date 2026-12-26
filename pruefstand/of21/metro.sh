#!/bin/bash
# OF Allein 21: Metro 8171 und Prüfserver 3200 gegen die lokale Supabase.
cd "$(dirname "$0")/../.." || exit 1
unset CI
ALL_MEDIA_EXPO_WEB=1 EXPO_PUBLIC_WEB_URL=http://localhost:3200 SERVER_PORT=3200 WEICHE_PORT=54400 exec scripts/lokale-supabase/pruefen-lokal.sh -- npx expo start --localhost --port 8171 --clear
