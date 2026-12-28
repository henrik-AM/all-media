#!/usr/bin/env node
/**
 * Abnahme Chat-Fotos (22.12.2026): zwei Konten, zwei Browser, lokale Supabase.
 *
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-chatfoto.cjs
 *
 * Belegt für Zweierchat, Gruppe und Unterthema, dass das Gegenüber das Foto
 * SIEHT (Farbe der Bildmitte), und für den Zweierchat, dass auf dem Server nur
 * Chiffre liegt. Dazu Bearbeiten, Weiterleiten, Zurücknehmen, fremdes Gerät,
 * veränderte Datei, abgelehntes Senden und die Moderation.
 * CORS und Endung bei Bunny prüft dieser Lauf NICHT (lokaler Speicher).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const { MEDIUM } = require('../../gemeinsam/meldung');
const W = require('./_wegwerfkonto');
const GEHEIM = 'GPSGEHEIM-51.4344';
const sichtbar = (l) => l.isVisible().catch(() => false);
const lang = async (s, ziel) => { await s.waitForTimeout(600); const b = await ziel.boundingBox(); await s.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.mouse.down(); await s.waitForTimeout(800); await s.mouse.up(); };

/** Ein JPEG in einer Farbe, mit einem EXIF-Block, der nach dem Senden weg sein muss. */
async function jpeg(seite, farbe) {
  const b64 = await seite.evaluate((f) => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); x.fillStyle = f; x.fillRect(0, 0, 900, 600); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }, farbe);
  const roh = Buffer.from(b64, 'base64'); const inhalt = Buffer.from('Exif\0\0' + GEHEIM, 'latin1');
  const kopf = Buffer.from([0xff, 0xe1, 0, 0]); kopf.writeUInt16BE(inhalt.length + 2, 2);
  return Buffer.concat([roh.subarray(0, 2), kopf, inhalt, roh.subarray(2)]);
}
/** Farbe in der Mitte des Bildes in einer Nachricht — null, solange kein Bild geladen ist. */
const farbe = (seite, mid) => seite.evaluate(async (m) => {
  const feld = [...document.querySelectorAll(`[data-testid="nachricht-${m}"]`)].pop(); if (!feld) return null;
  const quellen = [...feld.querySelectorAll('img')].map((i) => i.currentSrc || i.src).filter(Boolean);
  for (const q of quellen) {
    try {
      const bild = await createImageBitmap(await (await fetch(q)).blob());
      const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d');
      x.drawImage(bild, bild.width / 2, bild.height / 2, 1, 1, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    } catch { /* kein Bild */ }
  }
  return null;
}, mid);
const istRot = (f) => !!f && f[0] > 180 && f[1] < 80 && f[2] < 80;
const istBlau = (f) => !!f && f[2] > 180 && f[0] < 80 && f[1] < 80;
const datei = async (url) => { const r = await fetch(`${SUPABASE}/storage/v1/object/media/${url.split('/public/media/')[1]}`, { headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}` } }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; };
const letzte = async (tabelle, spalte, ort, von = ICH) => (await sql(`select * from ${tabelle} where ${spalte}='${ort}' and sender_id='${von}' order by created_at desc limit 1`))[0];

async function senden(s, farbname) {
  const buffer = await jpeg(s, farbname);
  await id(s, 'chat-anhang').click();
  const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'anhang-galerie').click()]);
  await wahl.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer });
}
const chatAuf = async (s, name) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await A.chatOeffnen(s, name); };

const GRUPPEN = {
  async chatfoto(g) {
    const ZWEI = randomUUID(), VIELE = randomUUID(), COMM = randomUUID(), KANAL = randomUUID();
    const name = 'Fotogruppe ' + VIELE.slice(0, 6), commName = 'Fotocomm ' + COMM.slice(0, 6);
    const partnerName = (await sql(`select name from profiles where id='${DU}'`))[0].name, meinName = (await sql(`select name from profiles where id='${ICH}'`))[0].name;
    // Ab hier im try: Auch ein Abbruch beim Aufbau lässt weder Chats, Konto noch Moderationsrolle zurück.
    let ich, kontakt = [], gemeldet = null, MOD = null;
    try {
    // Alte Zweierchats dieser Prüfkonten beiseite: der Lauf braucht einen eindeutigen.
    await sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
    await sql(`insert into chats(id,is_group,name,created_by) values('${ZWEI}',false,null,'${ICH}'),('${VIELE}',true,'${name}','${ICH}') returning id`);
    await sql(`insert into chat_members(chat_id,user_id) values('${ZWEI}','${ICH}'),('${ZWEI}','${DU}'),('${VIELE}','${ICH}'),('${VIELE}','${DU}') on conflict do nothing returning chat_id`);
    // Unbeteiligter Moderator: eigenes Wegwerfkonto. Das feste Konto von Platz 3 war dort das Prüfkonto selbst.
    MOD = await W.anlegen(sql, 'chatfoto');
    // Das Teilen-Blatt der Kamera zeigt nur Kontakte.
    kontakt = await sql(`insert into contacts(user_id,contact_id,status) select '${ICH}','${DU}','friend' where not exists (select 1 from contacts where user_id='${ICH}' and contact_id='${DU}') returning id`);
    ich = await A.fenster(g); const du = await A.fenster(g), s = await ich.newPage(), p = await du.newPage();
      await A.anmelden(s); await A.anmelden(p, KONTO.partner);
      pruefe('Beide Geräte haben einen Schlüssel angemeldet', await warteAuf(async () => (await sql(`select count(distinct user_id)::int n from krypto_schluessel where user_id in ('${ICH}','${DU}')`))[0].n === 2));

      // 1. Zweierchat
      await chatAuf(s, partnerName); await senden(s, '#ff0000');
      const z = await warteAuf(async () => { const m = await letzte('messages', 'chat_id', ZWEI); return m?.media_url ? m : null; }, 20000);
      pruefe('Zweierchat: Nachricht mit Datei in der Datenbank', !!z); if (!z) throw new Error('kein Foto gesendet');
      pruefe('Zweierchat: Text verschlüsselt, Adresse .amk.jpg', Number(z.krypto) === 2 && !z.text && /\.amk\.jpg$/.test(z.media_url), JSON.stringify([z.krypto, z.text, z.media_url]));
      const roh = await datei(z.media_url);
      pruefe('Server hat nur Chiffre: Kopf AMF1, kein JPEG, kein EXIF', roh?.subarray(0, 4).toString() === 'AMF1' && !roh.includes(Buffer.from([0xff, 0xd8, 0xff])) && !roh.includes('GPSGEHEIM'), roh?.subarray(0, 8).toString('hex'));
      pruefe('Absender sieht sein Foto', istRot(await warteAuf(() => farbe(s, z.id))));
      await chatAuf(p, meinName);
      pruefe('EMPFÄNGER SIEHT DAS FOTO', istRot(await warteAuf(() => farbe(p, z.id), 20000)), JSON.stringify(await farbe(p, z.id)));
      await A.bilder(`chatfoto-zweier-${g}`);
      await p.reload(); await chatAuf(p, meinName);
      pruefe('… auch nach dem Neuladen', istRot(await warteAuf(() => farbe(p, z.id), 20000)));
      await chatAuf(s, partnerName);
      pruefe('Absender nach dem Neuladen auch', istRot(await warteAuf(() => farbe(s, z.id), 20000)));
      await id(p, 'chatfoto').click(); await p.waitForTimeout(500);
      pruefe('Tippen öffnet das Vollbild', await p.locator('img').filter({ visible: true }).evaluateAll((b) => b.some((x) => x.getBoundingClientRect().height > 300 || x.parentElement.getBoundingClientRect().height > 300)));

      // 2. Gruppe, dorthin auch weitergeleitet
      await chatAuf(s, name); await senden(s, '#0000ff');
      const v = await warteAuf(async () => { const m = await letzte('messages', 'chat_id', VIELE); return m?.media_url ? m : null; }, 20000);
      const offen = v && await datei(v.media_url);
      pruefe('Gruppe: offenes JPEG ohne Aufnahmedaten', !!offen && /\.jpg$/.test(v.media_url) && !/\.amk\./.test(v.media_url) && offen.subarray(0, 3).toString('hex') === 'ffd8ff' && !offen.includes('GPSGEHEIM'), v?.media_url);
      await chatAuf(p, name); pruefe('Gruppe: Empfänger sieht das Foto', istBlau(await warteAuf(() => farbe(p, v.id), 20000)));

      // 3. Weiterleiten in beide Richtungen
      const weiter = async (von, mid, ziel, nach) => {
        await chatAuf(s, von); await warteAuf(() => farbe(s, mid)); await lang(s, id(s, 'nachricht-' + mid).locator('img').last());
        await text(s, 'Weiterleiten').click(); await s.waitForTimeout(400); await s.getByText(ziel, { exact: true }).filter({ visible: true }).last().click();
        const knopf = s.getByText(/^(An \d+ .*weiterleiten|Weiterleiten.*|Senden.*)$/).filter({ visible: true }).last(); await knopf.click();
        return warteAuf(async () => (await sql(`select * from messages where chat_id='${nach}' and forwarded_from='${ICH}' limit 1`))[0], 25000);
      };
      const w1 = await weiter(partnerName, z.id, name, VIELE);
      const w1d = w1 && await datei(w1.media_url);
      pruefe('Zweierchat → Gruppe: eigene, offene Datei', !!w1d && w1.media_url !== z.media_url && w1d.subarray(0, 3).toString('hex') === 'ffd8ff');
      const w2 = await weiter(name, v.id, partnerName, ZWEI);
      const w2d = w2 && await datei(w2.media_url);
      pruefe('Gruppe → Zweierchat: eigene, verschlossene Datei', !!w2d && /\.amk\.jpg$/.test(w2.media_url) && w2d.subarray(0, 4).toString() === 'AMF1');
      await chatAuf(p, meinName); if (w2) pruefe('Weitergeleitetes Foto beim Empfänger sichtbar', istBlau(await warteAuf(() => farbe(p, w2.id), 20000)));

      // 4. Unterthema
      await sql(`insert into communities(id,name,topic,visibility,created_by) values('${COMM}','${commName}','x','private','${ICH}') returning id`);
      await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
      await sql(`insert into community_channels(id,community_id,slug,name) values('${KANAL}','${COMM}','fotos','Fotos') on conflict do nothing returning id`);
      const kanal = async (seite) => { await seite.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(seite); await seite.getByText(commName, { exact: true }).filter({ visible: true }).first().click(); await seite.getByText('Fotos', { exact: false }).filter({ visible: true }).last().click(); await id(seite, 'chat-eingabe').waitFor(); };
      await kanal(s); await senden(s, '#ff0000');
      const k = await warteAuf(async () => { const m = await letzte('community_channel_messages', 'channel_id', KANAL); return m?.media_url ? m : null; }, 20000);
      pruefe('Unterthema: Foto gespeichert', !!k && !/\.amk\./.test(k.media_url));
      await kanal(p); if (k) pruefe('Unterthema: Empfänger sieht das Foto', istRot(await warteAuf(() => farbe(p, k.id), 20000)));

      // 4b. Kamera → „An Chat senden" (vorher: nur „gesendet" gemeldet, nie etwas übertragen)
      const vorKamera = (await sql(`select count(*)::int n from messages where chat_id='${ZWEI}'`))[0].n;
      await s.goto(`${BASIS}/?bereich=messenger&ansicht=camera`); await A.angemeldet(s);
      const [ka] = await Promise.all([s.waitForEvent('filechooser'), s.getByLabel('Aus der Galerie wählen').click()]); await ka.setFiles({ name: 'kamera.jpg', mimeType: 'image/jpeg', buffer: await jpeg(s, '#0000ff') });
      await id(s, 'medium-weiter').click(); await id(s, 'ziel-chat').click(); await id(s, 'teilen-person-' + DU).click(); await id(s, 'teilen-senden').click();
      const kam = await warteAuf(async () => (await sql(`select count(*)::int n from messages where chat_id='${ZWEI}'`))[0].n === vorKamera + 1 && letzte('messages', 'chat_id', ZWEI), 20000);
      pruefe('Kamera → Chat: verschlossene Datei gespeichert', !!kam && /\.amk\.jpg$/.test(kam.media_url || '') && Number(kam.krypto) === 2);
      await chatAuf(p, meinName); if (kam) pruefe('Kamera → Chat: Empfänger sieht das Foto', istBlau(await warteAuf(() => farbe(p, kam.id), 20000)));

      // 5. Melden: ein unbeteiligter Moderator öffnet genau dieses Foto
      await chatAuf(p, meinName); await warteAuf(() => farbe(p, z.id)); await lang(p, id(p, 'nachricht-' + z.id).locator('img').last()); await text(p, 'Melden').click();
      gemeldet = z.id;
      await id(p, 'melden-kategorie-sexuell').click(); await id(p, 'melden-text').fill('Prüfmeldung Chat-Foto ' + z.id.slice(0, 8) + ': bitte ansehen.'); await id(p, 'melden-senden').click();
      await id(p, 'melden-bestaetigung').waitFor();
      const [m] = await sql(`select id, beleg->>'medien' medien, beleg->>'sitzung' sitzung, (beleg->>'sitzung') is not null schluessel from reports where target_id='${z.id}'`);
      pruefe('Meldung trägt Foto und Schlüssel', m?.schluessel === true && /\.amk\.jpg$/.test(m.medien || ''));
      await sql(`insert into moderatoren (user_id) values ('${MOD.id}') returning user_id`);
      const mk = await A.fenster(g), mo = await mk.newPage(); await A.anmelden(mo, MOD); await A.bereich(mo, 'settings'); await id(mo, 'moderation-oeffnen').scrollIntoViewIfNeeded(); await id(mo, 'moderation-oeffnen').click();
      const zeilen = mo.locator('section button').filter({ has: mo.locator('strong') }); await zeilen.first().waitFor();
      let da = false; for (let n = 0; n < Math.min(await zeilen.count(), 20) && !da; n++) { await zeilen.nth(n).click(); da = await sichtbar(mo.getByText(z.id.slice(0, 8), { exact: false }).first()); if (!da) await mo.getByRole('button', { name: 'Zur Liste' }).click(); }
      if (da) await mo.getByRole('button', { name: MEDIUM.knopf }).click();
      const bild = mo.getByAltText('Gemeldetes Bild');
      pruefe('MODERATOR SIEHT DAS GEMELDETE FOTO', da && !!(await warteAuf(() => sichtbar(bild))) && istRot(await bild.evaluate(async (e) => { await e.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(e, 0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; })));
      await A.bilder(`chatfoto-moderation-${g}`); pruefe('Moderation ohne Fehler und CSP-Sperre', !mk.protokoll.fehler.length && !mk.protokoll.csp.length, mk.protokoll.csp.join(' ')); await mk.close();

      // 6. Bearbeiten lässt das Foto lesbar
      await chatAuf(s, partnerName); await warteAuf(() => farbe(s, z.id)); await lang(s, id(s, 'nachricht-' + z.id).locator('img').last()); await text(s, 'Bearbeiten').click();
      await id(s, 'chat-eingabe').fill('Foto vom See'); await id(s, 'chat-senden').click();
      await warteAuf(async () => (await sql(`select edited_at from messages where id='${z.id}'`))[0].edited_at);
      await chatAuf(p, meinName); pruefe('Nach dem Bearbeiten sieht der Empfänger es weiter', istRot(await warteAuf(() => farbe(p, z.id), 20000)));

      // 7. Veränderte Datei: Hinweis statt Bild
      const pfad = w2.media_url.split('/public/media/')[1], falsch = Buffer.from(w2d); falsch[500] ^= 1;
      const ersetzt = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'PUT', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: falsch });
      await p.reload(); await chatAuf(p, meinName);
      pruefe('Veränderte Datei: Hinweis, kein Bild', ersetzt.ok && !!(await warteAuf(() => sichtbar(id(p, 'nachricht-' + w2.id).getByTestId('chatfoto-fehler')), 15000)) && !(await farbe(p, w2.id)));

      // 8. Neues Gerät ohne Schlüssel
      const fremd = await A.fenster(g), f = await fremd.newPage(); await A.anmelden(f, KONTO.partner); await chatAuf(f, meinName);
      pruefe('Neues Gerät: „nicht lesbar" statt kaputtem Bild', !!(await warteAuf(() => sichtbar(id(f, 'nachricht-' + z.id).getByText('Auf diesem Gerät nicht lesbar').first()))) && !(await farbe(f, z.id)));
      await A.bilder(`chatfoto-fremd-${g}`); await fremd.close();

      // 9. Zurücknehmen entfernt die Datei
      await chatAuf(s, name); await warteAuf(() => farbe(s, v.id)); await lang(s, id(s, 'nachricht-' + v.id).locator('img').last()); await text(s, 'Zurücknehmen').click();
      await s.waitForTimeout(300); const ja = s.getByText('Zurücknehmen', { exact: true }).filter({ visible: true }); if (await ja.count()) await ja.last().click().catch(() => {});
      pruefe('Zurückgenommen: Verweis und Datei weg', !!(await warteAuf(async () => !(await sql(`select media_url from messages where id='${v.id}'`))[0].media_url && !(await datei(v.media_url)), 15000)));

      await chatAuf(s, partnerName); await warteAuf(() => farbe(s, z.id)); await lang(s, id(s, 'nachricht-' + z.id).locator('img').last()); await text(s, 'Zurücknehmen').click();
      await s.waitForTimeout(300); const ja2 = s.getByText('Zurücknehmen', { exact: true }).filter({ visible: true }); if (await ja2.count()) await ja2.last().click().catch(() => {});
      const verweisWeg = await warteAuf(async () => !(await sql(`select media_url from messages where id='${z.id}'`))[0].media_url, 15000); await s.waitForTimeout(1500);
      const [beleg] = await sql(`select beleg->>'medien' medien, beleg->>'sitzung' sitzung from reports where target_id='${z.id}' and reported_by='${DU}'`);
      pruefe('Gemeldetes Foto zurückgenommen: Verweis weg, Meldung und Datei bleiben', !!verweisWeg && !!beleg?.medien && beleg.medien === m.medien && beleg.sitzung === m.sitzung && !!(await datei(z.media_url)), JSON.stringify({ verweisWeg: !!verweisWeg, medien: beleg?.medien, gleicherSchluessel: beleg?.sitzung === m?.sitzung }));

      // 10. Gegenüber ohne Schlüssel in einem verschlüsselten Chat: ablehnen, ohne Upload
      await ich.route('**/rest/v1/krypto_schluessel*', async (route) => { if (route.request().method() !== 'GET') return route.continue(); const r = await route.fetch(); const j = (await r.json()).filter((x) => x.user_id !== DU); return route.fulfill({ response: r, json: j }); });
      await chatAuf(s, partnerName); const vorher = ich.protokoll.anfragen.filter((r) => r.url.includes('/api/hochladen/datei')).length; const anzahl = (await sql(`select count(*)::int n from messages where chat_id='${ZWEI}'`))[0].n;
      await senden(s, '#ff0000'); await s.waitForTimeout(3000);
      pruefe('Verschlüsseln unmöglich: nichts hochgeladen, nichts gesendet', ich.protokoll.anfragen.filter((r) => r.url.includes('/api/hochladen/datei')).length === vorher && (await sql(`select count(*)::int n from messages where chat_id='${ZWEI}'`))[0].n === anzahl);
    } finally {
      // Jeder Schritt für sich: Scheitert einer, laufen die übrigen trotzdem. Reste machen den Lauf rot.
      const meine = `select id from reports where reported_by='${DU}' and target_id='${gemeldet}'`;
      const weg = async (was, tun) => { try { await tun(); } catch (e) { pruefe(`Aufgeräumt: ${was}`, false, e.message); } };
      if (MOD) await weg('Moderationsrolle', () => sql(`delete from moderatoren where user_id='${MOD.id}' returning user_id`));
      if (MOD) await weg('Wegwerfkonto', async () => { await W.weg(sql, MOD.id); if ((await sql(`select count(*)::int n from auth.users where id='${MOD.id}'`))[0].n) throw new Error('Konto steht noch'); });
      if (kontakt[0]) await weg('Kontakt', () => sql(`delete from contacts where id='${kontakt[0].id}' returning id`));
      if (gemeldet) await weg('Meldung', () => sql(`delete from moderation_protokoll where meldung_id in (${meine}); delete from reports where id in (${meine}) returning id`));
      await weg('Chats', () => sql(`delete from chats where id in ('${ZWEI}','${VIELE}') returning id`));
      await weg('Community', () => sql(`delete from communities where id='${COMM}' returning id`));
    }
    return ich;
  },
};
A.laufen(GRUPPEN);
