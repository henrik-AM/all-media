/**
 * Schema 189 (Abstimmung, Ereignis, Standortanfrage im Chat). a und b sind
 * eigene Testkonten, c ein Beispielprofil als Fremder. Alles in einer
 * verworfenen Transaktion.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
// 197 ersetzt kanal_ereignis_aendern(); geprüft wird die Fassung, die gilt.
const schema = ['189_chatkarten', '197_sperren_und_rechte'].map((n) => fs.readFileSync(path.join(__dirname, `../../SUPABASE_SCHEMA_${n}.sql`), 'utf8')).join('\n');
let anzahl = 0;
const zaehl = (sql) => { anzahl++; return sql; };
const pruefe = (name, ausdruck) => zaehl(`do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
/** Der Befehl muss scheitern. */
const verboten = (name, befehl, code = null) => zaehl(`do $p$ declare ging boolean := false; begin
    begin ${befehl}; ging := true;
    exception when others then
      if sqlstate not in ('42501','55000','22023','23514') ${code ? `or sqlstate <> '${code}'` : ''} then raise exception 'FALSCHER FEHLER bei ${name}: % %', sqlstate, sqlerrm; end if;
    end;
    if ging then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
  set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;
const id = (n) => `18900000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const [chat, frage1, ereignis, nurText, chiffre, comm, kanal, kPoll, kEreignis, kText, gruppe, gPoll] = Array.from({ length: 12 }, (_, i) => id(i + 1));
const c = `(select id from public.profiles where demo order by id limit 1)`;
const stimme = (konto, n, wahl, k = false) => `perform public.chat_antwort_setzen('${konto}', '${n}', ${k}, '${wahl}'::integer[])`;
const tu = (befehl) => `do $t$ begin ${befehl}; end $t$;`;
const wahl = (konto, n) => `(select auswahl::text from public.chat_antworten where user_id = '${konto}' and coalesce(message_id, kanal_message_id) = '${n}')`;
const zustand = `(select r.zustand from public.location_requests r where r.chat_id = '${chat}' order by r.created_at desc, r.id desc limit 1)`;
const offen = `(select r.id from public.location_requests r where r.chat_id = '${chat}' and r.zustand = 'offen')`;
const karten = `(select count(*) from public.messages where chat_id = '${chat}' and hinweis = 'standortanfrage')`;
const nichts = `(select count(*) from public.notifications where user_id in ('${a}','${b}') and created_at >= now())`;
// now() steht in der Transaktion still: Anfragen von Hand älter machen, damit die Reihenfolge stimmt.
const altern = `update public.location_requests set created_at = created_at - interval '1 hour' where chat_id = '${chat}';`;
const still = `delete from public.notifications where user_id in ('${a}','${b}') and created_at >= now();`;
const kontakt = `insert into public.contacts (user_id, contact_id, status) values ('${a}','${b}','friend'), ('${b}','${a}','friend') on conflict (user_id, contact_id) do update set status = 'friend';`;
const stellen = (k) => `perform public.standortanfrage_stellen('${k}', '${chat}')`;

async function main() {
  const marker = 'Probe 189 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}');
delete from public.mutes where user_id in ('${a}','${b}');
delete from public.visibility_settings where user_id in ('${a}','${b}');
delete from public.visibility_exceptions where user_id in ('${a}','${b}');
delete from public.konto_alter where (user_id = '${a}' and eltern_id = '${b}') or (user_id = '${b}' and eltern_id = '${a}');
delete from public.chats ch where not ch.is_group
  and exists (select 1 from public.chat_members where chat_id = ch.id and user_id = '${a}')
  and exists (select 1 from public.chat_members where chat_id = ch.id and user_id = '${b}');
${kontakt}
insert into public.chats (id, name, is_group, created_by, bereich) values ('${chat}', 'Probe', false, '${a}', 'messenger'), ('${gruppe}', 'Probe G', true, '${a}', 'messenger');
insert into public.chat_members (chat_id, user_id) values ('${chat}','${a}'), ('${chat}','${b}'), ('${gruppe}','${a}'), ('${gruppe}','${b}') on conflict do nothing;
insert into public.messages (id, chat_id, sender_id, text) values
  ('${frage1}', '${chat}', '${a}', E'📊 Abstimmung: Probe?\\n• eins\\n• zwei'),
  ('${ereignis}', '${chat}', '${a}', E'📅 Ereignis: Probe'),
  ('${nurText}', '${chat}', '${a}', 'nur Text'),
  ('${gPoll}', '${gruppe}', '${a}', E'📊 Abstimmung: Gruppe?\\n• eins\\n• zwei');
insert into public.communities (id, name, created_by) values ('${comm}', 'Probe 189', '${a}');
insert into public.community_members (community_id, user_id) values ('${comm}','${a}'), ('${comm}','${b}') on conflict do nothing;
insert into public.community_channels (id, community_id, name, slug) values ('${kanal}', '${comm}', 'probe189', 'probe189');
insert into public.community_channel_messages (id, channel_id, sender_id, text) values
  ('${kPoll}', '${kanal}', '${a}', E'📊 Abstimmung: Kanal?\\n• eins\\n• zwei'),
  ('${kEreignis}', '${kanal}', '${a}', '📅 Ereignis: Kanal'), ('${kText}', '${kanal}', '${a}', 'Text');

-- Kontakt und Beitritt aus dem Aufbau melden sich selbst; ab hier darf nichts mehr kommen.
delete from public.notifications where user_id in ('${a}','${b}') and created_at >= now();

${pruefe('Anonym darf nichts Neues', `not exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname in ('public','intern')
  and p.proname in ('chat_antwort_setzen','kanal_ereignis_aendern','standortanfrage_stellen','standortanfrage_annehmen','standortanfrage_schliessen','standortanfrage_erlaubt','ist_chatkarte','chat_antworten_weg','chat_klingel_antwort','chat_klingel_standortanfrage')
  and has_function_privilege('anon', p.oid, 'execute')) and not has_table_privilege('anon','public.chat_antworten','select') and not has_table_privilege('anon','public.location_requests','select')`)}

-- Abstimmen
${als(b)}
${tu(stimme(b, frage1, '{1,0,1}'))}
${pruefe('b stimmt ab, sortiert und einmalig', `${wahl(b, frage1)} = '{0,1}'`)}
${tu(stimme(b, frage1, '{1}'))}
${pruefe('b ändert die Stimme', `${wahl(b, frage1)} = '{1}'`)}
${als(a)}
${pruefe('a sieht die Stimme von b', `${wahl(b, frage1)} = '{1}'`)}
${verboten('Für andere abstimmen', stimme(b, frage1, '{0}'))}
${verboten('Direkt schreiben', `insert into public.chat_antworten (message_id, user_id, auswahl) values ('${frage1}','${b}','{0}')`)}
${verboten('Direkt ändern', `update public.chat_antworten set auswahl = '{0}'`)}
${verboten('Direkt löschen', `delete from public.chat_antworten`)}
${verboten('Nummer außerhalb', stimme(a, frage1, '{12}'))}
${verboten('Antwort auf gewöhnlichen Text', stimme(a, nurText, '{0}'))}
${tu(stimme(a, ereignis, '{2}'))}
${tu(stimme(a, ereignis, '{}'))}
${pruefe('Leer nimmt zurück', `${wahl(a, ereignis)} is null`)}
${tu(stimme(a, gPoll, '{0}'))}
${chef}
select set_config('request.jwt.claim.sub', ${c}::text, true), set_config('request.jwt.claims', json_build_object('sub', ${c}, 'role', 'authenticated')::text, true);
create temp table fremd189 as select ${c} as id; grant select on fremd189 to authenticated;
set local role authenticated;
${pruefe('Fremde sehen keine Stimmen', `not exists (select 1 from public.chat_antworten where message_id in ('${frage1}','${gPoll}'))`)}
${verboten('Fremde stimmen nicht ab', `perform public.chat_antwort_setzen((select id from fremd189), '${frage1}', false, '{0}')`)}
${verboten('Fremde fragen keinen Standort an', `perform public.standortanfrage_stellen((select id from fremd189), '${chat}')`)}
${chef}
insert into public.nachrichten_verborgen (user_id, message_id) values ('${a}','${frage1}');
${als(a)}
${pruefe('Verborgene Nachricht: Stimmen weg', `not exists (select 1 from public.chat_antworten where message_id = '${frage1}')`)}
${chef}
delete from public.nachrichten_verborgen where message_id = '${frage1}';

-- Blockiert
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}','${b}','messenger');
${als(b)}
${verboten('Blockiert: keine Stimme', stimme(b, frage1, '{0}'))}
${verboten('Blockiert: keine Standortanfrage', stellen(b))}
${als(a)}
${verboten('Wer blockiert hat, fragt auch nicht', stellen(a))}
${chef}
${pruefe('Blockiert: keine Karte, keine Mitteilung', `${karten} = 0 and ${nichts} = 0`)}
update public.blocks set bereich = 'videos' where user_id = '${a}';
${als(b)}
${verboten('In Videos blockiert: keine Standortanfrage (Regel 186)', stellen(b))}
${chef}
delete from public.blocks where user_id = '${a}';

