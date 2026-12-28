#!/bin/bash
# OF Allein 23, gleichzeitig auf den vier Prüfplätzen (jeder hat eigene Konten; Aufruf über pruefen-lokal.sh).
# „alt“ legt je Fenster 520 Nachrichten an und läuft darum nach den anderen.
AUS="$(mktemp -d)"; CODE=0; I=0; L=0
runde() { local PIDS=() P; for A in "$@"; do I=$((I % 4 + 1)); [[ $A == gruender* && $I == 1 ]] && I=2; L=$((L + 1)); AM_PLATZ=$I EDGE_PORT=$((54370 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of23.cjs > "$AUS/$L.log" 2>&1 & PIDS+=($!); done; for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done; }
if [ -n "${LAEUFE:-}" ]; then runde $LAEUFE; else
  runde reaktion,bearbeiten:handy zuruecknehmen,rechte:handy reaktion,bearbeiten:desktop zuruecknehmen,rechte:desktop
  # „abbruch“ räumt auf dem Server auf und nähme einem gleichzeitigen Lauf die Datei weg.
  runde abbruch:handy; runde abbruch:desktop
  runde alt:handy alt:desktop takt,runde3:handy takt,runde3:desktop
  runde gruender:handy gruender:desktop # nimmt zwei Konten von Platz 2 dazu, darum allein
fi
cat "$AUS"/*.log; exit $CODE
