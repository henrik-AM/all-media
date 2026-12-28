#!/bin/bash
# OF Allein 20, gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-weiterleiten,nochmal,ereignis:handy anruf,zwei,markierung:handy weiterleiten,nochmal,ereignis:desktop anruf,zwei,markierung:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54350 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of20.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
