/** OF Allein 22 am Gerät, lokale Supabase: Galerie nach dem Entsperren (über 500 Nachrichten), Ortsseite über den Bestand hinaus, Anruf ohne Chat, gelöschte erste Nachricht. */
const { execFileSync } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { konten } = require('../../app/test/_kontenpool');
const { foto } = require('../m23-4/aufbau.cjs');
const P = konten(), ICH = P.pruefId, DU = P.partnerId;
const u = (n) => `22200000-0000-4000-8000-0000000${P.platz}00${String(n).padStart(2, '0')}`;
const GR = u(1), CLIP = u(2);
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1500)}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(500); } };
const beide = `not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')`;
const chats = () => Number(sql(`select count(*) from chats c where ${beide}`));
const weg = () => sql(`delete from chats c where c.id='${GR}' or (${beide}) or (not c.is_group and c.created_by='${ICH}' and (select count(*) from chat_members where chat_id=c.id) < 2); delete from intern.anfrage_verbraucht where von in ('${ICH}','${DU}') and an in ('${ICH}','${DU}');
  delete from contacts where user_id in ('${ICH}','${DU}') and contact_id in ('${ICH}','${DU}'); delete from posts where title like 'OF22 %' and user_id='${DU}'; delete from notifications where user_id='${DU}' and actor_id='${ICH}' and art='anfrage'`);
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(800); } };
const auf = async (bereich, ansicht) => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('bereich-' + bereich); if (ansicht) await G.tipp('ansicht-' + ansicht); await G.warte(1500); };
const sieht = async (t, ms = 9000) => !!(await G.finde(G.enthaelt(t), ms));
const tastaturZu = async () => { if (G.ANDROID && /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method'))) { G.adb('shell', 'input', 'keyevent', '4'); await G.warte(900); } };
const erlauben = async () => { for (let i = 0; i < 4; i++) { const k = await G.finde((e) => /^(Allow all|Allow|ALLOW|Zulassen|Alle zulassen|Erlauben|Hinzufügen erlauben|OK|Add Photos Only|Allow Full Access|Vollen Zugriff erlauben)$/i.test(e.text), 2000); if (!k) return; G.punkt(k.x + k.b / 2, k.y + k.h / 2); await G.warte(1200); } };
async function galerie(name) {
  if (G.ANDROID) return (G.adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_id').match(/_id=/g) || []).length;
  G.tue('xcrun', ['simctl', 'launch', G.SIM, 'com.apple.mobileslideshow']); await G.warte(4000);
  for (const t of ['Fortfahren', 'Weiter', 'Nicht jetzt']) { const k = await G.finde((e) => e.text === t, 700); if (k) { G.punkt(k.x + k.b / 2, k.y + k.h / 2); await G.warte(1500); } }
  const kopf = await G.finde((e) => /\d+ (Items|Objekte)/.test(e.text), 8000); if (!kopf) throw new Error('Zahl der Fotos nicht lesbar: ' + G.liste()); const n = Number(kopf.text.match(/(\d+) (Items|Objekte)/)[1]); if (name) G.bild(name); return n;
}
const gruppe = () => sql(`insert into chats(id,is_group,name,bereich,created_by) values('${GR}',true,'AA Gruppe 22','messenger','${ICH}'); insert into chat_members(chat_id,user_id) values('${GR}','${ICH}'),('${GR}','${DU}'); insert into messages(chat_id,sender_id,text) values('${GR}','${DU}','Start')`);
/** Kontaktinfo ohne Zweierchat: über die Mitgliederliste einer gemeinsamen Gruppe. */
const kontakt = async () => { await auf('messenger', 'chats'); await G.rolle('chat-' + GR); await G.tipp('chat-' + GR); await G.warte(1500); await G.tipp('chat-kopf-name'); await G.warte(1500); await G.rolle('gruppe-mitglied-' + DU); await G.tipp('gruppe-mitglied-' + DU); await G.finde(G.enthaelt('Audioanruf'), 12000); await G.warte(900); };

const W = {
  async galerie() {
    gruppe();
    await auf('messenger', 'chats'); await G.tipp('chat-' + GR); await G.warte(1500); await G.tipp('chat-kopf-name'); await G.finde(G.enthaelt('Benachrichtigungen'), 12000); await G.warte(700);
    await G.rolle(G.enthaelt('In Fotos speichern')); await G.tipp(G.enthaelt('In Fotos speichern')); await G.warte(900); await G.tipp('chatwahl-an'); await G.warte(1500); await erlauben(); await G.warte(1500); G.bild('galerie-an');
    // iOS liest den Wert der Zeile nicht vor; dort belegen ihn Bild und die Fotos unten.
    if (G.ANDROID) pruefe('Schalter steht auf An', await (async () => { const z = await G.finde((e) => e.text === 'In Fotos speichern', 4000); return z && !!(await G.finde((e) => e.text === 'An' && Math.abs(e.y - z.y) < z.h, 4000)); })(), G.liste());
    const vor = await galerie('galerie-vorher');
    sql(`update chat_members set is_locked=true where chat_id='${GR}' and user_id='${ICH}'`);
    const bilder = []; for (let i = 0; i < 4; i++) bilder.push(await foto(DU, `of22-${Date.now()}-${i}.png`));
    // Drei Fotos, dann 700 Texte, dann noch eines: Die jüngsten 500 enthalten nur das letzte.
    sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,created_at) values ${bilder.slice(0, 3).map((b, i) => `('${GR}','${DU}','Foto','image','${b}', now() + interval '${i} milliseconds')`).join()};
      insert into messages(chat_id,sender_id,text,created_at) select '${GR}','${DU}','Text '||n, now() + (n * 5 || ' milliseconds')::interval from generate_series(1,700) n;
      insert into messages(chat_id,sender_id,text,media_type,media_url,created_at) values('${GR}','${DU}','Foto','image','${bilder[3]}', now() + interval '4 seconds')`);
    await auf('messenger', 'chats'); await G.warte(8000); pruefe('Gesperrt: nichts landet in der Galerie', (await galerie()) === vor, `${vor}`);
    sql(`update chat_members set is_locked=false where chat_id='${GR}' and user_id='${ICH}'`); await auf('messenger', 'chats'); await G.warte(G.ANDROID ? 5000 : 15000); let n = 0; if (G.ANDROID) await bis(async () => (n = await galerie()) >= vor + 4, 60000); await G.warte(4000); n = await galerie('galerie-nachher');
    pruefe('Entsperrt: alle vier Fotos, auch die vor den jüngsten 500 Nachrichten', n === vor + 4, `${vor} → ${n}`);
    await auf('messenger', 'chats'); await G.warte(12000); n = await galerie(); pruefe('Neustart: nichts doppelt', n === vor + 4, `${vor} → ${n}`);
    await auf('messenger', 'chats'); await G.warte(3000); sql(`insert into messages(chat_id,sender_id,text,media_type,media_url) values('${GR}','${DU}','Foto','image','${await foto(DU, `of22-${Date.now()}-n.png`)}')`); await G.warte(10000); n = await galerie('galerie-neu');
    pruefe('Ein neues Foto kommt genau einmal dazu', n === vor + 5, `${vor} → ${n}`);
  },
  async anruf() {
    sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend')`); gruppe();
    await kontakt(); await G.tipp(G.enthaelt('Audioanruf')); pruefe('Anruf ohne Chat: Grund', await sieht('Schreib zuerst eine Nachricht'), G.liste()); G.bild('anruf');
    pruefe('Kein Chat, keine Mitteilung', chats() === 0 && sql(`select count(*) from notifications where user_id='${DU}' and actor_id='${ICH}' and art='anfrage'`) === '0', chats());
    await kontakt(); await G.tipp((e) => /(^|, )Nachricht$/.test(e.text)); await G.finde('chat-eingabe', 15000); await G.warte(2500); await G.tipp('chat-eingabe'); await G.schreibe('meine eine'); await G.tipp('chat-senden');
    const eine = () => Number(sql(`select count(*) from messages m join chats c on c.id=m.chat_id where ${beide} and m.sender_id='${ICH}'`)); pruefe('Danach geht die erste Nachricht', !!(await bis(() => eine() === 1)), eine());
    // Über die Schnittstelle gelöscht: das Feld bleibt zu.
    sql(`begin; select set_config('request.jwt.claims','{"sub":"${ICH}","role":"authenticated"}',true); set local role authenticated; delete from messages where sender_id='${ICH}' and chat_id in (select c.id from chats c where ${beide}); commit`); await tastaturZu();
    const c = sql(`select c.id from chats c where ${beide}`); await auf('messenger', 'chats'); await G.rolle('chat-' + c); await G.tipp('chat-' + c); await G.warte(3500);
    // iOS meldet das gesperrte Feld als bedienbar: wirklich tippen.
    await G.tipp('chat-eingabe'); await G.schreibe('nochmal'); const feld = await G.finde('chat-eingabe', 5000); pruefe('Gelöscht: Schreibfeld bleibt gesperrt', eine() === 0 && (await sieht('Warte')) && !/nochmal/i.test(feld?.text ?? ''), `${eine()} ${JSON.stringify(feld)}`); await tastaturZu(); G.bild('geloescht');
  },
  async ort() {
    const o = sql(`select name from places where name='Hamburger Hafen'`);
    sql(`insert into posts(user_id,kind,title,description,created_at) select '${DU}','post','OF22 Füller','Füller', now() - (n || ' seconds')::interval from generate_series(1,320) n; insert into posts(id,user_id,kind,title,description,location,created_at,views) values('${CLIP}','${DU}','clip','OF22 alter Clip','c','${o}','2020-01-01',99999999)`);
    await auf('videos', 'search'); await G.warte(1500); const feld = await G.finde((e) => /TextField|EditText|SearchField/.test(e.typ), 8000); G.punkt(feld.x + feld.b / 2, feld.y + feld.h / 2); await G.warte(900); await G.schreibe('hamburger'); await G.warte(1500); await tastaturZu(); G.bild('ort-suche');
    const treffer = (e) => e.text.includes(o) && !/TextField|EditText/.test(e.typ) && e.y > G.B.h * 0.12;
    // Auf iOS schließt der erste Tipp nur die Tastatur.
    for (let i = 0; i < 2 && !(await G.finde(G.enthaelt('Alle Fotos'), i ? 12000 : 300)); i++) { await G.tipp(treffer); await G.finde(G.enthaelt('Alle Fotos'), 6000); } await G.warte(2500);
    for (let i = 0; i < 8 && !(await G.finde(G.enthaelt('OF22 alter Clip'), 800)); i++) { G.wische(0.8, 0.35); await G.warte(700); } pruefe('Alter Clip von 2020 steht auf der Ortsseite', await sieht('OF22 alter Clip', 3000), G.liste()); G.bild('ort');
    await G.tipp(G.enthaelt('OF22 alter Clip')); await G.warte(3000); pruefe('… und öffnet', (await sieht('OF22 alter Clip')) && !(await G.finde(G.enthaelt('Querformat →'), 800)), G.liste()); G.bild('ort-clip');
  },
};
(async () => {
  weg(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of process.env.NUR.split(',')) { console.log('\n' + n); weg(); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { G.bild('abbruch-' + n); } catch { /* egal */ } } }
  weg(); console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { weg(); console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
