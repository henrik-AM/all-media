/**
 * Probe Schema 177 (Konto löschen mit Bunny-Medien) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe177.js
 *   PROBE_SQL=/pfad.sql node test/_probe177.js
 *
 * A  Konto mit Bunny-Dateien (neu, umgezogen, schon als gelöscht markiert),
 *    Beitragsvideo im Supabase-Speicher, gemeldetem Chat-Foto und Community-Bild
 * B  zweites Konto: meldet, bleibt unberührt
 * K  Kinderkonto, das noch auf die Eltern wartet
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf177177-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), K = id(3), CHAT = id(10), N1 = id(11), COMM = id(20), COMMB = id(21), POST = id(30), KARUSSELL = id(31), TOT = id(99);
const SHA = 'a'.repeat(64);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or foreign_key_violation or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const rolle = (r, s) => `reset role;set local role ${r};do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe177-${n}@example.invalid','{"name":"Probe 177 ${n}","handle":"@p177${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const objekt = (pfad, u = A, typ = 'image/jpeg') =>
  `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${pfad}','${u}','${typ}',1000,'${SHA}');`;
const speicher = (pfad, u) =>
  `insert into storage.objects(bucket_id,name,owner,owner_id,metadata) values('media','${pfad}','${u}','${u}','{"size":1000,"mimetype":"image/jpeg"}');`;

const P = {
  neu: `posts/${A}-1-aa.jpg`, alt: `posts/${A}-2-bb.jpg`, marke: `stories/${A}-3-cc.jpg`, video: `posts/${A}-4-dd.mp4`,
  beweis: `messages/${A}-5-ee.jpg`, bild: `avatars/${A}-6-ff.jpg`, instant: `instants/${A}/1-aa.jpg`,
  k1: `posts/${A}-7-aa.jpg`, k2: `posts/${A}-8-aa.jpg`, waise: `messages/${id(99)}-1-aa.jpg`,
  fremd: `avatars/${B}-1-aa.jpg`, kind: `avatars/${K}-1-aa.jpg`,
};
const liste = (...p) => `array[${p.map((x) => `'${x}'`).join(',')}]`;
const auftrag = (p) => `exists(select 1 from public.medien_loeschauftraege where pfad='${p}')`;
const faellig = `(select coalesce(array_agg(h.pfad),'{}') from public.medien_loeschauftraege_holen(200) h where h.pfad like '%${PRAEFIX}%')`;
const wieder = `update public.medien_loeschauftraege set zuletzt=null where pfad like '%${PRAEFIX}%';`;

function datei(n) {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  // begin/commit der Datei entfernen: die Probe läuft in EINER verworfenen Transaktion.
  return fs.readFileSync(path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
}

function sql() {
  let s = `begin;set local statement_timeout='90s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  if (process.env.OHNE_177 !== '1') s += datei(177) + '\n' + datei(177) + '\n'; // zweimal: idempotent
  // Quittung mit der aktuellen Fassung, wie der Server sie nach dem Abholen kennt.
  s += `create function pg_temp.erledigt(p text[]) returns integer language plpgsql security definer as $$begin return public.medien_loeschauftraege_erledigt(p,(select array_agg(coalesce((select a.fassung from public.medien_loeschauftraege a where a.pfad=x.pfad),-1) order by x.nr) from unnest(p) with ordinality x(pfad,nr)));end $$;\n`;
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(K, 'k');
  s += `insert into public.chats(id,is_group,created_by) values('${CHAT}',false,'${A}');insert into public.chat_members(chat_id,user_id) values('${CHAT}','${A}'),('${CHAT}','${B}') on conflict do nothing;`;
  s += admin(
    objekt(P.neu) + objekt(P.marke) + objekt(P.beweis) + objekt(P.bild) + objekt(P.fremd, B) + objekt(P.kind, K) +
    `update public.medien_objekte set geloescht_am=now() where pfad='${P.marke}';` +
    objekt(P.k1) + objekt(P.k2) +
    // A legt eine Kopie unter Bs Bunny-Pfad ab: Bs Datei darf davon nicht verschwinden.
    speicher(P.fremd, A) +
    speicher(P.alt, A) +
    `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256,migriert_am) values('${P.alt}','${A}','image/jpeg',1000,'${SHA}',now());` +
    speicher(P.video, A) + speicher(P.instant, A) +
    `insert into public.posts(id,user_id,kind,description,media_url) values('${POST}','${A}','post','Probe 177',public.medien_adresse('${P.neu}'));` +
    `insert into public.posts(id,user_id,kind,description,medien) values('${KARUSSELL}','${A}','post','Karussell 177',jsonb_build_array(jsonb_build_object('typ','image','url',public.medien_adresse('${P.k1}')),jsonb_build_object('typ','image','url',public.medien_adresse('${P.k2}'))));` +
    `insert into public.communities(id,name,created_by,bild_url) values('${COMMB}','Probe 177 B','${B}',public.medien_adresse('${P.fremd}'));` +
    `insert into public.messages(id,chat_id,sender_id,text,media_url,media_type) values('${N1}','${CHAT}','${A}','Foto',public.medien_adresse('${P.beweis}'),'image');` +
    `insert into public.communities(id,name,created_by,bild_url) values('${COMM}','Probe 177','${A}',public.medien_adresse('${P.bild}'));` +
    `update public.konto_alter set status='wartet',geburtsdatum=(now()-interval '13 years')::date,mindestalter=16 where user_id='${K}';`);

  s += als(B, check('B meldet das Chat-Foto', `(public.inhalt_melden('message','${N1}','sexuell','Probe 177 Begründung',true,null)->>'ok')::boolean`) +
    check('B meldet das Karussell', `(public.inhalt_melden('post','${KARUSSELL}','sexuell','Probe 177 Begründung',true,null)->>'ok')::boolean`));
  s += als(A,
    check('Falsches Wort löscht nichts', `public.konto_loeschen('ja')->>'grund'='bestaetigung'`) +
    check('Trockenlauf ok trotz Bunny-Dateien', `(public.konto_loeschen_probe()->>'ok')::boolean`) +
    deny('Löschaufträge nicht lesbar', `perform * from public.medien_loeschauftraege`) +
    deny('Aufträge holen nicht aufrufbar', `perform * from public.medien_loeschauftraege_holen(1)`) +
    deny('Aufträge erledigen nicht aufrufbar', `perform public.medien_loeschauftraege_erledigt(${liste(P.fremd)},array[1])`));
  s += admin(
    check('Trockenlauf hinterlässt nichts', `not ${auftrag(P.neu)} and exists(select 1 from public.medien_objekte where pfad='${P.neu}' and owner_id='${A}')`) +
    deny('Löschen am Ablauf vorbei scheitert weiter laut', `delete from auth.users where id='${A}'`));
  s += als(A, check('Konto gelöscht', `(public.konto_loeschen('LOESCHEN')->>'ok')::boolean`));
  s += admin(
    check('Anmeldung, Profil, Beitrag und Nachricht weg', `not exists(select 1 from auth.users where id='${A}') and not exists(select 1 from public.profiles where id='${A}') and not exists(select 1 from public.posts where id='${POST}') and not exists(select 1 from public.messages where id='${N1}')`) +
    check('Alle neun Dateien vorgemerkt', `(select count(*) from public.medien_loeschauftraege where pfad like '%${A}%')=9`) +
    check('Bunny-Zeilen ohne Eigentümer und gesperrt', `(select count(*) from public.medien_objekte where pfad like '%${A}%' and owner_id is null and geloescht_am is not null and konto_geloescht_am is not null)=7`) +
    check('Community bleibt, Bild weg', `exists(select 1 from public.communities where id='${COMM}' and bild_url is null and created_by is null)`) +
    check('Fremdes Konto unberührt', `exists(select 1 from public.medien_objekte where pfad='${P.fremd}' and owner_id='${B}' and geloescht_am is null)`) +
    check('Kopie unter fremdem Pfad: Bild der fremden Community bleibt', `exists(select 1 from public.communities where id='${COMMB}' and bild_url is not null)`));
  s += als(B, check('Niemand bekommt die Dateien mehr', `not exists(select 1 from public.medien_leseliste(${liste(P.neu, P.alt, P.beweis, P.bild)}))`) +
    check('Beleg bleibt der Moderation zugeordnet', `public.bunny_medium_anbieter('${P.beweis}')='bunny'`) +
    deny('B kann die herrenlose Datei nicht verwenden', `insert into public.messages(chat_id,sender_id,text,media_url,media_type) values('${CHAT}','${B}','Foto',public.medien_adresse('${P.beweis}'),'image')`));

  s += rolle('service_role',
    `select string_agg(h.pfad||':'||h.bunny||':'||h.speicher,',' order by h.pfad) into t from public.medien_loeschauftraege_holen(200) h;` +
    check('Kopie unter fremdem Pfad: nur die Kopie, nie Bs Bunny-Datei', `t like '%${P.fremd}:false:true%'`) +
    check('Umgezogene Datei: an beiden Orten', `t like '%${P.alt}:true:true%' and t like '%${P.neu}:true:false%' and t like '%${P.video}:false:true%'`) +
    check('Gemeldetes Karussell: alle Bilder zurückgehalten', `t not like '%${P.k1}%' and t not like '%${P.k2}%'`) +
    check('Dienst bekommt die Dateien', `t like '%${P.neu}%' and t like '%${P.alt}%' and t like '%${P.video}%' and t like '%${P.instant}%' and t like '%${P.marke}%'`) +
    check('Gemeldete Datei wird zurückgehalten', `t not like '%${P.beweis}%'`) +
    check('Zweiter Abruf bekommt dieselben nicht', `cardinality(${faellig})=0`));
  s += rolle('service_role',
    check('Original im Speicher: Auftrag bleibt', `pg_temp.erledigt(${liste(P.alt)})=0`) +
    // R3: Abruf 1 (Fassung f), Erweiterung, Abruf 2. Die Quittung von Abruf 1 darf nichts verwerfen.
    `perform public.medien_loeschauftrag_nachtragen('messages/probe177-7-aa.jpg');select h.fassung into n from public.medien_loeschauftraege_holen(200) h where h.pfad='messages/probe177-7-aa.jpg';perform public.medien_loeschauftrag_nachtragen('messages/probe177-7-aa.jpg');` +
    check('Erweitert: alte Quittung gilt nicht', `public.medien_loeschauftraege_erledigt(array['messages/probe177-7-aa.jpg'],array[n::int])=0`) +
    `perform public.medien_loeschauftraege_holen(200);` +
    check('Erweitert und neu abgeholt: alte Quittung gilt weiter nicht', `public.medien_loeschauftraege_erledigt(array['messages/probe177-7-aa.jpg'],array[n::int])=0`) +
    check('Die neue Quittung gilt', `public.medien_loeschauftraege_erledigt(array['messages/probe177-7-aa.jpg'],array[n::int+2])=1`) +
    check('Ohne Original: Auftrag erledigt', `pg_temp.erledigt(${liste(P.neu, P.marke, P.bild)})=3`) +
    check('Erledigt rührt fremde Dateien nicht an', `pg_temp.erledigt(${liste(P.fremd)})=0`));
  // storage.protect_delete sperrt SQL-Löschen; hier nur für die Probe öffnen.
  s += `reset role;select set_config('storage.allow_delete_query','true',true);delete from storage.objects where bucket_id='media' and name in ('${P.alt}','${P.video}','${P.instant}','${P.fremd}');`;
  s += rolle('service_role', check('Umgezogene Datei nach dem Original erledigt', `pg_temp.erledigt(${liste(P.alt, P.video, P.instant, P.fremd)})=4`));
  s += admin(
    check('Nur die Beweise sind übrig', `(select array_agg(pfad order by pfad) from public.medien_objekte where pfad like '%${A}%')=${liste(P.beweis, P.k1, P.k2)} and (select array_agg(pfad order by pfad) from public.medien_loeschauftraege where pfad like '%${A}%')=${liste(P.beweis, P.k1, P.k2)}`) +
    check('Fremde Zeile steht noch', `exists(select 1 from public.medien_objekte where pfad='${P.fremd}')`) +
    `update public.reports set status='entschieden',kategorie='kindesmissbrauch' where target_id='${N1}';${wieder}` +
    check('Kindesmissbrauch: bleibt auch nach der Entscheidung', `cardinality(${faellig})=0`) +
    `update public.reports set kategorie='sexuell' where target_id='${N1}';${wieder}` +
    check('Meldung entschieden: Datei wird fällig', `${faellig}=${liste(P.beweis)}`) +
    deny('Herrenlose Zeile ohne Löschmarke abgelehnt', `update public.medien_objekte set owner_id=null where pfad='${P.fremd}'`));
  s += admin(
    check('Karussell bleibt, bis seine Meldung entschieden ist', `(select count(*) from public.medien_loeschauftraege where pfad in ('${P.k1}','${P.k2}') and cardinality(meldungen)=1)=2`) +
    `update public.reports set status='entschieden' where target_id='${KARUSSELL}';${wieder}` +
    check('Danach werden beide Bilder fällig', `${faellig} @> ${liste(P.k1, P.k2)}`) +
    speicher(P.waise, TOT) + `update storage.objects set created_at=timestamptz '2026-12-23 12:00' where name='${P.waise}';` +
    `n:=public.medien_verwaiste_vormerken();` + check('Nachzügler im Speicher werden gefunden', `n>=1 and ${auftrag(P.waise)}`) +
    check('Lebende Konten sind keine Nachzügler', `not ${auftrag(P.fremd)}`) +
    `perform public.medien_loeschauftrag_nachtragen('${P.fremd}');perform public.medien_loeschauftrag_nachtragen('posts/${TOT}-9-aa.jpg');` +
    check('Nachtragen nur ohne lebende Zeile', `not ${auftrag(P.fremd)} and exists(select 1 from public.medien_loeschauftraege where pfad='posts/${TOT}-9-aa.jpg' and bunny)`) +
    `insert into public.reports(target_type,target_id,reason,kategorie,beleg) values('story','${id(40)}','Probe 177','sexuell',jsonb_build_object('medien',public.medien_adresse('stories/${B}-5-aa.jpg')));update public.reports set beleg=jsonb_build_object('medien',public.medien_adresse('stories/${B}-5-aa.jpg')),status='eingegangen' where target_id='${id(40)}';` +
    speicher(`stories/${B}-5-aa.jpg`, B) + speicher(`stories/${B}-6-aa.jpg`, B));
  s += als(B, `perform set_config('storage.allow_delete_query','true',true);delete from storage.objects where bucket_id='media' and name like 'stories/${B}-%';`);
  s += admin(check('Alter Weg: gemeldete eigene Datei bleibt, andere geht', `(select array_agg(name) from storage.objects where name like 'stories/${B}-%')=${liste(`stories/${B}-5-aa.jpg`)}`));
  s += als(K, check('Kinderkonto ist wirklich gesperrt', `public.mein_kontostand()->>'stand'='wartet' and not public.konto_freigegeben()`) +
    check('Wartendes Kinderkonto: Trockenlauf ok', `(public.konto_loeschen_probe()->>'ok')::boolean`) +
    check('Wartendes Kinderkonto löscht sich', `(public.konto_loeschen('LOESCHEN')->>'ok')::boolean`));
  s += admin(check('Kinderkonto weg, Bild vorgemerkt', `not exists(select 1 from auth.users where id='${K}') and ${auftrag(P.kind)}`));

  s += `reset role;do $$begin raise exception 'PROBE177_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
  return s;
}

async function main() {
  const text = sql();
  if (process.env.PROBE_SQL) return fs.writeFileSync(process.env.PROBE_SQL, text);
  require('./_ki_belegung').pruefeBelegung('testbestand');
  const token = process.env.SUPABASE_TOKEN;
  if (!token) throw Error('SUPABASE_TOKEN fehlt');
  const env = fs.readFileSync(path.join(root, 'app/.env.local'), 'utf8');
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
  const ergebnis = JSON.stringify(await query(text));
  const treffer = ergebnis.match(/PROBE177_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select count(*) as konten from auth.users where id::text like '${PRAEFIX}%'`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0;
  console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
  if (!sauber || checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
