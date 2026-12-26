#!/usr/bin/env node
/**
 * Kasten 17.1: fremdes Profil → echter Highlight-Kreis → Storybetrachter.
 * Standard: Prüfattrappe auf Port 3301; niemals Supabase, keine Anmeldung.
 *   node app/test/_highlight_fremd_web.js
 *
 * NUR LIVE (später): testbestand belegen, dann BASE, SITZUNG (vorbereitetes
 * Playwright storageState), FREMDES_KONTO (anderes festes Testkonto),
 * HIGHLIGHT_ID und STORY_IDS (mindestens zwei bekannte IDs, kommagetrennt)
 * angeben und --live anhängen. Nicht selbst einen Bestand/Reset erzeugen.
 * Nur live: Sichtbarkeit, echte Reihenfolge, Minderjährigen-/Blockierregeln.
 * Der Kreis wird wirklich geklickt; openProfile() ist der Navigationseinstieg.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { attrappe, bestand } = require('./_attrappe');
const { umgebung, kontext, bereit, pruefungen, TESTKONTEN, sitzungsKonto } = require('./_storyvideo_web');

function bild(text, farbe) {
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="390" height="600"><rect width="390" height="600" fill="${farbe}"/><text x="30" y="300" fill="white" font-size="26">${text}</text></svg>`);
}

async function lauf() {
  const u = umgebung();
  const fremder = u.live ? process.env.FREMDES_KONTO : 'u-anna';
  const highlight = u.live ? process.env.HIGHLIGHT_ID : 'highlight-fremd';
  const ids = u.live ? (process.env.STORY_IDS || '').split(',').map((id) => id.trim()).filter(Boolean) : ['hl-erste', 'hl-zweite'];
  if (u.live) {
    assert(TESTKONTEN.includes(fremder), 'FREMDES_KONTO muss das andere feste Testkonto sein');
    assert(sitzungsKonto(process.env.SITZUNG) !== fremder, 'FREMDES_KONTO muss fremd sein');
    assert(highlight && ids.length >= 2, 'Nur live: HIGHLIGHT_ID und mindestens zwei STORY_IDS fehlen');
  }
  const pruefe = pruefungen();
  const browser = await chromium.launch();
  try {
    const { c } = await kontext(browser, u, process.env.SITZUNG);
    const page = await c.newPage();
    const fehler = [];
    page.on('pageerror', (e) => fehler.push(e.message));
    let aufrufe = [], erwartet, leer = false;
    if (!u.live) {
      const daten = bestand();
      const zeit = new Date(Date.now() - 7 * 86400000).toISOString();
      erwartet = ids.map((id, i) => ({ id, userId: fremder, own: false, mediaType: 'image',
        mediaUri: bild(i ? 'Zweite Highlightstory' : 'Erste Highlightstory', i ? '#496b36' : '#315680'),
        caption: i ? 'Zweite Highlightstory' : 'Erste Highlightstory', aufgenommen: zeit, zeit }));
      aufrufe = await attrappe(page, daten, {
        [`/api/profile/${fremder}`]: { ...daten.users[fremder], handle: '@anna', bio: '', posts: 0, followers: 0, following: 0,
          grid: [], links: [], highlights: ['Prüfhighlight', 'Nicht sichtbar'], playlists: [] },
        [`/api/dm-erlaubt/${fremder}`]: { erlaubt: true },
        '/api/sammlungen': (req) => new URL(req.url()).searchParams.get('art') === 'highlight' ? [
          { id: highlight, art: 'highlight', name: 'Prüfhighlight', anzahl: 2, bild: erwartet[0].mediaUri },
          { id: 'highlight-leer', art: 'highlight', name: 'Nicht sichtbar', anzahl: 0, bild: null },
        ] : [],
        [`/api/sammlung/${highlight}/storys`]: () => leer ? [] : erwartet,
        '/api/sammlung/highlight-leer/storys': [],
      });
    }
    const ich = await bereit(page, u);
    if (u.live) assert(ich !== fremder, 'Zielprofil muss fremd sein');
    await page.click('[data-area="videos"]');
    await page.evaluate((id) => openProfile(id, 'oeffentlich'), fremder);
    const kreis = `[data-sammlung="highlight"][data-sammlung-user="${fremder}"][data-sammlung-id="${highlight}"]`;
    await page.waitForSelector(kreis);
    pruefe.ok('Fremdes Profil liefert einen Highlight-Kreis mit echter ID');
    await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'highlight-fremdes-profil.png') });
    const [antwort] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === `/api/sammlung/${highlight}/storys`),
      page.click(kreis),
    ]);
    const geliefert = await antwort.json();
    assert(Array.isArray(geliefert), 'Highlight muss eine Storyliste liefern');
    assert.deepEqual(geliefert.map((s) => s.id), ids, 'Nur die erwarteten Storys in ihrer Reihenfolge');
    if (u.live) erwartet = geliefert;
    pruefe.ok('Gelieferte IDs und Reihenfolge stimmen exakt');
    await page.waitForSelector('[data-testid="highlight-kopf"]');
    pruefe.ok('Kreis öffnet den Storybetrachter', await page.locator('.viewer').count() === 1);
    pruefe.ok('Mindestens zwei Balken für die gelieferten Storys', await page.locator('[data-testid="story-balken-einzeln"]').count() === ids.length);
    {
      if (erwartet[0].caption) pruefe.ok('Erste Story ist genau der erste Highlight-Inhalt', await page.locator('.viewer__caption').innerText() === erwartet[0].caption);
      pruefe.ok('Erstes Medium stammt aus der Highlight-Antwort', await page.locator('#storyFlaeche img').getAttribute('src') === erwartet[0].mediaUri);
    }
    pruefe.ok('Fremdes Highlight bietet keine eigenen Bearbeiten-/Löschknöpfe', await page.locator('#storyHlBearbeiten, #storyDelete, #sammlungLoeschen').count() === 0);
    pruefe.ok('Antworten und Gefällt mir sind vorhanden', await page.locator('#storyReply').count() === 1 && await page.locator('#storyLike').count() === 1);
    await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'highlight-erste-story.png') });
    await page.click('#storyNext');
    await page.waitForSelector('[data-testid="highlight-kopf"]');
    {
      if (erwartet[1].caption) pruefe.ok('Weiter zeigt genau die zweite Highlightstory', await page.locator('.viewer__caption').innerText() === erwartet[1].caption);
      pruefe.ok('Zweites Medium gehört ebenfalls zum Highlight', await page.locator('#storyFlaeche img').getAttribute('src') === erwartet[1].mediaUri);
    }
    await page.click('#storyPrev');
    if (erwartet[0].caption) pruefe.ok('Zurück zeigt wieder die erste Story', await page.locator('.viewer__caption').innerText() === erwartet[0].caption);
    await page.click('#storyClose');
    await page.waitForSelector(kreis);
    pruefe.ok('Schließen kehrt zum selben fremden Profil zurück', await page.locator('#profBack').count() === 1);
    if (!u.live) {
      pruefe.ok('Highlight schreibt keine normalen Story-Ansichten', !aufrufe.some((a) => /\/api\/stories\/[^/]+\/seen$/.test(a.pfad)));
      await page.click('[data-sammlung-id="highlight-leer"]');
      await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('gerade nichts zu sehen'));
      pruefe.ok('Leeres/unsichtbares fremdes Highlight zeigt denselben neutralen Hinweis', await page.locator('#profBack').count() === 1 && await page.locator('.viewer').count() === 0);
      // Gleicher Kreis, andere Antwort: so fällt eine erfundene Rückfallliste auf.
      leer = true;
      await page.click(kreis);
      await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Prüfhighlight'));
      pruefe.ok('Entzogener Inhalt öffnet keine erfundene Storyliste', await page.locator('.viewer').count() === 0);
      await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'highlight-nicht-sichtbar.png') });
      pruefe.ok('Genau die angeklickte Sammlung wird angefragt', aufrufe.filter((a) => a.pfad === `/api/sammlung/${highlight}/storys`).length === 2);
    }
    pruefe.ok('Keine JavaScript-Seitenfehler', fehler.length === 0);
    pruefe.fertig();
    if (!u.live) console.log('NUR LIVE: RLS, reale Reihenfolge, Blockieren und Minderjährigenfreigabe ungeprüft.');
  } finally { await browser.close(); }
}

if (require.main === module) lauf().catch((e) => { console.error('FEHL ' + e.message); process.exitCode = 1; });
