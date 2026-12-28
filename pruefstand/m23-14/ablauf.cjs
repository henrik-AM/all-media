/** Kasten 14 am Gerät, lokale Supabase, Prüfplatz 1: planen, ansehen, ändern, zustellen bei beendeter App, löschen. PLATTFORM=ios|android NUR=… */
const { execFileSync } = require('node:child_process');
const G = require('./geraet.cjs');
const { PLAETZE } = require('../../app/test/_kontenpool'); // Der Emulator ist als @test angemeldet: dort sind die Rollen getauscht.
const P = PLAETZE[1], ICH = G.ANDROID ? P.partnerId : P.pruefId, DU = G.ANDROID ? P.pruefId : P.partnerId;
const CHAT = G.ANDROID ? '14000000-0000-4000-8000-000000000002' : '14000000-0000-4000-8000-000000000001';
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const plan = () => sql(`select krypto || '|' || text || '|' || extract(epoch from faellig)::bigint || '|' || version from intern.geplante_nachrichten where chat_id='${CHAT}'`);
function bestand() {
  sql(`delete from chats c where not is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}');
    delete from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}');
    insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend') on conflict (user_id,contact_id) do update set status='friend';
    insert into chats(id,is_group,created_by) values('${CHAT}',false,'${ICH}'); insert into chat_members(chat_id,user_id) values('${CHAT}','${ICH}'),('${CHAT}','${DU}') on conflict do nothing;`);
  // Das Gegenüber braucht ein Gerät, sonst bliebe es Klartext.
  const k = require('../../gemeinsam/krypto'); k.zufallsquelleSetzen((x, n) => { x.set(require('node:crypto').randomBytes(n)); });
  if (sql(`select count(*) from krypto_schluessel where user_id='${DU}'`) === '0') sql(`insert into krypto_schluessel(user_id,geraet,art,oeffentlich) select '${DU}','geraetelauf',art,'${k.schluesselpaarErzeugen().oeffentlich}' from (select coalesce((select art from krypto_schluessel limit 1),'web') art) x`);
}
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(1200); } };
const chatAuf = async () => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('chat-' + CHAT, 30000); await G.finde('chat-eingabe'); await G.warte(1500); };
const appZu = () => { if (G.ANDROID) G.adb('shell', 'am', 'force-stop', 'host.exp.exponent'); else G.tue('xcrun', ['simctl', 'terminate', G.SIM, 'host.exp.Exponent']); };
const tastaturZu = async () => { if (G.ANDROID && /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method'))) { G.adb('shell', 'input', 'keyevent', '4'); await G.warte(900); } };
/** Walze antippen, bis die Anzeige stimmt; höchstens zwei Zeilen je Tipp, wie ein Finger. */
async function drehe(teil, soll, n) {
  for (let i = 0; i < 45; i++) {
    const uhr = (await G.finde('senden-uhr')).text.match(/(\d\d):(\d\d)/), ist = Number(uhr[teil === 'std' ? 1 : 2]); if (ist === soll) return;
    let weg = soll - ist; if (teil === 'std' && Math.abs(weg) > n / 2) weg = -Math.sign(weg) * 1; weg = Math.max(-2, Math.min(2, weg));
    const w = await G.finde('senden-walze-' + teil); G.punkt(w.x + w.b / 2, w.y + w.h / 2 + (w.h / 5) * weg); await G.warte(650);
  }
  throw new Error('Walze ' + teil + ' erreicht ' + soll + ' nicht');
}
let ziel;
const W = {
  async planen() {
    await chatAuf(); await G.tipp('chat-eingabe'); await G.schreibe('geheimer plan'); await tastaturZu();
    await G.tipp('chat-anhang'); await G.finde('anhang-planen'); await G.warte(600); G.bild('menue'); await G.tipp('anhang-planen'); await G.finde('geplant-text'); await G.warte(800); G.bild('planen');
    pruefe('Entwurf steht im Blatt', (await G.finde('geplant-text')).text.includes('geheimer plan'), G.liste());
    await G.tipp('geplant-text'); await G.warte(1500); G.bild('planen-tastatur'); const t = await G.finde('geplant-text'), k = await G.finde('geplant-speichern'); pruefe('Mit Tastatur: Textfeld über dem Knopf sichtbar', t && k && t.y + 20 < k.y && k.y + k.h < G.B.h, JSON.stringify([t, k]));
    await tastaturZu(); await G.tipp('senden-tag'); await G.finde('monat'); await G.warte(600); G.bild('monat'); await G.tipp('senden-tag');
    await G.tipp('geplant-speichern'); if (await G.finde('geplant-speichern', 1500)) await G.tipp('geplant-speichern', 2000).catch(() => {});
    pruefe('Leiste im Chat', !!(await G.finde('chat-geplant', 15000)), G.liste()); await G.warte(1200); G.bild('leiste'); const z = plan(); pruefe('Auf dem Server nur Geheimtext', /^2\|\|/.test(z), z);
  },
  async aendern() {
    await chatAuf(); await G.tipp('chat-geplant', 15000); pruefe('Nach Neustart lesbar', !!(await G.finde(G.enthaelt('geheimer plan'))), G.liste()); G.bild('liste');
    await G.tipp('geplant-aendern'); await G.tipp('senden-uhr'); await G.finde('senden-walze-min'); await G.warte(500);
    const d = new Date(Date.now() + 150000); d.setSeconds(0, 0); ziel = d; await drehe('std', d.getHours(), 24); G.bild('walze'); await drehe('min', d.getMinutes(), 60);
    // Zog sich das Drehen hin, nur die Minuten nachstellen.
    if (d - Date.now() < 25000) { ziel = new Date(Math.ceil((Date.now() + 45000) / 60000) * 60000); await drehe('min', ziel.getMinutes(), 60); }
    const heute = (await G.finde('geplant-wann')).text; if (!/Heute/.test(heute)) { await G.tipp('senden-tag'); await G.tipp('tag-' + ziel.getDate()); }
    G.bild('aendern'); await G.tipp('geplant-speichern'); await G.finde('geplant-aendern', 15000); const z = plan(); pruefe('Neue Zeit, neu verschlossen', z.split('|')[2] === String(ziel / 1000) && z.split('|')[3] === '2' && z[0] === '2', z + ' ' + ziel.toISOString());
  },
  async zustellung() {
    appZu(); pruefe('Vorher keine Nachricht', sql(`select count(*) from messages where chat_id='${CHAT}'`) === '0');
    await bis(() => sql(`select count(*) from messages where chat_id='${CHAT}'`) !== '0', ziel - Date.now() + 20000);
    const [n, v] = sql(`select count(*), max(extract(epoch from created_at)) from messages where chat_id='${CHAT}' and krypto=2`).split('|'); pruefe('App beendet: pünktlich genau eine', n === '1' && Math.abs(v - ziel / 1000) < 5, `${n} ${v} ${ziel / 1000}`);
    await chatAuf(); pruefe('Danach lesbar im Verlauf, Leiste weg', !!(await G.finde(G.enthaelt('geheimer plan'))) && !(await G.finde('chat-geplant', 1500)), G.liste()); G.bild('zugestellt');
  },
  async loeschen() {
    sql(`delete from intern.geplante_nachrichten where chat_id='${CHAT}'`); await chatAuf(); await G.tipp('chat-anhang'); await G.tipp('anhang-planen'); await G.tipp('geplant-text'); await G.schreibe('doch nicht'); await tastaturZu(); await G.tipp('geplant-speichern'); if (await G.finde('geplant-speichern', 1500)) await G.tipp('geplant-speichern', 2000).catch(() => {});
    await G.tipp('chat-geplant', 15000); await G.tipp('geplant-loeschen'); await G.finde('geplant-loeschen-ja'); await G.warte(500); G.bild('loeschen'); await G.tipp('geplant-loeschen-ja');
    pruefe('Gelöscht, Liste leer', !!(await G.finde('geplant-leer')) && plan() === '', plan()); await G.tipp('blatt-zurueck'); await G.warte(1200); G.bild('leer');
    pruefe('App nimmt danach Tipps an', !!(await G.tipp('chat-anhang')) && !!(await G.finde('anhang-planen')));
  },
};
(async () => {
  // Auch bei Abbruch: Kontakt, Chat und Pläne dieses Laufs wieder weg.
  process.on('exit', () => sql(`delete from intern.geplante_nachrichten where chat_id='${CHAT}'; delete from chats where id='${CHAT}'; delete from contacts where user_id='${ICH}' and contact_id='${DU}'; delete from krypto_schluessel where user_id='${DU}' and geraet='geraetelauf'`));
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(143));
  bestand(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(G.ANDROID ? P.partner : P.pruef, G.ANDROID ? pw.TESTKONTO_PASS : pw.PRUEFKONTO_PASS);
  for (const n of (process.env.NUR || 'planen,aendern,zustellung,loeschen').split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message).slice(0, 2000)); G.bild('abbruch-' + n); } }
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2000)); G.bild('abbruch'); process.exitCode = 2; });
