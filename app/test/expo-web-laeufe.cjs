#!/usr/bin/env node
/**
 * Funktionsläufe der Expo-Website (Paket E) — ersetzen die Kernwege der alten Website-Läufe.
 * Jede Gruppe nennt in ERSETZT, welche alten Läufe sie im Kern abdeckt; was fehlt, steht in web/Paket-E.md.
 * Start wie expo-web-abnahme.cjs. Jede Gruppe prüft Anzeige UND Datenbank und räumt eigene Zeilen weg.
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, idBeginn, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, PARTNER = KONTO.partner.id, ANNA = 'Anna Schmidt';
const zahl = async (q) => (await sql(q))[0].n;
const start = async (g, bereich, ansicht) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s); if (bereich) await A.bereich(s, bereich, ansicht); return [ctx, s]; };
const oeffne = async (s, bereich, ansicht) => { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=${ansicht}`); await A.angemeldet(s); };
const lang = async (s, ziel) => { await s.waitForTimeout(700); /* Liste ordnet sich nach einer Änderung neu */ const b = await ziel.boundingBox(); await s.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.mouse.down(); await s.waitForTimeout(800); await s.mouse.up(); };
const sichtbar = (l) => l.isVisible().catch(() => false);
const annaBeitrag = async () => (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='post' limit 1`))[0].id;

const ERSETZT = { nachricht: 'feedback chatsync k28-chatblase', chatoptionen: 'chatoptionen optionen', anhang: 'anhang k28-anhaenge', suche: 'suche pfeile explorer',
  reaktionen: 'aktionen eigenes gleichstand', kommentare: 'kommentare gesten', teilen: 'teilen', story: 'henrik uebernacht', querformat: 'querformat player',
  glocke: 'glocke', einstellungen: 'einstellungen insel sync', profil: 'profil k28-profil k28-profilseite', erstellen: 'erstellen', community: 'community kanal k28-suchen' };

const GRUPPEN = {
  async nachricht(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); const wort = 'Paket-E ' + randomUUID().slice(0, 8);
    pruefe('Chatliste hat Einträge', await idBeginn(s, 'chat-').count() > 3);
    await A.chatOeffnen(s, ANNA); await id(s, 'chat-eingabe').fill(wort); await id(s, 'chat-senden').click();
    try {
      await text(s, wort, false).waitFor(); pruefe('Nachricht erscheint im Verlauf', true);
      pruefe('Eingabefeld ist danach leer', (await id(s, 'chat-eingabe').inputValue()) === '');
      pruefe('Genau eine Zeile in der Datenbank', !!(await warteAuf(async () => (await zahl(`select count(*)::int n from messages where sender_id='${ICH}' and created_at>now()-interval '1 minute' and (text='${wort}' or chiffre is not null)`)) === 1)));
      await oeffne(s, 'messenger', 'chats'); pruefe('Vorschau in der Chatliste', await warteAuf(() => sichtbar(text(s, wort, false))));
      await A.chatOeffnen(s, ANNA); pruefe('Nachricht nach Neuladen noch da', await warteAuf(() => sichtbar(text(s, wort, false))));
    } finally { await sql(`delete from messages where sender_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async chatoptionen(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); const zeile = () => idBeginn(s, 'chat-').filter({ hasText: 'Clara Weber' }).first();
    const chat = (await zeile().getAttribute('data-testid')).slice(5); const stand = async (f) => (await sql(`select ${f} w from chat_members where chat_id='${chat}' and user_id='${ICH}'`))[0].w;
    try {
      await lang(s, zeile()); await id(s, 'aktion-stumm').click(); pruefe('Stummschalten steht in der Datenbank', await warteAuf(async () => (await stand('is_muted')) === true));
      await lang(s, zeile()); await id(s, 'aktion-stumm').click(); pruefe('Und lässt sich zurücknehmen', await warteAuf(async () => (await stand('is_muted')) === false));
      await lang(s, zeile()); await id(s, 'aktion-archiv').click(); pruefe('Archivieren steht in der Datenbank', await warteAuf(async () => (await stand('is_archived')) === true));
      pruefe('Archivierter Chat verschwindet aus der Liste', await warteAuf(async () => !(await sichtbar(zeile()))));
      await A.bereich(s, 'settings'); await id(s, 'einstellung-messenger-Archivierte Chats').click(); await text(s, 'Zurückholen').click();
      pruefe('Zurückholen aus dem Archiv', await warteAuf(async () => (await stand('is_archived')) === false));
    } finally { await sql(`update chat_members set is_muted=false,is_archived=false where chat_id='${chat}' and user_id='${ICH}' returning chat_id`); }
    return ctx;
  },
  async anhang(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); await A.chatOeffnen(s, ANNA); await id(s, 'chat-anhang').click(); await idBeginn(s, 'anhang-').first().waitFor();
    pruefe('Anhang-Blatt zeigt sechs Arten', await idBeginn(s, 'anhang-').count() === 6, String(await idBeginn(s, 'anhang-').count()));
    try {
      const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'anhang-galerie').click()]); await wahl.setFiles({ name: 'paket-e.png', mimeType: 'image/png', buffer: A.BILD });
