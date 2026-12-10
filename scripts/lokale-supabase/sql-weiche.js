#!/usr/bin/env node
/*
 * SQL-Weiche für Prüfläufe gegen die LOKALE Supabase (Plan, Schritt 4).
 *
 * Die Prüfläufe schicken SQL an die Verwaltungs-API:
 *   POST ${SUPABASE_API_BASIS || https://api.supabase.com}/v1/projects/<ref>/database/query  {query}
 * pruefen-lokal.sh setzt SUPABASE_API_BASIS auf diese Weiche. Sie reicht die Abfrage an
 * postgres-meta der lokalen Supabase weiter (<API_URL>/pg/query, Service-Schlüssel) und
 * antwortet wie die Verwaltungs-API: 201 + Zeilen der letzten Anweisung, Fehler als 400 {message}.
 *
 * UNGEPRÜFT (10.12.2026): Route /pg/query und Fehlerform von postgres-meta konnten mangels
 * laufender lokaler Supabase und ohne context7 nicht gegengeprüft werden — erster Lauf klärt das.
 *
 * Alles außer database/query (z. B. /config/auth von test:auth) beantwortet die Weiche mit 501,
 * damit kein Prüflauf still gegen Live ausweicht.
 *
 * Aufruf: SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=… node sql-weiche.js [port]
 */
'use strict';
const http = require('http');

const BASIS = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SCHLUESSEL = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PORT = Number(process.argv[2] || 54399);

if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASIS)) {
  console.error(`ABBRUCH SUPABASE_URL ist nicht lokal: "${BASIS}"`);
  process.exit(2);
}
if (!SCHLUESSEL) {
  console.error('ABBRUCH SUPABASE_SERVICE_ROLE_KEY fehlt');
  process.exit(2);
}

http.createServer((req, res) => {
  const antwort = (status, daten) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(daten));
  };
  if (req.method !== 'POST' || !/^\/v1\/projects\/[^/]*\/database\/query$/.test(req.url)) {
    return antwort(501, { message: `Lokale Weiche kennt ${req.method} ${req.url} nicht (nur database/query).` });
  }
  let roh = '';
  req.on('data', (s) => { roh += s; });
  req.on('end', async () => {
    try {
      const { query } = JSON.parse(roh || '{}');
      const r = await fetch(`${BASIS}/pg/query`, {
        method: 'POST',
        headers: { apikey: SCHLUESSEL, Authorization: `Bearer ${SCHLUESSEL}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(120000),
      });
      const daten = await r.json().catch(() => null);
      if (r.ok && Array.isArray(daten)) return antwort(201, daten);
      const text = (daten && (daten.error || daten.message)) || `HTTP ${r.status}`;
      if (process.env.WEICHE_LOG) console.error(`[weiche] ${r.status} ${JSON.stringify(daten).slice(0, 400)} :: ${String(query).slice(0, 300)}`);
      return antwort(400, { message: typeof text === 'string' ? text : JSON.stringify(text) });
    } catch (e) {
      return antwort(502, { message: 'Lokale Weiche: ' + e.message });
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log(`SQL-Weiche auf http://127.0.0.1:${PORT} → ${BASIS}/pg/query`));
