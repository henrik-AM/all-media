/**
 * Probe Schema 173 (G15-7 Nutzernamen reservieren) in einer verworfenen Transaktion.
 *
 * Spielt SUPABASE_SCHEMA_173 innerhalb der Transaktion ein, legt Wegwerfkonten an
 * (A reserviert, B fremd, C registriert sich später, D wartet auf Freigabe),
 * prüft normalen Weg UND Angriffe und verwirft alles. Danach Kontrolle, dass
 * nichts geblieben ist. Gleichzeitigkeit prüft test/g15-7-reservieren.js mit
 * echten Parallelaufrufen.
 *
 *   SUPABASE_TOKEN=… node test/_probe173.js            (Live)
 *   PROBE_SQL=/pfad.sql node test/_probe173.js          (nur SQL schreiben)
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf173173-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), C = id(3), D = id(4), E = id(5);
const X = 'p173wunsch', Y = 'p173zweit', Z = 'p173dritt';
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s, rolle = 'authenticated') =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"${rolle}"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role ${rolle};do $probe$ declare n bigint;j jsonb;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;j jsonb;begin ${s} end $probe$;`;
const konto = (u, n, handle = `p173${n}`) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe173-${n}@example.invalid','{"name":"Probe 173 ${n}","handle":"@${handle}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const handle = (u) => `(select handle from public.profiles where id='${u}')`;

function schema173() {
  const f = fs.readdirSync(root).find((p) => p.startsWith('SUPABASE_SCHEMA_173_'));
  return fs.readFileSync(path.join(root, f), 'utf8');
}

function sql() {
  let s = `begin;set local statement_timeout='60s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += schema173() + '\n';
  s += schema173() + '\n'; // idempotent: zweimal einspielen
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(D, 'd');
  s += `update public.konto_alter set status='wartet',geburtsdatum=(current_date - interval '10 years')::date where user_id='${D}';`;

  // 7.1 / 7.2 Reservieren, Dauer, sichtbar für das eigene Konto
  s += als(A,
    `j:=public.handle_reservieren('@${X.toUpperCase()} ');` +
    check('A reserviert Wunschnamen (Großschreibung/@ normalisiert)', `(j->>'ok')::boolean and j->>'handle'='@${X}'`) +
    check('Dauer 30 Tage', `abs(extract(epoch from ((j->>'gilt_bis')::timestamptz - now() - interval '30 days'))) < 60`) +
    `j:=public.meine_handle_reservierung();` +
    check('A sieht eigene Reservierung (meine_handle_reservierung)', `j->>'handle'='@${X}'`) +
    check('A liest eigene Zeile über RLS', `(select count(*) from public.handle_reservierungen)=1`) +
    `j:=public.handle_frei('${X}');` +
    check('handle_frei für A: frei, eigene_reservierung', `(j->>'frei')::boolean and (j->>'eigene_reservierung')::boolean`) +
    `j:=public.handle_reservieren('${X}');` +
    check('Gleicher Name erneut: ok, keine Verlängerung nötig', `(j->>'ok')::boolean`) +
    `j:=public.handle_reservieren('${Y}');` +
    check('Zweiter Name: schon_reserviert (1 je Konto)', `j->>'grund'='schon_reserviert'`) +
    `j:=public.handle_reservieren('p173b');` +
    check('Belegter Name (B) nicht reservierbar', `j->>'grund'='vergeben'`) +
    `j:=public.handle_reservieren('p173a');` +
    check('Eigener Name nicht reservierbar', `j->>'grund'='eigener'`) +
    `j:=public.handle_reservieren('a');` +
    check('Ungültige Form abgelehnt', `j->>'grund'='ungueltig'`));

  // 7.2 / 7.3 Fremdes Konto: kein Zugriff, keine Übernahme
  s += als(B,
    check('B sieht A-Reservierung nicht (RLS)', `(select count(*) from public.handle_reservierungen)=0`) +
    `j:=public.meine_handle_reservierung();` +
    check('B: meine_handle_reservierung leer', `j is null`) +
    `j:=public.handle_frei('${X}');` +
    check('handle_frei für B: reserviert', `not (j->>'frei')::boolean and j->>'grund'='reserviert'`) +
    `j:=public.handle_reservieren('${X}');` +
    check('B kann denselben Namen nicht reservieren', `j->>'grund'='reserviert'`) +
    `j:=public.handle_aendern('${X}');` +
    check('B kann reservierten Namen nicht über handle_aendern übernehmen', `not (j->>'ok')::boolean and j->>'grund'='reserviert'`) +
    deny('B: direktes UPDATE profiles.handle auf reservierten Namen abgelehnt', `update public.profiles set handle='@${X}' where id='${B}'`) +
    deny('B: direktes INSERT in handle_reservierungen verboten', `insert into public.handle_reservierungen(name,user_id,gilt_bis) values('${Z}','${B}',now()+interval '1 year')`) +
    deny('B: UPDATE fremder Reservierung verboten', `update public.handle_reservierungen set gilt_bis=now()-interval '1 day' where user_id='${A}'`) +
    deny('B: DELETE fremder Reservierung verboten', `delete from public.handle_reservierungen where user_id='${A}'`) +
    `j:=public.handle_reservierung_freigeben('${X}',(select id from public.handle_reservierungen where name=public.handle_normal('${X}') and user_id=auth.uid()));` +
    check('B: Freigeben des fremden Namens trifft nichts', `j->>'grund'='geaendert'`) +
    `j:=public.handle_reservierung_uebernehmen('${X}',(select id from public.handle_reservierungen where name=public.handle_normal('${X}') and user_id=auth.uid()));` +
    check('B: Übernehmen fremder Reservierung abgelehnt', `j->>'grund'='keine'`));
  s += admin(check('A-Reservierung unverändert nach B-Angriffen', `(select gilt_bis > now() + interval '29 days' from public.handle_reservierungen where user_id='${A}' and name='${X}')`) +
    check('B-Handle unverändert', `${handle(B)}='@p173b'`));

  // Anonym: handle_frei sagt reserviert, Reservieren nicht aufrufbar
  s += `reset role;set local role anon;do $probe$ declare j jsonb;begin ` +
    `j:=public.handle_frei('${X}');` +
    check('anon handle_frei: reserviert', `j->>'grund'='reserviert'`) +
    deny('anon darf handle_reservieren nicht', `perform public.handle_reservieren('${Z}')`) +
    deny('anon darf meine_handle_reservierung nicht', `perform public.meine_handle_reservierung()`) +
    deny('anon darf Tabelle nicht lesen', `perform count(*) from public.handle_reservierungen`) +
    ` end $probe$;reset role;`;

  // Registrierung und erzeugte Namen meiden die Reservierung
  s += admin(check('freier_handle weicht reserviertem Namen aus', `public.freier_handle('${X}') <> '@${X}'`));
  s += 'reset role;' + konto(C, 'c', X);
  s += admin(check('Registrierung mit reserviertem Wunsch: Profil angelegt, anderer Name', `${handle(C)} is not null and ${handle(C)} <> '@${X}'`) +
    check('Reservierung von A bleibt nach fremder Registrierung', `exists(select 1 from public.handle_reservierungen where user_id='${A}' and name='${X}')`));
  s += admin(`begin update public.profiles set handle='@${X}' where id='${C}';perform pg_temp.pruefe('Definer/Service-Weg: Auslöser sperrt auch dort',false);exception when raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('Definer/Service-Weg: Auslöser sperrt auch dort',sqlerrm like '%reserviert%' and (select handle from public.profiles where id='${C}')<>'@${X}');end;`);
  checks.push('Definer/Service-Weg: Auslöser sperrt auch dort');

  // 7.3 Übernahme durch A
  s += als(A,
    `j:=public.handle_reservierung_uebernehmen('${Y}',(select id from public.handle_reservierungen where name=public.handle_normal('${Y}') and user_id=auth.uid()));` +
    check('Übernahme mit falschem (veraltetem) Namen abgelehnt', `j->>'grund'='keine' and ${handle(A)}='@p173a'`) +
    `j:=public.handle_reservierung_freigeben('${Y}',(select id from public.handle_reservierungen where name=public.handle_normal('${Y}') and user_id=auth.uid()));` +
    check('Freigabe mit falschem Namen lässt echte Reservierung stehen', `j->>'grund'='geaendert' and (select count(*) from public.handle_reservierungen)=1`) +
    `j:=public.handle_reservierung_uebernehmen('${X}',(select id from public.handle_reservierungen where name=public.handle_normal('${X}') and user_id=auth.uid()));` +
    check('A übernimmt reservierten Namen', `(j->>'ok')::boolean and ${handle(A)}='@${X}'`) +
    check('Reservierung nach Übernahme beendet', `(select count(*) from public.handle_reservierungen)=0`));
  s += als(B,
    `j:=public.handle_reservieren('p173a');` +
    check('Alter Name von A ist wieder frei und reservierbar', `(j->>'ok')::boolean`) +
    `j:=public.handle_reservierung_freigeben('p173a',(select id from public.handle_reservierungen where name=public.handle_normal('p173a') and user_id=auth.uid()));` +
    check('B gibt frei', `(j->>'freigegeben')::boolean`) +
    `j:=public.handle_frei('p173a');` +
    check('Nach Freigabe sofort frei', `(j->>'frei')::boolean`));

  // Direkte eigene Übernahme per UPDATE (Weg „Eigenes Profil aendern“)
  s += als(A, `j:=public.handle_reservieren('${Y}');update public.profiles set handle='@${Y}' where id='${A}';` +
    check('Eigener direkter Wechsel auf eigene Reservierung erlaubt und verbraucht sie', `${handle(A)}='@${Y}' and (select count(*) from public.handle_reservierungen)=0`));

  // Ablauf
  s += als(A, `j:=public.handle_reservieren('${Z}');` + check('A reserviert dritten Namen', `(j->>'ok')::boolean`));
  s += admin(`update public.handle_reservierungen set gilt_bis=now()-interval '1 second' where user_id='${A}';`);
  s += als(A, `j:=public.meine_handle_reservierung();` + check('Nach Ablauf: A sieht keine Reservierung', `j is null`) +
    `j:=public.handle_reservierung_uebernehmen('${Z}',(select id from public.handle_reservierungen where name=public.handle_normal('${Z}') and user_id=auth.uid()));` + check('Nach Ablauf: Übernahme abgelehnt', `j->>'grund'='keine'`));
  s += als(B,
    `j:=public.handle_frei('${Z}');` + check('Nach Ablauf: für B frei', `(j->>'frei')::boolean`) +
    `j:=public.handle_reservieren('${Z}');` + check('Nach Ablauf: B kann reservieren', `(j->>'ok')::boolean`));
  s += admin(check('Abgelaufene Zeile von A weggeräumt', `not exists(select 1 from public.handle_reservierungen where user_id='${A}')`));
  s += als(A, `j:=public.handle_reservieren('${Z}');` + check('A kann den jetzt fremd reservierten Namen nicht', `j->>'grund'='reserviert'`));
  // Ablauf + direkter Wechsel eines Dritten (Auslöser räumt fremde abgelaufene Zeile)
  s += admin(`update public.handle_reservierungen set gilt_bis=now()-interval '1 second' where user_id='${B}';`);
  s += als(A, `update public.profiles set handle='@${Z}' where id='${A}';` +
    check('Nach Ablauf darf ein anderes Konto den Namen setzen', `${handle(A)}='@${Z}'`));
  s += admin(check('Abgelaufene Zeile beim Setzen weggeräumt', `not exists(select 1 from public.handle_reservierungen where name='${Z}')`));

  // Nicht freigegebenes Konto (wartendes Kinderkonto)
  s += als(D, `j:=public.handle_reservieren('p173kind');` + check('Wartendes Konto darf nicht reservieren', `j->>'grund'='nicht_freigegeben'`));

  // Datenauskunft und Kontolöschung
  s += als(B, `j:=public.handle_reservieren('p173export');j:=public.meine_daten();` +
    check('Datenauskunft enthält die Reservierung', `jsonb_array_length(j->'benutzername_reservierung')=1`));
  s += 'reset role;' + konto(E, 'e');
  s += als(E, `j:=public.handle_reservieren('p173loesch');` + check('E reserviert', `(j->>'ok')::boolean`));
  s += admin(`perform public.konto_loeschen_ausfuehren('${E}');` +
    check('Konto gelöscht: Reservierung weg', `not exists(select 1 from public.handle_reservierungen where name='p173loesch')`));

  // R1/4: Widerruf der Freigabe nach erfolgreicher Reservierung
  s += als(B, `j:=public.handle_reservierung_freigeben('p173export',(select id from public.handle_reservierungen where name=public.handle_normal('p173export') and user_id=auth.uid()));j:=public.handle_reservieren('p173kind2');` + check('B reserviert vor Widerruf', `(j->>'ok')::boolean`));
  s += admin(`perform set_config('probe.kid',(select id::text from public.handle_reservierungen where name='p173kind2'),true);update public.konto_alter set status='wartet',geburtsdatum=(current_date - interval '10 years')::date where user_id='${B}';`);
  s += als(B, `j:=public.meine_handle_reservierung();` + check('Widerruf: Reservierung nicht mehr lesbar', `j is null`) +
    `j:=public.handle_reservierung_uebernehmen('p173kind2',(select id from public.handle_reservierungen where name=public.handle_normal('p173kind2') and user_id=auth.uid()));` + check('Widerruf: Übernahme abgelehnt', `j->>'grund'='nicht_freigegeben'`) +
    deny('Widerruf: direktes UPDATE auf eigene Reservierung abgelehnt', `update public.profiles set handle='@p173kind2' where id='${B}'`) +
    `j:=public.handle_reservierung_freigeben('p173kind2',current_setting('probe.kid')::uuid);` + check('Widerruf: Freigeben (Aufräumen) erlaubt', `(j->>'ok')::boolean`));
  s += admin(check('Widerruf: Handle unverändert, Reservierung weg', `${handle(B)}='@p173b' and not exists(select 1 from public.handle_reservierungen where user_id='${B}')`) +
    `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${B}';`);
  // R2/3: alte Anzeige (alte ID) trifft eine neue Reservierung desselben Namens nicht
  s += als(B, `j:=public.handle_reservieren('p173neu');perform set_config('probe.alt',j->>'id',true);` +
    `j:=public.handle_reservierung_freigeben('p173neu',current_setting('probe.alt')::uuid);j:=public.handle_reservieren('p173neu');` +
    `j:=public.handle_reservierung_freigeben('p173neu',current_setting('probe.alt')::uuid);` +
    check('Alte ID: Freigabe der neuen Reservierung abgelehnt', `j->>'grund'='geaendert' and exists(select 1 from public.handle_reservierungen where name='p173neu')`) +
    `j:=public.handle_reservierung_uebernehmen('p173neu',current_setting('probe.alt')::uuid);` +
    check('Alte ID: Übernahme abgelehnt', `j->>'grund'='keine' and ${handle(B)}='@p173b'`) +
    `j:=public.handle_reservierung_freigeben('p173neu',(select id from public.handle_reservierungen where name='p173neu'));`);
  // R2/5: handle_frei nennt die eigene Reservierung ohne Kontofreigabe „reserviert“
  s += als(B, `j:=public.handle_reservieren('p173kind3');`);
  s += admin(`update public.konto_alter set status='wartet',geburtsdatum=(current_date - interval '10 years')::date where user_id='${B}';`);
  s += als(B, `j:=public.handle_frei('p173kind3');` + check('Widerruf: handle_frei meldet eigene Reservierung als reserviert', `j->>'grund'='reserviert'`));
  s += admin(`update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${B}';delete from public.handle_reservierungen where user_id='${B}';`);
  // R2/1: langer reservierter Wunsch → gültiger Ersatzname (≤ 24 Zeichen)
  s += als(B, `j:=public.handle_reservieren('p173abcdefghijklmnopqrs');` + check('B reserviert 23-Zeichen-Namen', `(j->>'ok')::boolean`));
  s += 'reset role;' + konto(id(6), 'f', 'p173abcdefghijklmnopqrs');
  s += admin(check('Registrierung mit langem reserviertem Wunsch: gültiger Ersatzname', `public.handle_gueltig(substr(${handle(id(6))},2)) and ${handle(id(6))}<>'@p173abcdefghijklmnopqrs'`));
  s += 'reset role;' + konto(id(7), 'g', 'x.');
  s += admin(check('Registrierung mit ungültigem Wunsch: gültiger Ersatzname', `public.handle_gueltig(substr(${handle(id(7))},2))`));

  // R1/5: kanonische Form auch für privilegierte Wege
  s += admin(`begin update public.profiles set handle='@P173Gross' where id='${C}';perform pg_temp.pruefe('Kanonische Form: Großschreibung abgelehnt (auch Service)',false);exception when check_violation then perform pg_temp.pruefe('Kanonische Form: Großschreibung abgelehnt (auch Service)',true);end;`);
  checks.push('Kanonische Form: Großschreibung abgelehnt (auch Service)');

  // Rechte
  s += admin(check('Rechte: neue Funktionen nicht an PUBLIC/anon', `not exists(select 1 from information_schema.routine_privileges where routine_schema in ('public','intern') and (routine_name like 'handle\\_reserv%' or routine_name='meine_handle_reservierung' or routine_name like 'handle\\_sperr%') and grantee in ('PUBLIC','anon'))`) +
    check('Rechte: authenticated ohne INSERT/UPDATE/DELETE auf Tabelle', `not has_table_privilege('authenticated','public.handle_reservierungen','INSERT') and not has_table_privilege('authenticated','public.handle_reservierungen','UPDATE') and not has_table_privilege('authenticated','public.handle_reservierungen','DELETE')`) +
    check('freier_handle/handle_new_user nicht für authenticated', `not has_function_privilege('authenticated','public.freier_handle(text)','EXECUTE') and not has_function_privilege('authenticated','public.handle_new_user()','EXECUTE')`) +
    check('nur_freigegebene auf der Tabelle', `exists(select 1 from pg_policies where tablename='handle_reservierungen' and policyname='nur_freigegebene' and permissive='RESTRICTIVE')`));

  s += `reset role;do $$begin raise exception 'PROBE173_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE173_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select (select count(*) from auth.users where id::text like '${PRAEFIX}%') as konten, coalesce((select count(*) from public.handle_reservierungen where name like 'p173%'),0) as reservierungen`);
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
