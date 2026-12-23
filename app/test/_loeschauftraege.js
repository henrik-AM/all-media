#!/usr/bin/env node
/**
 * Konto löschen von Anfang bis Ende (Schema 177, Fund A10) — nur LOKALE Supabase.
 *
 * Echt: Anmeldung, Zwei-Faktor, Datenbank, Supabase-Speicher, Express-Server
 * und gemeinsam/konto-loeschen.js. Nachgebaut: nur der Bunny-Speicher, damit
 * sich ein Ausfall stellen lässt. Zwei Wegwerfkonten; am Ende wird aufgeräumt.
 *
 * Nicht neben einem anderen lokalen Website-Server: Der holt dieselben Aufträge ab.
 *
 * Start: OHNE_SERVER=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/_loeschauftraege.js
 */
const http = require('node:http');
const W = require('./_wegwerfkonto');

const URL_DB = process.env.SUPABASE_URL || '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_DB)) {
  console.error('ABBRUCH: nur gegen die lokale Supabase (pruefen-lokal.sh)');
  process.exit(2);
}

let fehler = 0;
let anzahl = 0;
const pruefe = (name, wahr, zusatz = '') => {
  anzahl++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

async function sql(query) {
  const r = await fetch(`${process.env.SUPABASE_API_BASIS}/v1/projects/lokal/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SUPABASE_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 400));
  return j;
}

(async () => {
  // Bunny-Nachbau: kennt nur DELETE und kann ausfallen.
  const bunny = { dateien: new Set(), status: 200, aufrufe: [] };
  const nachbau = http.createServer((req, res) => {
    const pfad = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/pruef\//, '');
    bunny.aufrufe.push(`${req.method} ${pfad}`);
    if (bunny.status !== 200) return res.writeHead(bunny.status).end();
    res.writeHead(bunny.dateien.delete(pfad) ? 200 : 404).end();
  });
  await new Promise((ok) => nachbau.listen(0, '127.0.0.1', ok));
  const basis = `http://127.0.0.1:${nachbau.address().port}`;
  Object.assign(process.env, {
    BUNNY_STORAGE_ZONE: 'pruef', BUNNY_STORAGE_KEY: 'pruef', BUNNY_STORAGE_HOST: basis,
    BUNNY_PULL_HOST: basis, BUNNY_TOKEN_KEY: 'pruef', BUNNY_API_KEY: '',
  });

  const K = require('../../gemeinsam/konto-loeschen');
  const Auftraege = require('../../web/server/loeschauftraege');
  const app = require('../../web/server/app');
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const anstossen = () => fetch(`http://127.0.0.1:${server.address().port}/api/medien/aufraeumen`, { method: 'POST' });
  const dienst = W.dienst();
  const anmelden = (k) => W.neuerClient(process.env.SUPABASE_ANON_KEY).auth.signInWithPassword({ email: k.email, password: k.passwort });
  const konten = [];

  const konto = async (n) => { const k = await W.anlegen(sql, n); konten.push(k.id); return k; };
  const zeile = (pfad, wer, umgezogen) => sql(
    `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256,migriert_am) values('${pfad}','${wer}','image/jpeg',4,'${'a'.repeat(64)}',${umgezogen ? 'now()' : 'null'}) returning pfad`);
  const speichern = async (pfad, wer) => {
    const { error } = await dienst.storage.from('media').upload(pfad, Buffer.from([255, 216, 255, 224]), { contentType: 'image/jpeg' });
    if (error) throw error;
    await sql(`update storage.objects set owner='${wer}',owner_id='${wer}' where bucket_id='media' and name='${pfad}' returning name`);
  };
  const imSpeicher = async (wer) => Number((await sql(`select count(*) n from storage.objects where bucket_id='media' and name like '%${wer}%'`))[0].n);
  const offen = async (wer) => Number((await sql(`select count(*) n from public.medien_loeschauftraege where pfad like '%${wer}%'`))[0].n);
  const zeilen = async (wer) => Number((await sql(`select count(*) n from public.medien_objekte where pfad like '%${wer}%'`))[0].n);
  const warten = async (bis) => { for (let i = 0; i < 80 && !(await bis()); i++) await new Promise((ok) => setTimeout(ok, 200)); };

  try {
    const A = await konto('a');
    const B = await konto('b');
    const p = (wer, ordner, n) => `${ordner}/${wer}-${n}-aa.jpg`;
    const [neuA, altA, nurA, fremd] = [p(A.id, 'posts', 1), p(A.id, 'posts', 2), p(A.id, 'posts', 3), p(B.id, 'posts', 1)];
    // Umgezogene Zeilen verlangen ihr Original (bunny_objekt_vorgaben, Schema 116).
    await speichern(altA, A.id); await speichern(nurA, A.id);
    await zeile(neuA, A.id); await zeile(altA, A.id, true); await zeile(fremd, B.id);
    await speichern(fremd, A.id); // Kopie unter Bs Pfad (Gegenprüfung R1)
    [neuA, altA, fremd].forEach((x) => bunny.dateien.add(x));

    await W.fensterAbwarten();
    const geheim = await W.zweiFaktor(A, -1);

    console.log('\n1. Mit Zwei-Faktor, Bunny fällt aus');
    let abgemeldet = 0;
    const schritte = K.schritteFuer(A.client, A.email, async () => { abgemeldet++; await A.client.auth.signOut(); }, undefined, anstossen);
    let r = await K.ablauf(A.passwort, schritte);
    pruefe('ohne Code: gefragt, Sitzung bleibt aal2', r.grund === 'zwei_faktor' &&
      (await A.client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel === 'aal2', r.text);
    bunny.status = 500;
    r = await K.ablauf(A.passwort, schritte, W.totp(geheim));
    pruefe('mit Code: Konto gelöscht und abgemeldet', r.ok === true && abgemeldet === 1, JSON.stringify(r));
    const wieder = await anmelden(A);
    pruefe('Anmeldung geht nicht mehr', !!wieder.error, wieder.error?.message);
    pruefe('Profil weg', (await sql(`select count(*) n from public.profiles where id='${A.id}'`))[0].n == 0);
    await warten(async () => (await offen(A.id)) === 2);
    pruefe('Bunny-Ausfall: beide Bunny-Dateien bleiben vorgemerkt, die reine Supabase-Datei ist erledigt', (await offen(A.id)) === 2 && (await zeilen(A.id)) === 2, `offen ${await offen(A.id)}`);
    pruefe('Supabase-Originale sind weg', (await imSpeicher(A.id)) === 0);

    console.log('\n2. Bunny wieder da');
    bunny.status = 200;
    bunny.dateien.delete(altA); // schon weg → 404 zählt als erledigt
    await sql(`update public.medien_loeschauftraege set zuletzt=null where pfad like '%${A.id}%' returning pfad`);
    const antwort = await anstossen();
    pruefe('Anstoß ohne Anmeldung: 202, verrät nichts', antwort.status === 202 && (await antwort.text()) === '{"ok":true}');
    await warten(async () => (await offen(A.id)) === 0);
    pruefe('alles erledigt: keine Aufträge, keine Zeilen, keine Datei', (await offen(A.id)) === 0 && (await zeilen(A.id)) === 0 && ![...bunny.dateien].some((x) => x.includes(A.id)));

    console.log('\n3. Zweites Konto');
    pruefe('Datei, Zeile und Anmeldung unberührt', bunny.dateien.has(fremd) && (await zeilen(B.id)) === 1 &&
      !(await anmelden(B)).error);
    pruefe('As Kopie unter Bs Pfad ist weg, Bs Bunny-Datei nie angefasst', (await imSpeicher(B.id)) === 0 && !bunny.aufrufe.some((x) => x.includes(B.id)));
    pruefe('nie eine fremde Datei angefasst', !bunny.aufrufe.some((x) => x.includes(B.id)));

    const t0 = Date.now(); await Auftraege.aufraeumen(); const t1 = Date.now(); await Auftraege.aufraeumen();
    pruefe('Dauerklopfen: mindestens 5 s zwischen zwei Läufen', Date.now() - t1 >= 4900, `${t1 - t0} ms, ${Date.now() - t1} ms`);
    const schluessel = process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const ohne = [Auftraege.aufraeumen()]; await ohne[0]; process.env.SUPABASE_SERVICE_ROLE_KEY = schluessel;
    pruefe('ohne Dienstschlüssel bleibt kein Lauf hängen', Auftraege.aufraeumen() !== ohne[0]);

    console.log('\n4. Schutz der echten Dateien');
    pruefe('lokale Datenbank + echter Bunny-Speicher → gesperrt', Auftraege.bunnyErlaubt({ BUNNY_STORAGE_HOST: 'storage.bunnycdn.com' }) === false && Auftraege.bunnyErlaubt({}) === false);
  } finally {
    for (const id of konten) await W.weg(sql, id).catch((e) => { fehler++; console.error('Rest:', id, e.message); });
    server.close(); nachbau.close();
  }
  console.log(`\n${anzahl - fehler}/${anzahl} bestanden.`);
  process.exit(fehler ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
