#!/bin/bash
# Kasten 2, gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-ablauf,antwort:handy like,mitteilung:handy stumm,melden,sichern,gegen:handy ablauf,antwort,like,mitteilung,stumm,melden,sichern,gegen:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54340 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-m23-2.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
