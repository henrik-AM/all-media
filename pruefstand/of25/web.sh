#!/bin/bash
# Browserläufe gleichzeitig gegen den laufenden Server 3200: web.sh "lauf:größe:gruppen" … ; jeder bekommt eigene Ports.
cd "$(dirname "$0")/../.." || exit 1; L=~/allmedia-wt/_logs; B="${BILDER:-/tmp/of25-bilder}"; mkdir -p "$B"; N=0; P=()
for A in "$@"; do N=$((N + 1)); IFS=: read -r T G W <<< "$A"
  OHNE_SERVER=1 WEICHE_PORT=$((54600 + N)) EDGE_PORT=$((54620 + N)) AM_PLATZ="${AM_PLATZ:-3}" BASIS=http://localhost:3200 BILDER="$B" GROESSE=$G ${W:+env NUR=$W} scripts/lokale-supabase/pruefen-lokal.sh -- node "test/$T.cjs" > "$L/of25-web-$N.log" 2>&1 & P+=($!); done
wait "${P[@]}"; N=0; for A in "$@"; do N=$((N + 1)); echo "== $A"; grep -E "FEHL|bestanden|ABBRUCH" "$L/of25-web-$N.log" | cut -c1-450; done
