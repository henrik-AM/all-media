#!/bin/bash
# Die Gruppen von expo-web-karte.cjs gleichzeitig gegen einen Server (je Gruppe ein Browser).
# Aufruf über npm run test:expo-web-karte. GRUPPEN="stapel rand" beschränkt die Auswahl.
# Handy und Desktop einer Gruppe laufen nacheinander, weil manche Gruppen Zeilen des Prüfkontos
# ändern. „rand“ liest nur und läuft deshalb als rand:handy und rand:desktop zugleich.
set -uo pipefail
cd "$(dirname "$0")/.."
ORT="$(mktemp -d)"; trap 'rm -rf "$ORT"' EXIT
export ORT EDGE_BASIS="${EDGE_BASIS:-54371}"
i=0; for g in ${GRUPPEN:-rand:handy rand:desktop vollbild nadeln stapel bedienung ausgewaehlte orte flach klein}; do echo "$g $((EDGE_BASIS + i))"; i=$((i + 1)); done |
  xargs -P "${GLEICHZEITIG:-4}" -L 1 bash -c '
    case "$0" in klein) N=bedienung,vollbild G=klein;; *:*) N=${0%%:*} G=${0#*:};; *) N=$0 G=handy,desktop;; esac
    NUR=$N GROESSE=$G EDGE_PORT=$1 node test/expo-web-karte.cjs > "$ORT/$0.log" 2>&1; echo $? > "$ORT/$0.code"'
rot=0; for f in "$ORT"/*.log; do n="$(basename "$f" .log)"; cat "$f"; [ "$(cat "$ORT/$n.code")" = 0 ] || { rot=1; echo "  ROT: $n"; }; done
echo; echo "Gesamt: $(cat "$ORT"/*.log | grep -c '^  OK  ') OK, $(cat "$ORT"/*.log | grep -c '^  FEHL') FEHL, $(ls "$ORT"/*.log | wc -l | tr -d ' ') Gruppen"
exit $rot
