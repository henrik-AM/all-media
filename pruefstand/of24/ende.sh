#!/bin/bash
# In lauf.sh: betroffene Läufe auf dem Endstand, ein Fenster nach dem anderen (teilen sich das Prüfkonto).
export ALL_MEDIA_EXPO_WEB=1 L=$HOME/allmedia-wt/_logs
bash scripts/lokale-supabase/pruefen-lokal.sh -- bash -c '
l() { n=$1; shift; "$@" > $L/of24-ende-$n.log 2>&1; echo "$n Ausgang $? · $(grep -hE "bestanden|ABBRUCH" $L/of24-ende-$n.log | tail -2 | tr "\n" " " | cut -c1-160)"; grep -hE "^ *(FEHL|✗)" $L/of24-ende-$n.log | cut -c1-200 | head -8; }
export EDGE_PORT=54431
for w in ${WAS:-of24 chatlisten chatblase erstellen aktionen chatsync of22}; do case $w in
 of24) l of24 node test/expo-web-of24.cjs;; chatlisten) l chatlisten node test/expo-web-chatlisten.cjs;;
 chatblase) ALL_MEDIA_EXPO_WEB= l chatblase node test/k28-chatblase.js;; erstellen) ALL_MEDIA_EXPO_WEB= l erstellen node test/k28-erstellen.js;;
 aktionen) l aktionen npm run -s test:aktionen;; chatsync) l chatsync npm run -s test:chatsync;; of22) l of22 node test/expo-web-of22.cjs;; esac; done'
