#!/usr/bin/env node
/**
 * Abnahme der Expo-Website (Paket E): Sitzung, Kontowechsel, Anmeldung, Reset, Recht, Teilen,
 * Medien, Moderation, Browser-Zurück — auf Handy (390) und Desktop (1440).
 * Start siehe expo-web-adapter.cjs. NUR=reset,medien wählt Gruppen, GROESSE=desktop die Größe.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { randomUUID, createHash } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, idBeginn, text, KONTO, BASIS, SUPABASE } = A;
const { frage } = require('./_aufraeumen');
const sql = async (s) => { const r = await frage(s); assert.ok(Array.isArray(r), 'SQL: ' + JSON.stringify(r).slice(0, 200)); return r; };

let gut = 0, alle = 0;
const pruefe = (name, wahr, zusatz = '') => { alle++; if (wahr) gut++; console.log(`  ${wahr ? 'OK  ' : 'FEHL'} ${name}${!wahr && zusatz ? '  — ' + zusatz : ''}`); };
const warteAuf = async (f, ms = 12000) => { const ende = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > ende) return w; await new Promise((r) => setTimeout(r, 150)); } };
const pfadUndSuche = (s) => { const u = new URL(s.url()); return u.pathname + u.search; };

/** Bildbeitrag eines Demoprofils, den jedes Konto lesen darf. */
const lesbarerBeitrag = async () => (await sql(`select p.id from posts p join profiles pr on pr.id=p.user_id where pr.handle='@anna' and p.kind='post' and p.media_url is not null limit 1`))[0];

