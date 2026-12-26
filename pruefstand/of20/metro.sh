#!/bin/bash
# OF Allein 20: Metro 8181 und Prüfserver 3210 gegen die lokale Supabase (B20-Ports, nicht 8171/3200).
cd "$(dirname "$0")/../.." || exit 1
unset CI
SERVER_PORT=3210 WEICHE_PORT=54410 exec scripts/lokale-supabase/pruefen-lokal.sh -- npx expo start --localhost --port 8181 --clear
