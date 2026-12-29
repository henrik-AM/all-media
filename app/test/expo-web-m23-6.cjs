#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 6 im Browser, lokale Supabase, zwei Konten:
 * Abstimmung, Ereignis, Standortanfrage, antippbare Nummern und Termine.
 *
 *   npm run test:expo-web-m23-6   (NUR=abstimmung|ereignis|gruppe|anfrage|schutz|stellen, GROESSE=handy|desktop)
 *
 * NICHT hier: Teilen-Blatt der Kalenderdatei und Anruf (nur App), alle Regeln
 * der Datenbank im Einzelnen (_probe189.js), Format und Erkennung (chatkarten.js).
 */
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const bis = (f, ms) => warteAuf(f, ms);
const zahl = async (q) => Number((await sql(q))[0].n);
const wort = () => 'zq' + randomUUID().replace(/-/g, '').slice(0, 10);

/** Alles, was die Datenbank kennt, als Text — auch Tabellen, an die beim Bauen niemand denkt. */
const inDerDatenbank = (woerter) => {
  const dump = execFileSync('docker', ['exec', 'supabase_db_lokale-supabase', 'pg_dump', '-U', 'postgres', '--data-only', 'postgres'], { maxBuffer: 2 ** 30, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  return woerter.filter((w) => dump.includes(w));
};
const inDenLogs = (woerter, seit) => {
  const namen = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').filter((n) => n.endsWith('_lokale-supabase'));
  return woerter.filter((w) => namen.some((n) => { const r = require('node:child_process').spawnSync('docker', ['logs', '--since', seit, n], { maxBuffer: 2 ** 30 }); return `${r.stdout}${r.stderr}`.includes(w); }));
};

async function aufbau(g) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID(), COMM: randomUUID(), KANAL: randomUUID(), seit: new Date().toISOString() };
  o.gruppe = 'Kartengruppe ' + o.VIELE.slice(0, 5);
  o.partner = (await sql(`select name from profiles where id='${DU}'`))[0].name;
  o.ich = (await sql(`select name from profiles where id='${ICH}'`))[0].name;
  const paar = `(user_id='${ICH}' and %='${DU}') or (user_id='${DU}' and %='${ICH}')`;
  o.weg = async () => {
    for (const q of [`delete from blocks where ${paar.replace(/%/g, 'blocked_user_id')} returning user_id`,
      `delete from chats c where (not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')) or c.id='${o.VIELE}' returning id`,
      `delete from communities where id='${o.COMM}' returning id`,
      `delete from contacts where ${paar.replace(/%/g, 'contact_id')} returning user_id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message));
  };
  await o.weg();
  await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') returning user_id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'${o.gruppe}','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZWEI}','${o.VIELE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing returning user_id`);
  await sql(`insert into communities(id,name,created_by) values('${o.COMM}','Karten ${o.COMM.slice(0, 5)}','${ICH}') returning id`);
  await sql(`insert into community_members(community_id,user_id) values('${o.COMM}','${ICH}'),('${o.COMM}','${DU}') on conflict do nothing returning user_id`);
  await sql(`insert into community_channels(id,community_id,name,slug) values('${o.KANAL}','${o.COMM}','karten','karten') returning id`);
  const auf = async (konto) => {
    const c = await A.fenster(g, { geolocation: { latitude: 51.5, longitude: 7.4 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] });
    const s = await c.newPage(); await A.anmelden(s, konto); return [c, s];
  };
  // Erst beide anmelden: Der Schlüssel des Gegenübers muss da sein, bevor geschrieben wird.
  [o.ctx, o.s] = await auf(KONTO.pruef);
  [o.pctx, o.p] = await auf(KONTO.partner);
  o.chat = async (s, cid = o.ZWEI) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + cid).click(); await id(s, 'chat-eingabe').waitFor(); };
  o.kanal = async (s) => { await s.goto(`${BASIS}/?bereich=communities`); await A.angemeldet(s); await text(s, `Karten ${o.COMM.slice(0, 5)}`).click(); await text(s, 'karten', false).click(); await id(s, 'chat-eingabe').waitFor(); };
  return o;
}
const mit = (f) => async (g) => { const o = await aufbau(g); try { await f(o, g); o.ctx.protokoll.fehler.push(...o.pctx.protokoll.fehler); return o.ctx; } catch (e) { await A.bilder(`m23-6-fehler-${g}`); throw e; } finally { await o.weg(); } };

