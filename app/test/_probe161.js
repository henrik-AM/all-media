#!/usr/bin/env node
/**
 * Schema 161 (E16-8 Bildschirmzeit) in einer VERWORFENEN Transaktion proben.
 *
 *   begin; Schema 161; Prüfkonto-Bildschirmzeit leeren (nur in der Transaktion)
 *   als Prüfkonto: Regeln setzen (gültig/ungültig), Überschreitung 2 × 3 Min.
 *     (dritte abgelehnt, Minuten aus den Regeln), ohne Einstellung „aus“,
 *     Auszeit je Fenster (alte Freigabe zählt nicht), keine Auszeit → nicht_noetig,
 *     Verlauf 60 Tage, fremdes Konto → nicht_erlaubt
 *   anonym: Verlauf und mehr nicht aufrufbar
 *   Ergebnis per raise → alles zurückgerollt.
 *
 * Start: SUPABASE_TOKEN=… node test/_probe161.js
 */
const fs = require('fs');
const path = require('path');
const { frage } = require('./_aufraeumen');

const PRUEFKONTO = '62616c1d-82e2-4ee4-aab9-950e40e438a4'; // all.media.prueflauf@web.de
const TESTKONTO = '3baafacd-bbdb-40fb-8ef4-a4e365ae00c4'; // test@all-media.app

let fehler = 0;
let anzahl = 0;
const pruefe = (name, wahr, zusatz = '') => {
  anzahl++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};
const merke = (k, ausdruck) =>
  `perform set_config('probe.erg', current_setting('probe.erg', true) || '${k}=' || coalesce((${ausdruck})::text, 'null') || ' ', true);`;
const weg = (k, anweisung) => `
  begin ${anweisung}; ${merke(k, "'ok'")}
  exception when others then ${merke(k, "replace(sqlstate, ' ', '_')")}
  end;`;
const als = (konto, rolle, rumpf) => `
  reset role;
  select set_config('request.jwt.claims', '{"sub":"${konto}","role":"${rolle}"}', true),
         set_config('request.jwt.claim.sub', '${konto}', true);
  set local role ${rolle};
  do $p$ declare r jsonb; n int; begin
    ${rumpf}
  end $p$;
  reset role;`;
// Regeln direkt als Eigentümer (nur in der Transaktion).
const regeln = (json) => `
  insert into public.bildschirmzeit_regeln (user_id, regeln) values ('${PRUEFKONTO}', ${json})
  on conflict (user_id) do update set regeln = excluded.regeln, eltern_id = null;`;

(async () => {
  if (!process.env.SUPABASE_TOKEN) {
    console.log('ÜBERSPRUNGEN  SUPABASE_TOKEN fehlt.');
    process.exit(2);
  }
  const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'SUPABASE_SCHEMA_161_bildschirmzeit_e16_8.sql'), 'utf8');
  const sql = `
begin;
select set_config('probe.erg', '', true);
${schema}

delete from public.bildschirmzeit_freigaben where user_id = '${PRUEFKONTO}';
delete from public.bildschirmzeit_nutzung where user_id = '${PRUEFKONTO}';
delete from public.bildschirmzeit_regeln where user_id = '${PRUEFKONTO}';

${als(PRUEFKONTO, 'authenticated', `
  r := public.bildschirmzeit_setzen('{"bereiche":{"videos":{"modus":"limit","werktag":1}},"ueberziehen":{"an":true,"anzahl":2,"minuten":3},"pause":30,"pauseDauer":10,"pauseBereiche":["videos"]}'::jsonb, 'Europe/Berlin');
  ${merke('setzen_gueltig', "r->>'ok'")}
  r := public.bildschirmzeit_setzen('{"ueberziehen":{"an":true,"anzahl":6,"minuten":3}}'::jsonb, 'Europe/Berlin');
  ${merke('setzen_6x', "r->>'grund'")}
  r := public.bildschirmzeit_setzen('{"pause":30,"pauseBereiche":["kino"]}'::jsonb, 'Europe/Berlin');
  ${merke('setzen_pause_kino', "r->>'grund'")}
  r := public.bildschirmzeit_mehr('videos'); ${merke('mehr1', "(r->>'ok') || '/' || (r->>'uebrig')")}
  r := public.bildschirmzeit_mehr('videos'); ${merke('mehr2', "(r->>'ok') || '/' || (r->>'uebrig')")}
  r := public.bildschirmzeit_mehr('videos'); ${merke('mehr3', "r->>'grund'")}
  select max(minuten) into n from public.bildschirmzeit_freigaben where user_id = auth.uid() and art = 'mehr'; ${merke('mehr_minuten', 'n')}
  r := public.bildschirmzeit_mehr('live'); ${merke('mehr_anderes_ziel', "r->>'ok'")}
  r := public.bildschirmzeit_stand(); ${merke('stand_regeln_ueb', "r->'regeln'->'ueberziehen'->>'anzahl'")}
