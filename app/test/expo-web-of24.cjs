#!/usr/bin/env node
/**
 * Abnahme OF Allein 24: Lizenzhinweise in den Einstellungen, vor der Anmeldung und ohne Konto.
 *   npm run test:expo-web-of24   (GROESSE=handy|desktop)
 */
const A = require('./expo-web-adapter.cjs');
const { id, BASIS, pruefe, warteAuf } = A;
const L = require('../../gemeinsam/lizenzen');
const m = L.liste().find((l) => l.name === 'mediabunny');
const sichtbar = (l) => l.isVisible().catch(() => false);

/** Blatt offen: bis mediabunny rollen, aufklappen, Text und Link prüfen, letzter Eintrag erreichbar. */
async function blatt(s, wo, g) {
  await id(s, 'rechtstext-lizenzen').waitFor();
  pruefe(`${wo}: Einleitung steht da`, await sichtbar(s.getByText(L.EINLEITUNG).last()));
  await A.bilder(`of24-liste-${wo}-${g}`);
  const liste = id(s, 'rechtstext-lizenzen');
  const rolle = async (name) => { for (let i = 0; i < 60; i++) { if (await id(s, name).count()) { await id(s, name).scrollIntoViewIfNeeded(); return true; } await liste.evaluate((e) => { e.scrollTop += 500; }); await s.waitForTimeout(80); } return false; };
  pruefe(`${wo}: mediabunny steht drin`, await rolle(`lizenz-${m.id}`));
  await id(s, `lizenz-${m.id}`).click();
  pruefe(`${wo}: Lizenztext der MPL-2.0 zu lesen`, !!(await warteAuf(async () => /Mozilla Public License/.test(await id(s, 'lizenz-text').innerText().catch(() => '')))));
  await A.bilder(`of24-mediabunny-${wo}-${g}`);
  const [neu] = await Promise.all([s.context().waitForEvent('request', { predicate: (r) => r.url().startsWith('https://github.com/'), timeout: 8000 }).catch(() => null), id(s, 'lizenz-quelltext').click()]);
  pruefe(`${wo}: Link öffnet den Quelltext genau dieser Fassung`, neu?.url() === m.url, neu?.url());
  await id(s, `lizenz-${m.id}`).click(); pruefe(`${wo}: lässt sich wieder zuklappen`, !!(await warteAuf(async () => !(await sichtbar(id(s, 'lizenz-text'))))));
  const ende = L.liste().at(-1); pruefe(`${wo}: letzter Eintrag erreichbar`, await rolle(`lizenz-${ende.id}`), ende.id);
}

A.laufen({
  async einstellungen(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    await s.goto(`${BASIS}/?bereich=settings`); await id(s, 'einstellungen-konto').waitFor({ timeout: 20000 });
    const zeile = s.locator('[data-testid^="einstellung-"][data-testid$="-Lizenzhinweise"]').last();
    await zeile.scrollIntoViewIfNeeded(); await zeile.click(); await blatt(s, 'Einstellungen', g);
    return ctx;
  },
  async anmeldung(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await s.goto(BASIS);
    await id(s, 'anmelden-weg-email').click(); await id(s, 'recht-alle').click(); await s.getByText('Lizenzhinweise', { exact: true }).filter({ visible: true }).last().click();
    await blatt(s, 'Anmeldung', g); return ctx;
  },
  async seite(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await s.goto(`${BASIS}/recht`);
    await s.locator('main a, p a').filter({ hasText: 'Lizenzhinweise' }).click();
    pruefe('/recht/lizenzen: alle Einträge ohne Konto', (await s.locator('details').count()) === L.liste().length);
    const d = s.locator('details').filter({ hasText: 'mediabunny' }).first(); await d.locator('summary').click();
    pruefe('/recht/lizenzen: Text und Link', /Mozilla Public License/.test(await d.innerText()) && (await d.locator('a').getAttribute('href')) === m.url);
    pruefe('Seite nicht breiter als das Fenster', await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await A.bilder(`of24-seite-${g}`); return ctx;
  },
});
