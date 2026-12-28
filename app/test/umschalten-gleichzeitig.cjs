#!/usr/bin/env node
/**
 * OF Allein 22: Während Datenschutz 15 umgeschaltet wird, geht gerade eine erste Nachricht
 * (oder ein Ablehnen) durch. Jede Reihenfolge muss genau einen Vermerk hinterlassen. Danach der
 * Rückweg und noch einmal vor. NUR auf einer Probekopie (P5_DB): Es ändert die geltenden Fassungen.
 *   UMSCHALTEN / RUECKWEG: Pfade der beiden SQL-Dateien des Ablaufs
 */
const { execFile, execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { konten } = require('./_kontenpool');
const NAME = process.env.P5_DB || '';
if (process.env.PRUEF_ZIEL !== 'lokal' || !/^k2(neu|alt)/.test(NAME)) { console.error('Nur auf einer Probekopie'); process.exit(2); }
const { partnerId: a, pruefId: b } = konten();
const logs = path.join(os.homedir(), 'allmedia-wt/_logs');
const UM = fs.readFileSync(process.env.UMSCHALTEN || path.join(logs, 'p3-umschalten.sql'), 'utf8'), ZURUECK = fs.readFileSync(process.env.RUECKWEG || path.join(logs, 'p3-rueckweg-199.sql'), 'utf8');
const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-d', NAME, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
const sql = (q) => execFileSync('docker', args(q)).toString().trim();
const nebenbei = (q) => new Promise((ok) => execFile('docker', args(q), (e, out, err) => ok({ ok: !e, fehler: String(err) })));
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const als = (k) => `select set_config('request.jwt.claims', json_build_object('sub','${k}','role','authenticated')::text, true); set local role authenticated;`;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const chats = [];
const ZU = `update public.rechtstext_fassungen set gilt_ab = now() + interval '1 day' where (dokument = 'datenschutz' and version >= 10) or (dokument = 'nutzungsbedingungen' and version >= 2);`;
const vermerke = () => Number(sql(`select count(*) from intern.anfrage_verbraucht where von = '${a}' and an = '${b}'`));
/** Vor dem Umschalten: nichts vermerkt, ein frischer Chat, der auf Annahme wartet. */
const vorher = () => {
  sql(`${ZU} delete from intern.anfrage_verbraucht; delete from intern.anfrage_bestand;`);
  if (chats.length) sql(`delete from public.chats where id = '${chats.at(-1)}'`);
  const c = randomUUID(); chats.push(c);
  sql(`insert into public.chats (id, name, is_group, bereich, created_by) values ('${c}','U199',false,'community','${a}'); insert into public.chat_members (chat_id, user_id) values ('${c}','${a}'),('${c}','${b}'); update public.chats set anfrage_zustand='wartet', anfrage_von='${a}' where id='${c}'`);
  return c;
};
const nachricht = (c) => `insert into public.messages (chat_id, sender_id, text) values ('${c}','${a}','Umschalten');`;

(async () => {
  // Paare mit angenommenem Chat bleiben draußen: Auf der Kopie vorhandene zwischen beiden weg.
  sql(`delete from public.chats c where not c.is_group and coalesce(c.bereich,'messenger')='community' and c.id in (select x.chat_id from public.chat_members x join public.chat_members y on y.chat_id=x.chat_id where x.user_id='${a}' and y.user_id='${b}')`);
  const lauf = async (name, eins, zwei, pause) => {
    const p = nebenbei(eins); await warte(pause); const q = await nebenbei(zwei), r = await p;
    pruefe(name, r.ok && q.ok && vermerke() === 1, `${vermerke()} Vermerke ${r.fehler}${q.fehler}`);
  };
  let c = vorher();
  await lauf('Nachricht gespeichert, noch nicht abgeschlossen, dann Umschalten: ein Vermerk', `begin; ${als(a)} ${nachricht(c)} select pg_sleep(1.5); commit;`, UM, 600);
  c = vorher();
  await lauf('Nachricht vor dem Umschalten begonnen, erst währenddessen gespeichert: ein Vermerk', `begin; ${als(a)} select now(); select pg_sleep(1.2); ${nachricht(c)} commit;`, `begin; ${UM} select pg_sleep(1.5); commit;`, 500);
  c = vorher(); sql(`begin; ${als(a)} ${nachricht(c)} commit;`);
  await lauf('Ablehnen noch nicht abgeschlossen, dann Umschalten: ein Vermerk', `begin; ${als(b)} update public.chats set anfrage_zustand='abgelehnt' where id='${c}'; select pg_sleep(1.5); commit;`, UM, 600);
  c = vorher();
  await lauf('Ablehnen vor dem Umschalten begonnen, erst währenddessen gespeichert: ein Vermerk', `begin; ${als(b)} select now(); select pg_sleep(1.2); update public.chats set anfrage_zustand='abgelehnt' where id='${c}'; commit;`, `begin; ${UM} select pg_sleep(1.5); commit;`, 500);

  // Rückweg
  c = vorher(); sql(`begin; ${als(a)} ${nachricht(c)} commit;`); sql(UM);
  const zuFrueh = await nebenbei(ZURUECK);
  pruefe('Rückweg, solange Fassung 15 gilt: abgelehnt, Vermerk bleibt', !zuFrueh.ok && /gilt noch/.test(zuFrueh.fehler) && vermerke() === 1, zuFrueh.fehler);
  sql(ZU); sql(ZURUECK);
  pruefe('Rückweg: kein Vermerk, kein Bestand mehr', sql(`select (select count(*) from intern.anfrage_verbraucht) + (select count(*) from intern.anfrage_bestand)`) === '0');
  const zweite = await nebenbei(`begin; ${als(a)} ${nachricht(c)} commit;`);
  pruefe('… die Grenze je Chat hält wie vorher', !zweite.ok && /Warte, bis die Anfrage angenommen wurde/.test(zweite.fehler), zweite.fehler);
  sql(UM);
  pruefe('Noch einmal umgeschaltet: Bestand wieder da', vermerke() === 1, String(vermerke()));
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; });
