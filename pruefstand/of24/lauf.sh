#!/bin/bash
# OF Allein 24: einen Lauf lokal mit eigenen Ports starten. Wartet höchstens 15 min auf die Datenbank und gibt sie danach frei.
cd "$(dirname "$0")/../.." || exit 1
H="$HOME/Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik"; KI="$H/Claude/Uebergabe/ki-abgleich.sh"
B="$H/2.Gehirn.md/04 Ressourcen/KI-Zusammenarbeit/belegt"; ICH="${CLAUDE_CODE_SESSION_ID:?Sitzung unbekannt}"
# OneDrive benennt Belegungen manchmal um („lokale-datenbank 2.sperre“). Fremde zählen als belegt, eigene nicht.
eigen() { grep -q "^sitzung_ids\{0,1\}=.*$ICH" "$1/info" 2>/dev/null; }
fremd() { local d; for d in "$B"/lokale-datenbank*; do [ -d "$d" ] && ! eigen "$d" && { echo "${d##*/}: $(grep '^zweck=' "$d/info" 2>/dev/null)"; return 0; }; done; return 1; }
belegt() { ! fremd >/dev/null && bash "$KI" belegen claude lokale-datenbank "OF Allein 24: $ZWECK" >/dev/null 2>&1 && ! fremd >/dev/null; }
loesen() {
  local d; bash "$KI" freigeben claude lokale-datenbank >/dev/null
  for d in "$B"/lokale-datenbank\ *.sperre; do [ -d "$d" ] && eigen "$d" && rm "$d/info" && rmdir "$d"; done
  [ -z "$PLATZ" ] || bash "$KI" freigeben claude "$([ "$PLATZ" = 1 ] && echo testbestand || echo "testbestand-$PLATZ")" >/dev/null
}
PLATZ=""; trap loesen EXIT
for i in $(seq 1 31); do belegt && break; bash "$KI" freigeben claude lokale-datenbank >/dev/null 2>&1; [ "$i" = 31 ] && { echo "ABBRUCH: nach 15 min belegt durch $(fremd)"; exit 9; }; sleep 30; done
PLATZ="$(bash "$KI" platz claude "OF Allein 24" 2>/dev/null)"; [ -n "$PLATZ" ] || { echo "ABBRUCH: kein Prüfplatz frei"; exit 9; }
VOR="$(bash ~/allmedia-wt/_logs/lokal-stand.sh)"; echo "Platz $PLATZ, Stand $VOR"
[ "$VOR" = b36580f3d695567d668e4104c5ef6f78 ] || { echo "ABBRUCH: Datenbank nicht im Ausgangsstand"; exit 8; }
export AM_PLATZ="$PLATZ" SERVER_PORT=3220 WEICHE_PORT=3221 EDGE_PORT=54420
bash -c "$1"; A=$?
NACH="$(bash ~/allmedia-wt/_logs/lokal-stand.sh)"; echo "Stand danach $NACH"
[ "$VOR" = "$NACH" ] || { echo "UNGÜLTIG: Datenbank hat sich während des Laufs geändert"; exit 8; }
fremd && { echo "UNGÜLTIG: fremde Belegung während des Laufs"; exit 8; }
exit $A
