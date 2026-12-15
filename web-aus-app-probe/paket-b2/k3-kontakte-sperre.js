// Punkt 3: Kontakte und Bildschirmsperre im Browser wie auf der alten Website.
// Setzt am eigenen Prüfkonto (@prueflauf) kurz bildschirmsperre='an' und löscht die Zeile danach wieder.
const { mit, BILDER, WT } = require('./cdp');
const { frage } = require(WT + '/app/test/_aufraeumen');
const ICH = '62616c1d-82e2-4ee4-aab9-950e40e438a4';
const zeilen = () => frage(`select schluessel, wert from public.user_settings where user_id='${ICH}' and schluessel in ('bildschirmsperre','kontakteAbgleich')`);
mit(async (p) => {
  p.setDefaultTimeout(15000);
  const meldungen = async () => (await p.innerText('body')).match(/(Kontakte abgleichen geht nur in der App[^\n]*|Die Bildschirmsperre stellst du in der App ein[^\n]*)/g) || [];
  // a) Friend-Map: keine Frage-Karte „Kontakte finden"
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.mouse.click(117, 32); await p.waitForTimeout(5000);
  for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(600); }
  await p.screenshot({ path: BILDER + '/30-vorschlaege-ohne-frage.png' });
  console.log('a) Frage-Karte da:', await p.getByTestId('vorschlag-kontakte-frage').count(), '| Vorschläge-Abschnitt:', await p.locator('[data-testid^="vorschlaege-"]').count());
  // b) Kontakte-Schalter
  await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
  await p.getByRole('switch', { name: /Kontakte abgleichen/ }).first().click().catch(async () => { await p.getByLabel(/Kontakte abgleichen/).first().click(); });
  await p.waitForTimeout(2000);
  await p.screenshot({ path: BILDER + '/31-kontakte-schalter.png' });
  console.log('b) Meldung:', JSON.stringify(await meldungen()), '| DB:', JSON.stringify(await zeilen()));
  // c) Konto meldet Bildschirmsperre an → Browser sperrt trotzdem nicht
  await frage(`insert into public.user_settings (user_id, schluessel, wert) values ('${ICH}', 'bildschirmsperre', 'an') on conflict (user_id, schluessel) do update set wert = excluded.wert`);
  try {
    await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000);
    await p.screenshot({ path: BILDER + '/32-sperre-an-nicht-gesperrt.png' });
    console.log('c) gesperrt:', await p.getByTestId('bildschirmsperre').count() + await p.getByText('All Media ist gesperrt').count(), '| Chatliste sichtbar:', await p.getByPlaceholder(/Suche hier nach deinen Chats/).count());
    await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
    await p.getByRole('switch', { name: /Bildschirmsperre/ }).first().click().catch(async () => { await p.getByLabel(/^Bildschirmsperre/).first().click(); });
    await p.waitForTimeout(2000);
    await p.screenshot({ path: BILDER + '/33-sperre-schalter.png' });
    console.log('c) Meldung:', JSON.stringify(await meldungen()), '| DB:', JSON.stringify(await zeilen()));
  } finally {
    await frage(`delete from public.user_settings where user_id='${ICH}' and schluessel='bildschirmsperre'`);
    console.log('aufgeräumt, DB:', JSON.stringify(await zeilen()));
  }
});
