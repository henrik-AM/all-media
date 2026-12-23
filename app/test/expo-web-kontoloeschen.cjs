#!/usr/bin/env node
/**
 * Konto löschen auf der Expo-Website, so wie ein Mensch es tut (Schema 177, Fund A10),
 * und der Anmeldebildschirm ohne Google/Apple (Fund A3). Bilder: pruefstand/expo-web/.
 * Start: npm run test:expo-web-kontoloeschen (Handy und Desktop gleichzeitig, eigene Wegwerfkonten).
 */
const fs = require('node:fs');
const { join } = require('node:path');
const A = require('./expo-web-adapter.cjs');
const W = require('./_wegwerfkonto');
const { id, text, sql, pruefe, warteAuf, BASIS, WURZEL } = A;

const ORDNER = process.env.BILDER || join(WURZEL, 'pruefstand/expo-web');
const bild = async (s, name) => { fs.mkdirSync(ORDNER, { recursive: true }); await s.screenshot({ path: join(ORDNER, `kontoloeschen-${name}.png`) }); };
const sichtbar = (l) => l.isVisible().catch(() => false);
const gibt = async (k) => (await sql(`select count(*)::int n from auth.users where id='${k.id}'`))[0].n === 1;
const mitKonto = async (name, tun) => { const k = await W.anlegen(sql, name); try { return await tun(k); } finally { await W.weg(sql, k.id); } };
const einstellungen = async (s) => { await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Konto löschen/ }).first().click(); await id(s, 'konto-loeschen-ja').waitFor(); };

const GRUPPEN = {
  async anmeldewege(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await s.goto(BASIS); await id(s, 'anmelden-weg-email').waitFor();
    const inhalt = await s.locator('#root').innerText(); await bild(s, `anmelden-${g}`);
    pruefe('Nur E-Mail und Telefon, kein Google/Apple', /E-Mail/.test(inhalt) && /Telefon/.test(inhalt) && !/Google|Apple/i.test(inhalt), inhalt.slice(0, 200));
    await text(s, 'Telefon').click(); pruefe('Telefon öffnet das Formular', await warteAuf(() => sichtbar(s.getByPlaceholder('+49 123 456789'))));
    return ctx;
  },
  warten: (g) => mitKonto('w', async (k) => {
    await sql(`update public.konto_alter set status='wartet',geburtsdatum=(now()-interval '13 years')::date,mindestalter=16 where user_id='${k.id}' returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, k, { fertig: 'warten-konto-loeschen' }); await bild(s, `warten-${g}`);
    await id(s, 'warten-konto-loeschen').click(); await id(s, 'konto-loeschen-daten').click();
    pruefe('Daten herunterladen öffnet sich auch hier', await warteAuf(async () => !(await sichtbar(id(s, 'konto-loeschen-ja'))) && /Meine Daten|Datenauskunft|herunterladen/i.test(await s.locator('body').innerText())));
    await bild(s, `warten-daten-${g}`); await s.reload(); await id(s, 'warten-konto-loeschen').click();
    await id(s, 'konto-loeschen-passwort').fill('falsch-falsch-1'); await id(s, 'konto-loeschen-ja').click();
    pruefe('Falsches Passwort: Meldung, Konto bleibt', await warteAuf(async () => /Passwort stimmt nicht/.test(await id(s, 'konto-loeschen-fehler').innerText().catch(() => ''))) && await gibt(k));
    await id(s, 'konto-loeschen-passwort').fill(k.passwort); await id(s, 'konto-loeschen-ja').click();
    pruefe('Danach steht die Anmeldung da', await warteAuf(() => sichtbar(id(s, 'anmelden-weg-email')), 20000)); await bild(s, `warten-danach-${g}`);
    pruefe('Konto ist in der Datenbank weg', !(await gibt(k)));
    pruefe('Nicht unter „Frühere Konten"', !(await s.locator('body').innerText()).includes('Lösch w'));
    pruefe('Server wurde angestoßen, ohne Anmeldung', ctx.protokoll.anfragen.some((a) => a.method === 'POST' && a.url.endsWith('/api/medien/aufraeumen')));
    return ctx;
  }),
  zweifaktor: (g) => mitKonto('z', async (k) => {
    await W.fensterAbwarten(24); const geheim = await W.zweiFaktor(k, -1);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await s.goto(BASIS);
    // Sitzung mit bestätigtem Code übernehmen statt den Code schon beim Anmelden zu verbrauchen.
    const sitzung = (await k.client.auth.getSession()).data.session;
    await s.evaluate((w) => localStorage.setItem('all-media-sitzung', JSON.stringify(w)), sitzung); await s.reload(); await A.angemeldet(s);
    await einstellungen(s); pruefe('Code-Feld erst, wenn nötig', !(await sichtbar(id(s, 'konto-loeschen-code'))));
    await id(s, 'konto-loeschen-passwort').fill(k.passwort); await id(s, 'konto-loeschen-ja').click();
    pruefe('Fragt nach dem Code, Konto bleibt', !!(await warteAuf(() => sichtbar(id(s, 'konto-loeschen-code')))) && await gibt(k)); await bild(s, `code-${g}`);
    await id(s, 'konto-loeschen-code').fill('000000'); await id(s, 'konto-loeschen-ja').click();
    pruefe('Falscher Code: Meldung, Konto bleibt', await warteAuf(async () => /Code stimmt nicht/.test(await id(s, 'konto-loeschen-fehler').innerText().catch(() => ''))) && await gibt(k));
    await id(s, 'konto-loeschen-code').fill(W.totp(geheim)); await id(s, 'konto-loeschen-ja').click();
    pruefe('Mit Code: gelöscht, Anmeldung steht da', !!(await warteAuf(() => sichtbar(id(s, 'anmelden-weg-email')), 20000)) && !(await gibt(k)));
    return ctx;
  }),
};

W.nurLokal();
void A.laufen(GRUPPEN);
