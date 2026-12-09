// Smoke-Test fuer die Web-Version.
//
// Voraussetzung: der Web-Server laeuft (node web-app.js) und playwright-core
// ist installiert:
//   npm i -D playwright-core && npx playwright install chromium
//
// Start:  node test/smoke.js
//
// Der Test prueft zuerst die Grundstruktur aus dem Figma-Prototypen (unten vier
// Bereiche, oben die Unterpunkte des jeweiligen Bereichs) und klickt danach
// jeden Unterpunkt durch. Am Ende werden alle Konsolenfehler ausgegeben.
// Exit-Code 1, wenn etwas fehlschlaegt.
//
// Der Test setzt den Server vor und nach dem Lauf auf den Startzustand zurueck
// (POST /api/reset), damit er wiederholbar ist und keine Testgruppen oder
// Testkommentare in der App zurueckbleiben.

const { chromium } = require('playwright-core');
const { anmelden, zuruecksetzen, beenden } = require('./_konto');
const { beispielprofilFolgen } = require('./_aufraeumen');
const K = require('./_kennungen');

const { chatOffen } = require('./_warten');
let failed = 0;
/*
 * `beleg` ist freiwillig und steht nur bei einem Fehlschlag da. Ohne ihn
 * meldet ein roter Lauf nur seine Ueberschrift, und man muss die Stelle von
 * Hand nachstellen, um zu sehen, was die Seite tatsaechlich gesagt hat.
 */
const assert = (label, cond, beleg) => {
  if (!cond) failed++;
  const zusatz = !cond && beleg ? `  — ${String(beleg).trim()}` : '';
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + zusatz);
};

// Die Struktur ist im Prototyp festgelegt und darf nicht abweichen.
const STRUCTURE = {
  messenger: ['friendmap', 'chats', 'camera', 'profile'],
  videos: ['home', 'portrait', 'landscape', 'search', 'profile'],
  communities: ['home', 'chats', 'search', 'profile'],
  settings: [],
};

