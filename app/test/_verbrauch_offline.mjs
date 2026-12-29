/*
 * Prüft tools/verbrauch.mjs als ganzen Prozess gegen Attrappen auf 127.0.0.1.
 * Kein Zugriff auf Render, Bunny oder Supabase. Aufruf: npm run test:verbrauch
 */
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { anfragenAusreisser, bewerten, hochrechnung, metrikWerte, neueWarnungen, stufe } from '../../tools/verbrauch.mjs';

const WERKZEUG = fileURLToPath(new URL('../../tools/verbrauch.mjs', import.meta.url));
const ordner = mkdtempSync(join(tmpdir(), 'verbrauch-'));
let gut = 0; let alle = 0;
const pruefe = (name, ok, mehr = '') => { alle += 1; if (ok) gut += 1; console.log(`${ok ? 'ok  ' : 'ROT '} ${name}${ok ? '' : ` ${mehr}`}`); };

const lage = {};
const zuruecksetzen = () => Object.assign(lage, {
  renderMB: 100, einheit: 'mb', guthaben: 9, kosten: 0.03, dbMB: 101, storage: 0, jobs: 0, status: 200, sqlFehler: false,
});
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  if (lage.status !== 200) { res.statusCode = lage.status; return res.end('{}'); }
  if (u.pathname === '/r/services') return json([{ service: { id: 'srv-a' } }]);
  if (u.pathname === '/r/metrics/bandwidth') {
    return json([{ unit: lage.einheit, values: [{ timestamp: new Date(Date.now() - 1000).toISOString(), value: lage.renderMB }] }]);
  }
  if (u.pathname === '/b/billing') return json({ Balance: lage.guthaben, ThisMonthCharges: lage.kosten === null ? undefined : lage.kosten, MonthlyBandwidthUsed: 5e6 });
  if (u.pathname.endsWith('/analytics/metrics')) return res.end(`pg_database_size_mb{server="x"} ${lage.dbMB}\n`);
  if (u.pathname.endsWith('/endpoints/logs')) {
    if (lage.sqlFehler) return json({ error: 'kaputt' });
    const spanne = Date.parse(u.searchParams.get('iso_timestamp_end')) - Date.parse(u.searchParams.get('iso_timestamp_start'));
    if (spanne > 24 * 3600e3) return json({ error: 'mehr als 24 h' });
    if (u.searchParams.get('sql').includes('job startup')) return json({ result: [{ n: lage.jobs }] });
    return json({ result: [{ dienst: 'rest', n: 10 }, ...(lage.storage ? [{ dienst: 'storage', n: lage.storage }] : [])] });
  }
  res.statusCode = 404; res.end();
});
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
const basis = `http://127.0.0.1:${server.address().port}`;
const lauf = (datei, env = {}, ...mehr) => new Promise((r) => {
  execFile(process.execPath, [WERKZEUG, ...mehr, ...(datei ? ['--verlauf', datei] : [])], {
    env: { PATH: process.env.PATH, RENDER_API_KEY: 'geheim-r', BUNNY_API_KEY: 'geheim-b', SUPABASE_TOKEN: 'geheim-s',
      VERBRAUCH_RENDER_URL: `${basis}/r`, VERBRAUCH_BUNNY_URL: `${basis}/b`, VERBRAUCH_SUPABASE_URL: basis, ...env },
  }, (e, aus, err) => r({ code: e ? e.code : 0, aus: aus + err }));
});
const fall = async (name, aenderung, code, text, env) => {
  zuruecksetzen(); Object.assign(lage, aenderung);
  const l = await lauf(null, env);
  pruefe(name, l.code === code && l.aus.includes(text) && !l.aus.includes('geheim-') && !l.aus.includes('undefined'), `Exit ${l.code}: ${l.aus}`);
};

await fall('ruhig', {}, 0, 'ruhig');
await fall('Render 86 % ist rot', { renderMB: 4300 }, 1, 'WARNUNG [rot] Render: 86 %');
await fall('Bunny fast leer', { guthaben: 1.5 }, 1, '[orange] Bunny: Guthaben 1.50 $');
await fall('Bunny ohne Kostenangabe ist ein Fehler, keine 0', { kosten: null }, 2, 'ThisMonthCharges fehlt');
await fall('Bunny knapp ohne Kosten: Reichweite unbekannt', { kosten: 0, guthaben: 1 }, 1, 'Reichweite unbekannt');
await fall('Bunny leer', { guthaben: 0 }, 1, '[rot] Bunny');
await fall('Datenbank 72 %', { dbMB: 360 }, 1, '[orange] Supabase: Datenbank 72 %');
await fall('Jobausfälle', { jobs: 8 }, 1, '8 Minutenjobs');
await fall('Dateien wieder bei Supabase', { storage: 3 }, 1, '3 Storage-Anfragen');
await fall('jede Warnung hat einen Klartextnamen', { renderMB: 4900, guthaben: 1, dbMB: 480, storage: 1, jobs: 1 }, 1, 'Gründe: Render-Bandbreite (rot)');
await fall('SQL-Fehler mit HTTP 200 ist kein „ruhig“', { sqlFehler: true }, 2, 'FEHLER Supabase');
await fall('fremde Einheit wird nicht gerechnet', { einheit: 'gb' }, 2, 'FEHLER Render');
await fall('alle Dienste HTTP 500', { status: 500 }, 2, 'FEHLER Bunny: HTTP 500');
await fall('fehlender Schlüssel', {}, 2, 'BUNNY_API_KEY fehlt', { BUNNY_API_KEY: '' });
await fall('Warnung und Fehler zugleich', { jobs: 1, einheit: 'gb' }, 3, 'WARNUNG');