-- Eine Abstimmung bleibt, wie sie ist; ein Ereignis bleibt ein Ereignis
${als(a)}
${verboten('Abstimmung: Text bleibt fest', `update public.messages set text = E'📊 Abstimmung: Probe?\\n• zwei\\n• eins', edited_at = now() where id = '${frage1}'`)}
${verboten('Ereignis wird kein Text', `update public.messages set text = 'Unsinn', edited_at = now() where id = '${ereignis}'`)}
update public.messages set text = '📅 Ereignis: Später', edited_at = now() where id = '${ereignis}';
${pruefe('Ereignis lässt sich ändern', `(select text = '📅 Ereignis: Später' from public.messages where id = '${ereignis}')`)}
update public.messages set text = 'andere Worte', edited_at = now() where id = '${nurText}';
${pruefe('Gewöhnlicher Text weiter bearbeitbar', `(select text = 'andere Worte' from public.messages where id = '${nurText}')`)}

update public.messages set text = '📅 Abgesagt: Später', edited_at = now() where id = '${ereignis}';
${verboten('Absage bleibt Absage', `update public.messages set text = '📅 Ereignis: Später', edited_at = now() where id = '${ereignis}'`)}

-- Zurücknehmen der Nachricht
${als(a)}
update public.messages set deleted_at = now(), text = '' where id = '${frage1}';
${pruefe('Zurückgenommen: Stimmen gelöscht', `not exists (select 1 from public.chat_antworten where message_id = '${frage1}')`)}
${als(b)}
${verboten('Zurückgenommen: keine neue Stimme', stimme(b, frage1, '{0}'))}

