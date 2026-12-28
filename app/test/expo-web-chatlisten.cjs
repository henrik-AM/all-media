#!/usr/bin/env node
/**
 * Abnahme Messenger-Feedback (Dezember 2026), Kasten 3: Öffnen, Finden, Suchen.
 * Zwei Konten, zwei Browser, lokale Supabase, Verlauf mit über 1000 Nachrichten.
 *
 *   npm run test:expo-web-chatlisten        (GROESSE=handy, NUR=dokumente|suche|listen|frisch|bild zum Eingrenzen)
 *
 * CORS und Endung bei Bunny prüft dieser Lauf NICHT (lokaler Speicher).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const kopf = { apikey: DIENST, Authorization: `Bearer ${DIENST}` };
const sichtbar = (l) => l.isVisible().catch(() => false);
const roh = async (url) => { const r = await fetch(`${SUPABASE}/storage/v1/object/media/${url.split('/public/media/')[1]}`, { headers: kopf }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; };
const PDF = Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj
trailer<</Root 1 0 R>>
`, 'latin1');
const chatAuf = async (s, name) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await A.chatOeffnen(s, name); };
const infoAuf = async (s, name) => { await chatAuf(s, name); await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); };
const zeile = (s, name) => s.getByText(name, { exact: true }).filter({ visible: true }).last();
/** Steht die Nachricht wirklich im sichtbaren Teil des Verlaufs? */
const imBild = (s, mid) => s.evaluate((m) => {
  const e = [...document.querySelectorAll(`[data-testid="nachricht-${m}"]`)].pop(); if (!e) return false;
  const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 40 && r.bottom <= innerHeight - 20 && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
}, mid);
const stand = (s) => id(s, 'chat-suche-stand').textContent().catch(() => '');
const senden = async (s, name, mimeType, buffer) => {
  await id(s, 'chat-anhang').click();
  const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'anhang-datei').click()]);
  await wahl.setFiles({ name, mimeType, buffer });
};
const letzte = async (tabelle, spalte, ort, name) => warteAuf(async () => (await sql(`select * from ${tabelle} where ${spalte}='${ort}' and file_name='${name}' order by created_at desc limit 1`))[0], 20000);

async function aufbau(g) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID(), COMM: randomUUID(), KANAL: randomUUID(), CLIP: randomUUID() };
  o.name = 'Listengruppe ' + o.VIELE.slice(0, 6); o.comm = 'Listencomm ' + o.COMM.slice(0, 6);
  o.ab = async () => {
    // Jeder Schritt für sich, dann nachgezählt: Reste machen den Lauf rot.
    for (const [was, tabelle, ids] of [['Chats', 'chats', [o.ZWEI, o.VIELE]], ['Community', 'communities', [o.COMM]], ['Clip', 'posts', [o.CLIP]]]) {
      const wo = `id in (${ids.map((x) => `'${x}'`).join(',')})`;
      try {
        await sql(`delete from ${tabelle} where ${wo} returning id`);
        const [{ n }] = await sql(`select count(*)::int n from ${tabelle} where ${wo}`);
        if (n) throw new Error(`${n} Zeilen stehen noch`);
      } catch (e) { pruefe(`Aufgeräumt: ${was}`, false, e.message); }
    }
  };
  try { await bestand(o, g); } catch (e) { await o.ab(); throw e; } // auch ein halber Aufbau bleibt nicht stehen
  return o;
}
async function bestand(o, g) {
  o.partner = (await sql(`select name from profiles where id='${DU}'`))[0].name; o.mein = (await sql(`select name from profiles where id='${ICH}'`))[0].name;
  await sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'${o.name}','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) values('${o.ZWEI}','${ICH}'),('${o.ZWEI}','${DU}'),('${o.VIELE}','${ICH}'),('${o.VIELE}','${DU}') on conflict do nothing returning chat_id`);
  await sql(`insert into communities(id,name,topic,visibility,created_by) values('${o.COMM}','${o.comm}','x','private','${ICH}') returning id`);
  await sql(`insert into community_members(community_id,user_id) values('${o.COMM}','${ICH}'),('${o.COMM}','${DU}') on conflict do nothing returning user_id`);
  await sql(`insert into community_channels(id,community_id,slug,name) values('${o.KANAL}','${o.COMM}','rubrik','Rubrik') on conflict do nothing returning id`);
  o.ich = await A.fenster(g); o.s = await o.ich.newPage(); await A.anmelden(o.s);
  o.kanalAuf = async (seite) => { await seite.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(seite); await seite.getByText(o.comm, { exact: true }).filter({ visible: true }).first().click(); await seite.getByText('Rubrik', { exact: false }).filter({ visible: true }).last().click(); await id(seite, 'chat-eingabe').waitFor(); };
  return o;
}
/** Verlauf mit `n` Zeilen vom Partner; jede 100. enthält „Nadel“. Gibt die Kennungen der Treffer, jüngster zuerst. */
const fuellen = async (tabelle, spalte, ort, n, wer = DU) => (await sql(`with neu as (insert into ${tabelle}(${spalte},sender_id,text,created_at)
  select '${ort}','${wer}', case when i % 100 = 0 then 'Hier ist die Nadel Nummer '||i else 'Heu '||i||repeat(' noch mehr Heu', i % 7) end, now() - (i||' minutes')::interval - interval '10 minutes' from generate_series(1,${n}) i returning id, created_at, text)
  select id, text from neu where text like '%Nadel%' order by created_at desc`));

