#!/bin/bash
# Kasten 5, gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-details,blockiert:handy teilen,vorjahre:handy export,verschluesselt,vorjahre2,vorjahre3:handy details,teilen,export,verschluesselt,vorjahre,vorjahre2,vorjahre3,blockiert:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54340 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-m23-5.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
