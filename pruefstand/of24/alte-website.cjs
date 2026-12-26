// Alte Website (ohne ALL_MEDIA_EXPO_WEB): Blatt „Lizenzhinweise“ ohne Anmeldung aufgerufen. BASIS=…
const { chromium } = require('../../app/node_modules/playwright-core'); const path = require('node:path');
(async () => { const b = await chromium.launch(), s = await b.newPage({ viewport: { width: 390, height: 844 } }); const f = []; s.on('pageerror', (e) => f.push(e.message)); s.on('console', (m) => /Content Security/.test(m.text()) && f.push(m.text()));
  await s.goto(process.env.BASIS, { waitUntil: 'domcontentloaded' }); await s.waitForTimeout(1500);
  const vorher = await s.evaluate(() => typeof window.Lizenzen); await s.evaluate(() => openRechtstext('lizenzen')); // eslint-disable-line no-undef
  await s.locator('.lizenz').first().waitFor(); const n = await s.locator('.lizenz').count(); const m = s.locator('.lizenz').filter({ hasText: 'mediabunny' }).first(); await m.locator('summary').click(); await m.scrollIntoViewIfNeeded();
  const ok = [vorher === 'undefined', n === require('../../gemeinsam/lizenzen').liste().length, /Mozilla Public/.test(await m.innerText()), /tree\/v/.test(await m.locator('a').getAttribute('href')), !f.length];
  await s.screenshot({ path: path.join(__dirname, 'alte-website.png') }); console.log('ALT', ok.filter(Boolean).length + ' von ' + ok.length, ok.join(), f.join('|').slice(0, 300)); await b.close(); process.exit(ok.every(Boolean) ? 0 : 1); })().catch((e) => { console.log('FEHL', e.message); process.exit(1); });
