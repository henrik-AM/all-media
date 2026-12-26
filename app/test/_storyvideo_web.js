#!/usr/bin/env node
/**
 * Kasten 15: echte Dateiauswahl → Videoeditor → Rohupload → Story → Betrachter.
 * Standard: Prüfattrappe, http://127.0.0.1:3301 oder BASE (nur lokal), kein Supabase.
 *   PORT=3301 node web/server/lokal.js
 *   node app/test/_storyvideo_web.js
 * Bilder: BILDER=/tmp/... (Standard im temporären Sitzungsordner).
 *
 * NUR LIVE (später, hier nicht ausgeführt):
 *   KI_NAME=<eigene Kennung> BASE=<Website> SITZUNG=<Playwright-storageState.json>
 *   BETRACHTER_SITZUNG=<zweites Testkonto> DATEI=<kleines lokales Video>
 *   node app/test/_storyvideo_web.js --live
 * Vorher testbestand belegen. Sitzungen extern vorbereiten, kein anmelden(),
 * kein Reset. Beide Konten müssen die zwei festen Testkonten sein; Sichtbarkeit
 * muss gegenseitiges Ansehen erlauben. Nur die neu erzeugte Story wird entfernt.
 * Nur live beweisbar: Uploadspeicherung, RLS, zweites Konto, dauerhafte Ansichten.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { attrappe, bestand } = require('./_attrappe');
const TESTKONTEN = ['3baafacd-bbdb-40fb-8ef4-a4e365ae00c4', '62616c1d-82e2-4ee4-aab9-950e40e438a4'];
const VIDEO = 'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAORbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAH0AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAArx0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAH0AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAGAAAACAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAB9AAACAAAABAAAAAAI0bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAACAABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAB321pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAZ9zdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAGAAgABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMSBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UYRsBEAAAMAAQAAAwACDxIllgEABmjr48siwP34+AAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAADUQAAAAAAAAAYc3R0cwAAAAAAAAABAAAACAAAQAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAEhjdHRzAAAAAAAAAAcAAAABAACAAAAAAAEAAUAAAAAAAQAAgAAAAAABAAAAAAAAAAEAAEAAAAAAAQABAAAAAAACAABAAAAAABxzdHNjAAAAAAAAAAEAAAABAAAACAAAAAEAAAA0c3RzegAAAAAAAAAAAAAACAAAAugAAAAQAAAADQAAAA0AAAANAAAAFgAAAA8AAAANAAAAFHN0Y28AAAAAAAAAAQAAA8EAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYzLjEuMTAxAAAACGZyZWUAAANZbWRhdAAAAq0GBf//qdxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjIgYjM1NjA1YSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz00IGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0xIHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAM2WIhAAX//7ugr4FNkUF/ASB+wTQVz46oL00N8V1XT4E0fJZvYIoy2BYWPZ3PACEAqxlHQAAAAxBmiRsQX/+2qZYCMgAAAAJQZ5CeILfAAJXAAAACQGeYXRBXwADdgAAAAkBnmNqQV8AA3cAAAASQZpnSahBaJlMCCv//talUAjJAAAAC0GehUURLBX/AAN3AAAACQGepmpBXwADdw=='; // lokal erzeugtes 8-s-MP4, 1810 Bytes; kein Cloud-Medium

function umgebung() {
  const live = process.argv.includes('--live');
  const base = new URL(process.env.BASE || 'http://127.0.0.1:3301');
  if (!live && (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) || base.port === '3000' || base.protocol !== 'http:')) {
    throw new Error('Attrappe läuft nur lokal und nie auf dem gemeinsamen Port 3000');
  }
  if (live) {
    require('./_ki_belegung').pruefeBelegung('testbestand');
    if (!process.env.SITZUNG) throw new Error('Nur live: vorbereitete Testkonto-SITZUNG fehlt');
  }
  const bilder = process.env.BILDER || path.join(os.tmpdir(), 'allmedia-nachholwerkzeuge');
  fs.mkdirSync(bilder, { recursive: true });
  return { live, base: base.href, origin: base.origin, bilder };
}

/** Noch vor Seitenaufruf prüfen: eine versehentliche echte Sitzung darf
 * nicht einmal die Präsenz-/Geräteschlüssel-Automatik der Website auslösen. */
function sitzungsKonto(datei) {
  assert(datei, 'Nur live: vorbereitete Testkonto-Sitzung fehlt');
  const zustand = JSON.parse(fs.readFileSync(datei, 'utf8'));
  const eintrag = (zustand.origins || []).flatMap((o) => o.localStorage || [])
    .find((e) => e.name === 'all-media-sitzung');
  assert(eintrag, 'Nur live: Supabase-Sitzung fehlt im storageState');
  const id = JSON.parse(eintrag.value)?.user?.id;
  assert(TESTKONTEN.includes(id), 'Nur die zwei festen Testkonto-Sitzungen sind erlaubt');
  return id;
}

