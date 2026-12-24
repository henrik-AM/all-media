#!/bin/bash
# Kasten 10: Gruppen ohne gemeinsame Daten laufen gleichzeitig (Aufruf über pruefen-lokal.sh).
AUS="$(mktemp -d)"; PIDS=(); CODE=0; I=0
for GR in ${GRUPPEN:-profilbild abschnitt sofort wirksam gelesen}; do
  # „wirksam“ verstellt dieselben Schalter wie „sofort“ und läuft deshalb vom anderen Konto aus.
  ROLLE="$([ "$GR" = wirksam ] && echo tausch)" EDGE_PORT=$((54380 + I)) NUR="$GR" node test/expo-web-m23-10.cjs > "$AUS/$I.log" 2>&1 & PIDS+=($!); I=$((I + 1))
done
for P in "${PIDS[@]}"; do wait "$P" || CODE=1; done
cat "$AUS"/*.log; rm -r "$AUS"; exit $CODE
