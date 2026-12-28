#!/usr/bin/env node
/**
 * Paket OF Allein 23 im Browser, lokale Supabase mit Schema 200: Reagieren, Bearbeiten und
 * Zurücknehmen im Community-Unterthema, dazu Antworten und Melden. Zwei Konten, beide Fenster
 * offen: Was das eine tut, muss beim anderen ohne Neuladen ankommen. Das zweite Konto hat die
 * Community gegründet.
 *
 *   npm run test:expo-web-of23    (NUR=reaktion|takt|runde3|bearbeiten|zuruecknehmen|abbruch|rechte|gruender|alt, GROESSE=handy|desktop)
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const da = (l) => l.isVisible().catch(() => false);
const bild = async (s, n) => { await s.waitForTimeout(500); await A.bilder(n); };
const WEG = 'Diese Nachricht wurde zurückgenommen', VOM_ERSTELLER = 'Diese Nachricht wurde vom Ersteller der Community gelöscht';
const { PLAETZE, konten } = require('./_kontenpool');

/** Community mit Unterthema; `f` bekommt beide Seiten, schon im Unterthema. */
async function imUnterthema(g, f) {
  const COMM = randomUUID(), KANAL = randomUUID(), ORT = randomUUID();
  const M = Object.fromEntries(['fremd', 'eigen', 'foto', 'ort'].map((n) => [n, randomUUID()]));
  const pfad = `messages/${ICH}-of23-${COMM.slice(0, 8)}.png`;
  const ctx = await A.fenster(g), s = await ctx.newPage(), pctx = await A.fenster(g), p = await pctx.newPage();
  const hoch = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD });
  if (!hoch.ok) throw new Error(await hoch.text());
  // Wie nach einem Upload aus der App: Die Datei gehört dem Absender, sonst dürfte er sie nicht löschen.
  await sql(`update storage.objects set owner='${ICH}', owner_id='${ICH}' where bucket_id='media' and name='${pfad}' returning id`);
  try {
    await sql(`insert into communities(id,name,created_by) values('${COMM}','OF23 ${COMM.slice(0, 5)}','${DU}') returning id`);
    await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
    await sql(`insert into community_channels(id,community_id,name,slug) values('${KANAL}','${COMM}','runde','runde') returning id`);
    await sql(`insert into places(id,name) values('${ORT}','OF23 Ort') returning id`);
    await sql(`insert into community_channel_messages(id,channel_id,sender_id,text,media_url,media_type,place_id,created_at) values
      ('${M.fremd}','${KANAL}','${DU}','OF23 vom Gründer',null,null,null,now()-interval '4 minutes'),
      ('${M.eigen}','${KANAL}','${ICH}','OF23 vom Mitglied',null,null,null,now()-interval '3 minutes'),
      ('${M.foto}','${KANAL}','${ICH}','','${SUPABASE}/storage/v1/object/public/media/${pfad}','image',null,now()-interval '2 minutes'),
      ('${M.ort}','${KANAL}','${ICH}','',null,null,'${ORT}',now()-interval '1 minute') returning id`);
    const auf = async (x) => { await x.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(x); await id(x, 'community-' + COMM).click(); await id(x, 'unterthema-' + KANAL).click(); await id(x, 'nachricht-' + M.fremd).waitFor({ timeout: 20000 }); await x.waitForTimeout(600); };
    const z = (x, n) => id(x, 'nachricht-' + (M[n] ?? n));
    const lang = async (x, n) => {
      const blase = z(x, n); await blase.scrollIntoViewIfNeeded(); await x.waitForTimeout(200);
      const ziel = n === 'foto' ? blase.locator('img').last() : n === 'ort' ? blase.getByText('OF23 Ort') : blase.getByText(/OF23|zurückgenommen|gelöscht/).last();
      const k = await ziel.boundingBox(); await x.mouse.move(k.x + Math.min(k.width / 2, 60), k.y + k.height / 2); await x.mouse.down(); await x.waitForTimeout(900); await x.mouse.up(); await x.waitForTimeout(300);
    };
    const menue = async (x, n) => { await lang(x, n); await text(x, 'Mit Stern markieren').waitFor(); };
    await Promise.all([A.anmelden(s), A.anmelden(p, KONTO.partner)]); await Promise.all([auf(s), auf(p)]);
    await f({ s, p, M, z, lang, menue, auf, KANAL, COMM, pfad });
    pruefe('Zweites Fenster ohne Fehler', !pctx.protokoll.fehler.length, pctx.protokoll.fehler[0]);
  } finally {
    for (const q of [`delete from reports where target_id in ('${M.eigen}','${M.fremd}','${M.foto}') returning id`, `delete from communities where id='${COMM}' returning id`, `delete from places where id='${ORT}' returning id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message));
    await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}` } }).catch(() => {});
  }
  return ctx;
}
const hat = (l, t) => async () => (await l.innerText().catch(() => '')).includes(t);
/** Auf dem Stand vor Schema 200 gibt es die Tabelle nicht: dann keine Zeile. */
const reaktion = async (m) => (await sql(`select to_regclass('public.kanalnachricht_reaktionen') is not null da`))[0].da
  ? (await sql(`select emoji from kanalnachricht_reaktionen where message_id='${m}' and user_id='${ICH}'`))[0]?.emoji ?? null : null;
