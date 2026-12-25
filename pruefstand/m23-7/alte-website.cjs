/* Kasten 6 auf der alten Website (web/public), lokale Supabase, eigene Testkonten. Aufruf aus app/:
   ../scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/m23-6/alte-website.cjs
   Der angelegte Testchat bleibt in der lokalen Testdatenbank stehen. */
const T = '../../app/test/';
const { randomUUID } = require('node:crypto');
const { chromium } = require('../../app/node_modules/playwright-core');
const { konten } = require(T + '_kontenpool');
const { anmelden } = require(T + '_konto');
const { frage } = require(T + '_aufraeumen');
const Karten = require('../../gemeinsam/chatkarten.js');
const { pruefId: ICH, partnerId: DU } = konten();
const BASIS = process.env.BASIS;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 400)}`); };

(async () => {
  const b = await chromium.launch();
  const chat = randomUUID();
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    p.setDefaultTimeout(10000);
    const fehler = [];
    p.on('pageerror', (e) => fehler.push(e.message));
    await p.goto(BASIS);
    const a = await anmelden(p);
    if (!a.ok) throw new Error(a.fehler);
    await frage(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`);
    await frage(`insert into chats(id,is_group,created_by) values('${chat}',false,'${ICH}') returning id`);
    await frage(`insert into chat_members(chat_id,user_id) values('${chat}','${ICH}'),('${chat}','${DU}') on conflict do nothing returning chat_id`);
    const ab = Karten.abstimmungAlsText({ frage: 'Welcher Tag?', antworten: ['Montag', 'Dienstag'], mehrfach: false });
    await frage(`insert into messages(chat_id,sender_id,text,krypto) values('${chat}','${DU}',$t$${ab}$t$,0) returning id`);

    const liste = async () => { await p.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await p.waitForTimeout(1800); };
    const auf = async () => { await p.evaluate((x) => openChat(x), chat); await p.waitForTimeout(1800); };
    const seite = () => p.evaluate(() => document.body.innerText);

    await liste();
    pruefe('Chatliste zeigt die Abstimmung lesbar', /Welcher Tag\?/.test(await seite()), await seite());
    await auf();
    pruefe('Karte als lesbarer Text im Chat', /Welcher Tag\?[\s\S]*Montag[\s\S]*Dienstag/.test(await seite()), await seite());
    await p.locator('[aria-label*="nhang"]').filter({ visible: true }).first().click();
    await p.getByText('Standort anfragen').first().click();
    await p.waitForTimeout(2000);
    const n = (await frage(`select count(*)::int n from location_requests r join messages m on m.id=r.message_id where r.chat_id='${chat}' and m.hinweis='standortanfrage'`))[0].n;
    pruefe('Standortanfrage über das Plus-Menü: eine Zeile, ein Eintrag', n === 1, n + ' ' + (await seite()));
    await liste();
    await p.screenshot({ path: __dirname + '/alt-liste.png' });
    pruefe('Vorschau der Anfrage', (await seite()).includes(Karten.anfrageVorschau(true)), await seite());
    await auf();
    await p.screenshot({ path: __dirname + '/alt-chat.png' });
    const zeilen = await p.evaluate(() => [...document.querySelectorAll('.msg__anruf')].map((x) => x.innerText).join());
    pruefe('Zeile im Chat', /Standort angefragt/.test(zeilen), zeilen);
    pruefe('Keine Seitenfehler', !fehler.length, fehler.join(' | '));
  } catch (e) {
    pruefe('läuft durch', false, e.message);
  } finally {
    await b.close();
  }
  console.log(`  ${gut} von ${alle}`);
  process.exit(gut === alle && alle > 5 ? 0 : 1);
})();
