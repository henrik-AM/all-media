#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 10 im Browser, lokale Supabase, zwei Konten:
 * Profilbild-Seite, Sichtbarkeit sofort/gespeichert/wirksam, Lesebestätigung, Messenger-
 * Einstellungen auf der Profilseite. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-m23-10
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const Testpaar = require('./_testpaar');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
// ROLLE=tausch: die Konten tauschen, damit „sofort“ und „wirksam“ gleichzeitig laufen können.
const [ER, SIE] = process.env.ROLLE === 'tausch' ? [KONTO.partner, KONTO.pruef] : [KONTO.pruef, KONTO.partner];
const ICH = ER.id;
const DU = SIE.id;
const sichtbar = (l) => l.isVisible().catch(() => false);
const bis = (f, ms) => warteAuf(f, ms);
const stufeDb = async (b) => (await sql(`select stufe from visibility_settings where user_id='${ICH}' and bereich='${b}'`))[0]?.stufe ?? null;
const listeDb = async (b, l) => (await sql(`select count(*)::int n from visibility_exceptions where user_id='${ICH}' and bereich='${b}' and liste='${l}' and target_id='${DU}'`))[0].n;
const wertDb = async (k) => (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='${k}'`))[0]?.wert ?? null;
// Zwei getrennte Aufräumer: die Gruppen laufen gleichzeitig in eigenen Prozessen.
const sauberLesen = () => sql(`delete from user_settings where user_id='${ICH}' and schluessel='lesebestaetigung' returning user_id`);
const sauber = async () => {
  await sql(`delete from visibility_settings where user_id='${ICH}' returning user_id`);
  await sql(`delete from visibility_exceptions where user_id='${ICH}' returning user_id`);
};
const oeffne = async (s, bereich, ansicht) => { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=${ansicht}`); await id(s, 'bereich-messenger').waitFor(); };
const zeile = (s, label) => id(s, 'einstellung-messenger-' + label);
const profil = async (s) => { await oeffne(s, 'messenger', 'profile'); await zeile(s, 'lesebestaetigung').waitFor(); };
/** Zeit vom Tippen bis zur Anzeige, im Browser gemessen (nicht über Playwright-Umwege). */
const tippzeit = (s, stufe) => s.evaluate(async (st) => {
  const ziel = [...document.querySelectorAll(`[data-testid="stufe-${st}"]`)].filter((e) => e.offsetParent !== null).pop();
  const t = performance.now(); ziel.click();
  while (ziel.getAttribute('aria-checked') !== 'true') { if (performance.now() - t > 5000) return 9999; await new Promise((r) => requestAnimationFrame(r)); }
  return Math.round(performance.now() - t);
}, stufe);
const bild = async (s, n) => { await s.waitForTimeout(700); await A.bilder(n); };
const start = async (g, wer = ER) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s, wer); return [ctx, s]; };

