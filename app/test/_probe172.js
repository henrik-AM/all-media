/**
 * Probe Schema 172 (G15-6 „Mein Gesicht ohne Erlaubnis“) in einer verworfenen
 * Transaktion.
 *
 * Spielt SUPABASE_SCHEMA_172 innerhalb der Transaktion ein (auf Live vor dem
 * Einspielen, danach idempotent), legt vier Wegwerfkonten an
 * (A zeigt das Gesicht, B meldet, C unbeteiligt, M Moderation), prüft
 * normalen Weg UND Abgrenzung und verwirft alles. Danach Kontrolle, dass
 * nichts geblieben ist.
 *
 *   6.1  inhalt_melden nimmt eigenes_gesicht für Beitrag und Story an,
 *        der alte Weg („[eigenes_gesicht] …“) auch; Unbekanntes nicht.
 *   6.2  Die Moderation (meldungen_liste) bekommt Kategorie, Art, Ziel,
 *        betroffenes Konto und den Medienbeleg; die meldende Person bekommt
 *        die Eingangsbestätigung (Rechtsmitteilung) und sieht die Meldung in
 *        meine_meldungen; C und A sehen sie nicht. Die Moderation kann mit
 *        § 22 KUG entscheiden.
 *
 * SUPABASE_TOKEN=… node test/_probe172.js (Live)
 * scripts/lokale-supabase/pruefen-lokal.sh -- node test/_probe172.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf172172-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), C = id(3), M = id(4);
const S3 = id(203), S4 = id(204), HL = id(601);
const S2 = id(202), K2 = id(302), CH = id(401), N1 = id(501), N2 = id(502);
const P1 = id(101), P2 = id(102), P3 = id(103), S1 = id(201), K1 = id(301);
const checks = ['R3 alter Weg lehnt eigenes_gesicht ab'];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s, rolle = 'authenticated') =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"${rolle}"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role ${rolle};do $probe$ declare n bigint;r jsonb;x boolean;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe172-${n}@example.invalid','{"name":"Probe 172 ${n}","handle":"@probe172${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;

const pfadP = `posts/${A}-probe172.jpg`;
const pfadS = `stories/${A}-probe172.jpg`;
let urlP = '';
let urlS = '';

function schema172() {
  const f = fs.readdirSync(root).find((p) => p.startsWith('SUPABASE_SCHEMA_172_'));
  return fs.readFileSync(path.join(root, f), 'utf8');
}

const melden = (art, ziel, kat, begr = 'Das bin ich, ohne meine Erlaubnis.') =>
  `r:=public.inhalt_melden('${art}','${ziel}','${kat}','${begr}',true,null);`;

function sql() {
  let s = `begin;set local statement_timeout='60s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += schema172() + '\n';
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(C, 'c') + konto(M, 'm');
  s += `insert into public.moderatoren(user_id) values('${M}');`;
  // Medien von A: Beleg im Medienvertrag, dann Beitrag und Story mit Bild.
  s += `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${pfadP}','${A}','image/jpeg',10,repeat('a',64)),('${pfadS}','${A}','image/jpeg',10,repeat('b',64));`;
  s += als(A,
    `insert into public.posts(id,user_id,kind,media_url,description) values('${P1}','${A}','post','${urlP}','probe172 gesicht');` +
    `insert into public.posts(id,user_id,kind,description) values('${P2}','${A}','post','probe172 alter weg');` +
    `insert into public.stories(id,user_id,media_type,media_url,caption,in_videos,in_messenger) values('${S1}','${A}','image','${urlS}','s',true,false);` +
    `insert into public.comments(id,post_id,user_id,text) values('${K1}','${P1}','${A}','probe172 kommentar');` +
    `insert into public.comments(id,post_id,user_id,text) values('${K2}','${P2}','${A}','probe172 k2');` +
    `insert into public.posts(id,user_id,kind,media_url,description,publish_at) values('${P3}','${A}','post','${urlP}','probe172 geplant',now()+interval '2 days');`);

  // 6.1 Meldeweg: B meldet Beitrag und Story mit dem neuen Grund.
  s += als(B,
    melden('post', P1, 'eigenes_gesicht') +
    check('6.1 Beitrag mit eigenes_gesicht gemeldet', `(r->>'ok')::boolean and r->>'id' is not null and not coalesce((r->>'schon')::boolean,false)`) +
    `perform set_config('probe.meldung',r->>'id',true);` +
    melden('post', P1, 'eigenes_gesicht') +
    check('6.1 gleiche Meldung erneut: dieselbe Zeile (schon)', `(r->>'schon')::boolean and r->>'id'=current_setting('probe.meldung',true)`) +
    melden('story', S1, 'eigenes_gesicht') +
    check('6.1 Story mit eigenes_gesicht gemeldet', `(r->>'ok')::boolean`) +
    `perform set_config('probe.story',r->>'id',true);` +
    melden('post', P3, 'eigenes_gesicht') +
    check('R1/B1 geplanter (unlesbarer) Beitrag: ziel, keine Meldung', `r->>'grund'='ziel'`) +
    melden('post', P1, 'gesicht') +
    check('6.1 unbekannte Kategorie abgelehnt (kategorie)', `r->>'grund'='kategorie'`) +
    melden('comment', K1, 'eigenes_gesicht') +
    check('6.1 Datenbank nimmt den Grund auch bei Kommentar an (alte Website)', `(r->>'ok')::boolean`) +
    // Alter Weg ohne inhalt_melden: Schlüssel aus dem Präfix.
    `begin insert into public.reports(target_type,target_id,reason) values('post','${P2}','[eigenes_gesicht] Mein Gesicht ohne Erlaubnis'); perform pg_temp.pruefe('R3 alter Weg lehnt eigenes_gesicht ab',false); exception when invalid_parameter_value then perform pg_temp.pruefe('R3 alter Weg lehnt eigenes_gesicht ab',true); end;` +
    // Eingangsbestätigung und eigene Liste.
    check('6.2 B sieht die Meldung in meine_meldungen mit Grund und Art', `exists(select 1 from public.meine_meldungen() m where m.id::text=current_setting('probe.meldung',true) and m.kategorie='eigenes_gesicht' and m.art='post' and m.status='eingegangen')`) +
    check('6.2 B sieht auch die Story-Meldung', `exists(select 1 from public.meine_meldungen() m where m.id::text=current_setting('probe.story',true) and m.kategorie='eigenes_gesicht' and m.art='story')`) +
    deny('6.2 B kann meldungen_liste nicht', `perform * from public.meldungen_liste('eingegangen')`));

  s += admin(
    check('6.2 Zeile: Kategorie, Art, Ziel, betroffenes Konto, Medienbeleg (Beitrag)', `exists(select 1 from public.reports r where r.id::text=current_setting('probe.meldung',true) and r.kategorie='eigenes_gesicht' and r.target_type='post' and r.target_id='${P1}' and r.ziel_profil='${A}' and r.reported_by='${B}' and r.beleg->>'medien'='${urlP}' and r.gutglaeubig)`) +
    check('6.2 Zeile Story: Medienbeleg der Story', `exists(select 1 from public.reports r where r.id::text=current_setting('probe.story',true) and r.target_id='${S1}' and r.ziel_profil='${A}' and r.beleg->>'medien'='${urlS}')`) +
    check('R3 alter Weg: keine Zeile angelegt', `not exists(select 1 from public.reports r where r.target_id='${P2}' and r.reported_by='${B}')`) +
    check('6.2 Eingangsbestätigung an B (Rechtsmitteilung)', `exists(select 1 from public.notifications n where n.user_id='${B}' and n.art='system' and n.target_id::text=current_setting('probe.meldung',true))`) +
    check('6.2 keine Mitteilung an A oder C zur Meldung', `not exists(select 1 from public.notifications n where n.user_id in ('${A}','${C}') and n.target_id::text in (current_setting('probe.meldung',true),current_setting('probe.story',true)))`));

  // Unbeteiligte und Betroffene sehen die Meldung nicht.
  for (const [u, wer] of [[C, 'C unbeteiligt'], [A, 'A betroffen']]) {
    s += als(u,
      check(`6.2 ${wer}: meine_meldungen ohne die Meldungen`, `not exists(select 1 from public.meine_meldungen() m where m.id::text in (current_setting('probe.meldung',true),current_setting('probe.story',true)))`) +
      deny(`6.2 ${wer}: reports direkt nicht lesbar`, `select count(*) into n from public.reports where target_id in ('${P1}','${S1}','${P2}')`) +
      deny(`6.2 ${wer}: meldungen_liste verweigert`, `perform * from public.meldungen_liste('eingegangen')`));
  }

  // 6.2 Moderation bekommt Grund und Inhaltsbezug und kann entscheiden.
  s += als(M,
    check('6.2 Moderation: Meldung mit Grund, Art, Ziel, Konto, Medium', `exists(select 1 from public.meldungen_liste('eingegangen') l where l.id::text=current_setting('probe.meldung',true) and l.kategorie='eigenes_gesicht' and l.art='post' and l.ziel='${P1}' and l.ziel_profil='${A}' and l.meldende='${B}' and l.beleg->>'medien'='${urlP}' and not l.beleg_verborgen)`) +
    check('6.2 Moderation: Story-Meldung mit Medium', `exists(select 1 from public.meldungen_liste('eingegangen') l where l.id::text=current_setting('probe.story',true) and l.kategorie='eigenes_gesicht' and l.art='story' and l.ziel='${S1}' and l.beleg->>'medien'='${urlS}')`) +
    `r:=public.meldung_entscheiden(current_setting('probe.meldung',true)::uuid,'entfernen','Der Beitrag zeigt das Gesicht der meldenden Person ohne Einwilligung (Vorschrift: § 22 KUG)','gesetz',null,null,false);` +
    check('6.2 Moderation entscheidet mit § 22 KUG', `(r->>'ok')::boolean`));

  s += admin(
    check('6.2 nach Entscheidung: Beitrag ausgeblendet, Meldung entschieden', `exists(select 1 from public.reports where id::text=current_setting('probe.meldung',true) and status='entschieden' and massnahme='entfernen') and exists(select 1 from public.posts where id='${P1}' and moderiert_am is not null)`) +
    check('6.2 Entscheidung: B hat jetzt 2 Mitteilungen (Eingang + Entscheidung)', `(select count(*) from public.notifications where user_id='${B}' and art='system' and target_id::text=current_setting('probe.meldung',true))=2`) +
    check('6.2 Entscheidung: A (Betroffene) bekommt genau 1 Mitteilung', `(select count(*) from public.notifications where user_id='${A}' and art='system' and target_id::text=current_setting('probe.meldung',true))=1`));

  // R2: Zielprüfung = Leseregeln (ausgeblendeter Kommentar, abgelaufene
  // Nachricht, Story eines privaten Profils). Am Ende, damit sie nichts davor
  // ändert. Die Auslöser sperren moderiert_am/selbstloeschung_am für Updates;
  // darum nur für diese zwei Updates session_replication_role=replica.
  s += admin(
    `insert into public.stories(id,user_id,media_type,media_url,caption,in_videos,in_messenger) values('${S2}','${A}','image','${urlS}','s2',true,false);` +
    `insert into public.chats(id,is_group,created_by) values('${CH}',false,'${A}');` +
    `insert into public.chat_members(chat_id,user_id) values('${CH}','${A}'),('${CH}','${C}');` +
    `insert into public.messages(id,chat_id,sender_id,text,media_url,media_type) values('${N1}','${CH}','${A}','','${urlP}','image'),('${N2}','${CH}','${A}','','${urlP}','image');` +
    '');
  s += `reset role;set local session_replication_role=replica;` +
    `update public.comments set moderiert_am=now() where id='${K2}';` +
    `update public.messages set selbstloeschung_am=now()-interval '1 minute' where id='${N2}';` +
    `set local session_replication_role=origin;`;
  s += admin(
    check('R2 Aufbau: Kommentar ausgeblendet', `exists(select 1 from public.comments where id='${K2}' and moderiert_am is not null)`) +
    check('R2 Aufbau: Nachricht abgelaufen', `exists(select 1 from public.messages where id='${N2}' and selbstloeschung_am<now())`));
  s += als(C,
    check('R2 Gegenprobe: Beitrag zum Kommentar für C lesbar', `public.beitrag_lesbar('${P2}')`) +
    melden('comment', K2, 'eigenes_gesicht') +
    check('R2/B3 ausgeblendeter Kommentar: ziel', `r->>'grund'='ziel'`) +
    melden('message', N2, 'eigenes_gesicht') +
    check('R2/B3 abgelaufene Nachricht: ziel', `r->>'grund'='ziel'`) +
    melden('message', N1, 'eigenes_gesicht') +
    check('R2 Gegenprobe: laufende Bildnachricht meldbar', `(r->>'ok')::boolean`));
  // R3: abgelaufene Story im Highlight meldbar, ohne Highlight nicht.
  s += admin(
    `insert into public.stories(id,user_id,media_type,media_url,caption,in_videos,in_messenger) values('${S3}','${A}','image','${urlS}','s3',true,false),('${S4}','${A}','image','${urlS}','s4',true,false);` +
    `insert into public.sammlungen(id,user_id,art,name) values('${HL}','${A}','highlight','Probe 172');` +
    `insert into public.sammlung_inhalte(sammlung_id,story_id) values('${HL}','${S3}');`);
  s += `reset role;set local session_replication_role=replica;update public.stories set expires_at=now()-interval '1 hour' where id in ('${S3}','${S4}');set local session_replication_role=origin;`;
  s += admin(check('R3 Aufbau: beide Storys abgelaufen, S3 im Highlight', `(select count(*) from public.stories where id in ('${S3}','${S4}') and expires_at<now())=2 and exists(select 1 from public.sammlung_inhalte where story_id='${S3}')`));
  s += als(C,
    check('R3 Gegenprobe: C sieht S3 über das Highlight', `exists(select 1 from public.stories where id='${S3}') and not exists(select 1 from public.stories where id='${S4}')`) +
    melden('story', S3, 'eigenes_gesicht') +
    check('R3 abgelaufene Story im Highlight meldbar', `(r->>'ok')::boolean`) +
    melden('story', S4, 'eigenes_gesicht') +
    check('R3 abgelaufene Story ohne Highlight: ziel', `r->>'grund'='ziel'`));
  s += admin(`update public.profiles set privat=true where id='${A}';` +
    check('R2 Aufbau: A privat', `(select privat from public.profiles where id='${A}')`));
  s += als(C,
    melden('story', S2, 'eigenes_gesicht') +
    check('R2/B2 Story eines privaten Profils (C folgt nicht): ziel', `r->>'grund'='ziel'`));

  // Rechte
  s += `reset role;set local role anon;do $probe$ declare r jsonb;begin ` +
    deny('anon darf inhalt_melden nicht', `r:=public.inhalt_melden('post','${P1}','eigenes_gesicht','Das bin ich ohne Erlaubnis',true,null)`) +
    ` end $probe$;reset role;`;
  s += admin(check('Rechte: inhalt_melden nicht an PUBLIC/anon', `not exists(select 1 from information_schema.routine_privileges where routine_schema='public' and routine_name in ('inhalt_melden','meldung_vorbelegen') and grantee in ('PUBLIC','anon'))`) +
    check('Rechte: meldung_vorbelegen nicht an authenticated', `not exists(select 1 from information_schema.routine_privileges where routine_schema='public' and routine_name='meldung_vorbelegen' and grantee='authenticated')`));

  s += `reset role;do $$begin raise exception 'PROBE172_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
  return s;
}

async function main() {
  const token = process.env.SUPABASE_TOKEN;
  const env = fs.readFileSync(path.join(root, 'app/.env.local'), 'utf8');
  const basis = process.env.SUPABASE_URL || env.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0];
  urlP = `${basis}/storage/v1/object/public/media/${pfadP}`;
  urlS = `${basis}/storage/v1/object/public/media/${pfadS}`;
  const text = sql();
  if (process.env.PROBE_SQL) return fs.writeFileSync(process.env.PROBE_SQL, text);
  require('./_ki_belegung').pruefeBelegung('testbestand');
  if (!token) throw Error('SUPABASE_TOKEN fehlt');
  const ref = env.match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] || process.env.SUPABASE_PROJEKT;
  const query = async (q) => {
    const r = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }),
      signal: AbortSignal.timeout(90000),
    });
    return r.json();
  };
  // R1/B8: Katalog VOR der Probe nur lesen — die Probe spielt die Funktionen
  // selbst neu ein und könnte sonst einen fehlenden Live-Stand verdecken.
  const kat = await query(`select
     (select bool_and(pg_get_constraintdef(c.oid) like '%eigenes_gesicht%') from pg_constraint c where c.conname='reports_kategorie_check') as check_ok,
     (select prosrc like '%eigenes_gesicht%' and prosrc like '%beitrag_lesbar(id)%' and prosrc like '%beitrag_lesbar(p.id)%' from pg_proc where proname='inhalt_melden' and pronamespace='public'::regnamespace) as melden_ok,
     (select prosrc like '%eigenes_gesicht%' from pg_proc where proname='meldung_vorbelegen' and pronamespace='public'::regnamespace) as vorbelegen_ok,
     (select not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p where proname='inhalt_melden' and pronamespace='public'::regnamespace) as rechte_ok,
     (select not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') from pg_proc p where proname='meldung_vorbelegen' and pronamespace='public'::regnamespace) as vorbelegen_rechte_ok`);
  const k = Array.isArray(kat) ? kat[0] : {};
  const katOk = ['check_ok', 'melden_ok', 'vorbelegen_ok', 'rechte_ok', 'vorbelegen_rechte_ok'].filter((x) => k[x] === true);
  console.log(`${katOk.length === 5 ? 'OK  ' : 'FEHL'} Katalog vor der Probe (nur lesen): ${katOk.length}/5 ${JSON.stringify(k)}`);
  if (katOk.length !== 5) process.exitCode = 1;
  const ergebnis = JSON.stringify(await query(text));
  const treffer = ergebnis.match(/PROBE172_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select (select count(*) from auth.users where id::text like '${PRAEFIX}%') as konten, (select count(*) from public.posts where id::text like '${PRAEFIX}%')+(select count(*) from public.stories where id::text like '${PRAEFIX}%')+(select count(*) from public.reports where target_id::text like '${PRAEFIX}%')+(select count(*) from public.medien_objekte where pfad like '%probe172%') as reste`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0 && Number(nach[0]?.reste) === 0;
  console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
  if (!sauber || checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
