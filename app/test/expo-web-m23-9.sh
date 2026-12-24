#!/bin/bash
# Kasten 9: sechs Spuren gleichzeitig (Aufruf über pruefen-lokal.sh). Ausgabe je Spur am Stück.
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for SPUR in ${SPUREN:-handy:bild,einstellungen,video,quer,chat,ort handy:zoom,ziele,beitrag handy:halt desktop:bild,einstellungen,video,chat,ort desktop:zoom,ziele,beitrag desktop:halt}; do
  EDGE_PORT=$((54410 + I)) GROESSE="${SPUR%%:*}" NUR="${SPUR#*:}" node test/expo-web-m23-9.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!); I=$((I + 1))
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
