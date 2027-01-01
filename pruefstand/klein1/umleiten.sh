#!/bin/bash
# Läuft in app/, nachdem pruefen-lokal.sh .env.local geschrieben hat: Im Entwicklermodus gewinnt diese Datei gegen die Umgebung.
sed -i '' 's|^EXPO_PUBLIC_SUPABASE_URL=.*|EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54341|' .env.local
exec "$@"
