/**
 * Schema 200 gleichzeitig (OF Allein 23, Codex Runde 1): Zurücknehmen gegen Moderation und gegen eine
 * Reaktion, mit zwei echten Verbindungen. Nur lokale Supabase (Docker); räumt seine Zeilen weg.
 */
const { spawn } = require('node:child_process');
const { konten } = require('./_kontenpool');
const { partnerId: a, pruefId: b } = konten();
const u = (n) => `20000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const [COMM, KANAL, EINS, ZWEI, DREI, B1, VIER, FUENF, SECHS, SIEBEN, ACHT, NEUN, ZEHN] = Array.from({ length: 13 }, (_, i) => u(i + 1));
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? '  OK  ' : '  FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 300)}`); };
const sql = (s) => new Promise((ok) => {
  const p = spawn('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1'], { stdio: 'pipe' });
  let aus = '', fehler = ''; p.stdout.on('data', (d) => { aus += d; }); p.stderr.on('data', (d) => { fehler += d; });
  p.on('close', (code) => ok({ code, aus: aus.trim(), fehler })); p.stdin.end(s);
});
const muss = async (s) => { const r = await sql(s); if (r.code) throw new Error(r.fehler); return r.aus; };
const als = (k, s, warte = 0) => sql(`begin; select set_config('request.jwt.claims','{"sub":"${k}","role":"authenticated"}',true); select set_config('request.jwt.claim.sub','${k}',true); set local role authenticated;\n${s};\n${warte ? `select pg_sleep(${warte});` : ''}\ncommit;`);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const entfernen = (m) => `select 'E:' || public.meldung_entscheiden('${m}','entfernen','Verstoß gegen die Richtlinien, Probe 200.','regeln')::text`;
const zurueck = (id, wer = a) => `select public.kanal_nachricht_zuruecknehmen('${wer}','${id}')`; // b hat die Community angelegt

