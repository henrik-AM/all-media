#!/bin/bash
# OF Allein 20 am Gerät: lauf.sh ios|android [gruppen]. Metro läuft schon (metro.sh).
cd "$(dirname "$0")/../.." || exit 1
WEICHE_PORT="$([ "$1" = android ] && echo 54412 || echo 54411)" OHNE_SERVER=1 EXPO_PORT=8181 AM_PLATZ="${PLATZ:-1}" SIM_GERAET="All-Media Test" PLATTFORM="$1" NUR="${2:-weiterleiten,anruf,erste,ereignis,markierung}" scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of20/ablauf.cjs
