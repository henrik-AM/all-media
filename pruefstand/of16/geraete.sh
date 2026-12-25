#!/bin/bash
# iPhone (Platz 1) und Android (Platz 2) gleichzeitig; Metro 8171 und Prüfserver 3200 laufen schon.
# Aufruf in der Umgebung von pruefen-lokal.sh; POS_IOS/POS_ANDROID: Lage der Medien in der Systemauswahl.
cd "$(dirname "$0")/../../app"; L="${LOGS:-$HOME/allmedia-wt/_logs}"
lauf() { AM_PLATZ=$2 GERAET=$1 POS="$3" NUR="$4" IOS_ID=5453D173-7080-4986-8A0D-B0765EDC1841 node ../pruefstand/of16/nativ.cjs > "$L/of16-$1.log" 2>&1 < /dev/null; }
[ "${NUR_GERAET:-ios}" = ios ] && lauf ios 1 "$POS_IOS" "${NUR_IOS:-$NUR}" & [ "${NUR_GERAET:-android}" = android ] && lauf android 2 "$POS_ANDROID" "${NUR_ANDROID:-$NUR}" & wait
