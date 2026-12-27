#!/bin/bash
# In lauf.sh: der unveränderte Originallauf (Gruppe suche) davor und mit Korrektur, ohne Messspur.
P=scripts/lokale-supabase/pruefen-lokal.sh; export ALL_MEDIA_EXPO_WEB=1; ALT=873a9d6c
D="app/lib/daten.ts app/lib/krypto.ts app/lib/aktionen.ts gemeinsam web"; trap 'git checkout HEAD -- $D' EXIT
for d in ${FOLGE:-alt neu}; do echo "== $d"; [ $d = alt ] && git checkout -q $ALT -- $D || git checkout -q HEAD -- $D; bash $P -- bash -c "NUR=suche GROESSE=desktop EDGE_PORT=54431 node test/expo-web-chatlisten.cjs"; done