(async () => {
  if (await muss(`select public.ist_testkonto('${a}') and public.ist_testkonto('${b}')`) !== 't') throw new Error('Keine Testkonten');
  const mod = await muss(`select id from public.profiles where public.ist_testkonto(id) and id not in ('${a}','${b}') and not exists (select 1 from public.moderatoren m where m.user_id = profiles.id) and exists (select 1 from public.konto_alter k where k.user_id = profiles.id and k.status = 'frei' and k.geburtsdatum < '2000-01-01') order by id desc limit 1`);
  if (!mod) throw new Error('Kein drittes volljähriges Testkonto ohne Rolle');
  const meine = `(select id from public.reports where target_id in ('${EINS}','${DREI}','${SECHS}','${NEUN}'))`;
  const weg = () => muss(`drop trigger if exists g200_bremse on public.community_channel_messages; drop function if exists intern.g200_bremse(); delete from public.beschwerden where meldung_id in ${meine}; delete from public.moderation_protokoll where meldung_id in ${meine}; delete from public.reports where target_id in ('${EINS}','${DREI}','${SECHS}','${NEUN}');
    delete from public.communities where id = '${COMM}'; delete from public.moderatoren where user_id = '${mod}';`);
  try {
    await muss(`insert into public.communities(id,name,visibility,created_by) values('${COMM}','Gleichzeitig 200','public','${b}');
      insert into public.community_members(community_id,user_id) values('${COMM}','${a}'),('${COMM}','${b}') on conflict do nothing;
      insert into public.community_channels(id,community_id,slug,name) values('${KANAL}','${COMM}','g200','g200');
      insert into public.community_channel_messages(id,channel_id,sender_id,text) values('${EINS}','${KANAL}','${a}','geheim eins'),('${ZWEI}','${KANAL}','${a}','geheim zwei'),('${DREI}','${KANAL}','${a}','geheim drei'),('${VIER}','${KANAL}','${a}','vier'),('${FUENF}','${KANAL}','${a}','fünf'),('${SECHS}','${KANAL}','${a}','sechs'),('${SIEBEN}','${KANAL}','${a}','sieben'),('${ACHT}','${KANAL}','${a}','acht'),('${NEUN}','${KANAL}','${a}','neun'),('${ZEHN}','${KANAL}','${a}','zehn');
      insert into public.kanalnachricht_reaktionen(message_id,user_id,emoji) select x,'${b}','👍' from unnest(array['${VIER}','${FUENF}','${SECHS}','${SIEBEN}','${ACHT}','${NEUN}','${ZEHN}']::uuid[]) x;
      insert into public.moderatoren(user_id) values('${mod}');`);
    const gemeldet = async (n) => {
      const r = await als(b, `select public.inhalt_melden('kanal_nachricht','${n}','mobbing','Gleichzeitig 200: bitte ansehen',true,'{}'::jsonb)`);
      const id = await muss(`select id from public.reports where target_id='${n}'`);
      if (r.code || !id) throw new Error('Melden: ' + r.fehler + r.aus);
      return id;
    };
    const M1 = await gemeldet(EINS), M3 = await gemeldet(DREI);

    // Rücknahme zuerst, die Moderation trifft auf die offene Transaktion.
    const [r, e] = await Promise.all([als(a, zurueck(EINS), 2), pause(700).then(() => als(mod, entfernen(M1)))]);
    pruefe('Zurücknehmen und Entfernen laufen beide durch', !r.code && /"ok": true/.test(e.aus), r.fehler + e.fehler + e.aus);
    pruefe('Gesichert ist der zurückgenommene Stand', await muss(`select entfernte_zeile ->> 'text' = '' and entfernte_zeile ->> 'deleted_at' is not null from public.reports where id='${M1}'`) === 't');
    await muss(`insert into public.beschwerden(id,meldung_id,von,rolle,text) values('${B1}','${M1}','${a}','betroffen','Gleichzeitig 200, bitte prüfen.')`);
    const h = await als(mod, `select 'H:' || public.beschwerde_entscheiden('${B1}','aufgehoben','Kein Verstoß erkennbar, Probe 200.')::text`);
    pruefe('Beschwerde aufgehoben', /"ok": true/.test(h.aus), h.fehler + h.aus);
    pruefe('Zurückgenommenes bleibt leer', await muss(`select count(*) from public.community_channel_messages where id='${EINS}' and text='' and deleted_at is not null`) === '1');

    // Moderation zuerst: Die Rücknahme wartet und findet dann keine Nachricht mehr.
    const [e3, r3] = await Promise.all([als(mod, entfernen(M3), 2), pause(700).then(() => als(a, zurueck(DREI)))]);
    pruefe('Entfernt zuerst: Zurücknehmen meldet das, statt Erfolg zu behaupten', !e3.code && /lässt sich nicht zurücknehmen/.test(r3.fehler), e3.fehler + r3.fehler);

    // Reaktion während der Rücknahme.
    const [r2, k] = await Promise.all([als(a, zurueck(ZWEI), 2), pause(700).then(() => als(b, `insert into public.kanalnachricht_reaktionen(message_id,user_id,emoji) values('${ZWEI}','${b}','👍')`))]);
    pruefe('Reaktion während der Rücknahme wird abgewiesen', !r2.code && k.code !== 0, r2.fehler + k.fehler);
    pruefe('Keine Reaktion bleibt hängen', await muss(`select count(*) from public.kanalnachricht_reaktionen where message_id='${ZWEI}'`) === '0');

    // Vorhandene Reaktion wegnehmen oder wechseln, während die Nachricht schon gesperrt ist: kein 40P01.
    // Die Bremse hält die Rücknahme und das Entfernen zwischen Sperren und Löschen der Reaktionen an.
    const M6 = await gemeldet(SECHS), M9 = await gemeldet(NEUN);
    await muss(`create function intern.g200_bremse() returns trigger language plpgsql as $f$ begin perform pg_sleep(3); return coalesce(new, old); end $f$;
      create trigger g200_bremse before update of deleted_at or delete on public.community_channel_messages for each row execute function intern.g200_bremse();`);
    for (const [name, erst, dann, n] of [
      ['Reaktion wegnehmen gegen Zurücknehmen', () => als(a, zurueck(VIER)), 'delete from public.kanalnachricht_reaktionen where', VIER],
      ['Reaktion wechseln gegen Zurücknehmen', () => als(a, zurueck(FUENF)), "update public.kanalnachricht_reaktionen set emoji='😂' where", FUENF],
      ['Reaktion wegnehmen gegen Entfernen', () => als(mod, entfernen(M6)), 'delete from public.kanalnachricht_reaktionen where', SECHS],
    ]) {
      const [x, y] = await Promise.all([erst(), pause(900).then(() => als(b, `${dann} message_id='${n}' and user_id='${b}'`))]);
      pruefe(name + ': beide laufen durch', !x.code && !y.code, x.fehler + y.fehler);
      pruefe('… und keine Reaktion bleibt', await muss(`select count(*) from public.kanalnachricht_reaktionen where message_id='${n}'`) === '0');
    }

    // Der Gründer löscht: gegen eine Reaktion, gegen den Absender, gegen die Moderation.
    const stand = (n) => muss(`select concat_ws(',', text = '', deleted_at is not null, vom_ersteller) from public.community_channel_messages where id='${n}'`);
    for (const [name, erst, dann, n, soll] of [
      ['Gründer löscht, Reaktion geht gleichzeitig weg', () => als(b, zurueck(SIEBEN, b)), () => als(b, `delete from public.kanalnachricht_reaktionen where message_id='${SIEBEN}' and user_id='${b}'`), SIEBEN, 't,t,t'],
      ['Gründer löscht, Absender nimmt gleichzeitig zurück', () => als(b, zurueck(ACHT, b)), () => als(a, zurueck(ACHT)), ACHT, 't,t,t'],
      ['Absender nimmt zurück, Gründer löscht gleichzeitig', () => als(a, zurueck(ZEHN)), () => als(b, zurueck(ZEHN, b)), ZEHN, 't,t'],
      ['Moderation entfernt, Gründer löscht gleichzeitig', () => als(mod, entfernen(M9)), () => als(b, zurueck(NEUN, b)), NEUN, ''],
    ]) {
      const [x, y] = await Promise.all([erst(), pause(900).then(dann)]);
      const s = await stand(n);
      // Nach dem Entfernen gibt es die Nachricht nicht mehr: Dann sagt die Funktion das, statt zu blockieren.
      pruefe(name, !x.code && !/deadlock/.test(y.fehler) && (soll ? !y.code : /lässt sich nicht zurücknehmen/.test(y.fehler)) && s === soll, `${s} ${x.fehler}${y.fehler}`);
    }
  } finally { await weg(); }
  console.log(`${gut} von ${alle} Prüfungen bestanden (gleichzeitig, Schema 200)`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error('ABBRUCH', e.message.slice(0, 900)); process.exitCode = 2; });
