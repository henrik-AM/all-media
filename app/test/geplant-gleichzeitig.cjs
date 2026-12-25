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
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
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
    const laeufe = await Promise.all(Array.from({ length: 6 }, () => nebenbei('select intern.geplante_zustellen()')));
    pruefe('Sechs Läufe zugleich ohne Fehler', laeufe.every((l) => l.ok), laeufe.map((l) => l.fehler).join());
    sql('select intern.geplante_zustellen()');
    pruefe('40 Pläne ergeben genau 40 Nachrichten', sql(`select count(*) || '/' || count(distinct text) from public.messages where chat_id = '${CHAT}'`) === '40/40', sql(`select count(*) from public.messages where chat_id = '${CHAT}'`));
    pruefe('Kein Plan bleibt übrig', sql(`select count(*) from intern.geplante_nachrichten where chat_id = '${CHAT}'`) === '0');

    // Zustellung hält die Zeile, Abbrechen wartet und erfährt „zugestellt“.
    const x = randomUUID(); plan(x, 'Wettlauf');
    const zu = nebenbei(`begin; select intern.geplante_zustellen_eine('${x}'); select pg_sleep(1.5); commit;`); await warte(600);
    const ab = await nebenbei(`begin; ${als} select 'E=' || public.geplante_abbrechen('${a}','${x}'); commit;`); await zu;
    pruefe('Abbrechen während der Zustellung: „zugestellt“, eine Nachricht', /E=zugestellt/.test(ab.aus) && zahl(x) === 1, JSON.stringify(ab));

    // Abbrechen hält die Zeile, Zustellung wartet und findet nichts mehr.
    const y = randomUUID(); plan(y, 'Abbruch zuerst');
    const ab2 = nebenbei(`begin; ${als} select 'E=' || public.geplante_abbrechen('${a}','${y}'); select pg_sleep(1.2); commit;`); await warte(500);
    const zu2 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${y}')`); await ab2;
    pruefe('Zustellung während des Abbrechens: nichts geht hinaus', /Z=weg/.test(zu2.aus) && zahl(y) === 0 && planDa(y) === 0, JSON.stringify(zu2));

    // Ändern hält die Zeile, verschiebt den Zeitpunkt: die Zustellung liest danach neu.
    const v = randomUUID(); plan(v, 'Alt');
    const aendern = nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${v}', now() + interval '1 hour', '{"krypto":0,"text":"Neu"}', 1); select pg_sleep(1.2); commit;`); await warte(500);
    const zu3 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${v}')`); await aendern;
    pruefe('Zustellung während des Änderns: neuer Zeitpunkt gilt', /Z=weg/.test(zu3.aus) && zahl(v) === 0 && sql(`select text from intern.geplante_nachrichten where id='${v}'`) === 'Neu', JSON.stringify(zu3));

    // Ändern nach der Zustellung belebt nichts.
    const w = randomUUID(); plan(w, 'Zuerst zugestellt');
    const zu4 = nebenbei(`begin; select intern.geplante_zustellen_eine('${w}'); select pg_sleep(1.5); commit;`); await warte(600);
    const spaet = await nebenbei(`begin; ${als} select public.nachricht_planen('${a}','${CHAT}','${w}', now() + interval '1 hour', '{"krypto":0,"text":"Zu spät"}', 1); commit;`); await zu4;
    pruefe('Ändern während der Zustellung: „zugestellt“, kein neuer Plan', /zugestellt/.test(spaet.aus) && zahl(w) === 1 && planDa(w) === 0, JSON.stringify(spaet));

    // Chat hängt an einem langen Vorgang: später, nicht verloren, nicht gescheitert.
    const z = randomUUID(); plan(z, 'Gesperrt');
    const halt = nebenbei(`begin; select 1 from public.chats where id = '${CHAT}' for update; select pg_sleep(4); commit;`); await warte(500);
    const zu5 = await nebenbei(`select 'Z=' || intern.geplante_zustellen_eine('${z}')`); await halt;
    pruefe('Gesperrter Chat: nächster Versuch, kein Fehlschlag', /Z=spaeter/.test(zu5.aus) && planDa(z) === 1, JSON.stringify(zu5));
    sql('select intern.geplante_zustellen()'); pruefe('… und kommt dann genau einmal', zahl(z) === 1 && planDa(z) === 0);

    // Austritt gegen Zustellung, zwölfmal: nie ein Deadlock.
    let verklemmt = 0;
    for (let i = 0; i < 12; i++) {
      const q = randomUUID(); plan(q, `Austritt ${i}`);
      const [r, s] = await Promise.all([nebenbei('select intern.geplante_zustellen()'), nebenbei(`delete from public.chat_members where chat_id='${CHAT}' and user_id='${a}'`)]);
      if (!r.ok || !s.ok) verklemmt++;
      sql(`insert into public.chat_members (chat_id, user_id) values ('${CHAT}','${a}') on conflict do nothing`);
    }
    pruefe('Austritt gegen Zustellung ohne Verklemmen', verklemmt === 0, String(verklemmt));

    // Der echte Zeitplan stellt ohne App zu.
    sql(`select cron.alter_job(jobid, active := true) from cron.job where jobname = 'all-media-geplante-nachrichten'`);
    const e = randomUUID(); plan(e, 'Vom Zeitplan', "date_trunc('minute', now()) + interval '1 minute'");
    const ende = Date.now() + 130000; while (!zahl(e) && Date.now() < ende) await warte(500);
    const verzug = Number(sql(`select coalesce(extract(epoch from created_at - date_trunc('minute', created_at)), 99) from public.messages where id='${e}'`) || 99);
    pruefe('pg_cron stellt zur vollen Minute zu', zahl(e) === 1 && verzug < 5, `${verzug} s`); console.log(`       Verzug ${verzug.toFixed(2)} s`);
  } finally {
    sql(`select cron.alter_job(jobid, active := true) from cron.job where jobname = 'all-media-geplante-nachrichten'`);
    sql(`delete from public.chats where id = '${CHAT}'`);
  }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