/** Gemeinsam mit dem Highlight-Lauf: keine API-Anfrage erreicht offline den Server. */
async function kontext(browser, u, sitzung) {
  if (u.live) sitzungsKonto(sitzung);
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
    ...(u.live ? { storageState: sitzung } : {}) });
  const gesperrt = [];
  if (!u.live) {
    await c.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === u.origin && !url.pathname.startsWith('/api/')) return route.continue();
      gesperrt.push(url.origin + url.pathname);
      return route.abort('blockedbyclient');
    });
    await c.routeWebSocket('**/*', (ws) => ws.close());
  }
  return { c, gesperrt };
}

function pruefungen() {
  let anzahl = 0;
  return {
    ok(name, wahr = true) { anzahl++; assert(wahr, name); console.log('  OK   ' + name); },
    fertig() { console.log(`${anzahl}/${anzahl} bestanden`); },
    get anzahl() { return anzahl; },
  };
}

async function bereit(page, u) {
  page.setDefaultTimeout(12000);
  await page.goto(u.base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-area="videos"]');
  await page.waitForFunction(() => typeof state !== 'undefined' && !!state.users?.me);
  if (u.live) {
    const id = await page.evaluate(() => state.currentUserId);
    assert(TESTKONTEN.includes(id), 'Nur die zwei eigenen Testkonten sind erlaubt');
    return id;
  }
  return 'me';
}

const api = (page, pfad, body) => page.evaluate(async ([p, b]) => {
  const r = await fetch(p, b === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b),
  });
  if (!r.ok) throw new Error(`API ${p}: ${r.status}`);
  return r.json();
}, [pfad, body]);

