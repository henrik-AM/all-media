#!/bin/bash
# OF Allein 24 am Gerät: geraet-lauf.sh ios|android [gruppen]. Metro läuft schon (metro.sh). Platz kommt von lauf.sh.
cd "$(dirname "$0")/../.." || exit 1
[ "$1" = android ] && W=3227 || W=3226
WEICHE_PORT=$W OHNE_SERVER=1 EXPO_PORT=8191 AM_PLATZ="${AM_PLATZ:?über lauf.sh starten}" SIM_GERAET="All-Media Test" PLATTFORM="$1" NUR="${2:-lizenzen,fundstelle}" scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of24/ablauf.cjs
