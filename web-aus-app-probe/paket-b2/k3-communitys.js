// Punkt 3a: Communitys-Tab im Browser – Vorschläge ohne Frage-Karte „Kontakte finden".
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByText('Communitys', { exact: true }).last().click(); await p.waitForTimeout(6000);
  await p.screenshot({ path: BILDER + '/30-communitys-ohne-frage.png' });
  console.log('Frage-Karte:', await p.getByTestId('vorschlag-kontakte-frage').count(), '| Vorschläge-Abschnitt:', await p.getByTestId('vorschlaege-communitys').count());
});
