/**
 * Schema 187 (Chat-Einstellungen, die wirken) mit zwei eigenen Testkonten in
 * einem eigens angelegten Chat. Die Transaktion wird verworfen.
 *
 * Kern: Was a leert oder bei sich löscht, sieht b danach unverändert.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_187_chat_einstellungen.sql'), 'utf8');
let anzahl = 0;
const pruefe = (name, ausdruck) => {
  anzahl++;
  return `do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`;
};
const lehntAb = (name, befehl, code) => {
  anzahl++;
  return `do $p$ begin
    begin ${befehl}; exception when others then
      if sqlstate <> '${code}' then raise exception 'FEHLT: ${name} (%: %)', sqlstate, sqlerrm; end if;
      return;
    end;
    raise exception 'FEHLT: ${name}';
  end $p$;`;
};
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
  set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;

const chat = '18700000-0000-4000-8000-000000000001';
const zweit = '18700000-0000-4000-8000-000000000002';
const verlassen = '18700000-0000-4000-8000-000000000003';
const alt = (c) => `ms:messenger:g:${c}`;
const umzug = schema.slice(schema.indexOf('with alt as ('), schema.indexOf('-- ------------------------------------------------------ 7: Favoriten'));
const m = (n) => `18700000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;
const pfad = (n) => `messages/probe187-${n}.jpg`;
const url = (n) => `public.medien_adresse('${pfad(n)}')`;
const zahl = `(select count(*) from public.messages where chat_id = '${chat}')`;
const stumm = (konto) => `public.mitteilung_stumm('${konto}', '${a}', 'chat', '${chat}')`;
const nachricht = (n, von, wann, mitBild = false, inChat = chat) =>
  `insert into public.messages (id, chat_id, sender_id, text, media_url, media_type, created_at)
   values ('${m(n)}', '${inChat}', '${von}', 'Probe ${n}', ${mitBild ? url(n) : 'null'}, ${mitBild ? "'image'" : 'null'}, ${wann});`;

async function main() {
  const marker = 'Probe 187 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}', '${b}') and blocked_user_id in ('${a}', '${b}');
delete from public.mutes where user_id in ('${a}', '${b}') and muted_user_id in ('${a}', '${b}');
delete from public.user_settings where user_id = '${a}' and schluessel like 'nachrichtenFrist%';
delete from public.entsperrcode_versuche where user_id = '${a}';
insert into public.chats (id, name, is_group, bereich, created_by) values
  ('${chat}', 'Probe 187', true, 'messenger', '${a}'), ('${zweit}', 'Probe 187 B', true, 'messenger', '${b}');
insert into public.chat_members (chat_id, user_id) values
  ('${chat}', '${a}'), ('${chat}', '${b}'), ('${zweit}', '${a}'), ('${zweit}', '${b}')
  on conflict do nothing;
update public.chats set anfrage_zustand = 'offen', anfrage_von = null where id in ('${chat}', '${zweit}');
${nachricht(1, a, "date_trunc('year', now()) - interval '2 days'")}
${nachricht(2, b, "now() - interval '3 minutes'", true)}
${nachricht(3, a, "now() - interval '2 minutes'", true)}
${nachricht(4, b, "now() - interval '1 minute'")}

${pruefe('Neue Funktionen nicht für Anonyme', `not exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','intern')
   and p.proname in ('stumm_setzen','nachrichten_verbergen','chat_leeren','chat_speicher','chat_datenschutz_setzen','chat_code_pruefen','stumm_bis_abgleichen','datenschutz_hinweis_fest','abgelaufenes_medium_vormerken')
   and has_function_privilege('anon', p.oid, 'execute'))`)}
${pruefe('Löschaufträge nur für den Dienst', "not has_function_privilege('authenticated', 'public.medien_loeschauftraege_holen(integer)', 'execute') and has_function_privilege('service_role', 'public.medien_loeschauftraege_holen(integer)', 'execute')")}

${als(b)} ${pruefe('Stumm für 8 Stunden', `(public.stumm_setzen('chat', '${chat}', '8h') ->> 'bis')::timestamptz between now() + interval '7 hours 59 minutes' and now() + interval '8 hours 1 minute'`)}
${lehntAb('Erfundene Dauer', `perform public.stumm_setzen('chat', '${chat}', '9h')`, '22023')}
${chef} ${pruefe('Kein Hinweis für b', stumm(b))} ${pruefe('a bleibt laut', `not ${stumm(a)}`)}
update public.chat_members set stumm_bis = now() - interval '1 second' where chat_id = '${chat}' and user_id = '${b}';
${pruefe('Nach Ablauf wieder Hinweis', `(select is_muted from public.chat_members where chat_id = '${chat}' and user_id = '${b}') and not ${stumm(b)}`)}
${als(b)} select public.stumm_setzen('chat', '${chat}', '1w'); update public.chat_members set is_muted = false where chat_id = '${chat}' and user_id = '${b}';
${pruefe('Alter App-Stand schaltet laut: Ende weg', `(select stumm_bis is null and not is_muted from public.chat_members where chat_id = '${chat}' and user_id = '${b}')`)}
update public.chat_members set is_muted = true where chat_id = '${chat}' and user_id = '${b}';
${pruefe('Alter App-Stand schaltet stumm: ohne Ende', `(select stumm_bis is null and is_muted from public.chat_members where chat_id = '${chat}' and user_id = '${b}')`)}
${pruefe('Aus', `public.stumm_setzen('chat', '${chat}', 'aus') ->> 'stumm' = 'false'`)}
${chef} ${pruefe('Ablauf steht im Plan', "exists (select 1 from cron.job where jobname = 'all-media-stumm-ablauf')")}

${als(a)} ${pruefe('a sieht vier', `${zahl} = 4`)}
insert into public.message_stars (message_id, user_id) values ('${m(2)}', '${a}'), ('${m(1)}', '${a}');
${pruefe('Speicher nennt zwei Fotos', `(public.chat_speicher('${chat}') -> 'summen' -> 'fotos' ->> 'anzahl')::int = 2 and jsonb_array_length(public.chat_speicher('${chat}') -> 'dateien') = 2`)}
${pruefe('Speicher zählt Vorjahre', `(public.chat_speicher('${chat}', date_trunc('year', now())) ->> 'vorher')::int = 1`)}
${pruefe('Datei nur bei a löschen', `public.nachrichten_verbergen(array['${m(2)}','${m(3)}']::uuid[]) = 2`)}
${pruefe('Bei a weg, auch eigene', `${zahl} = 2 and not public.medium_sichtbar('${pfad(2)}')`)}
${pruefe('Stern weg', `not exists (select 1 from public.message_stars where message_id = '${m(2)}')`)}
${pruefe('Speicher bei a leer', `public.chat_speicher('${chat}') -> 'dateien' = '[]'::jsonb`)}
${lehntAb('Nicht direkt beschreibbar', `insert into public.nachrichten_verborgen (user_id, message_id) values ('${a}', '${m(4)}')`, '42501')}
${als(b)} ${pruefe('b sieht alles samt Datei', `${zahl} = 4 and public.medium_sichtbar('${pfad(2)}') and public.medium_sichtbar('${pfad(3)}')`)}
${pruefe('b sieht fremdes Verbergen nicht', 'not exists (select 1 from public.nachrichten_verborgen)')}

${als(a)} ${pruefe('Vorjahre leeren', `public.chat_leeren('${chat}', date_trunc('year', now())) = date_trunc('year', now())`)}
${pruefe('Stern aus dem Vorjahr weg', `not exists (select 1 from public.message_stars where message_id = '${m(1)}')`)}
${pruefe('Danach alles leeren', `public.chat_leeren('${chat}') > now() - interval '1 minute'`)}
${pruefe('Strich geht nicht zurück', `public.chat_leeren('${chat}', now() - interval '1 year') > now() - interval '1 minute'`)}
${als(b)} ${pruefe('b hat nach dem Leeren alles', `${zahl} = 4 and (select geleert_bis from public.chat_members where chat_id = '${chat}' and user_id = '${b}') is null`)}

${lehntAb('Datenschutz nicht direkt', `update public.chats set datenschutz = true where id = '${chat}'`, '42501')}
${pruefe('b schaltet ein', `public.chat_datenschutz_setzen('${chat}', true)`)}
${pruefe('Zweimal an, ein Hinweis', `public.chat_datenschutz_setzen('${chat}', true) and (select count(*) from public.messages where chat_id = '${chat}' and hinweis = 'datenschutz_an' and selbstloeschung_am is null) = 1`)}
delete from public.messages where chat_id = '${chat}' and hinweis = 'datenschutz_an';
${pruefe('Hinweis nicht löschbar', `exists (select 1 from public.messages where chat_id = '${chat}' and hinweis = 'datenschutz_an')`)}
${als(a)} ${pruefe('a sieht Stand und Hinweis', `(select datenschutz from public.chats where id = '${chat}') and exists (select 1 from public.messages where chat_id = '${chat}' and hinweis = 'datenschutz_an')`)}
${als(b)} ${lehntAb('Medium nicht in anderen Chat', `insert into public.messages (chat_id, sender_id, media_url, media_type, forwarded_from) values ('${zweit}', '${b}', ${url(3)}, 'image', '${a}')`, '42501')}
${als(a)} ${pruefe('a schaltet aus', `not public.chat_datenschutz_setzen('${chat}', false)`)}
${als(b)} insert into public.messages (chat_id, sender_id, media_url, media_type, forwarded_from) values ('${zweit}', '${b}', ${url(3)}, 'image', '${a}');
${pruefe('Ohne Datenschutz geht es', `exists (select 1 from public.messages where chat_id = '${zweit}' and media_url = ${url(3)})`)}

${chef} update public.chat_members set is_muted = false where user_id = '${a}' and chat_id in ('${chat}', '${zweit}');
insert into public.user_settings (user_id, schluessel, wert) values ('${a}', '${alt(chat)}', 'an'), ('${a}', '${alt(zweit)}', 'aus'), ('${a}', '${alt(verlassen)}', 'an'), ('${a}', 'ms:messenger:p:${b}', 'an')
  on conflict (user_id, schluessel) do update set wert = excluded.wert;
${umzug}
${pruefe('Alte Stummliste: „an“ zieht um, „aus“ nicht', `(select is_muted from public.chat_members where chat_id = '${chat}' and user_id = '${a}') and not (select is_muted from public.chat_members where chat_id = '${zweit}' and user_id = '${a}')`)}
${pruefe('Alte Gruppeneinträge weg, Kontakte bleiben', `not exists (select 1 from public.user_settings where user_id = '${a}' and schluessel like 'ms:%:g:%') and exists (select 1 from public.user_settings where user_id = '${a}' and schluessel = 'ms:messenger:p:${b}')`)}
${pruefe('Beim anderen Mitglied unverändert', `not coalesce((select is_muted from public.chat_members where chat_id = '${chat}' and user_id = '${b}'), false)`)}

${chef} delete from public.spendencodes where user_id = '${a}';
insert into public.entsperrcodes (user_id, code_hash) values ('${a}', extensions.crypt('geheim187', extensions.gen_salt('bf', 4)))
  on conflict (user_id) do update set code_hash = excluded.code_hash;
${als(a)} ${pruefe('Code nötig', "public.chat_code_pruefen() ->> 'grund' = 'code_noetig'")}
${pruefe('Richtig', "(public.chat_code_pruefen('geheim187') ->> 'ok')::boolean")}
${[1, 2, 3, 4, 5].map((i) => pruefe(`Falsch ${i}`, "public.chat_code_pruefen('falsch') ->> 'grund' = 'falsch'")).join('\n')}
${pruefe('Danach auch richtig gesperrt', "public.chat_code_pruefen('geheim187') ->> 'grund' = 'zu_viele_versuche'")}
update public.chat_members set is_locked = true where chat_id = '${chat}' and user_id = '${a}';
${pruefe('Mit Code sperren', `(select is_locked from public.chat_members where chat_id = '${chat}' and user_id = '${a}')`)}
${chef} delete from public.entsperrcodes where user_id = '${a}';
${als(a)} ${lehntAb('Ohne Code nicht sperren', `update public.chat_members set is_locked = true where chat_id = '${zweit}' and user_id = '${a}'`, '42501')}
${lehntAb('Neuer Code nur frisch angemeldet', `perform public.entsperrcode_setzen('neu187')`, '42501')}
${pruefe('Ohne Code', "public.chat_code_pruefen('x') ->> 'grund' = 'kein_code'")}

${chef} alter table public.messages disable trigger nachrichtenfrist;
update public.messages set selbstloeschung_am = now() - interval '1 second' where id in ('${m(2)}', '${m(3)}');
alter table public.messages enable trigger nachrichtenfrist;
${als(b)} ${pruefe('Abgelaufen: Nachricht und Datei weg', `not exists (select 1 from public.messages where id = '${m(2)}') and not public.medium_sichtbar('${pfad(2)}')`)}
${chef} delete from public.messages where id in ('${m(2)}', '${m(3)}', '${m(4)}');
${pruefe('Dateien vorgemerkt', `(select count(*) from public.medien_loeschauftraege where pfad like 'messages/probe187-%' and frist) = 2`)}
${pruefe('Nur die, auf die nichts mehr zeigt', `(select array_agg(h.pfad) from public.medien_loeschauftraege_holen(200) h where h.pfad like 'messages/probe187-%') = array['${pfad(2)}']`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message || '', new RegExp(marker));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 187), Transaktion verworfen.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