const GRUPPEN = {
  async anmeldung(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    await A.anmelden(s);
    const token = ctx.protokoll.anfragen.find((r) => r.url.includes('/auth/v1/token') && r.url.includes('password'));
    pruefe('Anmeldung schickt das Turnstile-Token an Supabase', JSON.parse(token?.body || '{}').gotrue_meta_security?.captcha_token === 'lokal-turnstile');
    pruefe('Anmeldung braucht /api/konfiguration nicht', !ctx.protokoll.anfragen.some((r) => r.url.includes('/api/konfiguration')));
    pruefe('Prüfkonto ist aktiv', (await A.aktivesKonto(s)) === KONTO.pruef.id);
    const spalte = await id(s, 'browser-spalte').boundingBox();
    pruefe(g === 'handy' ? 'Handy: volle Breite 390' : 'Desktop: zentrierte Spalte 480', g === 'handy' ? spalte.width === 390 : spalte.width === 480 && Math.abs(spalte.x - 480) <= 1, JSON.stringify(spalte));
    const falsch = await A.fenster(g); const f = await falsch.newPage();
    void A.anmelden(f, { ...KONTO.pruef, passwort: 'Falsch-' + randomUUID() }).catch(() => {});
    await id(f, 'anmelden-fehler').waitFor({ timeout: 15000 }).catch(() => {});
    pruefe('Falsches Passwort zeigt einen Fehler, keine Sitzung', await id(f, 'anmelden-fehler').isVisible() && !(await A.aktivesKonto(f)));
    await falsch.close(); return ctx;
  },
  async sitzung(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    await A.anmelden(s); await s.reload(); await A.angemeldet(s);
    pruefe('Neuladen behält die Sitzung', (await A.aktivesKonto(s)) === KONTO.pruef.id);
    const stand = await ctx.storageState();
    const neu = await A.fenster(g, { storageState: stand }); const n = await neu.newPage();
    await n.goto(BASIS); await A.angemeldet(n);
    pruefe('Neuer Browserstart behält die Sitzung', (await A.aktivesKonto(n)) === KONTO.pruef.id);
    // Abgelaufener Zugangstoken: die Website muss ihn erneuern, nicht abmelden.
    await n.evaluate(() => { const w = JSON.parse(localStorage.getItem('all-media-sitzung')); w.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem('all-media-sitzung', JSON.stringify(w)); });
    await n.goto(BASIS); await A.angemeldet(n);
    pruefe('Abgelaufener Token wird erneuert', !!(await warteAuf(() => neu.protokoll.anfragen.some((r) => r.url.includes('grant_type=refresh_token')))) && (await A.aktivesKonto(n)) === KONTO.pruef.id);
    await A.bereich(n, 'settings'); await id(n, 'einstellungen-abmelden').scrollIntoViewIfNeeded(); await id(n, 'einstellungen-abmelden').click();
    await id(n, 'anmelden-weg-email').waitFor(); await n.reload(); await id(n, 'anmelden-weg-email').waitFor();
    pruefe('Abmelden bleibt nach Neuladen bestehen', !(await A.aktivesKonto(n)));
    await neu.close(); return ctx;
  },
  async kontowechsel(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    await A.anmelden(s); await A.bereich(s, 'messenger', 'chats'); await A.chatOeffnen(s, 'Anna Schmidt'); await id(s, 'chat-zurueck').click();
    await A.bereich(s, 'settings'); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-hinzufuegen').click();
    await id(s, 'konto-email').fill(KONTO.partner.email); await id(s, 'konto-passwort').fill(KONTO.partner.passwort); await id(s, 'konto-absenden').click();
    pruefe('Zweites Konto hinzugefügt und aktiv', !!(await warteAuf(async () => (await A.aktivesKonto(s)) === KONTO.partner.id)));
    await A.angemeldet(s); await s.goBack().catch(() => {}); await s.waitForTimeout(600);
    pruefe('Browser-Zurück zeigt keinen Chat des vorigen Kontos', !(await id(s, 'chat-eingabe').isVisible().catch(() => false)) && (await A.aktivesKonto(s)) === KONTO.partner.id);
    await s.goto(BASIS); await A.angemeldet(s);
    pruefe('Neuladen bleibt beim zweiten Konto', (await A.aktivesKonto(s)) === KONTO.partner.id);
    await A.bereich(s, 'settings'); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-' + KONTO.pruef.id).click();
    pruefe('Zurückwechseln ohne Passwort', !!(await warteAuf(async () => (await A.aktivesKonto(s)) === KONTO.pruef.id)));
    await A.angemeldet(s); await A.bereich(s, 'videos', 'profile');
    pruefe('Profil zeigt das richtige Konto', !!(await warteAuf(async () => (await id(s, 'profil-handle').innerText()).includes(KONTO.pruef.handle.replace('@', '')))));
    return ctx;
  },
  async verlauf(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    await A.anmelden(s); await A.bereich(s, 'messenger', 'chats'); await A.chatOeffnen(s, 'Anna Schmidt');
    await s.goBack(); await idBeginn(s, 'chat-').first().waitFor();
    pruefe('Zurück schließt den Chat', !(await id(s, 'chat-eingabe').isVisible()));
    await s.goForward(); await id(s, 'chat-eingabe').waitFor(); pruefe('Vorwärts öffnet ihn wieder', true);
    await s.goBack(); await A.bereich(s, 'videos'); await A.bereich(s, 'communities');
    pruefe('Adresse nennt den Bereich', pfadUndSuche(s).includes('bereich=communities'), pfadUndSuche(s));
    await s.goBack(); await s.waitForTimeout(300);
    pruefe('Zurück führt zu Videos', pfadUndSuche(s).includes('bereich=videos') && (await id(s, 'bereich-videos').getAttribute('aria-selected')) !== 'false', pfadUndSuche(s));
    await s.goBack(); await idBeginn(s, 'chat-').first().waitFor(); pruefe('Nochmals Zurück führt zur Chatliste', pfadUndSuche(s).includes('bereich=messenger'));
    await s.reload(); await A.angemeldet(s); pruefe('Neuladen bleibt im Bereich', pfadUndSuche(s).includes('bereich=messenger'));
    return ctx;
  },
  async recht(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    for (const p of ['/recht/impressum', '/recht/datenschutz', '/impressum', '/datenschutz', '/kinderschutz', '/konto-loeschen']) {
      const r = await s.goto(BASIS + p); const t = await s.locator('body').innerText();
      pruefe(`${p} erreichbar ohne Anmeldung`, r.status() === 200 && t.length > 200 && !(await s.locator('#root').count()), `${r.status()} ${t.length}`);
    }
    await s.goto(BASIS); await id(s, 'anmelden-weg-email').click(); await id(s, 'recht-impressum').click();
    await id(s, 'rechtstext-impressum').waitFor(); pruefe('Impressum in der Anmeldung lesbar', (await id(s, 'rechtstext-impressum').innerText()).length > 100);
    return ctx;
  },
  async teilen(g) {
    const beitrag = await lesbarerBeitrag();
    // Demo-Beiträge des Partnerkontos sind für andere gesperrt: der Link muss das sagen.
    const [gesperrt] = await sql(`select id from posts where user_id='${KONTO.partner.id}' and demo and kind='post' limit 1`);
    const [story] = await sql(`select id from stories where user_id='${KONTO.pruef.id}' and expires_at>now() limit 1`);
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    // Abgemeldet öffnen: das Ziel muss die Anmeldung überstehen.
    await A.anmelden(s, KONTO.pruef, { pfad: '/' + KONTO.partner.handle.slice(1), fertig: 'profil-name' });
    pruefe('Profil-Link öffnet nach Anmeldung das Profil', !!(await warteAuf(() => text(s, KONTO.partner.handle, false).isVisible().catch(() => false))), pfadUndSuche(s));
    await s.goto(`${BASIS}/?beitrag=${beitrag.id}`); await id(s, 'beitrag-' + beitrag.id).waitFor(); pruefe('Beitrags-Link öffnet genau diesen Beitrag', true);
    await s.goto(`${BASIS}/?beitrag=${gesperrt.id}`); await text(s, 'Dieser Beitrag ist nicht verfügbar.').waitFor();
    pruefe('Gesperrter Beitrag: Meldung, kein Inhalt', !(await id(s, 'beitrag-' + gesperrt.id).isVisible()));
    await s.goto(`${BASIS}/story/${story.id}`); await id(s, 'story-betrachter').waitFor(); pruefe('Story-Link öffnet die Story', true);
    await s.goto(`${BASIS}/story/${randomUUID()}`); pruefe('Unbekannte Story: Meldung statt Leerseite', !!(await warteAuf(() => id(s, 'meldung').isVisible().catch(() => false), 8000)));
    pruefe('Unbekannte Datei liefert 404', (await fetch(BASIS + '/_expo/static/fehlt.js')).status === 404);
    return ctx;
  },
  async medien(g) {
    const eigener = await lesbarerBeitrag();
    const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s);
    await A.bereich(s, 'settings'); await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-bearbeiten').click();
    const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'profilbild-mediathek').click()]);
    const antwort = s.waitForResponse((r) => r.url().includes('/api/hochladen') && r.request().method() === 'POST', { timeout: 20000 });
    await wahl.setFiles({ name: 'paket-e.png', mimeType: 'image/png', buffer: A.BILD });
    const r = await antwort; const inhalt = await r.json().catch(() => ({}));
    pruefe('Profilbild-Upload über Express', r.status() === 200 && inhalt.ok === true, `${r.status()} ${JSON.stringify(inhalt).slice(0, 160)}`);
    const [profil] = await (async () => { await warteAuf(async () => (await sql(`select avatar_url from profiles where id='${KONTO.pruef.id}'`))[0].avatar_url); return sql(`select avatar_url from profiles where id='${KONTO.pruef.id}'`); })();
    pruefe('Profilbild steht in der Datenbank', /avatars\//.test(profil.avatar_url || ''));
    await s.goto(`${BASIS}/?beitrag=${eigener.id}`); await id(s, 'beitrag-mehr-' + eigener.id).click();
    pruefe('Beitragsmedien über die Edge Function unterschrieben', ctx.protokoll.anfragen.some((x) => x.url.includes('/functions/v1/medien-unterschreiben') && x.method === 'POST'));
    const [datei] = await Promise.all([s.waitForEvent('download', { timeout: 15000 }), id(s, 'aktion-sichern').click()]);
    const bytes = await fs.readFile(await datei.path());
    pruefe('Herunterladen liefert eine Bilddatei', bytes.length > 50 && /^(89504e47|ffd8ff)/.test(bytes.subarray(0, 4).toString('hex')), createHash('sha1').update(bytes).digest('hex').slice(0, 8));
    // Aufräumen: Profilbild wieder weg.
    await sql(`update profiles set avatar_url=null where id='${KONTO.pruef.id}' returning id`);
    return ctx;
  },
  async reset(g) {
    // Eigenes Wegwerfkonto, damit kein Poolkonto sein Passwort verliert.
    const mail = `paket-e-${randomUUID().slice(0, 8)}@test.invalid`, alt = 'Alt-' + randomUUID(), neu = 'Neu-' + randomUUID();
    const admin = (p, o = {}) => fetch(SUPABASE + '/auth/v1/admin/' + p, { ...o, headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' } });
    const konto = await (await admin('users', { method: 'POST', body: JSON.stringify({ email: mail, password: alt, email_confirm: true }) })).json();
    assert.ok(konto.id, 'Wegwerfkonto: ' + JSON.stringify(konto).slice(0, 200));
    const ctx = await A.fenster(g);
    try {
      const s = await ctx.newPage(); await s.goto(BASIS); await id(s, 'anmelden-weg-email').click(); await id(s, 'anmelden-vergessen').click();
      await id(s, 'anmelden-email').fill(mail); await id(s, 'anmelden-absenden').click(); await text(s, 'Prüfe deine E-Mails').waitFor();
      pruefe('Reset-Mail angefordert', ctx.protokoll.anfragen.some((r) => r.url.includes('/auth/v1/recover')));
      const post = 'http://127.0.0.1:54324/api/v1/';
      const brief = await warteAuf(async () => (await (await fetch(post + 'search?query=' + encodeURIComponent('to:' + mail))).json()).messages?.[0]);
      const html = (await (await fetch(post + 'message/' + brief.ID)).json()).HTML;
      const link = new URL(html.match(/href="([^"]+verify[^"]+)"/)[1].replace(/&amp;/g, '&'));
      const ziel = link.searchParams.get('redirect_to');
      // Die lokale Auth erlaubt nur ihre site_url; was die App verlangt, steht in der Anfrage.
      const verlangt = new URL(ctx.protokoll.anfragen.find((r) => r.url.includes('/auth/v1/recover')).url).searchParams.get('redirect_to');
      pruefe('App verlangt den Rücksprung auf /reset-password', verlangt === 'https://all-media.app/reset-password', `${verlangt} / Mail: ${ziel}`);
      // Der lokale Auth-Dienst kennt nur Port 3000 als Rücksprung; Token von dort auf diese Basis übernehmen.
      const sprung = await fetch(link, { redirect: 'manual' }); const ort = new URL(sprung.headers.get('location'));
      await s.goto(`${BASIS}/reset-password${ort.search}${ort.hash}`);
      await s.locator('#passwort').waitFor(); pruefe('Token verschwindet aus der Adresse', !/token|code=/.test(s.url()));
      await s.locator('#passwort').fill(neu); await s.locator('#wiederholung').fill(neu); await s.locator('#speichern').click();
      await s.locator('#passwort-formular').waitFor({ state: 'hidden' });
      const login = async (p) => (await fetch(SUPABASE + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: process.env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mail, password: p }) })).status;
      pruefe('Neues Passwort gilt, altes nicht mehr', (await login(neu)) === 200 && (await login(alt)) === 400);
      await s.goto('about:blank'); // sonst wechselt nur der Hash, ohne Neuladen
      await s.goto(`${BASIS}/reset-password${ort.search}${ort.hash}`); await s.locator('#hilfe').waitFor();
      pruefe('Benutzte Recovery-Sitzung ist gesperrt', await s.locator('#passwort-formular').isHidden());
      const zweit = await fetch(link, { redirect: 'manual' });
      pruefe('Mail-Link gilt nur einmal', /error/.test(zweit.headers.get('location') || ''), String(zweit.status));
    } finally { const r = await admin('users/' + konto.id, { method: 'DELETE' }); pruefe('Wegwerfkonto gelöscht', r.ok, String(r.status)); }
    return ctx;
  },
  async moderation(g) {
    const meldung = randomUUID(); const rolle = (await sql(`select count(*)::int n from moderatoren where user_id='${KONTO.pruef.id}'`))[0].n;
    const alter = (await sql(`select count(*)::int n from konto_alter where user_id='${KONTO.pruef.id}'`))[0].n;
    const ctx = await A.fenster(g);
    try {
      const s = await ctx.newPage(); await A.anmelden(s); await A.bereich(s, 'settings'); await id(s, 'einstellungen-abmelden').waitFor(); await s.waitForTimeout(800);
      pruefe('Ohne Rolle kein Moderationseintrag', !(await id(s, 'moderation-oeffnen').isVisible()));
      if (!alter) await sql(`insert into konto_alter (user_id, geburtsdatum, land, mindestalter, status) values ('${KONTO.pruef.id}','1990-01-01','DE',16,'frei') returning user_id`);
      if (!rolle) await sql(`insert into moderatoren (user_id) values ('${KONTO.pruef.id}') returning user_id`);
      await sql(`select set_config('allmedia.melden','an',true); insert into reports (id,reported_by,target_type,target_id,reason,kategorie,ziel_profil) values ('${meldung}','${KONTO.partner.id}','message','${randomUUID()}','Paket-E-Prüfmeldung ${meldung.slice(0, 8)}','regelverstoss','${KONTO.partner.id}'); select 1 as ok;`);
      await s.reload(); await A.angemeldet(s); await A.bereich(s, 'settings'); await id(s, 'moderation-oeffnen').scrollIntoViewIfNeeded(); await id(s, 'moderation-oeffnen').click();
      const liste = s.waitForResponse((r) => r.url().includes('/api/moderation/meldungen')).catch(() => null); await s.getByRole('button', { name: 'Offen' }).waitFor(); await liste;
      const zeilen = s.locator('section button').filter({ has: s.locator('strong') }); await zeilen.first().waitFor();
      let offen = false; for (let i = 0; i < Math.min(await zeilen.count(), 15) && !offen; i++) { await zeilen.nth(i).click(); offen = await s.getByText('Paket-E-Prüfmeldung ' + meldung.slice(0, 8), { exact: false }).first().isVisible().catch(() => false); if (!offen) await s.getByRole('button', { name: 'Zur Liste' }).click(); }
      pruefe('Meldung mit Begründung sichtbar', offen);
      if (offen) {
        const senden = s.locator('form').filter({ hasText: 'Entscheidung' }).locator('button[type=submit]').last();
        await s.locator('textarea[name=begruendung]').fill('Prüfentscheidung Paket E: kein Verstoß erkennbar, Meldung wird abgeschlossen.'); await senden.click();
        const [stand] = await (async () => { await warteAuf(async () => (await sql(`select status from reports where id='${meldung}'`))[0].status !== 'eingegangen'); return sql(`select status, entschieden_von from reports where id='${meldung}'`); })();
        pruefe('Entscheidung gespeichert mit Moderator', stand.status !== 'eingegangen' && stand.entschieden_von === KONTO.pruef.id, JSON.stringify(stand));
      }
      await s.getByRole('button', { name: 'Zahlen' }).click(); pruefe('Zahlen laden ohne Fehler', !(await s.getByRole('alert').isVisible().catch(() => false)));
    } finally {
      if (!rolle) await sql(`delete from moderatoren where user_id='${KONTO.pruef.id}' returning user_id`);
      if (!alter) await sql(`delete from konto_alter where user_id='${KONTO.pruef.id}' and geburtsdatum='1990-01-01' returning user_id`);
      await sql(`delete from moderation_protokoll where meldung_id='${meldung}'; delete from reports where id='${meldung}' returning id`);
      pruefe('Prüfmeldung und Rolle entfernt', (await sql(`select (select count(*) from reports where id='${meldung}')::int + (select count(*) from moderatoren where user_id='${KONTO.pruef.id}')::int n`))[0].n === rolle);
    }
    return ctx;
  },
};

(async () => {
  const wahl = (process.env.NUR || Object.keys(GRUPPEN).join(',')).split(','); const groessen = (process.env.GROESSE || 'handy,desktop').split(',');
  await A.starten();
  for (const g of groessen) for (const n of wahl) {
    console.log(`\n${n} · ${g}`); const start = Date.now();
    try {
      const ctx = await GRUPPEN[n](g);
      pruefe('Keine ungefangenen Fehler und keine CSP-Sperren', !ctx.protokoll.fehler.length && !ctx.protokoll.csp.length, [...ctx.protokoll.fehler, ...ctx.protokoll.csp].slice(0, 3).join(' | ').slice(0, 500));
      await ctx.close();
    } catch (e) { pruefe(`${n} läuft durch`, false, String(e.message).split('\n').slice(0, 4).join(' ')); await A.bilder(`${n}-${g}`); }
    finally { await A.schliessen(); }
    console.log(`  (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error('ABBRUCH', e.message); process.exitCode = 2; }).finally(async () => { await A.beenden(); setTimeout(() => process.exit(), 500).unref(); });
