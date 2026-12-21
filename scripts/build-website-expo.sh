#!/usr/bin/env bash
# Build aus der Repo-Wurzel oder aus Render Root Directory web/.
set -euo pipefail
cd "$(dirname "$0")/.."

export EXPO_PUBLIC_TURNSTILE_SITE_KEY="${EXPO_PUBLIC_TURNSTILE_SITE_KEY:-${TURNSTILE_SITE_KEY:-}}"
if [[ ! "${EXPO_PUBLIC_TURNSTILE_SITE_KEY}" =~ ^[A-Za-z0-9_-]+$ ]]; then
  echo 'Der öffentliche Turnstile-Schlüssel fehlt oder ist ungültig.' >&2
  exit 1
fi

export EXPO_PUBLIC_SUPABASE_URL="${SUPABASE_URL:?SUPABASE_URL fehlt}"
export EXPO_PUBLIC_SUPABASE_ANON_KEY="${SUPABASE_ANON_KEY:?SUPABASE_ANON_KEY fehlt}"
export EXPO_NO_DOTENV=1 EXPO_PUBLIC_WEBSITE_PAKET_D=1
npm ci --include=dev --prefix web
npm ci --include=dev --prefix app
cd app
npx --no-install expo export --platform web
test -s dist/index.html
