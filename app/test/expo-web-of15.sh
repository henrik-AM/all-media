#!/bin/bash
# OF Allein 15 gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
# „freunde“ nur auf Platz 1 und 2: Der Lauf leiht sich dort das Prüfkonto von Platz 3 bzw. 4.
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-freunde,gleichzeitig:handy freunde,gleichzeitig:desktop story,austragen,video,live:handy story,austragen,video,live:desktop}; do
  I=$((I + 1)); AM_PLATZ=$I EDGE_PORT=$((54340 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of15.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
