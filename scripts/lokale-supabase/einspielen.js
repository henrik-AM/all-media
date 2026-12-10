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
const FRISCH = args.includes('--frisch');
// Passwörter der Testkonten: aus app/.env.local des Hauptordners (Worktrees haben keine).
const HAUPT_ENV = process.env.AM_ENV_DATEI || path.join(process.env.HOME,
  'Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik/All-Media/app/.env.local');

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

function lokal() {
  const env = execFileSync('supabase', ['status', '-o', 'env'], { cwd: WURZEL, encoding: 'utf8' });
  const w = (n) => (env.match(new RegExp('^' + n + '="?([^"\\n]*)"?$', 'm')) || [])[1] || '';
  const url = w('API_URL');
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) abbruch('API_URL nicht lokal: ' + url);
  return { url, admin: w('SECRET_KEY') || w('SERVICE_ROLE_KEY') };
}

async function testkontenAnlegen() {
  const datei = fs.existsSync(HAUPT_ENV) ? fs.readFileSync(HAUPT_ENV, 'utf8') : '';
  const pw = (n) => process.env[n] || (datei.match(new RegExp('^' + n + '=(.*)$', 'm')) || [])[1] || '';
  const { url, admin } = lokal();
  // Gleiche IDs wie live: Prüfläufe nennen die Konten fest (app/test/_kontenpool.js).
  const { PLAETZE } = require(path.join(WURZEL, 'app/test/_kontenpool.js'));
  const konten = [];
  for (const [nr, p] of Object.entries(PLAETZE)) {
    const pw = nr === '1' ? ['AM_PRUEFKONTO_PASS', 'AM_TESTKONTO_PASS'] : ['AM_POOL_PASS', 'AM_POOL_PASS'];
    konten.push([p.pruef, pw[0], p.pruefId], [p.partner, pw[1], p.partnerId]);
  }
  for (const [email, name, id] of konten) {
    const password = pw(name);
    if (!password) abbruch(`${name} fehlt (${HAUPT_ENV})`);
    const r = await fetch(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: admin, Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, email, password, email_confirm: true }),
    });
    const t = await r.text();
    const ok = r.ok || /already|exists|registered/i.test(t);
    console.log(`${ok ? 'Konto ' : 'FEHLER Konto '}${email}${ok ? '' : ' — HTTP ' + r.status + ' ' + t.slice(0, 160)}`);
    fs.appendFileSync(LOG, `${ok ? 'KONTO ' : 'FEHLER KONTO'} ${email}\n`);
  }
}

if (FRISCH) {
  lokal(); // Sperre: nur wenn lokal
  console.log('supabase db reset --local …');
  execFileSync('supabase', ['db', 'reset', '--local'], { cwd: WURZEL, stdio: 'inherit' });
}
const DB = container();
const liste = dateien();
const zeit = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const ZIEL = path.join(WURZEL, 'pruefstand', 'lokale-supabase');
fs.mkdirSync(ZIEL, { recursive: true });
const LOG = path.join(ZIEL, `einspielen-${zeit}.log`);
const ergebnis = [];
console.log(`Container ${DB}, ${liste.length} Dateien. Protokoll: ${LOG}`);

function einspielen(d) {
  const sql = fs.readFileSync(path.join(WURZEL, d.datei));
  const t0 = Date.now();
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-q', '-X'], { input: sql, encoding: 'utf8', timeout: 300000 });
  const ok = r.status === 0;
  const fehler = ok ? '' : ((r.stderr || '') + (r.error ? String(r.error) : '')).trim();
  return { ok, fehler, ms: Date.now() - t0 };
}

