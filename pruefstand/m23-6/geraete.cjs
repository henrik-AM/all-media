// Zwei Geräte gegeneinander (nur lokale Supabase, Platz 1): iPhone = Prüfkonto, Android = Partner.
// node geraete.cjs <schritt …>
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const I = require('./ios-ui.cjs'), N = require('./android-ui.cjs');
const { konten } = require('../../app/test/_kontenpool');
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qtAc', q], { encoding: 'utf8' }).trim();
const { pruefId: P, partnerId: T } = konten();
const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
const flach = (k, aus = []) => { for (const e of k) { const f = e.frame; if (f && f.width > 0) aus.push({ id: e.AXUniqueId || '', t: [e.AXLabel, e.title, e.AXValue].filter(Boolean).join(' | '), typ: e.type, x: f.x + f.width / 2, y: f.y + f.height / 2, oben: f.y, h: f.height }); flach(e.children || [], aus); } return aus; };
const G = {
  ios: { H: 874, alle: () => { try { return flach(JSON.parse(I.axe('describe-ui'))).filter((e) => e.typ !== 'Application'); } catch { return []; } },
    druck: (e, d = 0.1) => I.axe('touch', '-x', String(Math.round(e.x)), '-y', String(Math.round(e.y)), '--down', '--up', '--delay', String(d)), bild: (n) => I.bild(n),
    text: async (w) => { const { tippen } = require('./ios-tippen.cjs'); await tippen(w); }, wisch: (h) => I.scroll(200, h > 0 ? 620 : 300, 200, h > 0 ? 300 : 620) },
  android: { H: 2400, alle: () => N.elemente().map((e) => ({ id: e.id, t: [e.text, e.info].filter(Boolean).join(' | '), typ: e.art, x: e.x, y: e.y, oben: e.y1, h: e.y2 - e.y1 })),
    druck: (e, d = 0.1) => (d > 0.3 ? N.sh('input', 'swipe', ...[e.x, e.y, e.x, e.y].map((z) => String(Math.round(z))), String(d * 1000)) : N.sh('input', 'tap', String(Math.round(e.x)), String(Math.round(e.y)))), bild: (n) => N.bild(n),
    text: (w) => N.text(w), wisch: (h) => N.sh('input', 'swipe', '540', h > 0 ? '1600' : '900', '540', h > 0 ? '900' : '1600', '400') },
};
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 500)}`); return w; };
const bis = async (f, n = 25) => { for (let i = 0; i < n; i++) { const w = await f(); if (w) return w; await warte(250); } return false; };
const passt = (was) => (e) => (was instanceof RegExp ? was.test(e.t) || was.test(e.id) : e.id === was || e.t === was);
const find = (g, was, f = () => true) => G[g].alle().filter((e) => passt(was)(e) && e.y > 0 && e.y < G[g].H && f(e)).pop();
const da = (g, was, n = 25, f) => bis(() => find(g, was, f), n);
const zeig = (g) => G[g].alle().map((e) => e.t || e.id).filter(Boolean).join(' ¦ ');
// Android läuft im Entwicklermodus (Expo Go behält sonst das alte Bündel); dessen Fehlerstreifen liegt über Leiste und Eingabe.
const streifenWeg = async () => { for (let i = 0; i < 4; i++) { const e = N.elemente().find((x) => /Medienadressen unterschreiben/.test(x.text + x.info)); if (!e) return; N.sh('input', 'tap', '996', String(Math.round(e.y))); await warte(500); } };
const tipp = async (g, was, f, d) => { if (g === 'android') await streifenWeg(); const e = await da(g, was, 30, f); if (!e) throw new Error(`${g}: ${was} fehlt — ${zeig(g).slice(0, 600)}`); G[g].druck(e, d); await warte(700); return e; };
const schreib = async (g, feld, w) => { await tipp(g, feld); await warte(500); await G[g].text(w); await warte(400); };
const weg = () => sql(`delete from blocks where user_id in ('${P}','${T}') and blocked_user_id in ('${P}','${T}'); delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${P}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${T}'); delete from contacts where (user_id='${P}' and contact_id='${T}') or (user_id='${T}' and contact_id='${P}')`);
const neuerChat = () => { weg(); const c = randomUUID(); sql(`insert into contacts(user_id,contact_id,status) values('${P}','${T}','friend'),('${T}','${P}','friend'); insert into chats(id,is_group,created_by) values('${c}',false,'${P}'); insert into chat_members(chat_id,user_id) values('${c}','${P}'),('${c}','${T}') on conflict do nothing`); return c; };
const start = async (g) => {
  if (g === 'ios') { try { I.xcrun('terminate', 'host.exp.Exponent'); } catch {} await warte(800); await require('./auf.cjs')(); } else { N.beenden(); await N.starten(); }
  await da(g, /^bereich-messenger$|(^|, )Messenger/, 80); await warte(1500);
};
const chatAuf = async (g, c) => { await start(g); await tipp(g, /^bereich-messenger$|^Messenger/, (e) => e.y > G[g].H * 0.85); await tipp(g, 'chat-' + c); await da(g, 'chat-anhang'); await warte(800); };
const plus = async (g, p) => { await tipp(g, 'chat-anhang'); await tipp(g, 'anhang-' + p); await warte(700); };
module.exports = { G, P, T, sql, warte, pruefe, bis, find, da, zeig, tipp, schreib, weg, neuerChat, start, chatAuf, plus };
const S = require('./schritte.cjs');
if (require.main === module) (async () => {
  for (const s of process.argv.slice(2)) { console.log(s); try { await S[s](); } catch (e) { pruefe(s + ' läuft durch', false, e.message); for (const g of ['ios', 'android']) try { G[g].bild('fehler-' + s); } catch {} } }
  console.log(`  ${gut} von ${alle}`); process.exit(gut === alle ? 0 : 1);
})();
