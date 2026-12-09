/** Schema 157 gegen zwei eigene Konten prüfen. Die Transaktion wird verworfen. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const chat = '15715715-0000-4000-8000-000000000001';
const gruppe = '15715715-0000-4000-8000-000000000002';
const id = "current_setting('probe.freigabe')::uuid";
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_157_live_standort.sql'), 'utf8');
let anzahl = 0;
const pruefe = (name, ausdruck) => {
  anzahl++;
  return `do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception '${name}'; end if;
  end $p$;`;
};
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  set local role authenticated;`;

async function main() {
  const marker = 'Probe 157 vollständig';
  const neueFreigabe = `select set_config('probe.freigabe', public.live_standort_start('${chat}', '${b}', 15)::text, true);`;
  const sql = `begin;
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then
    raise exception 'Keine Testkonten';
  end if;
end $$;
insert into public.chats (id, name, created_by, bereich, is_group)
  values ('${chat}', 'Probe 157', '${a}', 'messenger', false),
         ('${gruppe}', 'Probe 157 Gruppe', '${a}', 'messenger', true);
insert into public.chat_members (chat_id, user_id)
  values ('${chat}', '${a}'), ('${chat}', '${b}'), ('${gruppe}', '${a}'), ('${gruppe}', '${b}');
insert into public.contacts (user_id, contact_id, status)
  values ('${a}', '${b}', 'friend')
  on conflict (user_id, contact_id) do update set status = excluded.status;
delete from public.blocks where user_id in ('${a}', '${b}') and blocked_user_id in ('${a}', '${b}');
insert into public.visibility_settings (user_id, bereich, stufe) values ('${a}', 'standort', 'alle')
  on conflict (user_id, bereich) do update set stufe = excluded.stufe;
${pruefe('Anonyme Leserechte', "not has_function_privilege('anon', 'public.live_standort_lesen(uuid)', 'execute')")}
${pruefe('Direkter Tabellenzugriff', "not has_table_privilege('authenticated', 'intern.live_standorte', 'select,insert,update,delete')")}
${pruefe('Gruppe abgewiesen', `not intern.live_standort_erlaubt('${gruppe}', '${a}', '${b}')`)}
${als(a)}
select set_config('probe.freigabe', public.live_standort_start('${chat}', '${b}', 15)::text, true);
${pruefe('Erste Position', `public.live_standort_schreiben(${id}, 50.1, 8.6)`)}
${als(b)}
${pruefe('Empfänger liest erste Position', `(select lat from public.live_standort_lesen('${chat}')) = 50.1`)}
${pruefe('Empfänger kann nicht schreiben', `not public.live_standort_schreiben(${id}, 51.1, 8.7)`)}
${pruefe('Empfänger kann fremde Freigabe nicht löschen', `not public.live_standort_beenden(${id})`)}
${als(a)}
${pruefe('Sender aktualisiert Position', `public.live_standort_schreiben(${id}, 50.2, 8.7)`)}
${als(b)}
${pruefe('Empfänger liest neue Position', `(select lat from public.live_standort_lesen('${chat}')) = 50.2`)}
reset role;
update public.visibility_settings set stufe = 'niemand' where user_id = '${a}' and bereich = 'standort';
${als(b)}
${pruefe('Sichtbarkeit Niemand wirkt sofort', `not exists (select from public.live_standort_lesen('${chat}'))`)}
reset role;
update public.visibility_settings set stufe = 'alle' where user_id = '${a}' and bereich = 'standort';
${als(a)}
${pruefe('Eigene Freigabe beenden', `public.live_standort_beenden(${id})`)}
${pruefe('Nachlaufende Position abgewiesen', `not public.live_standort_schreiben(${id}, 50.3, 8.8)`)}
${als(b)}
${pruefe('Nach Stopp keine Position', `not exists (select from public.live_standort_lesen('${chat}'))`)}
${als(a)}
${neueFreigabe}
${pruefe('Neue Freigabe schreibt wieder', `public.live_standort_schreiben(${id}, 50.4, 8.9)`)}
reset role;
update intern.live_standorte set aktiv_bis = now() - interval '1 second' where id = ${id};
${als(b)}
${pruefe('Nach Verbindungsfrist keine Position', `not exists (select from public.live_standort_lesen('${chat}'))`)}
${als(a)}
${pruefe('Abgelaufene Verbindung lässt sich nicht verlängern', `not public.live_standort_schreiben(${id}, 50.5, 9.0)`)}
${neueFreigabe}
${pruefe('Dritte Freigabe schreibt', `public.live_standort_schreiben(${id}, 50.6, 9.1)`)}
reset role;
update intern.live_standorte set bis = now() - interval '1 second' where id = ${id};
${als(b)}
${pruefe('Nach gewählter Laufzeit keine Position', `not exists (select from public.live_standort_lesen('${chat}'))`)}
${als(a)}
${pruefe('Abgelaufene Laufzeit lässt sich nicht verlängern', `not public.live_standort_schreiben(${id}, 50.7, 9.2)`)}
reset role;
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}', '${a}', 'messenger');
${pruefe('Blockierter Kontakt abgewiesen', `not intern.live_standort_erlaubt('${chat}', '${a}', '${b}')`)}
delete from public.blocks where user_id = '${b}' and blocked_user_id = '${a}' and bereich = 'messenger';
delete from public.contacts where user_id in ('${a}', '${b}') and contact_id in ('${a}', '${b}');
${pruefe('Kontakt ohne Freundschaft abgewiesen', `not intern.live_standort_erlaubt('${chat}', '${a}', '${b}')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message || '', new RegExp(marker));
  const reste = await frage(`select count(*)::int as anzahl from public.chats where id in ('${chat}', '${gruppe}')`);
  assert.equal(reste[0]?.anzahl, 0);
  console.log(`Schema 157: ${anzahl + 1}/${anzahl + 1} Prüfungen einschließlich Restbestand 0; Transaktion verworfen.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