const plus = async (s, punkt) => { await id(s, 'chat-anhang').click(); await id(s, 'anhang-' + punkt).click(); };
const umfrage = async (s, frage, antworten, mehrfach) => {
  await plus(s, 'abstimmung'); await id(s, 'abstimmung-frage').fill(frage);
  for (let i = 0; i < antworten.length; i++) await id(s, `abstimmung-antwort-${i}`).fill(antworten[i]);
  if (mehrfach) await id(s, 'abstimmung-mehrfach').click();
  await id(s, 'karte-senden').dblclick(); // doppelt getippt geht nur einmal raus
  await bis(async () => !(await da(id(s, 'karte-senden'))));
};
const karte = (s, art, inhalt) => s.getByTestId('karte-' + art).filter({ visible: true }).filter({ hasText: inhalt }).last();
const an = (l) => l.getAttribute('aria-checked').then((x) => x === 'true');
const etikett = (l) => l.getAttribute('aria-label');

A.laufen({
  abstimmung: mit(async (o, g) => {
    const { s, p } = o; const [f, a, b, c] = [wort(), wort(), wort(), wort()];
    await o.chat(s); await o.chat(p);
    await plus(s, 'abstimmung'); await id(s, 'karte-senden').click();
    pruefe('6.1 Ohne Frage: Grund steht im Blatt', await da(id(s, 'karte-fehler')));
    await id(s, 'blatt-zurueck').click(); await bis(async () => !(await da(id(s, 'abstimmung-frage'))));
    await umfrage(s, f, [a, b, c]);
    const ks = karte(s, 'abstimmung', f), kp = karte(p, 'abstimmung', f);
    pruefe('6.1 Karte steht bei beiden, ohne Neuladen', !!(await bis(() => da(ks))) && !!(await bis(() => da(kp), 15000)));
    await kp.getByTestId('antwort-1').click();
    pruefe('6.2 Stimme des Partners kommt an, ohne Neuladen', !!(await bis(async () => (await etikett(ks.getByTestId('antwort-1'))) === `${b}, 1 Stimme`, 15000)));
    await ks.getByTestId('antwort-1').click(); await ks.getByTestId('antwort-0').click();
    pruefe('6.2 Eigene Stimme geändert, nur eine zählt', !!(await bis(async () => (await etikett(kp.getByTestId('antwort-0'))) === `${a}, 1 Stimme` && (await etikett(kp.getByTestId('antwort-1'))) === `${b}, 1 Stimme`, 15000)) && await an(ks.getByTestId('antwort-0')) && !(await an(ks.getByTestId('antwort-1'))));
    await A.bilder(`m23-6-abstimmung-${g}`);
    await ks.getByTestId('antwort-0').click();
    pruefe('6.2 Noch einmal tippen nimmt zurück', !!(await bis(async () => (await etikett(kp.getByTestId('antwort-0'))) === `${a}, 0 Stimmen`, 15000)));
    // Die Antwort auf das Senden hängt, das Nachsehen bringt die Karte zuerst: Sie steht trotzdem nur einmal da.
    const e = wort(); await s.route(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/, async (r) => { if (r.request().method() !== 'POST') return r.continue(); const a = await r.fetch(); await new Promise((w) => setTimeout(w, 9000)); await r.fulfill({ response: a }).catch(() => {}); });
    await plus(s, 'abstimmung'); await id(s, 'abstimmung-frage').fill(e); await id(s, 'abstimmung-antwort-0').fill('ja'); await id(s, 'abstimmung-antwort-1').fill('nein'); await id(s, 'karte-senden').click();
    const wieoft = () => s.getByTestId('karte-abstimmung').filter({ hasText: e }).count(); const blasen = () => s.locator('[data-testid^="nachricht-"]').count(); const vorher = await bis(async () => (await blasen()) === 2 && (await id(s, 'karte-senden').count()) > 0, 8500);
    await bis(async () => !(await da(id(s, 'karte-senden'))), 15000); await s.waitForTimeout(500);
    pruefe('6.1 Nachsehen schneller als das Senden: Karte steht einmal da', !!vorher && (await wieoft()) === 1 && (await blasen()) === 2, `vorher ${vorher}, Karten ${await wieoft()}, Blasen ${await blasen()}`); await s.unroute(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/);
    const m = wort(); await umfrage(s, m, ['eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'], true);
    const mp = karte(p, 'abstimmung', m); await bis(() => da(mp), 15000);
    for (const i of [11, 0, 5]) await mp.getByTestId(`antwort-${i}`).click();
    const ms = karte(s, 'abstimmung', m);
    pruefe('6.1 Zwölf Antworten, mehrere wählbar', !!(await bis(async () => (await Promise.all([0, 5, 11].map((i) => etikett(ms.getByTestId(`antwort-${i}`))))).every((x) => /, 1 Stimme$/.test(x)), 15000)));
    pruefe('6.1 Doppeltipp auf Senden: je eine Karte', (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 3);
    // Kein Netz beim Abstimmen: Das Häkchen geht zurück. Danach kommt die Auswahl erst spät an.
    const gewaehlt = async () => (await Promise.all([0, 3, 5, 11].map(async (i) => ((await an(mp.getByTestId(`antwort-${i}`))) ? i : null)))).filter((x) => x !== null).join();
    await p.route(/rpc\/chat_antwort_setzen|rest\/v1\/chat_antworten/, (r) => r.abort());
    await mp.getByTestId('antwort-3').click();
    pruefe('6.2 Ohne Netz: Stimme geht zurück, mit Meldung', !!(await bis(() => da(text(p, 'Deine Antwort kam nicht an')))) && !!(await bis(async () => (await gewaehlt()) === '0,5,11')), await gewaehlt());
    await p.unroute(/rpc\/chat_antwort_setzen|rest\/v1\/chat_antworten/);
    await p.route(/rest\/v1\/chat_antworten/, async (r) => { await new Promise((w) => setTimeout(w, 2500)); await r.continue().catch(() => {}); });
    await o.chat(p); await bis(() => da(mp), 15000);
    pruefe('6.2 Vor dem Laden der eigenen Auswahl gesperrt', (await mp.getByTestId('antwort-3').getAttribute('aria-disabled')) === 'true');
    await p.unroute(/rest\/v1\/chat_antworten/); await mp.getByTestId('antwort-3').click();
    pruefe('6.2 Danach ergänzt ein Tipp die Auswahl', !!(await bis(async () => (await gewaehlt()) === '0,3,5,11', 15000)) && !!(await bis(async () => (await zahl(`select count(*)::int n from chat_antworten a join messages m on m.id=a.message_id where m.chat_id='${o.ZWEI}' and a.user_id='${DU}' and cardinality(a.auswahl)=4`)) === 1)), await gewaehlt());
    const [z] = await sql(`select krypto, coalesce(text,'') text from messages where chat_id='${o.ZWEI}' order by created_at limit 1`);
    pruefe('6.5 Nachricht ist verschlüsselt, Textspalte leer', Number(z.krypto) > 0 && z.text === '', JSON.stringify(z));
    pruefe('6.5 Kein Prüfwort in der ganzen Datenbank', !inDerDatenbank([f, a, b, c, m]).length, inDerDatenbank([f, a, b, c, m]).join());
    pruefe('6.5 Kein Prüfwort in den Protokollen', !inDenLogs([f, a, b, c, m], o.seit).length);
    pruefe('Keine Mitteilung durch Karte oder Stimme', (await zahl(`select count(*)::int n from notifications where user_id in ('${ICH}','${DU}') and created_at >= '${o.seit}' and art not in ('follow','beitritt')`)) === 0);
    // Bei langem Druck: Abstimmung nicht bearbeitbar, sonst wechselte die Frage unter den Stimmen.
    await ms.getByTestId('antwort-3').click({ delay: 700 });
    pruefe('Abstimmung hat kein „Bearbeiten“', !!(await bis(() => da(text(s, 'Zurücknehmen')))) && !(await da(text(s, 'Bearbeiten'))));
    await text(s, 'Zurücknehmen').click();
    pruefe('Zurückgenommen: Stimmen sind gelöscht', !!(await bis(async () => (await zahl(`select count(*)::int n from chat_antworten x join messages y on y.id=x.message_id where y.chat_id='${o.ZWEI}' and y.deleted_at is not null`)) === 0 && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}' and deleted_at is not null`)) === 1)));
  }),

  ereignis: mit(async (o, g) => {
    const { s, p } = o; const [n, ort, info, neu] = [wort(), wort(), wort(), wort()];
    await o.chat(s); await o.chat(p);
    await plus(s, 'ereignis'); await id(s, 'ereignis-name').fill(n);
    await id(s, 'beginn-tag').click(); await id(s, 'monat-weiter').click(); await id(s, 'tag-15').click();
    await id(s, 'ereignis-ende').click(); await id(s, 'ereignis-ort').fill(ort); await id(s, 'ereignis-info').fill(info + '\nzweite Zeile');
    await s.waitForTimeout(500);
    await A.bilder(`m23-6-formular-${g}`);
    await id(s, 'karte-senden').click();
    const ks = karte(s, 'ereignis', n), kp = karte(p, 'ereignis', n);
    pruefe('6.3 Karte mit Datum, Ende, Ort, Beschreibung', !!(await bis(() => da(kp), 15000)) && /15\.\d\d\.\d{4}, \d\d:00 – \d\d:00 Uhr/.test(await kp.innerText()) && (await kp.innerText()).includes(ort) && (await kp.innerText()).includes('zweite Zeile'), await kp.innerText().catch(() => ''));
    await kp.getByTestId('zusage-0').click();
    pruefe('6.4 Zusage kommt an', !!(await bis(async () => (await etikett(ks.getByTestId('zusage-0'))) === 'Dabei, 1', 15000)));
    await kp.getByTestId('zusage-1').click();
    pruefe('6.4 Zusage geändert', !!(await bis(async () => (await etikett(ks.getByTestId('zusage-1'))) === 'Vielleicht, 1' && (await etikett(ks.getByTestId('zusage-0'))) === 'Dabei, 0', 15000)));
    pruefe('6.4 Nur der Ersteller kann ändern und absagen', !(await da(kp.getByTestId('ereignis-aendern'))) && !(await da(kp.getByTestId('ereignis-absagen'))) && await da(ks.getByTestId('ereignis-aendern')));
    await p.evaluate(() => { navigator.canShare = undefined; });
    const datei = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await kp.getByTestId('ereignis-kalender').click();
    const ics = fs.readFileSync(await (await datei).path(), 'utf8');
    pruefe('6.4 Kalenderdatei', ics.includes(`SUMMARY:${n}`) && ics.includes(`LOCATION:${ort}`) && /DTSTART:\d{8}T\d{6}Z/.test(ics) && ics.includes('STATUS:CONFIRMED'), ics);
    await A.bilder(`m23-6-ereignis-${g}`);
    await ks.getByTestId('ereignis-aendern').click(); await bis(async () => (await id(s, 'ereignis-name').inputValue()) === n);
    pruefe('6.4 Ändern ist vorausgefüllt', (await id(s, 'ereignis-ort').inputValue()) === ort);
    await id(s, 'ereignis-name').fill(neu); await id(s, 'karte-senden').click();
    pruefe('6.4 Änderung kommt an, Zusage bleibt', !!(await bis(() => da(karte(p, 'ereignis', neu)), 15000)) && (await etikett(karte(p, 'ereignis', neu).getByTestId('zusage-1'))) === 'Vielleicht, 1');
    // Zweites Gerät ohne Nachricht vom neuen Stand: Die Datenbank vergleicht die Fassung.
    const s3 = await o.ctx.newPage(); await o.chat(s3); await bis(() => da(karte(s3, 'ereignis', neu)), 15000); await karte(s3, 'ereignis', neu).getByTestId('ereignis-aendern').click(); await id(s3, 'ereignis-ort').fill(wort());
    await s3.route(/rest\/v1\/messages/, (r) => (r.request().method() === 'GET' && !/krypto/.test(r.request().url().split('&')[0]) ? r.abort() : r.continue())); await s3.routeWebSocket(/realtime/, () => {}).catch(() => {});
    await karte(s, 'ereignis', neu).getByTestId('ereignis-aendern').click(); await id(s, 'ereignis-ort').fill(ort); await id(s, 'ereignis-info').fill(info + ' neu'); await id(s, 'karte-senden').click(); await bis(async () => !(await da(id(s, 'karte-senden'))));
    await id(s3, 'karte-senden').click();
    pruefe('6.4 Veraltete Fassung wird nicht gespeichert', !!(await bis(() => da(text(s3, 'Das Ereignis wurde inzwischen geändert. Bitte öffne es noch einmal.')), 10000)) && (await karte(s, 'ereignis', neu).innerText()).includes(info + ' neu'), await id(s3, 'karte-fehler').innerText().catch(() => 'kein Satz')); await s3.close();
    // Zweites Gerät desselben Kontos steht noch im Formular, während hier abgesagt wird.
    const s2 = await o.ctx.newPage(); await o.chat(s2); await bis(() => da(karte(s2, 'ereignis', neu)), 15000); await karte(s2, 'ereignis', neu).getByTestId('ereignis-aendern').click(); await id(s2, 'ereignis-name').fill(wort());
    await karte(s, 'ereignis', neu).getByTestId('ereignis-absagen').click(); await text(s, 'Ereignis absagen').click();
    await bis(() => da(karte(p, 'ereignis', neu).getByText('Abgesagt')), 15000); await s2.waitForTimeout(6000); await id(s2, 'karte-senden').click();
    pruefe('6.4 Zweites Gerät überschreibt die Absage nicht', !!(await bis(() => da(text(s2, 'Dieses Ereignis ist inzwischen abgesagt.')))), await id(s2, 'karte-fehler').innerText().catch(() => 'kein Satz')); await s2.close();
    pruefe('6.4 Absage sehen beide', !!(await bis(() => da(karte(p, 'ereignis', neu).getByText('Abgesagt')), 15000)) && await da(karte(s, 'ereignis', neu).getByText('Abgesagt')) && !(await da(karte(s, 'ereignis', neu).getByTestId('ereignis-aendern'))) && !(await da(karte(p, 'ereignis', neu).getByTestId('zusage-0'))));
    await A.bilder(`m23-6-absage-${g}`);
    pruefe('6.5 Kein Prüfwort in der Datenbank, auch nicht nach Ändern und Absagen', !inDerDatenbank([n, ort, info, neu]).length, inDerDatenbank([n, ort, info, neu]).join());
    pruefe('6.5 Kein Prüfwort in den Protokollen', !inDenLogs([n, ort, info, neu], o.seit).length);
    await id(p, 'chat-zurueck').click();
    pruefe('Vorschau in der Chatliste ist eine Zeile', !!(await bis(() => da(p.getByText(`📅 Abgesagt: ${neu}`).filter({ visible: true }).first()))));
  }),

  gruppe: mit(async (o, g) => {
    const { s, p } = o; const f = wort();
    await o.chat(s, o.VIELE); await o.chat(p, o.VIELE);
    await id(s, 'chat-anhang').click();
    pruefe('Gruppe: Abstimmung und Ereignis ja, Standortanfrage nein', await da(id(s, 'anhang-abstimmung')) && await da(id(s, 'anhang-ereignis')) && !(await da(id(s, 'anhang-standortAnfragen'))));
    await id(s, 'blatt-zurueck').click(); await bis(async () => !(await da(id(s, 'anhang-abstimmung'))));
    await umfrage(s, f, ['Rot', 'Blau']);
    const ks = karte(s, 'abstimmung', f), kp = karte(p, 'abstimmung', f); await bis(() => da(kp), 15000);
    pruefe('6.2 Vor der Stimme steht da, dass alle sie sehen', (await kp.innerText()).includes('Alle hier sehen, wer wie stimmt'));
    await kp.getByTestId('antwort-0').click(); await bis(() => da(ks.getByTestId('karte-wer')), 15000); await ks.getByTestId('karte-wer').click();
    pruefe('6.2 Wer wie gestimmt hat', !!(await bis(() => da(text(s, 'Rot · 1')))) && await da(text(s, o.partner)) && await da(text(s, 'Blau · 0')));
    await A.bilder(`m23-6-wer-${g}`); await id(s, 'blatt-zurueck').click();
    pruefe('Gegenprobe: In der Gruppe steht die Frage im Klartext', inDerDatenbank([f]).length === 1);
    // Unterthema: gleiche Karten, Ereignis änderbar.
    await o.kanal(s); await o.kanal(p); const kf = wort(), ke = wort(), kn = wort();
    await umfrage(s, kf, ['Ja', 'Nein'], true); const kk = karte(p, 'abstimmung', kf); await bis(() => da(kk), 15000);
    await kk.getByTestId('antwort-0').click(); await kk.getByTestId('antwort-1').click();
    pruefe('Unterthema: Mehrfachwahl kommt an', !!(await bis(async () => (await etikett(karte(s, 'abstimmung', kf).getByTestId('antwort-1'))) === 'Nein, 1 Stimme' && (await etikett(karte(s, 'abstimmung', kf).getByTestId('antwort-0'))) === 'Ja, 1 Stimme', 15000)));
    await plus(s, 'ereignis'); await id(s, 'ereignis-name').fill(ke); await id(s, 'karte-senden').click(); await bis(() => da(karte(p, 'ereignis', ke)), 15000);
    await karte(p, 'ereignis', ke).getByTestId('zusage-2').click();
    await karte(s, 'ereignis', ke).getByTestId('ereignis-aendern').click(); await id(s, 'ereignis-name').fill(kn); await id(s, 'karte-senden').click();
    pruefe('Unterthema: Änderung kommt an, ohne Neuladen', !!(await bis(() => da(karte(p, 'ereignis', kn)), 15000)) && (await etikett(karte(p, 'ereignis', kn).getByTestId('zusage-2'))) === 'Nicht dabei, 1');
    await karte(s, 'ereignis', kn).getByTestId('ereignis-absagen').click(); await text(s, 'Ereignis absagen').click();
    pruefe('Unterthema: Absage kommt an', !!(await bis(() => da(karte(p, 'ereignis', kn).getByText('Abgesagt')), 15000)));
    await A.bilder(`m23-6-kanal-${g}`);
  }),

  anfrage: mit(async (o, g) => {
    const { s, p } = o; await o.chat(s); await o.chat(p);
    const as = () => s.getByTestId('karte-standortanfrage').filter({ visible: true }).last(), ap = () => p.getByTestId('karte-standortanfrage').filter({ visible: true }).last();
    const stand = (l) => l.getByTestId('anfrage-stand').innerText().catch(() => '');
    await plus(s, 'standortAnfragen');
    pruefe('6.6 Karte bei beiden', !!(await bis(async () => (await stand(as())) === 'Wartet auf Antwort', 15000)) && !!(await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000)));
    pruefe('6.8 Nur der Absender kann zurücknehmen, nur der Gefragte antworten', await da(as().getByTestId('anfrage-zuruecknehmen')) && !(await da(as().getByTestId('anfrage-annehmen'))) && !(await da(ap().getByTestId('anfrage-zuruecknehmen'))));
    await A.bilder(`m23-6-anfrage-${g}`);
    await plus(s, 'standortAnfragen');
    pruefe('6.8 Zweite Anfrage wird nicht gestapelt', !!(await bis(() => da(s.getByText('Deine letzte Anfrage ist noch offen.').last()))) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}' and hinweis='standortanfrage'`)) === 1);
    await as().getByTestId('anfrage-zuruecknehmen').click();
    pruefe('6.8 Zurückgenommen, beide sehen es', !!(await bis(async () => (await stand(ap())) === 'Zurückgenommen', 15000)) && (await stand(as())) === 'Du hast die Anfrage zurückgenommen' && !(await da(ap().getByTestId('anfrage-annehmen'))));
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-ablehnen')), 15000); await ap().getByTestId('anfrage-ablehnen').click();
    pruefe('6.7 Abgelehnt, beide sehen es', !!(await bis(async () => (await stand(as())) === 'Abgelehnt', 15000)) && (await stand(ap())) === 'Du hast abgelehnt');
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000);
    await ap().getByTestId('anfrage-annehmen').click(); await text(p, '1 Stunde').click();
    pruefe('6.7 Angenommen mit Dauer, beide sehen es', !!(await bis(async () => (await stand(as())) === 'Angenommen, 1 Stunde', 15000)) && !!(await bis(async () => (await stand(ap())) === 'Du hast angenommen, 1 Stunde')));
    pruefe('6.7 Die Live-Freigabe läuft', !!(await bis(() => da(text(p, 'Du teilst deinen Live-Standort')))) && !!(await bis(() => da(text(s, '51.50000, 7.40000')), 20000)));
    await A.bilder(`m23-6-angenommen-${g}`);
    pruefe('Keine Mitteilung durch die Anfrage', (await zahl(`select count(*)::int n from notifications where user_id in ('${ICH}','${DU}') and created_at >= '${o.seit}' and art not in ('follow','beitritt')`)) === 0);
    // Wer schon teilt und noch einmal annimmt: Die neue Freigabe löst die alte ab.
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000); await ap().getByTestId('anfrage-annehmen').click(); await text(p, '15 Minuten').click();
    pruefe('6.7 Annehmen bei laufender Freigabe', !!(await bis(async () => (await stand(as())) === 'Angenommen, 15 Minuten', 20000)) && !!(await bis(() => da(text(p, 'Du teilst deinen Live-Standort')))));
    // Zurückgenommen, während die Dauer schon zur Wahl steht: Die laufende Freigabe bleibt.
    const laeuft = () => zahl(`select count(*)::int n from intern.live_standorte where chat_id='${o.ZWEI}' and aktiv_bis > now()`);
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000); await ap().getByTestId('anfrage-annehmen').click(); await as().getByTestId('anfrage-zuruecknehmen').click(); await bis(async () => /zurückgenommen/.test(await stand(as()))); await text(p, '1 Stunde').click();
    pruefe('6.7 Gescheitertes Annehmen beendet die laufende Freigabe nicht', !!(await bis(() => da(p.getByText('Diese Anfrage ist nicht mehr offen.').last()))) && !!(await bis(() => da(text(p, 'Du teilst deinen Live-Standort')))) && (await laeuft()) === 1);
    await p.waitForTimeout(6000); pruefe('… und sie sendet weiter', (await laeuft()) === 1 && await da(text(p, 'Du teilst deinen Live-Standort')));
    // Beenden scheitert, während eine zweite Anfrage angenommen wird, und dann scheitert auch die: Die Leiste sagt es, statt „Du teilst“ zu behaupten.
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000);
    await p.route(/rpc\/live_standort_beenden/, (r) => r.abort()); let los; const halt = new Promise((w) => { los = w; });
    await p.route(/rpc\/standortanfrage_annehmen/, async (r) => { await halt; await r.abort(); });
    await ap().getByTestId('anfrage-annehmen').click(); await text(p, '1 Stunde').click(); await bis(() => da(text(p, 'Ortung startet …'))); await text(p, 'Teilen beenden').click(); await p.waitForTimeout(1500); los();
    pruefe('6.7 Beenden und Annehmen gescheitert: Die Leiste sagt die Wahrheit', !!(await bis(() => da(text(p, 'Freigabe konnte nicht bestätigt beendet werden')))) && !(await da(text(p, 'Du teilst deinen Live-Standort'))));
    await p.unroute(/rpc\/live_standort_beenden/); await p.unroute(/rpc\/standortanfrage_annehmen/); await as().getByTestId('anfrage-zuruecknehmen').click();
    await text(p, 'Teilen beenden').click(); await bis(async () => !(await da(text(p, 'Teilen beenden')))); pruefe('6.7 Teilen beenden wirkt', !!(await bis(async () => (await laeuft()) === 0)));
    // Ohne Ortungserlaubnis bleibt die Anfrage offen.
    await s.waitForTimeout(1100); await plus(s, 'standortAnfragen'); await bis(() => da(ap().getByTestId('anfrage-annehmen')), 15000); await o.pctx.clearPermissions(); await ap().getByTestId('anfrage-annehmen').click(); await text(p, '15 Minuten').click(); await p.waitForTimeout(2500);
    pruefe('6.7 Ortung verweigert: Anfrage bleibt offen', (await stand(as())) === 'Wartet auf Antwort');
    await id(p, 'chat-zurueck').click();
    pruefe('Chatliste nennt die Anfrage', !!(await bis(() => da(p.getByText('Fragt nach deinem Standort').filter({ visible: true }).first()))));
  }),

  schutz: mit(async (o) => {
    const { s, p } = o; await o.chat(s); await o.chat(p); const f = wort();
    await umfrage(s, f, ['x', 'y']); await bis(() => da(karte(p, 'abstimmung', f)), 15000);
    await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${ICH}','${DU}','messenger') returning user_id`);
    await karte(p, 'abstimmung', f).getByTestId('antwort-0').click();
    pruefe('Blockiert: Stimme zählt nicht, Anzeige geht zurück', !!(await bis(async () => (await etikett(karte(p, 'abstimmung', f).getByTestId('antwort-0'))) === 'x, 0 Stimmen', 15000)) && (await zahl(`select count(*)::int n from chat_antworten where user_id='${DU}' and message_id in (select id from messages where chat_id='${o.ZWEI}')`)) === 0);
    await plus(p, 'standortAnfragen');
    pruefe('Blockiert: keine Anfrage, neutraler Satz', !!(await bis(() => da(p.getByText('Hier lässt sich kein Standort anfragen.').last()))) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}' and hinweis='standortanfrage'`)) === 0);
    pruefe('Blockiert: keine Mitteilung', (await zahl(`select count(*)::int n from notifications where user_id='${ICH}' and actor_id='${DU}' and created_at >= '${o.seit}' and art not in ('follow','beitritt')`)) === 0);
    await sql(`delete from blocks where user_id='${ICH}' and blocked_user_id='${DU}' returning user_id`);
    await sql(`delete from contacts where user_id='${ICH}' and contact_id='${DU}' returning user_id`);
    await p.waitForTimeout(4000); await plus(p, 'standortAnfragen');
    pruefe('Einseitiger Kontakt: keine Anfrage', !!(await bis(() => da(p.getByText('Hier lässt sich kein Standort anfragen.').last()))) && (await zahl(`select count(*)::int n from location_requests where chat_id='${o.ZWEI}'`)) === 0);
    // Gesperrter Chat: die Vorschau verrät nichts.
    await sql(`update chat_members set is_locked=true where chat_id='${o.ZWEI}' and user_id='${DU}' returning user_id`);
    await p.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(p); await p.waitForTimeout(2500);
    pruefe('Chatsperre: Frage steht nicht in der Liste', !(await p.locator('body').innerText()).includes(f));
  }),

  stellen: mit(async (o, g) => {
    const { s, p } = o; await o.chat(s); await o.chat(p); const w = wort();
    await id(s, 'chat-eingabe').fill(`${w} am 24.07.2027 um 18:30 Uhr, ruf an: 0151 23456789`); await id(s, 'chat-senden').click();
    const tel = p.getByTestId('stelle-telefon').filter({ visible: true }).last(), ter = p.getByTestId('stelle-termin').filter({ visible: true }).last();
    pruefe('6.9 Nummer und Termin sind antippbar', !!(await bis(() => da(tel), 15000)) && (await tel.innerText()) === '0151 23456789' && (await ter.innerText()) === '24.07.2027 um 18:30 Uhr');
    await tel.click(); pruefe('6.9 Anrufen, Kontakt anlegen, Kopieren', !!(await bis(() => da(id(p, 'stelle-anrufen')))) && await da(id(p, 'stelle-kontakt')) && await da(id(p, 'stelle-kopieren')));
    await A.bilder(`m23-6-stelle-${g}`);
    await id(p, 'stelle-kopieren').click(); await p.waitForTimeout(500);
    pruefe('6.9 Kopiert', (await p.evaluate(() => navigator.clipboard.readText()).catch((e) => e.message)) === '015123456789');
    await tel.click(); await id(p, 'stelle-kontakt').click();
    pruefe('6.9 Kontakt anlegen ist vorausgefüllt', !!(await bis(async () => (await p.getByPlaceholder('Telefonnummer').filter({ visible: true }).last().inputValue().catch(() => '')) === '015123456789')));
    await o.chat(p); await ter.click(); await id(p, 'stelle-ereignis').click();
    pruefe('6.9 Termin antippen → Ereignis mit Datum', !!(await bis(async () => (await id(p, 'beginn-tag').innerText()) === 'Sa., 24.07.2027')) && (await id(p, 'beginn-uhr').innerText()) === '18:30');
    await id(p, 'blatt-zurueck').click(); await bis(async () => !(await da(id(p, 'ereignis-name'))));
    await text(p, w, false).click({ delay: 700, position: { x: 3, y: 3 } }); await text(p, 'Ereignis erstellen').click();
    pruefe('6.10 Aus der Nachricht: Name, Datum und Uhrzeit', !!(await bis(async () => (await id(p, 'ereignis-name').inputValue()).startsWith(w))) && (await id(p, 'beginn-uhr').innerText()) === '18:30');
    await id(p, 'karte-senden').click();
    pruefe('6.10 Ereignis geht raus', !!(await bis(() => da(karte(s, 'ereignis', w)), 15000)));
    await id(s, 'chat-eingabe').fill('Hallo ohne Termin'); await id(s, 'chat-senden').click(); await bis(() => da(text(p, 'Hallo ohne Termin')), 15000);
    await text(p, 'Hallo ohne Termin').click({ delay: 700 });
    pruefe('6.10 Ohne Datum kein „Ereignis erstellen“', !!(await bis(() => da(text(p, 'Antworten')))) && !(await da(text(p, 'Ereignis erstellen'))));
  }),
});
