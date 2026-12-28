/**
 * Rollen im langen Chat am Gerät (OF Allein 24, Fälle 1 bis 7 und 9 bis 11 aus lauf3-Z1.md). Fall 8 prüft of24:fundstelle,
 * das Unterthema of23. PLATTFORM=ios|android NUR=lesen,zitat,lang RUNDEN=3
 */
process.env.BILD_ORDNER = __dirname;
const { randomUUID } = require('node:crypto'); const { execFileSync } = require('node:child_process');
const G = require('../m23-14/geraet.cjs'); const P = require('../../app/test/_kontenpool').konten();
const ICH = P.pruefId, DU = P.partnerId;
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1200)}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(700); } };
/** Nummern der Zeilen im Bild, klein = jung. Die Zahl im Text ist die Stelle im Verlauf. */
const sicht = async () => {
  for (let i = 0; i < 8; i++) {
    try {
      const xs = G.elemente(), k = xs.find((e) => e.id === 'chat-kopf'), f = xs.filter((e) => e.id === 'chat-eingabe').pop(); const von = k ? k.y + k.h : G.B.h * 0.12, bisY = f ? f.y : G.B.h * 0.9;
      const n = xs.filter((e) => e.y + e.h > von + 4 && e.y < bisY - 4).flatMap((e) => [...e.text.matchAll(/\bZ(\d+)\b/g)].map((t) => Number(t[1])));
      if (n.length) return { jung: Math.min(...n), alt: Math.max(...n) };
    } catch { /* Ansicht im Umbau */ }
    await G.warte(400);
  }
  return null;
};
const zeig = (s) => (s ? `Z${s.jung}–Z${s.alt}` : 'keine Zeile');
/** ms: Dauer des Zugs; kurz = mit Schwung. */
const zug = (von, nach, ms) => { const a = [G.B.b / 2, G.B.h * von, G.B.b / 2, G.B.h * nach].map((n) => String(Math.round(n))); if (G.ANDROID) G.adb('shell', 'input', 'swipe', ...a, String(ms)); else G.axe('swipe', '--start-x', a[0], '--start-y', a[1], '--end-x', a[2], '--end-y', a[3], '--duration', String(ms / 1000)); };
const tastaturDa = () => (G.ANDROID ? /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method')) : G.elemente().some((e) => /^(space|Leerzeichen|Leertaste)$/i.test(e.text) || e.id === 'space'));
const tastaturZu = async () => { if (!tastaturDa()) return; if (G.ANDROID) G.adb('shell', 'input', 'keyevent', '4'); else G.punkt(3, G.B.h * 0.3); await G.warte(1200); };
/** Steht der Text ganz über dem Eingabefeld? */
const imBild = (t, ms = 15000) => bis(() => { try { const xs = G.elemente(), f = xs.filter((e) => e.id === 'chat-eingabe').pop(), e = xs.filter((x) => x.text.includes(t) && x.id !== 'chat-eingabe').pop(); return !!e && e.y > G.B.h * 0.08 && e.y + e.h <= (f ? f.y : G.B.h * 0.92) + 6; } catch { return false; } }, ms);
const schreibt = (c, t) => sql(`insert into messages(chat_id,sender_id,text) values('${c}','${DU}','${t}')`);
const schreibt2 = (k, t) => sql(`insert into community_channel_messages(channel_id,sender_id,text) values('${k}','${DU}','${t}')`);
async function mitChat(f) {
  const C = randomUUID();
  try {
    sql(`insert into chats(id,is_group,name,created_by) values('${C}',true,'AA Rollen','${ICH}'); insert into chat_members(chat_id,user_id) values('${C}','${ICH}'),('${C}','${DU}') on conflict do nothing;
      insert into messages(chat_id,sender_id,text,created_at) select '${C}','${DU}','Z'||i||repeat(' Wort', (i*37)%60), now()-(i||' minutes')::interval from generate_series(1,400) i`);
    await f(C);
  } finally { sql(`delete from chats where id='${C}'`); }
}
const auf = async (C) => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('bereich-messenger'); await G.tipp('chat-' + C, 20000); await G.finde('chat-eingabe', 15000); await G.warte(3500); };

