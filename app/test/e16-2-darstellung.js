/*
 * E16-2: echte Website-Bedienung mit serverseitig gespeicherter Attrappe.
 * BASE=http://127.0.0.1:3300 BILDER=/tmp/belege node test/e16-2-darstellung.js
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { attrappe, bestand } = require('./_attrappe');

const BASE = process.env.BASE || process.env.ZIEL || 'http://localhost:3300';
const BILDER = process.env.BILDER;

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 }, colorScheme: 'light' });
    const fehler = [];
    page.on('pageerror', (error) => fehler.push(error.message));
    const daten = { theme: 'light', schriftgroesse: 'Klein' };
    let sperren = null;
    const schreiben = (key) => (request) => {
      if (sperren === key) return { error: 'Schreiben abgelehnt' };
      daten[key] = request.postDataJSON().wert;
      return { ok: true };
    };
    await attrappe(page, bestand(), {
      '/api/einstellungen': () => ({ einstellungen: daten }),
      '/api/einstellungen/theme': schreiben('theme'),
      '/api/einstellungen/schriftgroesse': schreiben('schriftgroesse'),
      '/api/einstellungen/farbfilter': schreiben('farbfilter'),
      '/api/gelikt': [],
    });
    const poll = async (check) => {
      const ende = Date.now() + 5000;
      while (Date.now() < ende) {
        if (await check()) return;
        await page.waitForTimeout(30);
      }
      assert.fail('Erwarteter Zustand nach 5 Sekunden nicht erreicht');
    };
    let gut = 0;
    const pruefe = (name, ok) => { assert.ok(ok, name); console.log('OK   ' + name); gut++; };
    const bild = async (name) => {
      if (!BILDER) return;
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(BILDER, name + '.png') });
    };
    const font = (selector) => page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const theme = () => page.locator('html').getAttribute('data-theme');
    const jump = page.locator('[data-settingsnur=darstellung]');
    const toggle = page.getByRole('switch', { name: 'Dunkles Design' });
    const schrift = page.locator('[data-setting="Schriftgröße"]');
    const regler = page.locator('#schriftstufe');
    const oeffneDarstellung = async () => {
      await page.locator('[data-area=settings]').click();
      await page.evaluate(() => { window.e16AlteListe = document.querySelector('#settingsScroll'); });
      await jump.click();
      await page.locator('#settingsNurBack').waitFor();
      await toggle.waitFor();
    };

    await page.goto(BASE);
    const messenger = '[data-area=messenger]';
    await page.locator(messenger).waitFor();
    const vorher = await font(messenger);
    await oeffneDarstellung();
    pruefe('Darstellung enthält Dunkelmodus, Schriftgröße und Farbfilter', await schrift.getAttribute('data-abschnitt') === 'darstellung' &&
      await page.locator('[data-setting=Farbfilter]').getAttribute('data-abschnitt') === 'darstellung' &&
      await page.locator('[data-settingsnur=farbfilter]').count() === 0);
    pruefe('Bisherige Schriftstufe Klein wird angezeigt', (await schrift.innerText()).includes('Klein'));
    await page.evaluate(() => window.e16AlteListe.dispatchEvent(new Event('scroll')));
    pruefe('Scroll-Ereignis der alten Liste ändert den Unterseitentitel nicht', await page.locator('#einstThema').textContent() === 'Darstellung');

    await toggle.scrollIntoViewIfNeeded();
    const zustand = () => page.locator('#settingsScroll').evaluate((el) => ({ oben: el.scrollTop, titel: document.querySelector('#einstThema').textContent }));
    const vor = await zustand();
    await toggle.click();
    await poll(() => daten.theme === 'dark');
    pruefe('Schalter ändert das tatsächliche Farbschema', await theme() === 'dark' && await toggle.getAttribute('aria-checked') === 'true');
    pruefe('Ansicht und Scrollposition bleiben beim Umschalten erhalten', JSON.stringify(await zustand()) === JSON.stringify(vor));
    await page.reload();
    await oeffneDarstellung();
    pruefe('Dunkelmodus nach neuem Laden weiterhin an', await theme() === 'dark');

    sperren = 'theme';
    await toggle.click();
    await poll(async () => (await theme()) === 'dark');
    pruefe('Abgelehnter Theme-Wechsel setzt Anzeige und Schalter zurück', await toggle.getAttribute('aria-checked') === 'true');
    sperren = null;
    await page.locator('#toast').waitFor({ state: 'hidden' });

    await schrift.click();
    const vorschau = '.schriftgroesse__vorschau p';
    const klein = await font(vorschau);
    await regler.focus();
    await regler.press('End');
    await poll(() => daten.schriftgroesse === 'Sehr groß');
    pruefe('Regler setzt Sehr groß und Vorschau wächst', await regler.getAttribute('aria-valuetext') === 'Sehr groß' && (await font(vorschau)) > klein);
    pruefe('Vorschau bleibt auf 320 px horizontal innerhalb des Blatts', await page.locator('.schriftgroesse').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await bild('web-schrift-sehr-gross-dunkel');
    await page.keyboard.press('Escape');
    await page.locator(messenger).click();
    pruefe('Schriftgröße ändert sichtbaren Text außerhalb der Einstellungen', (await font(messenger)) > vorher);

    await page.reload();
    await oeffneDarstellung();
    pruefe('Schriftstufe Sehr groß nach neuem Laden erhalten', (await schrift.innerText()).includes('Sehr groß'));
    await schrift.click();
    await regler.focus();
    await regler.press('Home');
    await poll(() => daten.schriftgroesse === 'Sehr klein');
    pruefe('Unteres Ende der Skala zeigt Sehr klein', await regler.getAttribute('aria-valuetext') === 'Sehr klein');
    await page.keyboard.press('Escape');

    await page.locator('[data-setting=Farbfilter]').click();
    pruefe('Farbfilter lässt sich aus Darstellung öffnen und zeigt die Farbvorschau', await page.locator('.farbfilter__vorschau').isVisible());
    await page.getByRole('switch', { name: 'Farbfilter' }).click();
    await poll(() => daten.farbfilter === 'an');
    pruefe('Farbfilter wirkt tatsächlich als globale Graustufenmatrix', await page.locator('html').getAttribute('data-farbfilter') === 'matrix');
    await bild('web-farbfilter-vorschau');
    const vergleichen = page.locator('[data-ff-vergleich]');
    await vergleichen.evaluate((el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    pruefe('Gedrückter Vergleich zeigt die Originalfarben', await page.locator('html').getAttribute('data-farbfilter') === null);
    await vergleichen.evaluate((el) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
    pruefe('Losgelassener Vergleich stellt den Filter wieder her', await page.locator('html').getAttribute('data-farbfilter') === 'matrix');
    pruefe('Oberthema im Farbfilterblatt bleibt mindestens 10 px groß', await font('[data-testid=blatt-oberthema]') >= 10);
    await page.keyboard.press('Escape');
    await page.locator('#settingsNurBack').click();
    await schrift.click();
    await page.locator('#settingsScroll').evaluate((el) => { el.dataset.e16Beleg = 'derselbe'; });
    await page.keyboard.press('Escape');
    pruefe('Schließen des Schriftblatts erhält die gescrollte Einstellungsliste', await page.locator('#settingsScroll').evaluate(
      (el) => el.dataset.e16Beleg === 'derselbe' && el.scrollTop > 0,
    ));
    pruefe('Kleine Tab-Beschriftung bleibt mindestens 10 px groß', await font('.navbtn__label') >= 10);
    const scrollVorNachladen = await page.locator('#settingsScroll').evaluate((el) => el.scrollTop);
    await page.evaluate(() => renderSettings());
    pruefe('Neuaufbau durch eine verspätete Antwort behält den Listenstand', await page.locator('#settingsScroll').evaluate(
      (el, vorher) => el.scrollTop === vorher,
      scrollVorNachladen,
    ));
    await page.route('**/api/einstellungen', (route) => route.fulfill({ status: 503 }));
    await page.reload();
    await page.locator(messenger).waitFor();
    pruefe('Gespeicherte Schrift gilt auch ohne Antwort vom Einstellungsserver', await font('html') === 13.6);
    await page.unroute('**/api/einstellungen');
    await page.route('**/api/einstellungen', (route) => route.fulfill({ json: { einstellungen: { ...daten, theme: 'dark' } } }));
    await oeffneDarstellung();
    let schreibenFreigeben;
    const warteAufFreigabe = new Promise((resolve) => { schreibenFreigeben = resolve; });
    await page.route('**/api/einstellungen/theme', async (route) => {
      await warteAufFreigabe;
      return route.fulfill({ json: schreiben('theme')(route.request()) });
    });
    const schreibanfrage = page.waitForRequest('**/api/einstellungen/theme');
    await toggle.click();
    await schreibanfrage;
    await page.evaluate(async () => {
      await einstellungenHolen();
      darstellungAnwenden();
    });
    pruefe('Alter Kontostand überschreibt das laufende Theme-Speichern nicht', await theme() === 'light');
    pruefe('Der Gerätespeicher enthält bis zur Antwort die bestätigte Auswahl', await page.evaluate(() =>
      JSON.parse(localStorage.getItem('am-einstellungen')).theme === 'dark' && localStorage.getItem('am-theme') === 'dark'));

    schreibenFreigeben();
    await poll(() => daten.theme === 'light');
    pruefe('Die bestätigte Theme-Wahl bleibt angewendet', await theme() === 'light' && await toggle.getAttribute('aria-checked') === 'false');
    pruefe('Keine Fehler im Browser', fehler.length === 0);
    console.log(`\n${gut}/${gut} bestanden`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
