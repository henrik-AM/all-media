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
  /** Mehr als 500 Nachrichten: Reaktionen da, Verschlüsseltes lesbar, auch nach Neuladen und auf dem zweiten Gerät. */
  async verlauf(g) {
    const { sql, KONTO } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id, K = require('../../gemeinsam/krypto'), { randomUUID, randomBytes } = require('node:crypto');
    K.zufallsquelleSetzen((x, n) => { const b = randomBytes(n); for (let i = 0; i < n; i++) x[i] = b[i]; });
    const G = randomUUID(), Z = randomUUID(), name = 'Lang ' + G.slice(0, 6), seiten = [], fehl = [];
    const schluessel = () => sql(`select id, oeffentlich from krypto_schluessel where user_id='${ICH}'`);
    try {
      const vorher = (await schluessel()).length;
      for (const nr of [1, 2]) {
        const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s); seiten.push([ctx, s]);
        s.on('requestfailed', (r) => { if (/in\.(%28|\()/.test(r.url())) fehl.push(new URL(r.url()).pathname.split('/').pop()); });
        if (!(await warteAuf(async () => (await schluessel()).length >= vorher + nr, 15000))) console.log(`       Gerät ${nr}: kein neuer Schlüssel`);
      }
      const mein = await schluessel();
      await sql(`insert into chats(id,is_group,name,created_by) values('${G}',true,'${name}','${ICH}'),('${Z}',false,null,'${ICH}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${G}','${ICH}'),('${G}','${DU}'),('${Z}','${ICH}'),('${Z}','${DU}') on conflict do nothing returning chat_id`);
      const m = await sql(`insert into messages(chat_id,sender_id,text,created_at) select '${G}','${DU}','Zeile '||i, now()-(i||' minutes')::interval from generate_series(1,600) i returning id, text`);
      await sql(`insert into message_reactions(message_id,user_id,emoji) values('${m.find((z) => z.text === 'Zeile 1').id}','${DU}','🙏') returning emoji`);
      const paar = K.schluesselpaarErzeugen(), pk = K.verschluesseln('Geheimer Satz', paar.geheim, mein.map((k) => ({ id: k.id, oeffentlich: k.oeffentlich })));
      const v = await sql(`insert into messages(chat_id,sender_id,text,krypto,chiffre,krypto_nonce,absender_schluessel,created_at) select '${Z}','${DU}','',1,'${pk.chiffre}','${pk.nonce}','${pk.absender}', now()-(i||' minutes')::interval from generate_series(1,600) i returning id`);
      for (const [i, k] of pk.kuverts.entries()) await sql(`insert into message_keys(message_id,schluessel_id,nonce,chiffre) select id,'${mein[i].id}','${k.nonce}','${k.chiffre}' from messages where chat_id='${Z}' returning message_id`);
      const oeffnen = async (s, chat) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); };
      const steht = async (s, wort, was) => { const t = Date.now(), ok = await warteAuf(() => sichtbar(s.getByText(wort, { exact: true }).last()), 5000); pruefe(was, !!ok, `${Date.now() - t} ms`); };
      const s = seiten[0][1];
      await oeffnen(s, G); await steht(s, 'Zeile 1', 'Langer Chat: Verlauf steht'); await steht(s, '🙏', 'Langer Chat: Reaktion ist zu sehen');
      for (const [nr, was] of [[0, 'erstes Gerät'], [0, 'nach Neuladen'], [1, 'zweites Gerät']]) {
        await oeffnen(seiten[nr][1], Z); await steht(seiten[nr][1], 'Geheimer Satz', `Zweierchat mit ${v.length} verschlüsselten Nachrichten lesbar, ${was}`);
      }
      pruefe('Keine Abfrage mit zu langer Adresse', !fehl.length, [...new Set(fehl)].join(', '));
      await A.bilder(`of24-verlauf-${g}`); return seiten[0][0];
    } finally { await sql(`delete from chats where id in ('${G}','${Z}') returning id`); }
  },
  /** Codex Runde 1: gekappte Reaktionen, gescheiterter Kuvertblock im älteren Teil, Rollen während der Suche. */
  async luecken(g) {
    const { sql, KONTO } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id, K = require('../../gemeinsam/krypto'), { randomUUID, randomBytes } = require('node:crypto');
    K.zufallsquelleSetzen((x, n) => { const b = randomBytes(n); for (let i = 0; i < n; i++) x[i] = b[i]; });
    const G = randomUUID(), Z = randomUUID(), schluessel = () => sql(`select id, oeffentlich from krypto_schluessel where user_id='${ICH}'`);
    const ctx = await A.fenster(g), s = await ctx.newPage(), vorher = (await schluessel()).length;
    const imBild = async (l) => { if (!(await l.count())) return false; const k = await l.boundingBox({ timeout: 500 }).catch(() => null); return !!k && k.y > 60 && k.y < A.GROESSEN[g].viewport.height - 80; };
    const oeffnen = async (chat) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + chat).click(); await id(s, 'chat-eingabe').waitFor(); await s.locator('[data-testid^="nachricht-"]').first().waitFor({ timeout: 20000 }); await s.waitForTimeout(800); };
    const rad = async (dy) => { const v = s.viewportSize(); await s.mouse.move(v.width / 2 + (g === 'desktop' ? 200 : 0), v.height / 2); await s.mouse.wheel(0, dy); await s.waitForTimeout(150); };
    try {
      await A.anmelden(s); await warteAuf(async () => (await schluessel()).length > vorher, 15000); const mein = await schluessel();
      await sql(`insert into chats(id,is_group,name,created_by) values('${G}',true,'Lücken ${G.slice(0, 5)}','${ICH}'),('${Z}',false,null,'${ICH}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${G}','${ICH}'),('${G}','${DU}'),('${Z}','${ICH}'),('${Z}','${DU}') on conflict do nothing returning chat_id`);
      const m = await sql(`insert into messages(chat_id,sender_id,text,created_at) select '${G}','${DU}','Zeile '||i||case when i in (30, 900) then ' Nadel' else '' end, now()-(i||' minutes')::interval from generate_series(1,1100) i returning id, text`);
      const nr = (t) => m.find((x) => x.text === t).id;
      // 1200 Reaktionen auf die jüngsten 100; die an „Zeile 1“ zuletzt, sie fielen der Kappung zum Opfer.
      const viele = await sql(`insert into message_reactions(message_id,user_id,emoji) select n.id, p.id, '🙏' from (select id, text from messages where chat_id='${G}' order by created_at desc limit 100) n cross join (select id from profiles order by id limit 12) p order by n.text = 'Zeile 1' returning emoji`);
      await oeffnen(G); const eins = id(s, 'nachricht-' + nr('Zeile 1'));
      pruefe(`${viele.length} Reaktionen: die jüngste Nachricht zeigt alle 12`, viele.length === 1200 && !!(await warteAuf(async () => /🙏\s*12/.test(await eins.innerText().catch(() => '')))), await eins.innerText().catch(() => ''));

      // Suche: Ältere Seiten kommen langsam. Wer inzwischen weiterrollt, bleibt, wo er ist.
      let langsam = 0; await s.route((u) => /rest\/v1\/messages/.test(u.pathname) && u.searchParams.has('or'), async (r) => { langsam++; await new Promise((ok) => setTimeout(ok, 4000)); await r.continue().catch(() => {}); });
      await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); await s.getByText('Suchen', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'liste-suche').fill('nadel');
      await id(s, 'liste-nachricht').first().click();
      const nadel = id(s, 'nachricht-' + nr('Zeile 30 Nadel'));
      pruefe('Suche springt zum Treffer', !!(await warteAuf(() => imBild(nadel), 15000)));
      await s.waitForTimeout(700); for (let i = 0; i < 5; i++) await rad(-500);
      pruefe('Selbst weitergerollt, während Älteres noch lädt', langsam > 0 && !(await imBild(nadel)) && !/von 2/.test(await id(s, 'chat-suche-stand').textContent().catch(() => '')), await id(s, 'chat-suche-stand').textContent().catch(() => ''));
      pruefe('Danach findet die Suche auch den alten Treffer', !!(await warteAuf(async () => /1 von 2/.test(await id(s, 'chat-suche-stand').textContent().catch(() => '')), 30000)));
      let zurueck = false; for (let i = 0; i < 25; i++) { zurueck ||= await imBild(nadel); await s.waitForTimeout(100); }
      pruefe('… und reißt niemanden zum ersten zurück', !zurueck); await A.bilder(`of24-suche-${g}`);
      await s.unrouteAll({ behavior: 'ignoreErrors' });

      // Zweierchat: Beim Nachladen der älteren Seite scheitern die Schlüssel. Sie kommen ohne Zutun nach.
      const paar = K.schluesselpaarErzeugen(), jung = K.verschluesseln('Junger Satz', paar.geheim, mein.map((k) => ({ id: k.id, oeffentlich: k.oeffentlich }))), alt = K.verschluesseln('Alter Satz', paar.geheim, mein.map((k) => ({ id: k.id, oeffentlich: k.oeffentlich })));
      for (const [p, von, bis] of [[jung, 1, 500], [alt, 501, 540]]) {
        await sql(`insert into messages(chat_id,sender_id,text,krypto,chiffre,krypto_nonce,absender_schluessel,created_at) select '${Z}','${DU}','',1,'${p.chiffre}','${p.nonce}','${p.absender}', now()-(i||' minutes')::interval from generate_series(${von},${bis}) i returning id`);
        for (const [i, k] of p.kuverts.entries()) await sql(`insert into message_keys(message_id,schluessel_id,nonce,chiffre) select id,'${mein[i].id}','${k.nonce}','${k.chiffre}' from messages where chat_id='${Z}' and chiffre='${p.chiffre}' returning message_id`);
      }
      await oeffnen(Z); let zu = 0;
      const sperre = (u) => /rest\/v1\/message_keys/.test(u.pathname) && /nonce/.test(u.searchParams.get('select') || '');
      for (let i = 0; i < 120 && !(await sichtbar(id(s, 'chat-aeltere'))); i++) await rad(-4000);
      await s.route(sperre, (r) => { zu++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Störung"}' }); });
      await id(s, 'chat-aeltere').click();
      const oben = async (wort) => { await rad(-4000); return sichtbar(s.getByText(wort, { exact: true }).first()); };
      pruefe('Ohne Schlüssel steht „nicht lesbar“ da', !!(await warteAuf(() => oben('Auf diesem Gerät nicht lesbar'), 30000)) && zu > 0, zu);
      await s.unroute(sperre);
      pruefe('Danach werden die älteren Nachrichten ohne Neuladen lesbar', !!(await warteAuf(() => oben('Alter Satz'), 45000))); await A.bilder(`of24-kuvert-${g}`);
      return ctx;
    } finally { await sql(`delete from chats where id in ('${G}','${Z}') returning id`); }
  },
  /** Codex Runde 2, im Unterthema: Schloss nachgeholt, Treffer erst auf der älteren Seite, offene Reaktionen, Tipp auf die Statusleiste. */
  async runde2(g) {
    const { sql, KONTO } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id, { randomUUID } = require('node:crypto'), COMM = randomUUID(), KANAL = randomUUID(), COMM2 = randomUUID();
    const ctx = await A.fenster(g), s = await ctx.newPage(), stoerung = (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Störung"}' });
    const imBild = async (l) => { if (!(await l.count())) return false; const k = await l.boundingBox({ timeout: 500 }).catch(() => null); return !!k && k.y > 60 && k.y < A.GROESSEN[g].viewport.height - 80; };
    const rad = async (dy) => { const v = s.viewportSize(); await s.mouse.move(v.width / 2 + (g === 'desktop' ? 200 : 0), v.height / 2); await s.mouse.wheel(0, dy); await s.waitForTimeout(150); };
    const seite = async () => { await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + KANAL).waitFor(); };
    const auf = async () => { await seite(); await id(s, 'unterthema-' + KANAL).click(); await s.locator('[data-testid^="nachricht-"]').first().waitFor({ timeout: 20000 }); await s.waitForTimeout(800); };
    try {
      await sql(`insert into communities(id,name,created_by) values('${COMM}','OF24 ${COMM.slice(0, 5)}','${ICH}') returning id`);
      await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
      await sql(`insert into community_channels(id,community_id,name,slug,privat,erstellt_von) values('${KANAL}','${COMM}','runde','runde',true,'${ICH}') returning id`);
      // Eine zweite Community, deren Unterthema geladen ist: Sie darf nicht als Erfolg für die erste zählen.
      await sql(`insert into communities(id,name,created_by) values('${COMM2}','OF24 zwei','${ICH}') returning id`);
      await sql(`insert into community_channels(community_id,name,slug,privat,erstellt_von) values('${COMM2}','andere','andere',false,'${ICH}') returning id`);
      const m = await sql(`insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${KANAL}','${DU}','Zeile '||i||case when i = 540 then ' Nadel' else '' end, now()-(i||' minutes')::interval from generate_series(1,560) i returning id, text`);
      const alt = m.find((x) => /Nadel/.test(x.text)).id, nadel = id(s, 'nachricht-' + alt);
      await sql(`insert into kanalnachricht_reaktionen(message_id,user_id,emoji) values('${alt}','${DU}','🙏') returning emoji`);
      await A.anmelden(s);

      const felder = (u) => /rest\/v1\/community_channels/.test(u.pathname) && /erstellt_von/.test(u.searchParams.get('select') || ''); let aus = 0;
      await s.route(felder, (r) => { aus++; return stoerung(r); }); await seite(); await s.waitForTimeout(1500);
      const schloss = id(s, 'unterthema-' + KANAL).getByLabel('Privat');
      const ohne = !(await schloss.count()); await s.unroute(felder);
      pruefe('Zusatzfelder ausgefallen: Das Schloss kommt auf der Seite von selbst nach', aus > 0 && ohne && !!(await warteAuf(() => sichtbar(schloss), 12000)), `${aus} ${ohne}`); await A.bilder(`of24-schloss-${g}`);
      // Nur diese Community fiel beim Laden aus, und auch das erste Nachholen (samt Wiederholung) scheitert.
      let andere = 0, einzeln = 0;
      await s.route(felder, async (r) => { const u = new URL(r.request().url()), nur = u.searchParams.get('community_id') === `in.(${COMM})`; if (nur) { einzeln++; return einzeln <= 2 ? stoerung(r) : r.continue(); }
        const a = await r.fetch(), z = await a.json(); if (Array.isArray(z)) andere = Math.max(andere, z.filter((x) => x.id !== KANAL).length); return r.fulfill({ response: a, json: Array.isArray(z) ? z.filter((x) => x.id !== KANAL) : z }); });
      await seite(); pruefe('Erstes Nachholen scheitert, andere Communitys sind geladen: Das Schloss kommt trotzdem', !!(await warteAuf(() => sichtbar(schloss), 14000)) && andere > 0 && einzeln >= 3, `${andere} ${einzeln}`); await s.unroute(felder);

      await auf(); let langsam = 0; const altes = (u) => /community_channel_messages/.test(u.pathname) && u.searchParams.has('or') && /text/.test(u.searchParams.get('select') || '');
      await s.route(altes, async (r) => { langsam++; await new Promise((ok) => setTimeout(ok, 4000)); await r.continue().catch(() => {}); });
      const zahl = () => id(s, 'chat-suche-stand').textContent().catch(() => '');
      await id(s, 'chat-suche-auf').click(); await id(s, 'chat-suche-feld').fill('nadel'); await s.waitForTimeout(600); for (let i = 0; i < 4; i++) await rad(-400);
      pruefe('Suche findet den Treffer erst mit der älteren Seite', !!(await warteAuf(async () => /von 1/.test(await zahl()), 20000)) && langsam > 0, await zahl());
      let geholt = false; for (let i = 0; i < 25; i++) { geholt ||= await imBild(nadel); await s.waitForTimeout(100); }
      pruefe('Wer inzwischen selbst gerollt hat, wird nicht hingeholt', !geholt);
      await id(s, 'chat-suche-hoch').click(); pruefe('… der Pfeil führt hin', !!(await warteAuf(() => imBild(nadel), 15000)));
      await s.unrouteAll({ behavior: 'ignoreErrors' });

      await auf(); for (let i = 0; i < 120 && !(await sichtbar(id(s, 'chat-aeltere'))); i++) await rad(-4000);
      let zu = 0; const reakt = (u) => /kanalnachricht_reaktionen/.test(u.pathname) && u.search.includes(alt);
      await s.route(reakt, (r) => { zu++; return r.request().method() === 'GET' ? stoerung(r) : r.continue(); }); await id(s, 'chat-aeltere').click();
      await warteAuf(async () => zu >= 4, 15000); await s.waitForTimeout(1500); await s.unroute(reakt);
      const da = async () => { await rad(-4000); return /🙏/.test((await nadel.innerText({ timeout: 300 }).catch(() => '')) || ''); };
      pruefe('Reaktionen der älteren Seite zweimal ausgefallen: Der Takt holt sie nach', zu >= 4 && !!(await warteAuf(da, 14000)), zu); await A.bilder(`of24-reaktion-alt-${g}`);
      // Dieselbe Störung ohne Ende: Der Abstand wächst, sonst käme alle vier Sekunden ein Abruf.
      await auf(); for (let i = 0; i < 120 && !(await sichtbar(id(s, 'chat-aeltere'))); i++) await rad(-4000);
      const wann = []; await s.route(reakt, (r) => { if (r.request().method() === 'GET') wann.push(Date.now()); return r.request().method() === 'GET' ? stoerung(r) : r.continue(); }); await id(s, 'chat-aeltere').click();
      await warteAuf(async () => wann.length >= 4, 15000); await s.waitForTimeout(45000);
      const versuche = wann.filter((t, i) => !i || t - wann[i - 1] > 2000).length; await s.unroute(reakt);
      pruefe('Dauernde Störung: In 45 s höchstens sechs Versuche', versuche >= 2 && versuche <= 6, `${versuche} (${wann.length} Abrufe)`);

      // iPhone: Die Liste rollt ohne Finger nach oben, onScrollToTop kommt am Ende. Im Browser nachgestellt.
      await auf(); await s.waitForTimeout(3000);
      const liste = await s.locator('[data-testid^="nachricht-"]').last().evaluateHandle((z) => { let e = z; while (e && !(e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e; });
      const getippt = await liste.evaluate((e) => { let f = e[Object.keys(e).find((x) => x.startsWith('__reactFiber$'))]; while (f && !f.memoizedProps?.onScrollToTop) f = f.return; e.scrollTop = 0; f?.memoizedProps.onScrollToTop({ nativeEvent: {} }); return !!f; });
      await s.waitForTimeout(800); await sql(`insert into community_channel_messages(channel_id,sender_id,text) values('${KANAL}','${DU}','Zeile neu') returning id`); await s.waitForTimeout(7000);
      const steht = await liste.evaluate((e) => Math.round(e.scrollTop)); pruefe('Statusleiste: Eine neue Nachricht zieht nicht wieder ans Ende', getippt && steht < 300, `${getippt} ${steht}`);
      return ctx;
    } finally { await sql(`delete from communities where id in ('${COMM}','${COMM2}') returning id`); }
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