// Gescheiterte Dateien warten und werden nach jeder späteren erfolgreichen Datei erneut versucht
// (live wurde nicht streng nach Nummer eingespielt, z. B. braucht 23 eine Spalte aus 30).
(async () => {
  let wartend = [];
  let kontenDa = false;
  for (const [i, d] of liste.entries()) {
    if (!kontenDa && d.nr >= 7) { await testkontenAnlegen(); kontenDa = true; }
    const e = einspielen(d);
    const eintrag = { nr: d.nr, datei: d.datei, ok: e.ok, ms: e.ms, fehler: e.fehler.split('\n').slice(-6).join('\n') };
    ergebnis.push(eintrag);
    fs.appendFileSync(LOG, `${e.ok ? 'OK    ' : 'FEHLER'} ${d.datei} (${e.ms} ms)\n${e.ok ? '' : e.fehler + '\n\n'}`);
    console.log(`[${i + 1}/${liste.length}] ${e.ok ? 'OK    ' : 'WARTET'} ${d.datei}${e.ok ? '' : ' — ' + e.fehler.split('\n').filter(Boolean).pop()}`);
    if (!e.ok) { if (HALT) break; wartend.push(eintrag); continue; }
    let fortschritt = true;
    while (fortschritt) {
      fortschritt = false;
      for (const w of wartend) {
        const n = einspielen(w);
        if (n.ok) {
          Object.assign(w, { ok: true, fehler: '', nachgeholt_nach: d.nr });
          fs.appendFileSync(LOG, `NACHGEHOLT ${w.datei} nach ${d.datei}\n`);
          console.log(`        NACHGEHOLT ${w.datei} (nach ${d.nr})`);
          fortschritt = true;
        } else w.fehler = n.fehler.split('\n').slice(-6).join('\n');
      }
      wartend = wartend.filter((w) => !w.ok);
    }
  }
  // Live-Angleich (Abweichungen ohne Schemadatei, siehe live-angleich.sql)
  if (!args.includes('--ohne-angleich') && AB === 0 && BIS === Infinity) {
    const a = einspielen({ datei: path.relative(WURZEL, path.join(__dirname, 'live-angleich.sql')) });
    fs.appendFileSync(LOG, `${a.ok ? 'OK    ' : 'FEHLER'} live-angleich.sql\n${a.ok ? '' : a.fehler + '\n'}`);
    console.log(`Live-Angleich: ${a.ok ? 'OK' : 'FEHLER — ' + a.fehler.split('\n').filter(Boolean).pop()}`);
    ergebnis.push({ nr: 999, datei: 'live-angleich.sql', ok: a.ok, ms: a.ms, fehler: a.fehler });
    const t = einspielen({ datei: path.relative(WURZEL, path.join(__dirname, 'testbestand-lokal.sql')) });
    console.log(`Testbestand lokal: ${t.ok ? 'OK' : 'FEHLER — ' + t.fehler.split('\n').filter(Boolean).pop()}`);
    ergebnis.push({ nr: 1000, datei: 'testbestand-lokal.sql', ok: t.ok, ms: t.ms, fehler: t.fehler });
    const m = einspielen({ datei: path.relative(WURZEL, path.join(__dirname, 'lokal-medien.sql')) });
    fs.appendFileSync(LOG, `${m.ok ? 'OK    ' : 'FEHLER'} lokal-medien.sql\n${m.ok ? '' : m.fehler + '\n'}`);
    ergebnis.push({ nr: 1001, datei: 'lokal-medien.sql', ok: m.ok, ms: m.ms, fehler: m.fehler });
    const pl = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, 'medien-lokal.js')], { encoding: 'utf8' });
    fs.appendFileSync(LOG, `${pl.status === 0 ? 'OK    ' : 'FEHLER'} medien-lokal.js ${(pl.stdout || '').trim()}\n${pl.status === 0 ? '' : (pl.stderr || '') + '\n'}`);
    ergebnis.push({ nr: 1002, datei: 'medien-lokal.js', ok: pl.status === 0, ms: 0, fehler: pl.status === 0 ? null : pl.stderr });
  }
const rot = ergebnis.filter((e) => !e.ok);
fs.writeFileSync(LOG.replace(/\.log$/, '.json'), JSON.stringify(ergebnis, null, 2));
console.log(`\n${ergebnis.length - rot.length}/${ergebnis.length} Dateien eingespielt, ${rot.length} gescheitert.`);
if (rot.length) console.log('Gescheitert: ' + rot.map((e) => e.nr).join(', '));
const nach = ergebnis.filter((e) => e.nachgeholt_nach);
if (nach.length) console.log('Nachgeholt (außer Reihe): ' + nach.map((e) => `${e.nr}→nach ${e.nachgeholt_nach}`).join(', '));
process.exit(rot.length ? 1 : 0);
})();
