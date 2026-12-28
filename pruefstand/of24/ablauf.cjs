// OF Allein 24 am Gerät: Lizenzhinweise und Fundstelle bei neuer Nachricht. PLATTFORM=ios|android NUR=… RUNDEN=…
process.env.BILD_ORDNER = __dirname;
const { randomUUID } = require('node:crypto'); const { execFileSync } = require('node:child_process');
const G = require('../m23-14/geraet.cjs'); const P = require('../../app/test/_kontenpool').konten();
const L = require('../../gemeinsam/lizenzen').liste(), m = L.find((l) => l.name === 'mediabunny');
const ICH = P.pruefId, DU = P.partnerId;
const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' }).split('\n').find((n) => n.startsWith('supabase_db_'));
const sql = (q) => execFileSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1200)}`); };
const sieht = async (t, ms = 12000) => !!(await G.finde(G.enthaelt(t), ms));
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(700); } };
const W = {
  async lizenzen() {
    // Neu öffnen: Nach „fundstelle“ steht sonst noch der Chat offen.
    await G.oeffnen(); await G.finde('bereich-settings', 30000); await zahnrad(); await G.tipp('bereich-settings'); await G.warte(1200);
    await G.rolle('einstellung-hilfe-Lizenzhinweise', 0.8, 0.3, 30, 0.85); await G.tipp('einstellung-hilfe-Lizenzhinweise');
    pruefe('Blatt offen mit Einleitung', await sieht('All Media nutzt offene Software')); G.bild('lizenzen');
    await G.rolle('lizenz-' + m.id, 0.8, 0.45, 30, 0.8); await G.tipp('lizenz-' + m.id);
    await G.warte(1500);
    // Der Lizenztext ist höher als der Bildschirm, seine Mitte liegt darunter: hier zählt, dass sein Anfang zu sehen ist.
    const t = G.elemente().find((e) => (e.text.includes('Mozilla Public License') || (G.ANDROID && e.id === 'lizenz-text' /* uiautomator liefert den langen Text leer: Bild ansehen. */)) && e.y > 0 && e.y < G.B.h * 0.8);
    pruefe('mediabunny: Lizenztext', !!t, G.liste());
    // iPhone meldet beim Link die Beschriftung statt der Adresse; die Adresse zeigt das Bild.
    pruefe('mediabunny: Link zur Fassung', await sieht(G.ANDROID ? m.url : 'Quelltext von mediabunny'), G.liste()); G.bild('mediabunny');
  },
  async fundstelle() {
    const n = Number(process.env.RUNDEN || 6); let steht = 0;
    for (let r = 1; r <= n; r++) {
      const C = randomUUID(), name = 'Fund ' + C.slice(0, 5);
      try {
        sql(`insert into chats(id,is_group,name,created_by) values('${C}',true,'${name}','${ICH}'); insert into chat_members(chat_id,user_id) values('${C}','${ICH}'),('${C}','${DU}') on conflict do nothing;
          insert into messages(chat_id,sender_id,text,created_at) select '${C}','${DU}', case when i % 100 = 0 then 'Nadel Nummer '||i else 'Heu '||i||repeat(' noch mehr Heu', i % 7) end, now() - (i||' minutes')::interval - interval '10 minutes' from generate_series(1,1210) i`);
        const nadel = sql(`select id from messages where chat_id='${C}' and text='Nadel Nummer 500'`);
        await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('bereich-messenger'); await G.tipp('chat-' + C, 20000);
        await G.tipp('chat-kopf-name', 15000); await G.rolle(G.enthaelt('Suchen')); await G.tipp(G.enthaelt('Suchen')); await G.tipp('liste-suche'); await G.schreibe('nadel');
        if (G.ANDROID) { G.adb('shell', 'input', 'keyevent', '4'); await G.warte(800); }
        const treffer = (e) => e.text.includes('Nadel Nummer 500'); await G.rolle(treffer, 0.7, 0.5, 10, 0.8); await G.tipp(treffer);
        const da = await G.finde('nachricht-' + nadel, 20000) || await G.finde(treffer, 5000); if (!da) throw new Error('Sprung kam nicht an\n' + G.liste());
        await G.warte(1500); if (r === 1) G.bild('fundstelle-vorher');
        sql(`insert into messages(chat_id,sender_id,text) values('${C}','${DU}','ganz neu')`); await G.warte(7000);
        const e = await G.finde(treffer, 2500); const ok = !!e && e.y > G.B.h * 0.08 && e.y + e.h < G.B.h * 0.95; if (ok) steht++; else console.log(`   Runde ${r} WEG`, e ? `y ${Math.round(e.y)}` : G.liste().slice(0, 600));
        if (r === 1 || !ok) G.bild(ok ? 'fundstelle-nachher' : 'fundstelle-weg-' + r);
      } catch (e) { console.log(`   Runde ${r}: ${String(e.message).slice(0, 900)}`); G.bild('fundstelle-abbruch-' + r); }
      finally { sql(`delete from chats where id='${C}'`); }
    }
    pruefe(`Treffer bleibt bei neuer Nachricht im Bild (${steht} von ${n})`, steht === n);
  },
};
(async () => {
  await G.oeffnen(); await G.anmelden(P.pruef, require('../../app/test/_testpasswoerter').PRUEFKONTO_PASS, true);
  for (const n of process.env.NUR.split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); G.bild('abbruch-' + n); } }
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
