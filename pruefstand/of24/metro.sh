#!/bin/bash
# OF Allein 24: Metro 8191 gegen die lokale Supabase (Seiten ohne eigenen Server: Prüfserver 3220).
cd "$(dirname "$0")/../.." || exit 1
unset CI
ALL_MEDIA_EXPO_WEB=1 EXPO_PUBLIC_WEB_URL=http://localhost:3220 SERVER_PORT=3220 WEICHE_PORT=3221 exec scripts/lokale-supabase/pruefen-lokal.sh -- npx expo start --localhost --port 8191 --clear
