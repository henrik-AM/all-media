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

    // ---------------------------------------------------------- Runde 3
    // R3-1: Einschalten ohne Freigabeliste öffnet die Auswahl, speichert nichts.
    const r31 = await page.evaluate(async () => {
      const vorher = sicht('standort');
      let gesendet = false;
      const altApi = window.api;
      window.api = async (pfad, body) => { if (pfad === '/api/sichtbarkeit/standort') gesendet = true; return altApi(pfad, body); };
      sichtSofort('standort', { ...vorher, stufe: 'niemand', erlaubt: [], gesperrt: [] });
      state.area = 'messenger';
      renderFriendMap();
      const box = document.querySelector('#standortAn');
      if (!box) { window.api = altApi; return null; }
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 600));
      const blatt = !!document.querySelector('.sheet [data-stufe]');
      window.api = altApi;
      sichtSofort('standort', vorher);
      document.querySelectorAll('.sheet-backdrop, .sheet-wrap, .sheet__overlay').forEach((e) => e.remove());
      return { blatt, gesendet, an: box.checked };
    });
    pruefe('R3-1 Einschalten ohne Liste öffnet die Auswahl', r31 && r31.blatt, JSON.stringify(r31));
    pruefe('R3-1 … und speichert nichts', r31 && !r31.gesendet && !r31.an);

    // R3-3: Anrufbild nach Chat-Bereich (Messenger-Chat aus Videos geöffnet).
    const r33 = await page.evaluate(() => {
      const chat = (state.chats || []).find((c) => !c.isGroup && c.userId);
      if (!chat) return null;
      const u = state.users[chat.userId];
      const vorher = { bm: u.bildMessenger, bp: u.bildProfil, av: u.avatar };
      Object.assign(u, { bildMessenger: false, bildProfil: true, avatar: 'https://example.invalid/r33.jpg' });
      state.area = 'videos';
      openCall(chat.userId, 'audio', { chatId: chat.id });
      const html = document.body.innerHTML.includes('example.invalid/r33.jpg');
      Object.assign(u, { bildMessenger: vorher.bm, bildProfil: vorher.bp, avatar: vorher.av });
      if (typeof closeOverlay === 'function') closeOverlay();
      return { html };
    });
    pruefe('R3-3 Anruf im Messenger-Chat ohne gesperrtes Bild', r33 && !r33.html, JSON.stringify(r33));

    // R3-7: „Nachricht“ bei Kontakt ohne Messenger-Chat legt ihn an.
    const kontakt = await page.evaluate(() => (state.contacts || [])[0]?.id || null);
    if (kontakt) {
      await page.evaluate(() => {
        window.__r37 = null;
        window.chatAnlegenUndOeffnen = (id, b) => { window.__r37 = id + ':' + b; };
        window.__r37offen = null; window.__altOpenChat = window.openChat;
        window.openChat = (id) => { window.__r37offen = id; };
      });
      await page.evaluate(async (id) => {
        window.__r37chats = state.chats;
        state.chats = state.chats.filter((c) => c.userId !== id);
        // nachrichtBereich braucht den Kontakt — Kontakt bleibt, Chat fehlt.
        await openProfile(id, 'oeffentlich');
      }, kontakt);
      await page.waitForTimeout(2500);
      const zustand = await page.evaluate(() => { const b = document.querySelector('#profMessage'); return b ? (b.disabled ? 'gesperrt' : 'frei') : 'fehlt'; });
      console.log('       (Knopf: ' + zustand + ')');
      // Direkt vor dem Klick: die Website lädt state.chats zwischendurch neu.
      await page.evaluate((id) => { state.chats = state.chats.filter((c) => c.userId !== id); document.querySelector('#profMessage')?.click(); }, kontakt);
      await page.waitForTimeout(600);
      const r37 = await page.evaluate(() => { state.chats = window.__r37chats; window.openChat = window.__altOpenChat; return window.__r37 || ('openChat:' + window.__r37offen + ' anzahlProfMessage:' + document.querySelectorAll('#profMessage').length); });
      pruefe('R3-7 Kontakt ohne Chat: Messenger-Chat wird angelegt', r37 === kontakt + ':messenger', String(r37));
    } else pruefe('R3-7 Kontakt vorhanden', false);

    // R3-8: Profil aus der Kontaktinfo mit gewähltem Bereich.
    const r38 = await page.evaluate(async (id) => {
      const pfade = [];
      const altFetch = window.fetch;
      window.fetch = (u, o) => { if (String(u).startsWith('/api/profile/')) pfade.push(String(u)); return altFetch(u, o); };
      state.area = 'messenger';
      await openProfile(id, 'oeffentlich', 'communitys');
      window.fetch = altFetch;
      return pfade;
    }, kontakt);
    pruefe('R3-8 Profil fragt den gewählten Bereich ab', r38.some((p) => p.includes('bereich=communitys')), r38.join(' '));

    // R3-6: eigener Kommentar ohne lesbaren Beitrag steht mit Hinweis, ohne Sprung.
    const r36 = await page.evaluate(() => {
      const vorher = state.kommentiert;
      state.kommentiert = [{ id: 'k1', beitragId: '', kind: undefined, text: 'x', beitrag: window.Kommentar.NICHT_SICHTBAR, wann: new Date().toISOString(), zeile: '„x" · ' + window.Kommentar.NICHT_SICHTBAR }];
      const liste = einstellungsListe('kommentiert');
      state.kommentiert = vorher;
      return liste ? { zeilen: liste.zeilen.length, ziel: liste.zeilen[0]?.ziel || null, text: liste.zeilen[0]?.text } : null;
    });
    pruefe('R3-6 Zeile mit „Beitrag nicht mehr sichtbar“, ohne Sprungziel', r36 && r36.zeilen === 1 && !r36.ziel && /nicht mehr sichtbar/.test(r36.text), JSON.stringify(r36));
  } catch (e) {
    fehler++; console.log('  FEHL Abbruch: ' + e.message);
  } finally {
    await browser.close();
    console.log(`\n${n - fehler}/${n} Prüfungen bestanden.`);
    process.exit(fehler ? 1 : 0);
  }
})();
