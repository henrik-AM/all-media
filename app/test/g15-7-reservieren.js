/**
 * G15-7 Nutzernamen reservieren — Verhaltensprüfung (Schema 173).
 *
 * App-Webfassung (`npx expo start --web --port 8097`, eigener Metro) gegen die
 * LOKALE Supabase, zwei Konten aus dem Kontenpool (Prüfkonto P, Partner T):
 *
 *   SERVER_PORT=3250 WEICHE_PORT=54397 APP_WEB=http://localhost:8097 \
 *     scripts/lokale-supabase/pruefen-lokal.sh -- node test/g15-7-reservieren.js
 *
 * Gegen Live (nur Teil A, ohne Oberfläche): G157_NUR_DB=1 node test/g15-7-reservieren.js
 *
 * Prüft je Kastenzeile:
 *   7.2 Zwei gleichzeitige Anfragen (echte Parallelaufrufe, 10 Runden): genau
 *       ein Konto bekommt den Namen. Belegte Namen sind geschützt. Die
 *       Reservierung bleibt nach erneuter Anmeldung (neue Sitzung) sichtbar.
 *   7.3 Nur das berechtigte Konto übernimmt; das andere sieht „reserviert“
 *       beim Tippen und beim Speichern. Nach Freigabe und nach Ablauf lässt
 *       sich der Name erneut reservieren.
 *   Registrierung: „Neues Konto“ meldet einen reservierten Wunschnamen.
 *   7.1 (Schema 174, Henrik 21.12.): P und T bekommen für den Lauf All Media Plus
 *       (8 enthalten); ohne Plus „Preis folgt“, nichts angelegt; Grenze 8 auch
 *       bei gleichzeitigen Anfragen desselben Kontos.
 * Bilder: pruefstand/g15-7/web/*.png
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { konten } = require('./_kontenpool');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

const NUR_DB = !!process.env.G157_NUR_DB;
const APP = process.env.APP_WEB || 'http://localhost:8097';
const ziel = path.resolve(__dirname, '../../pruefstand/g15-7/web');
const k = konten();
const stempel = Date.now().toString(36).slice(-5);
const W1 = `g157w${stempel}`; // Wunschname für die Oberfläche
const RUNDEN = 10;
let pruefungen = 0;
const gesamt = NUR_DB ? 14 : 32;

async function pruefe(name, fn) {
  await fn();
  pruefungen++;
  console.log('PASS  ' + name);
}

async function db(email, password) {
  const c = createClient(process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

async function rpc(c, f, args) {
  const { data, error } = await c.rpc(f, args);
  if (error) throw error;
  return data;
}

async function handleSetzen(c, handle) {
  const r = await rpc(c, 'handle_aendern', { eingabe: handle });
  assert.ok(r.ok, `Handle zurücksetzen ${handle}: ${JSON.stringify(r)}`);
}

/* ---------------------------------------------------------------- Teil A */
async function teilA(P, T) {
  await alleFreigeben(P);
  await alleFreigeben(T);

  await pruefe(`7.2 Gleichzeitig: ${RUNDEN} Runden, je genau ein Gewinner`, async () => {
    const gewinner = { P: 0, T: 0 };
    for (let i = 0; i < RUNDEN; i++) {
      const name = `g157p${stempel}${i}`;
      lokalSql("delete from public.anon_takt where art='handle_frei'");
      const [a, b] = await Promise.all([
        rpc(P, 'handle_reservieren', { eingabe: name }),
        rpc(T, 'handle_reservieren', { eingabe: name }),
      ]);
      const oks = [a, b].filter((x) => x.ok).length;
      assert.equal(oks, 1, `Runde ${i}: ${JSON.stringify([a, b])}`);
      const verlierer = a.ok ? b : a;
      assert.equal(verlierer.grund, 'reserviert', `Runde ${i}: Verlierer-Grund ${verlierer.grund}`);
      gewinner[a.ok ? 'P' : 'T']++;
      { const w = a.ok ? P : T; await rpc(w, 'handle_reservierung_freigeben', { erwartet: name, reservierung: (await rpc(w, 'meine_handle_reservierung'))?.id ?? null }); }
    }
    console.log(`      Gewinner P=${gewinner.P} T=${gewinner.T}`);
  });

  await pruefe('7.2 Gleichzeitig: Reservieren gegen Umbenennen, 10 Runden, nie beide', async () => {
    for (let i = 0; i < RUNDEN; i++) {
      const name = `g157u${stempel}${i}`;
      const [a, b] = await Promise.all([
        rpc(P, 'handle_reservieren', { eingabe: name }),
        rpc(T, 'handle_aendern', { eingabe: name }),
      ]);
      assert.equal([a.ok, b.ok].filter(Boolean).length, 1, `Runde ${i}: ${JSON.stringify([a, b])}`);
      if (a.ok) await rpc(P, 'handle_reservierung_freigeben', { erwartet: name, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
      else await handleSetzen(T, k.partnerHandle);
    }
    const { data } = await T.from('profiles').select('handle').eq('id', k.partnerId).single();
    assert.equal(data.handle, k.partnerHandle);
  });

  const N = `g157n${stempel}`;
  await pruefe('7.2 Belegter Name nicht reservierbar', async () => {
    const r = await rpc(P, 'handle_reservieren', { eingabe: k.partnerHandle });
    assert.equal(r.grund, 'vergeben');
  });

  await pruefe('7.2 Reservierung bleibt nach erneuter Anmeldung sichtbar', async () => {
    const r = await rpc(P, 'handle_reservieren', { eingabe: N });
    assert.ok(r.ok);
    const P2 = await db(k.pruef, PRUEFKONTO_PASS); // neue Sitzung, kein Reset
    const m = await rpc(P2, 'meine_handle_reservierung');
    assert.equal(m?.handle, '@' + N);
    assert.ok(new Date(m.gilt_bis) > new Date(Date.now() + 29 * 864e5));
    // Kein signOut: global würde auch die Sitzung von P beenden (sitzung_gueltig).
  });

  await pruefe('7.3 Fremdes Konto: handle_frei/handle_aendern/direktes UPDATE abgelehnt', async () => {
    const f = await rpc(T, 'handle_frei', { eingabe: N });
    assert.equal(f.grund, 'reserviert');
    const a = await rpc(T, 'handle_aendern', { eingabe: N });
    assert.equal(a.ok, false);
    const { error } = await T.from('profiles').update({ handle: '@' + N }).eq('id', k.partnerId);
    assert.ok(error && /reserviert/.test(error.message), `UPDATE: ${error?.message}`);
  });

  await pruefe('7.3 Fremdes Konto sieht die Zeile nicht und kann nicht schreiben', async () => {
    const { data } = await T.from('handle_reservierungen').select('*');
    assert.equal(data.length, 0);
    const { error } = await T.from('handle_reservierungen').insert({ name: `g157x${stempel}`, user_id: k.partnerId, gilt_bis: '2099-01-01' });
    assert.ok(error, 'INSERT muss scheitern');
    await T.from('handle_reservierungen').delete().eq('name', N);
    const m = await rpc(P, 'meine_handle_reservierung');
    assert.equal(m?.handle, '@' + N, 'DELETE des Fremden darf nichts löschen');
  });

  await pruefe('7.3 Freigabe mit veraltetem Namen trifft nichts', async () => {
    const r = await rpc(P, 'handle_reservierung_freigeben', { erwartet: 'g157anders' + stempel, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
    assert.equal(r.grund, 'geaendert');
    assert.equal((await rpc(P, 'meine_handle_reservierung'))?.handle, '@' + N);
  });

  await pruefe('R2/3 Alte Anzeige (alte ID) trifft neue Reservierung desselben Namens nicht', async () => {
    const alt = await rpc(P, 'meine_handle_reservierung');
    await rpc(P, 'handle_reservierung_freigeben', { erwartet: N, reservierung: alt.id });
    assert.ok((await rpc(P, 'handle_reservieren', { eingabe: N })).ok);
    const r = await rpc(P, 'handle_reservierung_freigeben', { erwartet: N, reservierung: alt.id });
    assert.equal(r.grund, 'geaendert');
    const u = await rpc(P, 'handle_reservierung_uebernehmen', { erwartet: N, reservierung: alt.id });
    assert.equal(u.grund, 'keine');
    assert.equal((await rpc(P, 'meine_handle_reservierung'))?.handle, '@' + N);
  });

  await pruefe('7.3 Nach Freigabe erneut reservierbar (anderes Konto)', async () => {
    await rpc(P, 'handle_reservierung_freigeben', { erwartet: N, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
    const r = await rpc(T, 'handle_reservieren', { eingabe: N });
    assert.ok(r.ok);
  });

  await pruefe('7.3 Nur der Berechtigte übernimmt, danach Reservierung weg', async () => {
    const r = await rpc(T, 'handle_reservierung_uebernehmen', { erwartet: N, reservierung: (await rpc(T, 'meine_handle_reservierung'))?.id ?? null });
    assert.ok(r.ok && r.handle === '@' + N, JSON.stringify(r));
    assert.equal(await rpc(T, 'meine_handle_reservierung'), null);
    await handleSetzen(T, k.partnerHandle);
  });

  await pruefe('Übernehmen ohne Reservierung abgelehnt', async () => {
    const r = await rpc(P, 'handle_reservierung_uebernehmen', { erwartet: N, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
    assert.equal(r.grund, 'keine');
  });

  await pruefe('7.1 Plus: 8 Reservierungen enthalten, die neunte abgelehnt', async () => {
    for (let i = 1; i <= 8; i++) {
      const r = await rpc(P, 'handle_reservieren', { eingabe: `g157k${stempel}${i}` });
      assert.ok(r.ok, `Nr. ${i}: ${JSON.stringify(r)}`);
    }
    const neun = await rpc(P, 'handle_reservieren', { eingabe: `g157k${stempel}9` });
    assert.equal(neun.grund, 'grenze');
    const m = await rpc(P, 'meine_handle_reservierungen');
    assert.equal(m.plus, true);
    assert.equal(m.reservierungen.length, 8);
    assert.equal(m.grenze, 8);
    await alleFreigeben(P);
  });

  await pruefe('7.1 Plus: Grenze hält bei 6 gleichzeitigen Anfragen desselben Kontos (zwei Sitzungen)', async () => {
    for (let i = 1; i <= 6; i++) assert.ok((await rpc(P, 'handle_reservieren', { eingabe: `g157g${stempel}${i}` })).ok);
    const P2 = await db(k.pruef, PRUEFKONTO_PASS);
    const erg = await Promise.all([7, 8, 9, 10, 11, 12].map((i) => rpc(i % 2 ? P : P2, 'handle_reservieren', { eingabe: `g157g${stempel}${i}` })));
    assert.equal(erg.filter((r) => r.ok).length, 2, JSON.stringify(erg.map((r) => r.grund || 'ok')));
    assert.ok(erg.filter((r) => !r.ok).every((r) => r.grund === 'grenze'));
    assert.equal((await rpc(P, 'meine_handle_reservierungen')).reservierungen.length, 8);
    await alleFreigeben(P);
  });

  await pruefe('7.1 Ohne Plus: „Preis folgt“, nichts angelegt, Meldung nennt Plus', async () => {
    plusSetzen(k.partnerId, false);
    try {
      const r = await rpc(T, 'handle_reservieren', { eingabe: `g157o${stempel}` });
      assert.equal(r.grund, 'preis_folgt');
      assert.match(r.meldung, /Plus.*8/);
      const m = await rpc(T, 'meine_handle_reservierungen');
      assert.equal(m.plus, false);
      assert.equal(m.grenze, 5);
      assert.equal(m.kostenlos, 0);
      assert.equal(m.preis_cent, null);
      assert.equal(m.reservierungen.length, 0);
    } finally {
      plusSetzen(k.partnerId, true);
    }
  });

  if (!NUR_DB) await pruefe('R1/1 Registrierung parallel zur Reservierung: immer mit Profil, Name nie doppelt', async () => {
    const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    for (let i = 0; i < 6; i++) {
      const name = `g157r${stempel}${i}`;
      const mail = `g157-${stempel}-${i}@example.invalid`;
      const [res, neu] = await Promise.all([
        rpc(P, 'handle_reservieren', { eingabe: name }),
        admin.auth.admin.createUser({ email: mail, password: 'G157-Test-' + stempel + 'x', email_confirm: true, user_metadata: { handle: '@' + name, name: 'G157 Probe', geburtsdatum: '1990-01-01', land: 'DE' } }),
      ]);
      if (neu.error) throw neu.error;
      const id = neu.data.user.id;
      const profil = lokalWert(`select coalesce((select handle from public.profiles where id='${id}'),'-')`);
      try {
        assert.ok(profil && profil !== '-', `Runde ${i}: Konto ohne Profil`);
        if (res.ok) assert.notEqual(profil, '@' + name, `Runde ${i}: reserviert UND vergeben`);
        else assert.equal(profil, '@' + name, `Runde ${i}: Reservierung abgelehnt, also Name vergeben`);
      } finally {
        await admin.auth.admin.deleteUser(id);
        if (res.ok) await rpc(P, 'handle_reservierung_freigeben', { erwartet: name, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
      }
    }
  });

  if (!NUR_DB) await pruefe('R3/1 Acht Registrierungen gleichzeitig, zwei gekreuzte Wunschnamen: kein Deadlock, alle mit Profil, alle verschieden', async () => {
    const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const w = [`g157k${stempel}a`, `g157k${stempel}b`];
    const res = await Promise.all(Array.from({ length: 8 }, (_, i) => admin.auth.admin.createUser({
      email: `g157k-${stempel}-${i}@example.invalid`, password: 'G157-Test-' + stempel + 'x', email_confirm: true,
      user_metadata: { handle: '@' + w[i % 2], name: 'G157 Probe', geburtsdatum: '1990-01-01', land: 'DE' },
    })));
    const ids = res.filter((r) => !r.error).map((r) => r.data.user.id);
    try {
      assert.equal(ids.length, 8, 'Registrierung fehlgeschlagen: ' + res.filter((r) => r.error).map((r) => r.error.message).join('; '));
      const handles = ids.map((id) => lokalWert(`select coalesce((select handle from public.profiles where id='${id}'),'-')`));
      assert.ok(handles.every((h) => h && h !== '-'), 'Konto ohne Profil: ' + handles.join(','));
      assert.equal(new Set(handles).size, 8, 'doppelt: ' + handles.join(','));
      assert.ok(handles.includes('@' + w[0]) && handles.includes('@' + w[1]), 'Wunschnamen nicht vergeben');
    } finally {
      for (const id of ids) await admin.auth.admin.deleteUser(id);
    }
  });
}

/* ---------------------------------------------------------------- Teil B */
const bild = (p, name) => p.screenshot({ path: path.join(ziel, name + '.png') });

async function seite(browser, email, pass, fehler) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => fehler.push(e.message));
  // Prüfgerüst wie G15-5: lokaler Website-Server auf anderem Port, CORS durchreichen.
  const medien = process.env.EXPO_PUBLIC_WEB_URL || 'http://localhost:3250';
  const herkunft = new URL(APP).origin;
  await ctx.route(medien + '/**', async (route) => {
    const cors = {
      'access-control-allow-origin': herkunft,
      'access-control-allow-headers': 'authorization, content-type, x-client-info, apikey',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    try {
      const antwort = await route.fetch();
      return await route.fulfill({ response: antwort, headers: { ...antwort.headers(), ...cors } });
    } catch {
      return route.abort().catch(() => {});
    }
  });
  await p.goto(APP, { waitUntil: 'load', timeout: 180000 });
  if (email) {
    await p.getByText('E-Mail', { exact: true }).click();
    await p.locator('input[type=email]').fill(email);
    await p.locator('input[type=password]').fill(pass);
    await p.getByText('Anmelden', { exact: true }).click();
    await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  }
  return p;
}

async function benutzernameOeffnen(p) {
  await p.getByText('Einstellungen', { exact: true }).last().click();
  const pb = p.getByText('Profil bearbeiten', { exact: true });
  if (!(await pb.first().isVisible().catch(() => false))) await p.getByText('Konto', { exact: true }).first().click();
  await pb.first().click();
  await p.getByTestId('profilseite').waitFor();
  await p.getByTestId('profilseite-benutzername').click();
  await p.getByTestId('profilseite-feld-benutzername').waitFor();
  await p.getByTestId('reservierung-block').waitFor();
}

async function tippen(p, name) {
  const e = p.getByTestId('profilseite-eingabe');
  await e.fill(name);
  await p.waitForTimeout(1300); // 500 ms Entprellung + Antwort
}

async function teilB(browser, P, T) {
  await fs.mkdir(ziel, { recursive: true });
  // Lokale Bremse (30 handle_frei je Stunde und Anschluss) für wiederholte Läufe leeren.
  lokalSql("delete from public.anon_takt where art='handle_frei'");
  await alleFreigeben(P);
  await alleFreigeben(T);
  const fehler = [];
  const pP = await seite(browser, k.pruef, PRUEFKONTO_PASS, fehler);
  const pT = await seite(browser, k.partner, TESTKONTO_PASS, fehler);

  await pruefe('UI P: Block ohne Reservierung, Knopf aus bei eigenem Namen', async () => {
    await benutzernameOeffnen(pP);
    const t = await pP.getByTestId('reservierung-reservieren').innerText();
    assert.match(t, /freien Namen eingeben/);
    await bild(pP, '01-p-ohne-reservierung');
  });

  await pruefe('UI P: freier Name → reservieren → „reserviert bis“ (30 Tage)', async () => {
    await tippen(pP, W1);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
    await pP.getByTestId('reservierung-reservieren').click();
    await pP.getByTestId('reservierung-aktuell').waitFor();
    assert.equal(await pP.getByTestId('reservierung-name').innerText(), '@' + W1);
    assert.match(await pP.getByTestId('reservierung-reservieren').innerText(), /freien Namen eingeben/, 'nach Reservieren nicht nochmals anbieten');
    // Oben steht danach nicht mehr „ist frei“.
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /für dich reserviert/ }).waitFor({ timeout: 8000 });
    const bis = new Date(Date.now() + 30 * 864e5);
    const z = (n) => String(n).padStart(2, '0');
    assert.match(await pP.getByTestId('reservierung-bis').innerText(), new RegExp(`${z(bis.getDate())}\\.${z(bis.getMonth() + 1)}\\.${bis.getFullYear()}`));
    await bild(pP, '02-p-reserviert');
  });

  await pruefe('UI P (Plus): Kontingent „1 von 8“, zweite Reservierung erscheint in der Liste', async () => {
    assert.match(await pP.getByTestId('reservierung-kontingent').innerText(), /Plus: 1 von 8/);
    await tippen(pP, W1 + 'z');
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
    await pP.getByTestId('reservierung-reservieren').click();
    await pP.getByTestId('reservierung-kontingent').filter({ hasText: /2 von 8/ }).waitFor();
    assert.equal(await pP.getByTestId('reservierung-aktuell').count(), 2);
    assert.match(await pP.getByTestId('reservierung-reservieren').innerText(), /freien Namen eingeben/, 'eigener reservierter Name nicht erneut reservierbar');
    await bild(pP, '02b-p-plus-zwei');
    await pP.getByTestId('reservierung-aktuell').filter({ hasText: '@' + W1 + 'z' }).getByTestId('reservierung-freigeben').click();
    await pP.getByTestId('reservierung-kontingent').filter({ hasText: /1 von 8/ }).waitFor();
    assert.equal(await pP.getByTestId('reservierung-name').innerText(), '@' + W1);
  });

  await pruefe('UI P: eigener reservierter Name zeigt „für dich reserviert“', async () => {
    await tippen(pP, W1 + 'x');
    await tippen(pP, W1);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /für dich reserviert/ }).waitFor({ timeout: 8000 });
  });

  await pruefe('UI P: nach erneuter Anmeldung (neue Sitzung) noch sichtbar', async () => {
    const neu = await seite(browser, k.pruef, PRUEFKONTO_PASS, fehler);
    await benutzernameOeffnen(neu);
    await neu.getByTestId('reservierung-aktuell').waitFor();
    assert.equal(await neu.getByTestId('reservierung-name').innerText(), '@' + W1);
    await bild(neu, '03-p-neue-sitzung');
    await neu.context().close();
  });

  await pruefe('UI T ohne Plus: „Preis folgt“, Knopf aus, auch bei freiem Namen', async () => {
    plusSetzen(k.partnerId, false);
    try {
      await benutzernameOeffnen(pT);
      await tippen(pT, W1 + 'q');
      await pT.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
      await pT.getByTestId('reservierung-kontingent').filter({ hasText: /Preis steht noch nicht fest/ }).waitFor();
      assert.match(await pT.getByTestId('reservierung-reservieren').innerText(), /Preis folgt/);
      await pT.getByTestId('reservierung-reservieren').click({ force: true });
      await pT.waitForTimeout(800);
      assert.equal((await rpc(T, 'meine_handle_reservierungen')).reservierungen.length, 0);
      await bild(pT, '04a-t-ohne-plus-preis-folgt');
    } finally {
      plusSetzen(k.partnerId, true);
    }
    await appWechsel(pT);
    await pT.getByTestId('reservierung-kontingent').filter({ hasText: /Plus: 0 von 8/ }).waitFor();
  });

  await pruefe('UI T: reservierter Name → „reserviert“, Reservieren aus', async () => {
    await tippen(pT, W1);
    await pT.getByTestId('profilseite-namensstand').filter({ hasText: /reserviert/ }).waitFor({ timeout: 8000 });
    assert.match(await pT.getByTestId('reservierung-reservieren').innerText(), /freien Namen eingeben/);
    await bild(pT, '04-t-sieht-reserviert');
  });

  await pruefe('UI T: Fertig mit reserviertem Namen → Fehler auf der Seite, Name bleibt', async () => {
    await pT.getByTestId('profilseite-fertig').click();
    await pT.getByTestId('profilseite-fehler').waitFor();
    assert.match(await pT.getByTestId('profilseite-fehler').innerText(), /reserviert/);
    assert.equal(await pT.getByText('Dieser Benutzername ist reserviert.', { exact: true }).count(), 1, 'Meldung nur einmal');
    const { data } = await T.from('profiles').select('handle').eq('id', k.partnerId).single();
    assert.equal(data.handle, k.partnerHandle);
    await bild(pT, '05-t-fertig-abgelehnt');
  });

  await pruefe('UI P: Freigeben → Name sofort frei', async () => {
    await pP.getByTestId('reservierung-freigeben').click();
    await pP.getByTestId('reservierung-meldung').waitFor();
    assert.match(await pP.getByTestId('reservierung-meldung').innerText(), /freigegeben/);
    assert.equal(await rpc(P, 'meine_handle_reservierung'), null);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
    assert.match(await pP.getByTestId('reservierung-reservieren').innerText(), /reservieren$/, 'nach Freigabe wieder reservierbar');
    await bild(pP, '06-p-freigegeben');
  });

  await pruefe('UI T: nach Freigabe frei → T reserviert selbst', async () => {
    await tippen(pT, W1 + 'x');
    await tippen(pT, W1);
    await pT.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
    await pT.getByTestId('reservierung-reservieren').click();
    await pT.getByTestId('reservierung-aktuell').waitFor();
    await bild(pT, '07-t-reserviert');
  });

  await pruefe('UI P: jetzt fremd reserviert → Reservieren-Versuch zeigt Meldung', async () => {
    await tippen(pP, W1 + 'x');
    await tippen(pP, W1);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /reserviert/ }).waitFor({ timeout: 8000 });
  });

  await pruefe('UI T: Jetzt übernehmen → Benutzername gewechselt, Reservierung weg', async () => {
    await pT.getByTestId('reservierung-uebernehmen').click();
    await pT.getByTestId('profilseite').waitFor();
    await pT.waitForTimeout(1500);
    const { data } = await T.from('profiles').select('handle').eq('id', k.partnerId).single();
    assert.equal(data.handle, '@' + W1);
    assert.equal(await rpc(T, 'meine_handle_reservierung'), null);
    assert.match(await pT.getByTestId('profilseite-benutzername').innerText(), new RegExp(W1));
    await bild(pT, '08-t-uebernommen');
    await handleSetzen(T, k.partnerHandle);
  });

  await pruefe('7.3 Ablauf: nach Ablauf erneut reservierbar, Anzeige ohne Neueingabe (UI P)', async () => {
    const W2 = W1 + 'b';
    const r = await rpc(T, 'handle_reservieren', { eingabe: W2 });
    assert.ok(r.ok);
    await tippen(pP, W2);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /reserviert/ }).waitFor({ timeout: 8000 });
    lokalSql(`update public.handle_reservierungen set gilt_bis=now()-interval '1 second' where name='${W2}'`);
    // R3/2: ohne Neueingabe — Rückkehr in die App (AppState) prüft den Namen neu.
    await appWechsel(pP);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /ist frei/ }).waitFor({ timeout: 8000 });
    await pP.getByTestId('reservierung-reservieren').click();
    await pP.getByTestId('reservierung-aktuell').waitFor();
    assert.equal(await pP.getByTestId('reservierung-name').innerText(), '@' + W2);
    assert.equal(await rpc(T, 'meine_handle_reservierung'), null);
    await pP.getByTestId('profilseite-namensstand').filter({ hasText: /für dich reserviert/ }).waitFor({ timeout: 8000 });
    await bild(pP, '09-p-nach-ablauf-reserviert');
  });

  await pruefe('UI P: Jetzt übernehmen (eigener Wechsel), dann zurück', async () => {
    await pP.getByTestId('reservierung-uebernehmen').click();
    await pP.getByTestId('profilseite').waitFor();
    await pP.waitForTimeout(1500);
    const { data } = await P.from('profiles').select('handle').eq('id', k.pruefId).single();
    assert.equal(data.handle, '@' + W1 + 'b');
    await handleSetzen(P, k.pruefHandle);
  });

  await pruefe('Registrierung: reservierter Wunschname wird gemeldet', async () => {
    const W3 = W1 + 'r';
    assert.ok((await rpc(P, 'handle_reservieren', { eingabe: W3 })).ok);
    const reg = await seite(browser, null, null, fehler);
    await reg.getByText('Noch kein Konto? Registrieren').click().catch(async () => {
      await reg.getByText('E-Mail', { exact: true }).click();
      await reg.getByText('Noch kein Konto? Registrieren').click();
    });
    const feld = reg.locator('input[placeholder*="enutzername"]').first();
    await feld.waitFor();
    await feld.fill(W3);
    await reg.getByText('Dieser Benutzername ist reserviert.').waitFor({ timeout: 10000 });
    await bild(reg, '10-registrierung-reserviert');
    await reg.context().close();
    await rpc(P, 'handle_reservierung_freigeben', { erwartet: W3, reservierung: (await rpc(P, 'meine_handle_reservierung'))?.id ?? null });
  });

  await pruefe('Keine Seitenfehler', async () => {
    assert.deepEqual(fehler, []);
  });
}

