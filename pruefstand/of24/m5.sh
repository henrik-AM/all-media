#!/bin/bash
# In lauf.sh: lange Chats mit der Korrektur, danach mit dem Stand davor (Rotprobe). Braucht einen gesicherten Arbeitsbaum.
P=scripts/lokale-supabase/pruefen-lokal.sh; export ALL_MEDIA_EXPO_WEB=1; ALT=873a9d6c
D="app/lib/daten.ts app/lib/krypto.ts app/lib/aktionen.ts gemeinsam web"
L='NUR=verlauf GROESSE=desktop EDGE_PORT=54431 node test/expo-web-of24.cjs & NUR=verlauf GROESSE=handy EDGE_PORT=54432 node test/expo-web-of24.cjs & wait'
[ "$1" = nur-neu ] || trap 'git checkout HEAD -- $D' EXIT
echo "== mit Korrektur"; bash $P -- bash -c "$L"
[ "$1" = nur-neu ] && exit; git checkout $ALT -- $D && echo "== davor" && bash $P -- bash -c "$L"