zuruecksetzen();
const verweis = join(ordner, 'verweis.mjs'); symlinkSync(WERKZEUG, verweis);
pruefe('misst auch, wenn der Pfad über einen Link führt', await new Promise((ok) => { execFile(process.execPath, [verweis], { env: { PATH: process.env.PATH } }, (e, aus) => ok(e?.code === 2 && aus.includes('Messung '))); }));

// Verlauf: nur Neues oder Schlimmeres meldet
const datei = join(ordner, 'verlauf.jsonl');
zuruecksetzen(); lage.dbMB = 260;
pruefe('Verlauf: erste Warnung', (await lauf(datei)).code === 1);
pruefe('Verlauf: ohne Quittung wird erneut gewarnt', (await lauf(datei)).code === 1);
const offen = await lauf(datei);
pruefe('Meldung nennt den Grund', offen.aus.includes('Gründe: Datenbankgröße (gelb)'), offen.aus);
await lauf(datei); // eine fremde Messung dazwischen darf nicht mitquittiert werden
await lauf(datei, {}, '--quittieren', offen.aus.match(/^Messung (\S+)/)[1]);
pruefe('Quittung gilt genau der zugestellten Messung', JSON.parse(readFileSync(datei, 'utf8').trim().split('\n').at(-1)).quittiert === offen.aus.match(/^Messung (\S+)/)[1]);
pruefe('unbekannte Messung wird nicht quittiert', (await lauf(datei, {}, '--quittieren', '2020-01-01')).code === 2);
const zweiter = await lauf(datei);
pruefe('Verlauf: dieselbe Warnung schweigt', zweiter.code === 0 && zweiter.aus.includes('bekannt [gelb]'), zweiter.aus);
lage.dbMB = 440;
pruefe('Verlauf: höhere Stufe meldet wieder', (await lauf(datei)).code === 1);
pruefe('Verlauf: sechs Messungen, eine Quittung, keine Schlüssel', readFileSync(datei, 'utf8').trim().split('\n').length === 7 && !readFileSync(datei, 'utf8').includes('geheim-'));
writeFileSync(datei, 'kaputt{\n');
pruefe('Verlauf: kaputte Zeile stört nicht', (await lauf(datei)).code === 1);

// Rechenregeln mit festen Zeitpunkten
const t = (s) => Date.parse(s);
const am = t('2026-12-29T00:00:00Z');
const h = hochrechnung([{ timestamp: '2026-11-30T23:00:00Z', value: 999 }, { timestamp: '2026-12-05T00:00:00Z', value: 100 }, { timestamp: '2026-12-28T00:00:00Z', value: 70 }], am);
pruefe('Vormonat zählt nicht mit', h.summe === 170, h.summe);
pruefe('Hochrechnung: 7-Tage-Schnitt mal 3 Resttage', Math.abs(h.monatsende - 200) < 1e-9, h.monatsende);
const neujahr = hochrechnung([{ timestamp: '2026-12-31T00:00:00Z', value: 70 }], t('2027-01-01T00:00:00Z'));
pruefe('Jahreswechsel', neujahr.summe === 0 && neujahr.monatsende === 310, JSON.stringify(neujahr));
pruefe('Stufen 50/70/85', [0.49, 0.5, 0.7, 0.85].map(stufe).join() === 'ruhig,gelb,orange,rot');
pruefe('Render 49 % ohne Warnung', bewerten({ render: { summe: 2450, monatsende: 4900 } }).length === 0);
pruefe('Render: Hochrechnung über 5 GB warnt früh', bewerten({ render: { summe: 1000, monatsende: 5100 } }).map((w) => w.id).join() === 'render-hochrechnung');
const zugestellt = (zeit, id, st) => [{ zeit, warnungen: [{ id, stufe: st, neu: true }] }, { quittiert: zeit }];
pruefe('neuer Monat meldet erneut', neueWarnungen([{ id: 'render', stufe: 'gelb' }], zugestellt('2026-11-30T00:00:00Z', 'render', 'rot'), am).length === 1);
const verlauf = []; const meldetage = [];
for (let tag = 1; tag <= 15; tag += 1) {
  const zeit = new Date(Date.UTC(2026, 11, 20 + tag)).toISOString();
  const w = { id: 'last', stufe: 'orange' };
  const neu = neueWarnungen([w], verlauf, Date.parse(zeit)).length === 1;
  verlauf.push({ zeit, warnungen: [{ ...w, neu }] });
  if (neu) { meldetage.push(tag); verlauf.push({ quittiert: zeit }); }
}
pruefe('tägliche Überlastung meldet alle 7 Tage, auch über den Jahreswechsel', meldetage.join() === '1,8,15', meldetage.join());
const tage = [9000, 10000, 11000].map((n) => ({ anfragen: { rest: n } }));
pruefe('Anfragen: Ausreißer', anfragenAusreisser({ rest: 40000 }, tage)?.median === 10000);
pruefe('Anfragen: normaler Tag', anfragenAusreisser({ rest: 20000 }, tage) === null);
pruefe('Anfragen: zu wenig Vortage', anfragenAusreisser({ rest: 90000 }, tage.slice(1)) === null);
pruefe('Metrik in Exponentenschreibweise', metrikWerte('pg_database_size_mb{a="b"} 1.0e+02\n').datenbankMB === 100);
pruefe('nichts gemessen, nichts behauptet', bewerten({}).length === 0);

server.close(); rmSync(ordner, { recursive: true });
console.log(`\n${gut}/${alle} Prüfungen bestanden`);
process.exitCode = gut === alle ? 0 : 1;
