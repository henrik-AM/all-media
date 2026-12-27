#!/bin/bash
# In lauf.sh: Läufe der alten Website (Server ohne ALL_MEDIA_EXPO_WEB) und expo-web-of22 ohne Schema 199 mit Basis und Paket.
L=$HOME/allmedia-wt/_logs; P=scripts/lokale-supabase/pruefen-lokal.sh; export L EDGE_PORT=54431
F='l() { n=$1; shift; "$@" > $L/of24-alt-$n.log 2>&1; echo "$n Ausgang $? · $(grep -hE "bestanden|ABBRUCH" $L/of24-alt-$n.log | tail -1 | cut -c1-120)"; grep -hE "^ *(FEHL|✗)|Error" $L/of24-alt-$n.log | cut -c1-160 | head -20; }'
env -u ALL_MEDIA_EXPO_WEB bash $P -- bash -c "$F; l chatblase node test/k28-chatblase.js; l erstellen node test/k28-erstellen.js; l aktionen npm run -s test:aktionen; l chatsync npm run -s test:chatsync"
[ "$1" = ohne22 ] && exit
D="app/lib app/screens gemeinsam web"; trap 'git checkout -q HEAD -- $D' EXIT
export ALL_MEDIA_EXPO_WEB=1; git checkout -q a6acf607 -- $D; bash $P -- bash -c "$F; l of22-basis node test/expo-web-of22.cjs"