// App verlassen und zurückkehren (react-native-web: AppState folgt visibilitychange).
async function appWechsel(page) {
  for (const zustand of ['hidden', 'visible']) {
    await page.evaluate((z) => {
      Object.defineProperty(document, 'visibilityState', { value: z, configurable: true });
      Object.defineProperty(document, 'hidden', { value: z === 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, zustand);
    await page.waitForTimeout(300);
  }
}

async function alleFreigeben(c) {
  const m = await rpc(c, 'meine_handle_reservierungen');
  for (const r of m?.reservierungen || []) await rpc(c, 'handle_reservierung_freigeben', { erwartet: r.handle, reservierung: r.id });
}

// All Media Plus für ein eigenes Testkonto setzen/entfernen (nur lokale Supabase).
function plusSetzen(id, an) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Konto-ID ungültig');
  lokalSql(an
    ? `insert into public.plus_mitgliedschaften(user_id,quelle) values('${id}','prueflauf') on conflict (user_id) do update set gilt_bis=null`
    : `delete from public.plus_mitgliedschaften where user_id='${id}'`);
}

function lokalWert(befehl) {
  const { execFileSync } = require('node:child_process');
  const name = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
  return execFileSync('docker', ['exec', name, 'psql', '-U', 'postgres', '-tAqc', befehl]).toString().trim();
}

function lokalSql(befehl) {
  const { execFileSync } = require('node:child_process');
  const name = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
  execFileSync('docker', ['exec', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', befehl]);
}

async function main() {
  const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  if (!/127\.0\.0\.1|localhost/.test(url)) throw Error('Nur gegen lokale Supabase (pruefen-lokal.sh): Plus wird per SQL gesetzt');
  const P = await db(k.pruef, PRUEFKONTO_PASS);
  const T = await db(k.partner, TESTKONTO_PASS);
  let browser;
  plusSetzen(k.pruefId, true);
  plusSetzen(k.partnerId, true);
  try {
    await teilA(P, T);
    if (!NUR_DB) {
      const { chromium } = require('playwright-core');
      browser = await chromium.launch();
      await teilB(browser, P, T);
    }
  } finally {
    // Aufräumen: Reservierungen frei, Namen zurück.
    await alleFreigeben(P).catch(() => {});
    await alleFreigeben(T).catch(() => {});
    try { plusSetzen(k.pruefId, false); plusSetzen(k.partnerId, false); } catch (e) { console.error('Aufräumen Plus', e.message); }
    for (const [c, id, h] of [[P, k.pruefId, k.pruefHandle], [T, k.partnerId, k.partnerHandle]]) {
      const { data } = await c.from('profiles').select('handle').eq('id', id).single();
      if (data?.handle !== h) await handleSetzen(c, h).catch((e) => console.error('Aufräumen', e.message));
    }
    if (browser) await browser.close();
  }
  console.log(`\n${pruefungen}/${gesamt} Prüfungen bestanden`);
  if (pruefungen !== gesamt) process.exitCode = 1;
}

main().catch((e) => {
  console.error('FEHL ', e.message);
  console.log(`\n${pruefungen}/${gesamt} Prüfungen bestanden`);
  process.exitCode = 1;
});
