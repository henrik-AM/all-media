#!/bin/bash
# In lauf.sh: Spurlauf auf dem Arbeitsstand, 3 Fenster nebeneinander. aufbau() löscht Zweierchats, darum nur Gruppe und Unterthema.
export ALL_MEDIA_EXPO_WEB=1; # Ohne Messspur im Code bleibt SPUR leer, LAGE zeigt trotzdem den Verlauf der Stelle.
bash scripts/lokale-supabase/pruefen-lokal.sh -- bash -c 'for i in 1 2 3; do (for r in $(seq '"${R:-3}"'); do ORTE=Gruppe,Unterthema NUR=suche GROESSE=desktop EDGE_PORT=5444$i node ../pruefstand/of24/spurlauf.cjs; done) & done; wait'
