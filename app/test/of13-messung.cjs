#!/usr/bin/env node
/** OF Allein 13: Registerzeilen an der Website aus der App messen (lokale Supabase, eigene Prüfkonten). */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), { join } = require('node:path');
const A = require('./expo-web-adapter.cjs');
const { id, idBeginn, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, PARTNER = KONTO.partner.id;
const BILDER = process.env.BILDER || join(A.WURZEL, 'pruefstand/of13/web');
const bild = async (s, n) => { fs.mkdirSync(BILDER, { recursive: true }); await s.screenshot({ path: join(BILDER, n + '.png') }); };
const zahl = async (q) => Number((await sql(q))[0].n);
const start = async (g, b, a, konto) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s, konto); if (b) await A.bereich(s, b, a); return [ctx, s]; };
const oeffne = async (s, b, a) => { await s.goto(`${BASIS}/?bereich=${b}&ansicht=${a}`); await A.angemeldet(s); };
const sichtbar = (l) => l.isVisible().catch(() => false);
const lang = async (s, z) => { const b = await z.boundingBox(); await s.mouse.move(b.x + b.width / 2, b.y - 20); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up(); };
const lab = (s, n, exact = true) => s.getByLabel(n, { exact }).filter({ visible: true }).last();
const nichts = async () => { // Chats und Kontakte zwischen den beiden Prüfkonten entfernen
  await sql(`delete from chats where not coalesce(is_group,false) and id in (select a.chat_id from chat_members a join chat_members b on a.chat_id=b.chat_id where a.user_id='${ICH}' and b.user_id='${PARTNER}') returning id`);
  await sql(`delete from contacts where (user_id='${ICH}' and contact_id='${PARTNER}') or (user_id='${PARTNER}' and contact_id='${ICH}') returning user_id`);
};
const chatZeile = () => sql(`select c.id,c.bereich,c.anfrage_zustand,(select count(*)::int from messages m where m.chat_id=c.id) n from chats c join chat_members a on a.chat_id=c.id and a.user_id='${ICH}' join chat_members b on b.chat_id=c.id and b.user_id='${PARTNER}'`);

