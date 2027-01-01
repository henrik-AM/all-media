#!/bin/bash
# Geräteablauf; Bremse und Metro laufen schon (metro.sh).
cd "$(dirname "$0")/../.." || exit 1
OHNE_SERVER=1 AM_PLATZ=2 WEICHE_PORT=54393 SIM_GERAET="All-Media Test" PLATTFORM=ios NUR="$1" scripts/lokale-supabase/pruefen-lokal.sh -- ../pruefstand/klein1/umleiten.sh node ../pruefstand/klein1/ablauf.cjs
