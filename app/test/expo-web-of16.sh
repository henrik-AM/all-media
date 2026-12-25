#!/bin/bash
# OF Allein 16 gleichzeitig auf den vier Prüfplätzen (Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-foto,karussell:handy foto,karussell:desktop video,grenzen:handy video,grenzen:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54350 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of16.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
