#!/bin/bash
# OF Allein 17: die Gruppen laufen gleichzeitig (jede hat eigene Zeilen). Aufruf über pruefen-lokal.sh.
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-einladung,name:handy suche,hilfe,eltern:handy kommentar,beitrag,melden:handy doppelt,schliessen,live,umfrage:handy einladung,name:desktop suche,hilfe,eltern:desktop kommentar,beitrag,melden:desktop doppelt,schliessen,live,umfrage:desktop}; do
  I=$((I + 1)); EDGE_PORT=$((54350 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of17.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
