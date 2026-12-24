/**
 * Probe Schema 182 (Telefonnummer ändern, Kommentar unter eigenem Beitrag löschen, OF Allein 1) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe182.js
 *   PROBE_SQL=/pfad.sql node test/_probe182.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf182182-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
// A schreibt den Beitrag, K kommentiert, D ist unbeteiligt, M moderiert.
const A = id(1), K = id(2), D = id(3), M = id(4);
const P = id(10), W = id(11), R1 = id(12), R2 = id(13), F = id(14), G = id(15);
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
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe182-${n}@example.invalid','{"name":"Probe ${n}","handle":"@p182${n}","phone":"${tel}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `insert into public.profiles(id,name,handle,phone) values('${u}','Probe ${n}','@p182${n}','${tel}') on conflict (id) do update set phone=excluded.phone;` +
  `update public.konto_alter set status='${status}',geburtsdatum=${datum ? `'${datum}'` : 'null'},land='DE',mindestalter=16 where user_id='${u}';`;
const datei = (n) => {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  return fs.readFileSync(process.env['SCHEMA_' + n] || path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
};

function sql() {
  let s = `begin;set local statement_timeout='90s';set local lock_timeout='5s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += 'reset role;' + konto(A, 'a', '+4915555182001') + konto(K, 'k', '+4915555182002') + konto(D, 'd', '+4915555182003') + konto(M, 'm', '+4915555182004');
  s += `insert into public.moderatoren(user_id) values('${M}');`;
  const nummer = (n) => `update public.profiles set phone='${n}' where id='${A}'`;
  // Sechzig Fassungen hintereinander: spätestens wenn die Seite voll ist, schreibt Postgres in den Index (kein HOT-Update).
  const viele = `for i in 1..60 loop update public.profiles set name='Probe a '||i where id='${A}';end loop`;

  // Alter Stand (Schema 87), damit der Fehler auch nach dem Einspielen nachstellbar bleibt.
  s += `drop index if exists public.profiles_telefonbuch_idx;create index profiles_telefonbuch_idx on public.profiles (public.telefonbuch_schluessel(phone)) where phone is not null and phone<>'';`;
  const nur42501 = (t) => t.replaceAll('insufficient_privilege or check_violation or raise_exception', 'insufficient_privilege');
  s += als(A, nur42501(deny('Vorher: Nummer ändern scheitert (42501)', nummer('+4915555182011')) + deny('Vorher: sechzigmal Name ändern scheitert (42501)', viele)));

  // Meldung von früher ohne Text, wie sie vor 182 entstand.
  const alt = (i, status) => `set local session_replication_role=replica;insert into public.comments(id,post_id,user_id,text) values('${id(i)}','${id(20)}','${K}','Früher ${i}');set local session_replication_role=origin;insert into public.reports(id,reported_by,target_type,target_id,reason) values('${id(i + 10)}','${D}','comment','${id(i)}','alt ${i}');update public.reports set status='${status}',beleg='{"weg":"alt"}' where id='${id(i + 10)}';`;
  s += `drop trigger if exists meldung_vorbelegen_text on public.reports;select set_config('request.jwt.claims','{"sub":"${D}","role":"authenticated"}',true);insert into public.posts(id,user_id,kind,description) values('${id(20)}','${A}','post','Früher 182');` + alt(21, 'eingegangen') + alt(22, 'erledigt') + `select set_config('request.jwt.claims','{}',true);`;

  s += datei(182) + '\n' + datei(182) + '\n'; // zweimal: idempotent
  s += admin(check('Offene Meldung von früher bekommt den Text', `(select beleg->>'text' from public.reports where id='${id(31)}')='Früher 21'`) + check('Auch die entschiedene, sonst unverändert', `(select beleg->>'text'='Früher 22' and status='erledigt' from public.reports where id='${id(32)}')`));
  s += als(D, deny('Gelöschten Kommentar melden geht nicht', `insert into public.reports(reported_by,target_type,target_id,reason) values('${D}','comment','${id(99)}','weg')`).replace('insufficient_privilege or', 'invalid_parameter_value or'));

  s += als(A, `${nummer('+4915555182012')};` + `get diagnostics n=row_count;` + check('Nummer ändern geht', 'n=1') +
    `${viele};` + check('Sechzigmal Name ändern geht', `(select name from public.profiles where id='${A}')='Probe a 60'`) +
    `update public.profiles set phone='+4915555182013' where id='${K}';get diagnostics n=row_count;` + check('Fremde Nummer bleibt unberührt', 'n=0') +
    deny('Schlüsselfunktion bleibt gesperrt', `perform public.telefonbuch_schluessel('+4915555182001')`) +
    deny('Doppelte Nummer weiter abgewiesen', nummer('+4915555182002')).replace('raise_exception then', 'raise_exception or unique_violation then'));
  s += `reset role;set local role service_role;update public.profiles set phone='+4915555182014' where id='${A}';reset role;`;
  s += admin(check('Server ändert die Nummer', `(select phone from public.profiles where id='${A}')='+4915555182014'`) +
    check('Index trägt den neuen Schlüssel', `(select count(*) from public.profiles where intern.telefonbuch_schluessel(phone)=public.telefonbuch_schluessel('015555182014'))=1`));
  s += als(K, check('Adressbuch abgleichen geht', `(public.kontakte_abgleichen(array['015555182014'])->>'ok')::boolean`) +
    check('Neue Nummer führt zum Vorschlag aus den Kontakten', `public.personen_vorschlaege('videos',50)::text like '%${A}%'`));

  // B. Kommentare. W: Wurzel von K mit zwei Antworten, F: weiterer von K, G: ausgeblendet.
  const kommentar = (i, wer, text, bezug = 'null,null') => `insert into public.comments(id,post_id,user_id,text,reply_to,antwort_an) values('${i}','${P}','${wer}','${text}',${bezug});`;
  s += als(A, `insert into public.posts(id,user_id,kind,description) values('${P}','${A}','post','Probe 182');`);
  s += als(K, kommentar(W, K, 'Wurzel 182') + kommentar(F, K, 'Fremder 182') + kommentar(G, K, 'Ausgeblendet 182'));
  s += als(D, kommentar(R1, D, 'Antwort 182', `'${W}','${W}'`));
  s += als(A, kommentar(R2, A, 'Antwort auf Antwort 182', `'${W}','${R1}'`));
  s += als(M, check('Kommentar gemeldet', `(public.inhalt_melden('comment','${W}','hass','Probe 182 Beleidigung',true)->>'ok')::boolean`));
  s += als(D, `insert into public.reports(reported_by,target_type,target_id,reason) values('${D}','comment','${F}','Probe 182 alt');`);
  s += admin(check('Direkte Meldung hält den Text gleich fest', `(select beleg->>'text'='Fremder 182' and beleg->>'weg'='alt' from public.reports where target_id='${F}')`) +
`update public.comments set moderiert_am=now() where id='${G}';`);

  s += als(K, deny('Ausgeblendeten Kommentar direkt melden: wie gelöscht', `insert into public.reports(reported_by,target_type,target_id,reason) values('${D}','comment','${G}','weg')`).replace('insufficient_privilege or', 'invalid_parameter_value or')).replaceAll(K, D);

  const loeschen = (i) => `delete from public.comments where id='${i}';get diagnostics n=row_count;`;
  s += als(D, loeschen(W) + check('Drittes Konto löscht nichts', 'n=0') + loeschen(R1) + check('Eigenen Kommentar löschen geht weiter', 'n=1'));
  s += admin(check('Kommentar steht nach dem fremden Versuch noch', `exists(select 1 from public.comments where id='${W}')`));
  s += als(K, loeschen(R2) + check('Wer kommentiert, löscht keine fremden Antworten', 'n=0'));
  s += als(A, loeschen(W) + check('Beitragsautor löscht fremden Kommentar', 'n=1') + loeschen(F) + check('Beitragsautor löscht auch den alt gemeldeten', 'n=1') +
    loeschen(G) + check('Ausgeblendeter Kommentar bleibt', 'n=0') +
    `update public.comments set text='umgeschrieben' where id='${G}';get diagnostics n=row_count;` + check('Fremde Kommentare bleiben unveränderbar', 'n=0'));
  s += admin(check('Antwort bleibt als eigener Kommentar', `(select reply_to is null and antwort_an is null from public.comments where id='${R2}')`) +
    check('Meldung behält den Text', `(select beleg->>'text' from public.reports where target_id='${W}')='Wurzel 182' and (select ziel_profil from public.reports where target_id='${W}')='${K}'`) +
    check('Direkte Meldung behält den Text nach dem Löschen', `(select beleg->>'text' from public.reports where target_id='${F}')='Fremder 182'`) +
    `perform set_config('probe.m',(select id::text from public.reports where target_id='${W}'),true);update public.reports set reported_by='${D}' where target_id='${W}';`);
  s += als(M, check('Meldung lässt sich nach dem Löschen entscheiden', `(public.meldung_entscheiden(current_setting('probe.m')::uuid,'warnen','Der Kommentar war beleidigend.','regeln')->>'ok')::boolean`));

  s += `reset role;do $$begin raise exception 'PROBE182_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE182_ROLLBACK:([^"\\]*)/);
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