(async () => {
  /*
   * Eine erfundene Kamera mitgeben.
   *
   * Ohne sie meldet Chrome „Requested device not found", die Seite schreibt
   * das brav in die Konsole, und der Lauf gilt als rot — obwohl jede
   * Pruefung bestanden hat. Mit den beiden Schaltern liefert Chrome ein
   * Testbild und beantwortet die Nachfrage selbst; damit wird die Aufnahme
   * wirklich geprueft statt nur der Fehlerfall.
   */
  const KAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  const b = await chromium.launch({ channel: 'chromium-headless-shell', args: KAMERA });
  const p = await b.newPage({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(process.env.ZIEL || 'http://localhost:3000', { waitUntil: 'load' });
  // Ohne Anmeldung ist die Seite leer: die Regeln der Datenbank lassen
  // anonyme Zugriffe nicht zu. Siehe test/_konto.js.
  const angemeldet = await anmelden(p);
  if (!angemeldet.ok) {
    console.error('Prüfkonto konnte sich nicht anmelden: ' + angemeldet.fehler);
    console.error('Ohne Anmeldung ist die Seite leer — dieser Lauf würde nichts prüfen.');
    process.exit(1);
  }
  await p.reload({ waitUntil: 'load' });
  await p.evaluate(() => window.Anmeldung?.bereit?.catch(() => null));
  // Auf den Startzustand — sonst zaehlt der zweite Lauf die Testkommentare
  // und Testgruppen des ersten mit.
  await zuruecksetzen(p);
  // E16-6: ein Querformat-Beispielvideo gehört dem privaten Beispielprofil @bob.
  await beispielprofilFolgen('@bob');
  await p.reload({ waitUntil: 'load' });
  await p.evaluate(() => window.Anmeldung?.bereit?.catch(() => null));
  await p.waitForTimeout(400);

  // --- Grundstruktur ---
  const areas = await p.$$eval('.navbtn', els => els.map(e => e.dataset.area));
  assert('Unten genau vier Bereiche', areas.length === 4);
  assert('Bereiche in Prototyp-Reihenfolge',
    areas.join(',') === 'messenger,videos,communities,settings');

  for (const [area, subs] of Object.entries(STRUCTURE)) {
    await p.click(`[data-area="${area}"]`);
    await p.waitForTimeout(400);
    const top = await p.$$eval('.topbar__btn', els => els.map(e => e.dataset.sub));
    assert(`Oben ${subs.length} Unterpunkte in ${area}`, top.join(',') === subs.join(','));
  }

  // --- jeder Unterpunkt oeffnet sich ---
  for (const [area, subs] of Object.entries(STRUCTURE)) {
    await p.click(`[data-area="${area}"]`);
    await p.waitForTimeout(300);
    for (const s of subs) {
      await p.click(`[data-sub="${s}"]`);
      await p.waitForTimeout(400);
      const active = await p.$eval(`[data-sub="${s}"]`, e => e.classList.contains('is-active'));
      const filled = await p.$eval('#main', e => e.textContent.trim().length > 0 || e.querySelector('.feed,.camera') !== null);
      assert(`${area}/${s} oeffnet`, active && filled);
    }
  }

  // --- Chat-Suche ---
  await p.click('[data-area="messenger"]');
  await p.click('[data-sub="chats"]');
  await p.waitForTimeout(350);
  await p.fill('#chatSearch', 'projekt');
  await p.waitForTimeout(300);
  assert('Chat-Suche filtert (projekt -> 1)', (await p.$$eval('[data-chat]', e => e.length)) === 1);
  await p.fill('#chatSearch', 'zzz');
  await p.waitForTimeout(300);
  assert('Leerzustand bei 0 Treffern', !!(await p.$('.empty')));
  await p.fill('#chatSearch', '');
  await p.waitForTimeout(300);

  // --- Filter ---
  await p.click('[data-filter="groups"]');
  await p.waitForTimeout(300);
  assert('Gruppen-Filter (2 Gruppen)', (await p.$$eval('[data-chat]', e => e.length)) === 2);
  await p.click('[data-filter="contacts"]');
  await p.waitForTimeout(300);
  assert('Kontakt-Filter (6 Einzelchats)', (await p.$$eval('[data-chat]', e => e.length)) === 6);
  await p.click('[data-filter="all"]');
  await p.waitForTimeout(300);

  // --- Chat oeffnen, senden, zurueck ---
  await p.click(await K.waehlerChat(p, 'Bob Müller'));
  // Der Verlauf kommt jetzt vom Server, nicht mehr aus dem Arbeitsspeicher —
  // eine feste Wartezeit reicht dafuer nicht zuverlaessig.
  await chatOffen(p);
  assert('Chat-Bereich nicht abgeschnitten', await p.$eval('#messages', e => e.clientHeight > 300));
  const before = await p.$$eval('.msg', e => e.length);
  await p.fill('#msgInput', 'Regressionstest');
  await p.click('#sendBtn');
  /*
   * Frueher antwortete der Server automatisch, und der Test erwartete zwei
   * neue Zeilen. Diese Antwort kam aus den Beispieldaten im Arbeitsspeicher —
   * es gibt sie nicht mehr, und es soll sie auch nicht geben: sie taeuschte
   * einen Gespraechspartner vor, den niemand hat. Geprueft wird jetzt, dass
   * die eigene Nachricht in der Datenbank landet und zurueckkommt.
   */
  assert('Nachricht senden',
    await K.bisWahr(p, `document.querySelectorAll('.msg').length >= ${before + 1}`));
  assert('Nachricht steht im Verlauf',
    (await p.$$eval('.msg', els => els[els.length - 1].textContent)).includes('Regressionstest'));
  await p.click('#chatBack');
  await p.waitForTimeout(400);
  assert('Zurueck aus Chat', !!(await p.$('#chatSearch')));

  // --- Story-Viewer: Henriks vier Punkte ---
  await p.click(await K.waehlerStory(p, 'Anna'));
  await p.waitForTimeout(400);
  assert('Story-Viewer oeffnet', !!(await p.$('.viewer')));
  await p.click('#storyLike');
  assert('Herz wird rot',
    await K.bisWahr(p, "document.querySelector('#storyLike')?.classList.contains('is-liked') === true"));
  /*
   * Seit Kasten 11.4 (29.09.2026) spielt der Betrachter ALLE Storys einer
   * Person nacheinander — ein Balken je Story. Hat Anna zwei, kommt Bob erst
   * nach der zweiten. Also so oft weiter, wie Anna Balken hat.
   */
  const annasBalken = await p.$$eval('.viewer__bar', (n) => n.length);
  for (let i = 0; i < annasBalken; i++) {
    await p.click('#storyNext');
    await p.waitForTimeout(400);
  }
  // Wer nach Anna kommt, haengt vom Gesehen-Stand ab: ungesehene Storys
  // stehen vorn (Kasten 11.1). Aus einem frueheren Lauf gesehen, rutscht
  // Anna hinter Bob, und nach ihr kommt David. Also aus der Liste lesen.
  const naechste = await p.evaluate(() => {
    const l = storyListeFuer('messenger');
    const i = l.map((x) => user(x.userId).name).lastIndexOf('Anna Schmidt');
    return l[i + 1] ? user(l[i + 1].userId).name : null;
  });
  assert('Rechts blaettert weiter', !!naechste &&
    await K.bisWahr(p, `document.querySelector('.viewer__name')?.textContent.trim() === ${JSON.stringify(naechste)}`));
  await p.click('#storyPrev');
  assert('Links blaettert zurueck',
    await K.bisWahr(p, "document.querySelector('.viewer__name')?.textContent.trim() === 'Anna Schmidt'"));
  // Einen Schritt zurueck steht Annas LETZTE Story da; das Herz sitzt auf
  // der ersten. Also bis zu ihr zurueck.
  for (let i = 1; i < annasBalken; i++) {
    await p.click('#storyPrev');
    await p.waitForTimeout(400);
  }
  assert('Like bleibt bestehen',
    await K.bisWahr(p, "document.querySelector('#storyLike')?.classList.contains('is-liked') === true"));

  await p.click('#storyReply');
  await p.fill('#storyReply', 'Story-Antwort');
  const w1 = await p.$eval('#storyFill', e => e.style.width);
  await p.waitForTimeout(2200);
  const w2 = await p.$eval('#storyFill', e => e.style.width);
  assert('Zeit steht waehrend des Tippens', w1 === w2);

  // Enter schickt bewusst nicht mehr ab - Henrik wollte einen sichtbaren
  // Senden-Pfeil. Der Test prueft beides: dass Enter nichts tut und dass
  // der Pfeil abschickt.
  await p.press('#storyReply', 'Enter');
  await p.waitForTimeout(400);
  assert('Enter schickt die Story-Antwort nicht ab', !!(await p.$('#storyReply')));

  assert('Senden-Pfeil ist nutzbar, sobald etwas dasteht',
    !(await p.$eval('#storySenden', e => e.disabled)));
  await p.click('#storySenden');
  // Die Antwort geht als Nachricht in die Datenbank; erst danach oeffnet
  // sich der Chat. 900 ms waren dafuer manchmal zu knapp.
  await p.waitForSelector('.chathead__name', { timeout: 10000 }).catch(() => {});
  assert('Antwort oeffnet den Chat', (await p.$eval('.chathead__name', e => e.textContent.trim())) === 'Anna Schmidt');
  assert('Antwort steht im Chat',
    await K.bisWahr(p, `[...document.querySelectorAll('.msg')].some((n) => n.textContent.includes('Story-Antwort'))`));
  await p.click('#chatBack');
  await p.waitForTimeout(400);

  /*
   * Die eigene Story.
   *
   * Bis zum 31.08.2026 war sie immer leer, und ein Tippen fuehrte zur Kamera.
   * Jedes Konto bekommt jetzt eine Test-Story mit Bild
   * (SUPABASE_SCHEMA_7_testkonto.sql) — ein Tippen oeffnet also den
   * Betrachter, so wie bei jeder anderen Story auch. Die Kamera wird darunter
   * ueber ihren eigenen Unterpunkt geprueft.
   */
  await p.click(await K.waehlerStory(p, 'Deine Story'));
  assert('Eigene Story oeffnet den Betrachter',
    await K.bisWahr(p, "!!document.querySelector('.viewer')"));
  assert('Eigene Story heisst "Deine Story"',
    (await p.$eval('.viewer__name', e => e.textContent.trim())) === 'Deine Story');
  await p.click('#storyClose').catch(() => p.mouse.click(200, 40));
  await p.waitForTimeout(400);

  // --- Kamera ueber ihren Unterpunkt ---
  await p.click('[data-sub="camera"]');
  await p.waitForTimeout(500);
  assert('Kamera oeffnet', !!(await p.$('.camera')));
  await p.click('[data-sub="chats"]');
  await p.waitForTimeout(400);

  // --- Plus-Menue: Gruppe, Kontakt, Kontaktliste ---
  const chatsBefore = await p.$$eval('[data-chat]', e => e.length);
  await p.click('#newChat');
  await p.waitForTimeout(400);
  assert('Neu-Menue mit drei Eintraegen', (await p.$$eval('[data-new]', e => e.length)) === 3);
  await p.click('[data-new="group"]');
  await p.waitForTimeout(400);
  // Schritt 1: erst die Personen auswaehlen (Name kommt erst danach).
  await p.click(`[data-member="${K.person('u1')}"]`);
  await p.waitForTimeout(250);
  await p.click(`[data-member="${K.person('u2')}"]`);
  await p.waitForTimeout(250);
  assert('Auswahl wird gezaehlt', (await p.$eval('.sheet__title', e => e.textContent)).includes('2'));
  await p.click('#groupNext');
  await p.waitForTimeout(400);
  // Schritt 2: Name und Info.
  assert('Schritt 2 fragt den Namen', !!(await p.$('#groupName')));
  await p.fill('#groupName', 'Smoke-Test-Gruppe');
  await p.click('#groupCreate');
  // Die Gruppe wird jetzt in der Datenbank angelegt — das dauert laenger als
  // ein Eintrag im Arbeitsspeicher.
  assert('Gruppe oeffnet sich als Chat',
    await K.bisWahr(p, "document.querySelector('.chathead__name')?.textContent.trim() === 'Smoke-Test-Gruppe'"));
  assert('Mitgliederzahl stimmt', (await p.$eval('.chathead__status', e => e.textContent.trim())) === '3 Mitglieder');
  await p.click('#chatBack');
  assert('Gruppe steht in der Chatliste',
    await K.bisWahr(p, `document.querySelectorAll('[data-chat]').length === ${chatsBefore + 1}`));

  await p.click('#newChat');
  await p.waitForTimeout(400);
  await p.click('[data-new="contacts"]');
  await p.waitForTimeout(500);
  assert('Kontaktliste oeffnet (6 Kontakte)', (await p.$$eval('[data-contact]', e => e.length)) === 6);
  await p.fill('#contactSearch', 'elif');
  await p.waitForTimeout(300);
  assert('Kontakt-Suche filtert (elif -> 1)', (await p.$$eval('[data-contact]', e => e.length)) === 1);
  await p.click('#contactsBack');
  await p.waitForTimeout(400);

  await p.click('#newChat');
  await p.waitForTimeout(400);
  await p.click('[data-new="contact"]');
  await p.waitForTimeout(400);
  /*
   * Den Hinweis im Blatt abholen.
   *
   * Bis zum 24.09.2026 stand er unten als Toast, halb durchsichtig über dem
   * Knopf; jetzt steht er rot im Blatt (#contactFehler, Kasten 3). Leeren,
   * auslösen, auf Text warten — ein festes Warten war mal zu früh, mal zu spät.
   */
  const hinweisNach = async (tue) => {
    await p.evaluate(() => {
      const t = document.querySelector('#contactFehler');
      if (t) { t.textContent = ''; t.hidden = true; }
    });
    await tue();
    await K.bisWahr(p, "(() => { const t = document.querySelector('#contactFehler'); return !!t && !t.hidden && t.textContent.trim().length > 0; })()");
    return p.$eval('#contactFehler', (e) => (e.hidden ? '' : e.textContent));
  };

  /*
   * Nummern, keine Kennungen.
   *
   * Henrik am 07.09.2026: „Kontakt hinzufuegen nur ueber Telefonnummer/QR-Code,
   * nicht Username." Seitdem weist schon `Telefon.pruefe` jede Eingabe mit
   * Buchstaben ab — „@niemand" kam also gar nicht mehr bis zur Suche, und
   * diese beiden Pruefungen lasen bis zum 10.09.2026 „Eine Telefonnummer
   * besteht aus Ziffern" statt der Antwort, um die es ihnen ging.
   */
  await p.fill('#contactHandle', '+49 151 0000000');
  const unbekannt = await hinweisNach(() => p.click('#contactAdd'));
  assert('Unbekannte Nummer wird abgelehnt', unbekannt.includes('noch kein Konto'), unbekannt);

  // Annas Nummer aus dem Testbestand (SUPABASE_SCHEMA_6_inhalte.sql).
  await p.fill('#contactHandle', '+49 151 2345678');
  const doppelt = await hinweisNach(() => p.click('#contactAdd'));
  assert('Doppelter Kontakt wird abgelehnt', doppelt.includes('bereits'), doppelt);

  // Buchstaben kommen erst gar nicht durch — die Regel selbst mitpruefen.
  await p.fill('#contactHandle', '@anna');
  const kennung = await hinweisNach(() => p.click('#contactAdd'));
  assert('Eine Kennung wird nicht mehr angenommen', kennung.includes('Ziffern'), kennung);
  await p.mouse.click(200, 40);
  await p.waitForTimeout(400);

  // --- Videos: Querformat und Explorer ---
  await p.click('[data-area="videos"]');
  await p.click('[data-sub="landscape"]');
  await p.waitForTimeout(400);
  /*
   * Neun geteilte Videos (die Filterleiste braucht von jeder Art — Standard,
   * 360°, Live — mehrere, sonst laesst sich nicht erkennen, ob sie wirklich
   * filtert, siehe test/_insel.js) plus die drei eigenen Testvideos, die
   * jedes Konto bekommt: Querformat, 360° und Live.
   */
  assert('Querformat zeigt 12 Videos', (await p.$$eval('[data-clip]', e => e.length)) === 12);
  await p.fill('#clipSearch', 'pasta');
  await p.waitForTimeout(300);
  assert('Querformat-Suche ohne Treffer', !!(await p.$('.empty')));
  await p.fill('#clipSearch', 'design');
  await p.waitForTimeout(300);
  assert('Querformat-Suche filtert (design -> 1)', (await p.$$eval('[data-clip]', e => e.length)) === 1);

  await p.click('[data-sub="search"]');
  await p.waitForTimeout(400);
  assert('Explorer zeigt sieben Abschnitte', (await p.$$eval('.exp', e => e.length)) === 7);
  await p.fill('#videoSearch', 'anna');
  await p.waitForTimeout(350);
  assert('Explorer filtert', (await p.$$eval('.exp', e => e.length)) < 7);
  await p.fill('#videoSearch', '');
  await p.waitForTimeout(300);

  // --- Kommentare (Bild-Feed) ---
  await p.click('[data-sub="home"]');
  await p.waitForTimeout(400);
  const hafen = await K.beitrag(p, 'Hafen um sechs');
  await p.click(`[data-paction="comment"][data-pid="${hafen}"]`);
  await p.waitForSelector('.comment', { timeout: 8000 }).catch(() => {});
  const kommentareVorher = await p.$$eval('.comment', e => e.length);
  assert(`Kommentare oeffnen (${kommentareVorher})`, kommentareVorher > 0);
  await p.fill('#commentInput', 'Testkommentar');
  await p.click('#commentSend');
  assert('Kommentar senden',
    await K.bisWahr(p, `document.querySelectorAll('.comment').length === ${kommentareVorher + 1}`));
  const ersterKommentar = await p.$eval('[data-clike]', (e) => e.getAttribute('data-clike'));
  await p.click(`[data-clike="${ersterKommentar}"]`);
  assert('Kommentar liken',
    await K.bisWahr(p, `document.querySelector('[data-clike="${ersterKommentar}"]')?.classList.contains('is-on') === true`));
  // Das Blatt sicher schliessen — ein Klick daneben traf nicht immer.
  await p.evaluate(() => document.querySelectorAll('.sheet-backdrop').forEach((e) => e.remove()));
  await p.waitForTimeout(400);

  // --- Profil aus Beitrag ---
  await p.click(`.post__name[data-profile="${K.person('u3')}"]`);
  await p.waitForSelector('.prof__name', { timeout: 8000 }).catch(() => {});
  /*
   * Wie viele Kacheln Clara hat, steht in der Datenbank und nicht mehr im
   * Quelltext — eine feste Zahl waere hier eine Wette auf den Bestand. Was
   * zaehlt: es ist ihr Profil, und es ist nicht leer.
   */
  assert('Profil aus Beitrag oeffnet',
    (await p.$eval('.prof__name', e => e.textContent.trim())) === 'Clara Weber' &&
    (await p.$$eval('.griditem', e => e.length)) > 0);

  // "Folgen" oder "Gefolgt" — welches von beiden dasteht, haengt davon ab, ob
  // man ihr schon folgt. Geprueft wird deshalb der Wechsel, nicht der Wert.
  const vorher = await p.$eval('#profFollow', e => e.textContent.trim());
  await p.click('#profFollow');
  assert('Folgen schaltet um',
    await K.bisWahr(p, `document.querySelector('#profFollow')?.textContent.trim() !== ${JSON.stringify(vorher)}`));
  await p.click('#profBack');
  await p.waitForTimeout(500);

  // --- Communitys: Chats, Suche, Profil ---
  await p.click('[data-area="communities"]');
  await p.click('[data-sub="chats"]');
  await p.waitForTimeout(400);
  // Henrik wollte hier persoenliche Chats sehen, keine Communitys - die
  // stehen schon unter Home. Es sind Leute ohne Telefonnummer, also solche,
  // die man aus einer Community kennt und nicht aus dem Telefonbuch.
  assert('Community-Chats zeigen persoenliche Chats', (await p.$$eval('[data-chat]', e => e.length)) === 4);
  assert('Community-Chats zeigen keine Communitys', (await p.$$eval('[data-commchat]', e => e.length)) === 0);
  assert('Filter Alle/Chats/Gruppen vorhanden', (await p.$$eval('[data-ccfilter]', e => e.length)) === 3);
  assert('Plus-Knopf zum Hinzufuegen', !!(await p.$('#commNewChat')));
  await p.click('[data-ccfilter="groups"]');
  await p.waitForTimeout(300);
  assert('Filter Gruppen zeigt nur die Gruppe', (await p.$$eval('[data-chat]', e => e.length)) === 1);
  await p.click('[data-ccfilter="all"]');
  await p.waitForTimeout(300);
  await p.click('[data-sub="search"]');
  await p.waitForTimeout(400);
  await p.click('[data-csfilter="people"]');
  await p.waitForTimeout(350);
  /*
   * Mindestens die neun Beispielprofile: sechs Kontakte plus drei, die noch
   * keine sind (damit sich "Kontakt hinzufuegen" ausprobieren laesst).
   *
   * Keine feste Zahl mehr: die Personensuche zeigt alle Konten der Datenbank,
   * und mit jedem echten Nutzer werden es mehr. Eine "=== 9" wuerde nach der
   * ersten Anmeldung eines Menschen fehlschlagen.
   */
  const personen = await p.$$eval('[data-befriend]', e => e.length);
  assert(`Filter Kontakte zeigt nur Profile (${personen})`, personen >= 9);
  await p.click('[data-csfilter="channels"]');
  await p.waitForTimeout(350);
  /*
   * Wie bei den Profilen oben keine feste Zahl mehr: die Suche zeigt alle
   * Communitys der Datenbank (passendeCommunitys), und jede echte oder von
   * einem Prüflauf angelegte kommt dazu — im Gesamtlauf 06.11. waren es
   * mehr als die sechs aus dem Bestand. Geprüft wird, was der Filter
   * verspricht: genau die Communitys der Seite, keine einzige Profilzeile.
   */
  const csFilter = await p.evaluate(() => ({
    zeilen: document.querySelectorAll('[data-community]').length,
    profile: document.querySelectorAll('[data-befriend]').length,
    soll: passendeCommunitys('').length,
  }));
  assert(`Filter Communitys zeigt nur Kanaele (${csFilter.zeilen}/${csFilter.soll}, Profile ${csFilter.profile})`,
    csFilter.zeilen >= 6 && csFilter.zeilen === csFilter.soll && csFilter.profile === 0);
  await p.click('[data-sub="profile"]');
  await p.waitForTimeout(400);
  assert('Community-Profil zeigt beide Abschnitte', (await p.$$eval('.exp__head', e => e.length)) === 2);
  assert('Profil wechseln steht über dem Profil', !!(await p.$('.switchbar')));

  // --- Einstellungen mit Dark-Mode ---
  await p.click('[data-area="settings"]');
  await p.waitForTimeout(400);
  assert('Einstellungen ohne obere Leiste', await p.$eval('#topbar', e => e.hidden));
  // Bis 24.11.2026 „ohne Seitentitel“ (Prototyp). Henrik, E16-1.4 (24.11.2026):
  // oben steht immer das aktuelle Oberthema — das geht dem Prototyp vor.
  assert('Einstellungen zeigen das Oberthema', !!(await p.$('#einstThema')));
  // Die vier Abschnitte aus dem Prototyp muessen da sein. Weitere sind seit
  // Henriks Rueckmeldung ausdruecklich erwuenscht, deshalb keine feste Anzahl.
  const abschnitte = await p.$$eval('[data-jump]', e => e.map(x => x.dataset.jump));
  assert('Prototyp-Abschnitte vorhanden',
    ['allgemein', 'messenger', 'videos', 'communitys'].every(a => abschnitte.includes(a)));
  assert('Zusaetzliche Abschnitte ergaenzt', abschnitte.length > 4);
  await p.click('[data-toggle="theme"]');
  await p.waitForTimeout(300);
  assert('Dark-Mode-Schalter', (await p.$eval('html', e => e.getAttribute('data-theme'))) === 'dark');
  await p.click('[data-toggle="theme"]');
  await p.waitForTimeout(300);

  /*
   * Zum Schluss aufraeumen: Testgruppe, Testkommentar, Testnachricht.
   *
   * Das lief bis zum 31.08.2026 ueber p.request — einen eigenen Kanal ohne
   * Anmeldung. Der Server nimmt den nicht mehr an: Zuruecksetzen fasst Zeilen
   * eines Kontos an und braucht deshalb dessen Anmeldung. Also aus der Seite
   * heraus, wo das Zugangstoken schon haengt.
   */
  await zuruecksetzen(p);

  console.log('');
  console.log(errs.length ? 'FEHLER:\n' + errs.join('\n') : 'Keine Konsolenfehler');
  await beenden(b, failed > 0 || errs.length > 0 ? 1 : 0);
})();
