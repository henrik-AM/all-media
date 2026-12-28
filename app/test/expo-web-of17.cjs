#!/usr/bin/env node
/**
 * OF Allein 17 im Browser, lokale Supabase, zwei Konten: Wortfilter, Hilfe in Krisen,
 * Beitritt per Einladung. Räumt eigene Zeilen weg.
 *
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-of17.cjs   (aus dem Repo)
 *   NUR=einladung|wechsel|suche|personen|kommentar|doppelt|schliessen|live|gastgeber|wiederherstellen|umfrage|beitrag|melden|hilfe|eltern|name, GROESSE=handy|desktop
 *
 * NICHT hier: Anrufen über tel: (nur Telefon), QR-Kamera (App); Datenbankregeln im Einzelnen (_probe193.js).
 */
const { randomUUID, randomBytes } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const MARKE = 'OF17-' + randomUUID().slice(0, 6);
const da = (l) => l.isVisible().catch(() => false);
const start = async (g, konto, pfad) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s, konto, pfad ? { pfad } : {}); return [ctx, s]; };
const bild = async (s, n) => { await s.waitForTimeout(500); await A.bilder(n); };
const inhalt = (s) => s.evaluate(() => document.body.innerText);
const beitrag = async (wer, satz = MARKE + ' Probe') => (await sql(`insert into posts(user_id,kind,description) values('${wer}','post','${satz}') returning id`))[0].id;
const wegBeitrag = (wer) => sql(`delete from posts where user_id='${wer}' and description like '${MARKE}%' returning id`);
const direkt = (s, tabelle, zeile) => s.evaluate(async ([url, key, t, z]) => {
  const jwt = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${t}`, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: JSON.stringify(z) });
  return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, tabelle, zeile]);
const holen = (s, pfad) => s.evaluate(async ([url, key, p]) => {
  const jwt = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${p}`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt } }); return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, pfad]);
/** Taucht ein Wort irgendwo im Netz oder im Browserspeicher auf? */
const spur = async (ctx, s, wort) => {
  const netz = ctx.protokoll.anfragen.filter((a) => decodeURIComponent(a.url.replace(/%(?![0-9a-f]{2})/gi, '')).toLowerCase().includes(wort) || (a.body || '').toLowerCase().includes(wort));
  const speicher = await s.evaluate((w) => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href]).toLowerCase().includes(w), wort);
  return { netz: netz.length, speicher };
};

/** Der Filter braucht 1,5 s; in der Zeit zweimal tippen und weiterschreiben. */
async function doppeltipp(ctx, s, wo, feld, knopf, tabelle, post) {
  await ctx.route('**/rpc/wortfilter_pruefen', async (r) => { if (r.request().method() === 'POST') await new Promise((f) => setTimeout(f, 1500)); return r.continue(); });
  await feld.fill('Nur einmal'); await knopf.dblclick(); await feld.fill('Schon weiter').catch(() => {}); await s.waitForTimeout(4500); await ctx.unroute('**/rpc/wortfilter_pruefen');
  const n = await sql(`select text from ${tabelle} where post_id='${post}'`); pruefe(`${wo}: Doppeltipp sendet einmal`, n.length === 1 && n[0].text === 'Nur einmal', JSON.stringify(n)); pruefe(`${wo}: Weitergeschriebenes bleibt`, (await feld.inputValue()) === 'Schon weiter', await feld.inputValue());
}

