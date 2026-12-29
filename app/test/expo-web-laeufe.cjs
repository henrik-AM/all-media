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
  glocke: 'glocke', einstellungen: 'einstellungen insel sync', profil: 'profil k28-profil k28-profilseite', erstellen: 'erstellen', community: 'community kanal k28-suchen',
  rundgang: 'smoke', kontaktinfo: 'kontaktinfo', nachrichtmenue: 'handbuch', karte: 'henrik2', ortsound: 'kasten8', kamera: 'kamera', sammlung: 'sammlungenweb', registrieren: 'elternnummer', zahlung: 'e16-5-zahlung',
  farbfilter: 'farbfilter', bildschirmzeit: 'bildschirmzeit bildschirmzeit-e16-8', speicher: 'e16-10-speicher', vorschlaege: 'vorschlaege', lenken: 'lenken', kanalbilder: 'k28-commbild markieren' };

const GRUPPEN = {
  async rundgang(g) {
    const [ctx, s] = await start(g); const leer = [];
    for (const [b, liste] of Object.entries({ messenger: ['friendmap', 'chats', 'camera', 'profile'], videos: ['home', 'portrait', 'landscape', 'search', 'profile'], communities: ['home', 'chats', 'search', 'profile'], settings: [null] }))
      for (const a of liste) { await A.bereich(s, b, a || undefined); if (!(await warteAuf(async () => (await s.locator('#root').innerText()).replace(/\s/g, '').length > 60))) leer.push(`${b}/${a}`); }
    pruefe('Alle 14 Ansichten öffnen und zeigen Inhalt', !leer.length, leer.join(', '));
    return ctx;
  },
  async kontaktinfo(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); await A.chatOeffnen(s, ANNA); await text(s, ANNA).click();
    pruefe('Aus dem Chat kommt die Kontaktinfo', await warteAuf(() => sichtbar(text(s, 'Kontaktinfo'))));
    pruefe('Mit Name, Foto-Knopf und Chatsperre', (await id(s, 'profil-name').innerText()) === ANNA && await sichtbar(id(s, 'kontaktbild-bearbeiten')) && await s.getByRole('switch', { name: 'Chat sperren' }).count() > 0);
    await text(s, 'Nachricht').click(); pruefe('„Nachricht" führt zurück in den Chat', await warteAuf(() => sichtbar(id(s, 'chat-eingabe'))));
    return ctx;
  },
  async nachrichtmenue(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); await A.chatOeffnen(s, ANNA); const satz = () => text(s, 'Hey! Wie läuft das Projekt?');
    const mid = (await idBeginn(s, 'nachricht-').filter({ hasText: 'Hey! Wie läuft das Projekt?' }).last().getAttribute('data-testid')).slice(10);
    const herz = () => zahl(`select count(*)::int n from message_reactions where user_id='${ICH}' and message_id='${mid}'`), stern = () => zahl(`select count(*)::int n from message_stars where user_id='${ICH}' and message_id='${mid}'`);
    try {
      await lang(s, satz()); pruefe('Menü bietet Antworten, Zitieren, Weiterleiten, Melden', await warteAuf(async () => { for (const w of ['Antworten', 'Zitieren', 'Weiterleiten', 'Melden']) if (!(await sichtbar(text(s, w)))) return false; return true; }));
      await text(s, '👍').click(); pruefe('Reaktion steht in der Datenbank', await warteAuf(async () => (await herz()) === 1));
      await lang(s, satz()); await text(s, 'Mit Stern markieren').click(); pruefe('Stern steht in der Datenbank', await warteAuf(async () => (await stern()) === 1));
      await lang(s, satz()); await text(s, 'Antworten').click(); await id(s, 'chat-eingabe').fill('Paket E Antwort'); await id(s, 'chat-senden').click();
      pruefe('Antwort trägt den Bezug', await warteAuf(async () => (await zahl(`select count(*)::int n from messages m where sender_id='${ICH}' and created_at>now()-interval '1 minute' and to_jsonb(m)::text like '%${mid}%'`)) === 1));
    } finally { await sql(`delete from message_reactions where user_id='${ICH}' and message_id='${mid}' returning message_id`); await sql(`delete from message_stars where user_id='${ICH}' and message_id='${mid}' returning message_id`); await sql(`delete from messages where sender_id='${ICH}' and created_at>now()-interval '2 minutes' returning id`); }
    return ctx;
  },
  async karte(g) {
    const [ctx, s] = await start(g, 'messenger', 'friendmap'); await s.getByLabel(/^Kartenansicht wählen/).click(); await s.getByLabel('Satellit', { exact: true }).click();
    pruefe('Kartenansicht lässt sich umstellen', await warteAuf(async () => await s.getByLabel('Kartenansicht wählen, gerade Satellit').count() === 1));
    pruefe('Standortfreigabe und Vollbild sind da', await s.getByRole('switch', { name: 'Deinen Standort teilen' }).count() > 0 && await s.getByLabel('Karte im Vollbild').count() === 1);
    return ctx; // Leaflet und Kacheln: expo-web-turnstile.cjs, nur unter der echten Herkunft möglich.
  },
  async ortsound(g) {
    const [ctx, s] = await start(g, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().click();
    const ort = s.getByRole('link', { name: /^Standort / }).filter({ visible: true }).first(), ortName = (await ort.getAttribute('aria-label')).slice(9); await ort.click();
    pruefe('Ort öffnet die Standortseite', await warteAuf(async () => await sichtbar(text(s, ortName, false)) && await s.getByRole('button', { name: 'Reels, alle anzeigen' }).filter({ visible: true }).count() > 0), ortName);
    await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().click();
    await s.getByRole('link', { name: /^Sound / }).filter({ visible: true }).first().click(); pruefe('Sound öffnet die Soundseite', await warteAuf(() => sichtbar(s.getByLabel(/^Songbild /).filter({ visible: true }).last())));
    return ctx;
  },
  async kamera(g) {
    const [ctx, s] = await start(g, 'messenger', 'camera');
    const [wahl] = await Promise.all([s.waitForEvent('filechooser'), s.getByLabel('Aus der Galerie wählen').click()]); await wahl.setFiles({ name: 'paket-e.png', mimeType: 'image/png', buffer: A.BILD });
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-chat').waitFor(); pruefe('Nach „Weiter“ steht die Frage nach dem Ziel', await sichtbar(id(s, 'ziel-insight')) && await sichtbar(id(s, 'ziel-story')));
    await id(s, 'ziel-chat').click(); pruefe('Chatziel zeigt die Kontakte', await warteAuf(() => sichtbar(text(s, ANNA)))); // Nicht abschicken: siehe OFFEN bei „anhang".
    return ctx;
  },
  async sammlung(g) {
    const name = 'Paket E ' + randomUUID().slice(0, 6); const [ctx, s] = await start(g, 'videos', 'profile');
    try {
      await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-playlist').click(); await id(s, 'formular-name').fill(name); await id(s, 'formular-absenden').click();
      const c = await warteAuf(async () => (await sql(`select id,art from sammlungen where user_id='${ICH}' and name='${name}'`))[0]); pruefe('Playlist ist eine echte Sammlung', !!c, c?.art);
      await oeffne(s, 'videos', 'profile'); pruefe('Und steht nach Neuladen im eigenen Profil', await warteAuf(async () => await s.getByText(name).count() > 0));
    } finally { await sql(`delete from sammlungen where user_id='${ICH}' and name='${name}' returning id`); }
    return ctx;
  },
  async registrieren(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await s.goto(BASIS); await id(s, 'anmelden-weg-email').click(); await s.getByText(/Registrieren/).filter({ visible: true }).last().click();
    // A1 (G15-2): neutrale Altersabfrage. Der Hinweis kommt erst nach dem Absenden, danach hilft kein anderes Datum.
    const eltern = s.getByLabel('Telefonnummer deines Elternteils'), datum = s.getByLabel('Geburtsdatum'), kind = `12.04.${new Date().getFullYear() - 14}`;
    const grenze = () => s.getByText(/Zustimmung eines Elternteils/).filter({ visible: true }).count(), senden = () => id(s, 'anmelden-absenden').click();
    const fehler = async () => (await id(s, 'anmelden-fehler').textContent({ timeout: 4000 }).catch(() => '')) || '';
    const formular = async () => { await id(s, 'anmelden-email').fill('paket-e-ohne@all-media.app'); await id(s, 'anmelden-passwort').fill('Nur-ein-Test-1!'); await s.getByLabel('Benutzername').fill('paketeohne' + String(Date.now()).slice(-6)); await s.getByLabel('Telefonnummer', { exact: true }).fill('+49 151 23456789'); };
    const vor = await zahl('select count(*)::int n from auth.users'); await formular(); await datum.fill(kind); await s.waitForTimeout(500);
    pruefe('Vor dem Absenden kein Hinweis auf die Altersgrenze', !(await grenze()) && !(await eltern.count()));
    await senden(); pruefe('Nach dem Absenden Hinweis und Feld für den Elternteil', await warteAuf(async () => (await grenze()) > 0 && await sichtbar(eltern)));
    await A.bilder('altershinweis-' + g);
    await datum.fill('12.04.1990'); await senden(); pruefe('Älteres Datum danach abgewiesen', await warteAuf(async () => /vor Kurzem ein Geburtsdatum/.test(await fehler())), await fehler());
    await s.getByLabel('Telefonnummer', { exact: true }).fill('+45 20 12 34 56'); await datum.fill(kind); await senden(); pruefe('Andere Landesvorwahl danach abgewiesen', await warteAuf(async () => /vor Kurzem ein Geburtsdatum/.test(await fehler())), await fehler());
    await s.reload(); await id(s, 'anmelden-weg-email').click(); await s.getByText(/Registrieren/).filter({ visible: true }).last().click(); await formular(); await datum.fill('12.04.1990'); await senden();
    pruefe('Auch nach Neuladen abgewiesen', await warteAuf(async () => /vor Kurzem ein Geburtsdatum/.test(await fehler())), await fehler());
    pruefe('Gemerkt wird nur eine Frist, kein Geburtsdatum', await s.evaluate(() => { const w = localStorage.getItem('all-media.eltern-noetig-bis'); return /^\d{13}$/.test(w || '') && !Object.values(localStorage).join().includes('12.04.'); }));
    const c2 = await A.fenster(g), e = await c2.newPage(); await e.goto(BASIS); await id(e, 'anmelden-weg-email').click(); await e.getByText(/Registrieren/).filter({ visible: true }).last().click();
    await id(e, 'anmelden-email').fill('paket-e-ohne@all-media.app'); await id(e, 'anmelden-passwort').fill('Nur-ein-Test-1!'); await e.getByLabel('Benutzername').fill('paketeohne' + String(Date.now()).slice(-6)); await e.getByLabel('Telefonnummer', { exact: true }).fill('+49 151 23456789'); await e.getByLabel('Geburtsdatum').fill('12.04.1990'); await id(e, 'anmelden-absenden').click();
    pruefe('Erwachsene ohne Vorgeschichte: keine Alterssperre, nur Zustimmung fehlt', await warteAuf(async () => /Bitte stimme den Nutzungsbedingungen/.test((await id(e, 'anmelden-fehler').textContent().catch(() => '')) || '')) && !/Geburtsdatum/.test(await id(e, 'anmelden-fehler').textContent())); await c2.close();
    pruefe('Ohne Zustimmung entsteht kein Konto', (await zahl('select count(*)::int n from auth.users')) === vor);
    return ctx;
  },
  async zahlung(g) {
    const METHODEN = `select count(*)::int n from zahlungsmethoden where user_id='${ICH}'`, vor = await zahl(METHODEN);
    const [ctx, s] = await start(g, 'settings'); await s.getByRole('button', { name: 'Zahlungsmethoden' }).first().click(); await id(s, 'methode-neu').click(); await id(s, 'anbieter-karte').waitFor();
    pruefe('Vier Anbieter, Apple Pay außerhalb von Safari mit Grund gesperrt', await idBeginn(s, 'anbieter-').count() === 4 && await s.getByLabel(/^Apple Pay, nicht verfügbar/).count() > 0);
    await id(s, 'methode-zurueck').click(); pruefe('Abbrechen speichert nichts', await warteAuf(() => sichtbar(id(s, 'methode-neu'))) && (await zahl(METHODEN)) === vor);
    return ctx;
  },
  async farbfilter(g) {
    const [ctx, s] = await start(g, 'settings'); const wert = async () => JSON.stringify(await sql(`select schluessel,wert from user_settings where user_id='${ICH}' and schluessel ilike '%farbfilter%'`)); /* Mischschichten statt CSS-filter: components/Farbfilter.tsx */ const filter = () => s.evaluate(() => [...document.querySelectorAll('#root *, body > div *')].some((e) => { const c = getComputedStyle(e); return c.mixBlendMode !== 'normal' && e.getBoundingClientRect().height > 300; }));
    try {
      await s.getByRole('button', { name: /^Farbfilter/ }).first().click(); pruefe('Sechs Filter zur Wahl', await s.getByRole('radio').filter({ visible: true }).count() === 6); const vor = await filter();
      await id(s, 'farbfilter-graustufen').click(); pruefe('Graustufen wirken auf die Seite', !vor && !!(await warteAuf(filter)));
      pruefe('Wahl steht im Konto', await warteAuf(async () => (await wert()).includes('graustufen')));
      await s.goto(BASIS); await A.angemeldet(s); pruefe('Nach Neuladen noch aktiv', !!(await warteAuf(filter)));
      await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Farbfilter/ }).first().click(); await s.getByRole('button', { name: 'Zurücksetzen' }).click(); pruefe('Zurücksetzen nimmt den Filter weg', await warteAuf(async () => !(await filter())));
    } finally { await s.waitForTimeout(600); await sql(`delete from user_settings where user_id='${ICH}' and schluessel ilike '%farbfilter%' returning schluessel`); }
    return ctx;
  },
  async bildschirmzeit(g) {
    const [ctx, s] = await start(g, 'settings'); const regeln = async () => JSON.stringify((await sql(`select regeln from bildschirmzeit_regeln where user_id='${ICH}'`))[0]?.regeln || null);
    await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`);
    try {
      await s.getByRole('button', { name: /^Limits/ }).first().click(); await id(s, 'bz-tageslimit').click(); await id(s, 'bz-erfolg').waitFor(); const a = await regeln(); pruefe('Tageslimit ist gespeichert', a !== 'null', a.slice(0, 90));
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Pausen-Erinnerung/ }).first().click(); await id(s, 'bz-pause').click(); await id(s, 'bz-pause-30').click();
      pruefe('Pausen-Erinnerung ist gespeichert', await warteAuf(async () => (await regeln()) !== a));
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Nutzung & Analyse/ }).first().click(); await id(s, 'bz-zeitraum-monat').click();
      pruefe('Analyse wechselt auf 30 Tage', await warteAuf(async () => await s.getByLabel('Nutzung der letzten 30 Tage').count() > 0));
    } finally { await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`); }
    return ctx;
  },
  async speicher(g) {
    const [ctx, s] = await start(g, 'settings'); const wert = async () => JSON.stringify(await sql(`select schluessel,wert from user_settings where user_id='${ICH}' order by 1`)); const vor = await wert();
    const gewaehlt = (n) => id(s, n).getAttribute('aria-checked');
    try {
      await s.getByRole('button', { name: /^Automatischer Download/ }).first().click(); await id(s, 'autodownload-foto-0').click(); pruefe('Fotos „Nie" steht im Konto', await warteAuf(async () => (await wert()) !== vor));
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Automatischer Download/ }).first().click(); pruefe('Nach Neuladen weiter gewählt', await warteAuf(async () => (await gewaehlt('autodownload-foto-0')) === 'true'));
    } finally { const alt = JSON.parse(vor).map((z) => z.schluessel); await sql(`delete from user_settings where user_id='${ICH}' and updated_at>now()-interval '1 minute'${alt.length ? ` and schluessel not in (${alt.map((k) => `'${k}'`).join(',')})` : ''} returning schluessel`); }
    return ctx;
  },
  async vorschlaege(g) {
    const [ctx, s] = await start(g, 'videos', 'home'); const karte = () => id(s, 'vorschlaege-videos').getByTestId('vorschlag-karte').filter({ hasText: KONTO.partner.handle }).first(); const folgt = () => zahl(`select count(*)::int n from follows where follower_id='${ICH}' and followee_id='${PARTNER}'`);
    try {
      await karte().waitFor(); pruefe('Vorschlag nennt einen Grund, keine Nummer', /gemeinsam|Gefolgt|Folgt/.test(await karte().innerText()) && !/\+?\d{6,}/.test(await karte().innerText()));
      // Solange das Konto noch lädt, sagt die App „gleich noch einmal": Dann muss die Karte stehen bleiben (OF Allein 21).
      for (let i = 0; i < 8 && (await folgt()) === 0; i++) { if (await karte().count()) await karte().getByTestId('vorschlag-folgen').click({ timeout: 2000 }).catch(() => {}); await s.waitForTimeout(600); }
      pruefe('Folgen steht in der Datenbank', await warteAuf(async () => (await folgt()) === 1));
    } finally { await sql(`delete from follows where follower_id='${ICH}' and followee_id='${PARTNER}' returning follower_id`); }
    await oeffne(s, 'videos', 'home'); await karte().waitFor();
    try { await id(s, 'vorschlaege-videos').getByTestId('vorschlag-entfernen').first().click(); pruefe('Entfernen merkt sich die Person', await warteAuf(async () => (await zahl(`select count(*)::int n from vorschlag_entfernt where user_id='${ICH}'`)) === 1)); }
    finally { await sql(`delete from vorschlag_entfernt where user_id='${ICH}' and created_at>now()-interval '2 minutes' returning ziel_id`); }
    return ctx;
  },
  async lenken(g) {
    const wort = 'paketeprobe' + randomUUID().slice(0, 4); const [ctx, s] = await start(g, 'settings'); const richtung = async () => (await sql(`select richtung::text r from feed_lenkung where user_id='${ICH}' and wert ilike '%${wort}%'`)).map((z) => z.r).join();
    try {
      await s.getByRole('button', { name: 'Feed steuern' }).first().click(); await id(s, 'suche-feld').fill('#' + wort.toUpperCase()); await s.getByLabel(/: Mehr davon$/).first().click(); const a = await warteAuf(richtung); pruefe('„Mehr davon" ist gespeichert, klein geschrieben', !!a, a);
      await s.waitForTimeout(800); // solange das Speichern läuft, nimmt das Blatt keinen zweiten Tipp an
      await s.getByLabel(new RegExp(`${wort}.*: Weniger davon$`, 'i')).first().click(); pruefe('Umstellen ersetzt statt zu verdoppeln', await warteAuf(async () => { const r = await richtung(); return r && r !== a && !r.includes(','); }), await richtung());
    } finally { await sql(`delete from feed_lenkung where user_id='${ICH}' and wert ilike '%${wort}%' returning id`); }
    return ctx;
  },
  async kanalbilder(g) {
    // Im Unterthema steht nur zur Wahl, wen die Datenbank freigibt. Ein Testkonto darf nur Testkonten markieren (darf_markieren_person).
    const [ctx, s] = await start(g, 'communities', 'home'); await text(s, 'Design Systeme').click(); await idBeginn(s, 'unterthema-').filter({ hasText: '# Allgemein' }).first().click();
    const bild = s.getByLabel('Community-Profil von David König').filter({ visible: true }).first(); await bild.waitFor(); pruefe('Absenderbild steht an der Kanalnachricht', true);
    const [p] = await sql(`select name, handle from profiles where id='${PARTNER}'`); const wahl = (name) => s.getByLabel(`${name} markieren`, { exact: true }).filter({ visible: true }).first();
    // Von Anfang an hinsehen: Früher blitzte die Person auf, bis die Datenbank antwortete.
    await s.evaluate(() => { window.__auf = 0; const t = () => { if (document.querySelector('[aria-label="David König markieren"]')) window.__auf++; window.__lauf = requestAnimationFrame(t); }; t(); });
    await id(s, 'chat-eingabe').pressSequentially('@Dav'); await s.waitForTimeout(3500); const auf = await s.evaluate(() => { cancelAnimationFrame(window.__lauf); return window.__auf; });
    pruefe('Wen die Datenbank nicht freigibt, der steht nie zur Wahl', auf === 0, `${auf} Bilder lang sichtbar`); await id(s, 'chat-eingabe').fill('');
    await id(s, 'chat-eingabe').pressSequentially(p.handle); pruefe('Beim Tippen von @ steht die Person zur Wahl', await warteAuf(() => sichtbar(wahl(p.name))));
    await wahl(p.name).click(); pruefe('Auswahl setzt den Namen ein', await warteAuf(async () => (await id(s, 'chat-eingabe').inputValue()) === p.handle + ' ')); await id(s, 'chat-eingabe').fill('');
    await bild.click(); pruefe('Antippen des Bildes öffnet das Profil', await warteAuf(async () => await sichtbar(id(s, 'profil-name')) && (await id(s, 'profil-name').innerText()) === 'David König'));
    return ctx;
  },
  async nachricht(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); const wort = 'Paket-E ' + randomUUID().slice(0, 8);
    pruefe('Chatliste hat Einträge', await warteAuf(async () => await idBeginn(s, 'chat-').count() > 3));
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
      await lang(s, zeile()); await id(s, 'aktion-stumm').click(); /* seit 24.12. mit Dauer */ await id(s, 'aktion-immer').click(); pruefe('Stummschalten steht in der Datenbank', await warteAuf(async () => (await stand('is_muted')) === true));
      await lang(s, zeile()); await id(s, 'aktion-stumm').click(); pruefe('Und lässt sich zurücknehmen', await warteAuf(async () => (await stand('is_muted')) === false));
      await lang(s, zeile()); await id(s, 'aktion-archiv').click(); pruefe('Archivieren steht in der Datenbank', await warteAuf(async () => (await stand('is_archived')) === true));
      pruefe('Archivierter Chat verschwindet aus der Liste', await warteAuf(async () => !(await sichtbar(zeile()))));
      await A.bereich(s, 'settings'); await id(s, 'einstellung-messenger-Archivierte Chats').click(); await text(s, 'Zurückholen').click();
      pruefe('Zurückholen aus dem Archiv', await warteAuf(async () => (await stand('is_archived')) === false));
    } finally { await sql(`update chat_members set is_muted=false,stumm_bis=null,is_archived=false where chat_id='${chat}' and user_id='${ICH}' returning chat_id`); }
    return ctx;
  },
  async anhang(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats'); await A.chatOeffnen(s, ANNA); await id(s, 'chat-anhang').click(); await idBeginn(s, 'anhang-').first().waitFor();
    pruefe('Anhang-Blatt zeigt neun Arten', await idBeginn(s, 'anhang-').count() === 9, String(await idBeginn(s, 'anhang-').count()));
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
