#!/usr/bin/env node
/**
 * OF Allein 15 im Browser, lokale Supabase, zwei Konten: Story nach dem Posten ändern,
 * Abstimmung im Livestream, gemeinsame Freunde unter Videos. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-of15        NUR=story|austragen|video|live|gleichzeitig|freunde, GROESSE=handy|desktop
 *
 * NICHT hier: Kamera, Hochladen und Android-Zurück (Geräte); Datenbankregeln im Einzelnen (_probe194.js).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { PLAETZE } = require('./_kontenpool');
const { id, idBeginn, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
// Der Dritte: Prüfkonto des übernächsten Platzes (1→3, 2→4), damit zwei Plätze sich nicht stören.
const FREUND = PLAETZE[((Number(process.env.AM_PLATZ || 1) + 1) % 4) + 1].pruefId;
const da = (l) => l.isVisible().catch(() => false);
const start = async (g, konto, pfad) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s, konto, pfad ? { pfad } : {}); return [ctx, s]; };
const bild = async (s, n) => { await s.waitForTimeout(400); await A.bilder(n); };
const zahl = async (q) => Number((await sql(q))[0].n);
const rpc = (s, name, werte) => s.evaluate(async ([url, key, n, w]) => {
  const jwt = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/rpc/${n}`, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: JSON.stringify(w) });
  return { status: r.status, daten: await r.json().catch(() => null) };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, name, werte]);
const videos = async (s) => { await s.goto(`${BASIS}/?bereich=videos&ansicht=home`); await A.angemeldet(s); };
const oeffnen = async (s, sid) => { await id(s, 'story-' + sid).click(); await id(s, 'story-betrachter').waitFor(); };
const menue = async (s) => { await s.getByLabel('Mehr', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'story-option-loeschen').waitFor(); };

const GRUPPEN = {
  async story(g) {
    const sid = randomUUID(), alt = randomUUID(), pfad = (x) => `stories/${ICH}-of15-${x}.png`;
    const lies = async (x = sid) => (await sql(`select overlays, bearbeitet_am, expires_at::text ablauf, media_url from stories where id='${x}'`))[0];
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`);
    const [{ name: du }] = await sql(`select name from profiles where id='${DU}'`);
    const glocke = () => zahl(`select count(*)::int n from notifications where user_id='${DU}' and target_id='${sid}' and art='mention'`);
    const karten = () => zahl(`select count(*)::int n from messages where reply_to_story='${sid}' and hinweis='story_markierung'`);
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      await sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
      for (const [x, min] of [[alt, 61], [sid, 1]]) {
        const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad(x)}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD });
        if (!r.ok) throw new Error(await r.text());
        await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${x}','${ICH}','${SUPABASE}/storage/v1/object/public/media/${pfad(x)}','image','',true,false,now()-interval '${min} minutes',now()+interval '20 hours') returning id`);
      }
      const vorher = await lies();
      const [ctx, s] = await start(g); await videos(s);
      await idBeginn(s, 'story-').and(s.locator(`[data-testid="story-${sid}"],[data-testid="story-${alt}"]`)).first().click(); await id(s, 'story-betrachter').waitFor();
      // Die Kachel beginnt mit der älteren (61 Minuten).
      await menue(s); pruefe('Nach einer Stunde: kein Punkt „Story bearbeiten“', !(await da(id(s, 'story-option-bearbeiten'))));
      await id(s, 'blatt-zurueck').click(); await id(s, 'story-weiter').click();
      await menue(s); pruefe('In der ersten Stunde: Punkt da', await da(id(s, 'story-option-bearbeiten'))); await bild(s, `of15-story-menue-${g}`);
      await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      pruefe('Editor ohne Zielwahl', !(await da(idBeginn(s, 'story-ziel-').first())));
      await s.getByLabel('Text hinzufügen').click(); await s.getByLabel('Story-Text').fill('Nachgetragen'); await text(s, 'Fertig').click();
      await s.getByLabel('Filter', { exact: true }).click(); await s.getByLabel('Filter Warm').click();
      await s.getByLabel('Personen markieren').click(); await s.getByLabel('Person suchen').fill(KONTO.partner.handle.slice(1)); await s.getByLabel(`${du} markieren`, { exact: true }).click();
      await s.getByLabel('Personen markieren').click(); await bild(s, `of15-story-editor-${g}`);
      await id(s, 'story-zurueck').click(); pruefe('Zurück mit Änderung fragt nach', !!(await bis(() => da(id(s, 'aktion-weg'))))); await id(s, 'aktionen-hintergrund').click({ position: { x: 5, y: 5 } });
      // Ausfall beim Speichern: Entwurf bleibt, Satz im Editor.
      await s.route('**/rpc/story_bearbeiten', (r) => r.abort(), { times: 1 }); await id(s, 'story-speichern').click();
      pruefe('Ausfall: Satz im Editor, Entwurf bleibt', !!(await bis(() => da(id(s, 'story-fehler')))) && (await da(text(s, 'Nachgetragen')))); await bild(s, `of15-story-fehler-${g}`);
      await id(s, 'story-speichern').click(); await id(s, 'story-betrachter').waitFor();
      pruefe('Danach wieder in derselben Story, mit neuem Text und „Bearbeitet“', !!(await bis(async () => (await da(text(s, 'Nachgetragen'))) && (await da(s.getByText(/· Bearbeitet/).filter({ visible: true }).last()))))); await bild(s, `of15-story-danach-${g}`);
      const neu = await lies();
      pruefe('Gespeichert: Text, Filter, Markierung', neu.overlays?.texte?.[0]?.text === 'Nachgetragen' && neu.overlays.filter === 'warm' && neu.overlays.markiert?.[0]?.userId === DU, JSON.stringify(neu.overlays));
      pruefe('Ablauf und Medium unverändert', neu.ablauf === vorher.ablauf && neu.media_url === vorher.media_url);
      pruefe('Neu Markierte: eine Glocke, eine Karte im Chat', (await glocke()) === 1 && (await karten()) === 1);
      const [dctx, d] = await start(g, KONTO.partner); await videos(d); await oeffnen(d, sid);
      pruefe('Zweites Konto sieht die geänderte Story', !!(await bis(() => da(text(d, 'Nachgetragen')))) && (await da(d.getByText(/· Bearbeitet/).filter({ visible: true }).last()))); await bild(d, `of15-story-fremd-${g}`);
      await dctx.close();
      // Anderswo geändert: der ältere Stand überschreibt nicht.
      await menue(s); await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      await sql(`update stories set bearbeitet_am=now(), overlays='{"filter":"sw","texte":[],"markiert":[]}' where id='${sid}' returning id`);
      await s.getByLabel('Filter', { exact: true }).click(); await s.getByLabel('Filter Kühl').click(); await id(s, 'story-speichern').click();
      pruefe('Veralteter Stand: abgelehnt mit Satz', !!(await bis(async () => /woanders geändert/.test(await id(s, 'story-fehler').innerText().catch(() => '')))) && (await lies()).overlays.filter === 'sw');
      await id(s, 'story-zurueck').click(); await id(s, 'aktion-weg').click();
      pruefe('Verwerfen führt zurück zur Story', !!(await bis(() => da(id(s, 'story-betrachter')))));
      // „Öffne sie neu“ muss weiterführen: Der Betrachter zeigt den fremden Stand, von dort lässt sich speichern.
      await menue(s); await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      await s.getByLabel('Filter', { exact: true }).click(); await s.getByLabel('Filter Kühl').click(); await id(s, 'story-speichern').click();
      pruefe('Neu geöffnet: Speichern geht wieder', !!(await bis(async () => (await lies()).overlays?.filter === 'kalt')), await id(s, 'story-fehler').innerText({ timeout: 300 }).catch(() => ''));
      if (await da(id(s, 'story-fehler'))) { await id(s, 'story-zurueck').click(); await id(s, 'aktion-weg').click(); }
      // Gespeichert, aber die Antwort kam nicht an: noch einmal „Speichern“ meldet keinen fremden Stand.
      await id(s, 'story-speichern').waitFor({ state: 'detached' }); await s.waitForTimeout(500);
      await menue(s); await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      await s.getByLabel('Filter', { exact: true }).click(); await s.getByLabel('Filter Sepia').click();
      await s.route('**/rpc/story_bearbeiten', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 }); await id(s, 'story-speichern').click();
      await bis(() => da(id(s, 'story-fehler'))); await id(s, 'story-speichern').click();
      pruefe('Antwort verloren: zweites Speichern gelingt', !!(await bis(() => da(id(s, 'story-betrachter')))) && (await lies()).overlays?.filter === 'sepia', await id(s, 'story-fehler').innerText({ timeout: 300 }).catch(() => ''));
      return ctx;
    } finally {
      await sql(`delete from messages where reply_to_story in ('${sid}','${alt}') returning id`); await sql(`delete from stories where id in ('${sid}','${alt}') returning id`);
      await sql(`delete from notifications where target_id='${sid}' returning id`);
      for (const x of [sid, alt]) await fetch(`${SUPABASE}/storage/v1/object/media/${pfad(x)}`, { method: 'DELETE', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}` } });
      for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`);
    }
  },

  /** Fremde Story mit eigenem Schild: im Menü entfernen, sofort weg und in der Datenbank weg. Wer nicht markiert ist, hat den Punkt nicht. */
  async austragen(g) {
    const [mit, ohne] = [randomUUID(), randomUUID()], pfad = `stories/${DU}-of15-${mit}.png`;
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${DU}' and expires_at > now()`);
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      await sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
      const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD }); if (!r.ok) throw new Error(await r.text());
      const [dctx, d] = await start(g, KONTO.partner);
      for (const [x, min] of [[ohne, 5], [mit, 1]]) await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${x}','${DU}','${SUPABASE}/storage/v1/object/public/media/${pfad}','image','',true,false,now()-interval '${min} minutes',now()+interval '20 hours') returning id`);
      const m = await rpc(d, 'story_bearbeiten', { p_story: mit, p_overlays: { filter: 'keiner', texte: [{ text: 'Mit dir', x: 0.5, y: 0.3, farbe: '#FFFFFF', schrift: 'klassisch', groesse: 28, hintergrund: false }], markiert: [{ userId: ICH, name: 'x', x: 0.5, y: 0.6 }] }, p_stand: null });
      if (m.status !== 200) throw new Error(JSON.stringify(m)); await dctx.close();
      const stand = async () => (await sql(`select (select count(*)::int from story_tags where story_id='${mit}' and user_id='${ICH}') tags, jsonb_array_length(coalesce(overlays->'markiert','[]')) schilder, overlays->'texte'->0->>'text' satz from stories where id='${mit}'`))[0];
      const [ctx, s] = await start(g); await videos(s); await idBeginn(s, 'story-').and(s.locator(`[data-testid="story-${mit}"],[data-testid="story-${ohne}"]`)).first().click(); await id(s, 'story-betrachter').waitFor();
      const auf = async () => { await s.getByLabel('Mehr', { exact: true }).filter({ visible: true }).last().click(); await idBeginn(s, 'story-option-').first().waitFor(); };
      const punkt = id(s, 'story-option-austragen'), schild = () => da(s.getByText(/^@/).filter({ visible: true }).last());
      await auf(); pruefe('Nicht markiert: kein Punkt „Meine Markierung entfernen“', !(await da(punkt))); await id(s, 'blatt-zurueck').click(); await id(s, 'story-weiter').click();
      pruefe('Eigenes Schild ist zu sehen', !!(await bis(schild)) && (await stand()).tags === 1, JSON.stringify(await stand()));
      await auf(); pruefe('Markiert: Punkt da', await da(punkt)); await bild(s, `of15-austragen-menue-${g}`);
      await s.route('**/rpc/story_austragen', (x) => x.abort(), { times: 1 }); await punkt.click();
      pruefe('Ausfall: Satz, Schild bleibt', !!(await bis(() => da(text(s, 'Das ging nicht. Versuch es bitte noch einmal.')))) && (await stand()).tags === 1);
      if (!(await da(id(s, 'story-betrachter')))) { await videos(s); await oeffnen(s, mit); } await auf(); await punkt.click();
      pruefe('Entfernt: Schild und Markierung in der Datenbank weg, der Text bleibt', !!(await bis(async () => { const x = await stand(); return !x.tags && !x.schilder && x.satz === 'Mit dir'; })), JSON.stringify(await stand()));
      pruefe('… und sofort nicht mehr zu sehen', !!(await bis(async () => !(await schild())))); await bild(s, `of15-austragen-danach-${g}`);
      return ctx;
    } finally {
      await sql(`delete from messages where reply_to_story in ('${mit}','${ohne}') returning id`); await sql(`delete from notifications where target_id in ('${mit}','${ohne}') returning id`); await sql(`delete from stories where id in ('${mit}','${ohne}') returning id`);
      await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}` } });
      for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`);
    }
  },

  /** Video-Story mit vorhandenem Text, Filter und Markierung: vorausgefüllt, Video läuft im Editor, keine zweite Meldung. */
  async video(g) {
    const sid = randomUUID(), pfad = `stories/${ICH}-of15-${sid}.mp4`; const vor = { filter: 'kino', texte: [{ text: 'Schon da', x: 0.5, y: 0.3, farbe: '#FFFFFF', schrift: 'klassisch', groesse: 28, hintergrund: false }], markiert: [{ userId: DU, name: 'x', x: 0.5, y: 0.6 }] };
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`);
    const melde = async () => [await zahl(`select count(*)::int n from notifications where user_id='${DU}' and target_id='${sid}'`), await zahl(`select count(*)::int n from messages where reply_to_story='${sid}'`)].join();
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      await sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
      const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: require('node:fs').readFileSync(require('node:path').join(__dirname, '_testvideo.mp4')) }); if (!r.ok) throw new Error(await r.text());
      await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${sid}','${ICH}','${SUPABASE}/storage/v1/object/public/media/${pfad}','video','',true,false,now()-interval '1 minute',now()+interval '20 hours') returning id`);
      const [ctx, s] = await start(g);
      const erst = await rpc(s, 'story_bearbeiten', { p_story: sid, p_overlays: vor, p_stand: null }); if (erst.status !== 200) throw new Error(JSON.stringify(erst));
      const [a] = await sql(`select media_url, expires_at::text ablauf from stories where id='${sid}'`); const gemeldet = await melde();
      await videos(s); await oeffnen(s, sid); await menue(s); await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      const laeuft = () => s.locator('video').filter({ visible: true }).last().evaluate((v) => v.videoWidth > 0 && v.currentTime > 0).catch(() => false);
      pruefe('Video-Story: Video läuft im Editor', !!(await bis(laeuft)));
      pruefe('Vorhandener Text und Markierung stehen schon da', (await da(text(s, 'Schon da'))) && (await da(s.getByText(/^@/).filter({ visible: true }).last()))); await bild(s, `of15-video-editor-${g}`);
      await text(s, 'Schon da').click(); await s.getByLabel('Story-Text').fill('Neu'); await text(s, 'Fertig').click(); await id(s, 'story-speichern').click(); await id(s, 'story-betrachter').waitFor();
      const n = await bis(async () => { const [x] = await sql(`select overlays o, media_url, expires_at::text ablauf from stories where id='${sid}'`); return x.o.texte?.[0]?.text === 'Neu' && x; });
      pruefe('Gespeichert: ein Text, Filter und Markierung bleiben', !!n && n.o.texte.length === 1 && n.o.filter === 'kino' && n.o.markiert?.[0]?.userId === DU, JSON.stringify(n));
      pruefe('Medium und Ablauf gleich', !!n && n.media_url === a.media_url && n.ablauf === a.ablauf);
      pruefe('Schon Markierte: keine zweite Meldung', gemeldet === '1,1' && (await melde()) === gemeldet, `${gemeldet} → ${await melde()}`);
      // expo-video fängt play() nicht ab, wenn das Menü das eben geöffnete Video sofort anhält (VideoPlayer.web.js); folgenlos.
      ctx.protokoll.fehler = ctx.protokoll.fehler.filter((f) => !/play\(\) request was interrupted by a call to pause/.test(f));
      return ctx;
    } finally {
      await sql(`delete from messages where reply_to_story='${sid}' returning id`); await sql(`delete from stories where id='${sid}' returning id`); await sql(`delete from notifications where target_id='${sid}' returning id`);
      await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}` } });
      for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`);
    }
  },

  async live(g) {
    const weg = () => sql(`delete from posts where user_id='${ICH}' and title in ('Livestream','Livestream-Aufzeichnung') returning id`); // nach dem Veröffentlichen heißt sie anders
    try {
      await weg();
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-livestream').click();
      const knopf = id(s, 'live-umfrage-knopf'); await knopf.waitFor();
      const pid = (await bis(async () => (await sql(`select id from posts where user_id='${ICH}' and format='live' and title='Livestream'`))[0]?.id));
      await bis(async () => !(await knopf.isDisabled())); await knopf.click(); await id(s, 'abstimmung-frage').fill('Welche Farbe?'); await id(s, 'abstimmung-antwort-0').fill('Rot');
      await id(s, 'karte-senden').click(); pruefe('Eine Antwort: Satz im Blatt', !!(await bis(() => da(id(s, 'karte-fehler')))));
      pruefe('Keine Mehrfachwahl angeboten', !(await da(id(s, 'abstimmung-mehrfach'))));
      await id(s, 'abstimmung-antwort-1').fill('Blau'); await bild(s, `of15-live-blatt-${g}`); await id(s, 'karte-senden').click();
      pruefe('Abstimmung läuft beim Streamer', !!(await bis(() => da(id(s, 'live-umfrage')))) && /beenden/.test(await knopf.innerText()));
      const [dctx, d] = await start(g, KONTO.partner); await d.goto(`${BASIS}/?beitrag=${pid}`);
      const karte = id(d, 'live-umfrage'); await karte.waitFor({ timeout: 20000 });
      pruefe('Zuschauer: Frage ohne Prozente', /Welche Farbe/.test(await karte.innerText()) && !/%/.test(await karte.innerText())); await karte.scrollIntoViewIfNeeded(); await bild(d, `of15-live-vor-${g}`);
      await karte.getByTestId('umfrage-antwort-1').click();
      pruefe('Nach der Stimme: Ergebnis', !!(await bis(async () => /100 %/.test(await karte.innerText()))));
      pruefe('Streamer sieht die Stimme ohne Neuladen', !!(await bis(async () => /1 Stimme/.test(await id(s, 'live-umfrage').innerText())))); await bild(s, `of15-live-stand-${g}`);
      await karte.getByTestId('umfrage-antwort-0').click();
      pruefe('Umentscheiden: weiter eine Stimme', !!(await bis(async () => (await zahl(`select count(*)::int n from stream_umfrage_stimmen t join stream_umfragen u on u.id=t.umfrage_id where u.post_id='${pid}' and t.antwort=0`)) === 1)) && /1 Stimme/.test(await karte.innerText()));
      // OF Allein 21: Weder Escape noch Zurück im Browser lassen die Sendung ohne Ende stehen.
      await s.keyboard.press('Escape'); await s.waitForTimeout(700); pruefe('Escape verlässt die Sendung nicht', await da(text(s, 'Livestream beenden')));
      await s.goBack().catch(() => {}); await s.waitForTimeout(900); pruefe('Browser-Zurück auch nicht', await da(text(s, 'Livestream beenden')));
      // Der erste Aufruf fällt aus: Er wird wiederholt, sonst bliebe die Abstimmung nach der Sendung offen.
      let ausfall = 0; await s.route('**/rpc/stream_beenden', (r) => { ausfall++; return r.abort(); }, { times: 1 });
      await text(s, 'Livestream beenden').click();
      pruefe('Sendung beendet: geschlossen, auch nach einem Netzausfall', !!(await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where post_id='${pid}' and beendet_am is not null`)) === 1)) && ausfall === 1);
      pruefe('Zuschauer sieht „beendet“ ohne Neuladen', !!(await bis(async () => /beendet/.test(await karte.innerText().catch(() => ''))))); await bild(d, `of15-live-ende-${g}`);
      const uid = (await sql(`select id from stream_umfragen where post_id='${pid}'`))[0].id;
      pruefe('Späte Stimme abgelehnt', (await rpc(d, 'stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: 1 })).status >= 400);
      await text(s, 'Als Video veröffentlichen').click();
      pruefe('Veröffentlicht: Abstimmung und Stimmen weg', !!(await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where post_id='${pid}'`)) === 0)));
      pruefe('Zuschauer: keine Fehler', !dctx.protokoll.fehler.length, dctx.protokoll.fehler.join(' | '));
      return ctx;
    } finally { await weg(); await sql(`update profiles set live=null where id='${ICH}' returning id`); }
  },

  /** Echte gleichzeitige Aufrufe über HTTP; eine verworfene Transaktion kann das nicht zeigen. */
  async gleichzeitig(g) {
    const pid = randomUUID(), sid = randomUUID();
    try {
      await sql(`insert into posts(id,user_id,kind,format,title) values('${pid}','${ICH}','clip','live','OF15 gleichzeitig') returning id`);
      await sql(`insert into stories(id,user_id,caption,in_videos,in_messenger) values('${sid}','${ICH}','OF15',true,false) returning id`);
      const [ctx, s] = await start(g), [, d] = await start(g, KONTO.partner);
      const alle = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
      const starts = await alle(8, (i) => rpc(s, 'stream_umfrage_starten', { p_post: pid, p_frage: 'F' + i, p_antworten: ['A', 'B', 'C'] }));
      pruefe('8 gleichzeitige Starts: genau eine Abstimmung', starts.filter((r) => r.status === 200).length === 1 && (await zahl(`select count(*)::int n from stream_umfragen where post_id='${pid}'`)) === 1, starts.map((r) => r.status).join());
      const uid = starts.find((r) => r.status === 200).daten.id;
      const st = await alle(20, (i) => rpc(d, 'stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: i % 3 }));
      pruefe('20 gleichzeitige Stimmen: genau eine zählt', st.every((r) => r.status === 200 && r.daten.gesamt === 1) && (await zahl(`select count(*)::int n from stream_umfrage_stimmen where umfrage_id='${uid}'`)) === 1, st.map((r) => r.status).join());
      const [ende, ...spaet] = await Promise.all([rpc(s, 'stream_umfrage_beenden', { p_umfrage: uid }), ...Array.from({ length: 12 }, (_, i) => rpc(d, 'stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: i % 3 }))]);
      const fest = JSON.stringify((await rpc(s, 'stream_umfrage', { p_post: pid })).daten.stimmen);
      const danach = await alle(5, () => rpc(d, 'stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: 2 }));
      pruefe('Beenden gegen Stimmen: danach ändert sich nichts', ende.status === 200 && spaet.every((r) => r.status === 200 || r.daten?.code === '55000') && danach.every((r) => r.daten?.code === '55000') && JSON.stringify((await rpc(s, 'stream_umfrage', { p_post: pid })).daten.stimmen) === fest, fest);
      const aend = await alle(6, (i) => rpc(s, 'story_bearbeiten', { p_story: sid, p_overlays: { filter: ['warm', 'kalt', 'sw', 'sepia', 'kino', 'nacht'][i] }, p_stand: null }));
      const sieger = aend.filter((r) => r.status === 200);
      pruefe('6 gleichzeitige Änderungen einer Story: eine gewinnt, der Rest erfährt es', sieger.length === 1 && aend.filter((r) => r.daten?.code === '55000').length === 5 && (await sql(`select overlays from stories where id='${sid}'`))[0].overlays.filter === sieger[0].daten.overlays.filter, aend.map((r) => r.status).join());
      return ctx;
    } finally { await sql(`delete from posts where id='${pid}' returning id`); await sql(`delete from stories where id='${sid}' returning id`); }
  },

  async freunde(g) {
    const alle = `('${ICH}','${DU}','${FREUND}')`;
    const alt = await sql(`select follower_id,followee_id,angenommen from follows where follower_id in ${alle} and followee_id in ${alle}`);
    const [{ name, handle }] = await sql(`select name, handle from profiles where id='${FREUND}'`);
    const schalter = (wer, wert) => sql(`insert into user_settings(user_id,schluessel,wert) values('${wer}','gemeinsameFreunde','${wert}') on conflict (user_id,schluessel) do update set wert=excluded.wert returning user_id`);
    const ab = async () => { await sql(`delete from user_settings where schluessel='gemeinsameFreunde' and user_id in ${alle} returning user_id`); await sql(`delete from blocks where user_id in ${alle} and blocked_user_id in ${alle} returning user_id`); await sql(`delete from follows where follower_id in ${alle} and followee_id in ${alle} returning follower_id`); };
    try {
      await ab();
      for (const [x, y] of [[ICH, FREUND], [FREUND, ICH], [DU, FREUND], [FREUND, DU], [ICH, DU]]) await sql(`insert into follows(follower_id,followee_id,angenommen) values('${x}','${y}',true) returning follower_id`);
      const [ctx, s] = await start(g);
      const profil = async (bereich) => {
        await s.goto(`${BASIS}/?bereich=${bereich}&profil=${KONTO.partner.handle.slice(1)}`); await id(s, 'profil-folgen').waitFor(); await s.waitForTimeout(1500);
      };
      const zeile = id(s, 'gemeinsame-freunde');
      await profil('videos'); pruefe('Videos: gemeinsame Freunde stehen im Profil', !!(await bis(() => da(zeile))) && (await zeile.innerText()).includes(name)); await bild(s, `of15-freunde-${g}`);
      await zeile.click(); await id(s, `gemeinsamer-freund-${FREUND}`).waitFor(); await bild(s, `of15-freunde-blatt-${g}`);
      await id(s, `gemeinsamer-freund-${FREUND}`).click(); pruefe('Tipp öffnet das Profil', !!(await bis(() => da(text(s, handle)))));
      for (const b of ['communities', 'messenger']) { await profil(b); pruefe(`${b}: dasselbe Profil ohne gemeinsame Freunde`, !(await da(zeile))); }
      await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${FREUND}','${DU}','videos') returning user_id`); await profil('videos');
      pruefe('Freund und Ziel blockiert: nichts, auch keine Zahl', !(await da(zeile)) && !/Gemeinsame Freunde/.test(await s.evaluate(() => document.body.innerText)));
      await sql(`delete from blocks where user_id='${FREUND}' and blocked_user_id='${DU}' returning user_id`);
      await sql(`insert into follows(follower_id,followee_id,angenommen) values('${DU}','${FREUND}',true),('${FREUND}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
      await schalter(FREUND, 'aus'); await profil('videos'); pruefe('Freund hat es abgeschaltet: nichts', !(await da(zeile)));
      await schalter(FREUND, 'an'); await profil('videos'); pruefe('Wieder an: wieder da', !!(await bis(() => da(zeile))));
      await s.goto(`${BASIS}/?bereich=settings`); await A.angemeldet(s).catch(() => {}); const eintrag = id(s, 'einstellung-videos-gemeinsameFreunde');
      if (!(await da(eintrag))) await text(s, 'Videos').click(); await eintrag.waitFor(); await eintrag.scrollIntoViewIfNeeded(); await bild(s, `of15-freunde-schalter-${g}`);
      await eintrag.getByRole('switch').click();
      pruefe('Schalter wirkt in der Datenbank', !!(await bis(async () => (await zahl(`select count(*)::int n from user_settings where user_id='${ICH}' and schluessel='gemeinsameFreunde' and wert='aus'`)) === 1)) && JSON.stringify((await rpc(s, 'gemeinsame_freunde', { p_ziel: DU })).daten) === '[]');
      await profil('videos'); pruefe('Selbst abgeschaltet: nichts', !(await da(zeile)));
      return ctx;
    } finally { await ab(); for (const f of alt) await sql(`insert into follows(follower_id,followee_id,angenommen) values('${f.follower_id}','${f.followee_id}',${f.angenommen}) on conflict do nothing returning follower_id`); }
  },
};
A.laufen(GRUPPEN);
