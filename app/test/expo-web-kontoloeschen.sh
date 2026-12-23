#!/bin/bash
# Handy- und Desktoplauf gleichzeitig gegen denselben Server. Jeder Lauf hat eigene
# Wegwerfkonten und einen eigenen Port für die Edge Function.
cd "$(dirname "$0")/.." || exit 2
E="${EDGE_PORT:-54397}"
AUS="$(mktemp -d)"
GROESSE=handy EDGE_PORT="$E" node test/expo-web-kontoloeschen.cjs > "$AUS/handy" 2>&1 & H=$!
GROESSE=desktop EDGE_PORT="$((E + 1))" node test/expo-web-kontoloeschen.cjs > "$AUS/desktop" 2>&1 & D=$!
wait $H; h=$?; wait $D; d=$?
cat "$AUS/handy" "$AUS/desktop"; rm -r "$AUS"
[ $h -eq 0 ] && [ $d -eq 0 ]