-- Unterthema
${tu(stimme(b, kPoll, '{1}', true))}
${als(a)}
${pruefe('Unterthema: a sieht die Stimme', `${wahl(b, kPoll)} = '{1}'`)}
${verboten('Unterthema: Text ist keine Abstimmung', stimme(a, kText, '{0}', true))}
${tu(`perform public.kanal_ereignis_aendern('${a}', '${kEreignis}', '📅 Ereignis: Neu')`)}
${pruefe('Unterthema: Ereignis geändert und vermerkt', `(select text = '📅 Ereignis: Neu' and edited_at is not null from public.community_channel_messages where id = '${kEreignis}')`)}
${verboten('Unterthema: Ereignis bleibt Ereignis', `perform public.kanal_ereignis_aendern('${a}', '${kEreignis}', 'Unsinn')`)}
${verboten('Unterthema: Text bleibt fest', `perform public.kanal_ereignis_aendern('${a}', '${kText}', '📅 Ereignis: X')`)}
${verboten('Unterthema: Abstimmung bleibt fest', `perform public.kanal_ereignis_aendern('${a}', '${kPoll}', '📅 Ereignis: X')`)}
${verboten('Unterthema: edited_at nicht selbst setzen', `insert into public.community_channel_messages (channel_id, sender_id, text, edited_at) values ('${kanal}','${a}','x', now())`)}
insert into public.community_channel_messages (channel_id, sender_id, text) values ('${kanal}','${a}','geht weiter');
${als(b)}
${verboten('Unterthema: fremdes Ereignis', `perform public.kanal_ereignis_aendern('${b}', '${kEreignis}', '📅 Ereignis: X')`)}
${als(a)}
${tu(`perform public.kanal_ereignis_aendern('${a}', '${kEreignis}', '📅 Abgesagt: Neu', (select edited_at from public.community_channel_messages where id = '${kEreignis}'))`)}
${verboten('Unterthema: Abgesagtes bleibt abgesagt', `perform public.kanal_ereignis_aendern('${a}', '${kEreignis}', '📅 Ereignis: X')`)}

