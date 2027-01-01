#!/bin/bash
# Website dieses Worktrees gegen die lokale Supabase neu bauen (Server auf 3200 läuft weiter).
cd "$(dirname "$0")/../../app" || exit 1; S=$(grep -oE "sb_publishable_[A-Za-z0-9_-]+" .env.local | head -1)
EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=$S EXPO_PUBLIC_WEBSITE_PAKET_D=1 EXPO_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA npx --no-install expo export --platform web > ~/allmedia-wt/_logs/of25-export.log 2>&1; tail -1 ~/allmedia-wt/_logs/of25-export.log
