#!/usr/bin/env node
/**
 * Konto löschen LIVE: all-media.app, echte Datenbank, echtes Bunny (Schema 177, Fund A10).
 * Zwei eigene Wegwerfkonten (…@example.invalid, es geht keine Mail raus). A löscht sich über den
 * Produktablauf, B muss unberührt bleiben und löscht sich danach ebenso.
 * Braucht SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_TOKEN und BUNNY_*.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('../../web/node_modules/@supabase/supabase-js');
const { pruefAnmelden } = require('./_anmelden');
const B0 = require('../../web/server/bunny');
const Bunny = B0.erstelleBunny(B0.konfigurationAus());
const K = require('../../gemeinsam/konto-loeschen');
const R = require('../../gemeinsam/rechtstexte');

const SEITE = 'https://all-media.app';
const U = process.env.SUPABASE_URL;
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(U || '')) { console.error('ABBRUCH: SUPABASE_URL ist nicht live'); process.exit(2); }
const neu = (key) => createClient(U, key, { auth: { persistSession: false, autoRefreshToken: false } });
const D = neu(process.env.SUPABASE_SERVICE_ROLE_KEY);
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${z ? '  — ' + z : ''}`); };
const sql = async (query) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${new URL(U).hostname.split('.')[0]}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.SUPABASE_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  const j = await r.json(); if (!Array.isArray(j)) throw new Error('SQL: ' + JSON.stringify(j).slice(0, 300)); return j;
};
const zahl = async (q) => Number((await sql(`select count(*)::int n from ${q}`))[0].n);
const warte = async (f, s) => { for (const ende = Date.now() + s * 1000; ;) { if (await f()) return true; if (Date.now() > ende) return false; await new Promise((ok) => setTimeout(ok, 2000)); } };
const BILD = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '_testbild.png')).toString('base64');
const beiBunny = async (pfad) => { const [ordner, datei] = pfad.split('/'); const l = await Bunny.auflisten(ordner); if (!l.ok) throw new Error('Bunny-Liste: ' + l.error); return l.dateien.some((x) => x.name === datei); };

async function konto(name) {
  const nr = crypto.randomInt(1e8, 1e9), email = `loesch177-${name}-${nr}@example.invalid`, password = crypto.randomBytes(12).toString('base64url') + 'aA1!';
  const { data, error } = await D.auth.admin.createUser({ email, password, email_confirm: true,
    user_metadata: { name: `Lösch ${name}`, handle: `@l177${name}${nr}`, geburtsdatum: '1990-01-01', land: 'DE', ...R.zustimmungsDaten(new Date()) } });
  if (error) throw error;
  await sql(`update public.konto_alter set status='frei' where user_id='${data.user.id}' returning user_id`);
  const client = neu(process.env.SUPABASE_ANON_KEY);
  // Nur die Passwort-Anmeldung geht am Captcha vorbei; alles andere ist der Produktweg.
  client.auth.signInWithPassword = (a) => pruefAnmelden(client, { email: a.email, password: a.password });
  const an = await client.auth.signInWithPassword({ email, password }); if (an.error) throw an.error;
  return { id: data.user.id, email, password, client };
}
async function hochladen(k, ordner) {
  const token = (await k.client.auth.getSession()).data.session.access_token;
  const r = await (await fetch(`${SEITE}/api/hochladen`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ordner, aufnahme: BILD }) })).json();
  if (!r.ok) throw new Error('Hochladen: ' + JSON.stringify(r).slice(0, 200));
  return (await sql(`select pfad from public.medien_objekte where owner_id='${k.id}' and pfad like '${ordner}/%' order by created_at desc limit 1`))[0].pfad;
}
const loeschen = (k) => K.ablauf(k.password, K.schritteFuer(k.client, k.email, async () => {}, undefined, () => fetch(`${SEITE}/api/medien/aufraeumen`, { method: 'POST' })));

(async () => {
  const konten = [];
  try {
    const A = await konto('a'); konten.push(A); const B = await konto('b'); konten.push(B);
    const pfade = [await hochladen(A, 'posts'), await hochladen(A, 'avatars')], fremd = await hochladen(B, 'posts');
    const original = `messages/${A.id}-${Date.now()}-aa.png`;
    const hoch = await A.client.storage.from('media').upload(original, Buffer.from(BILD.split(',')[1], 'base64'), { contentType: 'image/png' }); if (hoch.error) throw hoch.error;
    pruefe('Vorher: Dateien liegen bei Bunny', (await Promise.all([...pfade, fremd].map(beiBunny))).every(Boolean));
    // Schema 180: Die Vormerkung ist nach dem Upload weg, das Bild lässt sich laden, die einzelne Datei löschen.
    const ruf = async (weg, body) => (await fetch(`${SEITE}${weg}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(await A.client.auth.getSession()).data.session.access_token}` }, body: JSON.stringify(body) })).json();
    pruefe('Nach dem Upload ist keine Vormerkung übrig', (await zahl(`public.medien_loeschauftraege where pfad like '%${A.id}%' or pfad like '%${B.id}%'`)) === 0);
    const einzeln = await hochladen(A, 'posts');
    const adresse = (await ruf('/api/medien/unterschreiben', { pfade: [einzeln] })).dateien?.[0]?.url;
    const bild = adresse ? await fetch(adresse) : null;
    pruefe('Hochgeladenes Bild lädt', bild?.status === 200 && (await bild.arrayBuffer()).byteLength > 0, String(bild?.status));
    const weg = await ruf('/api/medien/loeschen', { pfad: einzeln });
    pruefe('Einzelne Datei löschen: Zeile und Datei weg', weg.ok === true && (await zahl(`public.medien_objekte where pfad='${einzeln}'`)) === 0 && !(await beiBunny(einzeln)), JSON.stringify(weg));
    const r = await loeschen(A);
    pruefe('A gelöscht', r.ok === true && (await zahl(`auth.users where id='${A.id}'`)) === 0, JSON.stringify(r));
    pruefe('Aufträge und Zeilen abgearbeitet', await warte(async () => (await zahl(`public.medien_loeschauftraege where pfad like '%${A.id}%'`)) === 0, 90) && (await zahl(`public.medien_objekte where pfad like '%${A.id}%'`)) === 0);
    pruefe('Im Bunny-Speicher weg', !(await Promise.all(pfade.map(beiBunny))).some(Boolean));
    pruefe('Im Supabase-Speicher weg', (await zahl(`storage.objects where bucket_id='media' and name like '%${A.id}%'`)) === 0);
    pruefe('B unberührt: Konto, Zeile und Datei da', (await zahl(`auth.users where id='${B.id}'`)) === 1 && (await zahl(`public.medien_objekte where pfad='${fremd}' and geloescht_am is null`)) === 1 && await beiBunny(fremd));
    pruefe('B löscht sich ebenso', (await loeschen(B)).ok && await warte(async () => (await zahl(`public.medien_loeschauftraege where pfad like '%${B.id}%'`)) === 0, 90) && !(await beiBunny(fremd)));
  } catch (e) { pruefe('Lauf: ' + e.message, false); }
  for (const k of konten) if (await zahl(`auth.users where id='${k.id}'`)) console.log('REST, bitte von Hand:', k.id);
  console.log(`${gut}/${alle}`); process.exit(gut === alle ? 0 : 1);
})();
