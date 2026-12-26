#!/bin/bash
# OF Allein 24: einen Lauf lokal mit eigenen Ports starten. WARTE=1 wartet auf die Datenbank und gibt sie danach frei.
cd "$(dirname "$0")/../.." || exit 1
KI="$HOME/Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik/Claude/Uebergabe/ki-abgleich.sh"
for i in $(seq 1 60); do bash "$KI" belegen claude lokale-datenbank "OF Allein 24: $ZWECK" >/dev/null 2>&1 && break; [ "$i" = 60 ] && { echo "BELEGT 3 h"; exit 9; }; sleep 180; done
PLATZ="$(bash "$KI" platz claude "OF Allein 24" 2>/dev/null)"
trap 'bash "$KI" freigeben claude lokale-datenbank >/dev/null; [ "$PLATZ" = 1 ] && S=testbestand || S="testbestand-$PLATZ"; bash "$KI" freigeben claude "$S" >/dev/null' EXIT
echo "Platz $PLATZ, Stand $(bash ~/allmedia-wt/_logs/lokal-stand.sh)"
export AM_PLATZ="$PLATZ" SERVER_PORT=3220 WEICHE_PORT=3221 EDGE_PORT=54420
bash -c "$1"; A=$?
echo "Stand danach $(bash ~/allmedia-wt/_logs/lokal-stand.sh)"; exit $A
