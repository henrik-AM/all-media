// Prueft Punkt 2 aus Henriks Rueckmeldung vom 26.08.2026:
//
//   "Bearbeitungsansicht wirkt leer; Einstellungen (z. B. Chat sperren) sind
//    nicht funktionsfähig. Inspiration WhatsApp — mehr Felder hinzufügen;
//    Einstellungen müssen echte Funktion haben."
//
// Der Punkt hier ist nicht, dass die Schalter DA sind - das waren sie vorher
// auch. Geprueft wird, dass sie WIRKEN: also dass ihr Stand nach dem
// Schliessen und erneuten Oeffnen noch derselbe ist und dass er sich
// ausserhalb des Blattes bemerkbar macht.
//
// Start:  node test/_chatoptionen.js   (Server muss laufen)

const { chromium } = require('playwright-core');
const { anmelden, zuruecksetzen, beenden } = require('./_konto');
const K = require('./_kennungen');

const ZIEL = process.env.ZIEL || 'http://localhost:3000/';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  page.setDefaultTimeout(8000);

  const browserFehler = [];
  page.on('pageerror', (e) => browserFehler.push('JS-Fehler: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && browserFehler.push('Konsole: ' + m.text()));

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
  await zuruecksetzen(page);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#topbar button');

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

  const zurListe = async () => {
    await page.click('[data-area="messenger"]');
    await page.waitForSelector('#chatSearch');
    await page.waitForTimeout(200);
  };

  /** Die Chat-Einstellungen zu c2 oeffnen (langes Druecken auf die Zeile). */
  const optionen = async () => {
    await zurListe();
    const zeile = await page.$(await K.waehlerChat(page, 'Bob Müller'));
    const kasten = await zeile.boundingBox();
    await page.mouse.move(kasten.x + kasten.width / 2, kasten.y + kasten.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(400);
    await page.click('[data-copt="einstellungen"]');
    // Auf das Blatt warten statt auf die Uhr: es kommt erst, wenn die
    // Chatdaten da sind. 500 ms waren dafuer eine Wette.
    await page.waitForSelector('.chatopt__name', { timeout: 10000 }).catch(() => {});
  };

  /*
   * Einen Schalter umlegen und warten, bis er wirklich umgelegt ist.
   *
   * Vorher stand hier ueberall waitForTimeout(500). Der Schalter geht aber
   * erst um, wenn der Server geantwortet hat - und wer vorher das Blatt
   * schliesst, prueft anschliessend einen Stand, der nie gespeichert wurde.
   */
  const schalte = async (was) => {
    const vorher = await page.$eval(`[data-chatopt="${was}"]`, (n) => n.classList.contains('is-on'));
    await page.click(`[data-chatopt="${was}"]`);
    await page
      .waitForFunction(
        ([w, v]) => document.querySelector(`[data-chatopt="${w}"]`)?.classList.contains('is-on') !== v,
        [was, vorher], { timeout: 10000 }
      )
      .catch(() => {});
  };

  const zu = async () => {
    await page.click('[data-sheet-close]').catch(() => {});
    await page.evaluate(() => document.querySelector('.sheet-backdrop')?.remove());
    await page.waitForTimeout(300);
  };

  console.log('\nChat-Einstellungen');

  await pruefe('Das Blatt zeigt, um wen es geht', async () => {
    await optionen();
    const name = await page.$eval('.chatopt__name', (n) => n.textContent.trim());
    if (name !== 'Bob Müller') throw new Error('steht „' + name + '"');
  });

  await pruefe('Es steht mehr darin als die frueheren sechs Punkte', async () => {
    const punkte = await page.$$eval('.sheet .item', (n) => n.length);
    if (punkte < 10) throw new Error('nur ' + punkte + ' Punkte');
  });

  await pruefe('Die Punkte sind in Abschnitte sortiert', async () => {
    const koepfe = await page.$$eval('.sheet .listhead', (n) => n.map((x) => x.textContent.trim()));
    for (const noetig of ['Benachrichtigungen', 'Datenschutz', 'Inhalt', 'Verwalten']) {
      if (!koepfe.includes(noetig)) throw new Error('„' + noetig + '" fehlt: ' + koepfe.join(' | '));
    }
  });

  await pruefe('„Chat sperren" gibt es überhaupt', async () => {
    if (!(await page.$('[data-chatopt="sperren"]'))) throw new Error('kein Schalter');
  });

  await pruefe('„Chat sperren" merkt sich seinen Stand', async () => {
    await page.click('[data-chatopt="sperren"]');
    // Der Schalter geht erst an, wenn der Server geantwortet hat. Feste
    // Wartewerte reichten dafuer in der Kette nicht.
    await page
      .waitForFunction(
        () => document.querySelector('[data-chatopt="sperren"]')?.classList.contains('is-on'),
        null, { timeout: 10000 }
      )
      .catch(() => {});
    const an = await page.$eval('[data-chatopt="sperren"]', (n) => n.classList.contains('is-on'));
    if (!an) throw new Error('der Schalter bleibt aus');

    await zu();
    await optionen();
    const nochAn = await page.$eval('[data-chatopt="sperren"]', (n) => n.classList.contains('is-on'));
    if (!nochAn) throw new Error('nach dem erneuten Öffnen wieder aus — das ist keine echte Funktion');
  });

  await pruefe('Ein gesperrter Chat zeigt in der Liste keine Vorschau', async () => {
    await zu();
    await zurListe();
    const zeile = await page.$eval(await K.waehlerChat(page, 'Bob Müller'), (n) => n.textContent);
    if (zeile.includes('Schicke dir die Datei')) throw new Error('die Vorschau steht weiter da');
    if (!zeile.includes('Gesperrt')) throw new Error('kein Hinweis auf die Sperre');
  });

  await pruefe('Ein gesperrter Chat fragt vor dem Öffnen nach', async () => {
    await page.click(await K.waehlerChat(page, 'Bob Müller'));
    await page.waitForSelector('#nachfrageJa', { timeout: 10000 }).catch(() => {});
    const nachfrage = await page.$('#nachfrageJa');
    if (!nachfrage) throw new Error('er geht ohne Nachfrage auf');
    await page.click('#nachfrageNein');
    await page.waitForTimeout(400);
    if (await page.$('#chatBack')) throw new Error('„Abbrechen" öffnet den Chat trotzdem');
  });

  await pruefe('Nach „Öffnen" geht der Chat auf', async () => {
    await page.click(await K.waehlerChat(page, 'Bob Müller'));
    await page.waitForSelector('#nachfrageJa', { timeout: 10000 });
    await page.click('#nachfrageJa');
    // Der Chat holt seine Nachrichten aus der Datenbank, bevor er steht.
    await page.waitForSelector('#chatBack', { timeout: 10000 }).catch(() => {});
    if (!(await page.$('#chatBack'))) throw new Error('er bleibt zu');
    await page.click('#chatBack');
    await page.waitForSelector('#chatSearch', { timeout: 10000 }).catch(() => {});
  });

  await pruefe('Die Sperre laesst sich wieder aufheben', async () => {
    await optionen();
    await schalte('sperren');
    await zu();
    await zurListe();
    // Das Aufheben geht in die Datenbank; danach wird die Liste neu geholt.
    const waehler = await K.waehlerChat(page, 'Bob Müller');
    await page.waitForFunction(
      (w) => !(document.querySelector(w)?.textContent ?? '').includes('Gesperrt'),
      waehler, { timeout: 10000 }
    ).catch(() => {});
    const zeile = await page.$eval(waehler, (n) => n.textContent);
    if (zeile.includes('Gesperrt')) throw new Error('die Sperre steht noch');
  });

  await pruefe('„Stumm" merkt sich seinen Stand', async () => {
    await optionen();
    await schalte('stumm');
    await zu();
    await optionen();
    const an = await page.$eval('[data-chatopt="stumm"]', (n) => n.classList.contains('is-on'));
    if (!an) throw new Error('nach dem erneuten Öffnen wieder aus');
  });

  await pruefe('Ein langes Blatt scrollt, statt oben aus dem Bild zu laufen', async () => {
    const { hoehe, inhalt, scrollt } = await page.$eval('.sheet', (n) => ({
      hoehe: n.getBoundingClientRect().height,
      inhalt: n.scrollHeight,
      scrollt: getComputedStyle(n).overflowY,
    }));
    if (hoehe > 844) throw new Error('das Blatt ist ' + Math.round(hoehe) + 'px hoch');
    if (inhalt > hoehe + 1 && scrollt !== 'auto' && scrollt !== 'scroll') {
      throw new Error('der Inhalt passt nicht und das Blatt scrollt nicht');
    }
  });

  await pruefe('„Mitteilungen" merkt sich seinen Stand', async () => {
    await page.locator('[data-chatopt="mitteilungen"]').scrollIntoViewIfNeeded();
    await schalte('mitteilungen');
    await zu();
    await optionen();
    const an = await page.$eval('[data-chatopt="mitteilungen"]', (n) => n.classList.contains('is-on'));
    if (an) throw new Error('nach dem erneuten Öffnen wieder an');
  });

  /*
   * Seit Kasten RS 3 (DSA Art. 16) öffnet „Melden" das Melden-Blatt: Grund
   * wählen, Begründung, Bestätigung — die Eingangsbestätigung steht im Blatt,
   * nicht mehr im Toast. Danach „Fertig", sonst verdeckt das Blatt die
   * nächsten Schritte.
   */
  await pruefe('„Melden" fragt nach einem Grund statt nur zu bestätigen', async () => {
    await page.click('[data-chatopt-aktion="melden"]');
    await page.waitForSelector('[data-mkat]', { timeout: 10000 }).catch(() => {});
    if (!(await page.$('[data-mkat]'))) throw new Error('kein Melden-Blatt mit Gründen');
    await page.click('[data-mkat="betrug_spam"]');
    await page.fill('#meldenText', 'Unerwünschte Werbung im Chat');
    if (await page.$('#meldenHaken')) await page.check('#meldenHaken');
    await page.click('#meldenSenden');
    await page.waitForSelector('[data-melden-bestaetigung]', { timeout: 10000 }).catch(() => {});
    const text = (await page.textContent('[data-melden-bestaetigung]').catch(() => '')) || '';
    if (!text.includes('angekommen')) throw new Error('Bestätigung fehlt: „' + text.trim().slice(0, 80) + '"');
    await page.click('#meldenFertig').catch(() => {});
  });

  await pruefe('„Blockieren" wirkt und laesst sich wieder aufheben', async () => {
    await zu();
    await optionen();
    const wartetAuf = (soll) =>
      page
        .waitForFunction(
          (s) => document.querySelector('[data-chatopt="blockieren"]')?.textContent.trim() === s,
          soll, { timeout: 10000 }
        )
        .catch(() => {});

    // Kasten 6.4 (E16-6): der Punkt öffnet das Blatt „<Name> blockieren“;
    // der Bereich des Chats (Messenger) ist vorausgewählt.
    await page.click('[data-chatopt="blockieren"]');
    await page.waitForSelector('.sheet [data-blockbereich="messenger"]', { timeout: 8000 });
    if (await page.$eval('.sheet [data-blockbereich="messenger"]', (e) => e.getAttribute('aria-checked')) !== 'true') {
      await page.click('.sheet [data-blockbereich="messenger"]');
    }
    await page.click('#blockSpeichern');
    await wartetAuf('Blockierung aufheben');
    const text = await page.$eval('[data-chatopt="blockieren"]', (n) => n.textContent.trim());
    if (text !== 'Blockierung aufheben') throw new Error('der Knopf sagt „' + text + '"');
    await page.click('[data-chatopt="blockieren"]');
    await page.waitForSelector('#blockEntsperren', { timeout: 8000 });
    await page.click('#blockEntsperren');
    await wartetAuf('Blockieren');
    const zurueck = await page.$eval('[data-chatopt="blockieren"]', (n) => n.textContent.trim());
    if (zurueck !== 'Blockieren') throw new Error('der Knopf sagt „' + zurueck + '"');
    await zu();
  });

  /*
   * Der Weg von der Community in den Messenger (Henrik, 18.09.2026).
   *
   * Der Punkt stand bis zum 21.09.2026 nur in app/App.tsx und war dort
   * typgeprüft, aber nie ausgelöst. Typgeprüft heisst: der Knopf ist richtig
   * beschriftet. Ob er etwas bewirkt, sagt das nicht.
   *
   * Geprüft wird die Folge, nicht der Knopf — Stand seit 24.09. siehe unten.
   */
  console.log('\nVon der Community in den Messenger');

  const communityOptionen = async (name) => {
    await page.click('[data-area="communities"]');
    // Der Bereich startet auf „Home" (STARTPUNKT in web/public/app.js) — die
    // Chats liegen einen Reiter weiter, sonst wartet man auf Zeilen, die es
    // auf dieser Seite gar nicht gibt.
    await page.click('#topbar [data-sub="chats"]');
    await page.waitForSelector('[data-chat]');
    const zeile = await page.$(await K.waehlerChat(page, name));
    if (!zeile) throw new Error('kein Chat „' + name + '" in den Communitys');
    const kasten = await zeile.boundingBox();
    await page.mouse.move(kasten.x + kasten.width / 2, kasten.y + kasten.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForSelector('.coptkopf', { timeout: 10000 });
  };

  await pruefe('Der Punkt steht im Community-Zweierchat', async () => {
    await communityOptionen('Greta Hoffmann');
    if (!(await page.$('[data-copt="messenger"]'))) {
      const da = await page.$$eval('.sheet .item__label', (n) => n.map((x) => x.textContent.trim()));
      throw new Error('nicht im Blatt: ' + da.join(' | '));
    }
  });

  /*
   * Seit dem 24.09.2026 (Feedback 21.09., Kasten 3) legt der Punkt keinen
   * Messenger-Chat mehr an. Er fragt — und erst wenn die andere Seite
   * annimmt, entsteht der Chat im Messenger (Schema 57). Geprüft wird darum
   * das Gegenteil von vorher: nach dem Druck steht Greta NICHT im Messenger.
   *
   * Ob die Anfrage rausgeht, hängt am Austausch im Chat („Schreibt euch erst
   * hier ein wenig"). Beide Antworten sind richtig; falsch wäre nur eine
   * dritte, oder ein Messenger-Chat.
   */
  let gesendet = false;
  await pruefe('Er legt keinen Messenger-Chat an, sondern fragt', async () => {
    const vorher = await page.evaluate(() => (state.chats || []).length);
    await page.click('[data-copt="messenger"]');
    await page
      .waitForFunction(() => !document.querySelector('#toast')?.hidden, null, { timeout: 15000 })
      .catch(() => {});
    const toast = await page.$eval('#toast', (n) => (n.hidden ? '' : n.textContent));
    gesendet = /Messenger-Anfrage an .* gesendet/.test(toast);
    if (!gesendet && !/Schreibt euch erst/.test(toast)) throw new Error('Toast sagt „' + toast + '"');
    const danach = await page.evaluate(() => ({
      zahl: (state.chats || []).length,
      namen: (state.chats || []).filter((c) => !c.isGroup).map((c) => c.name),
    }));
    if (danach.zahl > vorher || danach.namen.includes('Greta Hoffmann')) {
      throw new Error('im Messenger steht: ' + danach.namen.join(' | '));
    }
  });

  await pruefe('Eine gesendete Anfrage bietet sich nicht noch einmal an', async () => {
    await page.click('#chatBack').catch(() => {});
    await page.waitForSelector('#overlay', { state: 'hidden', timeout: 10000 }).catch(() => {});
    await zu();
    await communityOptionen('Greta Hoffmann');
    const noch = Boolean(await page.$('[data-copt="messenger"]'));
    if (gesendet && noch) throw new Error('der Punkt steht noch da — ein zweiter Druck fragte ein zweites Mal');
    await zu();
  });

  const erfuellt = ergebnisse.filter(Boolean).length;
  console.log(`\n  ${erfuellt} von ${ergebnisse.length} Punkten erfuellt`);
  console.log(browserFehler.length ? '\n  Konsolenfehler:\n   ' + browserFehler.join('\n   ') : '\n  Keine Konsolenfehler');

  await beenden(browser, erfuellt === ergebnisse.length && !browserFehler.length ? 0 : 1);
})();
