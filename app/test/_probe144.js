// Rechte und Profilwirkung mit eigenen Testkonten in zurückgerollter Transaktion.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

async function main() {
  const { pruefId, partnerId, platz } = konten();
  const schema = readFileSync(join(__dirname, '../../SUPABASE_SCHEMA_144_kontaktnummer_besitz.sql'), 'utf8');
  const nummer = '+49 1550 00008' + platz + '3';
  const blockiert = '+49 1550 00008' + platz + '4';
  const pruefAufruf = (name, argument, feld) => `
    set local role authenticated;
    select set_config('k144.${name}', coalesce(public.kontaktnummer_setzen(${argument}) ->> '${feld}', ''), true);
    reset role;
  `;
  // Den von GoTrue gespeicherten Besitznachweis für den eigenen Prüffall abbilden.
  // Die Transaktion verwirft alle Änderungen an Auth, Profil und Sperrliste.
  const bestaetigt = (argument) => `
    update auth.users set phone = public.nummer_vergleichsform(${argument}), phone_confirmed_at = now()
      where id = '${pruefId}';`;
  const ergebnis = await frage(`
    begin;
    ${schema}
    select set_config('request.jwt.claim.sub', '${pruefId}', true),
           set_config('request.jwt.claims', '{"sub":"${pruefId}","role":"authenticated"}', true);
    select set_config('k144.partner', phone, true) from public.profiles where id = '${partnerId}';
    select set_config('k144.alt', phone, true) from public.profiles where id = '${pruefId}';
    update auth.users set phone = null, phone_confirmed_at = null where id in ('${pruefId}', '${partnerId}');
    ${pruefAufruf('unbestaetigt', `'${nummer}'`, 'error')}
    ${pruefAufruf('umformatierung', "regexp_replace(current_setting('k144.alt'), '[[:space:]]', '', 'g')", 'ok')}
    ${bestaetigt("current_setting('k144.partner')")}
    ${pruefAufruf('doppelt', "current_setting('k144.partner')", 'error')}
    update public.konto_alter set status = 'wartet' where user_id = '${partnerId}';
    ${pruefAufruf('doppelt_wartend', "current_setting('k144.partner')", 'error')}
    insert into public.gesperrte_nummern(hash, bis) values(public.nummer_hash('${blockiert}'), now() + interval '1 day');
    ${bestaetigt(`'${blockiert}'`)}
    ${pruefAufruf('gesperrt', `'${blockiert}'`, 'error')}
    ${bestaetigt(`'${nummer}'`)}
    ${pruefAufruf('geschrieben', `'${nummer}'`, 'nummer')}
    do $probe$
    declare
      ergebnis jsonb := jsonb_build_object(
        'anonym gesperrt', not has_function_privilege('anon', 'public.kontaktnummer_setzen(text)', 'execute'),
        'ohne Besitznachweis abgelehnt', current_setting('k144.unbestaetigt') = 'Bestätige die neue Telefonnummer zuerst per SMS.',
        'gleiche Nummer darf anders formatiert werden', current_setting('k144.umformatierung') = 'true',
        'Dopplung einheitlich abgelehnt', current_setting('k144.doppelt') = 'Diese Nummer steht nicht zur Verfügung.'
          and current_setting('k144.doppelt') = current_setting('k144.doppelt_wartend'),
        'Sperrdatum bleibt sichtbar', current_setting('k144.gesperrt') ~ '^Diese Telefonnummer ist bis .+ gesperrt[.]$',
        'bestätigte Nummer gespeichert', current_setting('k144.geschrieben') = '${nummer}'
          and (select phone = '${nummer}' from public.profiles where id = '${pruefId}'),
        'Partnerprofil unverändert', (select phone = current_setting('k144.partner') from public.profiles where id = '${partnerId}')
      );
    begin
      raise exception 'K144_ERG:%', ergebnis;
    end $probe$;
    rollback;
  `, { erwarteterFehler: /K144_ERG:/ });
  const pruefungen = JSON.parse(ergebnis?.message.match(/K144_ERG:(\{[^\n]+\})/)?.[1] || 'null');
  assert.ok(pruefungen, 'Transaktionsprobe lieferte keine Ergebnisliste');
  const nachher = await frage(`select not exists (select 1 from public.profiles where id = '${pruefId}' and phone = '${nummer}') as verworfen`);
  pruefungen['Schreibvorgang verworfen'] = nachher?.[0]?.verworfen === true;
  for (const [name, ok] of Object.entries(pruefungen)) console.log(ok ? 'PASS' : 'FAIL', name);
  const werte = Object.values(pruefungen);
  console.log(`${werte.filter(Boolean).length}/${werte.length}`);
  if (!werte.every(Boolean)) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