`)}

${regeln(`'{"bereiche":{"videos":{"modus":"limit","werktag":1}}}'::jsonb`)}
delete from public.bildschirmzeit_freigaben where user_id = '${PRUEFKONTO}';
${als(PRUEFKONTO, 'authenticated', `
  r := public.bildschirmzeit_mehr('videos'); ${merke('ohne_einstellung', "r->>'grund'")}
`)}

-- Auszeit, die jetzt läuft (Beginn vor 60 Min., Ende in 60 Min.), 1 × 5 Min.
do $p$ declare m int := public.bildschirmzeit_minute('${PRUEFKONTO}'); begin
  insert into public.bildschirmzeit_regeln (user_id, regeln) values ('${PRUEFKONTO}',
    jsonb_build_object('auszeit', jsonb_build_object('an', true,
      'von', to_char(make_time(((m + 1380) % 1440) / 60, ((m + 1380) % 1440) % 60, 0), 'HH24:MI'),
      'bis', to_char(make_time(((m + 60) % 1440) / 60, ((m + 60) % 1440) % 60, 0), 'HH24:MI')),
      'ueberziehen', jsonb_build_object('an', true, 'anzahl', 1, 'minuten', 5)))
  on conflict (user_id) do update set regeln = excluded.regeln;
end $p$;
-- Eine Überschreitung aus der VORIGEN Auszeit (vor 2 Std.) zählt nicht.
insert into public.bildschirmzeit_freigaben (user_id, tag, ziel, art, minuten, created_at)
  values ('${PRUEFKONTO}', public.bildschirmzeit_heute('${PRUEFKONTO}'), 'auszeit', 'mehr', 5, now() - interval '2 hours');
${als(PRUEFKONTO, 'authenticated', `
  r := public.bildschirmzeit_mehr('auszeit'); ${merke('auszeit1', "r->>'ok'")}
  r := public.bildschirmzeit_mehr('auszeit'); ${merke('auszeit2', "r->>'grund'")}
`)}

-- Auszeit, die gerade NICHT läuft.
do $p$ declare m int := public.bildschirmzeit_minute('${PRUEFKONTO}'); begin
  update public.bildschirmzeit_regeln set regeln = jsonb_build_object('auszeit', jsonb_build_object('an', true,
      'von', to_char(make_time(((m + 120) % 1440) / 60, ((m + 120) % 1440) % 60, 0), 'HH24:MI'),
      'bis', to_char(make_time(((m + 180) % 1440) / 60, ((m + 180) % 1440) % 60, 0), 'HH24:MI')),
      'ueberziehen', jsonb_build_object('an', true, 'anzahl', 1, 'minuten', 5))
   where user_id = '${PRUEFKONTO}';
end $p$;
insert into public.bildschirmzeit_nutzung (user_id, tag, bereich, sekunden) values
  ('${PRUEFKONTO}', public.bildschirmzeit_heute('${PRUEFKONTO}') - 40, 'videos', 600),
  ('${PRUEFKONTO}', public.bildschirmzeit_heute('${PRUEFKONTO}') - 70, 'videos', 900),
  ('${PRUEFKONTO}', public.bildschirmzeit_heute('${PRUEFKONTO}'), 'chats', 60);
${als(PRUEFKONTO, 'authenticated', `
  r := public.bildschirmzeit_mehr('auszeit'); ${merke('auszeit_nicht_jetzt', "r->>'grund'")}
  r := public.bildschirmzeit_verlauf(60); ${merke('verlauf60', "jsonb_array_length(r->'zeilen')")}
  r := public.bildschirmzeit_verlauf(7); ${merke('verlauf7', "jsonb_array_length(r->'zeilen')")}
  r := public.bildschirmzeit_verlauf(999); ${merke('verlauf_gedeckelt', "r->>'tage'")}
  r := public.bildschirmzeit_verlauf(60, '${TESTKONTO}'); ${merke('verlauf_fremd', "r->>'grund'")}
  ${weg('pruefen_direkt', "perform public.bildschirmzeit_pruefen('{}'::jsonb)")}
`)}
${als('00000000-0000-0000-0000-000000000000', 'anon', `
  ${weg('anon_verlauf', 'perform public.bildschirmzeit_verlauf(60)')}
  ${weg('anon_mehr', "perform public.bildschirmzeit_mehr('videos')")}
