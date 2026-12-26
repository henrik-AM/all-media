#!/bin/bash
# OF Allein 21 am Gerät: lauf.sh ios|android [gruppen]. Metro läuft schon (metro.sh). iPhone Platz 1, Android Platz 2, darum gleichzeitig möglich.
cd "$(dirname "$0")/../.." || exit 1
[ "$1" = android ] && { P=2; W=54402; N=kanal,walze,profil,live,zuschauer,insight,galerie; } || { P=1; W=54401; N=kanal,walze,profil,live,zuschauer; }
WEICHE_PORT=$W OHNE_SERVER=1 EXPO_PORT=8171 AM_PLATZ=$P SIM_GERAET="All-Media Test" PLATTFORM="$1" NUR="${2:-$N}" scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/of21/ablauf.cjs
