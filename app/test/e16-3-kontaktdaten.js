const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { konten } = require('./_kontenpool');
const pruefkonten = konten();
const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');

const ziel = process.env.ZIEL || 'http://localhost:3000/';
const eintrag = '[data-setting="Anmeldung und Kontaktdaten"][data-abschnitt="konto"]';
const feld = '#kontaktNummer';

async function anmelden(browser, email, passwort) {
  const seite = await browser.newPage({ viewport: { width: 430, height: 900 } });
  await seite.goto(ziel);
  const antwort = await seite.evaluate(([kennung, geheim]) =>
    window.Anmeldung.anmelden(kennung, geheim), [email, passwort]);
  assert.ok(antwort.ok, 'Prüfkonto konnte sich nicht anmelden');
  await seite.reload();
  await seite.waitForFunction(() => window.Anmeldung?.nutzer?.()?.id);
  return seite;
}

async function oeffnen(seite) {
  await seite.evaluate(() => zuDenEinstellungen('konto'));
  await seite.locator(eintrag).click();
  await seite.locator(feld).waitFor();
}

const gespeicherteNummer = (seite) =>
  seite.evaluate(() => fetch('/api/eigene/kontaktdaten').then((antwort) => antwort.json()));
const setzen = (seite, nummer) => seite.evaluate((wert) => api('/api/eigene/telefon', { nummer: wert }), nummer);

async function absenden(seite, nummer) {
  await seite.fill(feld, nummer);
  await seite.locator('#kontaktForm button').click();
}

async function main() {
  const browser = await chromium.launch();
  let anzahl = 0;
  const pruefe = (wahr, beschreibung) => {
    assert.ok(wahr, beschreibung);
    console.log('PASS', beschreibung);
    anzahl++;
  };
  try {
    const erste = await anmelden(browser, pruefkonten.pruef, PRUEFKONTO_PASS);
    const zweite = await anmelden(browser, pruefkonten.partner, TESTKONTO_PASS);
    const alt = await gespeicherteNummer(erste);
    const partner = await gespeicherteNummer(zweite);
    assert.ok(alt.ok && alt.nummer && partner.ok && partner.nummer, 'Beide Prüfprofile brauchen eine vorhandene Nummer zur Wiederherstellung.');
    const neu = alt.nummer.includes(' ') ? alt.nummer.replace(/\s/g, '') : alt.nummer.replace(/(.{3})/, '$1 ');
    assert.notEqual(alt.nummer, neu, 'Prüfnummer hat bereits die Zielform');
    const unbestaetigt = '+49 1550 00009' + pruefkonten.platz + '2';
    try {
      await oeffnen(erste);
      pruefe((await erste.locator('.kontaktdaten__stand').innerText()).includes(alt.nummer), 'eigene Nummer im Blatt');
      await absenden(erste, '12');
      await erste.locator('#kontaktFehler').waitFor();
      pruefe(/zu kurz/i.test(await erste.locator('#kontaktFehler').innerText()), 'ungültige Eingabe erklärt');
      await absenden(erste, unbestaetigt);
      await erste.waitForFunction(() => /zuerst per SMS/.test(document.querySelector('#kontaktFehler')?.textContent));
      pruefe(await erste.locator(feld).isVisible(), 'Neue Nummer braucht einen Besitznachweis');
      await absenden(erste, partner.nummer);
      await erste.waitForFunction(() => /zuerst per SMS/.test(document.querySelector('#kontaktFehler')?.textContent));
      pruefe((await gespeicherteNummer(erste)).nummer === alt.nummer, 'fremde Nummer bleibt ohne Besitznachweis abgelehnt');
      await absenden(erste, neu);
      await erste.locator(feld).waitFor({ state: 'detached' });
      await erste.reload();
      await oeffnen(erste);
      pruefe((await erste.locator('.kontaktdaten__stand').innerText()).includes(neu), 'gleiche Nummer anders formatiert nach Neuladen im Blatt');
      pruefe((await gespeicherteNummer(zweite)).nummer === partner.nummer, 'Partnerkonto behält seine Nummer');
    } finally {
      const stand = await gespeicherteNummer(erste);
      assert.ok(stand.ok, 'Prüfstand konnte beim Aufräumen nicht gelesen werden');
      if (stand.nummer === neu) assert.ok((await setzen(erste, alt.nummer)).ok, 'Prüfnummer konnte nicht wiederhergestellt werden');
      pruefe((await gespeicherteNummer(erste)).nummer === alt.nummer, 'ursprüngliche Nummer wiederhergestellt');
    }
  } finally {
    console.log(`${anzahl}/7`);
    await browser.close();
  }
}

main().catch((fehler) => { console.error(fehler.message); process.exitCode = 1; });
