#!/usr/bin/env node
/**
 * Paket OF Allein 21 im Browser, lokale Supabase: Speichern, solange das Konto noch lädt;
 * eigenes Profil hinter den ersten 500; Drehwalze mit Mausrad und Finger; Stern und
 * Weiterleiten im Unterthema; Zuschauerzahl und Wortfilter im Livestream (zwei Konten).
 *
 *   npm run test:expo-web-of21    (NUR=start|gescheitert|profil500|walze|kanal|live, GROESSE=handy|desktop)
 */
const { randomUUID } = require('node:crypto');
const Krypto = require('../../gemeinsam/krypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const da = (l) => l.isVisible().catch(() => false);
const bild = async (s, n) => { await s.waitForTimeout(500); await A.bilder(n); };
const LAEDT = /laden noch|lädt noch/;
const eigen = async (spalten) => (await sql(`select ${spalten} from profiles where id='${ICH}'`))[0];
/** Die große Profilabfrage beim Start; einzelne Profile (`id=eq.`/`id=in.`) laufen weiter. */
const profilListe = (u) => u.href.startsWith(SUPABASE) && u.pathname === '/rest/v1/profiles' && u.searchParams.get('limit') === '500';
const einstellungen = async (s) => { await s.goto(`${BASIS}/?bereich=settings`); await id(s, 'einstellungen-konto').waitFor({ timeout: 20000 }); };
const nummerAendern = async (s, n) => { await id(s, 'einstellung-konto-Telefonnummer ändern').click(); await id(s, 'formular-nummer').fill(n); await id(s, 'formular-absenden').click(); };
const neueNummer = () => '+4915550182' + String(Math.floor(Math.random() * 900) + 100);

const GRUPPEN = {
  async start(g) {
    const vor = await eigen('phone, bio, link, name');
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let los, gehalten = 0; const halt = new Promise((r) => { los = r; });
    await ctx.route(profilListe, async (r) => { gehalten++; await halt; await r.continue().catch(() => {}); });
    try {
      await einstellungen(s);
      pruefe('Das Konto lädt wirklich noch', !!(await bis(() => gehalten > 0)));
      const neu = neueNummer(); await nummerAendern(s, neu);
      pruefe('Telefonnummer wird gespeichert, obwohl das Konto noch lädt', !!(await bis(async () => (await eigen('phone')).phone === neu)), (await eigen('phone')).phone);
      pruefe('Kein „Dafür musst du angemeldet sein“', !(await da(text(s, 'Dafür musst du angemeldet sein', false))));
      await bild(s, `of21-start-${g}`);
      await id(s, 'einstellung-konto-Profil bearbeiten').click(); await id(s, 'profilseite-bio').click();
      pruefe('Biografie öffnet vor dem Laden nicht leer, sondern sagt warum', !!(await bis(() => da(text(s, LAEDT)))) && !(await da(id(s, 'profilseite-eingabe'))));
      await bild(s, `of21-start-profil-${g}`);
      los();
      pruefe('Nach dem Laden steht der gespeicherte Name da', !!(await bis(async () => (await id(s, 'profilseite-name').innerText()).includes(vor.name))));
      await s.waitForTimeout(500); await id(s, 'profilseite-bio').click();
      pruefe('… und die Biografie ist vorbelegt', (await id(s, 'profilseite-eingabe').inputValue()) === (vor.bio ?? ''));
      const nach = await eigen('bio, link, name');
      pruefe('Name, Biografie und Link unverändert', nach.bio === vor.bio && nach.link === vor.link && nach.name === vor.name);
    } finally { los(); await sql(`update profiles set phone='${vor.phone}' where id='${ICH}' returning id`); }
    // Kontowechsel: bis der Bestand des zweiten Kontos da ist, steht nichts vom ersten da.
    await A.bereich(s, 'messenger', 'chats').catch(() => {});
    await s.goto(BASIS); await A.angemeldet(s); await ctx.unroute(profilListe);
    await A.bereich(s, 'settings'); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-hinzufuegen').click();
    let los2; const halt2 = new Promise((r) => { los2 = r; });
    await ctx.route(profilListe, async (r) => { await halt2; await r.continue().catch(() => {}); });
    await id(s, 'konto-email').fill(KONTO.partner.email); await id(s, 'konto-passwort').fill(KONTO.partner.passwort); await id(s, 'konto-absenden').click();
    await bis(async () => (await A.aktivesKonto(s)) === DU, 20000); await s.waitForTimeout(1500);
    await s.evaluate(() => 0); await A.bereich(s, 'videos', 'profile').catch(() => {});
    const handle = KONTO.pruef.handle.replace('@', '');
    pruefe('Zweites Konto lädt: nichts vom ersten Konto zu sehen', !(await s.locator('body').innerText()).includes('@' + handle));
    await bild(s, `of21-wechsel-${g}`); los2();
    pruefe('Danach steht das zweite Konto da', !!(await bis(async () => (await id(s, 'profil-handle').innerText().catch(() => '')).includes(KONTO.partner.handle.replace('@', '')), 20000)));
    return ctx;
  },
  async gescheitert(g) {
    const vor = await eigen('phone, bio');
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    await ctx.route(profilListe, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }));
    try {
      await einstellungen(s); await s.waitForTimeout(2500);
      const neu = neueNummer(); await nummerAendern(s, neu);
      pruefe('Bestand gescheitert: Telefonnummer geht trotzdem', !!(await bis(async () => (await eigen('phone')).phone === neu)));
      await id(s, 'einstellung-konto-Profil bearbeiten').click(); await id(s, 'profilseite-bio').click();
      pruefe('Biografie sagt, dass die Daten fehlen', !!(await bis(() => da(text(s, /konnten nicht geladen werden/)))) && !(await da(id(s, 'profilseite-eingabe'))));
      await bild(s, `of21-gescheitert-${g}`);
      pruefe('Biografie unverändert', (await eigen('bio')).bio === vor.bio);
    } finally { await sql(`update profiles set phone='${vor.phone}' where id='${ICH}' returning id`); }
    return ctx;
  },
  async profil500(g) {
    const vor = await eigen('name, handle, bio');
    const zahl = (await sql(`select beitraege from profile_zahlen where id='${ICH}'`))[0].beitraege;
    const neuBio = 'OF21 ' + Date.now();
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let ohne = 0;
    // Wie bei mehr als 500 Profilen: Jede Liste ohne eigene Kennung lässt die eigene Zeile weg.
    await ctx.route((u) => u.href.startsWith(SUPABASE) && /^\/rest\/v1\/(profiles|profile_zahlen)$/.test(u.pathname) && !u.searchParams.has('id'), async (r) => {
      const a = await r.fetch(), z = await a.json().catch(() => null);
      if (Array.isArray(z)) { const rest = z.filter((x) => x.id !== ICH); if (rest.length < z.length) ohne++; return r.fulfill({ response: a, json: rest }); }
      return r.fulfill({ response: a });
    });
    try {
      await s.goto(`${BASIS}/?bereich=videos&ansicht=profile`); await id(s, 'profil-name').waitFor({ timeout: 20000 });
      pruefe('Eigene Zeile fehlt in den Listen', !!(await bis(() => ohne >= 2)), String(ohne));
      pruefe('Eigener Name steht trotzdem da', !!(await bis(async () => (await id(s, 'profil-name').innerText()).includes(vor.name))), await id(s, 'profil-name').innerText());
      pruefe('Beitragszahl stimmt', (await s.locator('body').innerText()).includes(String(zahl)));
      await text(s, 'Profil bearbeiten').click();
      pruefe('„Profil bearbeiten“ öffnet mit gespeicherter Biografie', !!(await bis(async () => (await da(id(s, 'formular-bio'))) && (await id(s, 'formular-bio').inputValue()) === (vor.bio ?? ''))));
      await bild(s, `of21-500-${g}`);
      await id(s, 'formular-bio').fill(neuBio); await id(s, 'formular-absenden').click();
      pruefe('Biografie wird gespeichert', !!(await bis(async () => (await eigen('bio')).bio === neuBio)));
      await einstellungen(s); await id(s, 'einstellung-konto-Profil bearbeiten').click();
      pruefe('Auch „Profil bearbeiten“ in den Einstellungen ist gefüllt', !!(await bis(async () => (await id(s, 'profilseite-bio').innerText()).includes(neuBio))));
    } finally { await sql(`update profiles set bio=${vor.bio === null ? 'null' : `'${vor.bio.replace(/'/g, "''")}'`} where id='${ICH}' returning id`); }
    return ctx;
  },
  async walze(g) {
    const regeln = async () => (await sql(`select regeln->'gesamt' g from bildschirmzeit_regeln where user_id='${ICH}'`))[0]?.g;
    await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`);
    await sql(`insert into bildschirmzeit_regeln(user_id,regeln) values('${ICH}','{"gesamt":{"werktag":60,"wochenende":60}}') returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    try {
      await einstellungen(s); await s.getByRole('button', { name: /^Limits/ }).first().click();
      await id(s, 'bz-feld-gw').click();
      const walze = (t) => id(s, `bz-walze-gw-${t}`), speichern = id(s, 'bz-speichern-gw');
      const an = async () => (await speichern.getAttribute('aria-disabled')) !== 'true';
      await walze('std').waitFor(); await s.waitForTimeout(600);
      pruefe('Unverändert: „Speichern“ gesperrt', !(await an()));
      const rad = async (t, y) => { const k = await walze(t).boundingBox(); await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.wheel(0, y); };
      const mitte = (t) => walze(t).evaluate((e) => { const r = [...e.querySelectorAll('div')].find((x) => x.scrollHeight > x.clientHeight + 20 && getComputedStyle(x).overflowY !== 'visible'); return r.scrollTop / 40; });
      await rad('std', 90);
      pruefe('Nach dem Mausrad ist „Speichern“ frei', !!(await bis(an, 3000)));
      await s.waitForTimeout(700);
      const m = await mitte('std'); pruefe('Walze steht auf einer ganzen Zeile', m === 3, String(m));
      await bild(s, `of21-walze-${g}`);
      // Beide Walzen kurz nacheinander: keine Wahl geht verloren.
      await rad('std', -40); await rad('min', 200); await s.waitForTimeout(1200);
      await speichern.click();
      const std = await bis(async () => { const r = await regeln(); return r?.werktag !== 60 && r; });
      pruefe('Beide Walzen: gespeichert ist 2 Std. 5 Min.', std?.werktag === 125, JSON.stringify(std));
      // Untergrenze: 0 Std. 0 Min. gibt es nicht, die Walze zeigt den gültigen Wert.
      await id(s, 'bz-feld-gwe').click(); await s.waitForTimeout(500);
      const we = (t) => id(s, `bz-walze-gwe-${t}`); const k = await we('std').boundingBox();
      await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.wheel(0, -400); await s.waitForTimeout(1500);
      await id(s, 'bz-speichern-gwe').click();
      const klein = await bis(async () => { const r = await regeln(); return r?.wochenende !== 60 && r; });
      const gezeigt = await we('min').getAttribute('aria-valuetext').catch(() => null);
      pruefe('Untergrenze: gespeichert ist, was die Walze zeigt', klein?.wochenende > 0, `${JSON.stringify(klein)} ${gezeigt}`);
      if (g === 'handy') {
        await einstellungen(s); await s.getByRole('button', { name: /^Limits/ }).first().click(); await id(s, 'bz-feld-gw').click(); await s.waitForTimeout(600);
        const q = await walze('std').boundingBox(), cdp = await ctx.newCDPSession(s);
        const x = Math.round(q.x + q.width / 2), y = Math.round(q.y + q.height / 2);
        const zeig = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
        await zeig('touchStart', y); for (let i = 1; i <= 12; i++) { await zeig('touchMove', y - i * 6); await s.waitForTimeout(20); }
        const vorher = await an(); await s.waitForTimeout(500);
        pruefe('Finger liegt noch auf: Walze springt nicht weg', !vorher && !(await an()));
        await zeig('touchEnd', y);
        pruefe('Nach dem Loslassen ist „Speichern“ frei', !!(await bis(an, 3000)));
      }
    } finally { await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`); }
    return ctx;
  },
  async kanal(g) {
    const [GR, ZW, COMM, KANAL, ORT, BEITRAG] = Array.from({ length: 6 }, randomUUID);
    const M = Object.fromEntries(['text', 'foto', 'video', 'datei', 'ort', 'beitrag', 'kontakt', 'eigen'].map((n) => [n, randomUUID()]));
    const pfad = (n) => `messages/${DU}-of21-${COMM.slice(0, 8)}.${n}`, adresse = (n) => `${SUPABASE}/storage/v1/object/public/media/${pfad(n)}`;
    const alteZweier = `select c.id from chats c where not c.is_group and c.bereich='messenger' and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')`;
    const weg = async () => { for (const q of [`delete from chats where id in ('${GR}','${ZW}') returning id`, `delete from communities where id='${COMM}' returning id`, `delete from posts where id='${BEITRAG}' returning id`, `delete from places where id='${ORT}' returning id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message)); };
    const ctx = await A.fenster(g), s = await ctx.newPage(), pctx = await A.fenster(g), p = await pctx.newPage();
    try {
      await sql(`delete from chats where id in (${alteZweier}) returning id`);
      await Promise.all([A.anmelden(p, KONTO.partner), A.anmelden(s)]); // Beide Schlüssel müssen da sein, bevor verschlossen wird.
      for (const [n, art, inhalt] of [['png', 'image/png', A.BILD], ['mp4', 'video/mp4', A.BILD], ['pdf', 'image/jpeg' /* wie web/server/medien.js lokal */, Buffer.from(Krypto.dokumentEinpacken(new Uint8Array(Buffer.from('%PDF-1.4 of21'))))]]) {
        const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad(n)}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': art, 'x-upsert': 'true' }, body: inhalt });
        if (!r.ok) throw new Error(await r.text());
      }
      await sql(`insert into chats(id,is_group,name,bereich,created_by) values('${GR}',true,'OF21 Gruppe','messenger','${ICH}'),('${ZW}',false,null,'messenger','${ICH}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) select c,u from unnest(array['${GR}','${ZW}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u returning user_id`);
      await sql(`insert into communities(id,name,created_by) values('${COMM}','OF21 ${COMM.slice(0, 5)}','${DU}') returning id`);
      await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
      await sql(`insert into community_channels(id,community_id,name,slug) values('${KANAL}','${COMM}','sterne','sterne') returning id`);
      await sql(`insert into places(id,name) values('${ORT}','OF21 Ort') returning id`);
      await sql(`insert into posts(id,user_id,kind,title,description) values('${BEITRAG}','${DU}','post','OF21','OF21 Beitrag') returning id`);
      const zeile = (n, w) => sql(`insert into community_channel_messages(id,channel_id,sender_id,text,media_url,media_type,file_name,file_size,place_id,shared_post_id,contact_user_id) values('${M[n]}','${KANAL}','${w.von || DU}','${w.text || ''}',${w.url ? `'${w.url}'` : 'null'},${w.art ? `'${w.art}'` : 'null'},${w.name ? `'${w.name}',13` : 'null,null'},${w.ort ? `'${ORT}'` : 'null'},${w.beitrag ? `'${BEITRAG}'` : 'null'},${w.kontakt ? `'${DU}'` : 'null'}) returning id`);
      await zeile('text', { text: 'OF21 Text' }); await zeile('eigen', { text: 'OF21 Eigener', von: ICH });
      await zeile('foto', { url: adresse('png'), art: 'image' }); await zeile('video', { url: adresse('mp4'), art: 'video' });
      await zeile('datei', { url: adresse('pdf'), art: 'file', name: 'of21.pdf' }); await zeile('ort', { ort: true });
      await zeile('beitrag', { beitrag: true, text: 'OF21 Beitrag' }); await zeile('kontakt', { kontakt: true, text: 'Kontakt' });

      const kanal = async () => { await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + KANAL).click(); await id(s, 'nachricht-' + M.text).waitFor({ timeout: 20000 }); await s.waitForTimeout(600); };
      const menue = async (n) => {
        const z = id(s, 'nachricht-' + M[n]); await z.scrollIntoViewIfNeeded(); await s.waitForTimeout(200);
        const ziel = n === 'foto' ? z.locator('img').last() : { text: () => z.getByText('OF21 Text'), eigen: () => z.getByText('OF21 Eigener'), video: () => z, datei: () => z.getByText('of21.pdf'), ort: () => z.getByText('OF21 Ort'), beitrag: () => z.getByText('OF21 Beitrag').last(), kontakt: () => z }[n]();
        const k = await ziel.boundingBox(); await s.mouse.move(k.x + Math.min(k.width / 2, 90), k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up(); await text(s, 'Weiterleiten').waitFor();
      };
      const sterne = async () => (await sql(`select count(*)::int n from kanalnachricht_sterne where user_id='${ICH}' and message_id in ('${M.text}','${M.eigen}')`))[0].n;
      await kanal();
      await menue('text'); await text(s, 'Mit Stern markieren').click(); pruefe('Stern an fremder Nachricht gespeichert', !!(await bis(async () => (await sterne()) === 1)));
      await menue('eigen'); await text(s, 'Mit Stern markieren').click(); pruefe('Stern an eigener Nachricht gespeichert', !!(await bis(async () => (await sterne()) === 2)));
      await bild(s, `of21-stern-${g}`);
      await kanal(); await menue('text'); pruefe('Nach dem Neuladen ist der Stern noch da', await da(text(s, 'Markierung entfernen')));
      await text(s, 'Markierung entfernen').click(); pruefe('Stern wieder entfernt', !!(await bis(async () => (await sterne()) === 1)));

      const neu = async (chat) => sql(`select id, krypto, text, media_url, media_type, file_name, place_id, shared_post_id, contact_user_id, forwarded_from from messages where chat_id='${chat}' order by created_at desc limit 1`).then((r) => r[0]);
      const soll = { text: (m) => m.text === 'OF21 Text', eigen: (m) => m.forwarded_from === ICH, foto: (m) => m.media_type === 'image' && m.media_url && m.media_url !== adresse('png'), video: (m) => m.media_type === 'video' && m.media_url === adresse('mp4'),
        datei: (m) => m.media_type === 'file' && m.file_name === 'of21.pdf' && m.media_url !== adresse('pdf'), ort: (m) => m.place_id === ORT, beitrag: (m) => m.shared_post_id === BEITRAG, kontakt: (m) => m.contact_user_id === DU };
      for (const n of Object.keys(soll)) {
        const vorher = (await neu(GR))?.id, vorherZw = (await neu(ZW))?.id;
        await menue(n); await text(s, 'Weiterleiten').click(); await id(s, 'weiterleiten-' + GR).click(); await id(s, 'weiterleiten-' + ZW).click(); await s.getByText(/^An \d+ Chats? weiterleiten$/).filter({ visible: true }).last().click();
        const m = await bis(async () => { const x = await neu(GR), y = await neu(ZW); return x?.id !== vorher && y?.id !== vorherZw && [x, y]; }, 15000);
        pruefe(`Weiterleiten (${n}) in Gruppe und Zweierchat`, !!m && soll[n](m[0]) && (Number(m[1].krypto) > 0 || (!m[0].text && !['foto', 'datei'].includes(n))) && soll[n]({ ...m[1], text: m[0].text }) && m[0].forwarded_from === (n === 'eigen' ? ICH : DU), m ? JSON.stringify(m).slice(0, 400) : await s.locator('[data-testid="meldung"]').last().innerText().catch(() => 'keine Zeile'));
        await s.waitForTimeout(400);
      }
      await p.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(p); await id(p, 'chat-' + ZW).click(); await id(p, 'chat-eingabe').waitFor();
      pruefe('Gegenüber liest den weitergeleiteten Text im Zweierchat', !!(await bis(() => da(p.getByText('OF21 Text').filter({ visible: true }).first()))));
      await bild(p, `of21-weiter-${g}`);
    } finally { await weg(); await fetch(`${SUPABASE}/storage/v1/object/media`, { method: 'DELETE', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: ['png', 'mp4', 'pdf'].map(pfad) }) }).catch(() => {}); }
    return ctx;
  },
  async live(g) {
    const weg = () => sql(`delete from posts where user_id='${ICH}' and title in ('Livestream','Livestream-Aufzeichnung') returning id`); await weg();
    const ctx = await A.fenster(g), s = await ctx.newPage(), dctx = await A.fenster(g), d = await dctx.newPage();
    try {
      await Promise.all([A.anmelden(s), A.anmelden(d, KONTO.partner)]);
      await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-livestream').click(); await id(s, 'live-umfrage-knopf').waitFor();
      const pid = await bis(async () => (await sql(`select id from posts where user_id='${ICH}' and format='live' and title='Livestream'`))[0]?.id);
      const zahl = () => id(s, 'live-zuschauer').innerText({ timeout: 300 }).catch(() => null), wird = (w, ms) => bis(async () => (await zahl()) === w, ms);
      pruefe('Gastgeber: 0 Zuschauer', !!(await wird('0 Zuschauer', 8000)), await zahl());
      await s.waitForTimeout(7000); pruefe('Nach 7 Sekunden ohne Zuschauer immer noch 0', (await zahl()) === '0 Zuschauer', await zahl());
      await d.goto(`${BASIS}/?beitrag=${pid}`); await d.getByText(/live seit/).filter({ visible: true }).last().waitFor({ timeout: 20000 });
      pruefe('Zweites Konto öffnet: 1 Zuschauer', !!(await wird('1 Zuschauer', 10000)), await zahl()); await bild(s, `of21-live-1-${g}`);
      pruefe('Zuschauer liest „1 sieht zu“', !!(await bis(() => da(d.getByText(/^1 sieht zu · live seit/)))), await d.getByText(/live seit/).last().innerText());
      const lauscher = d.waitForRequest((r) => /stream_zuschauen/.test(r.url()) && /"p_weg":true/.test(r.postData() || ''), { timeout: 8000 }).catch(() => null);
      await d.goBack().catch(() => {}); if (await d.getByText(/live seit/).filter({ visible: true }).count()) await d.getByLabel(/Zurück/).filter({ visible: true }).first().click();
      pruefe('Zuschauer geht: meldet sich ab', !!(await lauscher)); pruefe('… und der Gastgeber sieht wieder 0', !!(await wird('0 Zuschauer', 8000)), await zahl());
      await ctx.route('**/rpc/stream_zuschauen', (r) => r.abort());
      pruefe('Ohne Verbindung verschwindet die Zahl, statt alt stehen zu bleiben', !!(await wird(null, 20000)), await zahl()); await bild(s, `of21-live-ohne-${g}`);
      await ctx.unroute('**/rpc/stream_zuschauen'); pruefe('Verbindung wieder da: Zahl wieder da', !!(await wird('0 Zuschauer', 8000)));

      await id(s, 'live-umfrage-knopf').click(); await id(s, 'abstimmung-frage').fill('Wer gewinnt?'); await id(s, 'abstimmung-antwort-0').fill('Anna'); await id(s, 'abstimmung-antwort-1').fill('der Hurensohn'); await id(s, 'karte-senden').click();
      pruefe('Antwort mit Beleidigung: Satz im Blatt', !!(await bis(async () => /geht hier nicht\. Formuliere es bitte anders\./.test(await id(s, 'karte-fehler').innerText().catch(() => ''))))); await bild(s, `of21-live-filter-${g}`);
      pruefe('… und nichts gespeichert', (await sql(`select count(*)::int n from stream_umfragen where post_id='${pid}'`))[0].n === 0);
      await id(s, 'abstimmung-antwort-1').fill('Ben'); await id(s, 'karte-senden').click(); pruefe('Geändert geht es durch', !!(await bis(() => da(id(s, 'live-umfrage')))));
      await text(s, 'Livestream beenden').click(); const schluss = s.getByText(/^Livestream beendet/).filter({ visible: true }).last(); await schluss.waitFor();
      pruefe('Endtext nennt keine Zuschauerzahl', !/Zuschauer/.test(await schluss.innerText()), await schluss.innerText()); await bild(s, `of21-live-ende-${g}`);
      await text(s, 'Als Video veröffentlichen').click(); pruefe('Veröffentlicht ohne erfundene Zahl', !!(await bis(async () => { const r = (await sql(`select format, zuschauer from posts where id='${pid}'`))[0]; return r?.format === 'standard' && !r.zuschauer; })));
    } finally { await weg(); await sql(`update profiles set live=null where id='${ICH}' returning id`); }
    return ctx;
  },
};

A.laufen(GRUPPEN);
