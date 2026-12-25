/**
 * Schema 188 (Storys: Like als Hinweis, Beispielstorys, wer hat geliked).
 * a und b sind eigene Testkonten; Beispielprofile dienen als Fremde. Ein
 * „normales Konto“ entsteht, indem ist_testkonto() in der Probe b ausschließt.
 * Die Transaktion wird verworfen.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_188_storys.sql'), 'utf8');
let anzahl = 0;
const pruefe = (name, ausdruck) => {
  anzahl++;
  return `do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`;
};
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
  set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;
const id = (n) => `18800000-0000-4000-8000-00000000000${n}`;
const [chat, sNur, sBeide, sKurz, sHigh, sSammlung] = [1, 2, 3, 4, 5, 6].map(id);
const demo = `(select id from public.profiles where demo order by id limit 1)`;
const hinweise = (s) => `(select count(*) from public.messages where reply_to_story = '${s}' and hinweis = 'story_like')`;
const glocke = (s) => `(select count(*) from public.notifications where user_id = '${a}' and art = 'like' and target_type = 'story' and target_id = '${s}')`;
const like = (s) => `insert into public.story_likes (story_id, user_id) values ('${s}', '${b}');`;
const weg = (s) => `delete from public.story_likes where story_id = '${s}' and user_id = '${b}';`;
const kontakt = `insert into public.contacts (user_id, contact_id, status) values ('${a}','${b}','friend'), ('${b}','${a}','friend') on conflict (user_id, contact_id) do update set status = 'friend';`;

async function main() {
  const marker = 'Probe 188 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}');
delete from public.mutes where user_id in ('${a}','${b}');
delete from public.user_settings where user_id in ('${a}','${b}') and schluessel like 'ms:%';
delete from public.visibility_settings where user_id in ('${a}','${b}');
delete from public.visibility_exceptions where user_id in ('${a}','${b}');
delete from public.chats c where not c.is_group
  and exists (select 1 from public.chat_members where chat_id = c.id and user_id = '${a}')
  and exists (select 1 from public.chat_members where chat_id = c.id and user_id = '${b}');
${kontakt}
insert into public.stories (id, user_id, caption, in_videos, in_messenger, expires_at) values
  ('${sNur}', '${a}', 'Probe 188 M', false, true, now() + interval '1 day'),
  ('${sBeide}', '${a}', 'Probe 188 V', true, true, now() + interval '1 day'),
  ('${sKurz}', '${a}', 'Probe 188 kurz', true, true, now() - interval '1 second'),
  ('${sHigh}', '${a}', 'Probe 188 H', true, true, now() + interval '10 years');
update public.stories set demo = true where id = '${sHigh}';

${pruefe('Anonym darf nichts Neues', `not exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','intern')
  and p.proname in ('mitteilung_bei_storylike','mitteilung_weg_bei_storylike','story_kein_beispiel','in_leiste') and has_function_privilege('anon', p.oid, 'execute'))`)}

${als(b)} ${pruefe('Abgelaufene Story ist weg', `not exists (select 1 from public.stories where id = '${sKurz}') and exists (select 1 from public.stories where id = '${sNur}')`)}
${like(sNur)}
${chef} ${pruefe('Like legt Chat und einen Hinweis an', `${hinweise(sNur)} = 1 and (select text = '' and krypto = 0 and sender_id = '${b}' from public.messages where reply_to_story = '${sNur}' and hinweis = 'story_like')`)}
${pruefe('Keine doppelte Mitteilung', `${glocke(sNur)} = 0`)}
${als(a)} ${pruefe('a sieht Hinweis und wer geliked hat', `${hinweise(sNur)} = 1 and exists (select 1 from public.story_likes where story_id = '${sNur}' and user_id = '${b}')`)}
${als(b)} ${weg(sNur)}
${chef} ${pruefe('Zurückgenommen: Hinweis weg', `${hinweise(sNur)} = 0`)}
${als(b)} ${like(sNur)} ${weg(sNur)} ${like(sNur)}
${chef} ${pruefe('Wieder geliked: genau einer', `${hinweise(sNur)} = 1`)}
${als(b)} insert into public.messages (chat_id, sender_id, text, reply_to_story, hinweis)
  select chat_id, '${b}', '❤️', '${sNur}', 'story_like' from public.messages where reply_to_story = '${sNur}' limit 1;
${pruefe('Getipptes Herz bleibt Nachricht, Hinweis nicht fälschbar', `${hinweise(sNur)} = 1 and exists (select 1 from public.messages where reply_to_story = '${sNur}' and text = '❤️' and hinweis is null)`)}
${weg(sNur)} ${pruefe('Getipptes Herz überlebt das Zurücknehmen', `exists (select 1 from public.messages where reply_to_story = '${sNur}' and text = '❤️')`)}

${chef} insert into public.story_likes (story_id, user_id) values ('${sBeide}', ${demo});
${als(b)} ${pruefe('Fremde Likes bleiben b verborgen', `not exists (select 1 from public.story_likes where story_id = '${sBeide}')`)}
${als(a)} ${pruefe('Der Besitzer sieht sie', `exists (select 1 from public.story_likes where story_id = '${sBeide}')`)}
${chef} delete from public.story_likes where story_id = '${sBeide}'; delete from public.notifications where target_id = '${sBeide}';

update public.chats set anfrage_zustand = 'wartet', anfrage_von = '${a}' where id = public.zweierchat('${a}','${b}','messenger');
${als(b)} ${like(sBeide)}
${chef} ${pruefe('Offene Anfrage: nicht angenommen, Mitteilung statt Chat', `(select anfrage_zustand from public.chats where id = public.zweierchat('${a}','${b}','messenger')) = 'wartet' and ${hinweise(sBeide)} = 0 and ${glocke(sBeide)} = 1`)}
${als(b)} ${weg(sBeide)} ${chef} ${pruefe('Mitteilung geht mit', `${glocke(sBeide)} = 0`)}
update public.chats set anfrage_zustand = 'offen', anfrage_von = null where id = public.zweierchat('${a}','${b}','messenger');

insert into public.visibility_settings (user_id, bereich, stufe) values ('${a}', 'dm', 'niemand') on conflict (user_id, bereich) do update set stufe = 'niemand';
${als(b)} ${like(sBeide)}
${chef} ${pruefe('Nachrichten aus: Mitteilung, kein Chat', `${hinweise(sBeide)} = 0 and ${glocke(sBeide)} = 1`)}
${als(b)} ${weg(sBeide)} ${chef} delete from public.visibility_settings where user_id = '${a}';

delete from public.contacts where (user_id, contact_id) in (('${a}','${b}'), ('${b}','${a}'));
${als(b)} ${like(sBeide)}
${chef} ${pruefe('Kein Kontakt: Mitteilung in Videos, kein Chat', `${hinweise(sBeide)} = 0 and ${glocke(sBeide)} = 1 and (select bereich from public.notifications where target_id = '${sBeide}') = 'videos'`)}
${als(b)} ${weg(sBeide)} ${chef} insert into public.mutes (user_id, muted_user_id) values ('${a}','${b}');
${als(b)} ${like(sBeide)} ${chef} ${pruefe('Stummgeschaltet: keine Mitteilung', `${glocke(sBeide)} = 0`)}
${als(b)} ${weg(sBeide)} ${chef} delete from public.mutes where user_id = '${a}'; ${kontakt}

${als(b)} ${like(sBeide)} ${chef} ${pruefe('Story in Videos und Kontakt: Chat', `${hinweise(sBeide)} = 1 and ${glocke(sBeide)} = 0`)}
${als(b)} ${weg(sBeide)} ${chef} insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}','${b}','messenger');
${als(b)} ${like(sBeide)} ${chef} ${pruefe('Im Messenger blockiert: kein Hinweis im Chat', `${hinweise(sBeide)} = 0`)}
-- Reine Messenger-Story, b darin markiert und dann im Messenger blockiert: auch über die Markierung nichts.
${chef} insert into public.story_tags (story_id, user_id) values ('${sNur}', '${b}') on conflict do nothing;
delete from public.messages where reply_to_story = '${sNur}'; delete from public.notifications where target_id = '${sNur}';
${als(b)} do $p$ begin ${like(sNur)} exception when insufficient_privilege then null; end $p$;
${chef} ${pruefe('Im Messenger blockiert, aber markiert: weder Chat noch Mitteilung', `${hinweise(sNur)} = 0 and ${glocke(sNur)} = 0`)}
delete from public.story_likes where story_id = '${sNur}'; delete from public.blocks where user_id = '${a}'; delete from public.contacts where (user_id, contact_id) in (('${a}','${b}'), ('${b}','${a}'));
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}','${b}','videos');
${als(b)} do $p$ begin ${like(sNur)} exception when insufficient_privilege then null; end $p$;
${chef} ${pruefe('In Videos blockiert, aber markiert: keine Mitteilung', `${glocke(sNur)} = 0`)}
delete from public.story_likes where story_id = '${sNur}'; delete from public.blocks where user_id = '${a}';
${als(b)} ${like(sNur)} ${chef} ${pruefe('Gegenprobe markiert ohne Blockierung: Mitteilung in Videos', `${glocke(sNur)} = 1 and (select bereich from public.notifications where target_id = '${sNur}') = 'videos'`)}
delete from public.story_likes where story_id = '${sNur}'; delete from public.story_tags where story_id = '${sNur}';
${als(b)} ${weg(sBeide)} ${chef} delete from public.blocks where user_id = '${a}'; ${kontakt}
${als(b)} ${like(sBeide)} ${chef} ${pruefe('Danach wieder im Chat', `${hinweise(sBeide)} = 1`)}
delete from public.stories where id = '${sBeide}';
${pruefe('Story gelöscht: kein leerer Hinweis bleibt', `not exists (select 1 from public.messages where hinweis = 'story_like' and reply_to_story is null)`)}

insert into public.sammlungen (id, user_id, art, name) values ('${sSammlung}', '${a}', 'highlight', 'Probe 188');
${als(b)} ${pruefe('Testkonto sieht Beispielstorys', `exists (select 1 from public.stories s join public.profiles p on p.id = s.user_id where p.demo) and (select public.in_leiste(s) from public.stories s where id = '${sHigh}')`)}
${chef} create or replace function public.ist_testkonto(k uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$ select k = '${a}' $f$;
${als(b)} ${pruefe('Normales Konto sieht keine Beispielstory', `not exists (select 1 from public.stories s join public.profiles p on p.id = s.user_id where p.demo) and not exists (select 1 from public.stories where id = '${sHigh}')`)}
${pruefe('Echte Storys sieht es weiter', `(select public.in_leiste(s) from public.stories s where id = '${sNur}')`)}
${chef} insert into public.sammlung_inhalte (sammlung_id, story_id) values ('${sSammlung}', '${sHigh}');
${als(b)} ${pruefe('Highlight bleibt, aber nicht in der Leiste', `(select not public.in_leiste(s) from public.stories s where id = '${sHigh}')`)}
${als(a)} ${pruefe('Eigene Beispielstory bleibt', `(select public.in_leiste(s) from public.stories s where id = '${sHigh}')`)}
reset role; do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message || '', new RegExp(marker));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 188), Transaktion verworfen.`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
