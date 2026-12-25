#!/bin/bash
# Geräteablauf mit den lokalen Zugangsdaten; Metro und Server laufen schon (metro.sh).
cd "$(dirname "$0")/../.." || exit 1
WEICHE_PORT="${WEICHE_PORT:-54391}" OHNE_SERVER=1 AM_PLATZ=1 SIM_GERAET="All-Media Test" PLATTFORM="$1" NUR="${2:-planen,aendern,zustellung,loeschen}" \
  scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/m23-14/ablauf.cjs
