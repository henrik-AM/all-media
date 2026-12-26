#!/bin/bash
# OF Allein 24 am Gerät: geraet-lauf.sh ios|android [gruppen]. Metro läuft schon (metro.sh). iPhone Platz 1, Android Platz 2.
cd "$(dirname "$0")/../.." || exit 1
[ "$1" = android ] && { P=2; W=3227; } || { P=1; W=3226; }
WEICHE_PORT=$W OHNE_SERVER=1 EXPO_PORT=8191 AM_PLATZ=$P SIM_GERAET="All-Media Test" PLATTFORM="$1" NUR="${2:-lizenzen,fundstelle}" scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of24/ablauf.cjs