const GRUPPEN = {
  async f02(g) {
    const [ctx, s] = await start(g, 'messenger', 'profile'); const [alt] = await sql(`select name,bio from profiles where id='${ICH}'`); const neu = 'OF13 ' + randomUUID().slice(0, 6);
    try {
      await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-bio').waitFor();
      pruefe('F-02 Blatt mit Name, Biografie, Link, Bild', await sichtbar(id(s, 'formular-name')) && await sichtbar(id(s, 'formular-link')) && await sichtbar(id(s, 'profilbild-kopf')));
      await bild(s, 'f02-blatt'); s.on('response', async (r) => { if (/rest\/v1\/profiles/.test(r.url()) && r.request().method() !== 'GET') console.log('  PATCH', r.status(), (await r.text().catch(() => '')).slice(0, 200)); }); await id(s, 'formular-bio').fill(neu); await id(s, 'formular-absenden').click(); await s.waitForTimeout(700); console.log('  Meldung', await id(s, 'meldung').innerText({ timeout: 1500 }).catch(() => '-')); await bild(s, 'f02-meldung');
      pruefe('F-02 Biografie steht in der Datenbank', await warteAuf(async () => (await sql(`select bio from profiles where id='${ICH}'`))[0].bio === neu));
      await oeffne(s, 'messenger', 'profile'); pruefe('F-02 und nach Neuladen im Messenger-Profil', await warteAuf(() => sichtbar(text(s, neu))));
      await text(s, 'Profil bearbeiten').click(); await id(s, 'profil-weitere-einstellungen').click(); pruefe('F-02 „Weitere Bearbeitungen“ öffnet die große Seite', await warteAuf(() => sichtbar(id(s, 'profilseite')))); await bild(s, 'f02-seite');
      await oeffne(s, 'messenger', 'profile'); await s.waitForTimeout(2000); await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-name').waitFor(); pruefe('F-02 Blatt ist vorbelegt', !!(await id(s, 'formular-name').inputValue())); await s.route(/rest\/v1\/profiles/, (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 403, contentType: 'application/json', body: '{"code":"42501","message":"permission denied for function telefonbuch_schluessel"}' }) : r.fallback()));
      await id(s, 'formular-bio').fill('OF13 geht nicht'); await id(s, 'formular-absenden').click(); await s.waitForTimeout(1200); await bild(s, 'f02-fehler'); pruefe('F-02 Fehlgeschlagen: Blatt bleibt offen, keine Erfolgsmeldung', await sichtbar(id(s, 'formular-bio')) && await sichtbar(s.getByText(/telefonbuch_schluessel|nicht speichern|nicht geklappt/)) && !(await sichtbar(s.getByText('Profil gespeichert'))));
    } finally { await sql(`update profiles set bio=${alt.bio === null ? 'null' : `'${alt.bio.replace(/'/g, "''")}'`} where id='${ICH}' returning id`); }
    return ctx;
  },
  async f03(g) {
    const [ctx, s] = await start(g);
    const wege = { messenger: () => s.getByText('Einstellungen', { exact: true }).filter({ visible: true }).first().click(), videos: () => id(s, 'profil-einstellungen').click(), communities: () => id(s, 'profil-einstellungen').click() };
    const da = { messenger: () => sichtbar(text(s, 'Lesebestätigung')), videos: () => sichtbar(id(s, 'profil-handle')), communities: () => sichtbar(id(s, 'profil-handle')) };
    for (const b of Object.keys(wege)) {
      await oeffne(s, b, 'profile'); await wege[b](); await id(s, 'einstellungen-oberthema').waitFor();
      pruefe(`F-03 ${b}: Zurück-Pfeil in den Einstellungen`, await sichtbar(lab(s, /^Zurück/))); if (b === 'messenger') await bild(s, 'f03-einstellungen');
      await s.getByRole('button', { name: 'Story-Sichtbarkeit' }).filter({ visible: true }).first().click(); await id(s, 'sicht-zusammenfassung').waitFor(); await s.waitForTimeout(400);
      pruefe(`F-03 ${b}: Zurück im Unterpunkt Story-Sichtbarkeit`, await sichtbar(id(s, 'blatt-zurueck'))); if (b === 'messenger') await bild(s, 'f03-unterpunkt');
      await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(500); pruefe(`F-03 ${b}: Unterpunkt schließt in die Einstellungen`, await warteAuf(async () => !(await sichtbar(id(s, 'sicht-zusammenfassung'))) && await sichtbar(id(s, 'einstellungen-oberthema'))));
      await lab(s, /^Zurück/).click(); if (await sichtbar(id(s, 'einstellungen-oberthema'))) { await s.waitForTimeout(400); if (await sichtbar(lab(s, /^Zurück/))) await lab(s, /^Zurück/).click(); }
      pruefe(`F-03 ${b}: Pfeil führt ins eigene Profil des Bereichs`, await warteAuf(da[b])); if (b !== 'videos') await bild(s, `f03-zurueck-${b}`);
    }
    return ctx;
  },
  async f04(g) {
    await nichts(); const [{ phone }] = await sql(`select phone from profiles where id='${PARTNER}'`); const [ctx, s] = await start(g, 'messenger', 'chats');
    try {
      const plus = s.getByLabel(/^(Neuer Chat|Kontakt hinzufügen|Neu)/).filter({ visible: true }).first(); await plus.click({ timeout: 5000 }).catch(async () => { await bild(s, 'f04-liste'); throw new Error('Plus nicht gefunden'); });
      await s.waitForTimeout(500); if (!(await sichtbar(s.getByPlaceholder('Telefonnummer')))) await text(s, 'Kontakt hinzufügen').click();
      await s.getByPlaceholder('Telefonnummer').fill(phone); await bild(s, 'f04-blatt'); await text(s, 'Anfrage senden').click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(1500);
      pruefe('F-04 ohne Nachricht: man landet im Chat', true); const [c] = await chatZeile(); console.log('  DB', JSON.stringify(c)); await bild(s, 'f04-chat');
      const frei = await id(s, 'chat-eingabe').isEditable(); pruefe('F-04 Schreibfeld ist offen für die erste Nachricht', frei, await id(s, 'chat-eingabe').getAttribute('placeholder'));
      if (frei) { await id(s, 'chat-anhang').click(); pruefe('F-04 Anhang vor der Annahme mit Grund gesperrt', await warteAuf(() => sichtbar(s.getByText('Vor der Annahme geht nur eine Textnachricht')))); await id(s, 'chat-eingabe').fill('OF13 erste'); await id(s, 'chat-senden').click(); pruefe('F-04 erste Nachricht gespeichert', await warteAuf(async () => (await chatZeile())[0]?.n === 1)); await s.waitForTimeout(1200); pruefe('F-04 danach gesperrt bis zur Annahme', !(await id(s, 'chat-eingabe').isEditable()));  await bild(s, 'f04-danach'); await oeffne(s, 'messenger', 'chats'); await id(s, 'chat-' + (await sql(`select a.chat_id from chat_members a join chat_members b on b.chat_id=a.chat_id and b.user_id='${PARTNER}' join chats c on c.id=a.chat_id where a.user_id='${ICH}' and c.anfrage_zustand='wartet' limit 1`))[0].chat_id).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(1500); pruefe('F-04 nach Neuladen weiter gesperrt', !(await id(s, 'chat-eingabe').isEditable())); await bild(s, 'f04-neu'); }
    } finally { await nichts(); }
    return ctx;
  },
  async f04b(g) {
    await nichts(); const [{ phone }] = await sql(`select phone from profiles where id='${PARTNER}'`); const [ctx, s] = await start(g, 'messenger', 'chats'); const feld = id(s, 'chat-eingabe'); const n = async () => (await chatZeile())[0]?.n;
    try {
      let fragen = 0; await s.route(/rpc\/anfrage_erlaubt/, (r) => (++fragen === 1 ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"weg"}' }) : r.fallback()));
      await s.getByLabel(/^(Neuer Chat|Kontakt hinzufügen|Neu)/).filter({ visible: true }).first().click(); await s.waitForTimeout(500); if (!(await sichtbar(s.getByPlaceholder('Telefonnummer')))) await text(s, 'Kontakt hinzufügen').click();
      await s.getByPlaceholder('Telefonnummer').fill(phone); await text(s, 'Anfrage senden').click(); await feld.waitFor(); await s.waitForTimeout(1500);
      pruefe('F-04 Aussetzer: Feld erst gesperrt', !(await feld.isEditable())); pruefe('F-04 Aussetzer: öffnet sich von selbst', await warteAuf(() => feld.isEditable(), 9000), String(fragen));
      let gesendet = 0; await s.route(/rest\/v1\/(messages|rpc\/nachricht)/, async (r) => { if (r.request().method() === 'POST' && ++gesendet) await new Promise((w) => setTimeout(w, 2500)); return r.fallback(); });
      await feld.fill('OF13 eins'); await id(s, 'chat-senden').click(); await s.waitForTimeout(300); if (await feld.isEditable()) { await feld.fill('OF13 zwei'); await id(s, 'chat-senden').click(); } await s.waitForTimeout(4500); console.log('  POST', gesendet, 'gespeichert', await n()); pruefe('F-04 Zwei schnell nacheinander: nur eine geht raus', gesendet === 1 && (await n()) === 1);
      await bild(s, 'f04-zwei'); const [c] = await chatZeile(); await sql(`update chats set anfrage_zustand='angenommen' where id='${c.id}' returning id`); pruefe('F-04 Annahme bei offenem Chat öffnet das Feld', await warteAuf(() => feld.isEditable(), 14000)); await bild(s, 'f04-angenommen');
    } finally { await nichts(); }
    return ctx;
  },
  async f02b(g) {
    const [ctx, s] = await start(g, 'messenger', 'profile'); await s.waitForTimeout(2000); await text(s, 'Profil bearbeiten').click(); await id(s, 'formular-bio').waitFor();
    await s.route(/rest\/v1\/profiles/, async (r) => { if (r.request().method() !== 'PATCH') return r.fallback(); await new Promise((w) => setTimeout(w, 1500)); return r.fulfill({ status: 403, contentType: 'application/json', body: '{"code":"42501","message":"OF13 abgelehnt"}' }); });
    await id(s, 'formular-bio').fill('OF13 nein'); await id(s, 'formular-absenden').click(); await s.waitForTimeout(200); pruefe('F-02 Felder ruhen während des Speicherns', !(await id(s, 'formular-bio').isEditable())); await id(s, 'profil-weitere-einstellungen').click(); await s.waitForTimeout(2300); pruefe('F-02 Felder nach dem Fehler wieder bearbeitbar', await id(s, 'formular-bio').isEditable()); pruefe('F-02 Link während des Speicherns: Fehler bleibt im Blatt sichtbar', await sichtbar(s.getByText('OF13 abgelehnt')));
    await id(s, 'profil-weitere-einstellungen').click(); pruefe('F-02 danach führt der Link weiter', await warteAuf(() => sichtbar(id(s, 'profilseite')))); return ctx;
  },
  async f04c(g) {
    await nichts(); const [{ phone }] = await sql(`select phone from profiles where id='${PARTNER}'`); const [ctx, s] = await start(g, 'messenger', 'chats'); const feld = id(s, 'chat-eingabe');
    try {
      await s.getByLabel(/^(Neuer Chat|Kontakt hinzufügen|Neu)/).filter({ visible: true }).first().click(); await s.waitForTimeout(500); if (!(await sichtbar(s.getByPlaceholder('Telefonnummer')))) await text(s, 'Kontakt hinzufügen').click();
      await s.getByPlaceholder('Telefonnummer').fill(phone); await text(s, 'Anfrage senden').click(); await feld.waitFor(); await warteAuf(() => feld.isEditable()); const [c] = await chatZeile();
      await s.getByLabel('Sprachanruf starten').click(); pruefe('F-04 Anruf vor der ersten Nachricht verweist auf sie', await warteAuf(() => sichtbar(s.getByText('Schreib zuerst eine Nachricht')), 3000)); pruefe('F-04 Anruf verbraucht den Platz nicht', (await chatZeile())[0].n === 0 && await feld.isEditable());
      let aus = true; await s.route(/rest\/v1\/(messages|rpc\/nachricht)/, (r) => (r.request().method() === 'POST' && aus ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"weg"}' }) : r.fallback())); await feld.fill('OF13 scheitert'); await id(s, 'chat-senden').click(); pruefe('F-04 Senden scheitert: Text und Feld kommen zurück', await warteAuf(async () => (await feld.isEditable()) && (await feld.inputValue()) === 'OF13 scheitert', 15000)); aus = false;
      let gesendet = 0; await s.route(/rest\/v1\/(messages|rpc\/nachricht)/, async (r) => { if (r.request().method() === 'POST' && ++gesendet) await new Promise((w) => setTimeout(w, 7000)); return r.fallback(); });
      await feld.fill('OF13 eins'); await id(s, 'chat-senden').click(); await s.waitForTimeout(300); await s.goBack(); await id(s, 'chat-' + c.id).click(); await feld.waitFor(); const offen = await warteAuf(() => feld.isEditable(), 11000); if (offen) { await feld.fill('OF13 zwei'); await id(s, 'chat-senden').click(); }
      await s.waitForTimeout(2000); const n = (await chatZeile())[0].n; console.log('  offen', !!offen, 'POST', gesendet, 'gespeichert', n); pruefe('F-04 Verlassen und zurück: Feld bleibt zu, nur eine Nachricht', !offen && gesendet === 1 && n === 1);
    } finally { await nichts(); }
    return ctx;
  },
  async f05(g) {
    const [ctx, s] = await start(g); 
    for (const [a, name] of [['home', 'home'], ['portrait', 'kurz']]) {
      await oeffne(s, 'videos', a); const gl = s.getByLabel(/^Profilglocke (de)?aktivieren$/).filter({ visible: true }).first(); await gl.waitFor(); await gl.scrollIntoViewIfNeeded(); await s.waitForTimeout(500);
      for (let i = 0; i < 2; i++) { const l = await gl.getAttribute('aria-label'); const b = await gl.boundingBox(); await s.screenshot({ path: join(BILDER, `f05-${name}-${/deakt/.test(l) ? 'an' : 'aus'}.png`), clip: { x: b.x - 14, y: b.y - 14, width: b.width + 28, height: b.height + 28 } }).catch(() => {});
        if (!/deakt/.test(l)) { const m = await gl.evaluate((e) => { const r = e.getBoundingClientRect(); const st = [...e.querySelectorAll('div')].filter((d) => getComputedStyle(d).transform.startsWith('matrix(0.707')).pop(); if (!st) return null; const q = st.getBoundingClientRect(); const ic = [...e.querySelectorAll('div,span')].find((x) => getComputedStyle(x).fontFamily.toLowerCase().includes('ionicons')); const k = ic.getBoundingClientRect(); return { dx: q.x + q.width / 2 - k.x - k.width / 2, dy: q.y + q.height / 2 - k.y - k.height / 2, strich: getComputedStyle(st).backgroundColor, glocke: getComputedStyle(ic).color, ragt: q.x < k.x - 0.5 || q.right > k.right + 0.5 }; });
          pruefe(`F-05 ${name}: Strich mittig, innen, andere Farbe`, !!m && Math.abs(m.dx) < 1 && Math.abs(m.dy) < 1 && !m.ragt && m.strich !== m.glocke, JSON.stringify(m)); }
        await gl.click(); await s.waitForTimeout(900); }
    }
    return ctx;
  },
  async f06(g) {
    await nichts(); const [b] = await sql(`select id,user_id from posts where kind='reel' and user_id<>'${ICH}' limit 1`); const [ctx, s] = await start(g, 'videos', 'home');
    try {
      const kn = idBeginn(s, 'beitrag-teilen-').first(); await kn.waitFor(); await kn.click(); await id(s, 'suche-feld').fill('test3'.replace('3', '')); await s.waitForTimeout(500); const halb = await s.getByLabel(KONTO.partner.handle).count();
      await id(s, 'suche-feld').fill(KONTO.partner.handle); const ziel = id(s, 'teilen-person-' + PARTNER); await ziel.waitFor(); pruefe('F-06 Fremde nur über den genauen Nutzernamen', !halb); await ziel.click(); await bild(s, 'f06-teilen'); await id(s, 'teilen-senden').click();
      const c = await warteAuf(async () => (await chatZeile())[0]); pruefe('F-06/T-02 Teilen an Fremde legt einen Community-Chat an', c?.bereich === 'community' && c?.anfrage_zustand === 'wartet', JSON.stringify(c));
      pruefe('F-06 kein Kontakt, kein Messenger-Chat', (await zahl(`select count(*) n from contacts where (user_id='${ICH}' and contact_id='${PARTNER}') or (user_id='${PARTNER}' and contact_id='${ICH}')`)) === 0 && (await chatZeile()).every((x) => x.bereich === 'community'));
      const [ctx2, p] = await start(g, 'communities', 'chats', KONTO.partner); pruefe('F-06 Gegenseite sieht die Anfrage unter Communitys → Chats', await warteAuf(() => sichtbar(id(p, 'chat-' + c.id)))); await bild(p, 'f06-gegenseite');
      await A.bereich(p, 'messenger', 'chats'); await p.waitForTimeout(1500); pruefe('F-06 und nicht im Messenger', !(await p.getByTestId('chat-' + c.id).count()));
      await A.bereich(p, 'communities', 'chats'); await id(p, 'chat-' + c.id).click(); await text(p, 'Annehmen').click(); pruefe('F-06 Annehmen: Chat bleibt Community, kein Kontakt', await warteAuf(async () => (await chatZeile())[0]?.anfrage_zustand === 'angenommen') && (await chatZeile())[0].bereich === 'community' && (await zahl(`select count(*) n from contacts where user_id='${PARTNER}' and contact_id='${ICH}'`)) === 0);
      await ctx2.close();
    } finally { await nichts(); }
    return ctx;
  },
  async n08(g) {
    const [ctx, s] = await start(g); const arten = await sql(`select distinct on (location) location ort,music,id from posts where kind='clip' and format<>'live' and location is not null order by location,created_at desc`);
    for (const a of arten) { await s.goto(`${BASIS}/?video=${a.id}`); await s.waitForTimeout(1500); }
    await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().waitFor(); const ids = await idBeginn(s, 'clip-').evaluateAll((e) => e.map((x) => x.dataset.testid.slice(5)));
    const orte = await sql(`select id,location,music from posts where id in (${ids.map((x) => `'${x}'`).join(',')})`); const fertig = new Set();
    for (const o of orte) { if (!o.location || fertig.has(o.location)) continue; fertig.add(o.location); await oeffne(s, 'videos', 'landscape'); await id(s, 'clip-' + o.id).click();
      await s.getByRole('link', { name: 'Standort ' + o.location }).filter({ visible: true }).first().click(); const da = await warteAuf(() => sichtbar(s.getByRole('button', { name: /alle anzeigen$/ }).filter({ visible: true }).first()), 4000);
      pruefe(`N-08 Ort „${o.location}“ öffnet eine Seite`, da, await id(s, 'meldung').innerText({ timeout: 300 }).catch(() => '')); await bild(s, 'n08-ort-' + o.location.replace(/\W/g, '')); }
    const m = orte.find((o) => o.music && o.music !== 'Originalton'); if (m) { await oeffne(s, 'videos', 'landscape'); await id(s, 'clip-' + m.id).click(); await s.getByRole('link', { name: /^Sound / }).filter({ visible: true }).first().click(); pruefe('N-08 Sound öffnet die Soundseite', await warteAuf(() => sichtbar(lab(s, /^Songbild /)))); await bild(s, 'n08-sound'); }
    for (const a of ['home', 'portrait']) { await oeffne(s, 'videos', a); const z = s.getByText(/^(Hamburg|Berlin|Zugspitze|Rheinpark)$/).filter({ visible: true }).first(); await z.waitFor(); await z.click(); pruefe(`N-08 ${a}: Ort antippbar`, await warteAuf(() => sichtbar(s.getByRole('button', { name: /alle anzeigen$/ }).filter({ visible: true }).first()), 5000)); }
    return ctx;
  },
  async n0607(g) {
    const [ctx, s] = await start(g, 'videos', 'home');
    const teile = async (wo) => { const v = await s.evaluate(() => { const t = (n) => [...document.querySelectorAll(`[data-testid="${n}"]`)].filter((e) => e.offsetParent !== null).pop(); return ['kommentar-eingabe', 'kommentar-senden'].map((n) => { const e = t(n); if (!e) return null; const r = e.getBoundingClientRect(); const o = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { drin: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0, frei: !!o && (e.contains(o) || o.contains(e)) }; }); }); pruefe(`N-07 ${wo}: Feld und Senden ganz sichtbar`, v.every((x) => x && x.drin && x.frei), JSON.stringify(v)); await bild(s, 'n07-' + wo); };
    for (const [a, pre] of [['home', 'beitrag'], ['portrait', 'video']]) {
      await oeffne(s, 'videos', a); await idBeginn(s, pre + '-teilen-').first().click(); await id(s, 'teilen-senden').waitFor(); pruefe(`N-06 ${a}: Suchleiste und Senden-Knopf`, await sichtbar(id(s, 'suche-feld')) && await sichtbar(id(s, 'teilen-senden'))); await bild(s, 'n06-' + a);
      await oeffne(s, 'videos', a); await idBeginn(s, pre + '-kommentar-').first().click(); await id(s, 'kommentar-eingabe').waitFor(); await id(s, 'kommentar-eingabe').fill('x'); await s.waitForTimeout(500); await teile(a);
    }
    await oeffne(s, 'videos', 'landscape'); const [c] = await sql(`select id from posts where kind='clip' and format<>'live' and demo order by created_at desc limit 1`); void c; await s.getByLabel('Alle', { exact: true }).click({ timeout: 1500 }).catch(() => {}); const fertig = idBeginn(s, 'clip-').filter({ hasNotText: 'LIVE' }).first(); await fertig.click();
    await lab(s, 'Video teilen').click(); await id(s, 'teilen-senden').waitFor(); pruefe('N-06 landscape: Suchleiste und Senden-Knopf', await sichtbar(id(s, 'suche-feld'))); await s.goBack(); await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').filter({ hasNotText: 'LIVE' }).first().click(); await lab(s, 'Kommentieren').click(); await id(s, 'kommentar-eingabe').fill('x'); await s.waitForTimeout(500); await teile('landscape');
    return ctx;
  },
  async n09(g) {
    const [ctx, s] = await start(g, 'videos', 'landscape'); await s.getByLabel('Live', { exact: true }).click(); await s.waitForTimeout(500); await idBeginn(s, 'clip-').first().click(); await lab(s, 'Wiedergabeposition').waitFor(); await s.waitForTimeout(1500); await bild(s, 'n09-live');
    await lab(s, 'Video-Einstellungen').click(); await s.waitForTimeout(600); await bild(s, 'n09-einstellungen'); const inh = await s.locator('body').innerText(); pruefe('N-09 Live: keine Geschwindigkeit, aber Qualität', !/Geschwindigkeit/.test(inh) && /Qualität/.test(inh)); pruefe('N-09 Live: keine Kapitel', !/KAPITEL/.test(inh));
    await s.goBack(); await oeffne(s, 'videos', 'landscape'); await s.getByLabel('Live', { exact: true }).click(); await s.waitForTimeout(400); await idBeginn(s, 'clip-').first().click(); pruefe('N-09 Live: Speichern fehlt', !(await sichtbar(lab(s, 'Speichern'))));
    await lab(s, 'Kommentieren').click(); await s.waitForTimeout(700); const wort = 'OF13 ' + randomUUID().slice(0, 6); const feld = s.locator('input,textarea').filter({ visible: true }).last(); await feld.fill(wort);
    try { await lab(s, 'Senden').click(); pruefe('N-09 Live-Kommentar steht in der Datenbank', await warteAuf(async () => (await zahl(`select count(*) n from stream_comments where text='${wort}'`)) === 1)); await bild(s, 'n09-kommentar'); } finally { await sql(`delete from stream_comments where text='${wort}' returning id`); }
    await lab(s, 'Video teilen').click(); pruefe('N-09 Live: Teilen öffnet das Blatt', await warteAuf(() => sichtbar(id(s, 'teilen-senden'))));
    await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').filter({ hasNotText: 'LIVE' }).first().click(); const l = lab(s, 'Wiedergabeposition'); await l.waitFor(); await s.waitForTimeout(2500); const b = await l.boundingBox(); await s.mouse.click(b.x + b.width * 0.6, b.y + b.height / 2); await s.waitForTimeout(700); const t = await s.evaluate(() => { const v = [...document.querySelectorAll('video')].pop(); return v && { t: v.currentTime, d: v.duration }; }); console.log('  Video', JSON.stringify(t), await l.getAttribute('aria-valuenow'), await l.getAttribute('aria-valuetext')); await bild(s, 'n09-fertig');
    await lab(s, 'Video-Einstellungen').click(); await s.waitForTimeout(500); pruefe('N-09 fertiges Video: Geschwindigkeit bleibt', /Geschwindigkeit/.test(await s.locator('body').innerText()));
    return ctx;
  },
  async n1011(g) {
    const [ctx, s] = await start(g, 'videos', 'search'); await s.waitForTimeout(1500); await bild(s, 'n10-suche'); const titel = await s.getByRole('button', { name: /alle anzeigen$|^Alle .* anzeigen$/ }).evaluateAll((e) => e.map((x) => x.getAttribute('aria-label'))); console.log('  Überschriften', titel.join(' | ')); const text0 = await s.locator('body').innerText(); console.log('  Länge Vorschau', text0.length);
    const [o] = await sql(`select name from places limit 1`); await s.getByText(o.name, { exact: true }).first().scrollIntoViewIfNeeded(); await s.getByText(o.name, { exact: true }).first().click(); await s.waitForTimeout(1500); await bild(s, 'n11-ort'); const kar = s.getByLabel(/Karte.*(öffnen|groß|Vollbild|ansehen)/i).filter({ visible: true }); console.log('  Kartenknöpfe', await kar.evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))); 
    if (await kar.count()) { await kar.first().click(); pruefe('N-11 Karte öffnet sich groß', await warteAuf(() => sichtbar(lab(s, 'Karte schließen')))); await s.waitForTimeout(800); await bild(s, 'n11-karte'); }
    await oeffne(s, 'videos', 'search'); await s.getByText('Golden Hour').first().click(); await lab(s, 'Abspielen').waitFor(); await bild(s, 'n11-song'); const kopf = await s.locator('body').innerText(); pruefe('N-11 Songwriter und Songbild', /Songwriter|Geschrieben von|Text:/i.test(kopf) && await sichtbar(lab(s, /^Songbild /)));
    await lab(s, 'Abspielen').click(); pruefe('N-11 Wiedergabe läuft', await warteAuf(() => sichtbar(lab(s, 'Pause')), 6000)); await s.waitForTimeout(1500); await bild(s, 'n11-laeuft'); await lab(s, 'Lyrics ansehen').click(); await s.waitForTimeout(700); await bild(s, 'n11-lyrics');
    return ctx;
  },
  async n1213(g) {
    const [ctx, s] = await start(g, 'videos', 'profile'); await s.waitForTimeout(1200); await bild(s, 'n13-profil');
    const saves = await sql(`select post_id from saves where user_id='${ICH}'`); const reiter = await s.locator('[role=tab],[aria-label]').filter({ visible: true }).evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')).filter(Boolean)); console.log('  Beschriftungen', [...new Set(reiter)].join(' | ')); console.log('  saves', saves.length);
    const h = await s.evaluate(() => { const e = document.querySelector('[data-testid=profil-handle]'); const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), p = document.querySelector('[data-testid=browser-spalte]').getBoundingClientRect(); return b.x + b.width / 2 - p.x - p.width / 2; }); pruefe('N-12 Nutzername mittig', Math.abs(h) < 2, h.toFixed(1));
    await id(s, 'online-punkt').click(); pruefe('N-12 Grüner Punkt öffnet Online-Sichtbarkeit', await warteAuf(() => sichtbar(id(s, 'sicht-zusammenfassung')))); await bild(s, 'n12-online');
    return ctx;
  },
  async groesse(g) {
    const [ctx, s] = await start(g, 'videos', 'portrait'); await s.locator('video').first().waitFor(); const mass = () => s.evaluate(() => [...document.querySelectorAll('video')].map((v) => { const a = v.getBoundingClientRect(), b = v.parentElement.getBoundingClientRect(); return { v: [a.width, a.height].map(Math.round), f: [b.width, b.height].map(Math.round), gleich: Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2 }; }).filter((x) => x.f[0] > 0));
    const pr = async (n) => { let m; await warteAuf(async () => (m = await mass()).length > 0 && m.every((x) => x.gleich)); pruefe(`Video füllt die Fläche: ${n}`, m.length > 0 && m.every((x) => x.gleich), JSON.stringify(m.slice(0, 3))); await bild(s, 'groesse-' + n); };
    await s.waitForTimeout(2500); await pr('Hochformat'); await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().waitFor(); const ids = await idBeginn(s, 'clip-').evaluateAll((e) => e.map((x) => x.dataset.testid.slice(5)).filter((x) => /^[0-9a-f-]{36}$/.test(x))); const [c] = await sql(`select id from posts where id in (${ids.map((x) => `'${x}'`).join(',')}) order by (coalesce(format,'')='live') limit 1`); await id(s, 'clip-' + c.id).click(); await s.waitForTimeout(2500); await pr('Querformat'); return ctx;
  },
  async n10(g) {
    const [ctx, s] = await start(g, 'videos', 'search'); await s.waitForTimeout(1500); const namen = await s.locator('[role=button],[role=link],[role=heading]').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.innerText || '').trim()).filter((x) => /^(Reels|Querformat|Beiträge|Profile|Hashtags|Standorte|Sounds)/.test(x))); console.log('  Überschriften', namen.join(' | '));
    for (const n of ['Reels', 'Querformat', 'Beiträge', 'Profile', '# Hashtags', 'Standorte', 'Sounds']) { await oeffne(s, 'videos', 'search'); const z = s.getByText(new RegExp('^' + n + '\\s*(→)?$')).filter({ visible: true }).last(); await z.scrollIntoViewIfNeeded(); await z.click(); pruefe(`N-10 Überschrift ${n} öffnet die volle Liste`, await warteAuf(async () => (await sichtbar(lab(s, 'Zurück'))))); await bild(s, 'n10-' + n); }
    return ctx;
  },
  async t03(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage(); await s.addInitScript(() => { window.__h = { ton: 0, vib: 0 }; const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (/nachricht/.test(this.currentSrc || this.src)) window.__h.ton++; return p.apply(this, arguments); }; Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { window.__h.vib++; return true; } }); });
    await A.anmelden(s); const ANNA = '11111111-a11e-4d1a-8000-000000000001'; const setze = (k, w) => sql(`insert into user_settings(user_id,schluessel,wert) values('${ICH}','${k}','${w}') on conflict (user_id,schluessel) do update set wert=excluded.wert returning wert`); const vor = await sql(`select schluessel,wert from user_settings where user_id='${ICH}'`);
    const [c] = await sql(`select m.chat_id id from chat_members m join chat_members b on b.chat_id=m.chat_id and b.user_id='${ANNA}' join chats c on c.id=m.chat_id where m.user_id='${ICH}' and c.bereich='messenger' and not coalesce(c.is_group,false) limit 1`);
    const post = async (n) => { await s.evaluate(() => { window.__h.ton = 0; window.__h.vib = 0; }); await sql(`insert into messages(chat_id,sender_id,text) values('${c.id}','${ANNA}','OF13 ${n}') returning id`); await s.waitForTimeout(5000); return s.evaluate(() => ({ ...window.__h })); };
    try {
      if (process.env.T03_TEIL !== '2') for (const w of ['an', 'aus']) { for (const k of ['toene', 'vibration', 'vorschau']) await setze(k, w); await oeffne(s, 'messenger', 'chats'); await s.waitForTimeout(2000); await s.mouse.click(200, 5); const h = await post(w); const z = await id(s, 'chat-' + c.id).innerText(); await bild(s, 't03-' + w); console.log('  ', w, JSON.stringify(h), z.replace(/\n/g, ' / ')); const an = w === 'an'; pruefe(`T-03 Töne ${w}`, an ? h.ton > 0 : h.ton === 0, String(h.ton)); pruefe(`T-03 Vibration ${w}`, an ? h.vib > 0 : h.vib === 0, String(h.vib)); pruefe(`T-03 Vorschau ${w}`, an ? /OF13/.test(z) : /Neue Nachricht/.test(z) && !/OF13/.test(z), z.replace(/\n/g, ' / ')); }
      for (const w of ['aus', 'an']) { await setze('datensparen', w); await oeffne(s, 'videos', 'portrait'); await s.waitForTimeout(4000); const spielt = await s.evaluate(() => [...document.querySelectorAll('video')].some((v) => !v.paused)); pruefe(`T-03 Datensparen ${w}: Video ${w === 'an' ? 'wartet' : 'läuft an'}`, spielt === (w === 'aus'), String(spielt)); }
      await sql(`update chat_members set is_locked=true where chat_id='${c.id}' and user_id='${ICH}' returning chat_id`); await oeffne(s, 'messenger', 'chats'); await s.waitForTimeout(1500); await bild(s, 't04-gesperrt'); console.log('  gesperrt:', (await id(s, 'chat-' + c.id).innerText()).replace(/\n/g, ' / '), '| Label', await id(s, 'chat-' + c.id).getAttribute('aria-label')); await id(s, 'chat-' + c.id).click(); await s.waitForTimeout(1500); await bild(s, 't04-gesperrt-offen');
    } finally { await sql(`update chat_members set is_locked=false where chat_id='${c.id}' and user_id='${ICH}' returning chat_id`); await sql(`delete from messages where chat_id='${c.id}' and text like 'OF13 %' returning id`); await sql(`delete from user_settings where user_id='${ICH}' and schluessel in ('toene','vibration','vorschau','datensparen') returning schluessel`); for (const v of vor.filter((x) => ['toene', 'vibration', 'vorschau', 'datensparen'].includes(x.schluessel))) await setze(v.schluessel, v.wert); await sql(`delete from notifications where user_id='${ICH}' and created_at>now()-interval '3 minutes' returning id`); }
    return ctx;
  },
  async weiss(g) {
    const [ctx, s] = await start(g, 'videos', 'portrait'); const log = []; s.on('pageerror', (e) => log.push(e.message.slice(0, 150))); s.on('requestfailed', (r) => log.push(r.url().slice(0, 90) + ' ' + r.failure()?.errorText)); let leer = 0, max = 0;
    for (let i = 0; i < 20; i++) { log.length = 0; const t0 = Date.now(); await s.goto(`${BASIS}/?bereich=videos&ansicht=portrait`); const da = await id(s, 'bereich-messenger').waitFor({ timeout: 10000 }).then(() => true).catch(() => false); max = Math.max(max, Date.now() - t0); if (!da) { leer++; console.log('  leer in Runde', i, log.slice(0, 5).join(' || ')); } }
    pruefe('Zwanzigmal neu laden: nie eine leere Seite', leer === 0, `${leer} leer, längste ${max} ms`); console.log('  längste', max, 'ms'); return ctx;
  },
  async n05(g) {
    const [ctx, s] = await start(g, 'videos', 'home'); const mark = async () => (await sql(`select id,in_videos,in_messenger,overlays::text o from stories where user_id='${ICH}' and created_at>now()-interval '3 minutes'`));
    try {
      pruefe('N-05 Fremde Storys in der Leiste', !!(await warteAuf(async () => await sichtbar(text(s, 'Anna')) && await sichtbar(text(s, 'Bob'))))); await bild(s, 'n05-leiste');
      for (const nr of [1, 2]) {
        await oeffne(s, 'videos', 'home'); await id(s, 'story-neu').click(); await s.waitForTimeout(1200); if (nr === 1) await bild(s, 'n05-aufnahme');
        const [w] = await Promise.all([s.waitForEvent('filechooser'), lab(s, 'Aus der Galerie wählen').click()]); await w.setFiles({ name: 'of13.png', mimeType: 'image/png', buffer: A.BILD }); await lab(s, 'Text hinzufügen').waitFor();
        if (nr === 1) { const da = []; for (const n of ['Text hinzufügen', 'Filter', 'Personen markieren']) da.push(await sichtbar(lab(s, n))); await lab(s, 'Text hinzufügen').click(); await lab(s, 'Story-Text').fill('OF13'); const schriften = await s.getByLabel(/^Schrift /).filter({ visible: true }).count(); await bild(s, 'n05-text'); await s.keyboard.press('Escape'); pruefe('N-05 Bearbeiten: Text, Schriften, Filter, Markieren', da.every(Boolean) && schriften >= 4, `${da} ${schriften}`); }
        const ziele = await idBeginn(s, 'story-ziel-').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label'))); if (nr === 1) console.log('  Ziele', ziele.join(' | ')); await bild(s, 'n05-editor' + nr);
        if (await sichtbar(text(s, 'Fertig'))) await text(s, 'Fertig').click(); await id(s, 'story-ziel-' + (nr === 1 ? 'videos' : 'beide')).click(); await s.waitForTimeout(500); /*const kn = s.getByText(/^(Fertig|Teilen|Veröffentlichen|Posten|Story teilen|Story posten)$/).filter({ visible: true }).last(); await kn.click(); await s.waitForTimeout(800); const kn2 = s.getByText(/^(Teilen|Veröffentlichen|Posten|Story teilen|Story posten)$/).filter({ visible: true }).last(); if ((await mark()).length < nr && await sichtbar(kn2)) await kn2.click();*/
        pruefe(`N-05 Story ${nr} gespeichert`, await warteAuf(async () => (await mark()).length === nr), JSON.stringify(await mark())); }
      await oeffne(s, 'videos', 'profile'); await s.waitForTimeout(1200); pruefe('N-05 Story-Ring am eigenen Videos-Profil', await idBeginn(s, 'storyring-').count() > 0); await bild(s, 'n05-profil');
    } finally { await sql(`delete from stories where user_id='${ICH}' and created_at>now()-interval '4 minutes' returning id`); }
    return ctx;
  },
  async n12b(g) {
    const [ctx, s] = await start(g, 'videos', 'profile'); await s.waitForTimeout(1000); const y = (await lab(s, 'Beitrag 1 öffnen').boundingBox()).y - 24; const tab = async (i) => { await s.mouse.click(390 * (i + 0.5) / 4, y); await s.waitForTimeout(700); }; const kacheln = () => s.getByLabel(/ öffnen/).filter({ visible: true }).count();
    const n = await zahl(`select count(*) n from saves where user_id='${ICH}'`), r = await zahl(`select count(*) n from reposts where user_id='${ICH}'`); await tab(1); const kr = await kacheln(); await tab(3); const ks = await kacheln(); await bild(s, 'n12-gespeichert'); pruefe('N-12 Gespeichert zeigt genau die eigenen Speicherungen', ks === n, `${ks} statt ${n}`); pruefe('N-12 Reposts ebenso', kr === r, `${kr} statt ${r}`);
    if (ks) { await s.mouse.click(60, y + 80); await s.waitForTimeout(1200); await bild(s, 'n12-geoeffnet'); await s.goBack(); await s.waitForTimeout(1200); if (!(await sichtbar(id(s, 'profil-handle')))) await id(s, 'ansicht-profile').click(); await s.waitForTimeout(700); await bild(s, 'n12-zurueck'); pruefe('N-12 Reiter bleibt nach dem Zurück auf Gespeichert', (await kacheln()) === ks && ks !== 5); }
    await text(s, 'Profil wechseln').click(); await id(s, 'konto-blatt').waitFor().catch(() => {}); await bild(s, 'n12-wechseln'); console.log('  nach Wechseln', s.url(), await sichtbar(id(s, 'konto-blatt')), await sichtbar(id(s, 'konto-hinzufuegen'))); return ctx;
  },
  async n13(g) {
    const [ctx, s] = await start(g, 'videos', 'profile'); const arten = await sql(`select id,art,name,(select count(*)::int from sammlung_inhalte i where i.sammlung_id=x.id) n from sammlungen x where user_id='${ICH}' order by art`);
    for (const art of ['playlist', 'highlight']) { const c = arten.filter((a) => a.art === art).sort((a, b) => b.n - a.n)[0]; if (!c) { pruefe('N-13 ' + art, false, 'kein Bestand'); continue; } await oeffne(s, 'videos', 'profile'); const k = s.getByText(c.name, { exact: true }).filter({ visible: true }).first(); await k.scrollIntoViewIfNeeded();
      await k.click(); if (art === 'highlight') { await id(s, 'story-betrachter').waitFor(); await text(s, 'Bearbeiten').click(); } await s.waitForTimeout(900); await bild(s, 'n13-' + art); if (!(await sichtbar(id(s, 'titelbild-waehlen')))) { console.log('  kein Titelbild-Knopf bei', art, c.name, c.n); pruefe(`N-13 ${art}: Titelbild wählbar`, false); continue; }
      await id(s, 'titelbild-waehlen').click(); await s.waitForTimeout(500); const punkte = await idBeginn(s, 'aktion-').evaluateAll((e) => e.map((x) => x.innerText.trim()).filter(Boolean)); await bild(s, `n13-${art}-menue`); pruefe(`N-13 ${art}: Titelbild wählbar`, punkte.length > 0, punkte.join('|')); console.log('  ', art, punkte.join(' | ')); }
    return ctx;
  },
  async n15(g) {
    const [p] = await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='reel' limit 1`); const [ctx, s] = await start(g); const name = (await sql(`select name from profiles where id='${PARTNER}'`))[0].name; const alt = await zahl(`select count(*) n from follows where follower_id='${ICH}' and followee_id='${PARTNER}'`);
    const da = async () => { await s.goto(`${BASIS}/?video=${p.id}`); await A.angemeldet(s).catch(() => {}); await A.bereich(s, 'videos', 'portrait').catch(() => {}); await s.waitForTimeout(2500); return s.evaluate((n) => [...document.querySelectorAll('*')].some((e) => e.children.length < 3 && /^Gefällt /.test(e.textContent) && e.textContent.includes(n)), name); };
    try { await sql(`insert into post_likes(post_id,user_id) values('${p.id}','${PARTNER}') on conflict do nothing returning post_id`); await sql(`delete from follows where follower_id='${ICH}' and followee_id='${PARTNER}' returning follower_id`);
      pruefe('N-15 Ohne Folgen keine „Gefällt“-Zeile', !(await da())); await sql(`insert into follows(follower_id,followee_id) values('${ICH}','${PARTNER}') on conflict do nothing returning follower_id`); pruefe('N-15 Mit Folgen steht der Name da', await da()); await bild(s, 'n15-gefaellt');
    } finally { await sql(`delete from post_likes where post_id='${p.id}' and user_id='${PARTNER}' returning post_id`); if (!alt) await sql(`delete from follows where follower_id='${ICH}' and followee_id='${PARTNER}' returning follower_id`); await sql(`delete from notifications where user_id='${PARTNER}' and created_at>now()-interval '3 minutes' returning id`); }
    return ctx;
  },
  async n03(g) {
    const [ctx, s] = await start(g, 'settings'); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-hinzufuegen').click(); await id(s, 'konto-email').fill(KONTO.partner.email); await id(s, 'konto-passwort').fill(KONTO.partner.passwort); await id(s, 'konto-absenden').click(); await warteAuf(async () => (await A.aktivesKonto(s)) === PARTNER);
    for (const z of [ICH, PARTNER]) { await oeffne(s, 'settings', ''); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-blatt').waitFor(); await s.getByText(z === ICH ? KONTO.pruef.email : KONTO.partner.email).filter({ visible: true }).last().click(); pruefe(`N-03 Wechsel ohne Passwort (${z === ICH ? 'zurück' : 'hin'})`, await warteAuf(async () => (await A.aktivesKonto(s)) === z) && !(await sichtbar(id(s, 'konto-passwort')))); }
    return ctx;
  },
  async t0304(g) {
    const [ctx, s] = await start(g, 'settings'); const wert = async (k) => (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='${k}'`))[0]?.wert; const vor = await sql(`select schluessel,wert from user_settings where user_id='${ICH}'`); const sch = (n, i = 0) => s.locator('[role=switch][data-testid]').and(s.getByRole('switch', { name: n })).nth(i);
    const tipp = async (i) => { const z = sch('Privates Profil', i); await z.scrollIntoViewIfNeeded(); const b = await z.boundingBox(); await z.click({ position: { x: b.width - 30, y: b.height / 2 } }); }; const liste = await s.getByRole('switch').evaluateAll((e) => e.map((x) => `${x.getAttribute('aria-label')}=${x.getAttribute('aria-checked')}`)); console.log('  Schalter', liste.join(' | '));
    try {
      await sch('Dunkles Design').click(); pruefe('T-04/2 Design steht im Konto', await warteAuf(async () => /dark|light/.test((await wert('theme')) || ''))); const t = await wert('theme'); const neu = await A.fenster(g); const n = await neu.newPage(); await A.anmelden(n); await n.waitForTimeout(1500); const bg = await n.evaluate(() => { const e = document.querySelector('[data-testid=browser-spalte]'); let x = e.firstElementChild; while (x && getComputedStyle(x).backgroundColor === 'rgba(0, 0, 0, 0)') x = x.firstElementChild; return x && getComputedStyle(x).backgroundColor; }); await bild(n, 't04-design'); console.log('  Design', t, 'zweites Gerät', bg); await neu.close(); await sch('Dunkles Design').click();
      const a = await sch('Privates Profil', 0).getAttribute('aria-checked'); await tipp(0); pruefe('T-04/3 Beide „Privates Profil“ ziehen gemeinsam', await warteAuf(async () => (await sch('Privates Profil', 0).getAttribute('aria-checked')) !== a && (await sch('Privates Profil', 1).getAttribute('aria-checked')) !== a)); await s.waitForTimeout(800); await tipp(0); await s.waitForTimeout(800);
    } finally { await sql(`update profiles set privat=false where id='${ICH}' returning id`); await sql(`delete from user_settings where user_id='${ICH}' and schluessel in ('theme','videoPrivate','commPrivate') returning schluessel`); for (const v of vor.filter((x) => ['theme', 'videoPrivate', 'commPrivate'].includes(x.schluessel))) await sql(`insert into user_settings(user_id,schluessel,wert) values('${ICH}','${v.schluessel}','${v.wert}') on conflict (user_id,schluessel) do update set wert=excluded.wert returning wert`); }
    const [c] = await sql(`select m.chat_id id from chat_members m join chat_members b on b.chat_id=m.chat_id and b.user_id='11111111-a11e-4d1a-8000-000000000003' join chats c on c.id=m.chat_id where m.user_id='${ICH}' and c.bereich='messenger' and not coalesce(c.is_group,false) limit 1`); const feld = async (f) => (await sql(`select ${f} w from chat_members where chat_id='${c.id}' and user_id='${ICH}'`))[0].w;
    try { await oeffne(s, 'messenger', 'chats'); await id(s, 'chat-' + c.id).click(); await text(s, 'Clara Weber').click(); const sp = s.getByRole('switch', { name: 'Chat sperren' }).last(); await sp.waitFor(); await sp.click(); await s.waitForTimeout(1500); await bild(s, 't04-sperren'); pruefe('T-04/6 Chat sperren schreibt in die Datenbank', (await feld('is_locked')) === true); 
      await sql(`update chat_members set is_locked=true,notifications_off=true where chat_id='${c.id}' and user_id='${ICH}' returning chat_id`); await sql(`update chat_members set is_locked=false where chat_id='${c.id}' and user_id='${ICH}' returning chat_id`); await oeffne(s, 'messenger', 'chats'); await id(s, 'chat-' + c.id).click(); await text(s, 'Clara Weber').click(); await s.getByRole('switch', { name: 'Chat sperren' }).last().waitFor(); await s.waitForTimeout(900); const alle = await s.getByRole('switch').evaluateAll((e) => e.map((x) => `${x.getAttribute('aria-label')}=${x.getAttribute('aria-checked')}`)); console.log('  Chat-Schalter', alle.join(' | ')); await bild(s, 't04-mitteilungen');
    } finally { await sql(`update chat_members set is_locked=false,notifications_off=false where chat_id='${c.id}' and user_id='${ICH}' returning chat_id`); }
    return ctx;
  },
};
module.exports = { GRUPPEN };
if (require.main === module) A.laufen(GRUPPEN);
