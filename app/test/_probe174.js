/**
 * Probe Schema 174 (G15-7 7.1: 5 bezahlt / 8 mit Plus) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe174.js
 *   PROBE_SQL=/pfad.sql node test/_probe174.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf174174-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), D = id(4);
const W = (i) => `p174w${i}`;
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s, rolle = 'authenticated') =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"${rolle}"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role ${rolle};do $probe$ declare n bigint;j jsonb;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;j jsonb;begin ${s} end $probe$;`;
const konto = (u, n, handle = `p174${n}`) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe174-${n}@example.invalid','{"name":"Probe 174 ${n}","handle":"@${handle}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const handle = (u) => `(select handle from public.profiles where id='${u}')`;


function datei(n) {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  return fs.readFileSync(path.join(root, f), 'utf8');
}

function sql() {
  let s = `begin;set local statement_timeout='90s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += datei(174) + '\n';
  s += datei(174) + '\n'; // idempotent
  s += `reset role;update intern.preise set betrag_cent=null where produkt in ('handle_reservierung','plus','handle_reservierung_laenger');`;
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(D, 'd');
  s += `update public.konto_alter set status='wartet',geburtsdatum=(current_date - interval '10 years')::date where user_id='${D}';`;

  // Normales Konto: kostenpflichtig, Preis folgt → nicht reservierbar
  s += als(A,
    `j:=public.meine_handle_reservierungen();` +
    check('Normal: Kontingent 5, 0 kostenlos, kein Plus, Preis offen, leer',
      `j->>'plus'='false' and (j->>'grenze')::int=5 and (j->>'kostenlos')::int=0 and j->'preis_cent'='null'::jsonb and jsonb_array_length(j->'reservierungen')=0`) +
    `j:=public.handle_reservieren('${W(1)}');` +
    check('Normal ohne Preis: preis_folgt, nichts angelegt', `j->>'grund'='preis_folgt' and not exists(select 1 from public.handle_reservierungen)`) +
    check('Meldung nennt Plus mit 8 Reservierungen', `j->>'meldung' like '%Plus%8%'`));
  s += admin(`update intern.preise set betrag_cent=99 where produkt='handle_reservierung';`);
  s += als(A, `j:=public.handle_reservieren('${W(1)}');` +
    check('Normal mit Preis, ohne Bezahlweg: zahlung_noetig, nichts angelegt', `j->>'grund'='zahlung_noetig' and (j->>'preis_cent')::int=99 and not exists(select 1 from public.handle_reservierungen)`));
  s += admin(`update intern.preise set betrag_cent=null where produkt='handle_reservierung';`);

  // Plus: 8 enthalten, nicht mehr
  s += admin(`insert into public.plus_mitgliedschaften(user_id,quelle) values('${A}','probe');`);
  let acht = '';
  for (let i = 1; i <= 8; i++) acht += `j:=public.handle_reservieren('${W(i)}');if not (j->>'ok')::boolean then raise exception 'PRUEFFEHLER:Plus Reservierung ${i}: %',j;end if;`;
  s += als(A, acht +
    check('Plus: 8 Reservierungen angelegt', `(select count(*) from public.handle_reservierungen)=8`) +
    `j:=public.handle_reservieren('${W(9)}');` +
    check('Plus: neunte abgelehnt (grenze)', `j->>'grund'='grenze' and (select count(*) from public.handle_reservierungen)=8`) +
    `j:=public.handle_reservieren('${W(3)}');` +
    check('Plus: vorhandene erneut reservieren = ok, kein neuer Eintrag', `(j->>'ok')::boolean and (select count(*) from public.handle_reservierungen)=8`) +
    `j:=public.meine_handle_reservierungen();` +
    check('Plus: Liste 8, genutzt 8, grenze 8, kostenlos 8', `j->>'plus'='true' and jsonb_array_length(j->'reservierungen')=8 and (j->>'genutzt')::int=8 and (j->>'grenze')::int=8 and (j->>'kostenlos')::int=8`) +
    check('Plus: Datum je Reservierung 30 Tage', `(select bool_and(abs(extract(epoch from (gilt_bis - now() - interval '30 days')))<60) from public.handle_reservierungen)`) +
    `j:=public.meine_handle_reservierung();` +
    check('Alte Einzel-Abfrage liefert die älteste', `j->>'handle'='@${W(1)}'`) +
    check('Plus-Zeile selbst lesbar', `(select count(*) from public.plus_mitgliedschaften)=1`));

  // Fremdes Konto
  s += als(B,
    `j:=public.handle_frei('${W(5)}');` +
    check('B: Name aus A-Kontingent gilt als reserviert', `j->>'grund'='reserviert'`) +
    `j:=public.handle_aendern('${W(6)}');` +
    check('B: Umbenennen auf A-Reservierung abgelehnt', `j->>'grund'='reserviert'`) +
    check('B sieht weder A-Reservierungen noch A-Plus', `(select count(*) from public.handle_reservierungen)=0 and (select count(*) from public.plus_mitgliedschaften)=0`) +
    `j:=public.meine_handle_reservierungen();` +
    check('B ohne Plus: Kontingent normal', `j->>'plus'='false' and (j->>'grenze')::int=5`) +
    deny('B kann sich nicht selbst Plus geben (INSERT)', `insert into public.plus_mitgliedschaften(user_id) values('${B}')`) +
    deny('B kann A-Plus nicht verlängern (UPDATE)', `update public.plus_mitgliedschaften set gilt_bis=null where user_id='${A}'`) +
    deny('B kann Preise nicht lesen', `perform 1 from intern.preise`) +
    deny('B kann intern.ist_plus nicht aufrufen', `perform intern.ist_plus('${B}')`) +
    deny('B kann Reservierung nicht direkt einfügen', `insert into public.handle_reservierungen(name,user_id,gilt_bis) values('p174fremd','${B}',now()+interval '1 day')`));
  s += als(A, deny('A kann eigenes Plus nicht ändern', `update public.plus_mitgliedschaften set gilt_bis=null where user_id='${A}'`));

  // Freigeben und Übernehmen im Kontingent
  s += als(A,
    `j:=public.handle_reservierung_freigeben('${W(2)}',(select id from public.handle_reservierungen where name='${W(2)}'));` +
    check('Plus: eine freigeben', `(j->>'ok')::boolean and (select count(*) from public.handle_reservierungen)=7`) +
    `j:=public.handle_reservieren('${W(9)}');` +
    check('Plus: danach wieder eine frei', `(j->>'ok')::boolean and (select count(*) from public.handle_reservierungen)=8`) +
    `j:=public.handle_reservierung_uebernehmen('${W(4)}',(select id from public.handle_reservierungen where name='${W(4)}'));` +
    check('Plus: Übernahme einer, andere bleiben', `(j->>'ok')::boolean and ${handle(A)}='@${W(4)}' and (select count(*) from public.handle_reservierungen)=7`));
  s += als(B, `j:=public.handle_reservieren('${W(2)}');` +
    check('B: freigegebener Name nicht reservierbar ohne Preis', `j->>'grund'='preis_folgt'`));

  // Plus endet: Reservierungen bleiben bis Ablauf, keine neuen
  s += admin(`update public.plus_mitgliedschaften set gilt_bis=now()-interval '1 second' where user_id='${A}';`);
  s += als(A,
    `j:=public.meine_handle_reservierungen();` +
    check('Plus abgelaufen: bestehende bleiben sichtbar, Kontingent normal', `j->>'plus'='false' and jsonb_array_length(j->'reservierungen')=7`) +
    `j:=public.handle_reservieren('p174nachplus');` +
    check('Plus abgelaufen: keine neue Reservierung (grenze)', `j->>'grund'='grenze'`) +
    `j:=public.handle_reservierung_uebernehmen('${W(5)}',(select id from public.handle_reservierungen where name='${W(5)}'));` +
    check('Plus abgelaufen: Übernahme bestehender geht', `(j->>'ok')::boolean and ${handle(A)}='@${W(5)}'`));

  // Wartendes Konto mit Plus
  s += admin(`insert into public.plus_mitgliedschaften(user_id,quelle) values('${D}','probe');`);
  s += als(D,
    `j:=public.handle_reservieren('p174kind');` +
    check('Wartendes Konto mit Plus: nicht_freigegeben', `j->>'grund'='nicht_freigegeben'`) +
    `j:=public.meine_handle_reservierungen();` +
    check('Wartendes Konto: keine Liste', `j is null`) +
    check('Wartendes Konto liest Plus-Zeile nicht (nur_freigegebene)', `(select count(*) from public.plus_mitgliedschaften)=0`));

  // Rechte, Datenauskunft, Löschweg
  s += admin(
    check('anon darf meine_handle_reservierungen nicht', `not has_function_privilege('anon','public.meine_handle_reservierungen()','execute')`) +
    check('authenticated darf meine_handle_reservierungen', `has_function_privilege('authenticated','public.meine_handle_reservierungen()','execute')`) +
    check('authenticated darf intern.preis nicht', `not has_function_privilege('authenticated','intern.preis(text)','execute')`) +
    check('Einzel-Index weg', `not exists(select 1 from pg_indexes where indexname='handle_reservierungen_ein_name_je_konto')`) +
    check('Datenauskunft enthält plus_mitgliedschaften', `position('plus_mitgliedschaften' in pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure))>0`) +
    `delete from auth.users where id='${A}';` +
    check('Konto löschen entfernt Plus und Reservierungen', `not exists(select 1 from public.plus_mitgliedschaften where user_id='${A}') and not exists(select 1 from public.handle_reservierungen where user_id='${A}')`));

  s += `reset role;do $$begin raise exception 'PROBE174_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE174_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select (select count(*) from auth.users where id::text like '${PRAEFIX}%') as konten, coalesce((select count(*) from public.handle_reservierungen where name like 'p174%'),0) as reservierungen`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0 && Number(nach[0]?.reservierungen ?? 0) === 0;
  // Vor dem Einspielen gibt es die Tabelle live noch nicht: dann nur Konten zählen.
  const sauber2 = sauber || (!Array.isArray(nach) && JSON.stringify(nach).includes('handle_reservierungen'));
  if (sauber2 && !sauber) {
    const k = await query(`select count(*) as konten from auth.users where id::text like '${PRAEFIX}%'`);
    console.log(`Rollback-Kontrolle ${Number(k[0]?.konten) === 0 ? '1/1' : '0/1'} (Tabelle noch nicht live)`);
    if (Number(k[0]?.konten) !== 0) process.exitCode = 1;
  } else {
    console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
    if (!sauber) process.exitCode = 1;
  }
  if (checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
