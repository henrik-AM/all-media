#!/usr/bin/env node
/**
 * Schema 197: zwei Geräte senden zugleich die erste Nachricht einer Anfrage;
 * zwei Geräte ändern zugleich dasselbe Ereignis. Echte getrennte Sitzungen,
 * NUR lokale Supabase (docker exec psql).
 *   OHNE_SERVER=1 scripts/lokale-supabase/pruefen-lokal.sh test:erste-nachricht-gleichzeitig
 */
const { execFile, execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { konten } = require('./_kontenpool');
if (process.env.PRUEF_ZIEL !== 'lokal') { console.error('Nur lokal'); process.exit(2); }
const { partnerId: a, pruefId: b } = konten();
const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
const sql = (q) => execFileSync('docker', args(q)).toString().trim();
const nebenbei = (q) => new Promise((ok) => execFile('docker', args(q), (e, out, err) => ok({ ok: !e, aus: String(out).trim(), fehler: String(err) })));
const als = (k) => `select set_config('request.jwt.claims', json_build_object('sub','${k}','role','authenticated')::text, true); set local role authenticated;`;
const senden = (chat, k = a) => nebenbei(`begin; ${als(k)} insert into public.messages (chat_id, sender_id, text) values ('${chat}','${k}','Gleichzeitig'); select pg_sleep(0.3); commit;`);
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const chats = [];
const MERKER = sql(`select to_regclass('intern.anfrage_verbraucht') is not null`) === 't'; // Schema 199
const neu = (frisch = true) => { const c = randomUUID(); chats.push(c);
  if (MERKER && frisch) sql(`delete from intern.anfrage_verbraucht where von = '${a}' and an = '${b}'`);
  sql(`insert into public.chats (id, name, is_group, bereich, created_by) values ('${c}','G197',false,'messenger','${a}'); insert into public.chat_members (chat_id, user_id) values ('${c}','${a}'),('${c}','${b}'); update public.chats set anfrage_zustand='wartet', anfrage_von='${a}' where id='${c}'`); return c; };
const zahl = (c, k = a) => Number(sql(`select count(*) from public.messages where chat_id='${c}' and sender_id='${k}'`));
const COMM = randomUUID(), KANAL = randomUUID();

(async () => {
  try {
    let genau = 0; const fremd = [];
    for (let i = 0; i < 8; i++) {
      const c = neu(), r = await Promise.all([senden(c), senden(c), senden(c)]);
      if (r.filter((x) => x.ok).length === 1 && zahl(c) === 1) genau++;
      fremd.push(...r.filter((x) => !x.ok && !/Warte, bis die Anfrage angenommen wurde/.test(x.fehler)).map((x) => x.fehler));
    }
    pruefe('Drei Geräte zugleich, 8 Runden: jedes Mal genau eine Nachricht', genau === 8, `${genau}/8`);
    pruefe('Die anderen bekommen den Satz, kein Verklemmen', !fremd.length, fremd.join().slice(0, 300));

    if (MERKER) {
      let je = 0; const satz = [];
      for (let i = 0; i < 8; i++) {
        const c = neu(), d = neu(false), r = await Promise.all([senden(c), senden(d)]);
        if (r.filter((x) => x.ok).length === 1 && zahl(c) + zahl(d) === 1) je++;
        satz.push(...r.filter((x) => !x.ok && !/Warte, bis die Anfrage angenommen wurde/.test(x.fehler)).map((x) => x.fehler));
      }
      pruefe('Zwei Chats mit derselben Person zugleich, 8 Runden: genau eine Nachricht', je === 8 && !satz.length, `${je}/8 ${satz.join().slice(0, 200)}`);
      const zu = [];
      for (let i = 0; i < 8; i++) {
        const c = neu(), [x, y] = await Promise.all([senden(c), nebenbei(`begin; ${als(b)} update public.chats set anfrage_zustand = 'abgelehnt' where id = '${c}'; select pg_sleep(0.2); commit;`)]);
        if (!y.ok || /deadlock/.test(x.fehler)) zu.push(x.fehler + y.fehler);
      }
      pruefe('Erste Nachricht gegen Ablehnen ohne Verklemmen', !zu.length, zu.join().slice(0, 300));
    }

    const klemm = [];
    for (let i = 0; i < 8; i++) {
      const c = neu(), [x, y] = await Promise.all([senden(c), senden(c, b)]);
      if (!y.ok || /deadlock/.test(x.fehler) || zahl(c, b) !== 1) klemm.push(x.fehler + y.fehler);
    }
    pruefe('Erste Nachricht gegen Antwort des Gegenübers ohne Verklemmen', !klemm.length, klemm.join().slice(0, 300));
    const loesch = [];
    for (let i = 0; i < 8; i++) {
      const c = neu(), [x, y] = await Promise.all([senden(c), nebenbei(`delete from public.chats where id='${c}'`)]);
      if (!y.ok || /deadlock/.test(x.fehler)) loesch.push(x.fehler + y.fehler);
    }
    pruefe('Erste Nachricht gegen Löschen des Chats ohne Verklemmen', !loesch.length, loesch.join().slice(0, 300));

    sql(`insert into public.communities (id, name, visibility, created_by) values ('${COMM}','Gleichzeitig 197','private','${a}'); insert into public.community_members (community_id, user_id) values ('${COMM}','${a}') on conflict do nothing; insert into public.community_channels (id, community_id, slug, name) values ('${KANAL}','${COMM}','g197','g197')`);
    let eins = 0; const saetze = [];
    for (let i = 0; i < 8; i++) {
      const e = randomUUID(); sql(`insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${e}','${KANAL}','${a}','📅 Ereignis: Alt')`);
      const r = await Promise.all(['A', 'B'].map((t) => nebenbei(`begin; ${als(a)} select public.kanal_ereignis_aendern('${a}','${e}','📅 Ereignis: ${t}', null); select pg_sleep(0.3); commit;`)));
      const sieger = r.findIndex((x) => x.ok);
      if (r.filter((x) => x.ok).length === 1 && sql(`select text from public.community_channel_messages where id='${e}'`) === `📅 Ereignis: ${'AB'[sieger]}`) eins++;
      saetze.push(...r.filter((x) => !x.ok && !/inzwischen geändert/.test(x.fehler)).map((x) => x.fehler));
    }
    pruefe('Zwei Geräte ändern dasselbe Ereignis, 8 Runden: nur das erste gewinnt', eins === 8 && !saetze.length, `${eins}/8 ${saetze.join().slice(0, 200)}`);
  } finally {
    sql(`delete from public.chats where id in (${chats.map((c) => `'${c}'`).join()}); delete from public.communities where id='${COMM}'`);
  }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`);
  process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