const GRUPPEN = {
  async einladung(g) {
    const name = 'OF17 ' + randomUUID().slice(0, 6), codes = [0, 1].map(() => [...randomBytes(16)].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''));
    const [cid, offen] = [(await sql(`insert into communities(name,visibility,created_by) values('${name}','private','${DU}') returning id`))[0].id, (await sql(`insert into communities(name,visibility,created_by) values('${name} offen','public','${DU}') returning id`))[0].id];
    const dabei = async (c = cid) => (await sql(`select 1 from community_members where community_id='${c}' and user_id='${ICH}'`)).length;
    try {
      await sql(`insert into community_members(community_id,user_id) values('${cid}','${DU}'),('${offen}','${DU}') on conflict do nothing returning user_id`);
      const kid = (await sql(`insert into community_channels(community_id,slug,name,erstellt_von) values('${offen}','of17','OF17 Thema','${DU}') returning id`))[0].id;
      await sql(`insert into einladungen(code,community_id,channel_id,erstellt_von) values('${codes[0]}','${cid}',null,'${DU}'),('${codes[1]}','${offen}','${kid}','${DU}') returning code`);
      const [ctx, s] = await start(g);
      await s.goto(`${BASIS}/?einladung=${codes[0]}`); await id(s, 'einladung-vorschau').waitFor({ timeout: 20000 });
      const t = await id(s, 'einladung-vorschau').innerText();
      pruefe('Vorschau nennt Community, Art und Mitglieder', t.includes(name) && /Private Community/.test(t) && /1 Mitglied/.test(t), t);
      pruefe('Vorschau: noch kein Mitglied', !(await dabei())); await bild(s, `of17-einladung-${g}`);
      await s.keyboard.press('Escape'); await s.waitForTimeout(500);
      if (await da(id(s, 'einladung-vorschau'))) await s.getByRole('button', { name: /Schließen|Zurück/ }).filter({ visible: true }).last().click();
      await bis(async () => !(await da(id(s, 'einladung-vorschau'))));
      pruefe('Geschlossen: kein Mitglied', !(await da(id(s, 'einladung-vorschau'))) && !(await dabei()));
      await s.goto(`${BASIS}/?einladung=${codes[1]}`); await id(s, 'einladung-vorschau').waitFor({ timeout: 20000 });
      pruefe('Unterthema steht in der Vorschau', /OF17 Thema/.test(await id(s, 'einladung-vorschau').innerText()));
      await id(s, 'formular-absenden').click();
      pruefe('Beitreten: Mitglied', !!(await bis(() => dabei(offen)))); pruefe('Beitreten: Unterthema offen, Blatt zu', !!(await bis(async () => !(await da(id(s, 'einladung-vorschau'))) && (await inhalt(s)).includes('OF17 Thema')))); await bild(s, `of17-beigetreten-${g}`);
      await sql(`insert into community_members(community_id,user_id) values('${cid}','${ICH}') returning user_id`);
      await s.goto(`${BASIS}/?einladung=${codes[0]}`);
      pruefe('Schon Mitglied: ohne Rückfrage in die Community', !!(await bis(async () => (await inhalt(s)).includes(name), 20000)) && !(await da(id(s, 'einladung-vorschau'))));
      // Mitglied laut Vorschau, in der Zwischenzeit ausgetreten: Der Link nimmt niemanden ungefragt wieder auf.
      await ctx.route('**/rpc/einladung_ansehen', async (r) => { if (r.request().method() !== 'POST') return r.continue(); const a = await r.fetch(); await sql(`delete from community_members where community_id='${cid}' and user_id='${ICH}' returning user_id`); return r.fulfill({ response: a }); });
      await s.goto(`${BASIS}/?einladung=${codes[0]}`); await bis(async () => !(await dabei()), 20000); await s.waitForTimeout(2500); await ctx.unroute('**/rpc/einladung_ansehen');
      pruefe('Zwischen Vorschau und Öffnen ausgetreten: kein stiller Beitritt', !(await dabei()));
      await s.goto(`${BASIS}/?einladung=${codes[0]}`); await id(s, 'einladung-vorschau').waitFor({ timeout: 20000 });
      await sql(`delete from einladungen where code='${codes[0]}' returning code`); await id(s, 'formular-absenden').click();
      pruefe('Zurückgezogen, während sie offen ist: Satz im Blatt, kein Mitglied', !!(await bis(() => da(id(s, 'formular-fehler')))) && !(await dabei()));
      return ctx;
    } finally { await sql(`delete from communities where id in ('${cid}','${offen}') returning id`); }
  },

  /** Rückfrage offen, ein anderer Tab wechselt das Konto, dann „Beitreten“: Das neue Konto darf nicht beitreten. */
  async wechsel(g) {
    const code = [...randomBytes(16)].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''), eigner = require('./_kontenpool').PLAETZE[(Number(process.env.AM_PLATZ || 1) % 4) + 1].pruefId;
    const cid = (await sql(`insert into communities(name,visibility,created_by) values('OF17 ${randomUUID().slice(0, 6)}','private','${eigner}') returning id`))[0].id;
    try {
      await sql(`insert into einladungen(code,community_id,channel_id,erstellt_von) values('${code}','${cid}',null,'${eigner}') returning code`);
      const [, z] = await start(g, KONTO.partner), sitzung = await z.evaluate(() => localStorage.getItem('all-media-sitzung')), [ctx, s] = await start(g);
      await s.goto(`${BASIS}/?einladung=${code}`); await id(s, 'einladung-vorschau').waitFor({ timeout: 20000 });
      // So meldet supabase-js die Anmeldung aus einem anderen Tab.
      await s.evaluate((t) => { localStorage.setItem('all-media-sitzung', t); new BroadcastChannel('all-media-sitzung').postMessage({ event: 'SIGNED_IN', session: JSON.parse(t) }); }, sitzung);
      await s.waitForTimeout(1500); await id(s, 'formular-absenden').click();
      pruefe('Konto gewechselt: Satz statt Beitritt', !!(await bis(async () => /Konto gewechselt/.test(await inhalt(s)))));
      pruefe('Konto gewechselt: niemand ist beigetreten', !(await sql(`select 1 from community_members where community_id='${cid}' and user_id in ('${ICH}','${DU}')`)).length);
      return ctx;
    } finally { await sql(`delete from communities where id='${cid}' returning id`); }
  },

  async suche(g) {
    const [ctx, s] = await start(g);
    const eintippen = async (wort) => { await id(s, 'suche-feld').fill(wort); await s.waitForTimeout(900); };
    for (const [b, a] of [['videos', 'search'], ['videos', 'landscape'], ['communities', 'search']]) {
      await A.bereich(s, b, a); await eintippen('selbstmord');
      pruefe(`${b}/${a}: Hilfe statt Treffer`, await da(id(s, 'hilfe-karte')) && !/Kein(e)? (Video|Treffer)|Nichts gefunden/.test(await inhalt(s)));
      const t = await id(s, 'hilfe-karte').innerText(); pruefe('… mit Nummern und Hinweis zur Suche', ['116 123', '116 111', '112', 'nicht gespeichert'].every((w) => t.includes(w)), t);
      await bild(s, `of17-suche-${b}-${a}-${g}`);
      await eintippen('Suicide Squad'); pruefe('… Filmtitel: normale Suche', !(await da(id(s, 'hilfe-karte'))));
    }
    await eintippen('selbst verletzen'); pruefe('„selbst verletzen“ zeigt Hilfe und geht nicht hinaus', await da(id(s, 'hilfe-karte')) && !(await spur(ctx, s, 'selbst verletzen')).netz);
    await eintippen('selbstmord'); await s.waitForTimeout(500);
    const sp = await spur(ctx, s, 'selbstmord'); pruefe('Suchwort weder im Netz noch gespeichert', !sp.netz && !sp.speicher, JSON.stringify(sp));
    await eintippen('ofsiebzehn'); await s.waitForTimeout(500);
    pruefe('Gegenprobe: ein harmloses Wort geht hinaus', (await spur(ctx, s, 'ofsiebzehn')).netz > 0);
    pruefe('Anrufen als Knopf', await (async () => { await eintippen('suizid'); return da(id(s, 'hilfe-seelsorge')); })());
    return ctx;
  },

  /** Wo man Personen oder Orte sucht: Hilfe statt Anfrage. Der Ort ginge sonst sogar an den Kartendienst. */
  async personen(g) {
    const sid = randomUUID(), GR = randomUUID(), wort = 'suizid';
    try {
      await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${sid}','${ICH}','${A.BILDADRESSE ?? `${SUPABASE}/storage/v1/object/public/media/stories/${ICH}-of17.png`}','image','',true,false,now(),now()+interval '20 hours') returning id`);
      await sql(`insert into chats(id,is_group,name,bereich,created_by) values('${GR}',true,'${MARKE} Gruppe','messenger','${ICH}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${GR}','${ICH}'),('${GR}','${DU}') returning user_id`);
      const [ctx, s] = await start(g);
      const messen = async (wo, feld, harmlos) => {
        await feld.fill(wort); if (wo === 'Standort') await feld.press('Enter'); await s.waitForTimeout(1200);
        pruefe(`${wo}: Hilfe statt Treffer`, await da(id(s, 'hilfe-karte'))); if (wo === 'Enge Freunde') pruefe('Enge Freunde: Die eigene Liste ist trotzdem da', /Deine Liste ist privat · \d+ Personen/.test(await inhalt(s))); await bild(s, `of17-hilfe-${wo.replace(/\W/g, '')}-${g}`);
        const sp = await spur(ctx, s, wort); pruefe(`${wo}: Das Wort geht nicht hinaus`, !sp.netz, JSON.stringify(sp));
        await feld.fill(harmlos); if (wo === 'Standort') await feld.press('Enter'); await s.waitForTimeout(1200);
        pruefe(`${wo}: Gegenprobe geht hinaus, Hilfe ist weg`, (await spur(ctx, s, harmlos)).netz > 0 && !(await da(id(s, 'hilfe-karte'))));
      };
      await s.goto(`${BASIS}/?bereich=settings`); await id(s, 'einstellung-videos-Enge Freunde').click(); await messen('Enge Freunde', s.getByLabel('Enge Freunde suchen').filter({ visible: true }), 'ofeng');
      await ctx.route(/nominatim|\/api\/ort/i, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
      await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + GR).click(); await id(s, 'chat-anhang').click(); await id(s, 'anhang-standort').click(); await messen('Standort', s.getByLabel('Ort oder Adresse suchen').filter({ visible: true }), 'ofort');
      await s.goto(`${BASIS}/?bereich=videos&ansicht=home`); await A.angemeldet(s); await id(s, 'story-' + sid).click(); await id(s, 'story-betrachter').waitFor(); await s.getByLabel('Mehr', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'story-option-bearbeiten').click(); await id(s, 'story-speichern').waitFor();
      await s.getByLabel('Personen markieren').click(); await messen('Story-Markierung', s.getByLabel('Person suchen'), 'ofstory');
      await s.getByLabel('Person suchen').fill(wort); await s.waitForTimeout(400); const hoch = (await s.getByLabel('Person suchen').boundingBox()).height; pruefe('Story-Markierung: Suchfeld bleibt neben der Hilfe voll hoch', hoch >= 40, String(hoch));
      return ctx;
    } finally { await sql(`delete from stories where id='${sid}' returning id`); await sql(`delete from chats where id='${GR}' returning id`); }
  },

  async kommentar(g) {
    const pid = await beitrag(ICH); const zeilen = () => sql(`select id, text from comments where post_id='${pid}' order by created_at`);
    try {
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'home');
      await id(s, 'beitrag-kommentar-' + pid).click(); const feld = id(s, 'kommentar-eingabe');
      await feld.fill('So ein Hurensohn'); await id(s, 'kommentar-senden').click();
      pruefe('Gesperrtes Wort: Satz, Entwurf bleibt', !!(await bis(async () => (await inhalt(s)).includes('geht hier nicht'))) && (await feld.inputValue()) === 'So ein Hurensohn'); await bild(s, `of17-wortfilter-${g}`);
      pruefe('… nichts gespeichert', !(await zeilen()).length);
      const d = await direkt(s, 'comments', { post_id: pid, user_id: ICH, text: 'H u r e n s o h n Hurensohn' }); pruefe('Am Client vorbei: Datenbank lehnt ab', d.status === 400 && /wortfilter/.test(d.text) && !(await zeilen()).length, JSON.stringify(d));
      await feld.fill('Schöne Spastik-Reportage'); await id(s, 'kommentar-senden').click(); pruefe('Harmloses geht durch', !!(await bis(async () => (await zeilen()).length === 1)) && !(await da(id(s, 'hilfe-karte'))));
      const vorher = (await sql(`select count(*)::int n from notifications where created_at > now() - interval '1 minute' and text ilike '%leben%'`))[0].n;
      await feld.fill('Ich will nicht mehr leben'); await id(s, 'kommentar-senden').click();
      pruefe('Krise: Kommentar steht, Hilfe erscheint', !!(await bis(() => da(id(s, 'hilfe-karte')))) && (await zeilen()).length === 2); await bild(s, `of17-kommentar-hilfe-${g}`);
      await id(s, 'hilfe-schliessen').click(); pruefe('Hilfe lässt sich schließen', !!(await bis(async () => !(await da(id(s, 'hilfe-karte'))))));
      pruefe('Keine Mitteilung darüber', (await sql(`select count(*)::int n from notifications where created_at > now() - interval '1 minute' and text ilike '%leben%'`))[0].n === vorher);
      return ctx;
    } finally { await wegBeitrag(ICH); }
  },

  /** Der Filter antwortet langsam: zweimal tippen und weiterschreiben. Danach ein anderer Beitrag. */
  async doppelt(g) {
    const pid = await beitrag(ICH), zwei = await beitrag(ICH, MARKE + ' Zweiter');
    try {
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'home');
      await id(s, 'beitrag-kommentar-' + pid).click(); const feld = id(s, 'kommentar-eingabe');
      await doppeltipp(ctx, s, 'Kommentar', feld, id(s, 'kommentar-senden'), 'comments', pid);
      await feld.fill('Ich will nicht mehr leben'); await id(s, 'kommentar-senden').click(); await bis(() => da(id(s, 'hilfe-karte')));
      await s.keyboard.press('Escape'); await bis(async () => !(await da(feld))); if (await da(feld)) await s.mouse.click(5, 5); await bis(async () => !(await da(feld)));
      await id(s, 'beitrag-kommentar-' + zwei).click(); await feld.waitFor(); await s.waitForTimeout(800); pruefe('Hilfe hängt nicht am nächsten Beitrag', !(await da(id(s, 'hilfe-karte'))));
      return ctx;
    } finally { await wegBeitrag(ICH); }
  },

  /** Senden und das Blatt schließen, bevor der Filter antwortet: Der Kommentar geht trotzdem hinaus, auch als Antwort. */
  async schliessen(g) {
    const pid = await beitrag(ICH), zwei = await beitrag(ICH, MARKE + ' Zweiter');
    try {
      const wurzel = (await sql(`insert into comments(post_id,user_id,text) values('${pid}','${DU}','Wurzel') returning id`))[0].id;
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'home'); const feld = id(s, 'kommentar-eingabe');
      await ctx.route('**/rpc/wortfilter_pruefen', async (r) => { if (r.request().method() === 'POST') await new Promise((f) => setTimeout(f, 2500)); return r.continue(); });
      await id(s, 'beitrag-kommentar-' + pid).click(); await id(s, 'kommentar-antworten-' + wurzel).click(); await feld.fill('Ich will nicht mehr leben'); await id(s, 'kommentar-senden').click();
      await s.keyboard.press('Escape'); await bis(async () => !(await da(feld)), 2000); await id(s, 'beitrag-kommentar-' + zwei).click(); await feld.waitFor(); await feld.fill('Entwurf zwei'); await s.waitForTimeout(4500);
      const n = await sql(`select post_id, reply_to from comments where user_id='${ICH}' and post_id in ('${pid}','${zwei}')`);
      pruefe('Blatt vorher geschlossen: genau ein Kommentar am richtigen Beitrag', n.length === 1 && n[0].post_id === pid, JSON.stringify(n)); pruefe('… als Antwort', n[0]?.reply_to === wurzel, JSON.stringify(n));
      pruefe('Der nächste Beitrag bleibt unberührt', (await feld.inputValue()) === 'Entwurf zwei' && !(await da(id(s, 'hilfe-karte'))), await feld.inputValue()); return ctx;
    } finally { await wegBeitrag(ICH); }
  },

  async live(g) {
    let live;
    try {
      const [ctx, s] = await start(g);
      live = (await sql(`insert into posts(user_id,kind,format,title,media_url,duration) select '${DU}','clip','live','${MARKE} Live',media_url,'0:55' from posts where kind='clip' and media_url is not null limit 1 returning id`))[0].id;
      await s.goto(`${BASIS}/?beitrag=${live}`); await text(s, 'Kommentieren …').waitFor({ timeout: 20000 }); await text(s, 'Kommentieren …').click();
      const f2 = s.getByPlaceholder('Etwas sagen …').filter({ visible: true }).last(); await doppeltipp(ctx, s, 'Live', f2, s.getByLabel('Senden', { exact: true }).filter({ visible: true }).last(), 'stream_comments', live);
      await f2.fill('Ich will nicht mehr leben'); await s.getByLabel('Senden', { exact: true }).filter({ visible: true }).last().click();
      pruefe('Live: Krisenwort zeigt Hilfe', !!(await bis(() => da(id(s, 'hilfe-karte'))))); await bild(s, `of17-live-hilfe-${g}`);
      return ctx;
    } finally { if (live) await sql(`delete from posts where id='${live}' returning id`); }
  },

  /** Die Person, die sendet: derselbe Doppeltipp in ihrer eigenen Kommentarspalte. */
  async gastgeber(g) {
    const weg = () => sql(`delete from posts where user_id='${ICH}' and title='Livestream' returning id`);
    try {
      await weg(); const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-livestream').click();
      const pid = await bis(async () => (await sql(`select id from posts where user_id='${ICH}' and format='live' and title='Livestream'`))[0]?.id); await text(s, 'Noch keine Kommentare.').waitFor();
      await doppeltipp(ctx, s, 'Gastgeber', s.getByPlaceholder('Etwas sagen …').filter({ visible: true }).last(), s.getByPlaceholder('Etwas sagen …').filter({ visible: true }).last().locator('xpath=following-sibling::*[1]'), 'stream_comments', pid);
      const f3 = s.getByPlaceholder('Etwas sagen …').filter({ visible: true }).last(); await f3.fill('Ich will nicht mehr leben'); await f3.locator('xpath=following-sibling::*[1]').click();
      pruefe('Gastgeber: Krisenwort zeigt Hilfe', !!(await bis(() => da(id(s, 'hilfe-karte'))))); await bild(s, `of17-gastgeber-hilfe-${g}`);
      return ctx;
    } finally { await weg(); await sql(`update profiles set live=null where id='${ICH}' returning id`); }
  },

  /**
   * Alter Kommentar mit Listenwort: gemeldet, entfernt, Beschwerde, wiederhergestellt. Verfasst hat
   * ihn das Partnerkonto, gemeldet das Prüfkonto, entschieden ein drittes; alles über die Schnittstelle.
   */
  async wiederherstellen(g) {
    const pid = await beitrag(ICH), wort = 'Alter Satz mit Hurensohn', { PLAETZE } = require('./_kontenpool');
    const dritter = PLAETZE[(Number(process.env.AM_PLATZ || 1) % 4) + 1], modId = dritter.pruefId;
    try {
      const kid = (await sql(`insert into comments(post_id,user_id,text) values('${pid}','${DU}','${wort}') returning id`))[0].id;
      const [ctx, s] = await start(g), [, d] = await start(g, KONTO.partner), m = await (await A.fenster(g)).newPage();
      await A.anmelden(m, { email: dritter.pruef, passwort: dritter === PLAETZE[1] ? KONTO.pruef.passwort : require('node:fs').readFileSync(require('node:path').join(__dirname, '../.env.local'), 'utf8').match(/^AM_POOL_PASS=(.*)$/m)[1].trim() });
      const liest = async (x) => JSON.parse((await holen(x, `comments?id=eq.${kid}&select=text`)).text)[0]?.text ?? null;
      pruefe('Vorher lesen beide den alten Kommentar', (await liest(s)) === wort && (await liest(d)) === wort);
      const gemeldet = await direkt(s, 'rpc/inhalt_melden', { p_art: 'comment', p_ziel: kid, p_kategorie: 'hass', p_begruendung: 'Probe Wiederherstellung nach Beschwerde', p_gutglaeubig: true });
      const mid = (await sql(`select id from reports where target_id='${kid}' and reported_by='${ICH}'`))[0]?.id; pruefe('Gemeldet', gemeldet.status === 200 && !!mid, gemeldet.text);
      await sql(`insert into moderatoren(user_id) values('${modId}') returning user_id`);
      const ent = await direkt(m, 'rpc/meldung_entscheiden', { p_id: mid, p_massnahme: 'entfernen', p_begruendung: 'Probe: Das ist eine Beleidigung.', p_grundlage: 'regeln' });
      pruefe('Entfernt: niemand liest ihn mehr', /"ok": ?true/.test(ent.text) && (await liest(s)) === null, ent.text);
      const wid = await direkt(d, 'rpc/entscheidung_widersprechen', { p_meldung: mid, p_text: 'Probe: Das war ein Zitat, bitte noch einmal ansehen.' });
      const bid = (await sql(`select id from beschwerden where meldung_id='${mid}'`))[0]?.id; pruefe('Beschwerde angekommen', !!bid, wid.text);
      const auf = await direkt(m, 'rpc/beschwerde_entscheiden', { p_id: bid, p_ergebnis: 'aufgehoben', p_begruendung: 'Probe: Das Zitat ist zulässig.' });
      pruefe('Aufgehoben: beide lesen den alten Text wieder', /"ok": ?true/.test(auf.text) && (await liest(s)) === wort && (await liest(d)) === wort, auf.text);
      await A.bereich(s, 'videos', 'home'); await id(s, 'beitrag-kommentar-' + pid).click(); pruefe('Er steht wieder im Kommentarblatt', !!(await bis(() => da(s.getByText(wort).filter({ visible: true }).last())))); await bild(s, `of17-wiederhergestellt-${g}`);
      const neu = await direkt(d, 'comments', { post_id: pid, user_id: DU, text: wort }); pruefe('Danach gilt der Filter weiter', neu.status >= 400 && /geht hier nicht/.test(neu.text), neu.text);
      const lang = await direkt(d, 'comments', { post_id: pid, user_id: DU, text: 'a '.repeat(500000) }); pruefe('1 Mio. Zeichen: abgelehnt mit Satz', lang.status >= 400 && /zu lang/.test(lang.text), lang.text.slice(0, 200));
      return ctx;
    } finally {
      await sql(`delete from moderatoren where user_id='${modId}' returning user_id`); await sql(`delete from notifications where user_id in ('${ICH}','${DU}') and created_at > now() - interval '3 minutes' and text ilike '%Probe: Das%' returning id`);
      await sql(`delete from beschwerden where text like 'Probe: Das war ein Zitat%' returning id`); await sql(`delete from reports where reported_by='${ICH}' and target_type='comment' and reason='Probe Wiederherstellung nach Beschwerde' returning id`);
      await wegBeitrag(ICH);
    }
  },

  async umfrage(g) {
    const zeilen = () => sql(`select id from posts where user_id='${ICH}' and description like '${MARKE}%'`);
    try {
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-umfrage').click();
      await id(s, 'formular-frage').fill(MARKE + ' du Hurensohn'); await id(s, 'formular-a1').fill('Ja'); await id(s, 'formular-a2').fill('Nein'); await id(s, 'formular-absenden').click();
      pruefe('Umfrage: Satz im Blatt, Text bleibt', !!(await bis(async () => /geht hier nicht/.test(await id(s, 'formular-fehler').innerText({ timeout: 500 }).catch(() => '')), 8000)) && /Hurensohn/.test(await id(s, 'formular-frage').inputValue({ timeout: 500 }).catch(() => '')) && !(await zeilen()).length); await bild(s, `of17-umfrage-${g}`);
      await id(s, 'formular-frage').fill(MARKE + ' ich will nicht mehr leben', { timeout: 3000 }); await id(s, 'formular-absenden').click();
      pruefe('Umfrage: veröffentlicht, Hilfe erscheint', !!(await bis(() => da(id(s, 'hilfe-karte')), 15000)) && (await zeilen()).length === 1 && (await sql(`select 1 from polls where traeger_id='${(await zeilen())[0].id}'`)).length === 1);
      return ctx;
    } finally { await wegBeitrag(ICH); }
  },

  async beitrag(g) {
    try {
      const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'profile');
      await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-post').click(); await id(s, 'kamera-galerie').waitFor();
      const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'kamera-galerie').click()]); await wahl.setFiles({ name: 'of17.png', mimeType: 'image/png', buffer: A.BILD });
      await id(s, 'medium-weiter').click(); await text(s, 'Weiter zur Beschreibung').click();
      await id(s, 'formular-beschreibung').fill(MARKE + ' du Hurensohn'); await text(s, 'Nein').click();
      const hoch = () => ctx.protokoll.anfragen.filter((a) => /storage\/v1\/object|\/api\/upload/.test(a.url) && a.method !== 'GET').length; const vor = hoch();
      await id(s, 'formular-absenden').click();
      pruefe('Beitrag: Satz im Blatt, Text bleibt', !!(await bis(async () => /geht hier nicht/.test(await id(s, 'formular-fehler').innerText().catch(() => '')))) && /Hurensohn/.test(await id(s, 'formular-beschreibung').inputValue())); await bild(s, `of17-beitrag-${g}`);
      pruefe('… nichts hochgeladen, nichts gespeichert', hoch() === vor && !(await sql(`select 1 from posts where user_id='${ICH}' and description like '${MARKE}%'`)).length);
      await id(s, 'formular-beschreibung').fill(MARKE + ' ich will nicht mehr leben'); await id(s, 'formular-absenden').click();
      pruefe('Krise: Beitrag veröffentlicht, Hilfe erscheint', !!(await bis(() => da(id(s, 'hilfe-karte')), 20000)) && (await sql(`select 1 from posts where user_id='${ICH}' and description like '${MARKE}%'`)).length === 1); await bild(s, `of17-beitrag-hilfe-${g}`);
      return ctx;
    } finally { await wegBeitrag(ICH); }
  },

  async melden(g) {
    const pid = await beitrag(DU);
    try {
      const [ctx, s] = await start(g);
      const bis2 = async (kat) => {
        await s.goto(`${BASIS}/?beitrag=${pid}`); await id(s, 'beitrag-mehr-' + pid).click(); await s.getByText(/^(Beitrag )?[Mm]elden/).filter({ visible: true }).last().click();
        await id(s, 'melden-kategorie-' + kat).click(); await s.getByRole('textbox').filter({ visible: true }).last().fill(MARKE + ' Probe Meldung, bitte nicht beachten'); await id(s, 'melden-senden').click(); await id(s, 'melden-bestaetigung').waitFor();
      };
      await bis2('selbstverletzung'); pruefe('Nach Meldung wegen Selbstverletzung: Hilfe offen', await da(id(s, 'hilfe-karte'))); await bild(s, `of17-melden-hilfe-${g}`);
      await sql(`delete from reports where reported_by='${ICH}' and target_id='${pid}' returning id`);
      await bis2('betrug_spam'); pruefe('Nach anderer Meldung: Hilfe-Knopf', await da(id(s, 'melden-hilfe')) && !(await da(id(s, 'hilfe-karte')))); await bild(s, `of17-melden-knopf-${g}`);
      await id(s, 'melden-hilfe').click(); pruefe('… öffnet die Hilfe im selben Blatt', await da(id(s, 'hilfe-karte')) && await da(id(s, 'melden-bestaetigung')));
      return ctx;
    } finally { await sql(`delete from reports where reported_by='${ICH}' and target_id='${pid}' returning id`).catch((e) => console.log('       Aufräumen:', e.message)); await wegBeitrag(DU); }
  },

  async hilfe(g) {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    await text(s, 'Hilfebereich').scrollIntoViewIfNeeded(); await text(s, 'Hilfebereich').click(); await id(s, 'hilfe-knopf').waitFor(); await bild(s, `of17-hilfebereich-${g}`);
    pruefe('Hilfe-Knopf oben, noch zu', !(await da(id(s, 'hilfe-karte')))); await id(s, 'hilfe-knopf').click(); pruefe('… öffnet die Hilfe', await da(id(s, 'hilfe-karte')) && await da(id(s, 'hilfe-chat'))); await bild(s, `of17-hilfebereich-offen-${g}`);
    await id(s, 'hilfe-knopf').click(); await s.getByRole('textbox').filter({ visible: true }).last().fill('ritzen'); pruefe('Suche im Hilfebereich: Hilfe', !!(await bis(() => da(id(s, 'hilfe-karte'))))); return ctx;
  },

  async name(g) {
    const alt = (await sql(`select name, handle from profiles where id='${ICH}'`))[0];
    const [ctx, s] = await start(g); const d = await s.evaluate(async ([url, key, ich]) => {
      const jwt = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token; const kopf = { apikey: key, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' };
      const r = await fetch(`${url}/rest/v1/profiles?id=eq.${ich}`, { method: 'PATCH', headers: kopf, body: JSON.stringify({ name: 'Hurensohn' }) }); return { status: r.status, text: await r.text() };
    }, [SUPABASE, process.env.SUPABASE_ANON_KEY, ICH]);
    pruefe('Name am Client vorbei: abgelehnt', d.status === 400 && /wortfilter/.test(d.text), JSON.stringify(d));
    await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-bearbeiten').click();
    await id(s, 'formular-name').fill('Hurensohn'); await id(s, 'formular-absenden').click();
    pruefe('Name: Satz im Blatt', !!(await bis(async () => /geht hier nicht/.test(await inhalt(s)))), (await inhalt(s)).slice(0, 300)); await bild(s, `of17-name-${g}`);
    await id(s, 'formular-name').fill(alt.name); await id(s, 'profil-weitere-einstellungen').click(); await id(s, 'profilseite').waitFor(); await text(s, 'Benutzername').click();
    await id(s, 'profilseite-feld-benutzername').getByRole('textbox').last().fill('hurensohn_7'); await s.waitForTimeout(1200); await id(s, 'profilseite-fertig').click();
    pruefe('Benutzername: Satz auf der Seite', !!(await bis(async () => /geht hier nicht/.test(await inhalt(s)))), (await inhalt(s)).slice(0, 300)); await bild(s, `of17-benutzername-${g}`);
    const neu = (await sql(`select name, handle from profiles where id='${ICH}'`))[0]; pruefe('Profil unverändert', neu.name === alt.name && neu.handle === alt.handle, JSON.stringify(neu)); return ctx;
  },

  async eltern(g) {
    // Die Verknüpfung ist nur Kulisse: ein Kinderkonto in der Antwort des Servers.
    const ctx = await A.fenster(g); await ctx.route('**/rest/v1/rpc/**', async (r) => { const a = await r.fetch().catch(() => null); if (!a) return r.abort(); const t = await a.text(); if (!/"kinder":\s*\[/.test(t)) return r.fulfill({ response: a, body: t });
      const j = JSON.parse(t); j.kinder = [{ id: DU, name: 'Probe Kind', handle: '@probe_kind' }]; return r.fulfill({ response: a, body: JSON.stringify(j) }); });
    const s = await ctx.newPage(); await A.anmelden(s); await A.bereich(s, 'settings'); await text(s, 'Bildschirmzeit').click(); await text(s, 'Bildschirmzeit meiner Kinder').click();
    pruefe('Eltern-Bereich: Elterntelefon', !!(await bis(() => da(id(s, 'hilfe-elternbereich')))) && /0800 111 0 550/.test(await id(s, 'hilfe-elternbereich').innerText())); await bild(s, `of17-eltern-${g}`); return ctx;
  },
};
A.laufen(GRUPPEN);