-- Standortanfrage
${als(b)}
${tu(stellen(b))}
${pruefe('Anfrage: Karte und offen', `${karten} = 1 and ${zustand} = 'offen' and (select sender_id = '${b}' and text = '' from public.messages where chat_id = '${chat}' and hinweis = 'standortanfrage')`)}
${verboten('Kein Stapeln', stellen(b), '55000')}
${verboten('Eigene Anfrage nicht selbst annehmen', `perform public.standortanfrage_annehmen('${b}', ${offen}, 15)`)}
${verboten('Zustand nicht direkt ändern', `update public.location_requests set zustand = 'angenommen'`)}
${verboten('Nicht direkt anlegen', `insert into public.location_requests (chat_id, sender_id, ziel_id) values ('${chat}','${b}','${a}')`)}
${verboten('Karte nicht zurücknehmen', `update public.messages set deleted_at = now() where chat_id = '${chat}' and hinweis = 'standortanfrage'`)}
delete from public.messages where chat_id = '${chat}' and hinweis = 'standortanfrage';
${pruefe('Karte lässt sich nicht löschen', `${karten} = 1`)}
${als(a)}
${pruefe('a sieht Karte und Anfrage', `${karten} = 1 and ${zustand} = 'offen'`)}
${verboten('Dauer nur 15, 60, 480', `perform public.standortanfrage_annehmen('${a}', ${offen}, 1440)`)}
${pruefe('Danach noch offen', `${zustand} = 'offen'`)}
${tu(`perform public.standortanfrage_annehmen('${a}', ${offen}, 60)`)}
${pruefe('Angenommen', `${zustand} = 'angenommen'`)}
${chef}
${pruefe('Freigabe von a für b läuft', `exists (select 1 from intern.live_standorte where chat_id = '${chat}' and eigner = '${a}' and empfaenger = '${b}' and bis > now() + interval '59 minutes')`)}
${als(b)}
${verboten('Beantwortete nicht zurücknehmen', `perform public.standortanfrage_schliessen('${b}', (select id from public.location_requests where chat_id = '${chat}'))`)}
${chef} ${altern}
${als(b)} ${tu(stellen(b))}
${als(a)} ${tu(`perform public.standortanfrage_schliessen('${a}', ${offen})`)}
${pruefe('Abgelehnt', `${zustand} = 'abgelehnt'`)}
${chef} ${altern}
${als(b)} ${tu(stellen(b))}
${tu(`perform public.standortanfrage_schliessen('${b}', ${offen})`)}
${pruefe('Zurückgenommen durch den Absender', `${zustand} = 'zurueckgenommen'`)}
${chef} ${altern}
${als(b)} ${tu(stellen(b))}
${chef} update public.location_requests set created_at = now() - interval '25 hours' where zustand = 'offen' and chat_id = '${chat}';
${als(a)}
${verboten('Abgelaufen: nicht mehr annehmen', `perform public.standortanfrage_annehmen('${a}', ${offen}, 15)`, '55000')}
${als(b)} ${tu(stellen(b))}
${pruefe('Nach Ablauf geht eine neue', `(select count(*) from public.location_requests where chat_id = '${chat}' and zustand = 'offen') = 1 and exists (select 1 from public.location_requests where chat_id = '${chat}' and zustand = 'abgelaufen')`)}
${chef}
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}','${a}','communitys');
${als(a)}
${verboten('Inzwischen blockiert: kein Annehmen', `perform public.standortanfrage_annehmen('${a}', ${offen}, 15)`)}
${chef} delete from public.blocks where user_id = '${b}'; ${altern}
delete from public.contacts where user_id = '${a}' and contact_id = '${b}';
${als(a)}
${verboten('Einseitiger Kontakt: kein Annehmen', `perform public.standortanfrage_annehmen('${a}', ${offen}, 15)`)}
${tu(`perform public.standortanfrage_schliessen('${a}', ${offen})`)}
${als(b)}
${verboten('Einseitiger Kontakt: keine Anfrage', stellen(b))}
${chef}
${pruefe('Bis hierher keine Mitteilung', `${nichts} = 0`)}
${kontakt} ${still}
insert into public.visibility_settings (user_id, bereich, stufe) values ('${a}','standort','niemand');
${als(b)}
${verboten('Standort „Niemand“: keine Anfrage', stellen(b))}
${chef} delete from public.visibility_settings where user_id = '${a}';
insert into public.konto_alter (user_id, eltern_id, status, geburtsdatum, mindestalter) values ('${a}', '${b}', 'frei', current_date - interval '14 years', 16)
  on conflict (user_id) do update set eltern_id = '${b}', status = 'frei', geburtsdatum = excluded.geburtsdatum, mindestalter = 16;
${als(b)}
${verboten('Eltern-Konto: keine Anfrage an das Kind', stellen(b))}
${chef} update public.konto_alter set eltern_id = null where user_id = '${a}';
${pruefe('Keine Zeile in den Mitteilungen', `${nichts} = 0`)}

