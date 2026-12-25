#!/bin/bash
# iPhone (Platz 1) und Android (Platz 2) gleichzeitig; Metro mit Prüfserver läuft schon auf 8171/3200.
cd "$(dirname "$0")/../.."
lauf() { OHNE_SERVER=1 WEICHE_PORT=$3 AM_PLATZ=$2 GERAET=$1 NUR=${NUR:-} IOS_ID=5453D173-7080-4986-8A0D-B0765EDC1841 scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of15/nativ.cjs > ~/allmedia-wt/_logs/of15-$1.log 2>&1 < /dev/null; }
case "${NUR_GERAET:-beide}" in ios) lauf ios 1 54391;; android) lauf android 2 54392;; *) lauf ios 1 54391 & lauf android 2 54392 & wait;; esac
