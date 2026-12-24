#!/usr/bin/env node
/**
 * Feedback 28.09.2026, Kästen 11.1–11.2 und 13 (bearbeitet 15.10.2026).
 *
 *   10.1  „neues Unterthema erstellen“ öffnet das Formular sichtbar vor der
 *         Community-Homeseite (App: Formularblatt hing unter dem Hauptbildschirm).
 *   11.1  Im Unterthema-Chat steht oben nur „# Unterthema“ — ohne
 *         Community-Name und ohne Mitgliederzahl.
 *   11.2  Die Überschrift antippen führt auf die Homeseite der Community.
 *   13.1  Communitys-Home: drei Knöpfe Alle | Öffentlich | Privat unter der
 *         Suchleiste (Prototyp „Communitys - Home“).
 *   13.2  Die Filter wirken: Öffentlich zeigt nur öffentliche, Privat nur
 *         private beigetretene Communitys; Alle beide. Nicht beigetretene
 *         stehen nie auf Home (die stehen unter Suchen, Kasten 3.2).
 *   12.1  Im Einzelchat unter Communitys öffnet der Name die Chat-Einstellungen
 *         („Chat-Info“), nicht das Profil.
 *   12.2  Sie sehen aus wie die Kontaktinfo im Messenger — ohne Nummer, ohne
 *         eigenes Kontaktbild, ohne Umbenennen (Communitys ohne Nummer).
 *   12.3  Von dort zum Community- und zum Video-Profil.
 *   12.4  „In den Messenger wechseln anfragen“ steht jederzeit dort; ob es
 *         gilt, entscheidet die Datenbank (Schema 57).
 *   14.1  Das Plus unter Communitys → Chats öffnet eine eigene Seite „Neuer
 *         Chat“ mit Suche nach Community-Profilen (Name, Benutzername).
 *   14.2  Ein Profil antippen öffnet den Community-Chat: vorhandenen direkt,
 *         sonst legt der Server ihn mit bereich 'community' an.
 *
 * WAS DIESER LAUF ZEIGT
 *
 *   A  Ohne Netz: die App im Quelltext (ChatDetailScreen kanalName und
 *      onOpenCommunity, App.tsx verdrahtet; CommunitiesScreen FilterPillen
 *      mit genau diesen drei Schlüsseln und der Filterregel).
 *   B  Website im Prüfbrowser mit der Attrappe (test/_attrappe.js), also
 *      OHNE Supabase: Filter durchklicken und Listen vergleichen, Unterthema
 *      öffnen, Kopf lesen, Kopf anklicken.
 *
 * WAS ER NICHT ZEIGT: die App-Oberfläche (Simulator „All-Media Test“) und
 * echte Daten. Beides nach der Freigabe nachholen.
 *
 * Start:  BASE=http://localhost:3200 node test/k28-communitys.js
 *         (npm run test:k28-communitys; Vorgabe BASE=http://localhost:3000)
 *         OHNE_BROWSER=1 nur Teil A.  WURZEL=… prüft einen anderen Stand
 *         (nur Teil A, für die Gegenprobe).
 */

const fs = require('fs');
const path = require('path');

const WURZEL = process.env.WURZEL ? path.resolve(process.env.WURZEL) : path.join(__dirname, '..', '..');
const BASE = process.env.BASE || 'http://localhost:3000';
const lies = (rel) => {
  try {
    return fs.readFileSync(path.join(WURZEL, rel), 'utf8');
  } catch {
    return '';
  }
};

let fehler = 0;
let geprueft = 0;
const pruefe = (name, wahr, zusatz = '') => {
  geprueft++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz && !wahr ? '  — ' + zusatz : ''));
};