async function lauf() {
  const u = umgebung();
  if (u.live && (!process.env.DATEI || !process.env.BETRACHTER_SITZUNG)) {
    throw new Error('Nur live: DATEI und BETRACHTER_SITZUNG fehlen');
  }
  if (u.live) assert(sitzungsKonto(process.env.SITZUNG) !== sitzungsKonto(process.env.BETRACHTER_SITZUNG), 'Betrachter muss das andere Testkonto sein');
  const pruefe = pruefungen();
  const browser = await chromium.launch();
  let page, neueId;
  try {
    const { c } = await kontext(browser, u, process.env.SITZUNG);
    page = await c.newPage();
    const fehler = [];
    page.on('pageerror', (e) => fehler.push(e.message));
    const uploads = [], posten = [];
    let gespeichert;
    const media = u.origin + '/pruefvideo.mp4';
    if (!u.live) {
      const daten = bestand();
      await attrappe(page, daten, {
        '/api/profile/me': { id: 'me', name: 'Test Konto', handle: '@test', initials: 'TK', grid: [], posts: 0, followers: 0, following: 0, links: [], highlights: [], playlists: [] },
        '/api/sammlungen': [],
        // Video-Storys gehen über die allgemeine Uploadroute (web/public/app.js, MedienUpload).
        '/api/hochladen/datei': (req) => {
          uploads.push({ typ: req.headers()['content-type'], bytes: req.postDataBuffer(), ordner: new URL(req.url()).searchParams.get('ordner') });
          return { ok: true, url: media };
        },
        '/api/stories': (req) => {
          const body = req.postDataJSON(); posten.push(body);
          gespeichert = { id: 'probe-storyvideo', userId: 'me', own: true, name: 'Deine Story', mediaType: body.mediaTyp,
            mediaUri: media, caption: '', zeit: new Date().toISOString(), viewed: false, overlays: body.overlays };
          return { ok: true, stories: [gespeichert], storiesVideos: [], storiesVideosAlle: [gespeichert] };
        },
        '/api/stories/probe-storyvideo/ansichten': { ok: true, seher: [{ id: 'u-anna' }] },
      });
      await page.route('**/pruefvideo.mp4', (r) => r.fulfill({ contentType: 'video/mp4', body: Buffer.from(VIDEO, 'base64') }));
    }
    const eigner = await bereit(page, u);
    const vorherIds = await page.evaluate(() => [...state.stories, ...state.storiesVideos, ...state.storiesVideosAlle].map((s) => s.id));
    await page.click('[data-area="videos"]');
    await page.click('[data-sub="profile"]');
    await page.getByRole('button', { name: 'Erstellen', exact: true }).first().click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-erstellen="story"]')]);
    const datei = u.live ? { name: path.basename(process.env.DATEI), mimeType: 'video/mp4', buffer: fs.readFileSync(process.env.DATEI) }
      : { name: 'pruefvideo.mp4', mimeType: 'video/mp4', buffer: Buffer.from(VIDEO, 'base64') };
    assert(datei.buffer.length <= 50 * 1024 * 1024, 'Prüfdatei höchstens 50 MB');
    await chooser.setFiles(datei);
    await page.waitForSelector('[data-testid="story-editor-video"]');
    pruefe.ok('Dateiauswahl öffnet den Videoeditor');
    await page.waitForFunction(() => document.querySelector('[data-testid="story-editor-video"]')?.readyState >= 2);
    pruefe.ok('Editor decodiert lokale Videobilder');
    await page.click('[data-werkzeug="text"]');
    await page.fill('#storyTextEingabe', 'Video-Prüfung');
    await page.click('#storyTextFertig');
    await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'storyvideo-editor.png') });
    const auchVideos = await page.locator('[data-testid="story-ziel-beide"]').count() > 0;
    const ziel = auchVideos ? 'beide' : 'messenger';
    const [antwort] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/stories' && r.request().method() === 'POST'),
      page.click(`[data-testid="story-ziel-${ziel}"]`),
    ]);
    const res = await antwort.json();
    assert(res.ok, 'Story wurde vom Server abgelehnt');
    if (!u.live) neueId = gespeichert.id;
    else {
      const koerper = antwort.request().postDataJSON();
      posten.push(koerper);
      const neue = [...(res.stories || []), ...(res.storiesVideos || []), ...(res.storiesVideosAlle || [])]
        .filter((s) => s.own && s.mediaType === 'video' && !vorherIds.includes(s.id));
      const ids = [...new Set(neue.map((s) => s.id))];
      assert(ids.length === 1, 'Neue eigene Story muss über genau eine neue ID bestimmbar sein');
      neueId = ids[0];
    }
    pruefe.ok('Story-Anfrage enthält Video und gewähltes Ziel', posten.at(-1)?.mediaTyp === 'video' && posten.at(-1).inMessenger === true && posten.at(-1).inVideos === auchVideos);
    pruefe.ok('Textoverlay wird mitgesendet', posten.at(-1)?.overlays?.texte?.some((t) => t.text === 'Video-Prüfung'));
    if (!u.live) {
      pruefe.ok('Upload enthält Originalbytes statt Datenadresse', uploads.length === 1 && uploads[0].bytes.equals(datei.buffer));
      pruefe.ok('Rohupload trägt MIME und Ordner', uploads[0].typ === 'video/mp4' && uploads[0].ordner === 'stories');
    }
    await page.click('[data-area="messenger"]');
    await page.locator('#toast').waitFor({ state: 'hidden' });
    await page.click(`[data-story="${neueId}"]`);
    await page.waitForSelector('#storyVideo');
    await page.waitForFunction(() => document.querySelector('#storyVideo')?.readyState >= 2);
    pruefe.ok('Eigene Story spielt als Video', await page.locator('#storyVideo').evaluate((v) => Number.isFinite(v.duration) && v.duration > 0));
    await page.locator('.viewer').dispatchEvent('pointerdown');
    pruefe.ok('Eigene Story zeigt Ansichten und Textoverlay', await page.locator('#storyViews').count() === 1 && (await page.locator('#storyFlaeche').innerText()).includes('Video-Prüfung'));
    await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'storyvideo-betrachter.png') });
    if (u.live) {
      await page.click('#storyClose');
      const { c: fremd } = await kontext(browser, u, process.env.BETRACHTER_SITZUNG);
      const viewer = await fremd.newPage();
      const zuschauer = await bereit(viewer, u);
      assert(zuschauer !== eigner, 'Betrachter muss zweites Testkonto sein');
      await viewer.click('[data-area="messenger"]');
      await viewer.click(`[data-story="${neueId}"]`);
      await viewer.waitForSelector('#storyVideo');
      await viewer.click('#storyClose');
      const gesehen = await api(page, `/api/stories/${neueId}/ansichten`);
      pruefe.ok('Nur live: zweites Konto ist in Ansichten gespeichert', gesehen.ok && gesehen.seher.some((s) => s.id === zuschauer));
      await page.click(`[data-story="${neueId}"]`);
    }
    await page.click('#storyViews');
    await page.waitForSelector('[data-seher]');
    pruefe.ok('Ansichten öffnen namentliche Betrachterliste', await page.locator('[data-seher]').count() >= 1);
    await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'storyvideo-ansichten.png') });
    pruefe.ok('Betrachterliste liegt sichtbar und bedienbar oben', await page.locator('[data-seher]').first().evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-seher]') === el; }));
    pruefe.ok('Keine JavaScript-Seitenfehler', fehler.length === 0);
    pruefe.fertig();
    if (!u.live) console.log('NUR LIVE: Speicherung, RLS, echtes zweites Konto und dauerhafte Ansichten ungeprüft.');
  } catch (e) {
    if (page) { await page.screenshot({ animations: 'disabled', path: path.join(u.bilder, 'storyvideo-fehler.png') }).catch(() => {}); console.error((await page.locator('body').innerText()).slice(-700)); }
    throw e;
  } finally {
    try {
      if (u.live && neueId && page) {
        assert((await api(page, `/api/stories/${encodeURIComponent(neueId)}/loeschen`, {})).ok, 'Aufräumen abgelehnt');
        const boot = await api(page, '/api/bootstrap');
        assert(![...(boot.stories || []), ...(boot.storiesVideosAlle || [])].some((s) => s.id === neueId), 'Prüfstory nach Löschen weiterhin vorhanden');
        console.log('Nur live: neu angelegte Prüfstory nachgezählt und entfernt.');
      }
    } finally { await browser.close(); }
  }
}

module.exports = { umgebung, kontext, bereit, pruefungen, TESTKONTEN, api, sitzungsKonto };
if (require.main === module) lauf().catch((e) => { console.error('FEHL ' + e.message); process.exitCode = 1; });
