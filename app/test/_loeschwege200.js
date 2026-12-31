/**
 * Schema 200, Sperrreihenfolge (OF Allein 23, Codex Runde 2): Community, Unterthema und Konto löschen,
 * Zurücksetzen und Fristlauf gegen Reaktion, Rücknahme, Meldung und Entscheidung, mit zwei echten Verbindungen.
 * Nur lokale Supabase (Docker). Räumt seine Zeilen weg; zuruecksetzen() leert das erste Prüfkonto wie sonst auch.
 */
const { spawn } = require('node:child_process');
const { konten } = require('./_kontenpool');
if (process.env.PRUEF_ZIEL !== 'lokal') { console.error('Nur lokal'); process.exit(2); }
const { partnerId: a, pruefId: b } = konten();
const u = (n) => `20000000-0000-4000-8200-${String(n).padStart(12, '0')}`;
const DB = process.env.P5_DB || 'postgres';
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? '  OK  ' : '  FEHL'} ${n}${w ? '' : ' — ' + String(z).replace(/\s+/g, ' ').slice(0, 260)}`); };
const sql = (s) => new Promise((ok) => {
  const p = spawn('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-d', DB, '-Atq', '-v', 'ON_ERROR_STOP=1'], { stdio: 'pipe' });
  let aus = '', fehler = ''; p.stdout.on('data', (d) => { aus += d; }); p.stderr.on('data', (d) => { fehler += d; });
  p.on('close', (code) => ok({ code, aus: aus.trim(), fehler })); p.stdin.end(s);
});
const muss = async (s) => { const r = await sql(s); if (r.code) throw new Error(r.fehler); return r.aus; };
const als = (k, s) => sql(`begin; select set_config('request.jwt.claims','{"sub":"${k}","role":"authenticated"}',true); select set_config('request.jwt.claim.sub','${k}',true); set local role authenticated;\n${s};\ncommit;`);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const roh = (s) => `begin; set local session_replication_role = replica; ${s}; commit;`;
const PFAD = (n) => `messages/loeschwege200-${n}.jpg`;
const AUTOR = u(900), MELDER = u(901), MOD = u(902), NUMMER = '+4915900200200', CHAT = u(800), DM = u(801);
const COMM = u(1), K1 = u(2), K2 = u(3), COMM2 = u(4), K3 = u(5);
const N = (i) => u(100 + i);
const NACHRICHTEN = 'public.community_channel_messages', AUFTRAEGE = 'public.medien_loeschauftraege';
/** Hält eine Sitzung mitten im Löschen an: die Nachricht ist schon gesperrt, die Kaskade steht noch aus. */
const bremse = (tabelle, wann) => muss(`create or replace function intern.l200_bremse() returns trigger language plpgsql as $f$ begin perform pg_sleep(2.5); return coalesce(new, old); end $f$;
  drop trigger if exists l200_bremse on ${tabelle}; create trigger l200_bremse ${wann} on ${tabelle} for each row ${tabelle === NACHRICHTEN ? `when (old.id::text like '20000000-0000-4000-8200-%')` : ''} execute function intern.l200_bremse();`);
const los = (...t) => muss(t.map((x) => `drop trigger if exists l200_bremse on ${x};`).join(''));
/** Wartet, bis die erste Sitzung wirklich in der Bremse steht; eine feste Pause träfe langsame Wege zu früh. */
const gebremst = async () => {
  for (let i = 0; i < 60; i++) { if (await muss(`select count(*) from pg_stat_activity where datname='${DB}' and wait_event='PgSleep'`) !== '0') return pause(150); await pause(50); }
  throw new Error('Bremse nie erreicht');
};
const wechseln = (n) => als(b, `update public.kanalnachricht_reaktionen set emoji='😂' where message_id='${n}' and user_id='${b}'`);
const nichtVerklemmt = (x) => !/deadlock/.test(x.fehler);
/** Bekäme der Aufräumer die Datei jetzt? Verworfen, damit nichts abgeholt bleibt. */
const abholbar = async (pfad) => (await muss(`begin; update ${AUFTRAEGE} set versuche=-1, zuletzt=null where pfad='${pfad}'; select 'J' from public.medien_loeschauftraege_holen(200) h where h.pfad='${pfad}'; rollback;`)) === 'J';

(async () => {
  if (await muss(`select public.ist_testkonto('${a}') and public.ist_testkonto('${b}')`) !== 't') throw new Error('Keine Testkonten');
  const mod = await muss(`select id from public.profiles where public.ist_testkonto(id) and id not in ('${a}','${b}') order by id desc limit 1`);
  const weg = async () => {
    await los(NACHRICHTEN, AUFTRAEGE, 'public.reports');
    await muss(`drop function if exists intern.l200_bremse(); delete from public.reports where target_id::text like '20000000-0000-4000-8200-%';
      delete from public.communities where id in ('${COMM}','${COMM2}'); delete from public.chats where id='${CHAT}';
      delete from public.medien_objekte where pfad like 'messages/loeschwege200-%' and owner_id is null; `);
    await sql(`do $$ declare k uuid; begin foreach k in array array['${AUTOR}','${MELDER}','${MOD}']::uuid[] loop if exists (select 1 from auth.users where id=k) then perform public.konto_loeschen_ausfuehren(k); end if; end loop; end $$;`);
    await muss(`delete from public.gesperrte_nummern where hash=public.nummer_hash('${NUMMER}'); delete from ${AUFTRAEGE} where pfad like 'messages/loeschwege200-%'; delete from public.medien_objekte where pfad like 'messages/loeschwege200-%' and owner_id is null;`);
  };
  const konto = (id, n) => muss(`do $$ begin if exists (select 1 from auth.users where id='${id}') then perform public.konto_loeschen_ausfuehren('${id}'); end if; end $$;
    insert into auth.users(id,email,raw_user_meta_data) values('${id}','l200-${n}@example.invalid','{"name":"L200 ${n}","handle":"@l200${n}","geburtsdatum":"1990-01-01","land":"DE"}');
    update public.konto_alter set status='frei' where user_id='${id}';`);
  /** Nachricht mit Reaktion von b; mit Bild gehört die Datei dem Absender. */
  const nachricht = (i, wer, { kanal = K1, bild = false, abgelaufen = false } = {}) => muss(roh(`
    ${bild ? `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${PFAD(i)}','${wer}','image/jpeg',1000,repeat('a',64)) on conflict do nothing;` : ''}
    insert into ${NACHRICHTEN}(id,channel_id,sender_id,text,media_url,media_type,selbstloeschung_am) values('${N(i)}','${kanal}','${wer}','n${i}',${bild ? `public.medien_adresse('${PFAD(i)}'),'image'` : 'null,null'},${abgelaufen ? "now() - interval '1 second'" : 'null'});
    insert into public.kanalnachricht_reaktionen(message_id,user_id,emoji) values('${N(i)}','${b}','👍')`));
  const communityAnlegen = (id, kanaele, wer) => muss(`insert into public.communities(id,name,visibility,created_by) values('${id}','Löschwege 200','public','${wer}');
    insert into public.community_members(community_id,user_id) select '${id}', x from unnest(array['${a}','${b}','${mod}']::uuid[]) x on conflict do nothing;
    insert into public.community_channels(id,community_id,slug,name) values ${kanaele.map((k, i) => `('${k}','${id}','l200${i}','l200${i}')`).join(',')};`);
  const FRISTLAUF = await muss(`select command from cron.job where jobname='all-media-nachrichtenfrist'`);
  const zurueck = (n, wer = b) => als(wer, `select public.kanal_nachricht_zuruecknehmen('${wer}','${n}')`);
  const loeschen = (k) => sql(`select public.konto_loeschen_ausfuehren('${k}')`);
  const melden = (art, n, wer = mod) => als(wer, `select 'M:' || public.inhalt_melden('${art}','${n}','mobbing','Löschwege 200: bitte ansehen',true,'{}'::jsonb)::text`);

  try {
    await weg();
    await communityAnlegen(COMM, [K1, K2], b);
    // ------------------------------------------- Kaskaden gegen eine Reaktion (Befund 2)
    await bremse(NACHRICHTEN, 'before delete');
    const gegen = async (name, i, erst, dann = wechseln) => {
      const [x, y] = await Promise.all([erst(), gebremst().then(() => dann(N(i)))]);
      pruefe(`${name} gegen Emoji-Wechsel: beide laufen durch`, !x.code && !y.code, x.fehler + y.fehler);
      pruefe('… und die Nachricht ist weg', await muss(`select count(*) from ${NACHRICHTEN} where id='${N(i)}'`) === '0');
    };
    await nachricht(1, a, { kanal: K2 });
    await gegen('Unterthema löschen', 1, () => sql(`delete from public.community_channels where id='${K2}'`));
    await communityAnlegen(COMM2, [K3], b); await nachricht(2, a, { kanal: K3 });
    await gegen('Community löschen', 2, () => als(b, `delete from public.communities where id='${COMM2}'`));
    await nachricht(3, a, { abgelaufen: true });
    // Abgelaufenes sieht b nicht mehr. Der Wechsel begann also davor, darum hier ohne Leseregel.
    await gegen('Fristlauf', 3, () => sql(FRISTLAUF), (n) => sql(`update public.kanalnachricht_reaktionen set emoji='😂' where message_id='${n}'`));
    await nachricht(4, a);
    await gegen('Zurücksetzen', 4, () => als(a, `select public.zuruecksetzen('${a}')`));
    await konto(AUTOR, 'autor'); await nachricht(5, AUTOR);
    await gegen('Konto löschen', 5, () => loeschen(AUTOR));
    await los(NACHRICHTEN);

    // ------------------------------------------- Kontolöschung gegen Löschauftrag (Befund 3)
    await bremse(AUFTRAEGE, 'after insert');
    for (const [i, name, erst, dann, ok] of [
      [10, 'Konto löschen, Gründer löscht gleichzeitig', () => loeschen(AUTOR), () => zurueck(N(10)), /lässt sich nicht zurücknehmen/],
      [11, 'Gründer löscht, Konto löschen gleichzeitig', () => zurueck(N(11)), () => loeschen(AUTOR), null],
      [12, 'Konto löschen, Fristlauf gleichzeitig', () => loeschen(AUTOR), () => sql(FRISTLAUF), null],
      [13, 'Fristlauf, Konto löschen gleichzeitig', () => sql(FRISTLAUF), () => loeschen(AUTOR), null],
    ]) {
      await konto(AUTOR, 'autor'); await nachricht(i, AUTOR, { bild: true });
      if (i > 11) await muss(roh(`update ${NACHRICHTEN} set selbstloeschung_am = now() where id='${N(i)}'`));
      const [x, y] = await Promise.all([erst(), gebremst().then(dann)]);
      pruefe(name, nichtVerklemmt(x) && nichtVerklemmt(y) && !x.code && (ok ? ok.test(y.fehler) : !y.code), x.fehler + y.fehler);
      pruefe('… Konto weg, Datei vorgemerkt', await muss(`select not exists (select 1 from public.profiles where id='${AUTOR}') and exists (select 1 from ${AUFTRAEGE} where pfad='${PFAD(i)}')`) === 't');
    }
    await los(AUFTRAEGE);

    // ------------------------------------------- Meldung gegen Löschen (Befund 1)
    await konto(AUTOR, 'autor'); await konto(MELDER, 'melder');
    await muss(`insert into public.community_members(community_id,user_id) values('${COMM}','${MELDER}') on conflict do nothing`);
    await muss(roh(`insert into public.chats(id,is_group,created_by) values('${CHAT}',true,'${AUTOR}'); insert into public.chat_members(chat_id,user_id) values('${CHAT}','${AUTOR}'),('${CHAT}','${MELDER}');
      insert into public.messages(id,chat_id,sender_id,text) values('${DM}','${CHAT}','${AUTOR}','direkt')`));
    await nachricht(20, AUTOR, { bild: true }); await nachricht(21, AUTOR); await nachricht(22, AUTOR); await nachricht(23, AUTOR);
    await bremse('public.reports', 'before insert');
    const [m, z, frueh] = await Promise.all([melden('kanal_nachricht', N(20), MELDER), gebremst().then(() => zurueck(N(20))), gebremst().then(() => pause(900)).then(() => abholbar(PFAD(20)))]);
    pruefe('Meldung läuft, Gründer löscht: beide laufen durch', /"ok": true/.test(m.aus) && !z.code, m.fehler + m.aus + z.fehler);
    pruefe('Der Aufräumer bekommt die Datei nicht vor der Meldung', !frueh);
    pruefe('… und danach auch nicht, solange sie offen ist', !(await abholbar(PFAD(20))));
    pruefe('Der Beleg nennt die Datei, die Nachricht ist gelöscht', await muss(`select (select beleg ->> 'medien' = public.medien_adresse('${PFAD(20)}') from public.reports where target_id='${N(20)}') and (select deleted_at is not null from ${NACHRICHTEN} where id='${N(20)}')`) === 't');
    const [md, , vorher] = await Promise.all([melden('message', DM, MELDER), gebremst().then(() => sql(`update public.messages set deleted_at=now(), text='' where id='${DM}'`)), gebremst().then(() => pause(900)).then(() => muss(`select deleted_at is null from public.messages where id='${DM}'`))]);
    pruefe('Chat: Zurücknehmen wartet auf die laufende Meldung', /"ok": true/.test(md.aus) && vorher === 't', md.fehler + md.aus + vorher);
    await los('public.reports'); await bremse(NACHRICHTEN, 'before update of deleted_at');
    const [z2, m2] = await Promise.all([zurueck(N(21)), gebremst().then(() => melden('kanal_nachricht', N(21), MELDER))]);
    pruefe('Gründer löscht zuerst: Die Meldung findet nichts mehr', !z2.code && /"grund": "ziel"/.test(m2.aus), z2.fehler + m2.fehler + m2.aus);
    await los(NACHRICHTEN); await bremse('public.reports', 'before insert');
    const [m3, k3] = await Promise.all([melden('kanal_nachricht', N(22), MELDER), gebremst().then(() => loeschen(AUTOR))]);
    pruefe('Meldung läuft, Autor löscht sein Konto: beide laufen durch', /"ok": true/.test(m3.aus) && !k3.code, m3.fehler + m3.aus + k3.fehler);
    await los('public.reports');

    // ------------------------------------------- Codex Runde 3: Entscheidung, eigene Community, neue Reaktion
    await konto(MOD, 'mod'); await muss(`insert into public.moderatoren(user_id) values('${MOD}') on conflict do nothing`);
    const meldung = async (i) => { await melden('kanal_nachricht', N(i), MELDER); return muss(`select id from public.reports where target_id='${N(i)}'`); };
    const entscheiden = (id) => als(MOD, `select 'E:' || public.meldung_entscheiden('${id}','entfernen_sperren','Löschwege 200: Begründung, lang genug','regeln',7)::text`);
    await konto(AUTOR, 'autor'); await nachricht(30, AUTOR, { bild: true }); const r30 = await meldung(30);
    await bremse(AUFTRAEGE, 'after insert');
    const [k4, e4] = await Promise.all([loeschen(AUTOR), gebremst().then(() => entscheiden(r30))]);
    pruefe('Konto löschen, Moderator entscheidet gleichzeitig: beide laufen durch', !k4.code && !e4.code && /"ok": false/.test(e4.aus), k4.fehler + e4.fehler + e4.aus);
    await los(AUFTRAEGE);
    await konto(AUTOR, 'autor'); await muss(`update public.profiles set phone='${NUMMER}' where id='${AUTOR}'`); await nachricht(31, AUTOR); const r31 = await meldung(31);
    await bremse(NACHRICHTEN, 'before delete');
    const [e5, k5] = await Promise.all([entscheiden(r31), gebremst().then(() => loeschen(AUTOR))]);
    pruefe('Moderator sperrt, Konto löschen gleichzeitig: beide laufen durch', !k5.code && /"ok": true/.test(e5.aus), e5.fehler + e5.aus + k5.fehler);
    pruefe('… und die Sperre gilt weiter für die Rufnummer', await muss(`select count(*) from public.gesperrte_nummern where hash=public.nummer_hash('${NUMMER}')`) === '1');
    await los(NACHRICHTEN);
    await konto(AUTOR, 'autor'); await muss(`delete from public.communities where id='${COMM2}'`); await communityAnlegen(COMM2, [K3], AUTOR); await nachricht(32, AUTOR, { kanal: K3, bild: true });
    await bremse(AUFTRAEGE, 'after insert');
    const [k6, c6] = await Promise.all([loeschen(AUTOR), gebremst().then(() => als(AUTOR, `delete from public.communities where id='${COMM2}'`))]);
    pruefe('Gründer löscht Konto und Community gleichzeitig: beide laufen durch', !k6.code && !c6.code, k6.fehler + c6.fehler);
    pruefe('… Konto weg, Datei vorgemerkt', await muss(`select not exists (select 1 from public.profiles where id='${AUTOR}') and exists (select 1 from ${AUFTRAEGE} where pfad='${PFAD(32)}')`) === 't');
    // Die Löschung wartet auf eine ältere Reaktion. Eine neue Reaktion an
    // der zweiten Nachricht darf in dieser Zeit nicht mehr gespeichert werden.
    await konto(AUTOR, 'autor'); await nachricht(40, AUTOR); await nachricht(41, AUTOR, { bild: true });
    await muss(`delete from public.kanalnachricht_reaktionen where message_id='${N(41)}'`);
    const hinzufuegen = () => als(b, `insert into public.kanalnachricht_reaktionen(message_id,user_id,emoji)
      values('${N(41)}','${b}','👍')`);
    const [block, k7, n7] = await Promise.all([
      sql(`begin; select 1 from public.kanalnachricht_reaktionen where message_id='${N(40)}' for update; select pg_sleep(2.5); commit;`),
      gebremst().then(() => loeschen(AUTOR)),
      gebremst().then(() => pause(450)).then(hinzufuegen),
    ]);
    pruefe('Reaktion zwischen den Sperren: die Kontolöschung läuft beim ersten Versuch durch', !block.code && !k7.code, block.fehler + k7.fehler);
    pruefe('Reaktion nach Beginn der Löschung wird abgewiesen', !!n7.code &&
      /violates foreign key constraint|row-level security policy/.test(n7.fehler), n7.fehler);
    const wechsel = await als(b, `update public.kanalnachricht_reaktionen set emoji='😂'
      where message_id='${N(41)}' and user_id='${b}' returning 'gewechselt'`);
    pruefe('Verspäteter Emoji-Wechsel ändert keine Zeile', !wechsel.code && !wechsel.aus.includes('gewechselt'), wechsel.fehler);
    pruefe('Konto und Nachricht sind weg, Datei ist vorgemerkt', await muss(`select
      not exists (select 1 from public.profiles where id='${AUTOR}')
      and not exists (select 1 from ${NACHRICHTEN} where id='${N(41)}')
      and exists (select 1 from ${AUFTRAEGE} where pfad='${PFAD(41)}')`) === 't');
    // Löscht ein Mitglied sein Konto, aktualisiert seine Kaskade die
    // Community. Die gleichzeitige Löschung des Gründers darf die Community
    // daher nicht vor der gemeinsamen Sperre halten.
    await konto(AUTOR, 'autor'); await konto(MELDER, 'melder');
    await muss(`delete from public.communities where id='${COMM2}'`);
    await communityAnlegen(COMM2, [K3], MELDER);
    await muss(`insert into public.community_members(community_id,user_id) values('${COMM2}','${AUTOR}')`);
    await nachricht(42, AUTOR, { kanal: K3, bild: true });
    await nachricht(43, MELDER, { kanal: K3 });
    const [mitglied, gruender] = await Promise.all([
      loeschen(AUTOR),
      gebremst().then(() => loeschen(MELDER)),
    ]);
    pruefe('Mitglied und Gründer können gleichzeitig ihre Konten löschen', !mitglied.code && !gruender.code,
      mitglied.fehler + gruender.fehler);
    pruefe('Beide Konten und ihre Nachrichten sind weg', await muss(`select
      not exists (select 1 from public.profiles where id in ('${AUTOR}','${MELDER}'))
      and not exists (select 1 from ${NACHRICHTEN} where id in ('${N(42)}','${N(43)}'))`) === 't');
    await los(AUFTRAEGE);
  } finally { await weg(); }
  console.log(`${gut} von ${alle} Prüfungen bestanden (Löschwege, Schema 200)`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.error('ABBRUCH', e.message.slice(0, 900)); process.exitCode = 2; });
