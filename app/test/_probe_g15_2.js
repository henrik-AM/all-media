#!/usr/bin/env node
/**
 * Generelles Feedback 15.12., Kasten 2 (Kinderdatenschutz): Iststand messen.
 *
 * Kasten 2.2 vergleicht die Vorwürfe aus dem TikTok-COPPA-Fall mit All Media.
 * Einige Aussagen lassen sich nur an der Live-Datenbank belegen. Diese Probe
 * misst sie in einer VERWORFENEN Transaktion (raise am Ende, nichts bleibt):
 *
 *   A  Spaltenrechte: Darf ein angemeldetes Konto profiles.geburtsdatum,
 *      guardian_id, guardian_status selbst ändern?
 *   B  Als Prüfkonto wirklich versuchen (Zeilenzahl + gelesener Wert).
 *   C  Hängt eine Regel oder Funktion noch am alten public.freigegeben(),
 *      das guardian_status/profiles.geburtsdatum liest?
 *   D  Gibt es die Konten, mit denen die Google-/Apple-Knöpfe im
 *      LoginScreen fest anmelden (google-user@ / apple-user@allmedia.app)?
 *   E  Zählt konto_stand() für das Prüfkonto weiter aus konto_alter
 *      (also unabhängig von profiles.geburtsdatum)?
 *
 * Nur das eigene Prüfkonto. Echte Konten werden weder gelesen noch geändert;
 * D zählt nur zwei feste Platzhalter-Adressen.
 *
 * Start: SUPABASE_TOKEN=… node test/_probe_g15_2.js
 */

const { frage } = require('./_aufraeumen');

const PRUEFKONTO = '62616c1d-82e2-4ee4-aab9-950e40e438a4'; // all.media.prueflauf@web.de
const TESTKONTO = '3baafacd-bbdb-40fb-8ef4-a4e365ae00c4'; // test@all-media.app

const merke = (schluessel, ausdruck) =>
  `perform set_config('probe.erg', current_setting('probe.erg', true) || '${schluessel}=' || coalesce((${ausdruck})::text, 'null') || ' ', true);`;
const weg = (name, anweisung) => `
  begin ${anweisung}; ${merke(name, "'ok'")}
  exception when others then ${merke(name, "replace(sqlstate, ' ', '_')")}
  end;`;
const als = (konto, rumpf) => `
  reset role;
  select set_config('request.jwt.claims', '{"sub":"${konto}","role":"authenticated"}', true),
         set_config('request.jwt.claim.sub', '${konto}', true);
  set local role authenticated;
  do $p$ declare n int; t text; begin
    ${rumpf}
  end $p$;
  reset role;`;

const sql = `
select set_config('probe.erg', '', true);

do $p$ declare n int; t text; begin
  ${merke('A_recht_geburtsdatum', "has_column_privilege('authenticated', 'public.profiles', 'geburtsdatum', 'UPDATE')")}
  ${merke('A_recht_guardian_id', "has_column_privilege('authenticated', 'public.profiles', 'guardian_id', 'UPDATE')")}
  ${merke('A_recht_guardian_status', "has_column_privilege('authenticated', 'public.profiles', 'guardian_status', 'UPDATE')")}
  select count(*) into n from pg_policies
   where (coalesce(qual, '') ~ '(^|[^_a-z])freigegeben\\(' or coalesce(with_check, '') ~ '(^|[^_a-z])freigegeben\\(');
  ${merke('C_regeln_altes_freigegeben', 'n')}
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname in ('public', 'intern') and p.proname <> 'freigegeben'
     and p.prosrc ~ '(^|[^_a-z])freigegeben\\(';
  ${merke('C_funktionen_altes_freigegeben', 'n')}
  select count(*) into n from auth.users where email in ('google-user@allmedia.app', 'apple-user@allmedia.app');
  ${merke('D_attrappenkonten', 'n')}
  select public.konto_stand('${PRUEFKONTO}') into t; ${merke('E_stand_vorher', 't')}
end $p$;

${als(PRUEFKONTO, `
  ${weg('B_geburtsdatum_setzen', `update public.profiles set geburtsdatum = date '2016-01-01' where id = auth.uid()`)}
  ${weg('B_guardian_setzen', `update public.profiles set guardian_status = 'bestaetigt', guardian_id = '${TESTKONTO}' where id = auth.uid()`)}
`)}

do $p$ declare n int; t text; begin
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}' and geburtsdatum = date '2016-01-01';
  ${merke('B_geburtsdatum_gespeichert', 'n')}
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}' and guardian_status = 'bestaetigt' and guardian_id = '${TESTKONTO}';
  ${merke('B_guardian_gespeichert', 'n')}
  select public.konto_stand('${PRUEFKONTO}') into t; ${merke('E_stand_nachher', 't')}
end $p$;

do $p$ begin raise exception 'ERG:%', current_setting('probe.erg', true); end $p$;
`;

(async () => {
  if (!process.env.SUPABASE_TOKEN) {
    console.error('SUPABASE_TOKEN fehlt');
    process.exit(2);
  }
  const antwort = await frage(sql, { erwarteterFehler: process.env.DEBUG ? /./ : /ERG:/ });
  const text = JSON.stringify(antwort || '');
  const treffer = text.match(/ERG:(.*?)(\\n|")/);
  if (!treffer) {
    console.error('Kein Ergebnis:', text.slice(0, 400));
    process.exit(2);
  }
  const erg = Object.fromEntries(treffer[1].trim().split(/\s+/).map((x) => x.split('=')));
  for (const [k, v] of Object.entries(erg)) console.log(`  ${k.padEnd(34)} ${v}`);
})();

/*
 * F  (Runde 1, 15.12.2026) Löschsperre durch Bunny-Medien: separat gemessen mit
 *    do $$ begin delete from auth.users where id = '<Prüfkonto>';
 *       raise exception 'ERG:loeschen_ginge';
 *    exception when foreign_key_violation then raise exception 'ERG:fk_blockiert %', sqlerrm; end $$;
 *    Ergebnis: fk_blockiert … medien_objekte_owner_id_fkey (333 Bunny-Objekte des
 *    Prüfkontos, confdeltype 'r'). Der DO-Block endet in jedem Zweig mit einer
 *    Ausnahme, es wird nichts gelöscht.
 */
