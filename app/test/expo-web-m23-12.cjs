#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 12 im Browser, lokale Supabase, zwei Konten:
 * echte Standorte auf der Friend-Map. Alle Orte sind ausgedacht. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-standort
 */
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const ORT = { latitude: 50.12344, longitude: 9.45678 }, WEIT = { latitude: 50.31, longitude: 9.81 };
const erlaubt = (ort = ORT) => ({ geolocation: ort, permissions: ['geolocation'] });
const da = (l) => l.isVisible().catch(() => false);
const zeileDb = async () => (await sql(`select id, genau, lat, lng, bis, extract(epoch from bis - beginn)/60 minuten from intern.karten_standorte where user_id='${ICH}'`))[0];
const weg = () => sql(`delete from intern.karten_standorte where user_id in ('${ICH}','${DU}') returning user_id`);
const karte = (s) => s.getByTestId('karte-web').filter({ visible: true }).last();
const nadel = (s, name) => karte(s).locator('.karte-nadel').filter({ hasText: name });
const bild = async (s, n) => { await s.waitForTimeout(900); await A.bilder(n); };
const offen = async (ctx, konto) => { await A.karteOertlich(ctx); const s = await ctx.newPage(); await A.anmelden(s, konto); await A.bereich(s, 'messenger', 'friendmap'); await id(s, 'friendmap-liste').waitFor(); return s; };
const status = (s) => id(s, 'friendmap-status').innerText();
/** Zählt die Aufrufe einer Funktion. */
const zaehler = (s, name) => { const z = { n: 0 }; s.on('request', (r) => { if (r.url().endsWith('/rpc/' + name)) z.n++; }); return z; };

