#!/usr/bin/env node
/*
 * Alle Schemadateien in eine LOKALE Supabase einspielen (Plan „Prüfläufe auf lokale Supabase“, Schritt 3).
 *
 * Läuft ausschließlich über `docker exec` in den lokalen Datenbank-Container (supabase_db_*).
 * Es gibt keinen Netzweg zum Live-Projekt: kein Token, keine URL, kein `supabase link`.
 *
 * Reihenfolge: SUPABASE_SCHEMA.sql, dann SUPABASE_SCHEMA_<n>_*.sql aufsteigend nach n
 * (bei gleicher Nummer nach Dateiname). SUPABASE_EINSPIELEN.sql und SUPABASE_REPARATUR_3_bis_6.sql
 * sind Sammeldateien aus Schema 3–7 und werden übersprungen.
 *
 * Jede Datei läuft in einer eigenen Transaktion (--single-transaction, ON_ERROR_STOP).
 * Scheitert eine, wird das protokolliert und weitergemacht — nicht von Hand flicken,
 * sondern die Liste der Fehlschläge auswerten (Live-Besonderheiten: Datenmigrationen, Bunny-Altmedien,
 * echte Konten, Storage/Realtime/Auth-Einstellungen).
 *
 * Aufruf:   node scripts/lokale-supabase/einspielen.js [--ab <n>] [--bis <n>] [--halt]
 *   --ab/--bis  nur einen Nummernbereich (Basisdatei zählt als 1)
 *   --halt      beim ersten Fehler stoppen
 * Ergebnis: pruefstand/lokale-supabase/einspielen-<zeit>.log und .json
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const WURZEL = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? Number(args[i + 1]) : d; };
const AB = opt('--ab', 0);
const BIS = opt('--bis', Infinity);
const HALT = args.includes('--halt');

function container() {
  let namen = '';
  try {
    namen = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' });
  } catch (e) {
    abbruch('docker ps scheitert — läuft Colima? (' + e.message.split('\n')[0] + ')');
  }
  const db = namen.split('\n').filter((n) => /^supabase_db_/.test(n));
  if (db.length !== 1) abbruch(`Genau ein lokaler Container supabase_db_* erwartet, gefunden: ${db.length ? db.join(', ') : 'keiner'}. Erst „supabase start“.`);
  return db[0];
}

function abbruch(text) {
  console.error('ABBRUCH ' + text);
  process.exit(2);
}

function dateien() {
  const alle = fs.readdirSync(WURZEL).filter((f) => /^SUPABASE_SCHEMA(_\d+.*)?\.sql$/.test(f));
  const nummer = (f) => (f === 'SUPABASE_SCHEMA.sql' ? 1 : Number(f.match(/^SUPABASE_SCHEMA_(\d+)/)[1]));
  return alle
    .map((f) => ({ datei: f, nr: nummer(f) }))
    .sort((a, b) => a.nr - b.nr || a.datei.localeCompare(b.datei))
    .filter((d) => d.nr >= AB && d.nr <= BIS);
}

const DB = container();
const liste = dateien();
const zeit = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const ZIEL = path.join(WURZEL, 'pruefstand', 'lokale-supabase');
fs.mkdirSync(ZIEL, { recursive: true });
const LOG = path.join(ZIEL, `einspielen-${zeit}.log`);
const ergebnis = [];
console.log(`Container ${DB}, ${liste.length} Dateien. Protokoll: ${LOG}`);

for (const [i, d] of liste.entries()) {
  const sql = fs.readFileSync(path.join(WURZEL, d.datei));
  const t0 = Date.now();
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-q', '-X'], { input: sql, encoding: 'utf8', timeout: 300000 });
  const ok = r.status === 0;
  const fehler = ok ? '' : ((r.stderr || '') + (r.error ? String(r.error) : '')).trim();
  const ms = Date.now() - t0;
  ergebnis.push({ nr: d.nr, datei: d.datei, ok, ms, fehler: fehler.split('\n').slice(-6).join('\n') });
  fs.appendFileSync(LOG, `${ok ? 'OK    ' : 'FEHLER'} ${d.datei} (${ms} ms)\n${ok ? '' : fehler + '\n\n'}`);
  console.log(`[${i + 1}/${liste.length}] ${ok ? 'OK    ' : 'FEHLER'} ${d.datei}${ok ? '' : ' — ' + fehler.split('\n').filter(Boolean).pop()}`);
  if (!ok && HALT) break;
}

const rot = ergebnis.filter((e) => !e.ok);
fs.writeFileSync(LOG.replace(/\.log$/, '.json'), JSON.stringify(ergebnis, null, 2));
console.log(`\n${ergebnis.length - rot.length}/${ergebnis.length} Dateien eingespielt, ${rot.length} gescheitert.`);
if (rot.length) console.log('Gescheitert: ' + rot.map((e) => e.nr).join(', '));
process.exit(rot.length ? 1 : 0);
