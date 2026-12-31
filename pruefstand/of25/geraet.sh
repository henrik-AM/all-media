#!/bin/bash
# OF Allein 25 am Gerät: geraet.sh ios|android gruppe. Metro (8171) und Prüfserver (3200) laufen schon.
cd "$(dirname "$0")/../.." || exit 1
[ "$1" = android ] && W=54492 || W=54491
OHNE_SERVER=1 WEICHE_PORT=$W AM_PLATZ="${AM_PLATZ:?}" GERAET=$1 NUR=$2 SIM_GERAET="All-Media Test" IOS_ID=5453D173-7080-4986-8A0D-B0765EDC1841 scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of25/nativ.cjs