let vorher;
async function aufbau() {
  await weg();
  vorher = {
    kontakte: await sql(`select user_id, contact_id, status from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}')`),
    alter: (await sql(`select geburtsdatum::text g, eltern_id, status from konto_alter where user_id='${ICH}'`))[0],
    stufe: (await sql(`select stufe from visibility_settings where user_id='${ICH}' and bereich='standort'`))[0]?.stufe,
  };
  await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`);
  await sql(`delete from visibility_settings where user_id='${ICH}' and bereich='standort' returning user_id`);
}
async function abbau() {
  await weg();
  for (const [a, b] of [[ICH, DU], [DU, ICH]]) {
    const k = vorher.kontakte.find((x) => x.user_id === a);
    await sql(k ? `update contacts set status='${k.status}' where user_id='${a}' and contact_id='${b}' returning user_id` : `delete from contacts where user_id='${a}' and contact_id='${b}' returning user_id`);
  }
  const a = vorher.alter;
  if (a) await sql(`update konto_alter set geburtsdatum=${a.g ? `'${a.g}'` : 'null'}, eltern_id=${a.eltern_id ? `'${a.eltern_id}'` : 'null'}, status='${a.status}' where user_id='${ICH}' returning user_id`);
  if (vorher.stufe) await sql(`insert into visibility_settings(user_id,bereich,stufe) values('${ICH}','standort','${vorher.stufe}') on conflict (user_id,bereich) do update set stufe=excluded.stufe returning user_id`);
}
const mit = (lauf) => async (g) => { await aufbau(); try { return await lauf(g); } finally { await abbau(); } };

const GRUPPEN = {
  teilen: mit(async (g) => {
    // Ohne Berechtigung des Browsers.
    const zu = await A.fenster(g); const z = await offen(zu, KONTO.pruef);
    pruefe('12.4 Vorgabe aus', (await status(z)) === 'Aus. Niemand sieht deinen Standort.');
    pruefe('12.1 Ohne Freigabe Hinweis mit Knopf, keine eigene Nadel', !!(await warteAuf(() => da(id(z, 'friendmap-aus')))) && (await nadel(z, 'Du').count()) === 0);
    await bild(z, `m23-12-aus-${g}`);
    await id(z, 'friendmap-teilen').click(); await id(z, 'standort-teilen-start').waitFor();
    pruefe('12.4 Vorgewählt: ungefähr, eine Stunde', (await id(z, 'standort-ungefaehr').getAttribute('aria-checked')) === 'true' && (await id(z, 'standort-dauer-60').getAttribute('aria-checked')) === 'true');
    await bild(z, `m23-12-blatt-${g}`);
    await id(z, 'standort-teilen-start').click();
    pruefe('Berechtigung verweigert: Hinweis im Blatt, nichts gestartet', !!(await warteAuf(() => da(id(z, 'standort-teilen-fehler')))) && !(await zeileDb()));
    await zu.close();

    const ctx = await A.fenster(g, erlaubt()); const s = await offen(ctx, KONTO.pruef);
    const zwei = await A.fenster(g); const p = await offen(zwei, KONTO.partner);
    const schreibt = zaehler(s, 'karte_standort_schreiben');
    pruefe('12.5 Zweitkonto sieht vorher nichts', (await p.getByTestId(`friendmap-zeile-${ICH}`).count()) === 0);
    await id(s, 'friendmap-schalter').click(); await id(s, 'standort-teilen-start').click();
    pruefe('12.1 Eigene Nadel erscheint', !!(await warteAuf(async () => (await nadel(s, 'Du').count()) === 1, 25000)));
    const r = await zeileDb();
    pruefe('12.4 Ungefähr: gerundet gespeichert, eine Stunde', r && !r.genau && Number(r.lat) === 50.1 && Number(r.lng) === 9.45 && Math.round(r.minuten) === 60, JSON.stringify({ genau: r?.genau, minuten: r?.minuten }));
    pruefe('Status nennt Genauigkeit und Ende', /ngefähr.*bis/i.test(await status(s)), await status(s));
    await bild(s, `m23-12-teilt-${g}`);
    const zeile = p.getByTestId(`friendmap-zeile-${ICH}`);
    pruefe('12.2 Zweitkonto sieht ihn mit Alter', !!(await warteAuf(async () => /Ungefährer Ort · (gerade eben|vor \d+ Min\.)/.test(await zeile.innerText().catch(() => '')), 45000)));
    await zeile.click(); await bild(p, `m23-12-kontakt-${g}`);
    pruefe('12.8 Ein Ort, ein Schreibvorgang', schreibt.n === 1, String(schreibt.n));
    pruefe('Kein Ort im Gerätespeicher', !(await s.evaluate(() => /50\.1|9\.45/.test(JSON.stringify({ ...localStorage })))));

    // Nach dem Neuladen weiter an, ohne erneute Frage.
    await s.reload(); await A.angemeldet(s); await A.bereich(s, 'messenger', 'friendmap');
    pruefe('12.4 Nach Neustart weiter an', !!(await warteAuf(async () => /ngefähr/i.test(await status(s).catch(() => '')))));
    // Auf genau wechseln und bewegen.
    await id(s, 'friendmap-aendern').click(); await id(s, 'standort-genau').click(); await id(s, 'standort-dauer-480').click(); await id(s, 'standort-teilen-start').click();
    pruefe('12.4 Genau: vier Nachkommastellen, acht Stunden', !!(await warteAuf(async () => { const n = await zeileDb(); return n?.genau && Number(n.lat) === 50.1234 && Number(n.lng) === 9.4568 && Math.round(n.minuten) === 480; }, 25000)));
    await ctx.setGeolocation(WEIT);
    pruefe('12.1 Bewegung kommt an, auch außerhalb der Karte', await (async () => { await A.bereich(s, 'videos'); const ok = await warteAuf(async () => Number((await zeileDb())?.lat) === 50.31, 100000); await A.bereich(s, 'messenger', 'friendmap'); return !!ok; })());
    // Stufe „niemand“: Zweitkonto verliert ihn.
    await sql(`insert into visibility_settings(user_id,bereich,stufe) values('${ICH}','standort','niemand') on conflict (user_id,bereich) do update set stufe='niemand' returning user_id`);
    pruefe('12.5 Stufe „Niemand“ nimmt ihn beim Zweitkonto weg', !!(await warteAuf(async () => (await zeile.count()) === 0, 45000)));
    await sql(`delete from visibility_settings where user_id='${ICH}' and bereich='standort' returning user_id`);
    pruefe('… und „Alle“ bringt ihn zurück', !!(await warteAuf(async () => (await zeile.count()) > 0, 45000)));
    await id(s, 'friendmap-schalter').click();
    pruefe('12.4 Ausschalten löscht den Ort', !!(await warteAuf(async () => !(await zeileDb()))) && !!(await warteAuf(async () => (await nadel(s, 'Du').count()) === 0)));
    pruefe('… auch beim Zweitkonto', !!(await warteAuf(async () => (await zeile.count()) === 0, 45000)));
    return ctx;
  }),

  geraete: mit(async (g) => {
    const ctx = await A.fenster(g, erlaubt()); const s = await offen(ctx, KONTO.pruef);
    await id(s, 'friendmap-schalter').click(); await id(s, 'standort-teilen-start').click();
    await warteAuf(async () => (await zeileDb())?.lat != null, 25000);
    const anderes = await A.fenster(g, erlaubt(WEIT)); const w = await offen(anderes, KONTO.pruef); const schreibt = zaehler(w, 'karte_standort_schreiben');
    pruefe('Zweites Gerät sagt, dass ein anderes teilt', !!(await warteAuf(async () => /anderen Gerät/.test(await id(w, 'friendmap-ortung').innerText().catch(() => '')))));
    await w.waitForTimeout(3000);
    pruefe('… und schreibt keinen Ort', schreibt.n === 0 && Number((await zeileDb()).lat) === 50.1, String(schreibt.n));
    await bild(w, `m23-12-anderes-${g}`);
    await id(w, 'friendmap-schalter').click();
    pruefe('… kann aber beenden', !!(await warteAuf(async () => !(await zeileDb()))));
    await s.reload(); await A.angemeldet(s); await A.bereich(s, 'messenger', 'friendmap');
    pruefe('Erstes Gerät ist danach aus', !!(await warteAuf(async () => /^Aus\./.test(await status(s).catch(() => '')))));

    // Ablauf der Dauer ohne Zutun.
    await id(s, 'friendmap-schalter').click(); await id(s, 'standort-teilen-start').click();
    await warteAuf(async () => (await zeileDb())?.lat != null, 25000);
    await sql(`update intern.karten_standorte set bis = now() + interval '12 seconds' where user_id='${ICH}' returning user_id`);
    await s.reload(); await A.angemeldet(s); await A.bereich(s, 'messenger', 'friendmap');
    await warteAuf(async () => /ngefähr/i.test(await status(s).catch(() => ''))); await ctx.setOffline(true);
    pruefe('Nach Ablauf steht die Karte auch ohne Netz auf aus', !!(await warteAuf(async () => /^Aus\./.test(await status(s).catch(() => '')), 25000)) && (await nadel(s, 'Du').count()) === 0);
    await ctx.setOffline(false);
    // Ein anderes Gerät beginnt, während hier „Aus“ steht: beim Öffnen der Karte richtig.
    await weg(); await A.bereich(s, 'videos');
    await sql(`insert into intern.karten_standorte(user_id,genau,bis) values('${ICH}',false,now() + interval '1 hour') returning user_id`);
    await A.bereich(s, 'messenger', 'friendmap');
    pruefe('Auf anderem Gerät begonnen: beim Öffnen der Karte sichtbar', !!(await warteAuf(async () => /anderen Gerät/.test(await id(s, 'friendmap-ortung').innerText().catch(() => '')))));
    return ctx;
  }),

  minder: mit(async (g) => {
    await sql(`update konto_alter set geburtsdatum=current_date - interval '14 years', eltern_id='${DU}', status='frei' where user_id='${ICH}' returning user_id`);
    const ctx = await A.fenster(g, erlaubt()); const s = await offen(ctx, KONTO.pruef);
    await id(s, 'friendmap-schalter').click(); await id(s, 'standort-teilen-start').waitFor();
    pruefe('12.7 Unter 18 keine unbefristete Dauer', !(await da(id(s, 'standort-dauer-offen'))) && (await da(id(s, 'standort-dauer-1440'))));
    pruefe('Hinweis nennt das Elternkonto', await da(text(s, 'sieht es diese Einstellung', false)));
    await bild(s, `m23-12-minder-${g}`);
    await id(s, 'standort-dauer-1440').click(); await id(s, 'standort-teilen-start').click();
    await warteAuf(async () => (await zeileDb())?.lat != null, 25000);
    const zwei = await A.fenster(g); const p = await offen(zwei, KONTO.partner); await p.waitForTimeout(2500);
    pruefe('Elternteil sieht den Ort nicht, auch als Kontakt', (await p.getByTestId(`friendmap-zeile-${ICH}`).count()) === 0);
    const kinder = await p.evaluate(async ([url, key]) => {
      const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
      return (await fetch(url + '/rest/v1/rpc/meine_kinder', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' })).text();
    }, [A.SUPABASE, process.env.SUPABASE_ANON_KEY]);
    pruefe('Schnittstelle für Eltern: Einstellung ja, Ort nein', /"standort"/.test(kinder) && !/"(lat|lng)"/.test(kinder));
    await A.bereich(p, 'settings'); await text(p, 'Bildschirmzeit').click(); await text(p, 'Bildschirmzeit meiner Kinder').click();
    await p.waitForTimeout(1500); await p.getByRole('dialog').getByText((await sql(`select name from profiles where id='${ICH}'`))[0].name).last().click();
    const sagt = id(p, 'bz-kind-standort'); await sagt.waitFor(); await sagt.scrollIntoViewIfNeeded();
    pruefe('F1 Eltern lesen die Einstellung in der Bildschirmzeit des Kindes', /ngefähr/i.test(await sagt.innerText()) && !/50[.,]|9[.,]4/.test(await sagt.innerText()), await sagt.innerText());
    await bild(p, `m23-12-eltern-${g}`);
    // Abmelden beendet, was auf diesem Gerät begonnen wurde.
    await A.bereich(s, 'settings'); await id(s, 'einstellungen-abmelden').scrollIntoViewIfNeeded(); await id(s, 'einstellungen-abmelden').click();
    pruefe('Abmelden löscht den Ort', !!(await warteAuf(async () => !(await zeileDb()))));
    return ctx;
  }),
};
A.laufen(GRUPPEN);
