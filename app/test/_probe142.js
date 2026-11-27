// Schema 142 mit dem eigenen Kontenpaar in einer verworfenen Transaktion prüfen.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

async function main() {
  const { pruefId, partnerId, platz } = konten();
  const schema = readFileSync(join(__dirname, '../../SUPABASE_SCHEMA_142_kontaktnummer.sql'), 'utf8');
  const nummer = '+49 1550 00009' + platz + '1';
  const probe = await frage(`
    begin;
    ${schema}
    select set_config('k142.partner', phone, true) from public.profiles where id = '${partnerId}';
    delete from public.nummer_suche_takt where nutzer = '${pruefId}';
    select set_config('request.jwt.claim.sub', '${pruefId}', true),
           set_config('request.jwt.claims', '{"sub":"${pruefId}","role":"authenticated"}', true);
    set local role authenticated;
    select set_config('k142.ungueltig', public.kontaktnummer_setzen('123') ->> 'ok', true);
    select set_config('k142.doppelt', public.kontaktnummer_setzen(current_setting('k142.partner')) ->> 'ok', true);
    select set_config('k142.gespeichert', (public.kontaktnummer_setzen('${nummer}') ->> 'nummer' = '${nummer}')::text, true);
    reset role;
    do $probe$
    declare
      ergebnis jsonb := jsonb_build_object(
        'anonym gesperrt', not has_function_privilege('anon', 'public.kontaktnummer_setzen(text)', 'execute'),
        'Index-Helfer gesperrt', not has_function_privilege('authenticated', 'public.telefonbuch_schluessel(text)', 'execute'),
        'ungültige Nummer abgelehnt', current_setting('k142.ungueltig') = 'false',
        'doppelte Nummer abgelehnt', current_setting('k142.doppelt') = 'false',
        'Nummer zurückgegeben', current_setting('k142.gespeichert') = 'true',
        'eigene Nummer geschrieben', (select phone = '${nummer}' from public.profiles where id = '${pruefId}'),
        'Partnernummer unverändert', (select phone = current_setting('k142.partner') from public.profiles where id = '${partnerId}')
      );
    begin
      raise exception 'K142_ERG:%', ergebnis;
    end $probe$;
    rollback;
  `, { erwarteterFehler: /K142_ERG:/ });

  const ergebnis = JSON.parse(probe?.message.match(/K142_ERG:(\{[^\n]+\})/)?.[1] || 'null');
  assert.ok(ergebnis, 'Transaktionsprobe lieferte keine Ergebnisliste');
  const nachher = await frage(`select not exists (select 1 from public.profiles where id = '${pruefId}' and phone = '${nummer}') as verworfen`);
  ergebnis['Schreibvorgang verworfen'] = nachher?.[0]?.verworfen === true;
  for (const [name, ok] of Object.entries(ergebnis)) console.log(ok ? 'PASS' : 'FAIL', name);
  const ergebnisse = Object.values(ergebnis);
  console.log(`${ergebnisse.filter(Boolean).length}/${ergebnisse.length}`);
  if (!ergebnisse.every(Boolean)) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