const zeile = async (m, spalten) => (await sql(`select ${spalten} from community_channel_messages where id='${m}'`))[0];

A.laufen({
  reaktion: (g) => imUnterthema(g, async ({ s, p, M, z, menue, auf }) => {
    const emoji = (x, e) => x.getByText(e, { exact: true }).filter({ visible: true }).last(); // last: das Menü liegt über der Blase
    await menue(s, 'fremd'); await emoji(s, '👍').click();
    pruefe('Reaktion gespeichert', !!(await bis(async () => (await reaktion(M.fremd)) === '👍', 6000)));
    pruefe('… und beim anderen Konto ohne Neuladen zu sehen', !!(await bis(hat(z(p, 'fremd'), '👍'))));
    await bild(s, `of23-reaktion-${g}`);
    await menue(s, 'fremd'); await emoji(s, '😂').click();
    pruefe('Reaktion gewechselt', !!(await bis(async () => (await reaktion(M.fremd)) === '😂', 6000)));
    pruefe('… beim anderen Konto ersetzt', !!(await bis(async () => (await hat(z(p, 'fremd'), '😂')()) && !(await hat(z(p, 'fremd'), '👍')()))));
    await menue(p, 'fremd'); await emoji(p, '😂').click();
    pruefe('Zwei gleiche Reaktionen zählen 2', !!(await bis(async () => /😂\s*2/.test(await z(s, 'fremd').innerText().catch(() => '')))));
    await auf(s); pruefe('Nach dem Neuladen noch da', await hat(z(s, 'fremd'), '😂')());
    await menue(s, 'fremd'); await emoji(s, '😂').click();
    pruefe('Noch einmal antippen nimmt sie weg', !!(await bis(async () => (await reaktion(M.fremd)) === null, 6000)));
    pruefe('… beim anderen Konto bleibt nur die eigene', !!(await bis(async () => /😂(?!\s*2)/.test(await z(p, 'fremd').innerText().catch(() => '')))));
  }),
  // Codex Runde 2: Was der Takt lädt, darf ein gescheiterter Versuch nicht überschreiben; halb Geladenes kommt nach.
  takt: (g) => imUnterthema(g, async ({ s, p, M, z, menue }) => {
    const pfade = '**/rest/v1/kanalnachricht_reaktionen*', emoji = (x, e) => x.getByText(e, { exact: true }).filter({ visible: true }).last();
    await s.route(pfade, async (r) => { if (r.request().method() !== 'POST') return r.continue(); await new Promise((ok) => setTimeout(ok, 7000)); await r.abort(); });
    await menue(s, 'eigen'); await emoji(s, '👍').click();
    await sql(`update community_channel_messages set text='', deleted_at=now(), vom_ersteller=true where id='${M.eigen}' returning id`);
    pruefe('Der Takt zeigt die Löschung, während die Reaktion noch läuft', !!(await bis(hat(z(s, 'eigen'), VOM_ERSTELLER), 6500)));
    pruefe('Die Reaktion scheitert mit Meldung', !!(await bis(() => da(text(s, 'Die Reaktion hat nicht geklappt')), 12000)));
    await s.waitForTimeout(500); pruefe('… und bringt den gelöschten Text nicht zurück', (await hat(z(s, 'eigen'), VOM_ERSTELLER)()) && !(await hat(z(s, 'eigen'), 'OF23 vom Mitglied')()));
    await s.unroute(pfade); await s.route(pfade, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
    // Steht dieselbe Meldung noch, bekommt sie keine neue Zeit und verschwindet mit der ersten.
    await bis(async () => !(await da(text(s, 'Die Reaktion hat nicht geklappt'))), 6000);
    await menue(s, 'fremd'); await emoji(s, '👍').click();
    pruefe('Ohne Verbindung verschwindet die eigene Reaktion wieder', !!(await bis(async () => (await da(text(s, 'Die Reaktion hat nicht geklappt'))) && !(await hat(z(s, 'fremd'), '👍')()), 12000)), `Meldung ${await da(text(s, 'Die Reaktion hat nicht geklappt'))}, Blase ${await z(s, 'fremd').innerText()}`);
    await s.unroute(pfade);
    let zu = 0; await p.route(pfade, (r) => { if (r.request().method() !== 'GET') return r.continue(); zu++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Störung"}' }); });
    await sql(`insert into kanalnachricht_reaktionen(message_id,user_id,emoji) values('${M.fremd}','${ICH}','😮') returning emoji`);
    await bis(async () => zu > 0, 15000); await p.waitForTimeout(1500);
    pruefe('Reaktionen nicht ladbar: Das Unterthema bleibt lesbar', zu > 0 && (await hat(z(p, 'fremd'), 'OF23 vom Gründer')()) && !(await hat(z(p, 'fremd'), '😮')()));
    await p.unroute(pfade); pruefe('… danach kommt die Reaktion von selbst', !!(await bis(hat(z(p, 'fremd'), '😮'), 45000)));
  }),
  /** Codex Runde 3: Der Gründer löscht, während das Bearbeiten noch läuft und während das Menü offen steht. */
  runde3: (g) => imUnterthema(g, async ({ s, M, z, menue }) => {
    const aendern = '**/rpc/kanal_nachricht_aendern', weg = (n) => sql(`update community_channel_messages set text='', place_id=null, deleted_at=now(), vom_ersteller=true where id='${M[n]}' returning id`);
    // Zwei Bearbeitungen überlappen sich, beide scheitern in Sendereihenfolge: Es bleibt der Text von vorher.
    const vorText = await z(s, 'eigen').innerText(), halt = []; await s.route(aendern, (r) => new Promise((ok) => halt.push(() => { ok(); return r.abort(); })));
    for (const t of ['OF23 erste', 'OF23 zweite']) { await menue(s, 'eigen'); await text(s, 'Bearbeiten').click(); await id(s, 'chat-eingabe').fill(t); await id(s, 'chat-senden').click(); await bis(hat(z(s, 'eigen'), t), 3000); }
    // Die Anzeige läuft vor: Erst weiter, wenn beide Aufrufe wirklich unterwegs sind.
    await bis(async () => halt.length === 2, 6000); const beide = halt.length; for (const f of halt) { await f(); await s.waitForTimeout(400); }
    const danach = await z(s, 'eigen').innerText(); pruefe('Zwei Bearbeitungen scheitern nacheinander: Der alte Text steht', beide === 2 && danach === vorText, `${beide} ${danach} | ${vorText}`); await s.unroute(aendern);
    let gescheitert = false; await s.route(aendern, async (r) => { await new Promise((ok) => setTimeout(ok, 7000)); await r.abort(); gescheitert = true; });
    await menue(s, 'eigen'); await text(s, 'Bearbeiten').click(); await id(s, 'chat-eingabe').fill('OF23 zu spät'); await id(s, 'chat-senden').click(); await weg('eigen');
    pruefe('Die Löschung kommt an, während das Bearbeiten noch läuft', !!(await bis(hat(z(s, 'eigen'), VOM_ERSTELLER), 6500)) && !gescheitert);
    await bis(async () => gescheitert, 12000); await s.waitForTimeout(700);
    pruefe('Bearbeiten gescheitert: Der gelöschte Text kommt nicht zurück', gescheitert && (await hat(z(s, 'eigen'), VOM_ERSTELLER)()) && !(await hat(z(s, 'eigen'), 'OF23')()), await z(s, 'eigen').innerText()); await bild(s, `of23-runde3-${g}`);
    await s.unroute(aendern); let gerufen = 0; await s.route('**/rpc/kanal_nachricht_zuruecknehmen', (r) => { gerufen++; return r.abort(); });
    await menue(s, 'ort'); await weg('ort'); await bis(hat(z(s, 'ort'), VOM_ERSTELLER)); await text(s, 'Zurücknehmen').click(); await s.waitForTimeout(100);
    const gleich = await z(s, 'ort').innerText(); await s.waitForTimeout(900);
    pruefe('Menü noch offen, Nachricht schon gelöscht: „Zurücknehmen“ überschreibt den Hinweis nicht', gleich.includes(VOM_ERSTELLER) && !gerufen, `${gleich} ${gerufen}`);
  }),
  bearbeiten: (g) => imUnterthema(g, async ({ s, p, M, z, menue, auf }) => {
    await menue(s, 'eigen'); await text(s, 'Bearbeiten').click();
    pruefe('Der alte Text steht in der Eingabe', (await id(s, 'chat-eingabe').inputValue()) === 'OF23 vom Mitglied');
    await id(s, 'chat-eingabe').fill('OF23 geändert'); await id(s, 'chat-senden').click();
    pruefe('Geänderter Text gespeichert', !!(await bis(async () => { const r = await zeile(M.eigen, 'text, edited_at'); return r.text === 'OF23 geändert' && r.edited_at; }, 6000)));
    pruefe('Beim anderen Konto ohne Neuladen, mit „bearbeitet“', !!(await bis(async () => (await hat(z(p, 'eigen'), 'OF23 geändert')()) && (await hat(z(p, 'eigen'), 'bearbeitet')()))));
    await bild(s, `of23-bearbeitet-${g}`);
    await auf(s); pruefe('Nach dem Neuladen noch da', await hat(z(s, 'eigen'), 'OF23 geändert')());
    // Scheitert das Schreiben, steht der alte Text wieder da.
    await s.route('**/rpc/kanal_nachricht_aendern', (r) => r.abort());
    await menue(s, 'eigen'); await text(s, 'Bearbeiten').click(); await id(s, 'chat-eingabe').fill('OF23 kommt nicht an'); await id(s, 'chat-senden').click();
    pruefe('Ohne Verbindung: der alte Text kehrt zurück', !!(await bis(async () => (await hat(z(s, 'eigen'), 'OF23 geändert')()))) && (await zeile(M.eigen, 'text')).text === 'OF23 geändert');
  }),
  zuruecknehmen: (g) => imUnterthema(g, async ({ s, p, M, z, lang, menue, auf, KANAL, pfad }) => {
    await menue(p, 'eigen'); await text(p, 'Antworten').click(); await id(p, 'chat-eingabe').fill('OF23 Antwort'); await id(p, 'chat-senden').click();
    const antwort = (await bis(async () => (await sql(`select id, reply_to from community_channel_messages where channel_id='${KANAL}' and text='OF23 Antwort'`))[0]));
    pruefe('Antworten: Bezug gespeichert', antwort?.reply_to === M.eigen);
    pruefe('Antwort mit Bezug beim anderen Konto', !!(await bis(hat(z(s, antwort.id), 'OF23 vom Mitglied'))));
    for (const [n, name] of [['eigen', 'Text'], ['foto', 'Foto'], ['ort', 'Standort']]) {
      await menue(s, n); await text(s, 'Zurücknehmen').click();
      pruefe(`${name}: in der Datenbank zurückgenommen und leer`, !!(await bis(async () => { const r = await zeile(M[n], "to_jsonb(community_channel_messages) j"); return r.j.deleted_at && !r.j.text && !r.j.media_url && !r.j.place_id; }, 6000)));
      pruefe(`${name}: beim anderen Konto ohne Neuladen weg`, !!(await bis(hat(z(p, n), WEG))) && !(await z(p, n).locator('img[src*="messages"], img[src^="blob:"]').count()) && !(await hat(z(p, n), 'OF23')()));
      pruefe(`${name}: eigene Anzeige ebenso`, await hat(z(s, n), WEG)());
    }
    pruefe('Die Bilddatei ist gelöscht', !!(await bis(async () => !(await sql(`select id from storage.objects where bucket_id='media' and name='${pfad}'`)).length)));
    pruefe('Die Antwort zeigt „Zurückgenommen“', !!(await bis(async () => (await hat(z(s, antwort.id), 'Zurückgenommen')()) && !(await hat(z(s, antwort.id), 'OF23 vom Mitglied')()))));
    await bild(s, `of23-zurueck-${g}`);
    await auf(p); pruefe('Nach dem Neuladen weiter weg', (await hat(z(p, 'eigen'), WEG)()) && (await hat(z(p, 'ort'), WEG)()));
    await lang(s, 'eigen'); pruefe('Langes Drücken auf Zurückgenommenes öffnet nichts', !(await da(text(s, 'Mit Stern markieren'))));
  }),
  // 520 Nachrichten: `alt` liegt vor dem jüngsten Fenster (500), `mitte` darin, aber weit hinter den jüngsten 30.
  alt: (g) => imUnterthema(g, async ({ s, p, M, z, KANAL }) => {
    const ALT = randomUUID(), BEZUG = randomUUID(), MITTE = randomUUID();
    await sql(`insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${KANAL}','${DU}','OF23 Füllung '||i, now()-interval '2 hours'+i*interval '5 seconds' from generate_series(1,520) i returning id`);
    await sql(`insert into community_channel_messages(id,channel_id,sender_id,text,created_at) values ('${ALT}','${KANAL}','${ICH}','OF23 ganz alt',now()-interval '3 hours'),('${MITTE}','${KANAL}','${ICH}','OF23 Mitte',now()-interval '81 minutes') returning id`);
    const JUNG = randomUUID(); // jüngste Nachricht mit Bezug auf eine, die beim Öffnen nicht geladen ist
    await sql(`insert into community_channel_messages(id,channel_id,sender_id,text,reply_to,created_at) values ('${JUNG}','${KANAL}','${DU}','OF23 späte Antwort','${ALT}',now()-interval '10 seconds') returning id`);
    await sql(`insert into community_channel_messages(id,channel_id,sender_id,text,reply_to,created_at) values ('${BEZUG}','${KANAL}','${DU}','OF23 alte Antwort','${ALT}',now()-interval '170 minutes') returning id`);
    await p.reload(); await A.angemeldet(p);
    await p.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(p);
    await p.locator('[data-testid^="community-"]').filter({ hasText: 'OF23' }).first().click(); await id(p, 'unterthema-' + KANAL).click();
    await id(p, 'nachricht-' + M.ort).waitFor({ timeout: 20000 }); await p.waitForTimeout(800);
    // Nach oben rollen, bis das Gesuchte gezeichnet ist; am Anfang ältere Nachrichten laden.
    pruefe('Bezug auf nicht Geladenes: „nicht mehr verfügbar“', !!(await bis(hat(z(p, JUNG), 'Nachricht nicht mehr verfügbar'))));
    let richtung = -1; const spur = [];
    const ab = Date.now();
    const hoch = async (n, schritt = 2500) => !!(await bis(async () => {
      if (await da(z(p, n))) return true;
      // Das Rad kann das Gesuchte überspringen: Mit kleinem Schritt an beiden Enden umkehren.
      if (await da(id(p, 'chat-aeltere'))) { if (schritt < 1000) richtung = 1; else await id(p, 'chat-aeltere').click().catch(() => {}); } else if (await da(z(p, M.ort))) richtung = -1;
      const k = await p.locator('[data-testid^="nachricht-"]').filter({ visible: true }).first().boundingBox().catch(() => null);
      spur.push(`${((Date.now() - ab) / 1000).toFixed(1)}s ${(await p.locator('[data-testid^="nachricht-"]').filter({ visible: true }).first().innerText().catch(() => '?')).slice(0, 18).replace(/\n/g, ' ')} ${richtung}`);
      if (k) { await p.mouse.move(k.x + 20, Math.max(k.y + 10, 200)); await p.mouse.wheel(0, (schritt < 1000 ? richtung : -1) * schritt); await p.waitForTimeout(150); }
      return false;
    }, 90000));
    pruefe('Aufbau: mindestens 40 jüngere Nachrichten als die Mitte', (await sql(`select count(*)::int n from community_channel_messages where channel_id='${KANAL}' and created_at > (select created_at from community_channel_messages where id='${MITTE}')`))[0].n >= 40);
    pruefe('Mitte erreicht', await hoch(MITTE, 400), `${spur.length} Schritte: ${spur.filter((_, i) => i % Math.ceil(spur.length / 25) === 0).join(' | ')}`);
    await sql(`insert into kanalnachricht_reaktionen(message_id,user_id,emoji) values('${MITTE}','${ICH}','👍') returning emoji`);
    pruefe('Reaktion jenseits der jüngsten 30 kommt an', !!(await bis(hat(z(p, MITTE), '👍'), 20000)));
    pruefe('Anfang erreicht, mit Zitat', (await hoch(ALT)) && !!(await bis(hat(z(p, BEZUG), 'OF23 ganz alt'))));
    await sql(`insert into kanalnachricht_reaktionen(message_id,user_id,emoji) values('${ALT}','${ICH}','👍') returning emoji`);
    pruefe('Reaktion vor dem jüngsten Fenster kommt an', !!(await bis(hat(z(p, ALT), '👍'), 20000)));
    await sql(`delete from kanalnachricht_reaktionen where message_id='${ALT}' and user_id='${ICH}' returning emoji`);
    pruefe('… und geht wieder', !!(await bis(async () => !(await hat(z(p, ALT), '👍')()), 20000)));
    await sql(`update community_channel_messages set text='OF23 berichtigt', edited_at=now() where id='${ALT}' returning id`);
    pruefe('Zitat zieht beim Bearbeiten nach', !!(await bis(hat(z(p, BEZUG), 'OF23 berichtigt'), 20000)));
    await sql(`update community_channel_messages set text='', deleted_at=now() where id='${ALT}' returning id`);
    pruefe('Zitat zeigt „Zurückgenommen“', !!(await bis(async () => (await hat(z(p, BEZUG), 'Zurückgenommen')()) && !(await hat(z(p, BEZUG), 'OF23 berichtigt')()), 20000)));
    await bild(p, `of23-alt-${g}`);
    pruefe('Zurück unten zeigt auch die späte Antwort das Original', !!(await bis(async () => { await p.mouse.wheel(0, 20000); return hat(z(p, JUNG), 'Zurückgenommen')(); }, 40000)));
  }),
  // Die App kommt nach dem Zurücknehmen nicht mehr zum Löschen: Der Server räumt auf.
  abbruch: (g) => imUnterthema(g, async ({ s, p, M, z, menue, pfad }) => {
    const datei = async () => (await sql(`select id from storage.objects where bucket_id='media' and name='${pfad}'`)).length;
    const auftrag = async () => (await sql(`select pfad from medien_loeschauftraege where pfad='${pfad}'`)).length;
    let versuche = 0;
    await s.route((u) => /medien\/(loeschen|aufraeumen)|storage\/v1\/object\/media/.test(u.href), (r) => (r.request().method() === 'DELETE' || r.request().method() === 'POST' ? (versuche++, r.abort()) : r.continue()));
    await menue(s, 'foto'); await text(s, 'Zurücknehmen').click();
    pruefe('Zurückgenommen, obwohl das Löschen der Datei scheitert', !!(await bis(async () => (await zeile(M.foto, 'deleted_at')).deleted_at, 6000)) && !!(await bis(async () => versuche > 0, 6000)));
    await s.waitForTimeout(1500);
    pruefe('Der Absender sieht weiter „zurückgenommen“', await hat(z(s, 'foto'), WEG)());
    pruefe('Beim anderen Konto ebenso', !!(await bis(hat(z(p, 'foto'), WEG))));
    pruefe('Die Datei liegt noch da und ist vorgemerkt', (await datei()) === 1 && (await auftrag()) === 1);
    const r = await fetch(`${BASIS}/api/medien/aufraeumen`, { method: 'POST' });
    pruefe('Der Server löscht Datei und Auftrag', r.status === 202 && !!(await bis(async () => !(await datei()) && !(await auftrag()), 30000)));
  }),
  // Drei Konten sehen zu: s schreibt, p hat die Community angelegt, d ist nur Mitglied. Dazu f, das mit
  // der Community nichts zu tun hat und selbst eine andere angelegt hat.
  gruender: (g) => imUnterthema(g, async ({ s, p, M, z, lang, menue, auf, COMM, KANAL, pfad }) => {
    const platz = konten().platz; if (platz === 1) throw new Error('gruender braucht Platz 2 bis 4 (gemeinsames Passwort).');
    const paar = PLAETZE[platz === 2 ? 3 : 2], andere = randomUUID(), von = { M: paar.pruefId, F: paar.partnerId };
    const dctx = await A.fenster(g), d = await dctx.newPage(), fctx = await A.fenster(g), f = await fctx.newPage();
    const loeschen = 'Für alle löschen', gibt = (m) => zeile(m, 'text, deleted_at, vom_ersteller, media_url');
    const rpc = (x, konto, m) => x.evaluate(async ([url, key, k, n]) => {
      const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
      const r = await fetch(`${url}/rest/v1/rpc/kanal_nachricht_zuruecknehmen`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_konto: k, p_nachricht: n }) });
      return { status: r.status, text: await r.text() };
    }, [SUPABASE, process.env.SUPABASE_ANON_KEY, konto, m]);
    try {
      await sql(`insert into community_members(community_id,user_id) values('${COMM}','${von.M}') on conflict do nothing returning user_id`);
      await sql(`insert into communities(id,name,created_by) values('${andere}','OF23 andere','${von.F}') returning id`);
      await sql(`insert into community_channel_messages(channel_id,sender_id,text,reply_to) values('${KANAL}','${von.M}','OF23 Bezug','${M.eigen}') returning id`);
      const pass = { passwort: KONTO.partner.passwort };
      await A.anmelden(d, { email: paar.pruef, ...pass }); await A.anmelden(f, { email: paar.partner, ...pass }); await auf(d); await auf(p);
      const bezug = (await sql(`select id from community_channel_messages where channel_id='${KANAL}' and text='OF23 Bezug'`))[0].id;

      await menue(d, 'eigen'); pruefe('Mitglied: kein „Für alle löschen“', !(await da(text(d, loeschen))) && (await da(text(d, 'Melden'))));
      await text(d, 'Mit Stern markieren').click();
      await text(d, 'Weiterleiten').waitFor({ state: 'hidden' }); await d.waitForTimeout(800); // Das Menü fährt erst aus.
      await lang(d, 'foto'); await text(d, 'Melden').click(); await id(d, 'melden-kategorie-mobbing').click(); await id(d, 'melden-text').fill('OF23 Prüfmeldung zum Foto'); await id(d, 'melden-senden').click(); await id(d, 'melden-bestaetigung').waitFor();
      for (const [x, konto, wer] of [[d, von.M, 'Mitglied'], [f, von.F, 'Fremder mit eigener Community'], [d, DU, 'Mitglied mit der Kennung des Gründers']]) {
        const r = await rpc(x, konto, M.eigen); pruefe(`Schnittstelle: ${wer} wird abgewiesen`, r.status === 403 && /42501/.test(r.text), JSON.stringify(r));
      }
      pruefe('… und die Nachricht steht noch', (await gibt(M.eigen)).text === 'OF23 vom Mitglied');

      await menue(p, 'eigen'); await bild(p, `of23-gruender-menue-${g}`);
      let frage = ''; p.once('dialog', (x) => { frage = x.message(); x.dismiss(); }); await text(p, loeschen).click(); await p.waitForTimeout(800);
      pruefe('Rückfrage; Abbrechen löscht nichts', /für alle in diesem Unterthema/.test(frage) && !(await gibt(M.eigen)).deleted_at, frage);
      await p.route('**/rpc/kanal_nachricht_zuruecknehmen', (r) => r.abort());
      await menue(p, 'eigen'); p.once('dialog', (x) => x.accept()); await text(p, loeschen).click();
      pruefe('Ohne Verbindung: Meldung, und die Nachricht steht wieder da', !!(await bis(() => da(text(p, 'Das Löschen hat nicht geklappt')), 6000)) && !!(await bis(hat(z(p, 'eigen'), 'OF23 vom Mitglied'))));
      await p.unroute('**/rpc/kanal_nachricht_zuruecknehmen');
      for (const [n, name] of [['eigen', 'Text'], ['foto', 'Gemeldetes Foto'], ['ort', 'Standort']]) {
        if (n === 'eigen') await menue(p, n); else await lang(p, n);
        p.once('dialog', (x) => x.accept()); await text(p, loeschen).click();
        pruefe(`${name}: leer, mit Vermerk`, !!(await bis(async () => { const r = await gibt(M[n]); return r.deleted_at && r.vom_ersteller && !r.text && !r.media_url; }, 6000)));
        for (const [x, wer] of [[p, 'Gründer'], [s, 'Absender'], [d, 'Mitglied']]) pruefe(`${name}: ${wer} liest „vom Ersteller … gelöscht“, nicht „zurückgenommen“`, !!(await bis(hat(z(x, n), VOM_ERSTELLER))) && !(await hat(z(x, n), 'zurückgenommen')()));
      }
      pruefe('Antwort zeigt „Vom Ersteller gelöscht“', !!(await bis(async () => (await hat(z(s, bezug), 'Vom Ersteller gelöscht')()) && !(await hat(z(s, bezug), 'OF23 vom Mitglied')()))));
      await bild(s, `of23-gruender-${g}`);
      const datei = async () => (await sql(`select id from storage.objects where bucket_id='media' and name='${pfad}'`)).length;
      const raeumen = () => fetch(`${BASIS}/api/medien/aufraeumen`, { method: 'POST' });
      await raeumen(); await s.waitForTimeout(6000);
      const m = (await sql(`select beleg, status from reports where target_id='${M.foto}'`))[0];
      pruefe('Gemeldetes Foto: Beleg und Datei bleiben', !!m && String(m.beleg?.medien).includes(pfad) && (await datei()) === 1, JSON.stringify(m));
      await sql(`update reports set status='erledigt' where target_id='${M.foto}' returning id`); await raeumen();
      pruefe('Nach der Entscheidung löscht der Server die Datei', !!(await bis(async () => !(await datei()), 30000)));
      await auf(s); pruefe('Nach dem Neuladen unverändert', await hat(z(s, 'eigen'), VOM_ERSTELLER)());
      await lang(p, 'eigen'); pruefe('Langes Drücken auf Gelöschtes öffnet nichts', !(await da(text(p, 'Mit Stern markieren'))));
      await menue(p, 'fremd'); pruefe('Eigene Nachricht des Gründers: Zurücknehmen, kein Löschen', (await da(text(p, 'Zurücknehmen'))) && !(await da(text(p, loeschen))));
      pruefe('Weitere Fenster ohne Fehler', !dctx.protokoll.fehler.length && !fctx.protokoll.fehler.length, dctx.protokoll.fehler[0] ?? fctx.protokoll.fehler[0]);
    } finally { await sql(`delete from communities where id='${andere}' returning id`); }
  }),
  rechte: (g) => imUnterthema(g, async ({ s, p, M, z, menue }) => {
    await menue(p, 'eigen');
    pruefe('Gründer: an fremder Nachricht kein Bearbeiten, kein Zurücknehmen', !(await da(text(p, 'Bearbeiten'))) && !(await da(text(p, 'Zurücknehmen'))));
    pruefe('… aber Antworten, Weiterleiten, Stern, Melden und Löschen', (await Promise.all(['Antworten', 'Weiterleiten', 'Mit Stern markieren', 'Melden', 'Für alle löschen'].map((t) => da(text(p, t))))).every(Boolean));
    await bild(p, `of23-menue-${g}`);
    await text(p, 'Melden').click(); await id(p, 'melden-kategorie-mobbing').click(); await id(p, 'melden-text').fill('OF23 Prüfmeldung aus dem Unterthema'); await id(p, 'melden-senden').click(); await id(p, 'melden-bestaetigung').waitFor();
    pruefe('Meldung gespeichert, mit Text als Beleg', !!(await bis(async () => (await sql(`select beleg from reports where target_type='kanal_nachricht' and target_id='${M.eigen}' and reported_by='${DU}'`))[0]?.beleg?.text === 'OF23 vom Mitglied')));
    await bild(p, `of23-gemeldet-${g}`);
    await menue(s, 'eigen'); pruefe('Eigene Nachricht: kein Melden', !(await da(text(s, 'Melden'))) && (await da(text(s, 'Zurücknehmen'))));
  }),
});
