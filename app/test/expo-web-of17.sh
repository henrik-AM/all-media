#!/bin/bash
# OF Allein 17: die Gruppen laufen gleichzeitig (jede hat eigene Zeilen; „gastgeber“ räumt Sendungen seines Kontos weg und läuft deshalb auf Platz 2 und 3; „wiederherstellen“ nur einmal: zwei Moderatoren zugleich hieße Zweitprüfung). Aufruf über pruefen-lokal.sh.
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for A in ${LAEUFE:-einladung,wechsel,name:handy suche,personen,hilfe,eltern:handy kommentar,beitrag,melden:handy doppelt,schliessen,live,umfrage:handy gastgeber,wiederherstellen:handy einladung,wechsel,name:desktop suche,personen,hilfe,eltern:desktop kommentar,beitrag,melden:desktop doppelt,schliessen,live,umfrage:desktop gastgeber:desktop}; do
  I=$((I + 1)); P=1; case "$A" in gastgeber*:handy|suche,personen*:desktop|personen*:desktop) P=2 ;; # personen: je Größe ein Konto, sonst zeigt der Ring die Story des anderen Laufs
 gastgeber*) P=3 ;; esac; AM_PLATZ=$P EDGE_PORT=$((54350 + I)) NUR="${A%%:*}" GROESSE="${A#*:}" node test/expo-web-of17.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!)
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
