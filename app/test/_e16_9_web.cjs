const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { frage } = require('./_aufraeumen');
const { konten } = require('./_kontenpool');
const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');
const { seiteAnmelden } = require('./_anmelden');
const { medienEgressSchuetzen } = require('./_medien_egressschutz');

const basis = process.env.BASE_URL || 'http://127.0.0.1:3099';
const bilder = process.env.E16_9_BILDER || '/tmp/e16-9-web';
const chat = randomUUID();
const name = 'E16-9 Prüfchat';
let anzahl = 0;

async function pruefe(titel, lauf) {
  await lauf();
  console.log(`  OK ${++anzahl} · ${titel}`);
}

async function start() {
  const { pruefId, partnerId, pruef, partner } = konten();
  const prueftext = 'Prüfnachricht aus der Sicherung ✓';
  mkdirSync(bilder, { recursive: true });
  const browser = await chromium.launch();
  try {
    await frage(`
      insert into public.chats(id, name, is_group, bereich, created_by, anfrage_zustand)
        values ('${chat}', '${name}', true, 'messenger', '${pruefId}', 'angenommen');
      insert into public.chat_members(chat_id, user_id)
        values ('${chat}', '${pruefId}'), ('${chat}', '${partnerId}') on conflict do nothing;
      insert into public.messages(chat_id, sender_id, text)
        values ('${chat}', '${partnerId}', '${prueftext}');
      select 1 as ok;
    `);
    const page = await browser.newPage({ viewport: { width: 430, height: 900 }, serviceWorkers: 'block' });
    await medienEgressSchuetzen(page);
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => console.error(`Browserfehler: ${e.message}`));
    await page.goto(basis);
    await page.waitForFunction(() => !!window.Anmeldung);
    const anmeldung = await seiteAnmelden(page, pruef, PRUEFKONTO_PASS);
    assert.ok(anmeldung.ok, anmeldung.fehler);
    await page.waitForFunction((id) => Anmeldung.nutzer()?.id === id, pruefId);
    await page.evaluate(() => bootstrap());
    await page.waitForFunction(() => state.chats.length);
    const nachEinstellungen = async () => {
      await page.locator('[data-area="settings"]').first().click();
      await page.locator('[data-toggle="lesebestaetigung"]').waitFor();
    };
    const archiv = () => page.getByRole('button', { name: 'Archivierte Chats', exact: true }).click();
    const fotoDialog = () => page.getByRole('button', { name: /Chat-Hintergrund/ }).click();
    const sichern = () => page.getByRole('button', { name: /Chat-Verlauf sichern/ }).click();
    await nachEinstellungen();
    await pruefe('Lesebestätigung mittig zum Zeilentext', async () => {
      const schalter = page.locator('[data-toggle="lesebestaetigung"]');
      const versatz = await schalter.evaluate((b) => {
        const mitte = (box) => box.y + box.height / 2;
        return Math.abs(mitte(b.getBoundingClientRect()) - mitte(b.closest('.item').querySelector('.item__label').getBoundingClientRect()));
      });
      assert.ok(versatz <= 1, `Versatz ${versatz}`);
      await schalter.scrollIntoViewIfNeeded();
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'lesebestaetigung.png') });
    });
    await pruefe('Einstellung für Enter entfernt', async () => {
      assert.equal(await page.getByText('Mit Enter senden', { exact: true }).count(), 0);
    });
    await pruefe('Farbverlauf speichern und Chat öffnen', async () => {
      await fotoDialog();
      await page.locator('[data-chat-motiv]').selectOption('Farbverlauf');
      await page.locator('[data-chat-hintergrund-speichern]').click();
      await page.locator('.chat-hintergrund-form').waitFor({ state: 'detached' });
      await page.locator('[data-area="messenger"]').first().click();
      await page.locator(`[data-chat="${chat}"]`).click();
      await page.locator('#messages[data-hintergrund="Farbverlauf"]').waitFor();
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'farbverlauf.png') });
    });
    await pruefe('Enter sendet tatsächlich im Chat', async () => {
      const eingabe = page.locator('#msgInput');
      await eingabe.fill('E16-9 Entwurf');
      await eingabe.press('Shift+Enter');
      assert.match(await eingabe.inputValue(), /\n$/);
      await eingabe.fill('E16-9 Enter gesendet');
      const gesendet = page.waitForResponse((r) => r.url().endsWith('/api/messages/' + chat) && r.request().method() === 'POST');
      await eingabe.press('Enter');
      const antwort = await (await gesendet).json();
      assert.ok(antwort.id, antwort.error);
      await page.waitForFunction(() => document.querySelector('#messages')?.textContent.includes('E16-9 Enter gesendet'));
      await page.locator('#chatBack').click();
    });
    await pruefe('Foto, Ganzes Foto und 50 Prozent Abdunklung bleiben nach Neuladen wirksam', async () => {
      await nachEinstellungen();
      await fotoDialog();
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgscAAAAASUVORK5CYII=', 'base64');
      await page.locator('[data-chat-foto]').setInputFiles({ name: 'e16-9-probe.png', mimeType: 'image/png', buffer: png });
      await page.locator('.chat-hintergrund-vorschau[data-hintergrund="Foto"]').waitFor();
      await page.locator('[data-chat-zuschnitt]').selectOption('contain');
      await page.locator('[data-chat-abdunkeln]').selectOption('0.5');
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'foto-vorschau.png') });
      await page.locator('[data-chat-hintergrund-speichern]').click();
      await page.locator('.chat-hintergrund-form').waitFor({ state: 'detached' });
      await page.reload();
      await page.waitForFunction(() => state.chats.length);
      await page.locator('[data-area="messenger"]').first().click();
      await page.locator(`[data-chat="${chat}"]`).click();
      await page.locator('#messages[data-hintergrund="Foto"]').waitFor();
      assert.equal(await page.locator('#messages').evaluate((m) => m.style.backgroundSize), '100% 100%, contain');
      assert.match(await page.locator('#messages').evaluate((m) => m.style.backgroundImage), /rgba\(0, 0, 0, 0\.5\)/);
      await page.locator('#chatBack').click();
    });
    await pruefe('Archivieren aus Einstellungen und gespeicherten Chat öffnen', async () => {
      await nachEinstellungen();
      await archiv();
      await page.locator('[data-archiv-auswahl]').click();
      await page.locator(`[data-archiv-chat="${chat}"]`).click();
      await page.locator(`[data-archiv-zurueck="${chat}"]`).waitFor();
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'archiv.png') });
      await page.reload();
      await page.waitForFunction((id) => state.archiviert?.some((c) => c.id === id), chat);
      await nachEinstellungen();
      await archiv();
      await page.locator(`[data-archiv-chat="${chat}"]`).click();
      await page.waitForFunction((text) => document.querySelector('#messages')?.textContent.includes(text), prueftext);
      await page.locator('#chatBack').click();
    });
    await pruefe('Archiv zurückholen aktualisiert nur das eigene Konto', async () => {
      await nachEinstellungen();
      await archiv();
      await page.locator(`[data-archiv-zurueck="${chat}"]`).click();
      await page.locator(`[data-archiv-zurueck="${chat}"]`).waitFor({ state: 'detached' });
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      const stand = await frage(`select count(*)::int as anzahl from public.chat_members where chat_id = '${chat}' and is_archived`);
      assert.equal(stand[0].anzahl, 0);
    });
    await pruefe('Gespeicherte Kontovorgabe und Chat-Ausnahme verändern echte Sendefrist', async () => {
      await page.getByRole('button', { name: /Selbstlöschende Nachrichten/ }).click();
      await page.getByRole('radio', { name: 'Nach 7 Tagen' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.locator('[data-area="messenger"]').first().click();
      await page.locator(`[data-chat="${chat}"]`).click();
      await page.locator('.chathead__body[data-gruppeninfo]').click();
      await page.locator('[data-gi="frist"]').click();
      await page.getByRole('radio', { name: 'Nach 24 Stunden' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page.locator('[data-gi="frist"]').getByText('Nach 24 Stunden').waitFor();
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'frist.png') });
      await page.evaluate((id) => openChat(id), chat);
      await page.locator('#msgInput').fill('E16-9 befristet');
      await page.locator('#msgInput').press('Enter');
      await page.waitForFunction(() => document.querySelector('#messages')?.textContent.includes('E16-9 befristet'));
      const werte = await frage(`select extract(epoch from (selbstloeschung_am - created_at))::int as sekunden
        from public.messages where chat_id = '${chat}' and text = 'E16-9 befristet'`);
      assert.equal(werte[0].sekunden, 86400);
      await page.locator('#chatBack').click();
    });
    await pruefe('Verschlüsselte Datei nach Neuladen wiederherstellen, befristete Nachricht fehlt', async () => {
      await nachEinstellungen();
      await sichern();
      await page.locator('[data-sicherung-auswahl]').click();
      await page.locator(`[data-sicherung-chat="${chat}"]`).click();
      const code = await page.getByLabel('Wiederherstellungsschlüssel').inputValue();
      const dateiFertig = page.waitForEvent('download');
      await page.locator('[data-sicherung-speichern]').click();
      const datei = await dateiFertig;
      const pfad = await datei.path();
      assert.ok(pfad);
      await page.reload();
      await page.waitForFunction(() => state.chats.length);
      await nachEinstellungen();
      await sichern();
      await page.locator('[data-sicherung-import]').click();
      await page.getByLabel('Sicherungsdatei').setInputFiles({ name: 'beleg.amchat', mimeType: 'application/octet-stream',
        buffer: require('node:fs').readFileSync(pfad) });
      await page.getByLabel('Wiederherstellungsschlüssel').fill('falsch');
      await page.getByRole('button', { name: 'Verlauf wiederherstellen' }).click();
      await page.getByRole('status').getByText('Datei oder Wiederherstellungsschlüssel sind ungültig.').waitFor();
      await page.getByLabel('Wiederherstellungsschlüssel').fill(code);
      await page.getByRole('button', { name: 'Verlauf wiederherstellen' }).click();
      await page.getByRole('dialog').getByText(prueftext, { exact: true }).waitFor();
      assert.equal(await page.getByRole('dialog').getByText('E16-9 befristet', { exact: true }).count(), 0);
      await page.screenshot({ animations: 'disabled', path: join(bilder, 'wiederhergestellt.png') });
    });
    await pruefe('Frist entfernt auch eine ältere Nachricht im geöffneten Chat', async () => {
      const ablaufId = randomUUID();
      await frage(`
        begin;
        insert into public.messages(id, chat_id, sender_id, text, created_at)
          values ('${ablaufId}', '${chat}', '${pruefId}', 'Kurze Prüffrist', now() - interval '20 minutes');
        insert into public.messages(chat_id, sender_id, text, created_at)
          select '${chat}', '${partnerId}', 'Jüngere Prüfzeile ' || g, now() - g * interval '1 second'
          from generate_series(1, 35) g;
        set local session_replication_role = replica;
        update public.messages set selbstloeschung_am = now() + interval '25 seconds' where id = '${ablaufId}';
        commit; select 1 as ok;
      `);
      await page.keyboard.press('Escape');
      await page.locator('[data-area="messenger"]').first().click();
      await page.locator(`[data-chat="${chat}"]`).click();
      const zeile = page.locator(`[data-msgid="${ablaufId}"]`);
      await zeile.waitFor({ state: 'attached' });
      await zeile.waitFor({ state: 'detached', timeout: 35000 });
    });
    await pruefe('Kontowechsel übernimmt weder Foto noch Frist, alter Browsercache wird bereinigt', async () => {
      const eigenes = await page.evaluate(() => {
        const werte = einstellungenLaden();
        const gespeichert = JSON.parse(localStorage.getItem('am-einstellungen') || '{}');
        localStorage.setItem('am-einstellungen', JSON.stringify({
          ...gespeichert, chatHintergrund: werte.chatHintergrund, nachrichtenFrist: 'Nach 7 Tagen',
        }));
        return { motiv: ChatHintergrund.normalisieren(werte.chatHintergrund).motiv, fotoImCache: 'chatHintergrund' in gespeichert };
      });
      assert.equal(eigenes.motiv, 'Foto');
      assert.equal(eigenes.fotoImCache, false);
      const wechsel = await seiteAnmelden(page, partner, TESTKONTO_PASS);
      assert.ok(wechsel.ok, wechsel.fehler);
      await page.evaluate(() => bootstrap());
      const stand = await page.evaluate(() => ({
        konto: Anmeldung.nutzer()?.id,
        motiv: ChatHintergrund.normalisieren(einstellungenLaden().chatHintergrund).motiv,
        frist: Nachrichtenfrist.anzeigen(einstellungenLaden()),
        cache: Object.keys(JSON.parse(localStorage.getItem('am-einstellungen') || '{}'))
          .filter((k) => /chatHintergrund|nachrichtenFrist|kanalFrist/.test(k)),
      }));
      assert.equal(stand.konto, partnerId);
      assert.equal(stand.motiv, 'System');
      assert.equal(stand.frist, 'Aus');
      assert.deepEqual(stand.cache, []);
    });
    await pruefe('Touch-Tastatur fügt einen Umbruch ein, Senden bleibt eine eigene Aktion', async () => {
      const touch = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 430, height: 900 } });
      try {
        const mobil = await touch.newPage();
        await medienEgressSchuetzen(mobil);
        await mobil.goto(basis);
        await mobil.waitForFunction(() => !!window.Anmeldung);
        const anmeldung = await seiteAnmelden(mobil, partner, TESTKONTO_PASS);
        assert.ok(anmeldung.ok, anmeldung.fehler);
        await mobil.evaluate(() => bootstrap());
        await mobil.locator('[data-area="messenger"]').first().click();
        await mobil.locator(`[data-chat="${chat}"]`).click();
        assert.equal(await mobil.evaluate(() => matchMedia('(pointer: coarse)').matches), true);
        const feld = mobil.locator('#msgInput');
        await feld.fill('Erste Zeile');
        await feld.press('Enter');
        await feld.press('End');
        await feld.pressSequentially('Zweite Zeile');
        assert.equal(await feld.inputValue(), 'Erste Zeile\nZweite Zeile');
        await mobil.locator('#sendBtn').click();
        await mobil.waitForFunction(() => document.querySelector('#messages')?.textContent.includes('Zweite Zeile'));
      } finally {
        await touch.close();
      }
    });
    console.log(`${anzahl} von 12 Prüfungen bestanden · E16-9 Website`);
  } finally {
    await browser.close();
    await frage(`delete from public.chats where id = '${chat}';
      delete from public.user_settings where user_id = '${pruefId}' and schluessel in
      ('nachrichtenFrist', 'nachrichtenFrist:${chat}', 'chatHintergrund');
      select 1 as fertig;`);
  }
}

start().catch((e) => { console.error(e.stack); process.exitCode = 1; });
