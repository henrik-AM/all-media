#!/bin/bash
# Messenger-Feedback (Dezember 2026) Kasten 6, gleichzeitig auf vier Prüfplätzen (Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-abstimmung,stellen:handy ereignis,gruppe:handy anfrage,schutz:handy abstimmung,ereignis,gruppe,anfrage,schutz,stellen:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54340 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-m23-6.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
