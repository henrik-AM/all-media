#!/usr/bin/env node
/**
 * Konto löschen von Anfang bis Ende (Schema 177, Fund A10) — nur LOKALE Supabase.
 *
 * Echt: Anmeldung, Zwei-Faktor, Datenbank, Supabase-Speicher, Express-Server
 * und gemeinsam/konto-loeschen.js. Nachgebaut: nur der Bunny-Speicher, damit
 * sich ein Ausfall stellen lässt. Zwei Wegwerfkonten; am Ende wird aufgeräumt.
 * Teil 5: Uploads über einen eigenen Serverprozess, der mitten im Hochladen
 * abgeschossen wird (vorgemerkte Uploads).
 *
 * Nicht neben einem anderen lokalen Website-Server: Der holt dieselben Aufträge ab.
 *
 * Start: OHNE_SERVER=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/_loeschauftraege.js
 */
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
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
  // Bunny-Nachbau: kennt PUT und DELETE, kann ausfallen und nach einem PUT den Server abschießen.
  const bunny = { dateien: new Set(), status: 200, aufrufe: [], nachPut: null, vorDelete: null };
  const nachbau = http.createServer((req, res) => {
    const pfad = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/pruef\//, '');
    bunny.aufrufe.push(`${req.method} ${pfad}`);
    if (bunny.status !== 200) return res.writeHead(bunny.status).end();
    if (req.method === 'PUT') {
      return req.resume().on('end', async () => {
        bunny.dateien.add(pfad);
        if (bunny.nachPut) await bunny.nachPut(pfad);
        if (!res.destroyed) res.writeHead(201).end();
      });
    }
    Promise.resolve(bunny.vorDelete?.(pfad)).then(() => res.writeHead(bunny.dateien.delete(pfad) ? 200 : 404).end());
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
  const kinder = [];
  const JPEG = Buffer.concat([Buffer.from([255, 216, 255, 224, 0, 16]), Buffer.from('JFIF\0'), Buffer.alloc(64), Buffer.from([255, 217])]);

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

    console.log('\n5. Vorgemerkte Uploads');
    const token = (await B.client.auth.getSession()).data.session.access_token;
    const kind = async () => {
      const k = spawn(process.execPath, ['-e', "const s=require('./server/app').listen(0,'127.0.0.1',()=>console.log('PORT '+s.address().port))"],
        { cwd: path.join(__dirname, '../../web'), env: { ...process.env, MEDIEN_ANBIETER: 'bunny' }, stdio: ['ignore', 'pipe', 'inherit'] });
      kinder.push(k);
      const port = await new Promise((ok, nein) => { k.stdout.on('data', (d) => { const m = String(d).match(/PORT (\d+)/); if (m) ok(m[1]); }); k.on('exit', () => nein(new Error('Serverprozess endete vor dem Start'))); });
      return { k, hoch: () => fetch(`http://127.0.0.1:${port}/api/hochladen/datei?ordner=posts`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: JPEG }).then((x) => x.json()).catch((e) => ({ ok: false, abbruch: e.message })),
        weg: (pfad) => fetch(`http://127.0.0.1:${port}/api/medien/loeschen`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad }) }).then((x) => x.json()) };
    };
    const neue = () => [...bunny.dateien].filter((x) => x.includes(B.id) && x !== fremd);
    const altern = () => sql(`with x as (update public.medien_loeschauftraege set hochladen_bis=now()-interval '1 second' where pfad like '%${B.id}%' and hochladen_bis is not null returning 1) select count(*)::int n from x`);
    let vorPut = null;
    // Der Aufräumlauf kommt, während die Antwort auf den Upload noch aussteht.
    bunny.nachPut = async () => { vorPut = [await offen(B.id), await zeilen(B.id)]; await Auftraege.aufraeumen(); vorPut.push(await offen(B.id), neue().length); };
    const s1 = await kind();
    const gut = await s1.hoch();
    pruefe('Upload gelingt; beim Eintreffen der Datei war sie schon vorgemerkt', gut.ok === true && vorPut?.slice(0, 2).join() === '1,1', JSON.stringify([gut.ok, gut.error, vorPut]));
    pruefe('Der Aufräumlauf lässt den laufenden Upload in Ruhe', vorPut?.slice(2).join() === '1,1' && neue().length === 1, String(vorPut));
    pruefe('Danach: Zeile da, Vormerkung weg', (await zeilen(B.id)) === 2 && (await offen(B.id)) === 0);
    const [behalten] = neue();
    bunny.nachPut = async () => { s1.k.kill('SIGKILL'); await new Promise((ok) => s1.k.once('exit', ok)); };
    const tot = await s1.hoch();
    const [verwaist] = neue().filter((x) => x !== behalten);
    pruefe('Server endet nach dem Upload: Datei liegt da, ohne Zeile, aber vorgemerkt', !tot.ok && !!verwaist && (await zeilen(B.id)) === 2 && (await offen(B.id)) === 1, tot.abbruch);
    bunny.nachPut = null;
    await Auftraege.aufraeumen();
    pruefe('Vor Ablauf der Stunde bleibt auch die verwaiste Datei', bunny.dateien.has(verwaist) && (await offen(B.id)) === 1);
    await altern(); await Auftraege.aufraeumen();
    pruefe('Nach Ablauf: verwaiste Datei weg, Auftrag erledigt', !bunny.dateien.has(verwaist) && (await offen(B.id)) === 0);
    pruefe('Der gelungene Upload und die ältere Datei bleiben', bunny.dateien.has(behalten) && bunny.dateien.has(fremd) && (await zeilen(B.id)) === 2);
    const s2 = await kind();
    bunny.status = 500; const vorher = await offen(B.id); const nein = await s2.hoch(); bunny.status = 200;
    pruefe('Bunny lehnt ab: Fehler gemeldet, keine Zeile', !nein.ok && !!nein.error && (await zeilen(B.id)) === 2 && (await offen(B.id)) === vorher + 1, nein.error);
    await altern(); await Auftraege.aufraeumen();
    pruefe('… die Vormerkung löst sich danach auf', (await offen(B.id)) === 0);

    console.log('\n6. Einzelne Datei löschen, Melden während der Kontolöschung');
    const weg = (pfad) => s2.weg(pfad);
    const marke = async () => (await sql(`select geloescht_am is not null as m from public.medien_objekte where pfad='${behalten}'`))[0]?.m;
    bunny.status = 500; const klemmt = await weg(behalten); bunny.status = 200;
    pruefe('Bunny lehnt das Löschen ab: Fehler, Datei bleibt sichtbar', !klemmt.ok && (await marke()) === false, klemmt.error);
    let beimLoeschen = null;
    bunny.vorDelete = async () => { beimLoeschen = await marke(); };
    const einzeln = await weg(behalten); bunny.vorDelete = null;
    pruefe('Beim Löschen ist die Datei schon gesperrt, danach samt Zeile weg', einzeln.ok === true && beimLoeschen === true && !bunny.dateien.has(behalten) && (await marke()) === undefined, JSON.stringify([einzeln, beimLoeschen]));
    const D = await konto('d');
    const beitrag = (await sql(`insert into public.posts(user_id,kind,description) values('${D.id}','post','Probe') returning id`))[0].id;
    // Reihenfolge der Kontolöschung nachgestellt: erst das Profil, zwei Sekunden später der Beitrag.
    const loeschung = sql(`begin; select 1 from public.profiles where id='${D.id}' for update; select pg_sleep(2); delete from public.posts where id='${beitrag}'; commit; select 1 as ok`).then(() => 'ok', (e) => e.message);
    await new Promise((ok) => setTimeout(ok, 700));
    const meldung = await B.client.rpc('inhalt_melden', { p_art: 'post', p_ziel: beitrag, p_kategorie: 'hass', p_begruendung: 'Probe Begründung', p_gutglaeubig: true });
    const beides = [await loeschung, meldung.error?.message || meldung.data];
    pruefe('Melden und Kontolöschung blockieren sich nicht', beides[0] === 'ok' && !meldung.error && meldung.data?.ok === true && (await sql(`select count(*)::int n from public.posts where id='${beitrag}'`))[0].n === 0, JSON.stringify(beides));
    await sql(`delete from public.reports where target_id='${beitrag}' returning id`);

    let neueDatei = null;
    bunny.nachPut = async (pfad) => { neueDatei = pfad; await B.client.rpc('konto_loeschen', { p_bestaetigung: 'LOESCHEN' }); };
    const ohneKonto = await s2.hoch(); bunny.nachPut = null;
    pruefe('Konto während des Uploads gelöscht: abgelehnt, Datei sofort weg', !ohneKonto.ok && !!neueDatei && !bunny.dateien.has(neueDatei) &&
      (await sql(`select count(*)::int n from public.medien_objekte where pfad='${neueDatei}'`))[0].n === 0 && (await sql(`select count(*)::int n from public.profiles where id='${B.id}'`))[0].n === 0, ohneKonto.error);
  } finally {
    kinder.forEach((k) => k.kill('SIGKILL'));
    for (const id of konten) await W.weg(sql, id).catch((e) => { fehler++; console.error('Rest:', id, e.message); });
    server.close(); nachbau.close();
  }
  console.log(`\n${anzahl - fehler}/${anzahl} bestanden.`);
  process.exit(fehler ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
