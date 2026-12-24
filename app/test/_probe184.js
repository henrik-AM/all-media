/**
 * Probe Schema 184 (Spendensumme im Livestream) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe184.js
 *   PROBE_SQL=/pfad.sql node test/_probe184.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf184184-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
// A sendet live, B und C merken Spenden vor, D ist unbeteiligter Zuschauer.
const A = id(1), B = id(2), C = id(3), D = id(4);
const LIVE = id(10), CLIP = id(11), SPAETER = id(12);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
// Nur ein fehlendes Recht zählt, keine andere Ablehnung (Constraint, Auslöser).
const denyRecht = (n, s) => {
  checks.push(n);
  return `begin ${s};raise exception 'PRUEFFEHLER:${n}';exception when insufficient_privilege then perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe184-${n}@example.invalid','{"name":"Probe 184 ${n}","handle":"@p184${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
function datei(n) {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  // begin/commit der Datei entfernen: die Probe läuft in EINER verworfenen Transaktion.
  return fs.readFileSync(path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
}

function sql() {
  let s = `begin;set local statement_timeout='90s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += datei(184) + '\n' + datei(184) + '\n'; // zweimal: idempotent
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(C, 'c') + konto(D, 'd');
  s += `insert into public.posts(id,user_id,kind,format,title) values('${LIVE}','${A}','clip','live','Probe live'),('${CLIP}','${A}','clip','standard','Probe Video');` +
    `insert into public.posts(id,user_id,kind,format,title,publish_at) values('${SPAETER}','${A}','clip','live','Probe später',now()+interval '1 day');`;
  const summe = (p, wert) => `public.stream_spendenstand('${p}') is not distinct from ${wert}`;
  const spende = (p, von, cent, status = 'vorgemerkt', an = A) =>
    `insert into public.donations(post_id,empfaenger_id,sender_id,betrag_cent,zahlungsstatus) values(${p ? `'${p}'` : 'null'},'${an}','${von}',${cent},'${status}');`;

  s += als(D, check('Livestream ohne Spenden: 0, nicht null', summe(LIVE, 0)));
  s += admin(spende(LIVE, B, 250) + spende(LIVE, C, 500) + spende(CLIP, B, 9000) + spende(null, B, 7000) + spende(SPAETER, B, 300) +
    spende(LIVE, B, 1111, 'vorgemerkt', D)); // fremder Empfänger am selben Beitrag
  s += als(A, check('Host sieht die Summe', summe(LIVE, 750)));
  s += als(B, check('Spender sieht die ganze Summe, nicht nur den eigenen Betrag', summe(LIVE, 750)));
  s += als(D, check('Unbeteiligter Zuschauer sieht die Summe', summe(LIVE, 750)) +
    check('Zuschauer sieht keine einzelne Spende an den Host', `not exists(select 1 from public.donations where empfaenger_id='${A}')`) +
    check('Normales Video: keine Summe', summe(CLIP, 'null')) +
    check('Geplanter Livestream: für Fremde keine Summe', summe(SPAETER, 'null')) +
    check('Unbekannter Beitrag: keine Summe', summe(id(99), 'null')) +
    check('Kein Schreibrecht auf donations', `not has_table_privilege('authenticated','public.donations','insert,update,delete')`) +
    denyRecht('Zuschauer kann den Stand nicht selbst eintragen', spende(LIVE, D, 99999).replace(/;$/, '')));
  // Spendenziel im Profil (ersetzt Schema 71): nur, wer das Profil sehen darf.
  const stand = `(select summe_cent||'/'||spender from public.spendenstand('${A}'))`;
  s += admin(`update public.profiles set spende='{"titel":"Probe","ziel":100}' where id='${A}';`);
  s += als(D, check('Öffentliches Profil: Stand sichtbar', `${stand}='17050/2'`));
  s += admin(`update public.profiles set privat=true where id='${A}';`);
  s += als(D, check('Privates Profil: Fremder bekommt keine Zeile', `not exists(select 1 from public.spendenstand('${A}'))`) +
    check('Privates Profil: auch keine Livesumme', summe(LIVE, 'null')));
  s += als(A, check('Privates Profil: Inhaber sieht den eigenen Stand', `${stand}='17050/2'`));
  s += admin(`update public.profiles set privat=false where id='${A}';`);
  s += admin(`insert into public.blocks(user_id,blocked_user_id,bereich) values('${A}','${D}','videos');`);
  s += als(D, check('Vom Host blockiert: keine Summe', summe(LIVE, 'null')) + check('Vom Host blockiert: kein Spendenziel-Stand', `not exists(select 1 from public.spendenstand('${A}'))`));
  s += admin(`delete from public.blocks where user_id='${A}' and blocked_user_id='${D}';update public.konto_alter set status='wartet',geburtsdatum=(current_date - interval '10 years')::date where user_id='${D}';`);
  s += als(D, check('Nicht freigegebenes Konto: keine Summe', summe(LIVE, 'null')));
  s += admin(`update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${D}';update public.posts set moderiert_am=now() where id='${LIVE}';`);
  s += als(D, check('Ausgeblendeter Livestream: keine Summe', summe(LIVE, 'null')));
  // Ohne Text im Kanal geteilt: Der Autor muss seinen Beitrag trotzdem löschen können.
  s += `insert into public.communities(id,name,created_by) values('${id(20)}','Probe 184','${B}');insert into public.community_channels(id,community_id,name,slug) values('${id(21)}','${id(20)}','probe','probe');` +
    `insert into public.community_channel_messages(id,channel_id,sender_id,text,shared_post_id) values('${id(22)}','${id(21)}','${B}','','${CLIP}');`;
  s += als(A, `delete from public.posts where id='${CLIP}';get diagnostics n=row_count;` + check('Im Kanal geteilter Beitrag ist löschbar', 'n=1'));
  s += admin(check('Kanalnachricht bleibt und merkt sich das Löschen', `exists(select 1 from public.community_channel_messages where id='${id(22)}' and shared_post_id is null and shared_post_weg is not null)`) +
    `begin insert into public.community_channel_messages(channel_id,sender_id,text) values('${id(21)}','${B}','');raise exception 'PRUEFFEHLER:Leere Kanalnachricht';exception when check_violation then null;end;` + check('Leere Kanalnachricht bleibt abgelehnt', 'true'));
  s += `reset role;set local role anon;do $probe$ begin ${deny('Anonym nicht aufrufbar', `perform public.stream_spendenstand('${LIVE}')`)} end $probe$;`;

  s += `reset role;do $$begin raise exception 'PROBE184_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE184_ROLLBACK:([^"\\]*)/);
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