/* ------------------------------------------------------------- A ohne Netz */
function teilA() {
  console.log('\nA  App im Quelltext');
  const chat = lies('app/screens/messenger/ChatDetailScreen.tsx');
  const shell = lies('app/App.tsx');
  const home = lies('app/screens/communities/CommunitiesScreen.tsx');

  pruefe('10.1 Formularblatt hängt außerhalb der Vollbildansichten', /\{inhalt\}\s*\{\/\*[\s\S]*?\*\/\}\s*\{formular && \(/.test(shell));
  // Paket 5: 11.1 in Codex' Fassung (98fa4af) — istKanal statt kanalName als Weiche.
  pruefe('11.1 Kopf nimmt im Unterthema den Namen des Unterthemas', /istKanal \? `# \$\{kanalName \?\? ''\}` : chat\.name/.test(chat));
  pruefe('11.1 Mitgliederzahl nur außerhalb eines Unterthemas', /const kopfStatus = istKanal\s*\? ''/.test(chat) && /\{!istKanal && !!kopfStatus && \(/.test(chat));
  pruefe('11.2 Kopf im Unterthema ruft onOpenCommunity', /if \(kanalCommunity\) \{[\s\S]{0,120}onOpenCommunity\?\.\(kanalCommunity\.id\)/.test(chat));
  pruefe('11.2 App.tsx öffnet die Community-Homeseite', /onOpenCommunity=\{\(communityId\) => setOverlay\(\{ kind: 'community', communityId \}\)\}/.test(shell));
  pruefe('13.1 Home hat FilterPillen', /<FilterPillen pillen=\{FILTERS\}/.test(home));
  pruefe(
    '13.1 genau Alle | Öffentlich | Privat',
    /key: 'alle', label: 'Alle'[\s\S]*key: 'oeffentlich', label: 'Öffentlich'[\s\S]*key: 'privat', label: 'Privat'/.test(home)
  );
  const neu = lies('app/screens/communities/CommunityNeuerChatScreen.tsx');
  pruefe('14.1 Plus öffnet die Seite „Neuer Chat“', /onNewChat=\{\(\) => setOverlay\(\{ kind: 'neuerCommunityChat' \}\)\}/.test(shell));
  pruefe('14.1 Seite mit Suchleiste „Community-Profil suchen…“', /placeholder="Community-Profil suchen\.\.\."/.test(neu));
  pruefe('14.1 gesucht nach Name und Benutzername, nicht nach Nummer', /u\.name\.toLowerCase\(\)\.includes\(q\) \|\| u\.handle\.toLowerCase\(\)\.includes\(q\)/.test(neu) && !/phone/.test(neu));
  pruefe('14.2 Antippen öffnet den Community-Chat', /onChat=\{\(userId, name\) => void openChatWith\(userId, 'community', name\)\}/.test(shell));
  // Codex-Prüfung 10.11.2026, Fund 1: nicht nur die 500 vorgeladenen Profile.
  pruefe('14.1 App.tsx gibt der Seite die Datenbanksuche', /<CommunityNeuerChatScreen[\s\S]{0,300}suchen=\{aktion\.communitySuche\}/.test(shell));
  pruefe('14.1 Seite fragt ab zwei Zeichen die Datenbank, mit Pause', /Beitritt\.suchmuster\(query\)/.test(neu) && /setTimeout\(\(\) => \{\s*suchen\(query\)/.test(neu));
  pruefe('14.1 verspätete Antwort wird verworfen', /if \(aktuell\) setDb/.test(neu) && /aktuell = false/.test(neu) && /db\.wort === query/.test(neu));
  pruefe('14.1 Datenbanktreffer kommen dazu, Blockierte nicht', /for \(const p of db\.personen\)/.test(neu) && /!istBlockiert\(u\.id(, 'communitys')?\)/.test(neu)); // E16-6 (6.4): Sperre je Bereich
  pruefe('14.2 Name eines Datenbanktreffers geht mit', /onChat\(u\.id, u\.name\)/.test(neu) && /chatAnlegenUndOeffnen\(userId, wo, person\?\.name \?\? nameAusSuche\)/.test(shell) && /name: name \?\? 'Chat'/.test(shell));
  // Fund 2: Annehmen/Ablehnen zieht die offene Chat-Info und ihren Rücksprung mit.
  zustandSetzenProbe(shell);
  const kp = lies('app/screens/messenger/ContactProfileScreen.tsx');
  pruefe('12.1 Community-Einzelchat ruft onOpenChatInfo', /if \(onOpenChatInfo && communityChats\.some\(\(c\) => c\.id === chat\.id\)\) onOpenChatInfo\(\);/.test(chat));
  pruefe('12.1 App.tsx öffnet ContactProfileScreen bereich="community"', /kind: 'communityChatInfo'[\s\S]*<ContactProfileScreen\s+bereich="community"/.test(shell));
  pruefe('12.2 Nummer und Kontaktbild nur im Messenger', /\{imMessenger && !!person\.phone &&/.test(kp) && /\{imMessenger && <Druck/.test(kp));
  pruefe('12.4 Zeile „In den Messenger wechseln anfragen“', /In den Messenger wechseln anfragen/.test(kp));
  pruefe(
    '13.2 Filterregel über beigetretenen Communitys',
    /c\.joined &&[\s\S]{0,60}\(filter === 'alle' \|\| \(filter === 'privat'\) === \(c\.visibility === 'private'\)\)/.test(home)
  );
}

/*
 * Die echte messengerZustandSetzen aus App.tsx (per TypeScript-AST
 * herausgelöst) mit einem nachgebauten setOverlay ausführen.
 */
function zustandSetzenProbe(shell) {
  let ts;
  try {
    ts = require('typescript');
  } catch {
    return pruefe('12.4 messengerZustandSetzen ausführbar', false, 'typescript fehlt');
  }
  const baum = ts.createSourceFile('App.tsx', shell, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let quelle = null;
  (function such(k) {
    if (ts.isVariableDeclaration(k) && ts.isIdentifier(k.name) && k.name.text === 'messengerZustandSetzen') quelle = k.getText(baum);
    else ts.forEachChild(k, such);
  })(baum);
  if (!quelle) return pruefe('12.4 messengerZustandSetzen gefunden', false);
  const js = ts.transpileModule(`type Overlay = any; type Chat = any;\nmodule.exports = (setOverlay, chatInKette) => { const ${quelle}; return messengerZustandSetzen; };`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const m = { exports: {} };
  new Function('module', 'exports', js)(m, m.exports);
  let overlay;
  const setzen = m.exports((f) => (overlay = typeof f === 'function' ? f(overlay) : f), require('./_rueckweg').chatInKette);
  const chatOverlay = { kind: 'chat', chat: { id: 'cc-1', messengerAnfrage: 'eingegangen' } };
  overlay = { kind: 'communityChatInfo', chat: { id: 'cc-1', messengerAnfrage: 'eingegangen' }, zurueck: chatOverlay };
  setzen('cc-1', 'angenommen');
  pruefe('12.4 Annehmen: offene Chat-Info zeigt „angenommen“', overlay.kind === 'communityChatInfo' && overlay.chat.messengerAnfrage === 'angenommen', JSON.stringify(overlay));
  pruefe('12.4 Annehmen: Chat hinter dem Zurückpfeil ebenso', overlay.zurueck.chat.messengerAnfrage === 'angenommen', JSON.stringify(overlay.zurueck));
  overlay = { kind: 'communityChatInfo', chat: { id: 'cc-2', messengerAnfrage: 'eingegangen' }, zurueck: chatOverlay };
  setzen('cc-1', 'keine');
  pruefe('12.4 fremde Chat-Info bleibt unberührt', overlay.chat.messengerAnfrage === 'eingegangen');
  // Kasten M23-1: der Chat selbst wird überall nachgezogen, wo er in der Kette steht.
  pruefe('12.4 derselbe Chat hinter der fremden Info wird nachgezogen', overlay.zurueck.chat.messengerAnfrage === 'keine');
  overlay = { kind: 'chat', chat: { id: 'cc-1', messengerAnfrage: 'eingegangen' } };
  setzen('cc-1', 'keine');
  pruefe('12.4 offener Chat wie bisher', overlay.chat.messengerAnfrage === 'keine');
}

/* --------------------------------------------------- B Website mit Attrappe */
async function teilB() {
  console.log(`\nB  Website mit Attrappe (${BASE})`);
  const { chromium } = require('playwright-core');
  const { attrappe, bestand, community, ICH } = require('./_attrappe');

  const daten = bestand({
    users: {
      [ICH]: { id: ICH, name: 'Test Konto', handle: 'test', initials: 'TK' },
      'u-anna': { id: 'u-anna', name: 'Anna Schmidt', handle: 'anna', initials: 'AS' },
      'u-ben': { id: 'u-ben', name: 'Ben Berg', handle: 'benno', initials: 'BB', phone: '+49 151 0000000' },
      'u-cara': { id: 'u-cara', name: 'Cara Klein', handle: 'cara', initials: 'CK' },
      'u-block': { id: 'u-block', name: 'Bernd Blockiert', handle: 'bernd', initials: 'BB' },
    },
    blockiert: ['u-block'],
    blockiertIn: { 'u-block': ['messenger', 'videos', 'communitys'] }, // E16-6 (6.4): Sperren je Bereich
    communityChats: [
      { id: 'cc-ben', name: 'Ben Berg', userId: 'u-ben', isGroup: false, preview: 'Hallo', time: '12:00', unread: 0 },
      { id: 'cc-cara', name: 'Cara Klein', userId: 'u-cara', isGroup: false, preview: 'Hi', time: '11:00', unread: 0, messengerAnfrage: 'eingegangen' },
    ],
    communities: [
      community('c-oeff', 'Fotografie', { visibility: 'public', members: 40 }),
      community('c-priv', 'Geheimclub', { visibility: 'private', members: 7 }),
      community('c-fremd', 'Kochen', { visibility: 'public', joined: false }),
    ],
  });

  const browser = await chromium.launch();
  try {
    const seite = await browser.newPage({ viewport: { width: 400, height: 860 } });
    const seitenfehler = [];
    seite.on('pageerror', (e) => seitenfehler.push(e.message));
    const aufrufe = await attrappe(seite, daten, {
      '/api/communities/c-oeff/channels/c-oeff-k1': { messages: [] },
      '/api/kontakte/u-anna/chat': { ok: true, chatId: 'cc-anna', bereich: 'community' },
      '/api/chats/cc-ben/messenger-anfrage': { ok: false, error: 'Schreibt euch erst ein paar Nachrichten' },
      // Fund 1: ein Profil, das nicht unter den vorgeladenen steht.
      '/api/community-suche': (a) => {
        const q = new URL(a.url()).searchParams.get('q') || '';
        return { communities: [], personen: 'fernweit'.startsWith(q) ? [{ id: 'u-fern', name: 'Fritz Fern', handle: 'fernweit' }] : [] };
      },
      '/api/kontakte/u-fern/chat': { ok: true, chatId: 'cc-fern', bereich: 'community' },
      // Fund 2: Annehmen ändert, was der nächste Bootstrap liefert.
      '/api/chats/cc-cara/messenger-antwort': () => {
        daten.communityChats.find((c) => c.id === 'cc-cara').messengerAnfrage = 'angenommen';
        daten.chats = [{ id: 'mc-cara', name: 'Cara Klein', userId: 'u-cara', isGroup: false, preview: '', time: '11:05', unread: 0 }];
        return { ok: true };
      },
    });
    await seite.goto(BASE, { waitUntil: 'domcontentloaded' });
    await seite.waitForSelector('[data-area="communities"]', { timeout: 15000 });
    await seite.click('[data-area="communities"]');
    await seite.click('[data-sub="home"]').catch(() => {});
    await seite.waitForSelector('[data-cfilter]', { timeout: 10000 });

    const pillen = await seite.$$eval('[data-cfilter]', (e) => e.map((p) => p.textContent.trim()));
    pruefe('13.1 Knöpfe Alle | Öffentlich | Privat', JSON.stringify(pillen) === '["Alle","Öffentlich","Privat"]', JSON.stringify(pillen));

    const liste = () => seite.$$eval('[data-community]', (e) => e.map((r) => r.dataset.community).sort().join(','));
    pruefe('13.2 Alle: beide beigetretenen, nicht „Kochen“', (await liste()) === 'c-oeff,c-priv', await liste());
    await seite.click('[data-cfilter="oeffentlich"]');
    pruefe('13.2 Öffentlich: nur Fotografie', (await liste()) === 'c-oeff', await liste());
    pruefe('13.2 Öffentlich ist markiert', await seite.$eval('[data-cfilter="oeffentlich"]', (p) => p.classList.contains('is-active')));
    await seite.click('[data-cfilter="privat"]');
    pruefe('13.2 Privat: nur Geheimclub', (await liste()) === 'c-priv', await liste());
    await seite.click('[data-cfilter="alle"]');
    pruefe('13.2 zurück auf Alle: wieder beide', (await liste()) === 'c-oeff,c-priv', await liste());
    if (process.env.BILDER) await seite.waitForTimeout(900), await seite.screenshot({ path: path.join(process.env.BILDER, 'k28-13-home.png') });

    // 11.1/11.2: Fotografie → Allgemein → Thema → Chat
    await seite.click('[data-community="c-oeff"]');
    await seite.waitForSelector('[data-channel]', { timeout: 10000 });
    await seite.click('[data-channel]');
    await seite.waitForSelector('[data-thema]', { timeout: 10000 });
    await seite.click('[data-thema]');
    await seite.waitForSelector('#commMsgs', { timeout: 10000 });
    const kopf = (await seite.textContent('#kanalKopf')).replace(/\s+/g, ' ').trim();
    pruefe('11.1 Kopf zeigt genau „# Allgemein“', kopf === '# Allgemein', kopf);
    pruefe('11.1 kein Community-Name im Kopf', !kopf.includes('Fotografie'), kopf);
    pruefe('11.1 keine Mitgliederzahl im Kopf', !/Mitglied/.test(kopf), kopf);
    if (process.env.BILDER) await seite.waitForTimeout(900), await seite.screenshot({ path: path.join(process.env.BILDER, 'k28-11-kopf.png') });
    await seite.click('#kanalKopf');
    await seite.waitForSelector('[data-channel]', { timeout: 5000 }).catch(() => {});
    const danach = await seite.locator('#main').textContent();
    pruefe(
      '11.2 Kopf führt auf die Homeseite der Community',
      (await seite.locator('[data-channel]').count()) > 0 && danach.includes('Fotografie') && !(await seite.$('#commMsgs')),
      danach.trim().slice(0, 80)
    );

    // 10.1: das Formular „Neues Unterthema“ liegt sichtbar vor der Homeseite.
    // Paket 5: seit Kasten 10.2 (main, Paket 3) ist es die Erstellen-Seite, kein Blatt mehr.
    await seite.click('#neuesUnterthema');
    await seite.waitForSelector('[data-erstellseite="unterthema"]', { state: 'visible', timeout: 5000 }).catch(() => {});
    const blatt = await seite.$('[data-erstellseite="unterthema"]');
    const oben = blatt && (await seite.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const mitte = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2));
      return el.contains(mitte);
    }, blatt));
    pruefe('10.1 Formular „Neues Unterthema“ liegt sichtbar oben', !!oben && /Unterthema/.test(await blatt.textContent()));
    await seite.click('#esZu').catch(() => {});
    await seite.waitForSelector('[data-erstellseite]', { state: 'detached', timeout: 5000 }).catch(() => {});

    // 14.1/14.2: Plus unter Communitys → Chats
    await seite.click('[data-sub="chats"]');
    await seite.waitForSelector('#commNewChat', { timeout: 10000 });
    await seite.click('#commNewChat');
    await seite.waitForSelector('[data-commneuerchat]', { timeout: 5000 }).catch(() => {});
    pruefe('14.1 Plus öffnet die Seite „Neuer Chat“', !!(await seite.$('[data-commneuerchat]')) && (await seite.textContent('.pagehead__title')).trim() === 'Neuer Chat');
    pruefe('14.1 kein Blatt mit „Kontakt hinzufügen“', !(await seite.$('[data-cneu]')));
    pruefe('14.1 Bereich bleibt Chats', (await seite.$eval('#topbar .is-active', (n) => n.dataset.sub)) === 'chats');
    const personen = () => seite.$$eval('[data-neuerchat]', (e) => e.map((b) => b.dataset.neuerchat).sort().join(','));
    pruefe('14.1 ohne Eingabe alle Profile außer mir und Blockierten', (await personen()) === 'u-anna,u-ben,u-cara', await personen()); // ohne 'me', 'u-block'
    await seite.fill('#commNeuerChatInput', 'bernd');
    await seite.waitForTimeout(150);
    pruefe('14.1 Blockierte auch gesucht nicht', (await personen()) === '', await personen());
    await seite.fill('#commNeuerChatInput', 'fernweit');
    await seite.waitForSelector('[data-neuerchat="u-fern"]', { timeout: 5000 }).catch(() => {});
    pruefe('14.1 nicht vorgeladenes Profil kommt aus der Datenbank', (await personen()) === 'u-fern', await personen());
    pruefe('14.1 Suchfeld behält die Eingabe', (await seite.inputValue('#commNeuerChatInput')) === 'fernweit');
    pruefe('14.1 Datenbank wurde mit dem Suchwort gefragt', aufrufe.some((a) => a.pfad === '/api/community-suche'));
    await seite.fill('#commNeuerChatInput', 'ann');
    await seite.waitForTimeout(150);
    pruefe('14.1 Suche „ann“ findet nur Anna', (await personen()) === 'u-anna', await personen());
    await seite.fill('#commNeuerChatInput', 'benno');
    await seite.waitForTimeout(150);
    pruefe('14.1 Suche über den Benutzernamen', (await personen()) === 'u-ben', await personen());
    if (process.env.BILDER) await seite.waitForTimeout(900), await seite.screenshot({ path: path.join(process.env.BILDER, 'k28-14-neuer-chat.png') });
    // Ben hat schon einen Community-Chat → direkt öffnen, ohne Server
    const vorher = aufrufe.length;
    await seite.click('[data-neuerchat="u-ben"]');
    await seite.waitForSelector('#chatBack', { timeout: 5000 }).catch(() => {});
    pruefe('14.2 vorhandener Chat geht direkt auf', !!(await seite.$('#chatBack')));
    pruefe('14.2 dafür kein neuer Chat beim Server', !aufrufe.slice(vorher).some((a) => a.pfad.endsWith('/chat') && a.methode === 'POST'));
    // 12.1–12.4: Name im Community-Einzelchat → Chat-Info
    const kopfZiel = await seite.$('.chathead__body');
    pruefe('12.1 Name im Community-Einzelchat führt zur Chat-Info, nicht zum Profil',
      !!(await seite.$('.chathead__body[data-chatinfo]')) && !(await seite.$('.chathead__body[data-profile]')));
    await kopfZiel.click();
    await seite.waitForSelector('#kpBack', { timeout: 5000 }).catch(() => {});
    const info = (await seite.locator('#overlay').textContent()) || '';
    pruefe('12.2 Titel „Chat-Info“', (await seite.textContent('#overlay .chathead__name')).trim() === 'Chat-Info');
    pruefe('12.2 keine Telefonnummer', !info.includes('+49 151'), info.slice(0, 120));
    pruefe('12.2 kein eigenes Kontaktbild, kein Bearbeiten', !(await seite.$('#kpFoto')) && !(await seite.$('#kpEdit')));
    pruefe('12.2 keine Messenger-Gruppen, kein „Kontakt teilen“', !/gemeinsame Gruppe|Kontakt teilen|Kontaktdetails/.test(info));
    pruefe('12.2 Aufbau wie im Messenger (Medien, Benachrichtigungen, Blockieren)', /Medien, Links, Doks/.test(info) && /Benachrichtigungen/.test(info) && /blockieren/.test(info));
    pruefe('12.3 Community- und Video-Profil', !!(await seite.$('[data-kp="communityprofil"]')) && !!(await seite.$('[data-kp="videoprofil"]')));
    pruefe('12.4 „In den Messenger wechseln anfragen“', !!(await seite.$('[data-kp-messenger="fragen"]')));
    if (process.env.BILDER) await seite.waitForTimeout(900), await seite.screenshot({ path: path.join(process.env.BILDER, 'k28-12-chatinfo.png') });
    await seite.click('[data-kp-messenger="fragen"]');
    await seite.waitForTimeout(600);
    pruefe('12.4 fragt die Datenbank (POST messenger-anfrage)', aufrufe.some((a) => a.pfad === '/api/chats/cc-ben/messenger-anfrage' && a.methode === 'POST'));
    pruefe('12.4 ihre Ablehnung steht als Meldung da', /Schreibt euch erst ein paar Nachrichten/.test(await seite.locator('body').textContent()));
    await seite.click('#kpBack');
    await seite.waitForSelector('#chatBack', { timeout: 5000 }).catch(() => {});
    pruefe('12.1 Zurück führt in den Chat', !!(await seite.$('#chatBack')) && !(await seite.$('#kpBack')));

    // Anna hat keinen → Server legt einen Community-Chat an
    await seite.click('#chatBack');
    await seite.click('[data-sub="chats"]');
    await seite.click('#commNewChat');
    await seite.waitForSelector('[data-neuerchat="u-anna"]', { timeout: 5000 });
    await seite.click('[data-neuerchat="u-anna"]');
    await seite.waitForTimeout(800);
    const anlage = aufrufe.find((a) => a.pfad === '/api/kontakte/u-anna/chat' && a.methode === 'POST');
    pruefe('14.2 neuer Chat mit bereich „community“', !!anlage && JSON.parse(anlage.body || '{}').bereich === 'community', JSON.stringify(anlage));

    // Fund 1: Datenbanktreffer anschreiben
    await seite.click('[data-sub="chats"]').catch(() => {});
    await seite.click('#commNewChat');
    await seite.fill('#commNeuerChatInput', 'fernweit');
    await seite.waitForSelector('[data-neuerchat="u-fern"]', { timeout: 5000 });
    await seite.click('[data-neuerchat="u-fern"]');
    await seite.waitForTimeout(800);
    const fern = aufrufe.find((a) => a.pfad === '/api/kontakte/u-fern/chat' && a.methode === 'POST');
    pruefe('14.2 Datenbanktreffer bekommt einen Community-Chat', !!fern && JSON.parse(fern.body || '{}').bereich === 'community', JSON.stringify(fern));

    // Fund 2: Annehmen in der Chat-Info → Info zeigt danach „Zum Messenger-Chat“
    await seite.click('[data-sub="chats"]').catch(() => {});
    await seite.click('#commNewChat');
    await seite.waitForSelector('[data-neuerchat="u-cara"]', { timeout: 5000 });
    await seite.click('[data-neuerchat="u-cara"]');
    await seite.waitForSelector('.chathead__body[data-chatinfo]', { timeout: 5000 });
    await seite.click('.chathead__body[data-chatinfo]');
    await seite.waitForSelector('[data-kp-messenger="ja"]', { timeout: 5000 });
    pruefe('12.4 eingegangene Anfrage: Annehmen und Ablehnen', !!(await seite.$('[data-kp-messenger="nein"]')));
    await seite.click('[data-kp-messenger="ja"]');
    await seite.waitForSelector('[data-kp-messenger="oeffnen"]', { timeout: 5000 }).catch(() => {});
    pruefe('12.4 nach Annehmen bleibt die Chat-Info offen', !!(await seite.$('#kpBack')));
    pruefe('12.4 … mit „Zum Messenger-Chat“ statt Annehmen/Ablehnen', !!(await seite.$('[data-kp-messenger="oeffnen"]')) && !(await seite.$('[data-kp-messenger="ja"]')));
    await seite.click('[data-kp-messenger="oeffnen"]');
    await seite.waitForSelector('#chatBack', { timeout: 5000 }).catch(() => {});
    pruefe('12.4 „Zum Messenger-Chat“ öffnet den Messenger-Chat', !!(await seite.$('#chatBack')) && (await seite.evaluate(() => document.body.textContent.includes('Cara Klein'))));
    pruefe('keine Fehler in der Seite', seitenfehler.length === 0, seitenfehler.join(' | '));
  } finally {
    await browser.close();
  }
}

(async () => {
  teilA();
  if (!process.env.OHNE_BROWSER && !process.env.WURZEL) await teilB();
  console.log(`\n${geprueft - fehler}/${geprueft} Prüfungen bestanden`);
  process.exit(fehler ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
