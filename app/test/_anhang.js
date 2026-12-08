// Prueft zwei Knoepfe, die vorher nur einen Hinweis ausgegeben haben:
//   - das Plus in der Nachrichtenzeile (Galerie, Standort, Kontakt)
//   - die drei Punkte im Profil einer anderen Person
//
// Start:  node test/_anhang.js   (Server muss laufen)

const { chromium } = require('playwright-core');
const { anmelden, zuruecksetzen, beenden } = require('./_konto');
const K = require('./_kennungen');
const path = require('path');

const ZIEL = process.env.ZIEL || 'http://localhost:3000/';

const BILD = path.join(__dirname, '_testbild.png');
require('./_fixtures').bereiteFixturesVor();

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  // Ohne Deckel wartet ein blockierter Klick sonst endlos.
  page.setDefaultTimeout(8000);

  const browserFehler = [];
  page.on('pageerror', (e) => browserFehler.push('JS-Fehler: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && browserFehler.push('Konsole: ' + m.text()));

  // Ortssuche (Nominatim) abfangen: kein Netzverkehr zum echten Dienst.
  const ORT = { lat: '47.421066', lon: '10.985365', name: 'Zugspitze',
    address: { road: 'Zugspitze', postcode: '82475', city: 'Grainau' } };
  let ortsAnfragen = 0;
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    ortsAnfragen++;
    const body = route.request().url().includes('/reverse') ? ORT : [ORT];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.goto(ZIEL, { waitUntil: 'load' });

  // Ohne Anmeldung ist die Seite leer: die Regeln der Datenbank lassen

  // anonyme Zugriffe nicht zu. Siehe test/_konto.js.

  const angemeldet = await anmelden(page);
  if (!angemeldet.ok) {

    console.error('Prüfkonto konnte sich nicht anmelden: ' + angemeldet.fehler);
    console.error('Ohne Anmeldung ist die Seite leer — dieser Lauf würde nichts prüfen.');

    // Ohne diesen Schluss lebt das chrome-headless-shell weiter, haelt die
    // geerbte Ausgabe-Pipe offen und laesst den Gesamtlauf haengen (09.09.2026).
    await beenden(browser, 1);

  }

  await page.reload({ waitUntil: 'load' });

  await page.evaluate(() => window.Anmeldung?.bereit?.catch(() => null));
  await page.evaluate(() => localStorage.removeItem('am-eigene-medien'));
  await zuruecksetzen(page);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(500);

  const ergebnisse = [];
  const pruefe = async (name, fn) => {
    try {
      await fn();
      ergebnisse.push(true);
      console.log('  OK   ' + name);
    } catch (e) {
      ergebnisse.push(false);
      console.log('  FEHL ' + name + ' — ' + (e.message || 'kein Treffer'));
    }
  };

  const imChat = async () => {
    await page.click('[data-area="messenger"]');
    await page.waitForTimeout(300);
    await page.click(await K.waehlerChat(page, 'Anna Schmidt'));
    await page.waitForTimeout(600);
  };

  const anhangAuf = async (art) => {
    await page.click('#attach');
    await page.waitForSelector('[data-anhang]', { timeout: 3000 });
    await page.click(`[data-anhang="${art}"]`);
  };

  // Offene Blätter schließen, auch nach einem Fehlschlag (sonst fängt das
  // Blatt jeden folgenden Klick ab — 06.11.2026: 0/12 statt 1 Fehler).
  const blaetterZu = () => page.evaluate(() => {
    document.querySelectorAll('.sheet-backdrop').forEach((e) => e.remove());
  }).then(() => page.waitForTimeout(300));

  console.log('\nAnhang im Chat');
  await imChat();

  /*
   * Kasten 28/6 (Henrik 28.09.2026, Website seit 11.10.2026): Das Plus ist ein
   * Raster runder Symbole mit Kurztexten. „Foto aufnehmen" sitzt als Kamera
   * im Eingabefeld, GIF und Sticker hinter ihrem eigenen Knopf, Live-Standort
   * ist bis zum eigenen Server ausgeblendet (6.4). Die alte Liste mit acht
   * Punkten prüfte also einen Stand, den es nicht mehr gibt. Die Liste wird
   * weiter vollständig geprüft, weil ein verschwundener Punkt sonst niemandem
   * auffällt. Ausführlich: test/k28-anhaenge.js.
   */
  await pruefe('Das Plus zeigt alle Anhang-Arten', async () => {
    try {
      await page.click('#attach');
      await page.waitForSelector('[data-anhang]', { timeout: 3000 });
      const punkte = await page.$$eval('[data-anhang]', (els) => els.map((e) => e.textContent.trim()));
      const soll = ['Galerie', 'Dokument', 'Standort', 'Standort anfragen', 'Kontakt'];
      if (JSON.stringify(punkte) !== JSON.stringify(soll)) throw new Error(punkte.join(' | '));
    } finally {
      // Das Anhang-Menue schliesst wie das Neu-Menue: Tippen daneben. Das
      // muss auch nach einem Fehlschlag passieren — ein offenes Blatt legt
      // sonst jede folgende Pruefung lahm, und dann sieht es aus, als waere
      // alles kaputt statt nur diese eine Sache.
      await page.mouse.click(195, 60);
      await page.waitForTimeout(300);
    }
  });

  /*
   * Kasten 28/6.5: Standort über die Ortssuche (Nominatim) statt einer festen
   * Liste aus der Datenbank. Die Suche wird im Browser abgefangen — der Lauf
   * schickt keine Anfrage an den echten Dienst. Die Karte in der Blase führt
   * seither zur Kartenansicht des Ortes, nicht mehr zur Explorer-Ortsseite.
   */
  await pruefe('Standort landet als Karte im Chat', async () => {
    try {
      await anhangAuf('standort');
      await page.waitForSelector('#ortSucheFeld', { timeout: 5000 });
      await page.fill('#ortSucheFeld', 'Zugspitze');
      await page.click('#ortSucheKnopf');
      await page.waitForSelector('[data-treffer="0"]', { timeout: 5000 });
      await page.click('[data-treffer="0"]');
      await page.click('#ortSenden');
      await page.waitForFunction(
        () => [...document.querySelectorAll('.msg__standortName')]
          .some((n) => n.textContent.includes('Zugspitze')),
        null, { timeout: 10000 }
      ).catch(() => {});
      const namen = await page.$$eval('.msg__standortName', (els) => els.map((e) => e.textContent));
      if (!namen.includes('Zugspitze')) throw new Error(namen.join(' | ') || 'keine Karte');
      const adresse = await page.$eval('.msg__standortSub', (e) => e.textContent);
      if (!adresse.trim()) throw new Error('keine Adresse auf der Karte');
    } finally {
      await blaetterZu();
    }
  });
  await pruefe('Ortssuche abgefangen, nicht am echten Dienst', async () => {
    if (ortsAnfragen < 1) throw new Error('keine Suche abgefangen');
  });

  await pruefe('Die Standort-Karte fuehrt zur Kartenansicht des Ortes', async () => {
    try {
      await page.click('.msg__standort[data-msglat]');
      await page.waitForSelector('#ortAnsichtKarte', { timeout: 5000 });
    } finally {
      await blaetterZu();
    }
  });

  await pruefe('Kontakt landet als Karte im Chat', async () => {
    try {
      await anhangAuf('kontakt');
      await page.waitForSelector('[data-kontakt]', { timeout: 3000 });
      // Verschlüsselung und Persistierung zuerst; die UI behält ihre 10s-Grenze.
      const [res] = await Promise.all([
        page.waitForResponse(r =>
          /^\/api\/messages\/[^/]+\/anhang$/.test(new URL(r.url()).pathname)
          && r.request().method() === 'POST', { timeout: 60000 }),
        page.click(`[data-kontakt="${K.person('u4')}"]`),
      ]);
      const daten = await res.json();
      if (!res.ok() || !daten.ok || !daten.message?.id) {
        throw new Error(daten.error || 'Kontakt nicht gespeichert: HTTP ' + res.status());
      }
      await page.waitForFunction(
        () => [...document.querySelectorAll('.msg__kontaktText strong')]
          .some((n) => n.textContent.includes('David König')),
        null, { timeout: 10000 }
      );
      const namen = await page.$$eval('.msg__kontaktText strong', (els) => els.map((e) => e.textContent));
      if (!namen.includes('David König')) throw new Error(namen.join(' | ') || 'keine Kontaktkarte');
    } finally {
      await blaetterZu();
    }
  });

  await pruefe('Der Chatpartner steht nicht in der Auswahl', async () => {
    await anhangAuf('kontakt');
    await page.waitForSelector('[data-kontakt]', { timeout: 3000 });
    const ids = await page.$$eval('[data-kontakt]', (els) => els.map((e) => e.dataset.kontakt));
    if (ids.includes(K.person('u1'))) throw new Error('Anna Schmidt steht in ihrem eigenen Chat zur Auswahl');
    await page.click('[data-sheet-close]');
  });

  await pruefe('Foto wird wirklich angezeigt, nicht nur benannt', async () => {
    // Der Fehlschlag darf nicht als unbehandelte Zusage enden - sonst
    // bricht Node ab, statt die Pruefung rot zu melden.
    const wartet = page.waitForEvent('filechooser').catch(() => null);
    await anhangAuf('galerie');
    const auswahl = await wartet;
    if (!auswahl) throw new Error('die Dateiauswahl ging nicht auf');
    const [res] = await Promise.all([
      page.waitForResponse(r =>
        /^\/api\/messages\/[^/]+\/anhang$/.test(new URL(r.url()).pathname)
        && r.request().method() === 'POST', { timeout: 60000 }),
      auswahl.setFiles(BILD),
    ]);
    const daten = await res.json();
    if (!res.ok() || !daten.ok || !daten.message?.id) {
      throw new Error(daten.error || 'Foto nicht gespeichert: HTTP ' + res.status());
    }

    /*
     * Auf die Blase warten, nicht auf die Uhr.
     *
     * Hier stand waitForTimeout(1000). Das Bild wird erst hochgeladen und der
     * Chat danach neu gezeichnet — unter Last dauert das laenger als eine
     * Sekunde, und dann meldete dieser Schritt "kein Bild in der Blase",
     * obwohl das Bild Bruchteile spaeter dastand.
     */
    await page
      .waitForFunction(() => document.querySelectorAll('.msg__bild').length > 0, null, {
        timeout: 15000,
      })
      .catch(() => {});
    const bilder = await page.$$eval('.msg__bild', (els) => els.length);
    if (bilder < 1) throw new Error('kein Bild in der Blase');
  });

  await pruefe('Die Chatliste zeigt den Anhang als Vorschau', async () => {
    await page.click('#chatBack');
    await page.waitForTimeout(600);
    const text = await page.$eval('#main', (e) => e.textContent);
    if (!text.includes('Foto')) throw new Error('Vorschau fehlt');
  });

  console.log('\nWeitere Optionen im Profil');

  const demokontakt = K.person('u1');
  await pruefe('Der Mehr-Knopf zeigt fuenf Optionen', async () => {
    /*
     * Erst den Hinweis abwarten, dann die Leiste anklicken.
     *
     * Die Prüfung davor verschickt ein Foto; der Zettel „Foto gesendet" liegt
     * danach ueber der unteren Leiste und faengt jeden Klick ab. Im
     * Gesamtlauf kippte die Pruefung daran (21.09.2026) — einzeln nicht, weil
     * der Zettel dort laengst weg war. Gewartet wird auf sein Verschwinden,
     * nicht auf eine Zahl von Millisekunden.
     */
    await page
      .waitForFunction(
        // Der Zettel wird ueber `hidden` gesteuert (toast() in
        // web/public/app.js, 2200 ms). Eine Klasse gibt es dafuer nicht — auf
        // sie zu pruefen waere sofort wahr und damit gar keine Pruefung.
        () => {
          const t = document.querySelector('#toast');
          return !t || t.hidden;
        },
        null, { timeout: 10000 }
      )
      .catch(() => {});
    await page.click('[data-area="videos"]');
    await page.waitForSelector('.post__name[data-profile]', { timeout: 10000 });
    // Nur den bekannten Demokontakt im Feed stummschalten, blockieren und melden.
    await page.locator(`.post__name[data-profile="${demokontakt}"]`).first().click();
    await page.waitForSelector('.prof__name', { timeout: 10000 });
    await page.waitForTimeout(400);
    await page.click('#profMore');
    await page.waitForSelector('[data-popt]', { timeout: 3000 });
    const punkte = await page.$$eval('[data-popt]', (els) => els.map((e) => e.textContent.trim()));
    if (punkte.length !== 5) throw new Error(punkte.join(' | '));
    if (!punkte.some((t) => t.includes('Blockieren'))) throw new Error(punkte.join(' | '));
  });

  await pruefe('Stummschalten wird im Profil angezeigt', async () => {
    await page.click('[data-popt="stumm"]');
    // Stummschalten geht in die Datenbank, danach wird das Profil frisch
    // geholt — feste Wartezeiten reichen dafuer nicht.
    await page.waitForFunction(
      () => /stummgeschaltet/.test(document.querySelector('.prof__hinweis')?.textContent ?? ''),
      null, { timeout: 10000 }
    ).catch(() => {});
    const hinweis = await page.$eval('.prof__hinweis', (e) => e.textContent).catch(() => 'kein Hinweis');
    if (!hinweis.includes('stummgeschaltet')) throw new Error(hinweis);
  });

  const istKontakt = () => page.evaluate(async (id) => {
    const antwort = await fetch('/api/bootstrap');
    if (!antwort.ok) throw new Error(`Kontakte: HTTP ${antwort.status}`);
    return (await antwort.json()).contacts.some((kontakt) => kontakt.id === id);
  }, demokontakt);
  await pruefe('Blockieren nimmt die Person aus den Kontakten', async () => {
    if (!(await istKontakt())) throw new Error('Demoprofil war vor dem Blockieren kein Kontakt');
    await page.click('#profMore');
    await page.waitForSelector('[data-popt]');
    await page.click('[data-popt="block"]');
    // Kasten 6.4 (E16-6): Blatt „<Name> blockieren“ mit drei Bereichen. Aus
    // den Kontakten nimmt die Person nur die Messenger-Sperre.
    await page.waitForSelector('.sheet [data-blockbereich="messenger"]', { timeout: 8000 });
    if (await page.$eval('.sheet [data-blockbereich="messenger"]', (e) => e.getAttribute('aria-checked')) !== 'true') {
      await page.click('.sheet [data-blockbereich="messenger"]');
    }
    await page.click('#blockSpeichern');
    await page.waitForFunction(
      () => /blockiert/.test(document.querySelector('.prof__hinweis')?.textContent ?? ''),
      null, { timeout: 10000 }
    ).catch(() => {});
    const hinweis = await page.$eval('.prof__hinweis', (e) => e.textContent).catch(() => 'kein Hinweis');
    if (!hinweis.includes('blockiert')) throw new Error(hinweis);
    if (await istKontakt()) throw new Error('Demoprofil ist nach dem Blockieren noch ein Kontakt');
  });

  await pruefe('Der Nachricht-Knopf ist dann gesperrt', async () => {
    const aus = await page.$eval('#profMessage', (e) => e.disabled);
    if (!aus) throw new Error('Knopf ist noch aktiv');
  });

  /*
   * Kasten RS 3: Melden ist ein eigenes Blatt (DSA Art. 16) — Kategorie,
   * Begründung, Häkchen „nach bestem Wissen“, Eingangsbestätigung im Blatt
   * statt im Hinweis unten. Ausführlich prüft das test/rs3-melden.js.
   */
  await pruefe('Melden fragt nach Kategorie und Begründung', async () => {
    await page.click('#profMore');
    await page.waitForSelector('[data-popt]');
    await page.click('[data-popt="melden"]');
    await page.waitForSelector('[data-mkat]', { timeout: 3000 });
    const kategorien = await page.$$eval('[data-mkat]', (els) => els.length);
    if (kategorien < 3) throw new Error('nur ' + kategorien + ' Kategorien');
    await page.click('[data-mkat="betrug_spam"]');
    await page.fill('#meldenText', 'Prüflauf: wirbt in jeder Nachricht');
    await page.check('#meldenHaken');
    await page.click('#meldenSenden');
    await page.waitForSelector('[data-melden-bestaetigung]', { timeout: 10000 }).catch(() => {});
    const hinweis = await page.$eval('[data-melden-bestaetigung]', (e) => e.textContent).catch(() => '');
    if (!hinweis.includes('Danke')) throw new Error(hinweis || 'keine Eingangsbestätigung');
  });

  await zuruecksetzen(page);
  await page.evaluate(() => localStorage.removeItem('am-eigene-medien'));

  const fehler = ergebnisse.filter((ok) => !ok).length;
  const eindeutig = [...new Set(browserFehler)];
  console.log(`\n${ergebnisse.length - fehler} von ${ergebnisse.length} Pruefungen bestanden`);
  console.log(eindeutig.length ? 'Konsolenfehler:\n' + eindeutig.join('\n') : 'Konsolenfehler: keine');

  await beenden(browser, fehler || eindeutig.length ? 1 : 0);
})();
