/**
 * E16-6, Gegenprüfung Runde 2 — Verhaltensbeleg der Website-Korrekturen im Browser.
 * Nur Anzeige-/Klickverhalten am Browserzustand; schreibt nichts in die Datenbank
 * (commNeuerChatAnlegen wird abgefangen).
 *
 *   BASE=http://localhost:3016 node test/e16-6-runde2-web.js
 */
const { vorbereiten } = require('./_konto');
const BASE = process.env.BASE || 'http://localhost:3000';
let fehler = 0, n = 0;
const pruefe = (name, wahr, zusatz = '') => { n++; if (!wahr) fehler++; console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : '')); };

(async () => {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  try {
    if (!(await vorbereiten(page, BASE))) throw new Error('Anmeldung fehlgeschlagen');
    await page.waitForTimeout(1500);

    // R2-2: Story-Kachel und Anruf zeigen kein Profilbild, wenn der Bereich es sperrt.
    const r22 = await page.evaluate(() => {
      const id = 'probe-r22';
      state.users[id] = { id, name: 'Probe', initials: 'PR', color: '#888', avatar: 'https://example.invalid/a.jpg', bildMessenger: false, bildProfil: true };
      const story = [{ userId: id, mediaType: 'video', mediaUri: null, viewed: false }];
      const messenger = storyItem(story, 'messenger');
      const videos = storyItem(story, 'videos');
      delete state.users[id];
      return { messenger: messenger.includes('example.invalid'), videos: videos.includes('example.invalid') };
    });
    pruefe('R2-2 Story-Kachel Messenger ohne gesperrtes Bild', !r22.messenger);
    pruefe('R2-2 Story-Kachel Videos mit erlaubtem Bild', r22.videos);

    // R2-7: Neuer Chat unter Communitys blendet nur Communitys-Sperren aus.
    const r27 = await page.evaluate(() => {
      const fremd = Object.values(state.users).find((u) => u && u.id && u.id !== 'me' && u.name);
      if (!fremd) return null;
      const vorher = state.blockiertIn;
      const sichtbar = () => {
        state.area = 'communities';
        renderCommunityNeuerChat(fremd.name.slice(0, 3));
        return !!document.querySelector(`[data-neuerchat="${fremd.id}"]`);
      };
      state.blockiertIn = { ...(vorher || {}), [fremd.id]: ['messenger', 'videos'] };
      const mitAnderen = sichtbar();
      state.blockiertIn = { ...(vorher || {}), [fremd.id]: ['communitys'] };
      const mitComm = sichtbar();
      state.blockiertIn = vorher;
      return { mitAnderen, mitComm, name: fremd.name };
    });
    pruefe('R2-7 Messenger-/Videos-Sperre: Person bleibt in „Neuer Chat“', r27 && r27.mitAnderen, r27?.name);
    pruefe('R2-7 Communitys-Sperre: Person fehlt in „Neuer Chat“', r27 && !r27.mitComm);

    // R2-6: „Nachricht“ ohne Kontakt/Messenger-Chat geht in den Community-Chat.
    const r26 = await page.evaluate(async () => {
      const fremd = Object.values(state.users).find((u) => u && u.id && u.id !== 'me' && u.name);
      const ohne = { contacts: state.contacts, chats: state.chats };
      state.contacts = (state.contacts || []).filter((k) => k.id !== fremd.id);
      state.chats = (state.chats || []).filter((c) => c.userId !== fremd.id);
      const bereichOhne = nachrichtBereich(fremd.id);
      state.contacts = ohne.contacts; state.chats = ohne.chats;
      return { bereichOhne, bereichMit: nachrichtBereich(fremd.id), istKontakt: (state.contacts || []).some((k) => k.id === fremd.id) };
    });
    pruefe('R2-6 ohne Kontakt/Chat: Bereich communitys', r26.bereichOhne === 'communitys');
    pruefe('R2-6 mit Kontakt: Bereich messenger', !r26.istKontakt || r26.bereichMit === 'messenger');

    // R2-6 Klick: Profil öffnen, Kontakt ausblenden, Klick ruft den Community-Weg.
    const ziel = await page.evaluate(() => (state.contacts || [])[0]?.id || null);
    if (ziel) {
      await page.evaluate(() => { window.__r26 = null; window.commNeuerChatAnlegen = (id) => { window.__r26 = id; }; });
      await page.evaluate(async (id) => {
        window.__r26kontakte = state.contacts; window.__r26chats = state.chats;
        state.contacts = state.contacts.filter((k) => k.id !== id);
        state.chats = state.chats.filter((c) => c.userId !== id);
        state.communityChats = (state.communityChats || []).filter((c) => c.userId !== id);
        state.area = 'videos';
        await openProfile(id, 'oeffentlich');
      }, ziel);
      await page.waitForTimeout(2500);
      const knopf = await page.$('#profMessage:not([disabled])');
      if (knopf) await knopf.click();
      await page.waitForTimeout(800);
      const gerufen = await page.evaluate(() => window.__r26);
      await page.evaluate(() => { state.contacts = window.__r26kontakte; state.chats = window.__r26chats; });
      pruefe('R2-6 Klick legt Community-Chat an (statt „Noch kein Chat“)', gerufen === ziel, String(gerufen));
    } else pruefe('R2-6 Klick: Kontakt vorhanden', false, 'kein Kontakt im Bestand');
  } catch (e) {
    fehler++; console.log('  FEHL Abbruch: ' + e.message);
  } finally {
    await browser.close();
    console.log(`\n${n - fehler}/${n} Prüfungen bestanden.`);
    process.exit(fehler ? 1 : 0);
  }
})();
