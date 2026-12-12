#!/usr/bin/env node
// Schema und Prüfdatensätze werden durch die erwartete Ausnahme verworfen.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { frage } = require('./_aufraeumen');
const { konten } = require('./_kontenpool');

async function pruefen() {
  const { pruefId, partnerId } = konten();
  const chat = randomUUID();
  const community = randomUUID();
  const kanal = randomUUID();
  const kanalnachricht = randomUUID();
  const communityChat = randomUUID();
  const communityNachricht = randomUUID();
  const kanalOhneWahl = randomUUID();
  const nachricht = Array.from({ length: 5 }, () => randomUUID());
  const schema = readFileSync(join(__dirname, '../../SUPABASE_SCHEMA_163_nachrichtenfrist.sql'), 'utf8');
  const nachfolger = readFileSync(join(__dirname, '../../SUPABASE_SCHEMA_164_nachrichtenfrist_bereiche.sql'), 'utf8');
  const sql = `
begin;
${schema}
${nachfolger}
insert into public.chats(id, name, is_group, created_by)
  values ('${chat}', 'E16-9 Probe', true, '${pruefId}');
insert into public.chat_members(chat_id, user_id)
  values ('${chat}', '${pruefId}'), ('${chat}', '${partnerId}') on conflict do nothing;
delete from public.user_settings where user_id in ('${pruefId}', '${partnerId}')
  and schluessel = 'nachrichtenFrist';
insert into public.messages(id, chat_id, sender_id, text)
  values ('${nachricht[0]}', '${chat}', '${pruefId}', 'Vor der Zeitwahl');
insert into public.user_settings(user_id, schluessel, wert)
  values ('${pruefId}', 'nachrichtenFrist', 'Nach 7 Tagen');
insert into public.messages(id, chat_id, sender_id, text)
  values ('${nachricht[1]}', '${chat}', '${pruefId}', 'Konto sieben Tage');
insert into public.user_settings(user_id, schluessel, wert)
  values ('${pruefId}', 'nachrichtenFrist:${chat}', 'Aus');
insert into public.messages(id, chat_id, sender_id, text)
  values ('${nachricht[2]}', '${chat}', '${pruefId}', 'Chat ohne Frist');
update public.user_settings set wert = 'Nach 24 Stunden' where user_id = '${pruefId}'
  and schluessel = 'nachrichtenFrist:${chat}';
insert into public.messages(id, chat_id, sender_id, text)
  values ('${nachricht[3]}', '${chat}', '${pruefId}', 'Chat ein Tag'),
         ('${nachricht[4]}', '${chat}', '${partnerId}', 'Partner ohne Frist');
update public.messages set selbstloeschung_am = null where id = '${nachricht[3]}';
insert into public.communities(id, name, created_by)
  values ('${community}', 'E16-9 Probe', '${pruefId}');
insert into public.community_members(community_id, user_id)
  values ('${community}', '${pruefId}'), ('${community}', '${partnerId}') on conflict do nothing;
insert into public.community_channels(id, community_id, slug, name)
  values ('${kanal}', '${community}', 'e16-9-probe', 'Probe');
insert into public.chats(id, name, is_group, created_by, bereich)
  values ('${communityChat}', 'E16-9 Community-Chat', true, '${pruefId}', 'community');
insert into public.chat_members(chat_id, user_id)
  values ('${communityChat}', '${pruefId}') on conflict do nothing;
insert into public.messages(id, chat_id, sender_id, text)
  values ('${communityNachricht}', '${communityChat}', '${pruefId}', 'Kein Messenger-Standard im Community-Chat');
insert into public.community_channel_messages(id, channel_id, sender_id, text)
  values ('${kanalOhneWahl}', '${kanal}', '${pruefId}', 'Kein Messenger-Standard im Kanal');
insert into public.user_settings(user_id, schluessel, wert)
  values ('${pruefId}', 'kanalFrist:${kanal}', 'Nach 90 Tagen');
insert into public.community_channel_messages(id, channel_id, sender_id, text)
  values ('${kanalnachricht}', '${kanal}', '${pruefId}', 'Unterthema 90 Tage');

do $probe$
begin
  assert (select selbstloeschung_am is null from public.messages where id = '${nachricht[0]}'), 'Bestand';
  assert (select selbstloeschung_am = now() + interval '168 hours' from public.messages where id = '${nachricht[1]}'), 'Kontovorgabe';
  assert (select selbstloeschung_am is null from public.messages where id = '${nachricht[2]}'), 'Chat Aus';
  assert (select selbstloeschung_am = now() + interval '24 hours' from public.messages where id = '${nachricht[3]}'), 'Chat + Unveränderlichkeit';
  assert (select selbstloeschung_am is null from public.messages where id = '${nachricht[4]}'), 'Partner';
  assert (select selbstloeschung_am = now() + interval '2160 hours' from public.community_channel_messages where id = '${kanalnachricht}'), 'Unterthema';
  assert (select selbstloeschung_am is null from public.community_channel_messages where id = '${kanalOhneWahl}'), 'Keine Kanal-Vererbung';
  assert (select selbstloeschung_am is null from public.messages where id = '${communityNachricht}'), 'Keine Community-Chat-Vererbung';
  assert not has_function_privilege('authenticated', 'intern.nachrichtenfrist_setzen()', 'execute'), 'Kein direkter Funktionsaufruf';
end $probe$;
alter table public.messages disable trigger nachrichtenfrist;
update public.messages set selbstloeschung_am = now() - interval '1 second' where id = '${nachricht[3]}';
alter table public.messages enable trigger nachrichtenfrist;
select set_config('request.jwt.claims', '{"sub":"${partnerId}","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', '${partnerId}', true);
set local role authenticated;
do $probe$
begin
  assert exists (select 1 from public.community_channel_messages where id = '${kanalnachricht}'), 'Partner sieht Unterthema-Nachricht';
  assert exists (select 1 from public.messages where id = '${nachricht[4]}'), 'Empfänger hat Zugang zum Chat';
  assert exists (select 1 from public.messages where id = '${nachricht[1]}'), 'Empfänger sieht Nachricht bis Ablauf';
  assert not exists (select 1 from public.messages where id = '${nachricht[3]}'), 'Empfänger sieht abgelaufene Nachricht nicht';
  raise exception 'E16_9_PROBE_OK';
end $probe$;
`;
  const ergebnis = await frage(sql, { erwarteterFehler: /E16_9_PROBE_OK/ });
  assert.match(ergebnis?.message || '', /E16_9_PROBE_OK/);
  const rest = await frage(`select count(*)::int as anzahl from public.chats where id = '${chat}'`);
  assert.equal(rest[0]?.anzahl, 0);
  console.log('14/14 Schemas 163/164 · neue Fristen, Partner und Rücknahme der Prüftransaktion');
}

pruefen().catch((e) => { console.error(e.message); process.exitCode = 1; });
