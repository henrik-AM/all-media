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
  /** 500 Nachrichten auf einmal: Reaktionen da, Verschlüsseltes lesbar, ohne 7 s Wiederholungen. */
  async verlauf(g) {
    const { sql, KONTO } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id, K = require('../../gemeinsam/krypto'), { randomUUID, randomBytes } = require('node:crypto');
    K.zufallsquelleSetzen((x, n) => { const b = randomBytes(n); for (let i = 0; i < n; i++) x[i] = b[i]; });
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s); const G = randomUUID(), Z = randomUUID(), name = 'Lang ' + G.slice(0, 6);
    try {
      await sql(`insert into chats(id,is_group,name,created_by) values('${G}',true,'${name}','${ICH}'),('${Z}',false,null,'${ICH}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${G}','${ICH}'),('${G}','${DU}'),('${Z}','${ICH}'),('${Z}','${DU}') on conflict do nothing returning chat_id`);
      const m = await sql(`insert into messages(chat_id,sender_id,text,created_at) select '${G}','${DU}','Zeile '||i, now()-(i||' minutes')::interval from generate_series(1,600) i returning id, text`);
      await sql(`insert into message_reactions(message_id,user_id,emoji) values('${m.find((z) => z.text === 'Zeile 1').id}','${DU}','🎯') returning emoji`);
      const mein = await warteAuf(async () => (await sql(`select id, oeffentlich from krypto_schluessel where user_id='${ICH}'`)).length && sql(`select id, oeffentlich from krypto_schluessel where user_id='${ICH}'`));
      const paar = K.schluesselpaarErzeugen(), pk = K.verschluesseln('Geheimer Satz', paar.geheim, mein.map((k) => ({ id: k.id, oeffentlich: k.oeffentlich })));
      const v = await sql(`insert into messages(chat_id,sender_id,text,krypto,chiffre,krypto_nonce,absender_schluessel,created_at) select '${Z}','${DU}','',1,'${pk.chiffre}','${pk.nonce}','${pk.absender}', now()-(i||' minutes')::interval from generate_series(1,400) i returning id`);
      for (const [i, k] of pk.kuverts.entries()) await sql(`insert into message_keys(message_id,schluessel_id,nonce,chiffre) select id,'${mein[i].id}','${k.nonce}','${k.chiffre}' from messages where chat_id='${Z}' returning message_id`);
      const oeffnen = async (chat) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); };
      let t = Date.now(); await oeffnen(G);
      pruefe('Langer Chat: Verlauf steht in unter 5 s', !!(await warteAuf(() => sichtbar(s.getByText('Zeile 1', { exact: true }).last()), 5000)), `${Date.now() - t} ms`);
      pruefe('Langer Chat: Reaktion ist zu sehen', !!(await warteAuf(() => sichtbar(s.getByText('🎯').last()), 4000)));
      t = Date.now(); await oeffnen(Z);
      pruefe(`Zweierchat mit ${v.length} verschlüsselten Nachrichten: lesbar in unter 5 s`, !!(await warteAuf(() => sichtbar(s.getByText('Geheimer Satz', { exact: true }).last()), 5000)), `${Date.now() - t} ms`);
      await A.bilder(`of24-verlauf-${g}`); return ctx;
    } finally { await sql(`delete from chats where id in ('${G}','${Z}') returning id`); }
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
