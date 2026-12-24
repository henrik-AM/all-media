#!/usr/bin/env node
/**
 * Probe Schema 183 (Dokumente im Chat) in einer verworfenen Transaktion.
 * Spielt die Datei ein, versucht erlaubte und verbotene Katalogzeilen
 * (nur die Regel, ohne die Auslöser mit Kontoprüfung und Kontingent) und bricht am Ende immer mit einer Ausnahme ab: Es bleibt nichts stehen, weder Regel noch Zeile.
 *
 *   SUPABASE_TOKEN=… SUPABASE_URL=https://….supabase.co node test/_probe183.js
 */
const fs = require('node:fs'), path = require('node:path');
const { frage } = require('./_aufraeumen');
if (!process.env.SUPABASE_TOKEN) { console.log('ÜBERSPRUNGEN — SUPABASE_TOKEN fehlt'); process.exit(2); }

const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_183_chatdokumente.sql'), 'utf8').replace(/^\s*(begin|commit)\s*;\s*$/gim, '');
const OCTET = 'application/octet-stream';
/** [Name, Pfad, Typ, Bytes, erlaubt] */
const FAELLE = [
  ['Dokument aus der Gruppe', 'messages/probe183-a.dok.jpg', OCTET, 1000, true],
  ['Dokument genau an der Grenze', 'messages/probe183-b.dok.jpg', OCTET, 10486016, true],
  ['Dokument über der Grenze', 'messages/probe183-c.dok.jpg', OCTET, 10486017, false],
  ['Dokument als Bild ausgegeben', 'messages/probe183-d.dok.jpg', 'image/jpeg', 1000, false],
  ['Dokument als HTML', 'messages/probe183-e.dok.jpg', 'text/html', 1000, false],
  ['Dokument außerhalb von messages', 'avatars/probe183-f.dok.jpg', OCTET, 1000, false],
  ['Unterordner', 'messages/x/probe183-g.dok.jpg', OCTET, 1000, false],
  ['Endung groß geschrieben', 'messages/probe183-h.DOK.JPG', OCTET, 1000, false],
  ['Verschlüsseltes Chatfoto wie in 175', 'messages/probe183-i.amk.jpg', OCTET, 1000, true],
  ['Gewöhnliches Foto', 'messages/probe183-j.jpg', 'image/jpeg', 1000, true],
  ['Gewöhnliches Foto als octet-stream', 'messages/probe183-k.jpg', OCTET, 1000, false],
  ['Datei ohne den Behälter', 'messages/probe183-l.pdf', 'application/pdf', 1000, false],
];
const versuche = FAELLE.map(([, p, t, b], i) => `
  begin insert into public.medien_objekte(pfad, owner_id, typ, bytes, sha256) values('${p}', (select id from auth.users where email = $KONTO), '${t}', ${b}, repeat('a', 64)); erg := erg || '${i}=offen ';
  exception when check_violation then erg := erg || '${i}=zu '; end;`).join('');

(async () => {
  const antwort = await frage(`begin;\n${schema}\nalter table public.medien_objekte disable trigger user;\ndo $probe$ declare erg text := ''; begin ${versuche}\n raise exception 'ERG %', erg; end $probe$;\nrollback;`, { erwarteterFehler: /ERG / }).catch((e) => ({ message: e.message }));
  const text = antwort?.message ?? '';
  const werte = Object.fromEntries([...text.matchAll(/(\d+)=(offen|zu)/g)].map((m) => [m[1], m[2]]));
  let ok = 0;
  FAELLE.forEach(([name, , , , erlaubt], i) => { const gut = werte[i] === (erlaubt ? 'offen' : 'zu'); if (gut) ok++; console.log(`  ${gut ? 'OK  ' : 'FEHL'} ${name}: ${werte[i] ?? 'keine Antwort'}`); });
  const rest = await frage("select count(*)::int as n from public.medien_objekte where pfad like '%/probe183-%'");
  const leer = rest?.[0]?.n === 0; if (leer) ok++;
  console.log(`  ${leer ? 'OK  ' : 'FEHL'} Nichts zurückgelassen`);
  if (!Object.keys(werte).length) console.log('  Antwort:', text.slice(0, 300));
  console.log(`\n  ${ok} von ${FAELLE.length + 1} Prüfungen bestanden`);
  process.exit(ok === FAELLE.length + 1 ? 0 : 1);
})();
