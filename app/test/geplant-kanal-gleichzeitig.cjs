#!/usr/bin/env node
/**
 * Schema 196: gleichzeitige Zustellung, Ändern, Abbrechen, Austritt und Löschen
 * mit echten getrennten Datenbanksitzungen. NUR lokale Supabase (docker exec psql).
 *   OHNE_SERVER=1 scripts/lokale-supabase/pruefen-lokal.sh test:geplant-kanal-gleichzeitig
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
const JOB = `from cron.job where jobname = 'all-media-geplante-kanalnachrichten'`;
const COMM = randomUUID(), KANAL = randomUUID();
const kanalNeu = (id, comm = COMM) => sql(`insert into public.community_channels (id, community_id, slug, name) values ('${id}','${comm}','g${id.slice(0, 8)}','gleichzeitig')`);
const commNeu = (id) => sql(`insert into public.communities (id, name, visibility, created_by) values ('${id}','Gleichzeitig 196','private','${b}'); insert into public.community_members (community_id, user_id) values ('${id}','${a}') on conflict do nothing`);
const plan = (id, text, wann = "now() - interval '1 second'", kanal = KANAL) => sql(`insert into intern.geplante_kanalnachrichten (id, sender_id, channel_id, faellig, text) values ('${id}','${a}','${kanal}', ${wann}, '${text}')`);
const zahl = (id) => Number(sql(`select count(*) from public.community_channel_messages where id = '${id}'`));
const planDa = (id) => Number(sql(`select count(*) from intern.geplante_kanalnachrichten where id = '${id}'`));
const eine = (id) => `intern.geplante_kanal_zustellen_eine('${a}','${id}')`;
const ALLE = 'call intern.geplante_kanal_lauf()';
const planRuf = (id, text) => `public.kanalnachricht_planen('${a}','${KANAL}','${id}', now() + interval '1 hour', '${text}', 1)`;

(async () => {
  // Der echte Zeitplan liefe dazwischen; für die Dauer dieses Laufs aus.
  sql(`select cron.alter_job(jobid, active := false) ${JOB}`);
  const comms = [COMM];
  try {
    commNeu(COMM); kanalNeu(KANAL);
    const ids = Array.from({ length: 40 }, () => randomUUID());
    ids.forEach((id, i) => plan(id, `G${i}`));
    const laeufe = await Promise.all(Array.from({ length: 6 }, () => nebenbei(ALLE)));
    pruefe('Sechs Läufe zugleich ohne Fehler', laeufe.every((l) => l.ok), laeufe.map((l) => l.fehler).join());
    sql(ALLE);
    const n = sql(`select count(*) || '/' || count(distinct text) from public.community_channel_messages where channel_id = '${KANAL}'`);
    pruefe('40 Pläne ergeben genau 40 Nachrichten', n === '40/40', n);
    pruefe('Kein Plan bleibt übrig', sql(`select count(*) from intern.geplante_kanalnachrichten where channel_id = '${KANAL}'`) === '0');

    const x = randomUUID(); plan(x, 'Wettlauf');
    const zu = nebenbei(`begin; select ${eine(x)}; select pg_sleep(1.5); commit;`); await warte(600);
    const ab = await nebenbei(`begin; ${als} select 'E=' || public.geplante_kanalnachricht_abbrechen('${a}','${x}'); commit;`); await zu;
    pruefe('Abbrechen während der Zustellung: „zugestellt“, eine Nachricht', /E=zugestellt/.test(ab.aus) && zahl(x) === 1, JSON.stringify(ab));

    const y = randomUUID(); plan(y, 'Abbruch zuerst');
    const ab2 = nebenbei(`begin; ${als} select 'E=' || public.geplante_kanalnachricht_abbrechen('${a}','${y}'); select pg_sleep(1.2); commit;`); await warte(500);
    const zu2 = await nebenbei(`select 'Z=' || ${eine(y)}`); await ab2;
    pruefe('Zustellung während des Abbrechens: nichts geht hinaus', /Z=weg/.test(zu2.aus) && zahl(y) === 0 && planDa(y) === 0, JSON.stringify(zu2));

    const v = randomUUID(); plan(v, 'Alt');
    const aendern = nebenbei(`begin; ${als} select ${planRuf(v, 'Neu')}; select pg_sleep(1.2); commit;`); await warte(500);
    const zu3 = await nebenbei(`select 'Z=' || ${eine(v)}`); await aendern;
    pruefe('Zustellung während des Änderns: neuer Zeitpunkt gilt', /Z=weg/.test(zu3.aus) && zahl(v) === 0 && sql(`select text from intern.geplante_kanalnachrichten where id='${v}'`) === 'Neu', JSON.stringify(zu3));

    const w = randomUUID(); plan(w, 'Zuerst zugestellt');
    const zu4 = nebenbei(`begin; select ${eine(w)}; select pg_sleep(1.5); commit;`); await warte(600);
    const spaet = await nebenbei(`begin; ${als} select ${planRuf(w, 'Zu spät')}; commit;`); await zu4;
    pruefe('Ändern während der Zustellung: „zugestellt“, kein neuer Plan', /zugestellt/.test(spaet.aus) && zahl(w) === 1 && planDa(w) === 0, JSON.stringify(spaet));

    // Die Community hängt an einem langen Vorgang: später, nicht verloren, nicht gescheitert.
    const z = randomUUID(); plan(z, 'Gesperrt');
    const halt = nebenbei(`begin; select 1 from public.communities where id = '${COMM}' for update; select pg_sleep(4); commit;`); await warte(500);
    const zu5 = await nebenbei(`select 'Z=' || ${eine(z)}`); await halt;
    pruefe('Gesperrte Community: nächster Versuch, kein Fehlschlag', /Z=spaeter/.test(zu5.aus) && planDa(z) === 1, JSON.stringify(zu5));
    sql(ALLE); pruefe('… und kommt dann genau einmal', zahl(z) === 1 && planDa(z) === 0);

    // Ausblenden gegen Zustellung, in beiden Richtungen.
    const weg1 = `update public.communities set moderiert_am = now() where id = '${COMM}'`, zurueck = () => sql(`update public.communities set moderiert_am = null where id = '${COMM}'`);
    const o1 = randomUUID(); plan(o1, 'Ausblenden zuerst');
    const aus = nebenbei(`begin; ${weg1}; select pg_sleep(1.2); commit;`); await warte(500);
    const zo = await nebenbei(`select 'Z=' || ${eine(o1)}`); await aus; zurueck();
    pruefe('Zustellung wartet auf das Ausblenden und geht nicht hinaus', /Z=kanal/.test(zo.aus) && zahl(o1) === 0, JSON.stringify(zo));
    const o2 = randomUUID(); plan(o2, 'Zustellung zuerst');
    const zp = nebenbei(`begin; select ${eine(o2)}; select pg_sleep(1.5); commit;`); await warte(600);
    const ap = await nebenbei(weg1); const schonDa = zahl(o2); await zp; zurueck();
    pruefe('Ausblenden wartet auf die laufende Zustellung', ap.ok && schonDa === 1, `sichtbar ${schonDa} ${ap.fehler}`);

    // Austritt (hat den Plan, will die Community), Zustellung (will den Plan) und Ausblenden zugleich: kein Kreis.
    const o3 = randomUUID(); plan(o3, 'Dreierkreis');
    const austritt = nebenbei(`begin; delete from intern.geplante_kanalnachrichten where id = '${o3}'; select pg_sleep(1.4); update public.communities set name = name where id = '${COMM}'; commit;`); await warte(400);
    const zd = nebenbei(`select 'Z=' || ${eine(o3)}`); await warte(300);
    const [ausblenden, ae, ze] = await Promise.all([nebenbei(weg1), austritt, zd]); zurueck();
    pruefe('Austritt, Zustellung und Ausblenden zugleich: niemand bricht ab', ausblenden.ok && ae.ok && /Z=weg/.test(ze.aus), JSON.stringify([ausblenden, ae, ze]));

    // Das Planen läuft noch und hat die Vermerke schon gelesen: Das Abbrechen wartet, statt nichts zu finden.
    const p = randomUUID();
    sql(`create or replace function public.p196_langsam() returns trigger language plpgsql as $f$ begin if new.text = 'Unterwegs' then perform pg_sleep(1.5); end if; return new; end $f$; create trigger p196_langsam before insert on intern.geplante_kanalnachrichten for each row execute function public.p196_langsam()`);
    try {
      const pl = nebenbei(`begin; ${als} select 'P=' || public.kanalnachricht_planen('${a}','${KANAL}','${p}', now() + interval '1 hour', 'Unterwegs')::text; commit;`); await warte(700);
      const ab3 = await nebenbei(`begin; ${als} select 'E=' || public.geplante_kanalnachricht_abbrechen('${a}','${p}'); commit;`); const plE = await pl;
      pruefe('Abbrechen während des Planens: kein Plan bleibt', plE.ok && ab3.ok && planDa(p) === 0, JSON.stringify([plE, ab3]));
    } finally { sql('drop trigger if exists p196_langsam on intern.geplante_kanalnachrichten; drop function if exists public.p196_langsam()'); }

    // Austritt, solange das Planen läuft: Der frische Plan geht mit.
    const f = randomUUID();
    const neu = nebenbei(`begin; ${als} select public.kanalnachricht_planen('${a}','${KANAL}','${f}', now() + interval '1 hour', 'Frisch'); select pg_sleep(1.2); commit;`); await warte(500);
    const raus = await nebenbei(`delete from public.community_members where community_id='${COMM}' and user_id='${a}'`); const nr = await neu;
    pruefe('Austritt während des Planens nimmt den Plan mit', nr.ok && raus.ok && planDa(f) === 0, JSON.stringify([nr, raus]));
    sql(`insert into public.community_members (community_id, user_id) values ('${COMM}','${a}') on conflict do nothing`);

    // Dasselbe beim Ausschluss aus einem privaten Unterthema.
    const g = randomUUID(), gk = randomUUID(); kanalNeu(gk); sql(`update public.community_channels set privat = true where id = '${gk}'; insert into public.unterthema_mitglieder (channel_id, user_id) values ('${gk}','${a}')`);
    const neu2 = nebenbei(`begin; ${als} select public.kanalnachricht_planen('${a}','${gk}','${g}', now() + interval '1 hour', 'Frisch'); select pg_sleep(1.2); commit;`); await warte(500);
    const raus2 = await nebenbei(`delete from public.unterthema_mitglieder where channel_id='${gk}' and user_id='${a}'`); const nr2 = await neu2;
    pruefe('Ausschluss während des Planens nimmt den Plan mit', nr2.ok && raus2.ok && planDa(g) === 0, JSON.stringify([nr2, raus2]));

    // Planen gegen Löschen der Community: höchstens abgelehnt, nie verklemmt.
    const klemm = [];
    for (let i = 0; i < 12; i++) {
      const c = randomUUID(), k = randomUUID(), q = randomUUID(); comms.push(c); commNeu(c); kanalNeu(k, c);
      const [r, s] = await Promise.all([nebenbei(`begin; ${als} select public.kanalnachricht_planen('${a}','${k}','${q}', now() + interval '1 hour', 'x'); commit;`), nebenbei(`delete from public.communities where id='${c}'`)]);
      if (!s.ok || /deadlock/.test(r.fehler) || (!r.ok && !/lässt sich keine Nachricht planen/.test(r.fehler)) || planDa(q)) klemm.push(r.fehler + s.fehler);
    }
    pruefe('Community löschen gegen Planen ohne Verklemmen', !klemm.length, klemm.join().slice(0, 400));

    // Kontolöschung hält das Profil und will danach die Mitgliedszeile: Planen wartet am Profil und hält nichts.
    const h = randomUUID();
    const loesch = nebenbei(`begin; select 1 from public.profiles where id='${a}' for update; select pg_sleep(1.2); select 1 from public.community_members where community_id='${COMM}' and user_id='${a}' for update; rollback;`); await warte(500);
    const pl = await nebenbei(`begin; ${als} select public.kanalnachricht_planen('${a}','${KANAL}','${h}', now() + interval '1 hour', 'Waehrenddessen'); commit;`); const lo = await loesch;
    pruefe('Planen während der Kontolöschung verklemmt nicht', pl.ok && lo.ok, JSON.stringify([pl, lo]));

    // Je zwölfmal gegen die Zustellung: nie ein Deadlock, nie eine Nachricht ohne Ziel.
    for (const [name, weg] of [
      ['Austritt', (c) => `delete from public.community_members where community_id='${c}' and user_id='${a}'`],
      ['Unterthema löschen', (c) => `delete from public.community_channels where community_id='${c}'`],
      ['Community löschen', (c) => `delete from public.communities where id='${c}'`]]) {
      const fehler = [];
      for (let i = 0; i < 12; i++) {
        const c = randomUUID(), k = randomUUID(), q = randomUUID(); comms.push(c); commNeu(c); kanalNeu(k, c); plan(q, `${name} ${i}`, undefined, k);
        const [r, s] = await Promise.all([nebenbei(ALLE), nebenbei(weg(c))]);
        if (!r.ok || !s.ok) fehler.push(r.fehler + s.fehler);
        if (planDa(q)) fehler.push('Plan blieb');
      }
      pruefe(`${name} gegen Zustellung ohne Verklemmen`, !fehler.length, fehler.join().slice(0, 400));
    }

    // Der echte Zeitplan stellt ohne App zu.
    if (process.env.P5_DB) return; // Eigene Probe-Datenbank ohne pg_cron
    sql(`select cron.alter_job(jobid, active := true) ${JOB}`);
    const e = randomUUID(); plan(e, 'Vom Zeitplan', "date_trunc('minute', now()) + interval '1 minute'");
    const ende = Date.now() + 130000; while (!zahl(e) && Date.now() < ende) await warte(500);
    const verzug = Number(sql(`select coalesce(extract(epoch from created_at - date_trunc('minute', created_at)), 99) from public.community_channel_messages where id='${e}'`) || 99);
    pruefe('pg_cron stellt zur vollen Minute zu', zahl(e) === 1 && verzug < 5, `${verzug} s`); console.log(`       Verzug ${verzug.toFixed(2)} s`);
  } finally {
    sql(`select cron.alter_job(jobid, active := true) ${JOB}`);
    const liste = comms.map((c) => `'${c}'`).join();
    sql(`delete from public.communities where id in (${liste}); delete from public.notifications where target_id in (${liste})`);
    console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