const GRUPPEN = {
  async profilbild(g) {
    const [ctx, s] = await start(g); await profil(s);
    await id(s, 'profil-name').waitFor(); await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-bio').waitFor();
    pruefe('10.1 Unter dem Bild steht nur „Profilbild bearbeiten“', (await sichtbar(id(s, 'profilbild-bearbeiten'))) && !(await sichtbar(id(s, 'profilbild-mediathek'))) && !(await sichtbar(id(s, 'profilbild-kamera'))));
    await bild(s, `m23-10-blatt-${g}`);
    await id(s, 'formular-bio').fill('Getippt, nicht gespeichert');
    await id(s, 'profilbild-bearbeiten').click(); await id(s, 'profilbild-seite').waitFor();
    const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'profilbild-mediathek').click()]);
    await wahl.setFiles({ name: 'm23.png', mimeType: 'image/png', buffer: A.BILD });
    const url = async () => (await sql(`select avatar_url from profiles where id='${ICH}'`))[0].avatar_url;
    pruefe('10.1 Neues Bild wählen speichert', !!(await bis(async () => /avatars\//.test((await url()) || ''))));
    pruefe('10.1 Meldung steht auf der Seite', !!(await bis(() => sichtbar(text(s, 'Profilbild gespeichert')))));
    await id(s, 'profilbild-entfernen').waitFor(); await bild(s, `m23-10-bildseite-${g}`);
    await id(s, 'profilbild-entfernen').click();
    pruefe('10.1 Entfernen wirkt', !!(await bis(async () => (await url()) === null)));
    pruefe('10.1 „Foto aufnehmen“ ist da', await sichtbar(id(s, 'profilbild-kamera')));
    await id(s, 'profilbild-zurueck').click(); await id(s, 'formular-bio').waitFor();
    pruefe('10.1 Zurück: Blatt offen, Getipptes erhalten', (await id(s, 'formular-bio').inputValue()) === 'Getippt, nicht gespeichert');
    await id(s, 'profilbild-bearbeiten').click(); await id(s, 'profilbild-seite').waitFor(); await s.goBack();
    pruefe('10.1 Ebenso mit dem Zurück des Browsers', !!(await bis(async () => (await sichtbar(id(s, 'formular-bio'))) && (await id(s, 'formular-bio').inputValue()) === 'Getippt, nicht gespeichert')));
    // Codex R2: Vor und wieder Zurück behält auch das zuletzt Getippte.
    await id(s, 'formular-bio').fill('Zweiter Entwurf'); await s.waitForTimeout(600);
    await s.goForward(); await id(s, 'profilbild-seite').waitFor(); await s.waitForTimeout(600); await s.goBack();
    pruefe('10.1 Zurück, vor, zurück: Entwurf erhalten', !!(await bis(async () => (await sichtbar(id(s, 'formular-bio'))) && (await id(s, 'formular-bio').inputValue()) === 'Zweiter Entwurf')));
    await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(600); await s.goForward(); await id(s, 'profilbild-seite').waitFor(); await s.waitForTimeout(600); await s.goBack(); await s.waitForTimeout(800);
    pruefe('10.1 Bewusst geschlossen: Blatt und Entwurf kommen nicht wieder', !(await sichtbar(id(s, 'formular-bio'))));
    // Codex R3: im Verlauf an den Eintrag vor dem Profil springen → dort geht kein Blatt auf.
    await A.bereich(s, 'messenger', 'chats'); await s.waitForTimeout(500); await id(s, 'ansicht-profile').click(); await s.waitForTimeout(500);
    await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-bio').fill('Sprung'); await id(s, 'profilbild-bearbeiten').click(); await id(s, 'profilbild-seite').waitFor(); await s.waitForTimeout(500);
    await s.evaluate(() => history.go(-2)); await id(s, 'suche-feld').waitFor(); await s.waitForTimeout(800);
    pruefe('10.1 Sprung zur Chatliste öffnet kein Blatt', !(await sichtbar(id(s, 'formular-bio')))); await id(s, 'ansicht-profile').click();
    await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-bio').waitFor(); pruefe('10.1 Neu geöffnet zeigt den gespeicherten Stand', (await id(s, 'formular-bio').inputValue()) !== 'Zweiter Entwurf');
    await id(s, 'profil-weitere-einstellungen').click(); await id(s, 'profilseite').waitFor();
    const mass = await id(s, 'profilseite-zurueck').boundingBox();
    pruefe('10.2 Zurück-Pfeil mindestens 44 × 44', mass.width >= 44 && mass.height >= 44, JSON.stringify(mass));
    await bild(s, `m23-10-profilseite-${g}`);
    await id(s, 'profilseite-bild').click(); await id(s, 'profilbild-seite').waitFor(); await id(s, 'profilbild-zurueck').click();
    pruefe('10.1 Von der großen Seite hin und zurück', !!(await bis(() => sichtbar(id(s, 'profilseite')))));
    for (const f of ['name', 'benutzername', 'pronomen', 'bio', 'links']) {
      await id(s, 'profilseite-' + f).click(); await id(s, 'profilseite-feld-' + f).waitFor();
      const [l, m, r] = await Promise.all([id(s, 'profilseite-abbrechen').boundingBox(), s.getByRole('heading').filter({ visible: true }).last().boundingBox(), id(s, 'profilseite-fertig').boundingBox()]);
      const breite = s.viewportSize().width; const mitte = m.x + m.width / 2;
      const rahmen = await id(s, 'profilseite-feld-' + f).boundingBox();
      pruefe(`10.3 ${f}: Titel mittig, Knöpfe 44 hoch`, Math.abs(mitte - (rahmen.x + rahmen.width / 2)) <= 2 && l.height >= 44 && r.height >= 44, `${mitte} von ${breite}`);
      await bild(s, `m23-10-feld-${f}-${g}`); await id(s, 'profilseite-abbrechen').click(); await id(s, 'profilseite').waitFor();
    }
    return ctx;
  },

  async sofort(g) {
    await sauber(); await Testpaar.testpaarSichern();
    const [ctx, s] = await start(g); await profil(s);
    const langsam = async (r) => { if (r.request().method() === 'GET') return r.fallback(); await new Promise((x) => setTimeout(x, 3000)); return r.fallback(); };
    const kaputt = (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"kaputt"}' }));
    const VS = /rest\/v1\/visibility_settings/;
    try {
      for (const [label, bereich] of [['Standort-Sichtbarkeit', 'standort'], ['Story-Sichtbarkeit', 'story'], ['Zuletzt online', 'onlinestatus'], ['Profilbild sichtbar für', 'profilbild_messenger'], ['Info sichtbar für', 'info_messenger']]) {
        await s.route(VS, langsam);
        await zeile(s, label).click(); await id(s, 'stufe-niemand').waitFor();
        const ms = await tippzeit(s, 'niemand');
        pruefe(`10.5/10.7/10.9 ${label}: Anzeige unter 200 ms trotz 3 s Datenbank`, ms < 200, ms + ' ms'); console.log(`       ${ms} ms`);
        pruefe(`${label}: da noch nicht gespeichert (Messung echt)`, (await stufeDb(bereich)) === null);
        await id(s, 'blatt-zurueck').click();
        pruefe(`${label}: Zeile zeigt sofort „Niemand“`, !!(await bis(async () => /Niemand/.test(await zeile(s, label).innerText()), 1000)));
        pruefe(`${label}: danach gespeichert`, !!(await bis(async () => (await stufeDb(bereich)) === 'niemand')));
        await s.unroute(VS, langsam);
      }
      await profil(s);
      pruefe('10.5/10.7 nach Neustart noch da', !!(await bis(async () => /Niemand/.test(await zeile(s, 'Standort-Sichtbarkeit').innerText()) && /Niemand/.test(await zeile(s, 'Story-Sichtbarkeit').innerText()))));

      // Fehler: zurück auf den bestätigten Stand, Meldung im Blatt.
      await s.route(VS, kaputt);
      await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-alle').click();
      pruefe('10.5 Fehler: Meldung im Blatt', !!(await bis(() => sichtbar(id(s, 'sicht-fehler')))));
      pruefe('10.5 Fehler: Auswahl springt zurück', (await id(s, 'stufe-niemand').getAttribute('aria-checked')) === 'true' && (await stufeDb('standort')) === 'niemand');
      await bild(s, `m23-10-fehler-${g}`);
      await s.unroute(VS, kaputt);

      // Codex R1: nur der erste von zwei Schreibzugriffen scheitert → keine Meldung für die überholte Wahl.
      let erster = true;
      const einmal = async (r) => { if (r.request().method() === 'GET' || !erster) return r.fallback(); erster = false; await new Promise((x) => setTimeout(x, 800)); return kaputt(r); };
      await s.route(VS, einmal); await tippzeit(s, 'alle'); await tippzeit(s, 'alle_bis_auf');
      await bis(async () => (await stufeDb('standort')) === 'alle_bis_auf'); await s.waitForTimeout(400);
      pruefe('Überholte Wahl scheitert: keine Fehlermeldung, letzte gespeichert', !erster && (await stufeDb('standort')) === 'alle_bis_auf' && !(await sichtbar(id(s, 'sicht-fehler'))));
      await s.unroute(VS, einmal);
      // Codex R2: dasselbe, wenn das Blatt dazwischen zu und wieder auf geht.
      erster = true; await s.route(VS, einmal); await tippzeit(s, 'alle'); await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(300);
      await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-niemand').waitFor(); await tippzeit(s, 'niemand');
      const gemeldet = await bis(() => sichtbar(text(s, 'Das ließ sich nicht speichern', false)), 2500);
      pruefe('Überholte Wahl nach Schließen und Öffnen: keine Meldung', !erster && !gemeldet && (await stufeDb('standort')) === 'niemand'); await s.unroute(VS, einmal);

      // Codex R1: Stufen nicht lesbar → der bisherige Stand bleibt, statt still „Alle“ zu zeigen.
      let gescheitert = 0;
      const unlesbar = (r) => { if (r.request().method() !== 'GET') return r.fallback(); gescheitert++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"kaputt"}' }); };
      await s.route(VS, unlesbar); await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(500);
      // „Privates Profil“ lädt nach dem Speichern alles neu.
      const [{ privat }] = await sql(`select privat from profiles where id='${ICH}'`);
      await text(s, 'Einstellungen').click(); const privatZeile = id(s, 'einstellung-videos-videoPrivate'); await privatZeile.scrollIntoViewIfNeeded(); const box = await privatZeile.boundingBox();
      await privatZeile.click({ position: { x: box.width - 40, y: box.height / 2 } }); // die Mitte trifft auf dem Handy das Info-Zeichen
      await bis(async () => gescheitert >= 2); await s.waitForTimeout(2500);
      pruefe('Stufen nicht lesbar: Anzeige bleibt beim gespeicherten Stand', gescheitert >= 2 && /Niemand/.test(await zeile(s, 'Story-Sichtbarkeit').innerText()), `${gescheitert} gescheiterte Abrufe`);
      await s.unroute(VS, unlesbar); await sql(`update profiles set privat=${privat} where id='${ICH}' returning id`);
      await A.bereich(s, 'messenger', 'profile'); await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-alle').waitFor();

      // Codex R2: beim Neustart nicht lesbar → nichts behaupten; das Öffnen des Blatts holt es nach.
      const VE = /rest\/v1\/visibility_exceptions/; await id(s, 'blatt-zurueck').click(); await s.route(VE, unlesbar); await profil(s);
      pruefe('Neustart, Stufen nicht lesbar: „Nicht geladen“ statt „Alle“', !!(await bis(async () => /Nicht geladen/.test(await zeile(s, 'Story-Sichtbarkeit').innerText()))));
      await s.unroute(VE, unlesbar); await zeile(s, 'Story-Sichtbarkeit').click();
      pruefe('Blatt öffnen lädt nach und zeigt die gespeicherte Stufe', !!(await bis(async () => (await id(s, 'stufe-niemand').getAttribute('aria-checked')) === 'true')));
      await id(s, 'blatt-zurueck').click(); await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-alle').waitFor();

      // Codex R3: Ausnahmen nicht lesbar und eine Listenstufe gewählt → keine leere Liste behaupten.
      await s.route(VE, unlesbar); await profil(s); await bis(async () => /Nicht geladen/.test(await zeile(s, 'Story-Sichtbarkeit').innerText()));
      await zeile(s, 'Story-Sichtbarkeit').click(); await id(s, 'stufe-niemand_bis_auf').waitFor(); await tippzeit(s, 'niemand_bis_auf');
      pruefe('Liste nicht lesbar: steht so im Blatt', !!(await bis(() => sichtbar(id(s, 'sicht-liste-fehlt')))));
      await bis(async () => (await stufeDb('story')) === 'niemand_bis_auf'); await tippzeit(s, 'niemand'); await bis(async () => (await stufeDb('story')) === 'niemand');
      await s.unroute(VE, unlesbar); await profil(s); await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-alle').waitFor();

      // Schnell hintereinander: die letzte Wahl gilt, auch bei der Personenliste.
      await tippzeit(s, 'alle'); await tippzeit(s, 'niemand'); await tippzeit(s, 'alle_bis_auf'); await tippzeit(s, 'niemand_bis_auf');
      pruefe('Vier schnelle Wechsel: der letzte steht', !!(await bis(async () => (await stufeDb('standort')) === 'niemand_bis_auf')));
      const person = id(s, 'sicht-person-' + DU); await person.waitFor();
      for (let i = 0; i < 3; i++) await person.click();
      await s.waitForTimeout(2500);
      pruefe('Drei schnelle Tipps auf eine Person: eingetragen, Anzeige gleich', (await listeDb('standort', 'erlaubt')) === 1 && /1 Person/.test(await id(s, 'sicht-zusammenfassung').innerText()));
      await bild(s, `m23-10-ausnahme-${g}`);
      await id(s, 'blatt-zurueck').click();

      // Ein Laden, das vor dem Speichern begann, darf die neue Wahl nicht zurückdrehen.
      let gehalten = false; let los; const tor = new Promise((x) => { los = x; });
      const halt = async (r) => { if (r.request().method() !== 'GET' || gehalten) return r.fallback(); gehalten = true; const a = await r.fetch(); await tor; return r.fulfill({ response: a }); };
      await s.route(VS, halt); await s.goto(`${BASIS}/?bereich=messenger&ansicht=profile`);
      const geladen = await bis(async () => gehalten, 8000); await id(s, 'bereich-messenger').waitFor();
      await zeile(s, 'Standort-Sichtbarkeit').click(); await id(s, 'stufe-alle').waitFor(); await tippzeit(s, 'alle');
      await bis(async () => (await stufeDb('standort')) === 'alle'); await s.waitForTimeout(500);
      pruefe('Vor dem ersten Laden gewählt: bleibt nach dem Speichern stehen', (await id(s, 'stufe-alle').getAttribute('aria-checked')) === 'true'); los(); await s.waitForTimeout(3000);
      pruefe('Spät eintreffendes altes Laden überschreibt nichts', geladen && (await id(s, 'stufe-alle').getAttribute('aria-checked')) === 'true', `gehalten ${geladen}, Auswahl ${await id(s, 'sicht-zusammenfassung').innerText()}, Datenbank ${await stufeDb('standort')}`);
    } finally { await sauber(); }
    return ctx;
  },

  async wirksam(g) {
    await sauber(); await Testpaar.testpaarSichern();
    const wort = randomUUID().slice(0, 8); const hatte = await sql(`select user_id from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}')`);
    // Schema 186: ausgedachter Ort, und beide müssen sich als Kontakt haben.
    await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`);
    await sql(`insert into intern.karten_standorte(user_id,genau,lat,lng,geaendert) values('${ICH}',true,50.5,9.5,now()) on conflict (user_id) do update set lat=50.5,lng=9.5,geaendert=now() returning user_id`);
    const [m] = await sql(`insert into stories(user_id,caption,in_messenger,in_videos) values('${ICH}','M ${wort}',true,false) returning id`);
    const [v] = await sql(`insert into stories(user_id,caption,in_messenger,in_videos) values('${ICH}','V ${wort}',false,true) returning id`);
    const [ctx, s] = await start(g); const zwei = await A.fenster(g); const p = await zwei.newPage(); await A.anmelden(p, SIE);
    // Vier Fenster desselben Zweitkontos sehen gleichzeitig nach.
    const [p2, p3, p4, p5] = await Promise.all([1, 2, 3, 4].map(() => zwei.newPage()));
    const setze = async (label, bereich, stufe) => {
      await profil(s); await zeile(s, label).click(); await id(s, 'stufe-' + stufe).click();
      await bis(async () => (await stufeDb(bereich)) === stufe);
      if (/bis_auf/.test(stufe)) { const l = stufe === 'alle_bis_auf' ? 'gesperrt' : 'erlaubt'; if (!(await listeDb(bereich, l))) { await id(s, 'sicht-person-' + DU).click(); await bis(async () => (await listeDb(bereich, l)) === 1); } }
    };
    const siehtOrt = async () => { await oeffne(p, 'messenger', 'friendmap'); await id(p, 'friendmap-liste').waitFor(); await p.waitForTimeout(2500); return sichtbar(id(p, 'friendmap-liste').getByText(/^(gerade eben|vor \d+ Min\.)$/).first()); };
    /** Story-Link: zeigt den Betrachter oder die Meldung „nicht verfügbar“. */
    const siehtStory = async (p, sid) => { await p.goto(`${BASIS}/story/${sid}`); return bis(async () => (await sichtbar(id(p, 'story-betrachter'))) ? 'ja' : (await sichtbar(text(p, 'Diese Story ist nicht verfügbar.'))) ? 'nein' : null); };
    // Der Ring trägt die Kennung einer beliebigen Story des Kontos, darum alle eigenen.
    // Die Videos-Leiste zeigt nur, wem man folgt.
    const folgte = (await sql(`select 1 from follows where follower_id='${DU}' and followee_id='${ICH}'`)).length > 0;
    if (!folgte) await sql(`insert into follows(follower_id,followee_id) values('${DU}','${ICH}') returning follower_id`);
    const eigene = (await sql(`select id from stories where user_id='${ICH}' and expires_at>now()`)).map((x) => `[data-testid="story-${x.id}"]`).join(',');
    const ring = async (seite, bereich, ansicht) => { await oeffne(seite, bereich, ansicht); await seite.waitForTimeout(2500); return (await seite.locator(eigene).count()) > 0; };
    try {
      for (const [stufe, soll] of [['alle', true], ['niemand', false], ['niemand_bis_auf', true], ['alle_bis_auf', false]]) {
        await setze('Standort-Sichtbarkeit', 'standort', stufe); await setze('Story-Sichtbarkeit', 'story', stufe);
        const w = soll ? 'ja' : 'nein';
        const [ort, a, b, rm, rv] = await Promise.all([siehtOrt(), siehtStory(p2, m.id), siehtStory(p3, v.id), ring(p4, 'messenger', 'chats'), ring(p5, 'videos', 'home')]);
        pruefe(`10.6 Standort „${stufe}“: Zweitkonto sieht ihn ${w}`, ort === soll);
        if (stufe === 'alle') await bild(p, `m23-10-karte-${g}`);
        pruefe(`10.8 Story „${stufe}“: Messenger-Story ${w}, Videos-Story ${w}`, a === w && b === w, `${a}/${b}`);
        pruefe(`10.8 Storyleiste „${stufe}“: Messenger ${w}, Videos ${w}`, rm === soll && rv === soll, `${rm}/${rv}`);
      }
    } finally {
      if (!folgte) await sql(`delete from follows where follower_id='${DU}' and followee_id='${ICH}' returning follower_id`);
      await sql(`delete from stories where id in ('${m.id}','${v.id}') returning id`);
      await sql(`delete from intern.karten_standorte where user_id='${ICH}' returning user_id`);
      for (const [a, b] of [[ICH, DU], [DU, ICH]]) if (!hatte.some((k) => k.user_id === a)) await sql(`delete from contacts where user_id='${a}' and contact_id='${b}' returning user_id`);
      await sauber();
    }
    return ctx;
  },

  async gelesen(g) {
    await sauberLesen(); const chat = await Testpaar.testpaarSichern();
    const [ctx, s] = await start(g); const schalter = () => zeile(s, 'lesebestaetigung').getAttribute('aria-checked');
    const nachrichten = [];
    const lesen = async () => {
      const [n] = await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','M23 ${randomUUID().slice(0, 6)}') returning id`); nachrichten.push(n.id);
      await oeffne(s, 'messenger', 'chats'); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(3000);
      return (await sql(`select (read_at is not null)::int n from messages where id='${n.id}'`))[0].n;
    };
    try {
      await profil(s); pruefe('10.10 Vorgabe: an', (await schalter()) === 'true');
      pruefe('10.11 An: beim Gegenüber entsteht „gelesen“', (await lesen()) === 1);
      await profil(s); await zeile(s, 'lesebestaetigung').click();
      pruefe('10.10 Aus wird gespeichert', !!(await bis(async () => (await wertDb('lesebestaetigung')) === 'aus')));
      await text(s, 'Einstellungen').click(); await id(s, 'einstellung-allgemein-Geburtsdatum').waitFor({ state: 'attached' });
      pruefe('10.10/10.12 Einstellungen zeigen sofort denselben Stand', (await schalter()) === 'false');
      await zeile(s, 'lesebestaetigung').click(); await bis(async () => (await wertDb('lesebestaetigung')) === 'an');
      await A.bereich(s, 'messenger', 'profile'); pruefe('10.12 Und umgekehrt', (await schalter()) === 'true');
      await zeile(s, 'lesebestaetigung').click(); await bis(async () => (await wertDb('lesebestaetigung')) === 'aus');
      await profil(s); pruefe('10.10 Aus steht nach Neustart noch da', (await schalter()) === 'false');
      pruefe('10.11 Aus: es entsteht kein „gelesen“', (await lesen()) === 0);
      // Codex R1: „aus“ ist noch unterwegs, der Chat geht schon auf → trotzdem kein „gelesen“.
      const US = /rest\/v1\/user_settings/; let los; let tor;
      const halt = async (r) => { if (r.request().method() === 'GET') return r.fallback(); await tor; return r.fallback(); };
      // Die Nachricht entsteht vor dem Laden, damit der Chat oben in der Liste steht.
      const [n2] = await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','M23 schnell') returning id`); nachrichten.push(n2.id);
      await profil(s); await zeile(s, 'lesebestaetigung').click(); await bis(async () => (await wertDb('lesebestaetigung')) === 'an');
      tor = new Promise((x) => { los = x; }); await s.route(US, halt);
      await zeile(s, 'lesebestaetigung').click(); await A.bereich(s, 'messenger', 'chats'); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(1500);
      pruefe('Chat offen, „aus“ noch nicht gespeichert (Messung echt)', (await wertDb('lesebestaetigung')) === 'an');
      los(); await bis(async () => (await wertDb('lesebestaetigung')) === 'aus'); await s.waitForTimeout(1500);
      pruefe('10.11 Sofort nach dem Ausschalten geöffnet: kein „gelesen“', (await sql(`select (read_at is not null)::int n from messages where id='${n2.id}'`))[0].n === 0);
      // Codex R1: Schreiben hängt über 5 s, währenddessen lädt die App im Vordergrund neu.
      await s.unroute(US, halt); await profil(s); tor = new Promise((x) => { los = x; }); await s.route(US, halt);
      await zeile(s, 'lesebestaetigung').click(); await s.waitForTimeout(5500);
      const geholt = s.waitForResponse((r) => US.test(r.url()) && r.request().method() === 'GET', { timeout: 8000 }).then(() => true, () => false);
      await s.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
      const neu = await geholt; await s.waitForTimeout(500);
      pruefe('Neuladen bei hängendem Schreiben: Schalter bleibt „an“', neu && (await schalter()) === 'true', `geladen ${neu}`);
      los(); await bis(async () => (await wertDb('lesebestaetigung')) === 'an'); pruefe('… und gespeichert ist dasselbe', (await wertDb('lesebestaetigung')) === 'an' && (await schalter()) === 'true');
      await s.unroute(US, halt); await zeile(s, 'lesebestaetigung').click(); await bis(async () => (await wertDb('lesebestaetigung')) === 'aus');
      // Codex R2: „an“ unterwegs, Chat geöffnet, dann „aus“; nur das erste Schreiben kommt an.
      const [n3] = await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','M23 doppelt') returning id`); nachrichten.push(n3.id);
      await profil(s); const tore = []; const einzeln = async (r) => { if (r.request().method() === 'GET') return r.fallback(); await new Promise((x) => tore.push(x)); return r.fallback(); };
      await s.route(US, einzeln); await zeile(s, 'lesebestaetigung').click(); await A.bereich(s, 'messenger', 'chats'); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(800);
      await s.goBack(); await id(s, 'ansicht-profile').click(); await zeile(s, 'lesebestaetigung').click(); await bis(async () => tore.length === 1); tore[0]();
      await bis(async () => tore.length === 2); await s.waitForTimeout(1500); const mitte = await wertDb('lesebestaetigung');
      const ungelesen = async () => (await sql(`select (read_at is not null)::int n from messages where id='${n3.id}'`))[0].n === 0;
      const erst = await ungelesen(); tore[1](); await bis(async () => (await wertDb('lesebestaetigung')) === 'aus'); await s.waitForTimeout(1500);
      pruefe('10.11 An, Chat geöffnet, wieder aus: kein „gelesen“', mitte === 'an' && erst && (await ungelesen()), `${mitte} ${erst}`); await s.unroute(US, einzeln);
      // Codex R3: „an“ unterwegs, Chat auf und wieder zu; was danach kommt, hat niemand gesehen.
      const [n4] = await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','M23 davor') returning id`); nachrichten.push(n4.id);
      await profil(s); tor = new Promise((x) => { los = x; }); await s.route(US, halt); await zeile(s, 'lesebestaetigung').click();
      await A.bereich(s, 'messenger', 'chats'); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(800); await s.goBack(); await id(s, 'ansicht-profile').click(); await s.waitForTimeout(500);
      const [n5] = await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','M23 danach') returning id`); nachrichten.push(n5.id);
      los(); await bis(async () => (await wertDb('lesebestaetigung')) === 'an'); await s.waitForTimeout(2000);
      pruefe('10.11 Nach dem Schließen eingetroffen: bleibt ungelesen', (await sql(`select (read_at is not null)::int n from messages where id='${n5.id}'`))[0].n === 0);
      await s.unroute(US, halt); await zeile(s, 'lesebestaetigung').click(); await bis(async () => (await wertDb('lesebestaetigung')) === 'aus');
      await profil(s); for (let i = 0; i < 4; i++) await zeile(s, 'lesebestaetigung').click();
      await s.waitForTimeout(3000); pruefe('Viermal schnell umgelegt: Anzeige und Datenbank gleich', (await wertDb('lesebestaetigung')) === ((await schalter()) === 'true' ? 'an' : 'aus') && (await schalter()) === 'false');
    } finally { if (nachrichten.length) await sql(`delete from messages where id in (${nachrichten.map((n) => `'${n}'`)}) returning id`); await sauberLesen(); }
    return ctx;
  },

  async abschnitt(g) {
    const [ctx, s] = await start(g); await profil(s);
    const punkte = () => s.locator('[data-testid^="einstellung-messenger-"]').filter({ visible: true }).evaluateAll((e) => e.map((x) => x.dataset.testid));
    const hier = await punkte(); await bild(s, `m23-10-messengerprofil-${g}`);
    await text(s, 'Einstellungen').click(); await id(s, 'einstellung-allgemein-Geburtsdatum').waitFor({ state: 'attached' });
    const dort = await s.locator('[data-testid^="einstellung-messenger-"]').evaluateAll((e) => [...new Set(e.map((x) => x.dataset.testid))]);
    pruefe(`10.12 Profilseite hat alle ${dort.length} Punkte in gleicher Reihenfolge`, dort.length > 10 && JSON.stringify(hier) === JSON.stringify(dort), `${hier.length}/${dort.length}`);
    await profil(s);
    for (const p of hier.filter((x) => !x.endsWith('lesebestaetigung'))) {
      await id(s, p).click(); const auf = await bis(() => sichtbar(id(s, 'blatt-zurueck')), 4000);
      pruefe(`10.12 ${p.slice(22)} öffnet sein Blatt`, !!auf);
      if (auf) { await id(s, 'blatt-zurueck').click(); await bis(async () => !(await sichtbar(id(s, 'blatt-zurueck')))); }
    }
    pruefe('Danach noch auf der Profilseite', await sichtbar(text(s, '@videoprofil')));
    await zeile(s, 'Archivierte Chats').click(); await id(s, 'blatt-zurueck').waitFor();
    await s.waitForTimeout(400); // der Verlaufseintrag entsteht erst nach dem Zeichnen
    await s.goBack();
    pruefe('Zurück des Browsers schließt nur die Liste', !!(await bis(async () => !(await sichtbar(id(s, 'blatt-zurueck'))) && (await sichtbar(text(s, '@videoprofil'))))));
    // Codex R1: zurück und wieder vor zeigt dieselbe Liste (Messenger), nicht alle Bereiche.
    await zeile(s, 'Blockierte Kontakte').click(); await id(s, 'blatt-zurueck').waitFor(); await s.waitForTimeout(600);
    const vorher = await s.getByRole('dialog').innerText(); await s.goBack(); await bis(async () => !(await sichtbar(id(s, 'blatt-zurueck'))));
    await s.goForward(); await id(s, 'blatt-zurueck').waitFor(); await s.waitForTimeout(600);
    pruefe('Zurück und vor: dieselbe Liste „Blockierte Kontakte“', /Blockierte Kontakte/.test(vorher) && (await s.getByRole('dialog').innerText()) === vorher);
    // Nicht der Chat mit dem Zweitkonto: den öffnet zeitgleich die Gruppe „gelesen“.
    const eigene = `select m.chat_id from chat_members m join chats c on c.id=m.chat_id where m.user_id='${ICH}' and c.bereich='messenger' and not c.is_group and not exists (select 1 from chat_members x where x.chat_id=c.id and x.user_id='${DU}')`;
    const [c] = await sql(`${eigene} and m.is_archived limit 1`);
    const chat = (c ?? (await sql(`${eigene} order by m.chat_id limit 1`))[0]).chat_id;
    if (!c) await sql(`update chat_members set is_archived=true where user_id='${ICH}' and chat_id='${chat}' returning chat_id`);
    try {
      await profil(s); await zeile(s, 'Archivierte Chats').click(); await id(s, 'blatt-zurueck').waitFor();
      const name = (await sql(`select p.name n from chats c join chat_members x on x.chat_id=c.id and x.user_id<>'${ICH}' join profiles p on p.id=x.user_id where c.id='${chat}' limit 1`))[0].n;
      await s.getByRole('dialog').getByText(name, { exact: false }).first().click(); await id(s, 'chat-eingabe').waitFor();
      pruefe('Archivierter Chat öffnet sich aus dem Profil', true); await s.goBack();
      pruefe('… und zurück geht es auf die Profilseite', !!(await bis(() => sichtbar(zeile(s, 'Archivierte Chats')))) || (await sichtbar(id(s, 'blatt-zurueck'))));
    } finally { if (!c) await sql(`update chat_members set is_archived=false where user_id='${ICH}' and chat_id='${chat}' returning chat_id`); }
    return ctx;
  },
};
A.laufen(GRUPPEN);