const [m] = await warteAuf(async () => { const r = await sql(`select media_type,media_url from messages where sender_id='${ICH}' and created_at>now()-interval '1 minute'`); return r.length ? r : null; }) || [{}];
      pruefe('Fotonachricht ist gespeichert', m.media_type === 'image');
      // Altbestand, auch auf der bisherigen Website: das Bild selbst bleibt auf dem Gerät (Entscheidung offen, web/Paket-E.md).
      if (!m.media_url) console.log('  OFFEN Das Foto selbst wird nicht hochgeladen — die Gegenseite sieht nur „Foto"');
    } finally { await sql(`delete from messages where sender_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async suche(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); await id(s, 'suche-feld').fill('Clara'); await s.waitForTimeout(400);
    const namen = await idBeginn(s, 'chat-').allInnerTexts(); pruefe('Chatsuche filtert', namen.length > 0 && namen.every((n) => /Clara/.test(n)), namen.join('|').slice(0, 200));
    await id(s, 'suche-feld').fill(''); await id(s, 'chatfilter-groups').click(); await s.waitForTimeout(300); const gruppen = await idBeginn(s, 'chat-').allInnerTexts();
    pruefe('Filter „Gruppen“ zeigt nur Gruppen', gruppen.length > 0 && gruppen.some((n) => /Projekt Team|Wochenend/.test(n)) && !gruppen.some((n) => /Clara|Anna Schmidt/.test(n.split('\n')[0])));
    await oeffne(s, 'videos', 'search'); await id(s, 'suche-feld').fill('Anna'); pruefe('Explorer findet Profile', await warteAuf(() => sichtbar(text(s, ANNA, false))));
    await oeffne(s, 'communities', 'search'); await id(s, 'suche-feld').fill('Musik'); pruefe('Community-Suche findet Musikproduktion', await warteAuf(() => sichtbar(text(s, 'Musikproduktion', false))) && !(await sichtbar(text(s, 'React Native DE', false))));
    return ctx;
  },
  async reaktionen(g) {
    const b = await annaBeitrag(); const [ctx, s] = await start(g); await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-' + b).waitFor();
    const arten = [['like', 'Like', `select count(*)::int n from post_likes where user_id='${ICH}' and post_id='${b}'`], ['speichern', 'Speichern', `select count(*)::int n from saves where user_id='${ICH}' and post_id='${b}'`], ['repost', 'Repost', `select count(*)::int n from reposts where user_id='${ICH}' and post_id='${b}'`]];
    for (const [knopf, name, q] of arten) {
      const vor = await zahl(q); await id(s, `beitrag-${knopf}-${b}`).click(); pruefe(`${name} schaltet um`, await warteAuf(async () => (await zahl(q)) === 1 - vor), `vorher ${vor}`);
      await s.waitForTimeout(400); await id(s, `beitrag-${knopf}-${b}`).click(); pruefe(`${name} zurückgenommen`, await warteAuf(async () => (await zahl(q)) === vor));
      await s.waitForTimeout(400);
    }
    return ctx;
  },
  async kommentare(g) {
    const b = await annaBeitrag(); const wort = 'Paket E ' + randomUUID().slice(0, 8); const [ctx, s] = await start(g); await s.goto(`${BASIS}/?beitrag=${b}`);
    try {
      await id(s, 'beitrag-kommentar-' + b).click(); await id(s, 'kommentar-eingabe').fill(wort); await id(s, 'kommentar-senden').click(); await text(s, wort, false).waitFor();
      const c = await warteAuf(async () => (await sql(`select id from comments where user_id='${ICH}' and post_id='${b}' and text='${wort}'`))[0]); pruefe('Kommentar erscheint und ist gespeichert', !!c);
      const fremd = await idBeginn(s, 'kommentar-like-').first(); const cid = (await fremd.getAttribute('data-testid')).slice(15); const q = `select count(*)::int n from comment_likes where user_id='${ICH}' and comment_id='${cid}'`;
      const vor = await zahl(q); await fremd.click(); pruefe('Kommentar-Like wirkt', await warteAuf(async () => (await zahl(q)) === 1 - vor)); await s.waitForTimeout(300); await id(s, 'kommentar-like-' + cid).click(); await warteAuf(async () => (await zahl(q)) === vor);
      await s.goBack(); await s.waitForTimeout(500); await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-kommentar-' + b).click(); pruefe('Nach Neuladen noch da', await warteAuf(() => sichtbar(text(s, wort, false))));
    } finally { await sql(`delete from comments where user_id='${ICH}' and text='${wort}' returning id`); }
    return ctx;
  },
  async teilen(g) {
    const b = await annaBeitrag(); const [ctx, s] = await start(g); await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-teilen-' + b).click(); await idBeginn(s, 'teilen-person-').first().waitFor();
    try {
      pruefe('Ohne Auswahl ist Senden aus', await id(s, 'teilen-senden').getAttribute('aria-disabled') === 'true');
      pruefe('Communitys stehen im Blatt', await idBeginn(s, 'teilen-community-').count() > 0);
      await id(s, 'suche-feld').fill('Clara'); await s.waitForTimeout(400); pruefe('Suche filtert Empfänger', await idBeginn(s, 'teilen-person-').count() === 1);
      await idBeginn(s, 'teilen-person-').first().click(); await id(s, 'teilen-senden').click();
      pruefe('Beitrag liegt als Karte im Chat', await warteAuf(async () => (await zahl(`select count(*)::int n from messages where sender_id='${ICH}' and shared_post_id='${b}' and created_at>now()-interval '1 minute'`)) === 1));
    } finally { await sql(`delete from messages where sender_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async story(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); const wort = 'Story-Antwort ' + randomUUID().slice(0, 6);
    try {
      await idBeginn(s, 'story-3').first().click(); await id(s, 'story-betrachter').waitFor(); const erste = await id(s, 'story-betrachter').innerText();
      await id(s, 'story-antwort').fill(wort); await id(s, 'story-antwort-senden').click(); pruefe('Antwort wird als Nachricht gespeichert', await warteAuf(async () => (await zahl(`select count(*)::int n from messages where sender_id='${ICH}' and created_at>now()-interval '1 minute' and (text='${wort}' or chiffre is not null)`)) === 1));
      await oeffne(s, 'messenger', 'chats'); await idBeginn(s, 'story-3').first().click(); await id(s, 'story-betrachter').waitFor();
      await id(s, 'story-weiter').click(); await s.waitForTimeout(500); pruefe('Weiter zeigt die nächste Story', (await id(s, 'story-betrachter').innerText()) !== erste);
      await s.goBack(); pruefe('Browser-Zurück schließt die Story', await warteAuf(async () => !(await sichtbar(id(s, 'story-betrachter')))));
    } finally { await sql(`delete from messages where sender_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async querformat(g) {
    const [ctx, s] = await start(g, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().click(); const leiste = s.getByLabel('Wiedergabeposition'); await leiste.waitFor(); pruefe('Player öffnet sich', true);
    await s.getByLabel('Video-Einstellungen').click(); pruefe('Geschwindigkeit wählbar', await warteAuf(() => sichtbar(text(s, 'Geschwindigkeit', false))));
    await s.goBack(); await s.goto(`${BASIS}/?bereich=videos&ansicht=landscape`); await idBeginn(s, 'clip-').first().waitFor(); await s.getByLabel('Live', { exact: true }).click(); await s.waitForTimeout(400); const live = await idBeginn(s, 'clip-').allInnerTexts();
    pruefe('Filter „Live“ zeigt nur Live', live.length > 0 && live.every((t) => /LIVE/.test(t)), String(live.length));
    await oeffne(s, 'videos', 'portrait'); pruefe('Hochformat zeigt Videos mit Aktionen', await warteAuf(async () => (await idBeginn(s, 'video-like-').count()) > 0));
    return ctx;
  },
  async glocke(g) {
    const [b] = await sql(`select id from posts where user_id='${ICH}' and kind='post' limit 1`); const [ctx, s] = await start(g);
    try {
      await sql(`insert into post_likes(post_id,user_id) values('${b.id}','${PARTNER}') on conflict do nothing returning post_id`);
      await oeffne(s, 'videos', 'profile'); await id(s, 'profil-glocke').click(); pruefe('Like des Partners steht in den Mitteilungen', await warteAuf(() => sichtbar(text(s, 'Test', false))) && !(await sichtbar(text(s, 'Keine Mitteilungen'))));
    } finally { await sql(`delete from post_likes where post_id='${b.id}' and user_id='${PARTNER}' returning post_id`); await sql(`delete from notifications where user_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async einstellungen(g) {
    const [ctx, s] = await start(g, 'settings'); const wert = async (k) => (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='${k}'`))[0]?.wert; const reihe = id(s, 'einstellung-messenger-lesebestaetigung');
    const schalter = await sichtbar(reihe) ? reihe : s.getByRole('switch', { name: 'Vibration' }).first(); const vor = await schalter.getAttribute('aria-checked'); const zeit = new Date().toISOString();
    await schalter.scrollIntoViewIfNeeded(); await schalter.click(); const neu = await warteAuf(async () => (await sql(`select schluessel,wert from user_settings where user_id='${ICH}' and updated_at>='${zeit}'`))[0]); pruefe('Schalter schreibt in die Datenbank', !!neu, JSON.stringify(neu));
    await s.reload(); await A.angemeldet(s); await schalter.waitFor(); pruefe('Übersteht das Neuladen', await warteAuf(async () => (await schalter.getAttribute('aria-checked')) !== vor)); await schalter.click(); if (neu) pruefe('Zurückgestellt', await warteAuf(async () => (await wert(neu.schluessel)) !== neu.wert));
    await id(s, 'einstellung-konto-Telefonnummer ändern').click(); await id(s, 'formular-nummer').fill('12'); await id(s, 'formular-absenden').click(); pruefe('Zu kurze Telefonnummer wird abgelehnt', await warteAuf(() => sichtbar(id(s, 'formular-fehler'))));
    return ctx;
  },
  async profil(g) {
    const [vor] = await sql(`select about from profiles where id='${ICH}'`).catch(() => [{}]); const [ctx, s] = await start(g, 'videos', 'profile'); pruefe('Eigener Benutzername im Kopf', (await id(s, 'profil-handle').innerText()).includes(KONTO.pruef.handle));
    await s.getByRole('button', { name: /^Follower: \d/ }).click(); await s.waitForTimeout(500); pruefe('Follower-Liste öffnet sich', /Follower/.test(await s.locator('body').innerText())); await oeffne(s, 'videos', 'profile');
    await id(s, 'profil-einstellungen').click(); pruefe('Zahnrad führt in die Einstellungen', await warteAuf(() => sichtbar(id(s, 'einstellungen-oberthema')))); await s.goBack(); pruefe('Browser-Zurück führt ins Profil', await warteAuf(() => sichtbar(id(s, 'profil-handle'))));
    void vor; return ctx;
  },
  async erstellen(g) {
    const name = 'Paket E ' + randomUUID().slice(0, 6); const [ctx, s] = await start(g, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await idBeginn(s, 'erstellen-punkt-').first().waitFor(); pruefe('Neun Punkte im Erstellen-Blatt', await idBeginn(s, 'erstellen-punkt-').count() === 9);
    try {
      await id(s, 'erstellen-punkt-playlist').click(); const feld = idBeginn(s, 'formular-').and(s.locator('input,textarea')).first(); await feld.fill(name); await id(s, 'formular-absenden').click();
      pruefe('Playlist ist gespeichert', await warteAuf(async () => (await zahl(`select count(*)::int n from sammlungen where user_id='${ICH}' and art='playlist' and name='${name}'`)) === 1)); await oeffne(s, 'videos', 'profile'); pruefe('Playlist steht im Profil', await warteAuf(() => sichtbar(text(s, name, false))));
    } finally { await sql(`delete from sammlungen where user_id='${ICH}' and name='${name}' returning id`); }
    return ctx;
  },
  async community(g) {
    const wort = 'Paket E ' + randomUUID().slice(0, 8); const [c] = await sql(`select id from communities where created_by='${ICH}' limit 1`); const [ctx, s] = await start(g, 'communities', 'home');
    try {
      await id(s, 'community-' + c.id).click(); await idBeginn(s, 'unterthema-').filter({ hasText: '#' }).first().waitFor(); pruefe('Community zeigt Unterthemen', true);
      await id(s, 'community-mitglieder').click(); await s.waitForTimeout(500); pruefe('Mitgliederliste öffnet sich', /Mitglieder/.test(await s.locator('body').innerText())); await s.goBack(); await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await id(s, 'community-' + c.id).click();
      await idBeginn(s, 'unterthema-').filter({ hasText: '#' }).first().click(); await id(s, 'chat-eingabe').fill(wort); await id(s, 'chat-senden').click(); await text(s, wort, false).waitFor();
      pruefe('Nachricht im Unterthema gespeichert', await warteAuf(async () => (await zahl(`select count(*)::int n from community_channel_messages where sender_id='${ICH}' and text='${wort}'`)) === 1));
    } finally { await sql(`delete from community_channel_messages where sender_id='${ICH}' and text='${wort}' returning id`); }
    return ctx;
  },
};
module.exports = { ERSETZT };
if (require.main === module) A.laufen(GRUPPEN);
