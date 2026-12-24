/**
 * Probe Schema 181 (Altkonten nach dem Geburtsdatum fragen, G15-2 A4) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe181.js
 *   PROBE_SQL=/pfad.sql node test/_probe181.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf181181-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), N = id(2), B = id(3), F = id(4);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n, tel, datum = '1990-01-01', status = 'frei') =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe181-${n}@example.invalid','{"name":"Probe ${n}","handle":"@p181${n}","phone":"${tel}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `insert into public.profiles(id,name,handle,phone) values('${u}','Probe ${n}','@p181${n}','${tel}') on conflict (id) do update set phone=excluded.phone;` +
  `update public.konto_alter set status='${status}',geburtsdatum=${datum ? `'${datum}'` : 'null'},land='DE',mindestalter=16 where user_id='${u}';`;
const datei = (n) => {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  return fs.readFileSync(process.env['SCHEMA_' + n] || path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
};
const JAHRE = (n) => `(current_date - interval '${n} years')::date`;

function sql() {
  let s = `begin;set local statement_timeout='90s';set local lock_timeout='5s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += datei(178) + '\n';
  s += 'reset role;' + konto(A, 'a', '+4915555181001') + konto(N, 'n', '+4915555181002') + konto(B, 'b', '+4915555181003');
  s += `delete from public.konto_alter where user_id in ('${A}','${N}');` + admin(check('Vorher: Altkonto ohne Zeile ist frei', `public.konto_stand('${A}')='frei'`));
  // Codex 1.4: freie Zeile ohne Datum (abgeschlossene Prüfung vor 181) und laufende Prüfung.
  s += konto(F, 'f', '+4915555181004', null) + `insert into public.alter_pruefungen(user_id,vorher,begruendung) values('${F}','frei','Probe 181');`;
  s += datei(181) + '\n' + datei(181) + '\n';
  s += admin(check('Freie Zeile ohne Datum ruht', `public.konto_stand('${F}')='ohne_datum'`) + check('Laufende Prüfung endet in der Datumsfrage', `(select vorher='ohne_datum' from public.alter_pruefungen where user_id='${F}')`));
  s += admin(check('Altkonto bekommt eine Zeile und ruht', `(select status from public.konto_alter where user_id='${A}')='ohne_datum' and public.konto_stand('${A}')='ohne_datum'`) +
    check('Beispielprofile bleiben frei', `(select count(*) from auth.users where email like '%@beispiel.all-media.app')>0 and not exists(select 1 from auth.users where email like '%@beispiel.all-media.app' and public.konto_stand(id)<>'frei')`) +
    check('Kein Konto ohne Zeile übrig', `not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where not exists(select 1 from public.konto_alter k where k.user_id=p.id))`) +
    check('Prüfkonten bleiben frei', `not exists(select 1 from public.profiles p join public.konto_alter k on k.user_id=p.id where public.ist_testkonto(p.id) and k.geburtsdatum is null and k.created_at=now())`) +
    `delete from public.konto_alter where user_id='${N}';` + check('Fehlende Zeile sperrt', `public.konto_stand('${N}')='ohne_datum'`));
  s += als(B, check('Konto mit Datum merkt nichts', `public.mein_kontostand()->>'stand'='frei' and exists(select 1 from public.profiles where id='${B}')`));
  s += als(A, check('Altkonto wird gefragt', `public.mein_kontostand()->>'stand'='ohne_datum'`) + check('und sieht bis dahin keine fremden Profile', `not exists(select 1 from public.profiles where id='${B}')`) +
    check('Datum eintragen öffnet das Konto', `public.geburtsdatum_nachtragen('1980-02-03')->>'stand'='frei'`) + check('danach geht alles wieder', `exists(select 1 from public.profiles where id='${B}')`));
  s += als(N, check('Altkonto unter der Grenze wartet auf die Eltern', `public.geburtsdatum_nachtragen(${JAHRE(14)})->>'stand'='wartet'`));

  s += `reset role;do $$begin raise exception 'PROBE181_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE181_ROLLBACK:([^"\\]*)/);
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
