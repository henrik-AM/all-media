#!/usr/bin/env node
/**
 * Paket OF Allein 14 im Browser, lokale Supabase, drei Konten: im Unterthema
 * planen, ansehen, ändern, löschen; Zustellung durch den echten Zeitplan bei
 * geschlossener App; Fehlschläge; Mitglied und Nichtmitglied erfahren vorher nichts.
 *
 *   npm run test:expo-web-of14       (NUR=ablauf|scheitern|netz|zeit, GROESSE=handy|desktop)
 *
 * NICHT hier: Datenbankregeln im Einzelnen (_probe196.js), gleichzeitige Läufe (geplant-kanal-gleichzeitig.cjs).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { PLAETZE, konten } = require('./_kontenpool');
/** Das dritte Konto liegt auf einem anderen Prüfplatz; dessen Passwort steht nur in app/.env.local. */
const POOL_PASS = require('node:fs').readFileSync(require('node:path').join(__dirname, '../.env.local'), 'utf8').match(/^AM_POOL_PASS=(.*)$/m)[1];
const { id, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const nr = konten().platz, andere = PLAETZE[(nr % 3) + 2];
const DRITT = { id: andere.pruefId, email: andere.pruef, passwort: POOL_PASS };
const da = (l) => l.isVisible().catch(() => false);
const ganz = (s) => s.evaluate(() => document.body.innerText);
const bild = async (s, n) => { await s.waitForTimeout(600); await A.bilder(n); };
const communityAuf = async (s, c) => { await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + c).click(); };
const kanalAuf = async (s, c, k) => { await communityAuf(s, c); await id(s, 'unterthema-' + k).click(); await id(s, 'chat-eingabe').waitFor(); };
const plaene = (k) => sql(`select * from intern.geplante_kanalnachrichten where channel_id='${k}' order by faellig`);
const nachrichten = (k) => sql(`select id, text, sender_id, created_at from community_channel_messages where channel_id='${k}' order by created_at`);
const glocken = (c) => sql(`select id, art, created_at from notifications where user_id='${DU}' and actor_id='${ICH}' and target_id='${c}' and art='mention'`);
const rpc = (s, name, args) => s.evaluate(async ([url, key, n, a]) => {
  const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${n}`, { method: a ? 'POST' : 'GET', headers: { apikey: key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: a ? JSON.stringify(a) : undefined });
  return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, name, args]);
const zwei = (n) => String(n).padStart(2, '0');

/** Uhrzeit über die Walze wählen, wie ein Mensch: antippen. */
async function uhrzeit(s, h, m) {
  if (!(await da(id(s, 'senden-walze-std')))) await id(s, 'senden-uhr').click();
  for (const [teil, zahl] of [['std', h], ['min', m]]) {
    const w = id(s, 'senden-walze-' + teil);
    for (const t of [String(zahl), zwei(zahl)]) { const z = w.getByText(t, { exact: true }); if (await z.count()) { await z.first().click(); break; } }
    await s.waitForTimeout(500);
  }
  await id(s, 'senden-uhr').click();
}
/** Die nächste volle Minute mit mindestens `s` Sekunden Abstand. */
const bald = (sek = 45) => { const d = new Date(Date.now() + sek * 1000); d.setSeconds(0, 0); return new Date(d.getTime() + 60000); };
async function zeitSetzen(s, wann) {
  const heute = wann.getDate() === new Date().getDate();
  if (!(await id(s, 'geplant-wann').innerText()).includes(heute ? 'Heute' : 'Morgen')) { await id(s, 'senden-tag').click(); await id(s, 'tag-' + wann.getDate()).click(); }
  await uhrzeit(s, wann.getHours(), wann.getMinutes());
}
async function planen(s, inhalt, wann) {
  await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill(inhalt);
  if (wann) await zeitSetzen(s, wann);
  await id(s, 'geplant-speichern').click();
  await bis(async () => !(await da(id(s, 'geplant-speichern'))));
}

async function aufbau(g, optionen) {
  const o = { C: randomUUID(), K: randomUUID(), K2: randomUUID() };
  [{ handle: o.handle }] = await sql(`select handle from profiles where id='${DU}'`);
  await sql(`insert into communities(id,name,visibility,created_by) values('${o.C}','Plan-Community ${nr}','public','${DU}') returning id`);
  await sql(`insert into community_members(community_id,user_id) values('${o.C}','${ICH}'),('${o.C}','${DU}') on conflict do nothing returning user_id`);
  await sql(`insert into community_channels(id,community_id,slug,name) values('${o.K}','${o.C}','plaene','plaene'),('${o.K2}','${o.C}','anderes','anderes') returning id`);
  o.pctx = await A.fenster(g); o.p = await o.pctx.newPage(); await A.anmelden(o.p, KONTO.partner);
  o.ctx = await A.fenster(g, optionen); o.s = await o.ctx.newPage(); await A.anmelden(o.s);
  o.ab = () => sql(`delete from communities where id='${o.C}' returning id`).then(() => sql(`delete from notifications where target_id='${o.C}' returning id`)).catch((e) => console.log('       Aufräumen:', e.message));
  return o;
}
const mit = (lauf, optionen) => async (g) => { const o = await aufbau(g, optionen); try { await lauf(o, g); return o.ctx; } finally { await o.ab(); } };

const GRUPPEN = {
  /** Planen, ansehen, ändern, zustellen bei geschlossener App. */
  ablauf: mit(async ({ C, K, K2, s, p, ctx, handle }, g) => {
    const dctx = await A.fenster(g), d = await dctx.newPage(); await A.anmelden(d, DRITT);
    await kanalAuf(p, C, K); await kanalAuf(s, C, K);
    await id(s, 'chat-eingabe').fill('Plan eins');
    await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').waitFor(); await bild(s, `of14-menue-${g}`); await id(s, 'anhang-planen').click();
    pruefe('Der Entwurf steht im Blatt', (await id(s, 'geplant-text').inputValue()) === 'Plan eins'); await bild(s, `of14-planen-${g}`);
    await id(s, 'geplant-speichern').click();
    pruefe('Leiste im Unterthema, Eingabe leer', !!(await bis(() => da(id(s, 'chat-geplant')))) && (await id(s, 'chat-eingabe').inputValue()) === '');
    let [z] = await plaene(K); pruefe('Ein Plan, noch keine Nachricht', z.text === 'Plan eins' && !(await nachrichten(K)).length);
    await kanalAuf(s, C, K2); await s.waitForTimeout(1500); pruefe('Im anderen Unterthema keine Leiste', !(await da(id(s, 'chat-geplant'))));
    await kanalAuf(s, C, K); await s.reload(); await kanalAuf(s, C, K); await id(s, 'chat-geplant').click();
    pruefe('Ansehen nach Neuladen', !!(await bis(async () => (await ganz(s)).includes('Plan eins')))); await bild(s, `of14-liste-${g}`);
    const ziel = bald(); await id(s, 'geplant-aendern').click(); await id(s, 'geplant-text').fill(`Plan zwei ${handle}`); await zeitSetzen(s, ziel); await bild(s, `of14-aendern-${g}`);
    await id(s, 'geplant-speichern').click(); await id(s, 'geplant-aendern').waitFor();
    [z] = await plaene(K); pruefe('Ändern: Text und Zeit, ein Plan', (await plaene(K)).length === 1 && new Date(z.faellig).getTime() === ziel.getTime() && z.version === 2 && z.text === `Plan zwei ${handle}`, JSON.stringify(z));
    for (const [wer, seite, ihre] of [['Mitglied', p, DU], ['Nichtmitglied', d, DRITT.id]]) {
      const eigen = await rpc(seite, 'rpc/geplante_kanalnachrichten', { p_konto: ihre }), fremd = await rpc(seite, 'rpc/geplante_kanalnachrichten', { p_konto: ICH });
      const weg = await rpc(seite, 'rpc/geplante_kanalnachricht_abbrechen', { p_konto: ihre, p_id: z.id }), nix = await rpc(seite, 'rpc/geplante_kanalnachricht_abbrechen', { p_konto: ihre, p_id: randomUUID() });
      const lesen = await rpc(seite, `community_channel_messages?channel_id=eq.${K}`);
      pruefe(`${wer} erfährt vorher nichts`, eigen.text === '[]' && fremd.status === 403 && !/Plan/.test(fremd.text) && weg.text === nix.text && weg.status === nix.status && lesen.text === '[]' && !(await ganz(seite)).includes('Plan zwei') && !(await da(id(seite, 'chat-geplant'))), JSON.stringify([eigen, fremd, weg, nix, lesen]).slice(0, 400));
    }
    pruefe('Vorher keine Mitteilung', !(await glocken(C)).length);
    await s.close(); // App zu
    pruefe('Mitglied bekommt sie live im offenen Unterthema', !!(await bis(async () => (await ganz(p)).includes('Plan zwei'), ziel - Date.now() + 25000)), (await ganz(p)).slice(-200)); await bild(p, `of14-empfang-${g}`);
    const n = await nachrichten(K); pruefe('Pünktlich ohne App', n.length === 1 && n[0].sender_id === ICH && Math.abs(new Date(n[0].created_at) - ziel) < 5000, JSON.stringify(n));
    const m = await glocken(C); pruefe('Genau eine Mitteilung für das @, erst jetzt', m.length === 1 && new Date(m[0].created_at) >= new Date(ziel), JSON.stringify(m));
    await new Promise((r) => setTimeout(r, 65000)); pruefe('Auch nach dem nächsten Lauf genau eine', (await nachrichten(K)).length === 1 && !(await plaene(K)).length && (await glocken(C)).length === 1);
    pruefe('Beim Mitglied steht sie genau einmal', (await ganz(p)).split('Plan zwei').length === 2);
    const s2 = await ctx.newPage(); await kanalAuf(s2, C, K); await bis(async () => (await ganz(s2)).includes('Plan zwei'));
    pruefe('Absender sieht sie im Verlauf, Leiste ist weg', (await ganz(s2)).includes('Plan zwei') && !(await da(id(s2, 'chat-geplant')))); await bild(s2, `of14-gesendet-${g}`);
  }),

  /** Kein Zugang bei der Zustellung, ehrlicher Hinweis, neu planen, löschen, Austritt. */
  scheitern: mit(async ({ C, K, K2, s }, g) => {
    await kanalAuf(s, C, K); const ziel = bald(); await planen(s, 'Kommt nicht an', ziel);
    await sql(`update community_channels set privat=true where id='${K}' returning id`);
    pruefe('Ohne Schreibrecht geht nichts hinaus', !!(await bis(async () => (await plaene(K))[0].grund === 'kanal', ziel - Date.now() + 25000)) && !(await nachrichten(K)).length);
    await sql(`update community_channels set privat=false where id='${K}' returning id`);
    await kanalAuf(s, C, K); pruefe('Hinweis im Unterthema', !!(await bis(async () => /nicht gesendet/.test(await id(s, 'chat-geplant').innerText().catch(() => '')))));
    await id(s, 'chat-geplant').click(); await id(s, 'geplant-gescheitert').waitFor(); const t = await id(s, 'geplant-gescheitert').innerText(); pruefe('Der Satz nennt das Unterthema', /In diesem Unterthema ließ sie sich nicht zustellen/.test(t), t); await bild(s, `of14-gescheitert-${g}`);
    await s.reload(); await communityAuf(s, C); pruefe('Zeichen nur an diesem Unterthema', !!(await bis(() => da(id(s, 'unterthema-' + K).getByTestId('unterthema-geplant-offen')))) && !(await da(id(s, 'unterthema-' + K2).getByTestId('unterthema-geplant-offen')))); await bild(s, `of14-unterthemen-${g}`);
    await id(s, 'unterthema-' + K).click(); await id(s, 'chat-geplant').click();
    await sql(`insert into profile_bans(user_id,bereich,grund) values('${ICH}','alles','OF 14') returning user_id`);
    try { await id(s, 'geplant-aendern').click(); await id(s, 'geplant-speichern').click(); pruefe('Neu planen ohne Recht: Satz im Blatt', !!(await bis(async () => /lässt sich keine Nachricht planen/.test(await id(s, 'geplant-fehler').innerText().catch(() => '')))), await id(s, 'geplant-fehler').innerText().catch(() => 'kein Fehler')); await bild(s, `of14-fehler-${g}`); }
    finally { await sql(`delete from profile_bans where user_id='${ICH}' and grund='OF 14' returning user_id`); }
    await id(s, 'geplant-speichern').click(); await id(s, 'geplant-aendern').waitFor(); pruefe('Danach lässt sie sich neu planen', (await plaene(K))[0].zustand === 'geplant' && !(await da(id(s, 'geplant-gescheitert'))));
    await id(s, 'geplant-loeschen').click(); await bild(s, `of14-loeschen-${g}`); await id(s, 'blatt-zurueck').click(); pruefe('Löschen fragt, Zurück lässt sie stehen', (await plaene(K)).length === 1);
    await id(s, 'geplant-loeschen').click(); await id(s, 'geplant-loeschen-ja').click(); await id(s, 'geplant-leer').waitFor(); pruefe('Abbrechen', !(await plaene(K)).length);
    await id(s, 'blatt-zurueck').click(); pruefe('Leiste weg', !!(await bis(async () => !(await da(id(s, 'chat-geplant'))))));
    await communityAuf(s, C); pruefe('Zeichen in der Liste weg', !(await da(id(s, 'unterthema-geplant-offen'))));
    await id(s, 'unterthema-' + K).click(); await planen(s, 'Geht mit dem Austritt', null); await sql(`delete from community_members where community_id='${C}' and user_id='${ICH}' returning user_id`); pruefe('Austritt nimmt den Plan mit', !(await plaene(K)).length);
  }),

  /** Netzausfall, verlorene Antwort, Doppeltipp, langer Druck, Messenger daneben. */
  netz: mit(async ({ C, K, s, ctx }, g) => {
    await kanalAuf(s, C, K); await id(s, 'chat-eingabe').fill('Langer Druck');
    const k = await id(s, 'chat-senden').boundingBox(); await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up();
    pruefe('Langer Druck auf Senden öffnet das Blatt und sendet nicht', !!(await bis(() => da(id(s, 'geplant-text')))) && !(await nachrichten(K)).length);
    await ctx.route('**/rpc/kanalnachricht_planen', (r) => r.abort()); await id(s, 'geplant-text').fill('Mit Netzfehler'); await id(s, 'geplant-speichern').click();
    pruefe('Ohne Netz: Fehler im Blatt, Text bleibt', !!(await bis(async () => /nicht geklappt/.test(await id(s, 'geplant-fehler').innerText().catch(() => '')), 20000)) && (await id(s, 'geplant-text').inputValue()) === 'Mit Netzfehler');
    await ctx.unroute('**/rpc/kanalnachricht_planen'); let rufe = 0;
    await ctx.route('**/rpc/kanalnachricht_planen', async (r) => { if (r.request().method() !== 'POST') return r.continue(); rufe++; await r.fetch(); return r.abort(); }); // kommt an, Antwort geht verloren
    await id(s, 'geplant-speichern').dblclick(); await bis(() => rufe > 0); await s.waitForTimeout(1500); pruefe('Doppeltipp ruft einmal', rufe === 1, String(rufe));
    await ctx.unroute('**/rpc/kanalnachricht_planen'); await bis(() => da(id(s, 'geplant-fehler'))); await id(s, 'geplant-speichern').click(); await bis(() => da(id(s, 'chat-geplant')));
    pruefe('Zweiter Versuch nach verlorener Antwort: ein Plan', (await plaene(K)).length === 1, String((await plaene(K)).length));
    await planen(s, 'Zweiter', null); pruefe('Leiste zählt', !!(await bis(async () => /2 geplante/.test(await id(s, 'chat-geplant').innerText()))), await id(s, 'chat-geplant').innerText());
    // Auf einem anderen Gerät geändert: Dieses überschreibt nichts.
    await id(s, 'chat-geplant').click(); await id(s, 'geplant-aendern').first().click(); await sql(`update intern.geplante_kanalnachrichten set text=text||' (anderes Gerät)', version=version+1 where channel_id='${K}' returning id`); await id(s, 'geplant-text').fill('Überschrieben'); await id(s, 'geplant-speichern').click();
    pruefe('Zwischendurch geändert: Hinweis, nichts überschrieben', !!(await bis(async () => /anderen Gerät/.test(await id(s, 'geplant-fehler').innerText().catch(() => '')))) && !(await plaene(K)).some((x) => x.text === 'Überschrieben')); await bild(s, `of14-veraltet-${g}`);
  }),

  /** Gerät in New York, Umstellung am 14.03.2027 02:00 → 03:00. */
  zeit: mit(async ({ C, K, s }) => {
    await kanalAuf(s, C, K); await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill('Zeitzone');
    await id(s, 'senden-tag').click(); for (let i = 0; i < 12 && !(await id(s, 'monat').innerText()).includes('März 2027'); i++) await id(s, 'monat-weiter').click(); await id(s, 'tag-14').click();
    await uhrzeit(s, 2, 30); const t = await id(s, 'geplant-wann').innerText(); pruefe('Übersprungene Stunde: Blatt zeigt die Zeit, die gilt', /14\.03\.2027, 03:\d\d Uhr/.test(t), t);
    await uhrzeit(s, 18, 30); await id(s, 'geplant-speichern').click(); await bis(async () => (await plaene(K)).length); const [z] = await plaene(K);
    pruefe('Ortszeit des Geräts, gespeichert als Augenblick', new Date(z.faellig).toISOString() === '2027-03-14T22:30:00.000Z', z.faellig); pruefe('Leiste zeigt Ortszeit', !!(await bis(async () => /18:30 Uhr/.test(await id(s, 'chat-geplant').innerText().catch(() => '')))));
  }, { timezoneId: 'America/New_York' }),
};
A.laufen(GRUPPEN);
