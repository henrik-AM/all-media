#!/bin/bash
# lauf.sh ios|android [gruppen]. Metro läuft schon (metro.sh).
cd "$(dirname "$0")/../.." || exit 1
[ "$1" = android ] && W=54492 || W=54491
OHNE_SERVER=1 AM_PLATZ=1 WEICHE_PORT=$W PLATTFORM=$1 NUR=$2 SIM_GERAET="All-Media Test" scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of29/kamera.cjs
