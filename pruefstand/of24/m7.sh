#!/bin/bash
# In lauf.sh: Fundstelle abwechselnd davor/mit Korrektur, je 3 Fenster nebeneinander. Die Messspur liegt in beiden Ständen.
P=scripts/lokale-supabase/pruefen-lokal.sh; export ALL_MEDIA_EXPO_WEB=1; ALT=873a9d6c
D="app/lib/daten.ts app/lib/krypto.ts app/lib/aktionen.ts gemeinsam web"; trap 'git checkout HEAD -- $D' EXIT
L='for i in 1 2 3; do RUNDEN=${R:-2} PAUSEN=0,700 GEDULD=90000 DAUER=${DAUER:-16000} EDGE_PORT=5444$i node ../pruefstand/of24/fundstelle.cjs & done; wait'
for d in ${FOLGE:-alt neu}; do echo "== $d"; [ $d = alt ] && git checkout -q $ALT -- $D || git checkout -q HEAD -- $D; bash $P -- bash -c "$L"; done
