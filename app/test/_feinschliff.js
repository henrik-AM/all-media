// Prueft die kleineren Punkte aus Henriks Rueckmeldung vom 26.08.2026:
//
//   Punkt 12  Story eines fremden Profils laesst sich oeffnen
//   Punkt 13  Standort-Freigabe: die drei Stufen nebeneinander
//   Punkt 14  Die Chats-Filter werden nicht von der Liste ueberschnitten
//   Punkt 16  "Ausstehende Anfragen" steht ueber den Kontakten
//   Punkt 21  Klick aufs Profilbild fuehrt zum Profil, wenn es keine Story gibt
//   Punkt 22  Die abgeschaltete Glocke traegt einen Strich
//   Punkt 44  Das Spendenziel ist freiwillig
//   Punkt 55  Die Liste heisst "Communitys", nicht "Kanäle"
//
// Mehrere davon sind Fragen von Pixeln - ob etwas umbricht, ob sich zwei
// Flaechen ueberschneiden. Das laesst sich nur messen.
//
// Start:  node test/_feinschliff.js   (Server muss laufen)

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

  const zu = async () => {
    await page.evaluate(() => document.querySelector('.sheet-backdrop')?.remove());
    await page.waitForTimeout(250);
  };

  /* ------------------------------------------------ Messenger */
  console.log('\nMessenger');

  await pruefe('Die Chats-Filter werden nicht von der Liste überschnitten', async () => {
    await page.click('[data-area="messenger"]');
    await page.waitForSelector('#chatSearch');
    await page.waitForTimeout(300);
    const { pillenUnten, listeOben } = await page.evaluate(() => ({
      pillenUnten: document.querySelector('.pills').getBoundingClientRect().bottom,
      listeOben: document.querySelector('.rows').getBoundingClientRect().top,
    }));
    if (listeOben < pillenUnten - 1) {
      throw new Error(`die Liste liegt ${Math.round(pillenUnten - listeOben)}px zu hoch`);
    }
  });

  await pruefe('Auch die Insel überschneidet den Inhalt nicht', async () => {
    const { inselUnten, inhaltOben } = await page.evaluate(() => ({
      inselUnten: document.querySelector('#topbar').getBoundingClientRect().bottom,
      inhaltOben: document.querySelector('.storyrail').getBoundingClientRect().top,
    }));
    if (inhaltOben < inselUnten - 1) {
      throw new Error(`der Inhalt liegt ${Math.round(inselUnten - inhaltOben)}px zu hoch`);
    }
  });

  await pruefe('„Ausstehende Anfragen" steht über den Kontakten', async () => {
    await page.click('#newChat');
    await page.waitForTimeout(400);
    await page.click('[data-new="contacts"]');
    await page.waitForSelector('.listhead');
    await page.waitForTimeout(300);
    const koepfe = await page.$$eval('.listhead', (n) => n.map((x) => x.textContent.trim()));
    const anfragen = koepfe.findIndex((t) => t.includes('Anfragen'));
    const kontakte = koepfe.findIndex((t) => t.includes('Kontakte'));
    if (anfragen === -1) throw new Error('es gibt keine ausstehenden Anfragen: ' + koepfe.join(' | '));
    if (anfragen > kontakte) throw new Error('die Anfragen stehen unter den Kontakten');
  });

  /* ------------------------------------------------ Friend-Map */
  console.log('\nMessenger — Friend-Map');

  /*
   * Hier stand bis zum 03.09.2026: "Die drei Freigabe-Stufen stehen
   * nebeneinander." Drei waren es aber nur, weil die Karte eine eigene Wahl
   * fuehrte — „Niemand / Alle Kontakte / Ausgewaehlte" —, die nichts
   * speicherte und mit den vier Stufen unter Einstellungen → Messenger →
   * Standort-Sichtbarkeit nichts zu tun hatte. Zwei Wahlen fuer dieselbe
   * Frage.
   *
   * Der Lauf prueft jetzt das Gegenteil: dass es eben nur noch eine gibt.
   */
  await pruefe('Die Standort-Sichtbarkeit fuehrt zu denselben vier Stufen', async () => {
    await page.click('#contactsBack').catch(() => {});
    await page.waitForTimeout(300);
    await page.click('[data-sub="friendmap"]');
    await page.waitForSelector('#standortStufe');

    const alteWahl = await page.$$('.standort__optionen .pill');
    if (alteWahl.length) throw new Error('die alte Dreier-Wahl steht noch da');

    await page.click('#standortStufe');
    await page.waitForSelector('[data-stufe]');
    const stufen = await page.$$eval('[data-stufe]', (n) => n.map((x) => x.dataset.stufe));
    const erwartet = ['niemand', 'niemand_bis_auf', 'alle_bis_auf', 'alle'];
    for (const e of erwartet) {
      if (!stufen.includes(e)) throw new Error('Stufe fehlt: ' + e);
    }
    await page.click('.sheet-backdrop', { position: { x: 5, y: 5 } }).catch(() => {});
    await page.waitForTimeout(300);
  });

  /* ------------------------------------------------ Videos-Home */
  console.log('\nVideos — Home');

  await pruefe('Die abgeschaltete Glocke trägt einen Strich', async () => {
    await page.click('[data-area="videos"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="home"]');
    await page.waitForSelector('.post__bell');
    await page.waitForTimeout(300);

    const aus = await page.$('.post__bell:not(.is-on)');
    if (!aus) throw new Error('keine abgeschaltete Glocke im Feed');
    // Ein durchgestrichenes Symbol hat einen Pfad mehr als das schlichte.
    const pfade = await aus.evaluate((n) => n.querySelectorAll('svg path').length);
    const an = await page.$('.post__bell.is-on');
    const pfadeAn = an ? await an.evaluate((n) => n.querySelectorAll('svg path').length) : 2;
    if (pfade <= pfadeAn) throw new Error('sie sieht aus wie die eingeschaltete');
  });

  await pruefe('Ein Profilbild ohne Story führt zum Profil statt zu einem Hinweis', async () => {
    const bildOhneStory = page.locator('.post__head:has(.post__bell) [data-story-user].is-ohne').first();
    const demoProfile = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9'].map(K.person);
    // Wenn im Feed gerade alle Autoren eine Story haben, einen sichtbaren
    // Demo-Beitrag nur für diesen Klick mit einem storylosen Demoprofil zeichnen.
    const ersatz = await bildOhneStory.count() ? null : await page.evaluate((ids) => {
      const beitrag = state.posts.find((p) => ids.includes(p.userId));
      const autor = ids.find((id) => state.users[id] && storyRingVon(id, 'videos').status === 'keiner');
      if (!beitrag || !autor) throw new Error('Prüfbestand ohne passenden Demo-Beitrag oder storyloses Demoprofil');
      const vorher = { id: beitrag.id, userId: beitrag.userId };
      beitrag.userId = autor;
      renderHomeFeed();
      return vorher;
    }, demoProfile);
    try {
      const bild = ersatz ? page.locator(`#post-${ersatz.id} [data-story-user].is-ohne`) : bildOhneStory;
      const autor = await bild.getAttribute('data-story-user');
      const [antwort] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/profile/${autor}`),
        bild.click(),
      ]);
      if (!antwort.ok()) throw new Error(`Fremdprofil: HTTP ${antwort.status()}`);
      await page.locator('#profBack').waitFor({ state: 'visible', timeout: 10000 });
    } finally {
      if (await page.locator('#overlay').isVisible()) await page.keyboard.press('Escape');
      if (ersatz) await page.evaluate(({ id, userId }) => {
        const beitrag = state.posts.find((p) => p.id === id);
        if (beitrag) beitrag.userId = userId;
        renderHomeFeed();
      }, ersatz);
    }
  });

  /* ------------------------------------------------ Fremdes Profil */
  console.log('\nFremdes Profil');

  await pruefe('Der Story-Ring eines fremden Profils lässt sich öffnen', async () => {
    await page.click('[data-area="videos"]');
    await page.click('[data-sub="home"]');
    try {
      // Anna ist das Beispielprofil mit einer Videos-Story.
      await page.locator(`.post__name[data-profile="${K.person('u1')}"]`).first().click();
      await page.locator('#profBack').waitFor({ state: 'visible', timeout: 10000 });
      await page.locator('[data-profilstory]').click();
      await page.locator('.viewer').waitFor({ state: 'visible' });
      await page.click('#storyClose');
    } finally {
      // Auch beim Fehler zum Hauptbereich zurück, damit er keine Folgetests blockiert.
      if (await page.locator('#overlay').isVisible()) await page.keyboard.press('Escape');
    }
  });

  /* ------------------------------------------------ Communitys */
  console.log('\nCommunitys — Suchen');

  await pruefe('Die Liste heißt „Communitys", nicht „Kanäle"', async () => {
    await page.click('[data-area="communities"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="search"]');
    await page.waitForTimeout(600);
    const koepfe = await page.$$eval('.exp__head', (n) => n.map((x) => x.textContent.trim()));
    if (koepfe.some((t) => t.startsWith('Kanäle'))) throw new Error('es steht weiter „Kanäle": ' + koepfe.join(' | '));
    if (!koepfe.some((t) => t.startsWith('Communitys'))) throw new Error('kein Kopf „Communitys": ' + koepfe.join(' | '));
  });

  /* ------------------------------------------------ Spendenaktion */
  console.log('\nVideos — Profil, Spendenaktion');

  await pruefe('Eine Spendenaktion geht auch ohne Ziel', async () => {
    await page.click('[data-area="videos"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="profile"]');
    await page.waitForSelector('[data-oact="create"]');
    await page.waitForTimeout(500);
    await page.click('[data-oact="create"]');
    await page.waitForTimeout(500);
    await page.click('[data-erstellen="spende"]');
    await page.waitForSelector('#f_titel');

    const label = await page.$eval('label[for="f_ziel"]', (n) => n.textContent);
    if (!/freiwillig/i.test(label)) throw new Error('das Feld sagt „' + label + '"');

    await page.fill('#f_titel', 'Bäume für den Stadtpark');
    try {
      const [antwort] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/eigene/spende'),
        page.click('#formOk'),
      ]);
      const daten = await antwort.json();
      if (!antwort.ok() || !daten.ok) throw new Error(daten.error || `Spendenaktion: HTTP ${antwort.status()}`);
      await page.locator('#formOk').waitFor({ state: 'hidden' });
    } finally {
      if (await page.locator('#formOk').isVisible()) await page.keyboard.press('Escape');
    }
  });

  await zu();

  /* ------------------------------------------ Sound-Seite (Punkt 11) */
  console.log('\nVideos — Sound-Seite');

  const zurSuche = async () => {
    await page.click('[data-area="videos"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="search"]');
    await page.locator('#videoSearch').waitFor({ state: 'visible' });
  };

  await pruefe('Ein Sound zeigt seinen Liedtext', async () => {
    await zurSuche();
    const sound = page.locator('main [data-sound]').filter({ hasText: 'Golden Hour' });
    await sound.waitFor({ state: 'visible' });
    const id = await sound.getAttribute('data-sound');
    const [antwort] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/explorer/sound/${id}`),
      sound.click(),
    ]);
    if (!antwort.ok() || !(await antwort.json()).ok) throw new Error(`Sounddaten nicht geladen: HTTP ${antwort.status()}`);
    await page.locator('#lyricsJetzt').waitFor({ state: 'visible' });
    // Henrik am 21.09.2026: nur die Zeile, die gerade gesungen wird - nicht
    // mehr der ganze Text mit Strophenabstaenden.
    const jetzt = await page.$eval('#lyricsJetzt', (n) => n.textContent);
    if (!jetzt.includes('light comes slow')) throw new Error('erste Zeile: „' + jetzt + '"');
    if (await page.$('.lyrics__zeile')) throw new Error('der ganze Liedtext steht noch da');
  });

  /*
   * Bis zum 28.09.2026 hiess diese Pruefung "Die naechste Zeile steht
   * darunter". Henrik wollte (Kasten 7.3) aber *nur* die gerade gesungene
   * Zeile - die blasse Folgezeile war genau das, was er nicht wollte.
   */
  await pruefe('Nur die gesungene Zeile steht da, keine nächste', async () => {
    if (await page.$('#lyricsDanach')) throw new Error('die nächste Zeile steht noch darunter');
    const zeilen = await page.$$eval('.player .lyrics__jetzt', (n) => n.length);
    if (zeilen !== 1) throw new Error(zeilen + ' Liedzeilen im Player');
  });

  await pruefe('Ein Instrumental sagt, dass es keinen Text gibt', async () => {
    await page.click('#expBack');
    await page.waitForTimeout(400);
    await zurSuche();
    await page.click(`[data-sound="${await K.kennungNachText(page, 'data-sound', 'Lo-Fi Focus')}"]`);
    await page.waitForSelector('.exp__kopf');
    await page.waitForTimeout(500);
    if (await page.$('.lyrics__zeile')) throw new Error('es stehen trotzdem Liedzeilen da');
    const hinweis = await page.$eval('.lyrics--ohne', (n) => n.textContent);
    if (!hinweis.includes('keinen Liedtext')) throw new Error('es steht „' + hinweis + '"');
  });

  /* ------------------------------------ Alle Fotos am Ort (Punkt 10) */
  console.log('\nVideos — Alle Fotos an einem Ort');

  const zuDenFotos = async () => {
    await page.click('#expBack').catch(() => {});
    await page.waitForTimeout(300);
    await zurSuche();
    await page.click('[data-place]');
    await page.waitForSelector('#expFotos');
    await page.waitForTimeout(400);
    await page.click('#expFotos');
    await page.waitForSelector('.ortfoto, .empty');
    await page.waitForTimeout(400);
  };

  await pruefe('„Alle Fotos ansehen" öffnet eine eigene Seite', async () => {
    await zuDenFotos();
    const titel = await page.$eval('.page__titel', (n) => n.textContent.trim());
    if (titel !== 'Alle Fotos') throw new Error('der Kopf sagt „' + titel + '"');
  });

  await pruefe('Der Zurück-Pfeil und das Plus sind sichtbar', async () => {
    for (const [wahl, was] of [['#fotosBack', 'der Zurück-Pfeil'], ['#fotosNeu', 'das Plus']]) {
      const knopf = await page.$(wahl);
      if (!knopf) throw new Error(was + ' fehlt');
      const sichtbar = await knopf.evaluate((n) => {
        const s = getComputedStyle(n);
        const k = n.getBoundingClientRect();
        return k.width > 0 && k.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0';
      });
      if (!sichtbar) throw new Error(was + ' ist da, aber nicht zu sehen');
    }
  });

  await pruefe('Es stehen dort nur Fotos, keine Videos', async () => {
    /*
     * Nur in der Vollbild-Ebene suchen. Dahinter liegt die Video-Suche mit
     * ihrer Querformat-Liste - ein globaler Selektor fand die und meldete
     * einen Fehler, den es gar nicht gab.
     */
    if (await page.$('#overlay .clip, #overlay .exp__reels')) {
      throw new Error('es stehen auch Videos darin');
    }
    const fotos = await page.$$eval('.ortfoto', (n) => n.length);
    if (!fotos) throw new Error('gar keine Fotos');
  });

  await pruefe('Jedes Foto trägt eine Autorzeile', async () => {
    const bilder = await page.$$eval('.ortfoto__bild', (n) => n.length);
    const zeilen = await page.$$eval('.ortfoto__zeile', (n) => n.length);
    if (bilder !== zeilen) throw new Error(bilder + ' Bilder, ' + zeilen + ' Zeilen');
  });

  await pruefe('Der Pfeil führt zurück zum Ort', async () => {
    /*
     * Der Pfeil holt die Ortsseite neu vom Server. Wie lange das dauert,
     * weiss man vorher nicht — 600 ms waren geraten und reichten nicht
     * immer. Also auf die Seite warten, nicht auf die Uhr.
     */
    await page.click('#fotosBack');
    await page.waitForSelector('#expFotos', { timeout: 10000 }).catch(() => {});
    if (!(await page.$('#expFotos'))) throw new Error('man landet woanders');
  });

  /* ------------------------------ Eigene Inhalte verwalten (37, 40, 46) */
  console.log('\nVideos — eigene Beiträge verwalten');

  const zumEigenenProfil = async () => {
    /*
     * Erst die Vollbild-Ebene zuklappen. Der Abschnitt davor endet auf der
     * Fotoseite eines Ortes - sie liegt ueber allem, und ein Klick auf die
     * untere Leiste kaeme dort gar nicht an.
     */
    await page.evaluate(() => {
      const o = document.querySelector('#overlay');
      if (o) {
        o.hidden = true;
        o.innerHTML = '';
      }
      document.querySelector('.sheet-backdrop')?.remove();
    });
    await page.waitForTimeout(250);
    await page.click('[data-area="videos"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="profile"]');
    await page.locator('#followingBtn').waitFor({ state: 'visible' });
  };

  await pruefe('Langes Drücken öffnet die Optionen zu einem eigenen Beitrag', async () => {
    await zumEigenenProfil();
    await page.locator('[data-eigen]').first().click({ button: 'right' });
    await page.waitForTimeout(500);
    if (!(await page.$('.sheet'))) throw new Error('es geht nichts auf');
    if (!(await page.$('[data-eigenaktion="loeschen"]'))) throw new Error('keine Lösch-Option');
  });

  /*
   * Kasten 17.3 (01.10.2026): das Blatt bietet nicht mehr alle Playlists UND
   * Highlights an (ein Highlight nimmt keinen Beitrag), sondern „Zu Playlist
   * hinzufügen" — dahinter die Playlists mit Häkchen.
   */
  await pruefe('Die eigenen Playlists stehen zur Wahl, keine Highlights', async () => {
    if (!(await page.$('[data-eigenaktion="playlist"]'))) throw new Error('kein „Zu Playlist hinzufügen"');
    await page.click('[data-eigenaktion="playlist"]');
    await page.waitForSelector('[data-testid="sammlung-zuordnen"]', { timeout: 8000 });
    const namen = await page.$$eval('[data-zuordnen]', (n) =>
      n.map((x) => x.querySelector('.item__label')?.textContent?.trim() || '')
    );
    if (namen.length < 2) throw new Error('nur ' + namen.length + ' Playlists');
    if (namen.some((n) => ['Test', 'Reisen', 'Technik'].includes(n))) {
      throw new Error('Highlights in der Playlist-Wahl: ' + namen.join(', '));
    }
  });

  /*
   * Auf den Hinweis warten, statt eine Wartezeit zu raten.
   *
   * Hier stand waitForTimeout(700). Der Hinweis erscheint aber erst, wenn
   * der Server geantwortet hat, und er verschwindet nach 2,2 Sekunden von
   * allein — 700 ms treffen das Fenster nur, wenn alles schnell geht. Am
   * 01.09.2026 stand deshalb „Toast sagt ‚'" im Protokoll, obwohl der
   * Beitrag sehr wohl in der Playlist landete: die naechste Pruefung meldete
   * ja korrekt „ist schon drin".
   *
   * Vorher leeren, danach warten: sonst liest man den Hinweis von vorhin.
   */
  const hinweisAbwarten = async (klick) => {
    await page.evaluate(() => {
      const t = document.querySelector('#toast');
      if (t) {
        t.textContent = '';
        t.hidden = true;
      }
    });
    await klick();
    await page
      .waitForFunction(
        () => {
          const t = document.querySelector('#toast');
          return t && !t.hidden && t.textContent.trim().length > 0;
        },
        null,
        { timeout: 8000 }
      )
      .catch(() => {});
    return page.$eval('#toast', (n) => (n.hidden ? '' : n.textContent));
  };

  // Eine Zeile ohne Häkchen — „Zum Prüfen" ist im Testbestand leer.
  const freieZeile = '[data-zuordnen][aria-pressed="false"]';
  let gewaehlt = '';

  await pruefe('Ein Beitrag lässt sich in eine Playlist legen', async () => {
    gewaehlt = await page.$eval(freieZeile, (n) => n.dataset.zuordnen);
    const toast = await hinweisAbwarten(() => page.click(freieZeile));
    if (!toast.includes('hinzugefügt')) throw new Error('Toast sagt „' + toast + '"');
    const haken = await page.$eval(`[data-zuordnen="${gewaehlt}"]`, (n) => n.getAttribute('aria-pressed'));
    if (haken !== 'true') throw new Error('kein Häkchen nach dem Hinzufügen');
  });

  await pruefe('Ein zweiter Klick nimmt ihn wieder heraus', async () => {
    const toast = await hinweisAbwarten(() => page.click(`[data-zuordnen="${gewaehlt}"]`));
    if (!toast.includes('entfernt')) throw new Error('Toast sagt „' + toast + '"');
    const haken = await page.$eval(`[data-zuordnen="${gewaehlt}"]`, (n) => n.getAttribute('aria-pressed'));
    if (haken !== 'false') throw new Error('Häkchen steht noch');
    await page.evaluate(() => document.querySelector('.sheet-backdrop')?.remove());
  });

  await pruefe('Löschen fragt nach und nimmt die Kachel dann weg', async () => {
    const neu = await page.evaluate(async () => {
      const r = await fetch('/api/eigene/beitrag', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ beschreibung: `Feinschliff Löschprobe ${Date.now()}` }),
      });
      return r.json();
    });
    if (!neu.ok || !neu.beitrag?.id) throw new Error(neu.error || 'eigener Prüfbeitrag fehlt');
    const id = neu.beitrag.id;
    const kachel = page.locator(`[data-eigen="${id}"]`);
    let geloescht = false;
    try {
      await zumEigenenProfil();
      await kachel.click({ button: 'right' });
      await page.click('[data-eigenaktion="loeschen"]');
      await page.click('#nachfrageNein');
      await kachel.waitFor({ state: 'visible' });

      await kachel.click({ button: 'right' });
      await page.click('[data-eigenaktion="loeschen"]');
      const [antwort] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/eigene/${id}/loeschen`),
        page.click('#nachfrageJa'),
      ]);
      geloescht = antwort.ok() && (await antwort.json()).ok;
      if (!geloescht) throw new Error(`Löschen: HTTP ${antwort.status()}`);
      await kachel.waitFor({ state: 'detached' });
    } finally {
      if (!geloescht) {
        await page.evaluate((kennung) => fetch(`/api/eigene/${kennung}/loeschen`, { method: 'POST' }), id);
      }
    }
  });

  // Seit dem 28.09.2026 steht die Wahl nach dem Ende: veroeffentlichen oder loeschen.
  await pruefe('Ein Livestream lässt sich beenden, ohne eine Aufzeichnung zu hinterlassen', async () => {
    await zumEigenenProfil();
    await page.click('[data-oact="create"]');
    await page.waitForTimeout(500);
    await page.click('[data-erstellen="livestream"]');
    await page.waitForSelector('#liveStop');
    await page.waitForTimeout(600);

    await page.click('#liveStop');
    await page.waitForSelector('#liveLoeschen', { state: 'visible', timeout: 3000 }).catch(() => {
      throw new Error('es gibt keine Lösch-Option');
    });
    await page.click('#liveLoeschen');
    await page.waitForTimeout(1500);

    // Nach dem Loeschen darf keine Aufzeichnung im Querformat stehen.
    await page.click('[data-area="videos"]');
    await page.waitForTimeout(200);
    await page.click('[data-sub="landscape"]');
    await page.waitForTimeout(600);
    const titel = await page.$$eval('.clip__title', (n) => n.map((x) => x.textContent));
    if (titel.some((t) => t.includes('Livestream-Aufzeichnung'))) {
      throw new Error('die Aufzeichnung steht trotzdem da');
    }
  });

  const erfuellt = ergebnisse.filter(Boolean).length;
  console.log(`\n  ${erfuellt} von ${ergebnisse.length} Punkten erfuellt`);
  console.log(browserFehler.length ? '\n  Konsolenfehler:\n   ' + browserFehler.join('\n   ') : '\n  Keine Konsolenfehler');

  await beenden(browser, erfuellt === ergebnisse.length && !browserFehler.length ? 0 : 1);
})();
