/** OF Gemeinsam 6 am iPhone-Simulator, lokale Supabase: gesperrtes Konto fragt eine private Community und eine Person an. */
const { execFileSync } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { konten } = require('../../app/test/_kontenpool'); const T = require('../../app/test/_testpasswoerter');
const P = konten(), ICH = P.pruefId, DU = P.partnerId, C = require('node:crypto').randomUUID(), GRUND = `OFG6 ${C}`, NAME = 'ofg6 privat';
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1500)}`); };
const paar = `'${ICH}' in (von, an) and '${DU}' in (von, an)`, SATZ = 'Dein Konto ist gesperrt. Anfragen kannst du erst wieder senden';
const name = sql(`select name from profiles where id='${DU}'`), privat = sql(`select privat from profiles where id='${DU}'`);
const weg = () => sql(`delete from profile_bans where user_id='${ICH}' and grund='${GRUND}'; delete from communities where id='${C}'; delete from freundschaften where ${paar}; update profiles set privat='${privat}' where id='${DU}'`);
/** Der Knopf liegt in der Zeile: die kleinste Fläche mit dieser Beschriftung. */
const knopf = async (t) => { for (let i = 0; i < 25; i++) { try { const e = G.elemente().filter((x) => x.text.includes(t)).sort((a, b) => a.b * a.h - b.b * b.h)[0]; if (e) { console.log(`  Knopf ${e.typ} ${e.text} @${Math.round(e.x)},${Math.round(e.y)} ${Math.round(e.b)}x${Math.round(e.h)}`); G.punkt(e.x + e.b / 2, e.y + e.h / 2); return; } } catch {} await G.warte(400); } throw new Error('fehlt: ' + t + '\n' + G.liste()); };
/** Tippen verliert im Simulator Zeichen: nachlesen, sonst leeren und neu. Danach die Tastatur schließen. */
const suche = async (wort) => {
  for (let i = 0; i < 5; i++) {
    await G.tipp('suche-feld'); await G.schreibe(wort); const f = await G.finde('suche-feld', 3000);
    if (f && f.text.split(' | ').pop() === wort) { const k = await G.finde((e) => e.typ === 'Button' && /^(Suchen|search|Search)$/.test(e.text) && e.y > 500, 3000); if (k) G.punkt(k.x + k.b / 2, k.y + k.h / 2); await G.warte(1200); return; }
    G.punkt(f.x + f.b + 18, f.y + f.h / 2); await G.warte(500);
  }
  throw new Error('Suchwort kommt nicht an\n' + G.liste());
};
const satz = async (bild) => { const e = await G.finde(G.enthaelt(SATZ), 6000); G.bild(bild); return !!e; };
(async () => {
  // Vor dem try: Das finally löscht nur, was dieser Ablauf selbst anlegt.
  if (sql(`select (select count(*) from freundschaften where ${paar}) + (select count(*) from profile_bans where user_id='${ICH}') + (select count(*) from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}'))`) !== '0') throw new Error('Bestand der Prüfkonten nicht frei');
  try {
    sql(`update profiles set privat=true where id='${DU}'; insert into communities(id,name,topic,visibility,created_by) values('${C}','${NAME}','Prüfung','private','${DU}'); insert into profile_bans(user_id,bereich,grund) values('${ICH}','alles','${GRUND}')`);
    await G.anmelden(P.pruef, T.PRUEFKONTO_PASS);
    const z = await G.finde('gearshape.fill', 1500); if (z && z.y > 100) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(800); }
    await G.tipp('bereich-communities'); await G.tipp('ansicht-search'); await suche(NAME);
    // iOS fasst Zeile und Knopf zu einer Fläche zusammen: rechts liegt der Knopf, in der Mitte die Zeile.
    const zeile = await G.finde(G.enthaelt(`Anfrage senden: ${NAME}`)); G.punkt(zeile.x + zeile.b - 60, zeile.y + zeile.h / 2);
    pruefe('Beitrittsanfrage in der Suche: Meldung nennt die Sperre', await satz('beitritt'), G.liste()); await G.warte(2500);
    G.punkt(zeile.x + 120, zeile.y + zeile.h / 2); await G.finde('community-zurueck'); await G.warte(900); await knopf('Anfrage senden');
    pruefe('Beitrittsanfrage auf der Community-Seite: Meldung nennt die Sperre', await satz('beitritt-seite'), G.liste());
    pruefe('Keine Beitrittsanfrage gespeichert', sql(`select count(*) from community_beitrittsanfragen where community_id='${C}'`) === '0');
    await G.oeffnen(); await G.tipp('bereich-communities', 30000); await G.tipp('ansicht-search'); await suche(P.partnerHandle.replace('@', ''));
    await knopf(`Freundschaftsanfrage senden: ${name}`); pruefe('Freundschaftsanfrage: Meldung nennt die Sperre', await satz('freund'), G.liste());
    pruefe('Keine Freundschaft gespeichert', sql(`select count(*) from freundschaften where ${paar}`) === '0');
    sql(`update profile_bans set aufgehoben=true where user_id='${ICH}' and grund='${GRUND}'`); await G.warte(2500);
    await knopf(`Freundschaftsanfrage senden: ${name}`); await G.warte(2500); G.bild('ohne-sperre');
    pruefe('Sperre aufgehoben: Anfrage geht', sql(`select count(*) from freundschaften where ${paar}`) === '1', G.liste());
  } catch (e) { pruefe('Ablauf läuft durch', false, e.message); G.bild('fehler'); } finally { weg(); }
  console.log(`${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
