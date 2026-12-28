#!/usr/bin/env node
/**
 * Schema 192: gleichzeitige Zustellung, Ändern und Abbrechen mit echten
 * getrennten Datenbanksitzungen. NUR lokale Supabase (docker exec psql).
 *   scripts/lokale-supabase/pruefen-lokal.sh test:geplant-gleichzeitig   (OHNE_SERVER=1 genügt)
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
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const als = `select set_config('request.jwt.claims', json_build_object('sub','${a}','role','authenticated')::text, true); set local role authenticated;`;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const CHAT = randomUUID();
const plan = (id, text, wann = "now() - interval '1 second'") => sql(`insert into intern.geplante_nachrichten (id, sender_id, chat_id, faellig, text) values ('${id}','${a}','${CHAT}', ${wann}, '${text}')`);
const zahl = (id) => Number(sql(`select count(*) from public.messages where id = '${id}'`));
const planDa = (id) => Number(sql(`select count(*) from intern.geplante_nachrichten where id = '${id}'`));

(async () => {
  // Der echte Zeitplan liefe dazwischen; für die Dauer dieses Laufs aus.
  sql(`select cron.alter_job(jobid, active := false) from cron.job where jobname = 'all-media-geplante-nachrichten'`);
  try {
    sql(`insert into public.chats (id, is_group, name, created_by) values ('${CHAT}', true, 'Gleichzeitig', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${CHAT}','${a}'),('${CHAT}','${b}')`);

    const ids = Array.from({ length: 40 }, () => randomUUID());
    ids.forEach((id, i) => plan(id, `G${i}`));
    const laeufe = await Promise.all(Array.from({ length: 6 }, () => nebenbei('call intern.geplante_lauf()')));
    pruefe('Sechs Läufe zugleich ohne Fehler', laeufe.every((l) => l.ok), laeufe.map((l) => l.fehler).join());
    sql('call intern.geplante_lauf()');
    pruefe('40 Pläne ergeben genau 40 Nachrichten', sql(`select count(*) || '/' || count(distinct text) from public.messages where chat_id = '${CHAT}'`) === '40/40', sql(`select count(*) from public.messages where chat_id = '${CHAT}'`));
    pruefe('Kein Plan bleibt übrig', sql(`select count(*) from intern.geplante_nachrichten where chat_id = '${CHAT}'`) === '0');

    // Zustellung hält die Zeile, Abbrechen wartet und erfährt „zugestellt“.
    const x = randomUUID(); plan(x, 'Wettlauf');
    const zu = nebenbei(`begin; select intern.geplante_zustellen_eine('${a}','${x}'); select pg_sleep(1.5); commit;`); await warte(600);
    const ab = await nebenbei(`begin; ${als} select 'E=' || public.geplante_abbrechen('${a}','${x}'); commit;`); await zu;
    pruefe('Abbrechen während der Zustellung: „zugestellt“, eine Nachricht', /E=zugestellt/.test(ab.aus) && zahl(x) === 1, JSON.stringify(ab));

    // Abbrechen hält die Zeile, Zustellung wartet und findet nichts mehr.
    const y = randomUUID(); plan(y, 'Abbruch zuerst');
    const ab2 = nebenbei(`begin; ${als} select 'E=' || public.geplante_abbrechen('${a}','${y}'); select pg_sleep(1.2); commit;`); await warte(500);
    const zu2 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${a}','${y}')`); await ab2;
    pruefe('Zustellung während des Abbrechens: nichts geht hinaus', /Z=weg/.test(zu2.aus) && zahl(y) === 0 && planDa(y) === 0, JSON.stringify(zu2));

    // Das Planen läuft noch und hat die Vermerke schon gelesen: Das Abbrechen wartet, statt nichts zu finden.
    const p = randomUUID();
    sql(`create or replace function public.p192_langsam() returns trigger language plpgsql as $f$ begin if new.text = 'Unterwegs' then perform pg_sleep(1.5); end if; return new; end $f$; create trigger p192_langsam before insert on intern.geplante_nachrichten for each row execute function public.p192_langsam()`);
    try {
      const pl = nebenbei(`begin; ${als} select 'P=' || public.nachricht_planen('${a}','${CHAT}','${p}', now() + interval '1 hour', '{"krypto":0,"text":"Unterwegs"}')::text; commit;`); await warte(700);
      const ab3 = await nebenbei(`begin; ${als} select 'E=' || public.geplante_abbrechen('${a}','${p}'); commit;`); const plE = await pl;
      pruefe('Abbrechen während des Planens: kein Plan bleibt', plE.ok && ab3.ok && planDa(p) === 0, JSON.stringify([plE, ab3]));
    } finally { sql('drop trigger if exists p192_langsam on intern.geplante_nachrichten; drop function if exists public.p192_langsam()'); }

    // Ändern hält die Zeile, verschiebt den Zeitpunkt: die Zustellung liest danach neu.
    const v = randomUUID(); plan(v, 'Alt');
    const aendern = nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${v}', now() + interval '1 hour', '{"krypto":0,"text":"Neu"}', 1); select pg_sleep(1.2); commit;`); await warte(500);
    const zu3 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${a}','${v}')`); await aendern;
    pruefe('Zustellung während des Änderns: neuer Zeitpunkt gilt', /Z=weg/.test(zu3.aus) && zahl(v) === 0 && sql(`select text from intern.geplante_nachrichten where id='${v}'`) === 'Neu', JSON.stringify(zu3));

    // Ändern nach der Zustellung belebt nichts.
    const w = randomUUID(); plan(w, 'Zuerst zugestellt');
    const zu4 = nebenbei(`begin; select intern.geplante_zustellen_eine('${a}','${w}'); select pg_sleep(1.5); commit;`); await warte(600);
    const spaet = await nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${w}', now() + interval '1 hour', '{"krypto":0,"text":"Zu spät"}', 1); commit;`); await zu4;
    pruefe('Ändern während der Zustellung: „zugestellt“, kein neuer Plan', /zugestellt/.test(spaet.aus) && zahl(w) === 1 && planDa(w) === 0, JSON.stringify(spaet));

    // Chat hängt an einem langen Vorgang: später, nicht verloren, nicht gescheitert.
    const z = randomUUID(); plan(z, 'Gesperrt');
    const halt = nebenbei(`begin; select 1 from public.chats where id = '${CHAT}' for update; select pg_sleep(4); commit;`); await warte(500);
    const zu5 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${a}','${z}')`); await halt;
    pruefe('Gesperrter Chat: nächster Versuch, kein Fehlschlag', /Z=spaeter/.test(zu5.aus) && planDa(z) === 1, JSON.stringify(zu5));
    sql('call intern.geplante_lauf()'); pruefe('… und kommt dann genau einmal', zahl(z) === 1 && planDa(z) === 0);

    // „Chat leeren“ gegen Zustellung: Was nach dem Strich hinausging, liegt auch dahinter.
    const k1 = randomUUID(); plan(k1, 'Neben dem Leeren');
    const leer = nebenbei(`begin; ${als} select public.chat_leeren('${CHAT}'); select pg_sleep(1.2); commit;`); await warte(500);
    const zuL = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${a}','${k1}')`); await leer;
    pruefe('Zustellung wartet auf das Leeren und bleibt sichtbar', /Z=zugestellt/.test(zuL.aus) && sql(`select m.created_at > c.geleert_bis from public.messages m join public.chat_members c on c.chat_id = m.chat_id and c.user_id = '${a}' where m.id = '${k1}'`) === 't', JSON.stringify(zuL));
    const k2 = randomUUID(); plan(k2, 'Vor dem Leeren');
    const zuV = nebenbei(`begin; select 'Z=' || intern.geplante_zustellen_eine('${a}','${k2}'); select pg_sleep(1.5); commit;`); await warte(600);
    const lg = await nebenbei(`begin; ${als} select public.chat_leeren_geprueft('${CHAT}', now(), '{}'); commit;`); await zuV;
    pruefe('Geprüftes Leeren wartet auf die Zustellung und bricht dann ab', !lg.ok && /seitdem etwas geändert/.test(lg.fehler) && zahl(k2) === 1, JSON.stringify(lg));

    // Austritt gegen Zustellung, zwölfmal: nie ein Deadlock.
    let verklemmt = 0;
    for (let i = 0; i < 12; i++) {
      const q = randomUUID(); plan(q, `Austritt ${i}`);
      const [r, s] = await Promise.all([nebenbei('call intern.geplante_lauf()'), nebenbei(`delete from public.chat_members where chat_id='${CHAT}' and user_id='${a}'`)]);
      if (!r.ok || !s.ok) verklemmt++;
      sql(`insert into public.chat_members (chat_id, user_id) values ('${CHAT}','${a}') on conflict do nothing`);
    }
    pruefe('Austritt gegen Zustellung ohne Verklemmen', verklemmt === 0, String(verklemmt));

    // Austritt, während das Planen noch läuft: Der Plan geht mit, auch nach Wiedereintritt kommt nichts.
    const paket = (t) => `'{"krypto":0,"text":"${t}"}'`, morgen = "now() + interval '1 hour'";
    const drin = () => sql(`insert into public.chat_members (chat_id, user_id) values ('${CHAT}','${a}') on conflict do nothing`);
    const m1 = randomUUID();
    const pl = nebenbei(`begin; ${als} select 'P=' || public.nachricht_planen('${a}','${CHAT}','${m1}', ${morgen}, ${paket('Halb geplant')})::text; select pg_sleep(1.5); commit;`); await warte(600);
    const aus1 = await nebenbei(`delete from public.chat_members where chat_id='${CHAT}' and user_id='${a}'`); const pl1 = await pl; const rest = planDa(m1); drin();
    pruefe('Austritt während des Planens nimmt den Plan mit', pl1.ok && aus1.ok && /geplant/.test(pl1.aus) && rest === 0, `${rest} Plan übrig ${pl1.fehler}${aus1.fehler}`);
    sql(`delete from intern.geplante_nachrichten where id = '${m1}'`);
    // Umgekehrt: Der Austritt läuft schon, das Planen wartet und wird abgelehnt.
    const m2 = randomUUID();
    const aus2 = nebenbei(`begin; delete from public.chat_members where chat_id='${CHAT}' and user_id='${a}'; select pg_sleep(1.5); commit;`); await warte(600);
    const pl2 = await nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${m2}', ${morgen}, ${paket('Zu spät')}); commit;`); await aus2; const rest2 = planDa(m2); drin();
    pruefe('Planen während des Austritts wird abgelehnt', !pl2.ok && /keine Nachricht planen/.test(pl2.fehler) && rest2 === 0, `${rest2} ${JSON.stringify(pl2)}`);
    sql(`delete from intern.geplante_nachrichten where id = '${m2}'`);
    // Planen, Ändern, Austritt und Zustellung zugleich, zwölfmal: nie 40P01, nie ein Plan ohne Mitglied.
    let klemmt = '', verwaist = 0;
    for (let i = 0; i < 12; i++) {
      const alt = randomUUID(), neu = randomUUID(); plan(alt, `Kreuz ${i}`);
      const r = await Promise.all([
        nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${neu}', ${morgen}, ${paket('Kreuz neu')}); commit;`),
        nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${alt}', ${morgen}, ${paket('Kreuz anders')}, 1); commit;`),
        nebenbei(`delete from public.chat_members where chat_id='${CHAT}' and user_id='${a}'`),
        nebenbei('call intern.geplante_lauf()')]);
      klemmt += r.map((x) => x.fehler).filter((f) => /deadlock|40P01/i.test(f)).join(); if (!r[2].ok || !r[3].ok) klemmt += r[2].fehler + r[3].fehler;
      verwaist += Number(sql(`select count(*) from intern.geplante_nachrichten where chat_id='${CHAT}' and sender_id='${a}'`)); drin(); sql(`delete from intern.geplante_nachrichten where chat_id='${CHAT}'`);
    }
    pruefe('Planen, Ändern, Austritt, Zustellung zugleich ohne Verklemmen', !klemmt, klemmt.slice(0, 400));
    pruefe('… und kein Plan bleibt ohne Mitglied', verwaist === 0, `${verwaist} übrig`);
    // Chat löschen während des Planens.
    const C2 = randomUUID(), m3 = randomUUID(); sql(`insert into public.chats (id, is_group, name, created_by) values ('${C2}', true, 'Weg', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${C2}','${a}'),('${C2}','${b}')`);
    const pl3 = nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${C2}','${m3}', ${morgen}, ${paket('Chat weg')}); select pg_sleep(1); commit;`); await warte(400);
    const weg = await nebenbei(`delete from public.chats where id='${C2}'`); const pl3e = await pl3;
    pruefe('Chat löschen während des Planens: beides gelingt, kein Plan', weg.ok && pl3e.ok && planDa(m3) === 0, weg.fehler + pl3e.fehler);

    // Blockieren gegen Zustellen im Zweierchat: Nach der bestätigten Blockierung kommt nichts mehr an.
    const D = randomUUID();
    try {
      sql(`delete from public.blocks where user_id in ('${a}','${b}') and blocked_user_id in ('${a}','${b}');
        insert into public.chats (id, is_group, created_by, bereich) values ('${D}', false, '${a}', 'messenger'); insert into public.chat_members (chat_id, user_id) values ('${D}','${a}'),('${D}','${b}');
        update public.chats set anfrage_zustand = 'angenommen' where id = '${D}'`);
      sql(`delete from public.krypto_schluessel where user_id in ('${a}','${b}')`);
      const zuZweit = (id) => sql(`insert into intern.geplante_nachrichten (id, sender_id, chat_id, faellig, text, empfaenger) values ('${id}','${a}','${D}', now() - interval '1 second', 'Block', '${b}')`);
      const sperren = `insert into public.blocks (user_id, blocked_user_id) values ('${b}','${a}')`;
      const b1 = randomUUID(); zuZweit(b1);
      const l1 = nebenbei(`begin; select 'Z=' || intern.geplante_zustellen_eine('${a}','${b1}'); select pg_sleep(1.5); commit;`); await warte(600);
      const s1 = await nebenbei(sperren); const beimBestaetigen = zahl(b1); const l1e = await l1;
      pruefe('Blockieren wartet auf die laufende Zustellung', s1.ok && /Z=zugestellt/.test(l1e.aus) && beimBestaetigen === 1, `sichtbar ${beimBestaetigen} ${s1.fehler}${JSON.stringify(l1e)}`);
      sql(`delete from public.blocks where user_id = '${b}' and blocked_user_id = '${a}'`);
      const b2 = randomUUID(); zuZweit(b2);
      const s2 = nebenbei(`begin; ${sperren}; select pg_sleep(1.2); commit;`); await warte(500);
      const l2 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${a}','${b2}')`); await s2;
      pruefe('Zustellung wartet auf die laufende Blockierung und geht nicht hinaus', /Z=empfang/.test(l2.aus) && zahl(b2) === 0, JSON.stringify(l2));
    } finally {
      sql(`delete from public.blocks where user_id = '${b}' and blocked_user_id = '${a}'; delete from public.chats where id = '${D}'`);
    }

    // Ein Plan scheitert, eine Änderung hält ihn danach fest: Die anderen Zustellungen bleiben.
    const g1 = randomUUID(), g2 = randomUUID(); plan(g1, 'Zuerst', "now() - interval '3 seconds'"); plan(g2, 'Stolpert');
    sql(`create or replace function public.p5_stolpern() returns trigger language plpgsql as $$ begin if new.id = '${g2}' then perform pg_sleep(1.5); raise exception 'Probe'; end if; return new; end $$;
      create trigger p5_stolpern before insert on public.messages for each row execute function public.p5_stolpern()`);
    try {
      const lf = nebenbei('call intern.geplante_lauf()'); await warte(700);
      const fest = nebenbei(`begin; select 1 from intern.geplante_nachrichten where id = '${g2}' for update; select pg_sleep(4); commit;`);
      const erg = await lf; await fest;
      pruefe('Sperrkonflikt beim Zählen des Fehlversuchs rollt nichts zurück', erg.ok && zahl(g1) === 1 && planDa(g2) === 1, `${zahl(g1)} ${erg.fehler}`);
    } finally { sql(`drop trigger p5_stolpern on public.messages; drop function public.p5_stolpern(); delete from intern.geplante_nachrichten where id = '${g2}'`); }

    if (process.env.P5_DB) return; // Eigene Probe-Datenbank ohne pg_cron
    // Der echte Zeitplan stellt ohne App zu.
    sql(`select cron.alter_job(jobid, active := true) from cron.job where jobname = 'all-media-geplante-nachrichten'`);
    const e = randomUUID(); plan(e, 'Vom Zeitplan', "date_trunc('minute', now()) + interval '1 minute'");
    const ende = Date.now() + 130000; while (!zahl(e) && Date.now() < ende) await warte(500);
    const verzug = Number(sql(`select coalesce(extract(epoch from created_at - date_trunc('minute', created_at)), 99) from public.messages where id='${e}'`) || 99);
    pruefe('pg_cron stellt zur vollen Minute zu', zahl(e) === 1 && verzug < 5, `${verzug} s`); console.log(`       Verzug ${verzug.toFixed(2)} s`);
  } finally {
    sql(`select cron.alter_job(jobid, active := true) from cron.job where jobname = 'all-media-geplante-nachrichten'`);
    sql(`delete from public.chats where id = '${CHAT}'`);
    console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
