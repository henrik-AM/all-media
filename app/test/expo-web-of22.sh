#!/bin/bash
# OF Allein 22, gleichzeitig auf den vier Prüfplätzen (Aufruf über pruefen-lokal.sh). „ort“ füllt den
# gemeinsamen Bestand mit 320 Beiträgen und läuft darum nach den anderen, je Größe einmal.
AUS="$(mktemp -d)"; CODE=0; I=0; L=0
runde() { local PIDS=() P; for A in "$@"; do I=$((I % 4 + 1)); L=$((L + 1)); AM_PLATZ=$I EDGE_PORT=$((54350 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of22.cjs > "$AUS/$L.log" 2>&1 & PIDS+=($!); done; for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done; }
if [ -n "${LAEUFE:-}" ]; then runde $LAEUFE; else runde erste:handy anruf,spende:handy erste:desktop anruf,spende:desktop; runde ort:handy ort:desktop; fi
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
