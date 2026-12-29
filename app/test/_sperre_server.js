#!/usr/bin/env node
/**
 * OF Gemeinsam 6 (Schema 202): die Server-Handler der Website bei gesperrtem Konto,
 * mit echter Anmeldung und echter Ablehnung durch die Datenbank. Räumt eigene Zeilen weg.
 */
require('./_ki_belegung').pruefeBelegung('testbestand');
const fs = require('node:fs'), path = require('node:path');
const { createClient } = require('@supabase/supabase-js');
const { pruefAnmelden } = require('./_anmelden');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');
const { PRUEFKONTO_PASS } = require('./_testpasswoerter');
const S = require('../../web/server/sync-handlers.js');
const B = require('../../gemeinsam/beitritt.js');
const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf8');
const wert = (n) => (env.match(new RegExp(`^${n}=(.*)$`, 'm')) || [])[1] || '';
const P = konten(), ICH = P.pruefId, DU = P.partnerId, C = 'cf202202-0000-4000-8000-000000000003', G = 'OFG6 Server';
const paar = `'${ICH}' in (von, an) and '${DU}' in (von, an)`;
let gut = 0, alle = 0;
const pruefe = (n, w, z) => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${JSON.stringify(z)}`}`); };
const zahl = async () => (await frage(`select (select count(*) from freundschaften where ${paar})::int f, (select count(*) from community_beitrittsanfragen where community_id='${C}')::int b`))[0];

(async () => {
  const [frei] = await frage(`select (select count(*) from freundschaften where ${paar})::int f, (select count(*) from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}'))::int b, (select count(*) from profile_bans where user_id='${ICH}')::int s`);
  if (frei.f || frei.b || frei.s) throw new Error(`Bestand nicht frei: ${JSON.stringify(frei)}`);
  const [{ privat }] = await frage(`select privat from profiles where id='${DU}'`);
  const client = createClient(wert('EXPO_PUBLIC_SUPABASE_URL'), wert('EXPO_PUBLIC_SUPABASE_ANON_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await pruefAnmelden(client, { email: P.pruef, password: PRUEFKONTO_PASS });
  if (error) throw error;
  try {
    await frage(`update profiles set privat=true where id='${DU}'; delete from communities where id='${C}'; insert into communities(id,name,visibility,created_by) values('${C}','${G}','private','${DU}'); insert into profile_bans(user_id,bereich,grund) values('${ICH}','alles','${G}')`);
    const roh = await client.from('community_beitrittsanfragen').insert({ community_id: C, user_id: ICH });
    pruefe('Echte Ablehnung nennt die Tabelle und gilt nicht als fehlendes Schema', roh.error?.code === '42501' && /community_beitrittsanfragen/.test(roh.error.message) && !B.fehltSchema(roh.error), roh.error);
    let r = await S.handleBeitrittAnfrage(client, ICH, C, true);
    pruefe('Gesperrt: Beitrittsanfrage nennt die Sperre', r.ok === false && r.fehler === B.GESPERRT, r);
    r = await S.handleFreundschaftSchritt(client, ICH, DU, 'keine');
    pruefe('Gesperrt: Freundschaftsanfrage nennt die Sperre', r.ok === false && r.fehler === B.GESPERRT, r);
    let n = await zahl(); pruefe('Nichts gespeichert', n.f === 0 && n.b === 0, n);
    await frage(`update profile_bans set aufgehoben=true where user_id='${ICH}' and grund='${G}'`);
    r = await S.handleBeitrittAnfrage(client, ICH, C, true); pruefe('Aufgehoben: Beitrittsanfrage geht', r.ok && r.angefragt === true, r);
    r = await S.handleFreundschaftSchritt(client, ICH, DU, 'keine'); pruefe('Aufgehoben: Freundschaftsanfrage geht', r.ok && r.zustand === 'angefragt', r);
    n = await zahl(); pruefe('Beide gespeichert', n.f === 1 && n.b === 1, n);
    r = await S.handleBeitrittAnfrage(client, ICH, C, false); pruefe('Zurückziehen geht', r.ok && r.angefragt === false, r);
    await frage(`delete from freundschaften where ${paar}; insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','communitys')`);
    r = await S.handleFreundschaftSchritt(client, ICH, DU, 'keine'); pruefe('Blockiert statt gesperrt: Satz über die Person', r.ok === false && r.fehler === 'Diese Person nimmt gerade keine Anfrage von dir an', r);
  } finally {
    await frage(`delete from blocks where user_id='${DU}' and blocked_user_id='${ICH}' and bereich='communitys'; delete from profile_bans where user_id='${ICH}' and grund='${G}'; delete from communities where id='${C}'; delete from freundschaften where ${paar}; update profiles set privat=${privat} where id='${DU}'`);
  }
  console.log(`${gut} von ${alle} Prüfungen bestanden`);
  process.exit(alle && gut === alle ? 0 : 1);
})().catch((e) => { console.error('ABBRUCH', e.message); process.exit(1); });
