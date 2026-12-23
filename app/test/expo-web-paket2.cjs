#!/usr/bin/env node
/**
 * Abnahme Paket 2 (23.12.2026) im Browser, nur lokale Supabase:
 *   login    leere und falsche Felder nennen das richtige Feld (E-Mail, Telefon)
 *   beleg    gemeldetes Karussell: Autor nimmt Bilder heraus und löscht sein
 *            Konto, die Moderation sieht trotzdem alle Bilder
 *
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-paket2.cjs
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const W = require('./_wegwerfkonto');
const { id, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const { MEDIUM } = require('../../gemeinsam/meldung');

const jpeg = async (seite, f) => Buffer.from(await seite.evaluate((x) => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const k = c.getContext('2d'); k.fillStyle = x; k.fillRect(0, 0, 600, 400); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }, f), 'base64');
// Über fetch: Das Bild kommt von einer anderen Adresse, ein direkt gezeichnetes sperrt die Zeichenfläche.
const farbeVon = (bild) => bild.evaluate(async (e) => { const b = await createImageBitmap(await (await fetch(e.currentSrc || e.src)).blob()); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(b, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return d[0] > 180 ? 'rot' : d[2] > 180 ? 'blau' : d[1] > 90 ? 'gruen' : [...d].join(); }).catch((e) => 'Fehler ' + e.message);

A.laufen({
  async login(g) {
    const ctx = await A.fenster(g), s = await ctx.newPage();
    const fehler = async () => { await id(s, 'anmelden-absenden').click(); return (await id(s, 'anmelden-fehler').textContent()).trim(); };
    await s.goto(BASIS); await id(s, 'anmelden-weg-email').click();
    pruefe('E-Mail-Weg, beide Felder leer: fragt nach der E-Mail', (await fehler()) === 'Bitte E-Mail-Adresse eingeben', await fehler());
    await A.bilder(`paket2-login-email-${g}`);
    await id(s, 'anmelden-email').fill('+49 151 2345678');
    pruefe('… Telefonnummer im E-Mail-Feld: gültige E-Mail verlangt', (await fehler()) === 'Bitte eine gültige E-Mail-Adresse eingeben');
    await id(s, 'anmelden-email').fill(KONTO.pruef.email);
    pruefe('… nur das Passwort fehlt', (await fehler()) === 'Bitte Passwort eingeben');
    await s.goto(BASIS); await id(s, 'anmelden-weg-phone').click();
    pruefe('Telefon-Weg, beide Felder leer: fragt nach der Nummer', (await fehler()) === 'Bitte Telefonnummer eingeben');
    await A.bilder(`paket2-login-telefon-${g}`);
    await s.goto(BASIS); await A.anmelden(s, KONTO.pruef, { oeffnen: false });
    pruefe('Anmeldung mit E-Mail geht weiter', (await A.aktivesKonto(s)) === KONTO.pruef.id);
    return ctx;
  },

  async beleg(g) {
    const autor = await W.anlegen(sql, 'beleg'), melder = await W.anlegen(sql, 'melder'), mod = await W.anlegen(sql, 'mod'), D = W.dienst(), post = randomUUID();
    const ctx = await A.fenster(g), s = await ctx.newPage();
    const pfade = ['rot', 'gruen', 'blau'].map((f) => `posts/${autor.id}-${f}-aa.jpg`);
    const da = async () => (await sql(`select count(*)::int n from storage.objects where bucket_id='media' and name like 'posts/${autor.id}-%'`))[0].n;
    try {
      await s.goto(BASIS);
      for (const [i, f] of ['#ff0000', '#008000', '#0000ff'].entries()) {
        const { error } = await autor.client.storage.from('media').upload(pfade[i], await jpeg(s, f), { contentType: 'image/jpeg' });
        if (error) throw error;
      }
      const adr = pfade.map((p) => `${SUPABASE}/storage/v1/object/public/media/${p}`), medien = (l) => JSON.stringify(l.map((url) => ({ typ: 'image', url })));
      await sql(`insert into posts(id,user_id,kind,description,media_url,medien) values('${post}','${autor.id}','post','Karussell Paket 2','${adr[0]}','${medien(adr)}') returning id`);
      const m = await melder.client.rpc('inhalt_melden', { p_art: 'post', p_ziel: post, p_kategorie: 'sexuell', p_begruendung: 'Paket 2: bitte alle Bilder ansehen.', p_gutglaeubig: true, p_beleg: null });
      pruefe('Karussell gemeldet', m.data?.ok === true, JSON.stringify(m.error || m.data));
      await sql(`update posts set medien='${medien(adr.slice(0, 1))}' where id='${post}' returning id`);
      // Zwei nie gemeldete Kontrollbilder: Dieselben Löschwege müssen bei ihnen greifen.
      const token = (await autor.client.auth.getSession()).data.session.access_token, kontrolle = ['k1', 'k2'].map((n) => `posts/${autor.id}-${n}-aa.jpg`);
      for (const p of kontrolle) { const { error } = await autor.client.storage.from('media').upload(p, await jpeg(s, '#ffff00'), { contentType: 'image/jpeg' }); if (error) throw error; }
      const loeschen = async (pfad) => (await fetch(BASIS + '/api/medien/loeschen', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad }) })).json();
      const frei = await loeschen(kontrolle[0]), zu = [await loeschen(pfade[1]), await loeschen(pfade[2])];
      pruefe('Löschweg der App: Kontrollbild geht, herausgenommene gemeldete Bilder nicht', frei.ok === true && zu.every((x) => x.ok === false) && (await da()) === 4, JSON.stringify([frei, zu, await da()]));
      const k = await autor.client.rpc('konto_loeschen', { p_bestaetigung: 'LOESCHEN' });
      await fetch(BASIS + '/api/medien/aufraeumen', { method: 'POST' }); await s.waitForTimeout(6000);
      const reste = (await sql(`select name from storage.objects where bucket_id='media' and name like 'posts/${autor.id}-%'`)).map((x) => x.name).sort();
      pruefe('Konto gelöscht, Aufräumlauf durch: Kontrollbild weg, alle drei gemeldeten da', k.data?.ok === true && reste.join() === [...pfade].sort().join(), JSON.stringify([k.error || k.data, await da()]));

      await sql(`insert into moderatoren (user_id) values ('${mod.id}') returning user_id`);
      // Die gemeinsame lokale Datenbank kann eine neuere Fassung der Rechtstexte kennen als dieser Stand.
      await ctx.route('**/rest/v1/rpc/zustimmung_offen*', (r) => (r.request().method() === 'OPTIONS' ? r.continue() : r.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': BASIS } })));
      await A.anmelden(s, mod);
      await A.bereich(s, 'settings'); await id(s, 'moderation-oeffnen').scrollIntoViewIfNeeded(); await id(s, 'moderation-oeffnen').click();
      const zeilen = s.locator('section button').filter({ has: s.locator('strong') }); await zeilen.first().waitFor();
      let gefunden = false;
      for (let n = 0; n < Math.min(await zeilen.count(), 25) && !gefunden; n++) {
        await zeilen.nth(n).click(); gefunden = await s.getByText('Paket 2: bitte alle Bilder ansehen.').first().isVisible().catch(() => false);
        if (!gefunden) await s.getByRole('button', { name: 'Zur Liste' }).click();
      }
      pruefe('Meldung in der Liste, „Datei 1 von 3“', gefunden && await s.getByText('Datei 1 von 3').isVisible());
      const bild = s.getByAltText('Gemeldetes Bild'), sieht = (f) => warteAuf(async () => (await bild.isVisible().catch(() => false)) && (await farbeVon(bild)) === f);
      await s.getByRole('button', { name: MEDIUM.knopf }).click();
      pruefe('Bild 1 (rot)', !!(await sieht('rot')));
      await s.getByRole('button', { name: 'Weiter' }).click(); pruefe('Bild 2 (grün), vom Autor herausgenommen', !!(await sieht('gruen')));
      await A.bilder(`paket2-beleg-${g}`);
      await s.getByRole('button', { name: 'Weiter' }).click(); pruefe('Bild 3 (blau), vom Autor herausgenommen', !!(await sieht('blau')) && await s.getByRole('button', { name: 'Weiter' }).isDisabled());
      await s.getByRole('button', { name: 'Zurück', exact: true }).last().click(); pruefe('Zurück zu Bild 2', !!(await sieht('gruen')));
      const liste = ctx.protokoll.anfragen.filter((r) => /\/api\/moderation\//.test(r.url));
      pruefe('Je Bild ein eigener Abruf', liste.some((r) => /medium\?nr=1$/.test(r.url)) && liste.some((r) => /medium\?nr=2$/.test(r.url)));
    } finally {
      await sql(`delete from moderation_protokoll where meldung_id in (select id from reports where target_id='${post}'); delete from reports where target_id='${post}' returning id`).catch((e) => console.log('       Aufräumen:', e.message));
      await sql(`delete from posts where id='${post}' returning id`);
      await D.storage.from('media').remove([...pfade, ...['k1', 'k2'].map((n) => `posts/${autor.id}-${n}-aa.jpg`)]);
      await sql(`delete from moderatoren where user_id='${mod.id}' returning user_id`);
      for (const k of [autor, melder, mod]) await W.weg(sql, k.id).catch((e) => console.log('       Rest:', e.message));
    }
    return ctx;
  },
});
