#!/usr/bin/env node
// Platzhalter für alle Medien, auf die der lokale Bestand zeigt (nur lokal, nie Live).
//
// Die Schemadateien legen Beiträge/Storys/Profilbilder mit Adressen in den Eimer `media`,
// die Dateien liegen aber nur live (Supabase/Bunny). Lokal fehlen sie: der Server kann
// nicht unterschreiben, Beiträge erscheinen „ohne Bild“. Dieses Skript lädt für jeden
// fehlenden Pfad einen Platzhalter hoch (Bild: graues PNG, Video: app/test/ersatzmedien).
// Kein Download aus der Cloud.
//
//   node scripts/lokale-supabase/medien-lokal.js       (läuft auch in einspielen.js)
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const WURZEL = path.resolve(__dirname, '../..');
const env = Object.fromEntries(execFileSync('supabase', ['status', '-o', 'env'], { cwd: WURZEL, encoding: 'utf8' })
  .split('\n').map((z) => /^([A-Z_]+)="?(.*?)"?$/.exec(z)).filter(Boolean).map((t) => [t[1], t[2]]));
const API = env.API_URL;
const SCHLUESSEL = env.SERVICE_ROLE_KEY || env.SECRET_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API || '')) { console.error('ABBRUCH nicht lokal: ' + API); process.exit(2); }

const PRAEFIX = `${API}/storage/v1/object/public/media/`;
const db = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' }).split('\n').find((n) => n.startsWith('supabase_db_'));
const psql = (sql) => execFileSync('docker', ['exec', '-i', db, 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });

const spalten = psql(`select format('select %I::text from %I.%I where %I like %L', column_name, table_schema, table_name, column_name, '${PRAEFIX}%')
  from information_schema.columns c join pg_class pc on pc.relname = c.table_name and pc.relkind = 'r'
  join pg_namespace n on n.oid = pc.relnamespace and n.nspname = c.table_schema
  where c.table_schema = 'public' and c.data_type = 'text';`).trim().split('\n').filter(Boolean);
const adressen = spalten.length ? psql(spalten.join('\nunion\n') + ';').trim().split('\n').filter(Boolean) : [];
const pfade = [...new Set(adressen.map((a) => decodeURIComponent(a.slice(PRAEFIX.length).split(/[?#]/)[0])))];
const da = new Set(psql(`select name from storage.objects where bucket_id = 'media';`).trim().split('\n'));

const BILD = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4BwAAzgDNGzVPuAAAAABJRU5ErkJggg==', 'base64');
const ERSATZ = path.join(WURZEL, 'app/test/ersatzmedien');
function inhalt(pfad) {
  const end = path.extname(pfad).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(end)) return { typ: 'image/png', daten: BILD };
  if (['.mp4', '.mov', '.webm'].includes(end)) {
    const name = /^reel-/i.test(path.basename(pfad)) ? 'hoch-60.mp4' : /^clip-01\./i.test(path.basename(pfad)) ? 'quer-52.mp4' : 'quer-60.mp4';
    return { typ: 'video/mp4', daten: fs.readFileSync(path.join(ERSATZ, name)) };
  }
  return null;
}

(async () => {
  let neu = 0, uebrig = [];
  for (const p of pfade) {
    if (da.has(p)) continue;
    const i = inhalt(p);
    if (!i) { uebrig.push(p); continue; }
    const r = await fetch(`${API}/storage/v1/object/media/${p.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST', body: i.daten,
      headers: { apikey: SCHLUESSEL, Authorization: `Bearer ${SCHLUESSEL}`, 'Content-Type': i.typ, 'x-upsert': 'true' },
    });
    if (!r.ok) { uebrig.push(`${p} (HTTP ${r.status} ${(await r.text()).slice(0, 80)})`); continue; }
    neu++;
  }
  console.log(`medien-lokal: ${pfade.length} Pfade, ${neu} Platzhalter hochgeladen, ${uebrig.length} ohne Platzhalter`);
  for (const u of uebrig.slice(0, 20)) console.log('  ohne: ' + u);
})().catch((e) => { console.error(e); process.exit(1); });
