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
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-d', process.env.P5_DB || 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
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
      // Allein im Chat vorschreiben, während das Gegenüber eingetragen wird. Kontakte hätten keine Grenze, darum so lange aus.
      const kontakt = sql(`select count(*) from public.contacts where user_id = '${b}' and contact_id = '${a}' and status = 'friend'`) === '1';
      const stufe = (z) => kontakt && sql(`update public.contacts set status = '${z}' where user_id = '${b}' and contact_id = '${a}'`);
      stufe('pending');
      const vor = []; let dabei = 0;
      try {
        for (let i = 0; i < 12; i++) {
          const c = randomUUID(); chats.push(c); sql(`delete from intern.anfrage_verbraucht where von = '${a}' and an = '${b}'; insert into public.chats (id, name, is_group, bereich, created_by) values ('${c}','G199',false,'community','${a}'); insert into public.chat_members (chat_id, user_id) values ('${c}','${a}')`);
          const dazu = nebenbei(`begin; ${als(a)} select pg_sleep(${(i % 4) * 0.1}); insert into public.chat_members (chat_id, user_id) values ('${c}','${b}'); select pg_sleep(0.2); commit;`);
          const r = await Promise.all([senden(c), senden(c), senden(c), dazu]);
          const drin = sql(`select count(*) from public.chat_members where chat_id='${c}' and user_id='${b}'`) === '1'; if (drin) dabei++;
          if ((drin && zahl(c) > 1) || r.some((x) => !x.ok && !/Warte, bis die Anfrage angenommen wurde|row-level security/.test(x.fehler))) vor.push(`${zahl(c)} Nachrichten ${r.map((x) => x.fehler).join(' ')}`);
        }
      } finally { stufe('friend'); }
      pruefe(`Vorschreiben gegen Eintragen, 12 Runden (${dabei}-mal eingetragen): nie mehr als eine Nachricht`, !vor.length, vor.join(' | ').slice(0, 400));
    }

    if (chats.length) sql(`delete from public.chats where id in (${chats.map((c) => `'${c}'`).join()})`); // eigene von oben, sonst übersprungen
    const paare = [];
    for (let i = 0; i < 6; i++) {
      const vorher = sql(`select string_agg(c.id::text, ',') from public.chats c join public.chat_members x on x.chat_id = c.id and x.user_id = '${a}' join public.chat_members y on y.chat_id = c.id and y.user_id = '${b}' where not c.is_group and c.bereich = 'community'`);
      if (vorher) { paare.push('übersprungen'); break; } // vorhandenen Chat nicht anfassen
      if (MERKER) sql(`delete from intern.anfrage_verbraucht where von in ('${a}','${b}') and an in ('${a}','${b}')`);
      const anlegen = (k, z) => nebenbei(`begin; ${als(k)} select 'ID' || public.zweierchat_anlegen('${z}', 'community', 'G199'); select pg_sleep(0.2); commit;`);
      const r = await Promise.all([anlegen(a, b), anlegen(a, b), anlegen(b, a)]), ids = new Set(r.map((x) => x.aus.match(/ID([0-9a-f-]{36})/)?.[1]));
      if (r.some((x) => !x.ok) || ids.size !== 1) paare.push(r.map((x) => x.fehler).join(' ') + ids.size);
      for (const id of ids) if (id) { chats.push(id); sql(`delete from public.chats where id = '${id}'`); }
    }
    pruefe(`Neuer Chat von zwei Geräten und vom Gegenüber zugleich: ein Chat${paare[0] === 'übersprungen' ? ' (übersprungen, es gibt schon einen)' : ''}`, !paare.filter((x) => x !== 'übersprungen').length, paare.join().slice(0, 300));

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