const GRUPPEN = {
  async dokumente(g) {
    const o = await aufbau(g), { s } = o;
    try {
      const du = await A.fenster(g), p = await du.newPage(); await A.anmelden(p, KONTO.partner);
      await warteAuf(async () => (await sql(`select count(distinct user_id)::int n from krypto_schluessel where user_id in ('${ICH}','${DU}')`))[0].n === 2);
      await chatAuf(s, o.partner); await senden(s, 'Vertrag Entwurf.pdf', 'application/pdf', PDF);
      const z = await letzte('messages', 'chat_id', o.ZWEI, 'Vertrag Entwurf.pdf');
      pruefe('Zweierchat: Dokument mit Adresse gespeichert, verschlüsselt', !!z?.media_url && /\.amk\.jpg$/.test(z.media_url) && Number(z.krypto) === 2, JSON.stringify(z?.media_url));
      const zr = z?.media_url && await roh(z.media_url);
      pruefe('Zweierchat: Server hat nur Chiffre', zr?.subarray(0, 4).toString() === 'AMF1' && !zr.includes('%PDF'));
      pruefe('Meldung „Datei gesendet“ nach dem Hochladen', !!(await warteAuf(() => sichtbar(text(s, 'Datei gesendet')), 6000)));
      await id(s, 'chat-dokument').click();
      pruefe('Absender öffnet die eben gesendete Datei', !!(await warteAuf(() => sichtbar(id(s, g === 'desktop' ? 'datei-inhalt' : 'datei-extern')))));
      await id(s, 'datei-zu').click();

      await chatAuf(p, o.mein); await id(p, 'chat-dokument').click();
      if (g === 'desktop') {
        await id(p, 'datei-inhalt').waitFor();
        const src = await id(p, 'datei-inhalt').getAttribute('src');
        const typ = await p.evaluate(async (u) => { const b = await (await fetch(u)).blob(); return [b.type, (await b.text()).slice(0, 5)]; }, src);
        pruefe('EMPFÄNGER SIEHT DAS PDF im Rahmen', typ[0] === 'application/pdf' && typ[1] === '%PDF-', JSON.stringify(typ));
      } else pruefe('Handy-Browser: PDF wird zum Herunterladen angeboten', !!(await warteAuf(() => sichtbar(id(p, 'datei-extern')))));
      const [laden] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), id(p, 'datei-teilen').click()]);
      const inhalt = laden && require('node:fs').readFileSync(await laden.path());
      pruefe('Herunterladen liefert die echte Datei mit ihrem Namen', laden?.suggestedFilename() === 'Vertrag Entwurf.pdf' && inhalt?.equals(PDF), laden?.suggestedFilename());
      await A.bilder(`listen-pdf-${g}`); await id(p, 'datei-zu').click();

      await chatAuf(s, o.name);
      await senden(s, 'notiz.txt', 'text/plain', Buffer.from('Grüße aus Köln 🚀\nZeile zwei', 'utf8'));
      const t = await letzte('messages', 'chat_id', o.VIELE, 'notiz.txt'); const tr = t?.media_url && await roh(t.media_url);
      pruefe('Gruppe: Behälter AMD1 unter .dok.jpg', /\.dok\.jpg$/.test(t?.media_url || '') && tr?.subarray(0, 4).toString() === 'AMD1', t?.media_url);
      await senden(s, 'seite.html', 'text/html', Buffer.from('<script>parent.GEKNACKT=1;document.title="GEKNACKT"</script>'));
      await letzte('messages', 'chat_id', o.VIELE, 'seite.html');
      await senden(s, 'tabelle.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(200, 7)]));
      await letzte('messages', 'chat_id', o.VIELE, 'tabelle.xlsx');
      await chatAuf(p, o.name);
      const karte = (n) => p.getByTestId('chat-dokument').filter({ hasText: n }).filter({ visible: true }).last();
      pruefe('Dateiname steht in der Blase', (await karte('notiz.txt').boundingBox())?.width > 150);
      await karte('notiz.txt').click();
      pruefe('EMPFÄNGER LIEST DEN TEXT', !!(await warteAuf(() => sichtbar(p.getByText('Grüße aus Köln 🚀', { exact: false }).last()))));
      await id(p, 'datei-zu').click(); await karte('seite.html').click();
      pruefe('HTML wird nicht ausgeführt, nur angeboten', !!(await warteAuf(() => sichtbar(id(p, 'datei-extern')))) && !(await p.evaluate(() => window.GEKNACKT || document.title === 'GEKNACKT')));
      await id(p, 'datei-zu').click(); await karte('tabelle.xlsx').click();
      pruefe('Office: „Herunterladen“ statt leerer Fläche', !!(await warteAuf(() => sichtbar(id(p, 'datei-speichern')))));
      await id(p, 'datei-zu').click();

      await o.kanalAuf(s); await senden(s, 'plan.pdf', 'application/pdf', PDF);
      const k = await letzte('community_channel_messages', 'channel_id', o.KANAL, 'plan.pdf');
      pruefe('Unterthema: Dokument gespeichert', /\.dok\.jpg$/.test(k?.media_url || ''));
      await o.kanalAuf(p); await id(p, 'chat-dokument').click();
      pruefe('Unterthema: Empfänger öffnet es', !!(await warteAuf(() => sichtbar(id(p, g === 'desktop' ? 'datei-inhalt' : 'datei-extern')))));
      await id(p, 'datei-zu').click();

      const vorher = (await sql(`select count(*)::int n from community_channel_messages where channel_id='${o.KANAL}'`))[0].n;
      // Mitschreiben: 10 MB in den Browser zu reichen dauert manchmal länger, als die Meldung steht.
      await s.evaluate(() => { window.ABSAGE = 0; new MutationObserver(() => { if (!window.ABSAGE && document.body.innerText.includes('höchstens 10 MB')) window.ABSAGE = Date.now(); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
      await senden(s, 'riesig.zip', 'application/zip', Buffer.alloc(10 * 1024 * 1024 + 5));
      pruefe('Über 10 MB: Absage mit Grund, keine Nachricht', !!(await warteAuf(() => s.evaluate(() => window.ABSAGE), 15000))
        && (await sql(`select count(*)::int n from community_channel_messages where channel_id='${o.KANAL}'`))[0].n === vorher);
      await sql(`insert into messages(chat_id,sender_id,text,media_type,file_name,file_size) values('${o.VIELE}','${ICH}','uralt.pdf','file','uralt.pdf',99) returning id`);
      await chatAuf(p, o.name); await karte('uralt.pdf').click();
      pruefe('Altes Dokument ohne Datei: ehrlicher Satz', !!(await warteAuf(() => sichtbar(p.getByText('damals nicht übertragen', { exact: false }).last()))));
      return o.ich;
    } finally { await o.ab(); }
  },

  async suche(g) {
    const o = await aufbau(g), { s } = o;
    try {
      for (const [ort, tab, sp, auf] of [['Zweierchat', 'messages', 'chat_id', () => infoAuf(s, o.partner)], ['Gruppe', 'messages', 'chat_id', () => infoAuf(s, o.name)], ['Unterthema', 'community_channel_messages', 'channel_id', () => o.kanalAuf(s)]]) {
        const wo = ort === 'Zweierchat' ? o.ZWEI : ort === 'Gruppe' ? o.VIELE : o.KANAL;
        const nadeln = await fuellen(tab, sp, wo, 1210); // 12 Treffer, der älteste weit vor den 500
        await auf();
        if (ort === 'Unterthema') {
          await id(s, 'chat-suche-auf').click(); await id(s, 'chat-suche-feld').fill('nadel');
          pruefe(`${ort}: „1 von 12“ über den ganzen Verlauf`, !!(await warteAuf(async () => (await stand(s)) === '1 von 12', 25000)), await stand(s));
          pruefe(`${ort}: jüngster Treffer im Bild`, !!(await warteAuf(() => imBild(s, nadeln[0].id))));
        } else {
          await zeile(s, 'Suchen').click(); await id(s, 'liste-suche').fill('NADEL');
          pruefe(`${ort}: Info findet alle 12 Treffer`, !!(await warteAuf(async () => (await s.getByTestId('liste-nachricht').filter({ hasText: 'Nadel Nummer 1200' }).count()) > 0, 25000)));
          await s.getByTestId('liste-nachricht').filter({ hasText: 'Nadel Nummer 1000' }).last().click();
          pruefe(`${ort}: TREFFER ÖFFNET DEN CHAT AN DER FUNDSTELLE`, !!(await warteAuf(() => imBild(s, nadeln[9].id), 25000)));
          pruefe(`${ort}: Zähler „10 von 12“`, !!(await warteAuf(async () => (await stand(s)) === '10 von 12', 20000)), await stand(s));
          await A.bilder(`listen-fundstelle-${ort}-${g}`);
        }
        const start = ort === 'Unterthema' ? 0 : 9; let alle = true;
        for (let i = start + 1; i < 12; i++) { await id(s, 'chat-suche-hoch').click(); alle = !!(await warteAuf(() => imBild(s, nadeln[i].id), 9000)) && (await stand(s)) === `${i + 1} von 12` && alle; if (!alle) { console.log('       hoch hängt bei', i + 1, await stand(s)); break; } }
        pruefe(`${ort}: Pfeil hoch erreicht jeden Treffer bis zum ältesten`, alle);
        for (let i = 10; i >= 0 && alle; i--) { await id(s, 'chat-suche-runter').click(); alle = !!(await warteAuf(() => imBild(s, nadeln[i].id), 9000)) && (await stand(s)) === `${i + 1} von 12`; if (!alle) console.log('       runter hängt bei', i + 1, await stand(s)); }
        pruefe(`${ort}: Pfeil runter führt zurück bis zum jüngsten`, alle);
        for (let i = 1; i < 5; i++) { await id(s, 'chat-suche-hoch').click(); await warteAuf(() => imBild(s, nadeln[i].id)); }
        await sql(`insert into ${tab}(${sp},sender_id,text) values('${wo}','${DU}','ganz neu') returning id`); await s.waitForTimeout(6500);
        pruefe(`${ort}: neue Nachricht reißt nicht weg von der Fundstelle`, await imBild(s, nadeln[4].id));
        if (!(await imBild(s, nadeln[4].id))) await A.bilder(`listen-wegger-${ort}-${g}`);
        if (ort !== 'Unterthema') {
          await id(s, 'chat-suche-zu').click(); await id(s, 'chat-zurueck').click();
          pruefe(`${ort}: Zurück führt in die Trefferliste mit dem Suchwort`, !!(await warteAuf(async () => (await id(s, 'liste-suche').inputValue().catch(() => '')) === 'NADEL')));
        }
      }
      return o.ich;
    } finally { await o.ab(); }
  },

  async listen(g) {
    const o = await aufbau(g), { s } = o;
    try {
      const leg = async (name, typ, body) => { const r = await fetch(`${SUPABASE}/storage/v1/object/media/messages/${DU}-listen-${name}`, { method: 'POST', headers: { ...kopf, 'Content-Type': typ, 'x-upsert': 'true' }, body }); if (!r.ok) throw new Error(await r.text()); return `${SUPABASE}/storage/v1/object/public/media/messages/${DU}-listen-${name}`; };
      const bild = await leg('b.jpg', 'image/png', A.BILD);
      const video = await leg('v.mp4', 'video/mp4', require('node:fs').readFileSync(process.env.VIDEO || require('node:path').join(__dirname, '_testvideo.mp4')));
      // Eigener Clip des Partners: Der Testbestand zeigt seine Clips nur dem Besitzer (demo). Damit stand hier „Für dich nicht sichtbar“.
      await sql(`insert into posts(id,user_id,kind,title,media_url,duration) select '${o.CLIP}','${DU}','clip','Listenclip ${o.CLIP.slice(0, 5)}',media_url,'0:55' from posts where kind='clip' and media_url is not null limit 1 returning id`);
      const clip = (await sql(`select id, title, demo from posts where id='${o.CLIP}'`))[0]; pruefe('Clip zum Teilen angelegt, für andere sichtbar', !!clip && !clip.demo);
      for (const [wo, tab, sp] of [['Gruppe', 'messages', 'chat_id'], ['Unterthema', 'community_channel_messages', 'channel_id']]) {
        const ort = wo === 'Gruppe' ? o.VIELE : o.KANAL;
        await sql(`insert into ${tab}(${sp},sender_id,text,media_type,media_url,file_name,file_size,created_at) values
          ('${ort}','${DU}','Foto','image','${bild}',null,null,'2025-03-05T10:00:00Z'),('${ort}','${ICH}','Foto','image','${bild}',null,null,now()-interval '3 hours'),
          ('${ort}','${DU}','Video','video','${video}',null,null,now()-interval '2 hours'),('${ort}','${DU}','März.pdf','file',null,'März.pdf',99,'2025-03-06T10:00:00Z'),
          ('${ort}','${ICH}','Rechnung.pdf','file',null,'Rechnung.pdf',99,now()-interval '1 hour'),('${ort}','${DU}','Rezept: https://example.org/kuchen. Mail an a@b.de',null,null,null,null,now()-interval '50 minutes') returning id`);
        await sql(`insert into ${tab}(${sp},sender_id,text,shared_post_id,created_at) values('${ort}','${DU}','Schau mal','${clip.id}',now()-interval '40 minutes') returning id`);
        const [alt] = await sql(`select id from ${tab} where ${sp}='${ort}' and file_name='März.pdf'`);
        await fuellen(tab, sp, ort, 620);
        if (wo === 'Gruppe') { await infoAuf(s, o.name); await zeile(s, 'Medien, Links, Doks').click(); } else { await o.kanalAuf(s); await id(s, 'chat-suche-auf').click(); await id(s, 'chat-suche-medien').click(); }
        await id(s, 'chat-liste-medien').waitFor();
        pruefe(`${wo}: drei getrennte Reiter`, (await id(s, 'reiter-medien').textContent()) + (await id(s, 'reiter-links').textContent()) + (await id(s, 'reiter-doks').textContent()) === 'MedienLinksDoks');
        pruefe(`${wo}: beide Fotos, auch das vor den 500`, !!(await warteAuf(async () => (await s.getByTestId('liste-foto').count()) === 2, 20000)), String(await s.getByTestId('liste-foto').count()));
        pruefe(`${wo}: Foto hat ein Vorschaubild`, !!(await warteAuf(() => s.getByTestId('liste-foto').first().locator('img').evaluate((e) => e.naturalWidth > 0).catch(() => false))));
        await A.bilder(`listen-medien-${wo}-${g}`);
        await s.getByTestId('liste-foto').first().click(); pruefe(`${wo}: Foto öffnet groß`, !!(await warteAuf(() => sichtbar(id(s, 'liste-vollbild'))))); await id(s, 'liste-vollbild-zu').click();
        await s.getByTestId('liste-video').first().click();
        pruefe(`${wo}: Video öffnet und läuft`, !!(await warteAuf(() => s.locator('video').evaluateAll((v) => v.some((x) => x.getBoundingClientRect().height > 300 && x.currentTime > 0)), 15000))); await id(s, 'liste-vollbild-zu').click(); await s.waitForTimeout(400);
        await id(s, 'liste-suche').fill('märz 2025'); pruefe(`${wo}: Mediensuche nach Monat`, !!(await warteAuf(async () => (await s.getByTestId('liste-foto').count()) === 1)));
        await id(s, 'liste-suche').fill('du'); pruefe(`${wo}: Mediensuche nach Absender`, !!(await warteAuf(async () => (await s.getByTestId('liste-foto').count()) >= 1 && (await s.getByTestId('liste-video').count()) <= 1)));
        await id(s, 'liste-suche').fill('gibtsnicht'); pruefe(`${wo}: ohne Treffer ein klarer Satz`, !!(await warteAuf(() => sichtbar(id(s, 'liste-leer')))));
        await id(s, 'liste-suche').fill(''); await id(s, 'reiter-links').click();
        pruefe(`${wo}: Links nur Webadressen, ohne Punkt und ohne E-Mail`, !!(await warteAuf(async () => (await s.getByTestId('liste-link').count()) === 1)) && await sichtbar(s.getByText('https://example.org/kuchen', { exact: true }).last()));
        await id(s, 'liste-suche').fill('rezept'); pruefe(`${wo}: Linksuche im Linktext`, (await s.getByTestId('liste-link').count()) === 1);
        const [neu] = await Promise.all([o.ich.waitForEvent('page', { timeout: 6000 }).catch(() => null), id(s, 'liste-link').click()]);
        pruefe(`${wo}: Link öffnet die Seite`, !!neu); await neu?.close(); await id(s, 'liste-suche').fill('');
        await id(s, 'reiter-doks').click(); pruefe(`${wo}: beide Dokumente`, !!(await warteAuf(async () => (await s.getByTestId('liste-dokument').count()) === 2)));
        await id(s, 'liste-suche').fill('märz.pdf'); pruefe(`${wo}: Doksuche nach Dateiname`, !!(await warteAuf(async () => (await s.getByTestId('liste-dokument').count()) === 1)));
        await id(s, 'liste-dokument').click(); pruefe(`${wo}: Dokument öffnet die Ansicht`, !!(await warteAuf(() => sichtbar(id(s, 'datei-ansicht'))))); await id(s, 'datei-zu').click(); await s.waitForTimeout(400);
        await id(s, 'liste-im-chat').click(); pruefe(`${wo}: „Im Chat zeigen“ springt zur Nachricht vor den 500`, !!(await warteAuf(() => imBild(s, alt.id), 25000)));
        await id(s, 'chat-zurueck').click(); pruefe(`${wo}: Zurück landet im Reiter Doks mit Suche`, !!(await warteAuf(async () => (await id(s, 'liste-suche').inputValue().catch(() => '')) === 'märz.pdf')));
        await id(s, 'liste-suche').fill(''); await id(s, 'reiter-medien').click(); await id(s, 'liste-beitrag').click();
        pruefe(`${wo}: geteiltes Video öffnet im Bereich Videos`, !!(await warteAuf(async () => !(await sichtbar(id(s, 'chat-liste-medien'))) && !(await sichtbar(id(s, 'chat-eingabe'))) && await sichtbar(s.getByText(clip.title, { exact: false }).filter({ visible: true }).first())))); await A.bilder(`listen-clip-${wo}-${g}`);
      }

      // Sterne: Treffer weit vor dem geladenen Fenster
      const nadeln = await fuellen('messages', 'chat_id', o.ZWEI, 900);
      await sql(`insert into message_stars(message_id,user_id) values('${nadeln[8].id}','${ICH}') returning message_id`);
      await infoAuf(s, o.partner); await zeile(s, 'Mit Stern markiert').click();
      await s.getByTestId('liste-nachricht').filter({ hasText: 'Nadel Nummer 900' }).last().click({ timeout: 25000 });
      const da = await warteAuf(() => imBild(s, nadeln[8].id), 25000);
      pruefe('STERN ÖFFNET DEN CHAT GENAU AN DER STELLE', !!da); await A.bilder(`listen-stern-${g}`); await s.waitForTimeout(5000);
      pruefe('… und bleibt dort stehen', await imBild(s, nadeln[8].id));
      await sql(`update messages set deleted_at=now(), text='' where id='${nadeln[8].id}' returning id`);
      pruefe('Alte Nachricht zurückgenommen: verschwindet auch im nachgeladenen Teil', !!(await warteAuf(async () => !(await s.getByText('Nadel Nummer 900', { exact: false }).filter({ visible: true }).count()), 15000)));
      await id(s, 'chat-eingabe').fill('Antwort'); await id(s, 'chat-senden').click();
      pruefe('Senden führt wieder ans Ende', !!(await warteAuf(() => sichtbar(text(s, 'Antwort')))) && !(await imBild(s, nadeln[8].id)));
      await A.bilder(`listen-ende-${g}`);
      return o.ich;
    } finally { await o.ab(); }
  },

  /** Was sich ändert, während Liste oder Chat offen sind (Gegenprüfung Runde 1). */
  async frisch(g) {
    const o = await aufbau(g), { s } = o;
    try {
      const pfad = `messages/${DU}-listen-f.jpg`; await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD });
      const paket = require('../../gemeinsam/krypto').dokumentEinpacken(new Uint8Array(Buffer.from('Spät geöffnet')));
      const dok = `messages/${DU}-listen-f.dok.jpg`; await fetch(`${SUPABASE}/storage/v1/object/media/${dok}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: Buffer.from(paket) });
      const url = (x) => `${SUPABASE}/storage/v1/object/public/media/${x}`;
      const [nadel] = await fuellen('messages', 'chat_id', o.VIELE, 150);
      await infoAuf(s, o.name); await zeile(s, 'Suchen').click(); await id(s, 'liste-suche').fill('nadel'); await id(s, 'liste-nachricht').click();
      pruefe('Vorher: Treffer 1 von 1', !!(await warteAuf(async () => (await stand(s)) === '1 von 1', 15000)), await stand(s)); await s.waitForTimeout(3000);
      await sql(`update messages set deleted_at=now(), text='' where id='${nadel.id}' returning id`);
      pruefe('Offener Chat: die 100. Nachricht zurückgenommen, Treffer weg', !!(await warteAuf(async () => (await stand(s)) !== '1 von 1', 12000)), await stand(s));

      const foto = async () => (await sql(`insert into messages(chat_id,sender_id,text,media_type,media_url) values('${o.VIELE}','${DU}','Foto','image','${url(pfad)}') returning id`))[0].id;
      const zahl = (n) => warteAuf(async () => (await s.getByTestId('liste-foto').count()) === n, 12000);
      const eins = await foto(); await infoAuf(s, o.name); await zeile(s, 'Medien, Links, Doks').click(); await id(s, 'chat-liste-medien').waitFor();
      pruefe('Offene Liste: ein Foto', !!(await zahl(1))); await s.waitForTimeout(2500);
      await foto(); pruefe('Offene Liste: neues Foto kommt dazu', !!(await zahl(2)));
      await s.getByTestId('liste-foto').last().click(); await id(s, 'liste-vollbild').waitFor();
      await sql(`update messages set deleted_at=now(), text='', media_url=null, media_type=null where id='${eins}' returning id`);
      pruefe('ZURÜCKGENOMMENES FOTO SCHLIESST SICH UND VERSCHWINDET', !!(await warteAuf(async () => !(await sichtbar(id(s, 'liste-vollbild'))), 12000)) && !!(await zahl(1)));
      // Die Frist setzt die Datenbank (mindestens 24 Stunden); hier kommt sie verkürzt an.
      const kurz = new Date(Date.now() + 9000).toISOString(); let frist = null;
      await s.route(/rest\/v1\/messages\?.*limit=500/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, json: (await a.json()).map((n) => (n.id === frist ? { ...n, selbstloeschung_am: kurz } : n)) }); });
      frist = randomUUID(); await sql(`insert into messages(id,chat_id,sender_id,text,media_type,media_url) values('${frist}','${o.VIELE}','${DU}','Foto','image','${url(pfad)}') returning id`); const kam = await zahl(2); pruefe('Selbstlöschendes Foto kommt und geht zur Frist', !!kam && !!(await zahl(1))); await s.unrouteAll(); await sql(`delete from messages where id='${frist}' returning id`);

      await sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,file_name,file_size) values('${o.VIELE}','${DU}','spaet.txt','file','${url(dok)}','spaet.txt',13) returning id`);
      await id(s, 'reiter-doks').click(); await id(s, 'liste-dokument').waitFor(); let neuSigniert = 0;
      s.on('request', (r) => { if (/object\/sign\/|medien.unterschreiben/.test(r.url())) neuSigniert++; });
      await s.evaluate(() => { const echt = Date.now.bind(Date); Date.now = () => echt() + 5 * 3600e3; });
      await id(s, 'liste-dokument').click();
      pruefe('Nach Ablauf der Unterschrift: Dokument öffnet mit frischer Adresse', !!(await warteAuf(() => sichtbar(s.getByText('Spät geöffnet', { exact: false }).last()), 12000)) && neuSigniert > 0, `${neuSigniert} Unterschriften`);

      // Runde 2: Rücknahme bei offenem Dokument im Chat, gescheiterter Abruf danach, gewählter Treffer weg.
      const [spaet] = await sql(`select id from messages where chat_id='${o.VIELE}' and file_name='spaet.txt'`);
      await chatAuf(s, o.name); await id(s, 'chat-dokument').click(); await id(s, 'datei-ansicht').waitFor(); await s.waitForTimeout(2500); let fehl = 0;
      await s.route(/rest\/v1\/messages\?.*limit=500/, (r) => (fehl++ ? r.continue() : r.abort()));
      await sql(`update messages set deleted_at=now(), text='', media_url=null, media_type=null, file_name=null where id='${spaet.id}' returning id`);
      pruefe('Offenes Dokument im Chat schließt sich nach Rücknahme, auch wenn der erste Abruf scheitert', !!(await warteAuf(async () => !(await sichtbar(id(s, 'datei-ansicht'))), 25000)) && fehl > 1, `${fehl} Abrufe`); await s.unrouteAll();
      const heu = await sql(`select id from messages where chat_id='${o.VIELE}' and text ~ '^Heu (60|61|62)( |$)' order by created_at desc`);
      await sql(`update messages set text='Stroh '||text where id in (${heu.map((h) => `'${h.id}'`)}) returning id`);
      await chatAuf(s, o.name); await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); await zeile(s, 'Suchen').click(); await id(s, 'liste-suche').fill('stroh');
      await warteAuf(async () => (await s.getByTestId('liste-nachricht').count()) === 3); await s.getByTestId('liste-nachricht').nth(1).click();
      await warteAuf(async () => (await stand(s)) === '2 von 3', 15000); await s.waitForTimeout(2500); fehl = 0;
      await s.route(/rest\/v1\/messages\?.*limit=500/, (r) => (fehl++ ? r.continue() : r.abort()));
      await sql(`update messages set deleted_at=now(), text='' where id='${heu[1].id}' returning id`);
      pruefe('Gewählter Treffer zurückgenommen: weiter zum nächsten, im Bild', !!(await warteAuf(async () => (await stand(s)) === '2 von 2', 25000)) && !!(await warteAuf(() => imBild(s, heu[2].id), 8000)) && fehl > 1, `${await stand(s)}, ${fehl} Abrufe`); await s.unrouteAll();

      // Runde 3: ohne Klingel (kein Realtime) und Treffer, der beim Antippen schon weg ist.
      const still = await o.ich.newPage(); await still.routeWebSocket(/realtime/, () => {});
      const [karte] = await sql(`insert into messages(chat_id,sender_id,text,created_at) values('${o.VIELE}','${DU}','Lehm eins',now()-interval '70 minutes'),('${o.VIELE}','${DU}','Lehm zwei',now()-interval '71 minutes') returning id, text`).then((z) => z.filter((x) => x.text === 'Lehm eins'));
      await chatAuf(still, o.name); await id(still, 'chat-kopf-name').click(); await id(still, 'info-liste').waitFor(); await zeile(still, 'Suchen').click(); await id(still, 'liste-suche').fill('lehm'); await id(still, 'liste-nachricht').click();
      await warteAuf(async () => (await stand(still)) === '1 von 2', 15000); await still.waitForTimeout(5000);
      await sql(`update messages set deleted_at=now(), text='' where id='${karte.id}' returning id`);
      pruefe('Ohne Klingel: Rücknahme einer älteren Nachricht kommt spätestens nach gut 30 s an', !!(await warteAuf(async () => (await stand(still)) === '1 von 1', 45000)), await stand(still)); await still.close();
      const [sand] = await sql(`insert into messages(chat_id,sender_id,text,created_at) values('${o.VIELE}','${DU}','Sand eins',now()-interval '80 minutes'),('${o.VIELE}','${DU}','Sand zwei',now()-interval '81 minutes') returning id, text`).then((z) => z.filter((x) => x.text === 'Sand eins'));
      await infoAuf(s, o.name); await zeile(s, 'Suchen').click(); await id(s, 'liste-suche').fill('sand'); await id(s, 'liste-nachricht').waitFor();
      await s.route(/rest\/v1\/messages\?.*limit=500/, async (r) => { await sql(`update messages set deleted_at=now(), text='' where id='${sand.id}' returning id`); await r.continue(); });
      await s.getByText('Sand eins', { exact: true }).filter({ visible: true }).last().click();
      pruefe('Treffer beim Antippen schon weg: der andere wird gewählt', !!(await warteAuf(async () => (await stand(s)) === '1 von 1', 20000)), await stand(s)); await s.unrouteAll();

      // Der alte Server-Weg legte die offene Datei in den verschlossenen Chat.
      const [offen] = await sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,file_name,file_size) values('${o.VIELE}','${ICH}','alt.txt','file','${url(dok)}','alt.txt',13) returning id`).catch(async () => sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,file_name,file_size) values('${o.VIELE}','${DU}','alt.txt','file','${url(dok)}','alt.txt',13) returning id`));
      const token = await s.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const w = JSON.parse(localStorage[k]); if (w?.access_token) return w.access_token; } catch {} } return null; });
      const antwort = await fetch(`${BASIS}/api/messages/${o.VIELE}/${offen.id}/weiterleiten`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: new URL(BASIS).origin, Authorization: `Bearer ${token}` }, body: JSON.stringify({ chatIds: [o.ZWEI], ziele: [{ chatId: o.ZWEI, krypto: 2, nachrichtId: randomUUID(), gesendetAm: new Date().toISOString(), chiffre: 'x', kryptoNonce: 'x', kuverts: [{}] }] }) }).then((r) => r.text());
      pruefe('Alter Weiterleiten-Weg: offenes Dokument geht nicht in den Zweierchat', /Dokumente lassen sich hier nicht weiterleiten/.test(antwort) && !(await sql(`select id from messages where chat_id='${o.ZWEI}'`)).length, antwort.slice(0, 120));

      // Der erste Abruf fällt aus: Der Sprung kommt trotzdem, sobald der Takt den Verlauf hat.
      const [ziel] = await sql(`select id from messages where chat_id='${o.VIELE}' and text like 'Heu 77%' limit 1`);
      await sql(`insert into message_stars(message_id,user_id) values('${ziel.id}','${ICH}') returning message_id`);
      await infoAuf(s, o.name); await zeile(s, 'Mit Stern markiert').click(); await id(s, 'liste-nachricht').waitFor(); let aus = 0;
      await s.route(/rest\/v1\/messages\?.*limit=500/, (r) => (aus++ ? r.continue() : r.abort()));
      await id(s, 'liste-nachricht').click(); pruefe('Erster Abruf ausgefallen: Sprung kommt nach', !!(await warteAuf(() => imBild(s, ziel.id), 20000)) && aus > 0, `${aus} Abrufe`); await s.unrouteAll();

      await infoAuf(s, o.name); await zeile(s, 'Chat leeren').click(); await id(s, 'chat-leeren-ja').click();
      await warteAuf(async () => (await sql(`select geleert_bis from chat_members where chat_id='${o.VIELE}' and user_id='${ICH}'`))[0].geleert_bis, 8000);
      const sp = await fetch(`${BASIS}/api/speicher`, { method: 'POST', headers: { Origin: new URL(BASIS).origin, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } }).then((r) => r.json()).catch((e) => ({ fehler: e.message }));
      pruefe('Speicher verwalten listet nichts aus dem geleerten Chat', sp.ok === true && !sp.dateien?.some((d) => d.chatId === o.VIELE) && !sp.chats?.some((c) => c.chatId === o.VIELE), JSON.stringify(sp).slice(0, 160));
      await foto(); if (!(await sichtbar(id(s, 'info-liste')))) await id(s, 'chat-kopf-name').click(); await zeile(s, 'Medien, Links, Doks').click();
      pruefe('NACH „CHAT LEEREN“: nur das danach gekommene Foto', !!(await zahl(1))); await A.bilder(`listen-geleert-${g}`);
      return o.ich;
    } finally { await o.ab(); }
  },

  async bild(g) {
    const o = await aufbau(g), { s } = o;
    const [vor] = await sql(`select avatar_url from profiles where id='${DU}'`);
    // Mit einer sichtbaren Story öffnet das Bild in der Kontaktinfo die Story. Hier geht es um das Profilbild:
    // Storys des Partners ruhen so lange (sichtbar nur, wenn ein früherer Lauf einen Kontakt übrig ließ).
    const storys = await sql(`select id, in_videos from stories where user_id='${DU}' and in_messenger`);
    // Alle in einer Anweisung: ganz oder gar nicht, nie nur die erste.
    const ruhen = (ja) => storys.length && sql(`update stories s set in_messenger=${!ja}, in_videos=${ja ? 'true' : 'w.in_videos'}
      from (values ${storys.map((x) => `('${x.id}'::uuid, ${x.in_videos})`).join(',')}) w(id, in_videos) where s.id = w.id returning s.id`);
    try {
      await ruhen(true);
      const pfad = `avatars/${DU}-listen.png`; await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD });
      await sql(`update profiles set avatar_url='${SUPABASE}/storage/v1/object/public/media/${pfad}' where id='${DU}' returning id`);
      await infoAuf(s, o.partner); await s.getByLabel(`Profilbild von ${o.partner} ansehen`).filter({ visible: true }).last().click();
      pruefe('Kontaktinfo: Profilbild öffnet groß', !!(await warteAuf(() => id(s, 'profilbild-foto').boundingBox().then((b) => b?.height > 300).catch(() => false)))); await A.bilder(`listen-profilbild-${g}`);
      await id(s, 'profilbild-zu').click(); pruefe('Schließen führt in die Info', !!(await warteAuf(() => sichtbar(id(s, 'info-liste')))));
      await chatAuf(s, o.partner); await id(s, 'chat-kopf-bild').click(); pruefe('Chatkopf: Bild öffnet groß', !!(await warteAuf(() => sichtbar(id(s, 'profilbild-foto'))))); 
      await infoAuf(s, o.name); await id(s, 'info-profilbild').click(); pruefe('Gruppe: Bild öffnet groß', !!(await warteAuf(() => sichtbar(id(s, 'profilbild-gross')))));
      // Zweites Konto sperrt sein Bild im Messenger: Auch groß bleibt es weg.
      const [alt] = await sql(`select stufe from visibility_settings where user_id='${DU}' and bereich='profilbild_messenger'`);
      const stufe = (wert) => sql(`insert into visibility_settings(user_id,bereich,stufe) values('${DU}','profilbild_messenger','${wert}') on conflict(user_id,bereich) do update set stufe=excluded.stufe returning stufe`);
      try {
        await stufe('niemand');
        await s.reload(); await chatAuf(s, o.partner); await id(s, 'chat-kopf-bild').click();
        pruefe('Gesperrt: Chatkopf zeigt groß nur die Initialen', !!(await warteAuf(() => sichtbar(id(s, 'profilbild-gross')))) && (await s.waitForTimeout(2500), !(await sichtbar(id(s, 'profilbild-foto')))));
        await A.bilder(`listen-gesperrt-${g}`); await id(s, 'profilbild-zu').click();
        await infoAuf(s, o.partner); await s.getByLabel(`Profilbild von ${o.partner} ansehen`).filter({ visible: true }).last().click();
        pruefe('Gesperrt: Kontaktinfo zeigt groß nur die Initialen', !!(await warteAuf(() => sichtbar(id(s, 'profilbild-gross')))) && (await s.waitForTimeout(1500), !(await sichtbar(id(s, 'profilbild-foto')))));
      } finally {
        if (alt) await stufe(alt.stufe); else await sql(`delete from visibility_settings where user_id='${DU}' and bereich='profilbild_messenger' returning bereich`);
      }
      return o.ich;
    } finally { try { await ruhen(false); } finally { try { await sql(`update profiles set avatar_url=${vor.avatar_url ? `'${vor.avatar_url}'` : 'null'} where id='${DU}' returning id`); } finally { await o.ab(); } } }
  },
};
A.laufen(GRUPPEN);
