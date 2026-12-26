#!/bin/bash
# OF Allein 21, gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-start,gescheitert,kanal:handy profil500,walze,live:handy start,gescheitert,kanal:desktop profil500,walze,live:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54360 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of21.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