`)}

do $p$ begin
  ${merke('lock_ein', `public.bildschirmzeit_lockerer('{}'::jsonb, '{"ueberziehen":{"an":true,"anzahl":1,"minuten":1}}'::jsonb) is not null`)}
  ${merke('lock_seltener', `public.bildschirmzeit_lockerer('{"ueberziehen":{"an":true,"anzahl":3,"minuten":5}}'::jsonb, '{"ueberziehen":{"an":true,"anzahl":2,"minuten":5}}'::jsonb) is null`)}
  ${merke('lock_pause_kuerzer', `public.bildschirmzeit_lockerer('{"pause":30,"pauseDauer":10}'::jsonb, '{"pause":30,"pauseDauer":5}'::jsonb) is not null`)}
  ${merke('lock_pause_bereich', `public.bildschirmzeit_lockerer('{"pause":30}'::jsonb, '{"pause":30,"pauseBereiche":["videos"]}'::jsonb) is not null`)}
end $p$;

do $p$ begin raise exception 'ERG:%', current_setting('probe.erg', true); end $p$;
`;

  const antwort = await frage(sql, { erwarteterFehler: /ERG:/ });
  const text = JSON.stringify(antwort || '');
  const treffer = text.match(/ERG:(.*?)(\\n|")/);
  if (!treffer) {
    console.log('Keine Antwort aus der Probe: ' + text.slice(0, 900));
    process.exit(1);
  }
  const w = {};
  for (const paar of treffer[1].trim().split(/\s+/)) {
    const [k, ...r] = paar.split('=');
    if (k) w[k] = r.join('=');
  }
  console.log('Regeln');
  pruefe('gültige Regeln mit neuen Angaben: ok', w.setzen_gueltig === 'true', w.setzen_gueltig);
  pruefe('6 Überschreitungen: ungültig', w.setzen_6x === 'ungueltig', w.setzen_6x);
  pruefe('unbekannter Pausenbereich: ungültig', w.setzen_pause_kino === 'ungueltig', w.setzen_pause_kino);
  pruefe('Stand liefert die neuen Angaben', w.stand_regeln_ueb === '2', w.stand_regeln_ueb);
  console.log('Überschreitung');
  pruefe('1. Überschreitung: ok, 1 übrig', w.mehr1 === 'true/1', w.mehr1);
  pruefe('2. Überschreitung: ok, 0 übrig', w.mehr2 === 'true/0', w.mehr2);
  pruefe('3. Überschreitung: abgelehnt', w.mehr3 === 'schon_genutzt', w.mehr3);
  pruefe('Minuten kommen aus den Regeln (3)', w.mehr_minuten === '3', w.mehr_minuten);
  pruefe('anderes Ziel zählt eigen', w.mehr_anderes_ziel === 'true', w.mehr_anderes_ziel);
  pruefe('ohne Einstellung: aus', w.ohne_einstellung === 'aus', w.ohne_einstellung);
  console.log('Auszeit');
  pruefe('Überschreitung der vorigen Auszeit zählt nicht → ok', w.auszeit1 === 'true', w.auszeit1);
  pruefe('zweite in derselben Auszeit: abgelehnt', w.auszeit2 === 'schon_genutzt', w.auszeit2);
  pruefe('keine laufende Auszeit: nicht_noetig', w.auszeit_nicht_jetzt === 'nicht_noetig', w.auszeit_nicht_jetzt);
  console.log('Verlauf');
  pruefe('60 Tage: 2 Zeilen (70 Tage alt fehlt)', w.verlauf60 === '2', w.verlauf60);
  pruefe('7 Tage: 1 Zeile', w.verlauf7 === '1', w.verlauf7);
  pruefe('höchstens 60 Tage', w.verlauf_gedeckelt === '60', w.verlauf_gedeckelt);
  pruefe('fremdes Konto: nicht_erlaubt', w.verlauf_fremd === 'nicht_erlaubt', w.verlauf_fremd);
  console.log('Rechte');
  pruefe('bildschirmzeit_pruefen nicht direkt aufrufbar', w.pruefen_direkt === '42501', w.pruefen_direkt);
  pruefe('anonym: Verlauf zu', w.anon_verlauf === '42501', w.anon_verlauf);
  pruefe('anonym: mehr zu', w.anon_mehr === '42501', w.anon_mehr);
  console.log('Eltern (lockerer)');
  pruefe('Überschreitung einschalten ist lockerer', w.lock_ein === 'true');
  pruefe('seltener ist strenger', w.lock_seltener === 'true');
  pruefe('Pause kürzer ist lockerer', w.lock_pause_kuerzer === 'true');
  pruefe('Pausenbereich weg ist lockerer', w.lock_pause_bereich === 'true');

  console.log(`\n${anzahl - fehler}/${anzahl} Prüfungen bestanden (alles verworfen)`);
  process.exit(fehler ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
