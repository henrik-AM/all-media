#!/bin/bash
# Gruppen von expo-web-alter.cjs gleichzeitig gegen denselben Server: erst Handy, dann Desktop.
# Jede Gruppe hat eigene Wegwerfkonten und einen eigenen Port für die Edge Function.
cd "$(dirname "$0")/.." || exit 2
E="${EDGE_PORT:-54401}"; AUS="$(mktemp -d)"; ERG=0
for G in ${GROESSEN:-handy desktop}; do
  P=()
  for N in ${NUR:-pruefung bestaetigt datum eltern jungeltern rueckkehr altkonto}; do
    NUR=$N GROESSE=$G EDGE_PORT=$E node test/expo-web-alter.cjs > "$AUS/$G-$N" 2>&1 & P+=($!); E=$((E + 1))
  done
  for p in "${P[@]}"; do wait "$p" || ERG=1; done
done
cat "$AUS"/*; rm -r "$AUS"; exit $ERG