-- Auskunft, Frist, Konto
${als(b)}
${pruefe('Auskunft enthält eigene Stimmen und Anfragen', `(select jsonb_array_length(d->'abstimmungen_und_zusagen') >= 1 and jsonb_array_length(d->'standortanfragen') >= 1 from (select public.meine_daten() d) x)`)}
${chef}
alter table public.messages disable trigger nachrichtenfrist;
update public.messages set selbstloeschung_am = now() - interval '1 second' where id = '${gPoll}';
alter table public.messages enable trigger nachrichtenfrist;
${als(b)}
${pruefe('Abgelaufene Nachricht: Stimmen unsichtbar', `not exists (select 1 from public.chat_antworten where message_id = '${gPoll}')`)}
${verboten('Abgelaufene Nachricht: keine Stimme', stimme(b, gPoll, '{0}'))}
${chef}
-- Kontolöschung, je in einer verworfenen Unter-Transaktion: b hat gefragt, a wurde gefragt
${[['Fragende', b, a], ['Gefragte', a, b]].map(([wer, weg, bleibt]) => zaehl(`do $w$ declare n int; m int; begin
    insert into public.chat_antworten (message_id, user_id, auswahl) values ('${ereignis}', '${weg}', '{0}') on conflict do nothing;
    select count(*) into n from public.location_requests where chat_id = '${chat}';
    perform public.konto_loeschen_ausfuehren('${weg}');
    select count(*) into m from public.messages where chat_id = '${chat}' and hinweis = 'standortanfrage';
    if n = 0 or m > 0 or exists (select 1 from public.profiles where id = '${weg}') or not exists (select 1 from public.profiles where id = '${bleibt}')
       or exists (select 1 from public.location_requests where chat_id = '${chat}') or exists (select 1 from public.chat_antworten where user_id = '${weg}') then
      raise exception 'FEHLT: ${wer} löscht das Konto (Anfragen vorher %, Karten danach %)', n, m;
    end if;
    raise exception 'ZURUECK';
  exception when others then if sqlerrm <> 'ZURUECK' then raise; end if; end $w$;`)).join('\n')}

-- Blockierte in Gruppe und Unterthema: Die Markierung in einer Karte meldet nicht mehr als in einer gewöhnlichen Nachricht
delete from public.blocks where user_id in ('${a}','${b}');
insert into public.blocks (user_id, blocked_user_id, bereich) select '${a}','${b}', unnest(array['messenger','videos','communitys']);
${still}
${als(b)}
insert into public.messages (chat_id, sender_id, text) values ('${gruppe}', '${b}', E'📊 Abstimmung: Kommt ' || (select handle from public.profiles where id = '${a}') || E'?\\n• ja\\n• nein');
insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${id(20)}', '${kanal}', '${b}', E'📅 Ereignis: Probe');
${tu(`perform public.kanal_ereignis_aendern('${b}', '${id(20)}', '📅 Ereignis: Mit ' || (select handle from public.profiles where id = '${a}'))`)}
${chef}
${pruefe('Blockierte markieren in Karten: keine Mitteilung', `${nichts} = 0`)}
delete from public.blocks where user_id = '${a}';
${als(b)}
insert into public.messages (chat_id, sender_id, text) values ('${gruppe}', '${b}', E'📊 Abstimmung: Kommt ' || (select handle from public.profiles where id = '${a}') || E'?\\n• ja\\n• nein');
insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${id(21)}', '${kanal}', '${b}', E'📅 Ereignis: Probe');
${tu(`perform public.kanal_ereignis_aendern('${b}', '${id(21)}', '📅 Ereignis: Mit ' || (select handle from public.profiles where id = '${a}'))`)}
${chef}
${pruefe('Gegenprobe ohne Blockierung: die Markierung meldet sich', `${nichts} >= 1 and (select count(*) from public.markierungen where markiert_id = '${a}' and created_at >= now()) = 2`)}
${still}
${als(b)} ${tu(`perform public.zuruecksetzen('${b}')`)} ${chef}
${pruefe('Zurücksetzen nimmt Karte und Anfrage mit', `${karten} = 0 and not exists (select 1 from public.location_requests where chat_id = '${chat}')`)}
delete from public.messages where chat_id = '${chat}' or id = '${gPoll}';
${pruefe('Gelöschte Nachricht nimmt Stimmen und Anfragen mit', `not exists (select 1 from public.chat_antworten where message_id = '${gPoll}') and not exists (select 1 from public.location_requests where chat_id = '${chat}')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message ?? JSON.stringify(ergebnis), new RegExp(marker));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 189, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