const W = {
  async lesen() {
    const n = Number(process.env.RUNDEN || 3);
    for (let r = 1; r <= n; r++) await mitChat(async (C) => {
      const R = `Runde ${r}: `, foto = (b) => { if (r === 1) G.bild(b); }; await auf(C);
      let s = await sicht(); pruefe(R + 'Öffnen steht am Ende', s?.jung === 1 && await imBild('Z1 ', 3000), zeig(s)); foto('1-offen');
      schreibt(C, 'gleich nach dem oeffnen'); pruefe(R + 'Direkt nach dem Öffnen: neue Nachricht ohne Rollen sichtbar', await imBild('gleich nach dem oeffnen'), zeig(await sicht())); foto('1-folgt'); s = await sicht();
      // Android liefert Zahlen erst in Ruhe: nach jedem Zug nachsehen, ob die Liste zurückgesprungen ist.
      const spur = [zeig(s)]; let sprung = 0;
      for (const ms of [900, 900, 900, 150, 150, 700, 120, 120]) { const vor = s; zug(0.32, 0.74, ms); await G.warte(ms < 300 ? 1500 : 500); s = await sicht(); spur.push(zeig(s)); if (!s || (vor && s.alt < vor.alt)) sprung++; }
      pruefe(R + 'Hochziehen, langsam und mit Schwung: kein Sprung nach unten', !sprung && s?.jung > 15, `${sprung} Sprünge: ${spur.join(' ')}`); console.log('  ' + spur.join(' ')); foto('2-oben');
      const gleich = (a, b) => !!a && !!b && Math.abs(a.alt - b.alt) <= 1;
      let vor = s; schreibt(C, 'neu waehrend des lesens'); await G.warte(7000); s = await sicht(); pruefe(R + 'Partner schreibt: Liste bleibt', gleich(vor, s), `${zeig(vor)} → ${zeig(s)}`); foto('3-partner');
      vor = s; await G.tipp('chat-eingabe'); await G.warte(1200); const da = tastaturDa(), mitte = await sicht(); foto('4-tastatur'); await tastaturZu(); s = await sicht();
      pruefe(R + 'Tastatur ging auf und zu', da && !tastaturDa(), `auf ${da}, danach noch da ${tastaturDa()}`);
      // Mit Tastatur ist weniger zu sehen; danach muss dieselbe Stelle wieder im Bild stehen.
      pruefe(R + 'Tastatur auf und zu: Stelle bleibt', !!s && s.jung <= vor.alt && s.alt >= vor.jung && s.jung > 15, `${zeig(vor)} → ${zeig(mitte)} → ${zeig(s)}`); foto('4-tastatur-zu');
      await G.tipp('chat-eingabe'); await G.schreibe('von mir'); await G.tipp('chat-senden'); pruefe(R + 'Senden führt ans Ende', await imBild('von mir'), zeig(await sicht())); await G.warte(1500); foto('5-gesendet');
      const offen = tastaturDa(); schreibt(C, 'bei offener tastatur'); const folgt = await imBild('bei offener tastatur'); pruefe(R + 'Tastatur offen, Partner schreibt: Liste folgt', offen && folgt && tastaturDa(), `Tastatur ${offen}/${tastaturDa()}, sichtbar ${folgt}, ${zeig(await sicht())}`); foto('5-tastatur-folgt'); await tastaturZu();
      pruefe(R + 'Danach steht es ohne Tastatur am Ende', await imBild('bei offener tastatur', 5000), zeig(await sicht()));
      schreibt(C, 'danach von dir'); pruefe(R + 'Unten: neue Nachricht ohne Rollen sichtbar', await imBild('danach von dir'), zeig(await sicht())); foto('6-folgt');
      zug(0.35, 0.72, 600); await G.warte(900); zug(0.35, 0.72, 600); await G.warte(900); const weg = !(await imBild('danach von dir', 800)); for (let i = 0; i < 6; i++) { zug(0.72, 0.32, 250); await G.warte(700); }
      pruefe(R + 'Kurz hochgezogen und selbst zurück ans Ende', weg && await imBild('danach von dir', 4000), `oben gewesen ${weg}, ${zeig(await sicht())}`);
      schreibt(C, 'wieder unten'); pruefe(R + 'Danach folgt die Liste wieder', await imBild('wieder unten'), zeig(await sicht())); foto('7-wieder');
    });
  },
  /** Zitat auf eine Nachricht weit oben: Der Sprung sitzt und bleibt, auch wenn der Partner schreibt. */
  async zitat() {
    await mitChat(async (C) => {
      sql(`insert into messages(chat_id,sender_id,text,reply_to) select '${C}','${DU}','antwort auf altes',id from messages where chat_id='${C}' and text like 'Z250%'`); await auf(C);
      const m = await G.finde((e) => e.text.includes('antwort auf altes') && e.b > 40, 8000); if (!m) throw new Error('Antwort fehlt\n' + G.liste()); G.bild('9-zitat');
      const b = await G.finde('antwort-bezug', 2500); if (b) G.punkt(b.x + b.b / 2, b.y + b.h / 2); else { console.log('  Bezug ohne eigene Kennung, tippe oben in die Blase'); G.punkt(m.x + Math.min(m.b / 2, 90), m.y + Math.min(18 * (G.ANDROID ? 2.6 : 1), m.h * 0.3)); }
      const da = () => bis(async () => { const s = await sicht(); return !!s && s.jung <= 250 && s.alt >= 250; }, 15000); pruefe('Zitat antippen: Z250 steht im Bild', await da(), zeig(await sicht())); await G.warte(2500); G.bild('9-ziel');
      const vor = await sicht(); schreibt(C, 'dazwischen'); await G.warte(7000); const s = await sicht(); pruefe('Partner schreibt: Z250 bleibt im Bild', !!s && s.jung <= 250 && s.alt >= 250, `${zeig(vor)} → ${zeig(s)}`); G.bild('9-danach');
    });
  },
  /** iPhone: Tipp auf die Statusleiste rollt die Liste; danach darf sie nicht von selbst zurückspringen. */
  async statusleiste() {
    if (G.ANDROID) { console.log('  nur iPhone'); return; }
    await mitChat(async (C) => {
      await auf(C); for (const ms of [900, 900, 900]) { zug(0.32, 0.74, ms); await G.warte(500); }
      const vor = await sicht(); G.punkt(60, 20); await G.warte(2500); const s = await sicht(); G.bild('10-statusleiste');
      pruefe('Tipp auf die Statusleiste rollt die Liste', !!vor && !!s && s.alt !== vor.alt, `${zeig(vor)} → ${zeig(s)}`);
      // Nachladen älterer Zeilen darf das Bild noch weiter nach oben bringen, aber nie nach unten.
      const spur = [zeig(vor), zeig(s)]; let sprung = 0, letzte = s; for (let i = 0; i < 6; i++) { await G.warte(1500); const n = await sicht(); spur.push(zeig(n)); if (!n || !letzte || n.alt < letzte.alt - 1) sprung++; letzte = n; }
      pruefe('Danach kein Rücksprung nach unten', !sprung, spur.join(' ')); console.log('  ' + spur.join(' '));
      schreibt(C, 'nach der statusleiste'); await G.warte(7000); const n = await sicht(); pruefe('Partner schreibt: Liste bleibt', !!n && !!letzte && n.alt >= letzte.alt - 1, `${zeig(letzte)} → ${zeig(n)}`); G.bild('10-danach');
    });
  },
  /** Schritt 11, iPhone: Suchwort getippt, sofort Tipp auf die Statusleiste. Der Suchsprung (550 ms nach dem Tippen) darf danach nicht mehr kommen. */
  async suchleiste() {
    if (G.ANDROID) { console.log('  nur iPhone'); return; }
    await mitChat(async (C) => {
      sql(`update messages set text='Nadel '||text where chat_id='${C}' and text like 'Z200%'; update messages set text='Kante '||text where chat_id='${C}' and text like 'Z60%'`);
      await auf(C); await G.tipp('chat-kopf-name', 15000); await G.rolle(G.enthaelt('Suchen')); await G.tipp(G.enthaelt('Suchen')); await G.tipp('liste-suche'); await G.schreibe('nadel');
      const treffer = (e) => e.text.includes('Nadel Z200'); await G.rolle(treffer, 0.7, 0.5, 10, 0.8); await G.tipp(treffer); await G.finde('chat-suche-feld', 15000); await G.warte(3500);
      const K = { a: 4, e: 8, k: 14, n: 17, t: 23, l: 15, d: 7 }, wort = (w) => [...Array(8).fill(42), ...[...w].map((z) => K[z])].join(',');
      const schreib = (w, ...dann) => G.axe('batch', '--step', `key-sequence --keycodes ${wort(w)} --delay 0.03`, ...dann.flatMap((d) => ['--step', d]));
      // Gegenprobe: Ohne Tipp auf die Statusleiste springt die Suche zum Treffer.
      await G.tipp('chat-suche-feld'); schreib('kante'); const hin = await bis(async () => { const s = await sicht(); return !!s && s.jung <= 60 && s.alt >= 60; }, 12000); pruefe('Ohne Statusleiste springt die Suche zum Treffer', hin, zeig(await sicht())); G.bild('11-gegenprobe');
      for (const d of [0.05, 0.25, 0.45, 1.2]) {
        await G.tipp('chat-suche-feld'); schreib('nadel'); if (!(await bis(async () => { const s = await sicht(); return !!s && s.jung <= 200 && s.alt >= 200; }, 12000))) { pruefe(`${d} s: Ausgangsstelle Z200`, false, zeig(await sicht())); continue; } await G.warte(1500);
        schreib('kante', `sleep ${d}`, 'touch -x 60 -y 20 --down --up --delay 0.05'); await G.warte(2500); const a = await sicht(); await G.warte(5000); const b = await sicht(), f = (await G.finde('chat-suche-feld', 2000))?.text;
        pruefe(`${d} s nach dem Tippen Statusleiste: Liste steht oben, kein Sprung zum Treffer`, !!a && !!b && a.alt > 210 && b.alt >= a.alt - 1 && /kante/i.test(f || ''), `Feld „${f}“, ${zeig(a)} → ${zeig(b)}`); console.log(`  ${d} s: ${zeig(a)} → ${zeig(b)}`); if (d === 0.25) G.bild('11-suche-statusleiste');
      }
    });
  },
  /** Langes Unterthema, dazwischen kommen 520 Nachrichten dazu: Die Liste darf beim Öffnen nie leer bleiben und muss am Ende stehen. Im Browser pendelte sie (28.12.2026). */
  async lang() {
    const COMM = randomUUID(), K = randomUUID(), n = Number(process.env.RUNDEN || 5);
    try {
      sql(`insert into communities(id,name,created_by) values('${COMM}','AA Rollen','${ICH}'); insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing;
        insert into community_channels(id,community_id,name,slug) values('${K}','${COMM}','lang','lang')`);
      for (let r = 1; r <= n; r++) {
        const bunt = r % 2 === 0; sql(`delete from community_channel_messages where channel_id='${K}'; insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${K}','${DU}','Z'||i||${bunt ? "repeat(' Wort', (i*37)%60)" : "''"}, now()-(i||' minutes')::interval from generate_series(1,520) i`);
        await G.oeffnen(); await G.finde('bereich-communities', 30000); await zahnrad(); await G.tipp('bereich-communities'); await G.warte(1300); await G.rolle('community-' + COMM); await G.tipp('community-' + COMM, 20000); await G.tipp('unterthema-' + K, 20000); await G.finde('chat-eingabe', 15000); const ab = Date.now();
        const da = await bis(async () => { const s = await sicht(); return s?.jung === 1 ? s : null; }, 20000), zeit = ((Date.now() - ab) / 1000).toFixed(1); if (r < 3) G.bild('12-lang-' + r);
        pruefe(`Öffnung ${r}${bunt ? ' (verschieden hoch)' : ''}: Z1 am Ende im Bild`, !!da, zeig(await sicht()));
        const spur = []; for (let i = 0; i < 4; i++) { await G.warte(1200); spur.push(await sicht()); }
        pruefe(`Öffnung ${r}: bleibt dort, nie leer`, spur.every((s) => s?.jung === 1), spur.map(zeig).join(' ')); console.log(`  nach ${zeit} s, ${spur.map(zeig).join(' ')}`);
      }
      schreibt2(K, 'neu im langen unterthema'); pruefe('Neue Nachricht im langen Unterthema ohne Rollen sichtbar', await imBild('neu im langen unterthema'), zeig(await sicht())); G.bild('12-lang-neu');
    } finally { sql(`delete from communities where id='${COMM}'`); }
  },
};
(async () => {
  await G.oeffnen(); await G.anmelden(P.pruef, require('../../app/test/_testpasswoerter').PRUEFKONTO_PASS);
  for (const n of (process.env.NUR || 'lesen,zitat,statusleiste,suchleiste,lang').split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { G.bild('abbruch-' + n); } catch { /* egal */ } } }
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
