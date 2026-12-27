#!/bin/bash
# In lauf.sh: neuer Verlaufstest und Fundstelle nebeneinander, dazu dieselbe Prüfung mit dem alten Abruf.
P=scripts/lokale-supabase/pruefen-lokal.sh; export ALL_MEDIA_EXPO_WEB=1
bash $P -- bash -c 'NUR=verlauf GROESSE=desktop EDGE_PORT=54431 node test/expo-web-of24.cjs; for i in 1 2 3; do RUNDEN=5 PAUSEN=0,0,400,1500 EDGE_PORT=5444$i node ../pruefstand/of24/fundstelle.cjs & done; wait'
