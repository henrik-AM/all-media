#!/usr/bin/env node
/**
 * Nach der Umschaltung (Paket E): Upload bis Bunny und Passwort-Reset auf https://all-media.app.
 * Beides braucht die echte Herkunft und den echten Dienst, lokal ist es nicht belegbar.
 * Nur Poolkonto. Das Testbild wird wieder entfernt, das Passwort nicht geändert.
 *
 * Sparsam starten: prueflauf2@all-media.app hat kein Postfach, jede Reset-Mail prallt ab (hard_bounce)
 * und belastet den Ruf des Absenders. Mail und Link sind trotzdem prüfbar, weil Brevo den Text aufhebt.
 *
 * AM_PLATZ=2 SUPABASE_TOKEN=… BREVO_API_KEY=… node test/expo-web-live.cjs
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { konten } = require('./_kontenpool');
const { PRUEFKONTO_PASS } = require('./_testpasswoerter');
const { BILD } = require('./expo-web-adapter.cjs');

const LIVE = 'https://all-media.app', PORT = Number(process.env.CDP_PORT || 9348), K = konten();
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${z ? '  — ' + z : ''}`); };
const id = (s, n) => s.getByTestId(n).filter({ visible: true }).last();
const warte = async (f, ms = 20000) => { const ende = Date.now() + ms; for (;;) { const w = await f().catch(() => null); if (w || Date.now() > ende) return w; await new Promise((r) => setTimeout(r, 1000)); } };
const sql = async (query) => (await (await fetch('https://api.supabase.com/v1/projects/ijztosbjfybdgotpdixw/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.SUPABASE_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, read_only: true }) })).json());
const bild = async () => (await sql(`select avatar_url from profiles where id='${K.pruefId}'`))[0].avatar_url;

(async () => {
  if (!process.env.SUPABASE_TOKEN || !process.env.BREVO_API_KEY) throw new Error('SUPABASE_TOKEN oder BREVO_API_KEY fehlt.');
  const vorher = await bild();
  const profil = fs.mkdtempSync(join(os.tmpdir(), 'paket-e-live-'));
  const chrome = spawn(chromium.executablePath(), [`--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, '--no-first-run', '--use-mock-keychain', '--no-default-browser-check', '--window-size=520,900', 'about:blank'], { stdio: 'ignore' });
  let browser, raeumen = null;
  try {
    for (let i = 0; i < 60 && !browser; i++) { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null); if (!browser) await new Promise((r) => setTimeout(r, 250)); }
    const ctx = browser.contexts()[0]; const s = ctx.pages()[0] || await ctx.newPage(); let bearer = '';
    ctx.on('request', (r) => { const a = r.headers().authorization; if (r.url().includes('/auth/v1/user') || r.url().includes('/rest/v1/')) bearer = a || bearer; });
    await s.goto(LIVE, { waitUntil: 'domcontentloaded' });
    await id(s, 'anmelden-weg-email').click(); await id(s, 'anmelden-email').fill(K.pruef); await id(s, 'anmelden-passwort').fill(PRUEFKONTO_PASS); await id(s, 'anmelden-absenden').click();
    await id(s, 'bereich-messenger').waitFor({ timeout: 45000 });

    await id(s, 'bereich-videos').click(); await id(s, 'ansicht-profile').click(); await id(s, 'profil-bearbeiten').click();
    await id(s, 'profilbild-bearbeiten').click(); const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'profilbild-mediathek').click()]);
    const antwort = s.waitForResponse((r) => r.url().includes('/api/hochladen') && r.request().method() === 'POST', { timeout: 30000 });
    await wahl.setFiles({ name: 'paket-e.png', mimeType: 'image/png', buffer: BILD });
    const r = await antwort; const inhalt = await r.json().catch(() => ({})); bearer = r.request().headers().authorization || bearer;
    pruefe('Upload über die Live-Website angenommen', r.status() === 200 && inhalt.ok === true, `HTTP ${r.status()}${inhalt.error ? ' ' + inhalt.error : ''}`);
    const neu = await warte(async () => { const b = await bild(); return b !== vorher && b; });
    const pfad = (String(neu || '').match(/avatars\/[^?#]+/) || [])[0];
    pruefe('Neues Profilbild steht in der Datenbank', !!pfad);
    const api = (weg, body) => fetch(LIVE + weg, { method: 'POST', headers: { Authorization: bearer, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
    raeumen = async () => { raeumen = null; const zurueck = await api('/api/eigene/profilbild', { url: vorher }), weg = await api('/api/medien/loeschen', { pfad }); if (!weg.ok || !zurueck.ok) console.log('  REST', pfad, JSON.stringify([zurueck, weg])); return { zurueck, weg }; };
    if (!pfad) raeumen = null;
    if (pfad) {
      const adr = JSON.stringify(await api('/api/medien/unterschreiben', { pfade: [pfad] })).match(/https:\/\/medien\.all-media\.app\/[^"]+/)?.[0];
      const da = adr ? await fetch(adr) : null; const bytes = da ? (await da.arrayBuffer()).byteLength : 0;
      pruefe('Datei liegt bei Bunny und wird unterschrieben ausgeliefert', da?.status === 200 && bytes > 0, `HTTP ${da?.status}, ${bytes} Bytes`);
      const { zurueck, weg } = await raeumen();
      const rest = await sql(`select count(*)::int n from medien_objekte where pfad='${pfad.replace(/'/g, "''")}'`);
      pruefe('Testbild wieder entfernt, altes Profilbild zurück', zurueck.ok === true && weg.ok === true && (await bild()) === vorher && rest[0].n === 0, weg.error || zurueck.error || '');
    }

    await s.reload({ waitUntil: 'domcontentloaded' }); await id(s, 'bereich-settings').click(); await id(s, 'einstellungen-abmelden').scrollIntoViewIfNeeded(); await id(s, 'einstellungen-abmelden').click();
    await id(s, 'anmelden-weg-email').click(); await id(s, 'anmelden-vergessen').click(); await id(s, 'anmelden-email').fill(K.pruef);
    const seit = Date.now(); const [recover] = await Promise.all([s.waitForResponse((x) => x.url().includes('/auth/v1/recover') && x.request().method() === 'POST', { timeout: 45000 }), id(s, 'anmelden-absenden').click()]);
    pruefe('Reset-Mail mit echtem Turnstile angefordert', recover.status() === 200, 'HTTP ' + recover.status());
    pruefe('Rücksprung zeigt auf all-media.app', new URL(recover.url()).searchParams.get('redirect_to') === LIVE + '/reset-password', new URL(recover.url()).searchParams.get('redirect_to') || '');
    const brevo = (w) => fetch('https://api.brevo.com/v3/smtp/' + w, { headers: { 'api-key': process.env.BREVO_API_KEY } }).then((x) => x.json());
    const mail = await warte(async () => (await brevo('emails?sort=desc&limit=5&email=' + encodeURIComponent(K.pruef))).transactionalEmails?.find((m) => Date.parse(m.date) > seit - 60000), 60000);
    const brief = mail && await warte(async () => { const b = await brevo('emails/' + mail.uuid); return b.body && b; }, 40000);
    pruefe('Reset-Mail ist beim Versanddienst angekommen', !!brief, brief ? brief.events?.map((e) => e.name).join(',') : '');
    const link = [...String(brief?.body || '').matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')).find((l) => /verify|sendibt|brevo|reset-password/.test(l));
    if (link) {
      await s.goto(link, { waitUntil: 'domcontentloaded' }); await s.waitForTimeout(4000); const ziel = new URL(s.url());
      pruefe('Link aus der Mail öffnet die Passwortseite', ziel.origin + ziel.pathname === LIVE + '/reset-password' && await s.locator('input[type=password]').first().isVisible(), ziel.origin + ziel.pathname);
    } else pruefe('Link aus der Mail öffnet die Passwortseite', false, 'kein Link gefunden');
  } finally { await raeumen?.().catch((e) => console.log('  REST', e.message)); await browser?.close().catch(() => {}); chrome.kill(); await new Promise((r) => setTimeout(r, 800)); fs.rmSync(profil, { recursive: true, force: true }); }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error('ABBRUCH', e.message.split('\n').slice(0, 3).join(' ')); process.exit(2); });
