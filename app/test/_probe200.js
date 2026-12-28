/**
 * Schema 200 (OF Allein 23): Reagieren, Bearbeiten und Zurücknehmen im Unterthema.
 * Zwei eigene Testkonten, alles in einer verworfenen Transaktion. Schema 193 bis 199
 * müssen eingespielt sein.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
// SCHEMA200: andere Fassung für Rot-Belege; WEITER=1 nennt dann alle Fehler statt nur des ersten.
const schema = fs.readFileSync(process.env.SCHEMA200 || path.join(__dirname, '../../SUPABASE_SCHEMA_200_unterthemen_nachrichten.sql'), 'utf8');
// Der CHECK-Block, so wie er in 184 steht.
const CHECK184 = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_184_stream_spendenstand.sql'), 'utf8').match(/alter table public\.community_channel_messages drop[\s\S]*?\n\)(?=;)/)[0];
let anzahl = 0;
const WEITER = process.env.WEITER === '1';
const pruefe = (name, ausdruck) => { anzahl++; return WEITER
  ? `do $p$ declare w boolean := false; begin begin w := coalesce((${ausdruck}), false); exception when others then w := false; end; if not w then perform set_config('p200.fehlt', concat(current_setting('p200.fehlt', true), E'\\n- ', $n$${name}$n$), true); end if; end $p$;\n` : `do $p$ begin if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: %', $n$${name}$n$; end if; end $p$;\n`; };
const verboten = (name, befehl, code, satz) => { anzahl++; return `do $p$ declare c text := 'kein Fehler'; s text := ''; begin
  begin ${befehl}; raise exception 'ging durch' using errcode = 'PX200'; exception when others then c := sqlstate; s := sqlerrm; end;
  if c <> '${code}' ${satz ? `or s <> $s$${satz}$s$` : ''} then raise exception 'FEHLT: % (% %)', $n$${name}$n$, c, s; end if; end $p$;\n`; };
const trifft = (name, befehl, zahl) => { anzahl++; return `do $p$ declare n int; begin ${befehl}; get diagnostics n = row_count; if n <> ${zahl} then raise exception 'FEHLT: % (% Zeilen)', $n$${name}$n$, n; end if; end $p$;\n`; };
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;
const u = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [COMM, KANAL, GEHEIM, VON_B, VON_A, FOTO, POLL, TERMIN, ANRUF, FREMD, NIE, ALT, KARTE, ANTWORT, ORT, GIF] = Array.from({ length: 16 }, (_, i) => u(i + 1));
const BILD2 = `public.medien_adresse('messages/${a}-200g.jpg')`;
const BILD = `public.medien_adresse('messages/${a}-200.jpg')`;

const reagiere = (id, wer = a, e = '👍') => `insert into public.kanalnachricht_reaktionen (message_id, user_id, emoji) values ('${id}','${wer}','${e}')`;
const aendern = (id, text, wer = a) => `perform public.kanal_nachricht_aendern('${wer}','${id}',$t$${text}$t$)`;
const zurueck = (id, wer = a) => `perform public.kanal_nachricht_zuruecknehmen('${wer}','${id}')`;
const zeile = (id, was) => `exists (select 1 from public.community_channel_messages m where m.id = '${id}' and ${was})`;
const melden = (id) => `public.inhalt_melden('kanal_nachricht','${id}','mobbing','Probe 200: bitte ansehen',true,'{}'::jsonb)`;
const auftrag = (was) => `exists (select 1 from public.medien_loeschauftraege a where public.medien_adresse(a.pfad) = ${BILD} and ${was})`;
/** Gibt medien_loeschauftraege_holen() die Datei heraus, nachdem `davor` geschah? Läuft in einem Unterblock, der zurückrollt. */
const geholt = (davor, adresse = BILD) => `pg_temp.geholt200($d$${davor}$d$, ${adresse})`;
const OHNE_MELDUNG = `delete from public.reports where target_id = '${FOTO}'`; // nur im Unterblock
const GEHOLT = `create function pg_temp.geholt200(davor text, adresse text) returns boolean language plpgsql as $f$ declare r boolean; begin
  begin
    if davor <> '' then execute davor; end if;
    update public.medien_loeschauftraege set versuche = -1, zuletzt = null where public.medien_adresse(pfad) = adresse;
    select exists (select 1 from public.medien_loeschauftraege_holen(200) h where public.medien_adresse(h.pfad) = adresse) into r;
    raise exception 'zurück' using errcode = 'PX201';
  exception when sqlstate 'PX201' then null; end;
  return r; end $f$;\n`;
let fremder; // viertes Testkonto: kein Mitglied, Gründer einer anderen Community
let mod; // drittes Testkonto, nur in dieser verworfenen Transaktion Moderator
const klingelt = (art) => `exists (select 1 from realtime.messages r where r.topic = 'kanal:${KANAL}' and r.payload::text like '%${art}%')`;
const NICHT_AENDERN = 'Diese Nachricht lässt sich nicht ändern.', NICHT_ZURUECK = 'Diese Nachricht lässt sich nicht zurücknehmen.';
// In dieser Transaktion entstanden, vom ersten an das zweite Konto.
const MITTEILUNG = ` and exists (select 1 from public.notifications n where n.user_id = '${b}' and n.actor_id = '${a}' and n.created_at >= now() and n.art = 'mention')`;
const sperre = (konto) => `insert into public.profile_bans (user_id, bereich, grund) values ('${konto}','alles','Probe 200');\n`;

async function main() {
  const marker = 'Probe 200 vollständig';
  mod = (await frage(`select id from public.profiles where public.ist_testkonto(id) and id not in ('${a}','${b}') order by id limit 1`))[0].id;
  fremder = (await frage(`select id from public.profiles where public.ist_testkonto(id) and id not in ('${a}','${b}','${mod}') order by id limit 1`))[0].id;
  const sql = `begin;
${schema}
${schema}
do $$ begin if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if; end $$;
delete from public.blocks where user_id in ('${a}','${b}');
${GEHOLT}delete from public.profile_bans where user_id in ('${a}','${b}');
insert into public.communities (id, name, visibility, created_by) values ('${COMM}','Probe 200','public','${b}');
insert into public.community_members (community_id, user_id) values ('${COMM}','${a}'), ('${COMM}','${b}') on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name, erstellt_von) values ('${KANAL}','${COMM}','p200','p200','${b}'), ('${GEHEIM}','${COMM}','p200g','p200g','${b}');
update public.community_channels set privat = true where id = '${GEHEIM}';
insert into public.places (id, name) values ('${ORT}','P200');
insert into public.community_channel_messages (id, channel_id, sender_id, text, media_url, media_type, place_id, contact_user_id) values
  ('${VON_B}','${KANAL}','${b}','von B',null,null,null,null), ('${VON_A}','${KANAL}','${a}','von A',null,null,null,null),
  ('${FOTO}','${KANAL}','${a}','Foto',${BILD},'image',null,null), ('${KARTE}','${KANAL}','${a}','',null,null,'${ORT}','${b}'),
  ('${GIF}','${KANAL}','${a}','x',null,'gif',null,null),
  ('${POLL}','${KANAL}','${a}',E'📊 Abstimmung: Wo?\\nHier\\nDort',null,null,null,null), ('${TERMIN}','${KANAL}','${a}','📅 Ereignis: Essen',null,null,null,null),
  ('${FREMD}','${GEHEIM}','${b}','geheim',null,null,null,null), ('${ALT}','${KANAL}','${a}','alt',null,null,null,null);
insert into public.community_channel_messages (id, channel_id, sender_id, text, reply_to) values ('${ANTWORT}','${KANAL}','${b}','Antwort','${VON_A}');
insert into public.community_channel_messages (id, channel_id, sender_id, text, anruf_art, anruf_status) values ('${ANRUF}','${KANAL}','${a}','','audio','verpasst');
delete from realtime.messages where topic = 'kanal:${KANAL}';
`
  // ---------------------------------------------------------- Reaktion
  + als(a) + pruefe('Aufbau: offenes Unterthema lesbar, privates nicht', `${zeile(VON_B, 'true')} and not ${zeile(FREMD, 'true')}`)
  + trifft('Reaktion an fremder Nachricht', reagiere(VON_B), 1)
  + verboten('Zweite Reaktion derselben Person', reagiere(VON_B, a, '😂'), '23505')
  + trifft('Reaktion wechseln', `update public.kanalnachricht_reaktionen set emoji = '😂' where message_id = '${VON_B}' and user_id = '${a}'`, 1)
  + verboten('Reaktion nicht auf andere Nachricht umhängen', `update public.kanalnachricht_reaktionen set message_id = '${VON_A}'`, '42501')
  + verboten('Nur die sechs aus dem Menü', reagiere(VON_A, a, '<b>'), '23514')
  + verboten('Reaktion für ein anderes Konto', reagiere(VON_A, b), '42501')
  + verboten('Unlesbare Nachricht', reagiere(FREMD), '42501') + verboten('Unbekannte Nachricht klingt gleich', reagiere(NIE), '42501')
  + chef + pruefe('Reaktion klingelt im Unterthema', klingelt(WEITER ? '' : 'update')) + `insert into public.kanalnachricht_reaktionen (message_id, user_id, emoji) values ('${FREMD}','${b}','👍');\n`
  + als(b) + pruefe('Das andere Konto sieht die Reaktion', `exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${VON_B}' and user_id = '${a}' and emoji = '😂')`)
  + trifft('Fremde Reaktion nicht ändern', `update public.kanalnachricht_reaktionen set emoji = '👍' where user_id = '${a}'`, 0)
  + trifft('Fremde Reaktion nicht löschen', `delete from public.kanalnachricht_reaktionen where user_id = '${a}'`, 0)
  + als(a) + pruefe('Reaktion im privaten Unterthema bleibt verborgen', `not exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${FREMD}')`)
  // -------------------------------------------------------- Bearbeiten
  + trifft('Direktes Ändern bleibt zu', `update public.community_channel_messages set text = 'x' where id = '${VON_A}'`, 0)
  + trifft('Direktes Löschen bleibt zu', `delete from public.community_channel_messages where id = '${VON_A}'`, 0)
  + pruefe('Eigene Nachricht ändern gibt den neuen Stand', `public.kanal_nachricht_aendern('${a}','${VON_A}','von A, neu') is not null`)
  + als(b) + pruefe('Das andere Konto sieht Text und „bearbeitet“', zeile(VON_A, `m.text = 'von A, neu' and m.edited_at is not null`))
  + verboten('Gründer ändert fremde Nachricht nicht', aendern(VON_A, 'x', b), '42501', NICHT_AENDERN)
  + als(a) + verboten('Mitglied ändert Nachricht des Gründers nicht', aendern(VON_B, 'x'), '42501', NICHT_AENDERN)
  + verboten('Unbekannt klingt gleich', aendern(NIE, 'x'), '42501', NICHT_AENDERN) + verboten('Im privaten Unterthema klingt gleich', aendern(FREMD, 'x'), '42501', NICHT_AENDERN)
  + verboten('Fremde Kontokennung', aendern(VON_B, 'x', b), '42501', 'Nicht erlaubt')
  + verboten('Abstimmung bleibt fest', aendern(POLL, 'x'), '42501', NICHT_AENDERN) + verboten('Ereignis nur über den eigenen Weg', aendern(TERMIN, 'x'), '42501', NICHT_AENDERN)
  + verboten('GIF bleibt fest', aendern(GIF, 'x'), '42501', NICHT_AENDERN) + verboten('Anruf bleibt fest', aendern(ANRUF, 'x'), '42501', NICHT_AENDERN)
  + verboten('Aus Text wird keine Abstimmung', aendern(ALT, '📊 Abstimmung: Wo?'), '22023') + verboten('Leerer Text', aendern(ALT, '  '), '22023')
  + verboten('Zu langer Text', `perform public.kanal_nachricht_aendern('${a}','${ALT}', repeat('x', 20001))`, '22023')
  + pruefe('Bildtext ändern lässt das Bild stehen', `public.kanal_nachricht_aendern('${a}','${FOTO}','Neuer Text') is not null and ${zeile(FOTO, 'm.media_url is not null')}`)
  // ------------------------------------------------ Markierung zieht mit
  + `do $p$ begin ${aendern(ALT, `Hallo @x`).replace('$t$Hallo @x$t$', `'Hallo @' || (select ltrim(handle, '@') from public.profiles where id = '${b}')`)}; end $p$;\n`
  + chef + pruefe('Bearbeiten meldet neu Markierte', `exists (select 1 from public.markierungen where quelle_art = 'kanal' and quelle_id = '${ALT}' and markiert_id = '${b}')${MITTEILUNG}`)
  + als(a) + `do $p$ begin ${zurueck(ALT)}; end $p$;\n` + chef + pruefe('Zurücknehmen nimmt Markierung und Mitteilung mit', `not exists (select 1 from public.markierungen where quelle_art = 'kanal' and quelle_id = '${ALT}' and markiert_id = '${b}') and not (true${MITTEILUNG})`)
  // ------------------------------------------------------ Zurücknehmen
  + als(a) + verboten('Mitglied nimmt fremde nicht zurück', zurueck(VON_B), '42501', NICHT_ZURUECK) + verboten('Unbekannt klingt gleich', zurueck(NIE), '42501', NICHT_ZURUECK)
  + verboten('Anrufeintrag bleibt', zurueck(ANRUF), '42501', NICHT_ZURUECK)
  + verboten('Als zurückgenommen einfügen geht nicht', `insert into public.community_channel_messages (channel_id, sender_id, text, deleted_at) values ('${KANAL}','${a}','', now())`, '42501')
  + verboten('Leer einfügen geht weiter nicht', `insert into public.community_channel_messages (channel_id, sender_id, text) values ('${KANAL}','${a}','')`, '23514')
  + als(b) + pruefe('Foto melden', `(${melden(FOTO)} ->> 'ok')::boolean`)
  + als(a) + pruefe('Foto zurücknehmen nennt die Datei', `public.kanal_nachricht_zuruecknehmen('${a}','${FOTO}') = ${BILD}`)
  + chef + pruefe('Die Datei ist in derselben Transaktion vorgemerkt', auftrag('a.frist'))
  + pruefe('Offen gemeldet: bleibt', `not ${geholt('')}`)
  + pruefe('Meldung erledigt, unbenutzt: der Server bekommt sie', geholt(OHNE_MELDUNG))
  + pruefe('Noch in einer anderen Nachricht verwendet: bleibt', `not ${geholt(`${OHNE_MELDUNG}; insert into public.community_channel_messages (channel_id, sender_id, text, media_url, media_type) values ('${KANAL}','${a}','', ${BILD}, 'image')`)}`)
  + `insert into public.kanalnachricht_reaktionen (message_id, user_id, emoji) values ('${VON_A}','${b}','👍'), ('${POLL}','${b}','👍');\ninsert into public.chat_antworten (kanal_message_id, user_id, auswahl) values ('${POLL}','${b}','{0}');\n`
  + pruefe('Reaktion stempelt die Nachricht', zeile(VON_A, 'm.reaktion_am is not null'))
  + als(a) + pruefe('Abstimmung zurücknehmen', `public.kanal_nachricht_zuruecknehmen('${a}','${POLL}') is null`)
  + chef + pruefe('Reaktionen und Stimmen gehen mit', `not exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${POLL}') and not exists (select 1 from public.chat_antworten where kanal_message_id = '${POLL}')`)
  + als(a) + pruefe('Text zurücknehmen', `public.kanal_nachricht_zuruecknehmen('${a}','${VON_A}') is null`)
  + pruefe('Zweimal zurücknehmen ist kein Fehler', `public.kanal_nachricht_zuruecknehmen('${a}','${VON_A}') is null`)
  + pruefe('Karte zurücknehmen', `public.kanal_nachricht_zuruecknehmen('${a}','${KARTE}') is null`)
  + als(b) + pruefe('Das andere Konto sieht keinen Inhalt mehr', `(select count(*) from public.community_channel_messages m where m.id in ('${VON_A}','${FOTO}','${KARTE}') and m.deleted_at is not null and m.text = ''
      and num_nulls(m.media_url, m.media_type, m.file_name, m.file_size, m.place_id, m.contact_user_id, m.shared_post_id) = 7) = 3`)
  + pruefe('Die Antwort behält ihren Bezug', zeile(ANTWORT, `m.reply_to = '${VON_A}'`))
  + verboten('Keine Reaktion an Zurückgenommenem', reagiere(VON_A, b), '42501')
  + pruefe('Zurückgenommenes lässt sich nicht melden', `${melden(VON_A)} ->> 'grund' = 'ziel'`)
  + als(a) + verboten('Zurückgenommenes nicht mehr ändern', aendern(VON_A, 'x'), '42501', NICHT_AENDERN)
  + pruefe('Eine stehende Nachricht lässt sich melden', `(${melden(VON_B)} ->> 'ok')::boolean`)
  + chef + pruefe('Zurücknehmen klingelt', klingelt('update'))
  // --------------------------------------------------- Sperre, Austritt
  + `insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${u(30)}','${KANAL}','${a}','gesperrt'), ('${u(31)}','${GEHEIM}','${a}','ausgetreten');\n` + sperre(a)
  + als(a) + verboten('Gesperrt: nicht bearbeiten', aendern(u(30), 'x'), '42501', 'Nicht erlaubt') + verboten('Gesperrt: nicht reagieren', reagiere(u(30)), '42501')
  + trifft('Gesperrt: Reaktion entfernen geht', `delete from public.kanalnachricht_reaktionen where user_id = '${a}'`, 1)
  + pruefe('Gesperrt: zurücknehmen geht', `public.kanal_nachricht_zuruecknehmen('${a}','${u(30)}') is null`)
  + chef + `delete from public.profile_bans where user_id = '${a}';\n`
  + als(a) + verboten('Ohne Zugang zum Unterthema: nicht bearbeiten', aendern(u(31), 'x'), '42501', NICHT_AENDERN)
  + pruefe('Ohne Zugang: die eigene Nachricht zurücknehmen geht', `public.kanal_nachricht_zuruecknehmen('${a}','${u(31)}') is null`)
  + chef + `update public.communities set moderiert_am = now() where id = '${COMM}';\n` + als(a) + verboten('Entfernte Community: zurücknehmen geht nicht', zurueck(TERMIN), '42501', NICHT_ZURUECK)
  + chef + `update public.communities set moderiert_am = null where id = '${COMM}';\n`
  // ------------------------- Moderation: entfernen und wiederherstellen
  + `delete from public.moderatoren;\ninsert into public.moderatoren (user_id) values ('${mod}');\ninsert into public.konto_alter (user_id, geburtsdatum, land, mindestalter, status) values ('${mod}','1990-01-01','DE',16,'frei') on conflict (user_id) do update set geburtsdatum = '1990-01-01', status = 'frei';\ndelete from public.profile_bans where user_id = '${mod}';\ndelete from public.reports where target_id in ('${VON_B}','${u(40)}');\n`
  + `insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${u(40)}','${KANAL}','${b}','nach der Meldung weg');\n`
  + als(b) + pruefe('Gründer ändert die eigene Nachricht', `public.kanal_nachricht_aendern('${b}','${VON_B}','von B, neu') is not null`)
  + als(a) + pruefe('Beide lassen sich melden', `(${melden(VON_B)} ->> 'ok')::boolean and (${melden(u(40))} ->> 'ok')::boolean`)
  + als(b) + pruefe('Nach der Meldung zurücknehmen geht', `public.kanal_nachricht_zuruecknehmen('${b}','${u(40)}') is null`)
  + chef + pruefe('Der Beleg behält den Text', `(select beleg ->> 'text' from public.reports where target_id = '${u(40)}') = 'nach der Meldung weg'`)
  + [VON_B, u(40)].map((id, i) => chef + `select set_config('p200.m', (select id::text from public.reports where target_id = '${id}'), true);\n`
    + als(mod) + pruefe(`Moderation entfernt (${i + 1})`, `(public.meldung_entscheiden(current_setting('p200.m')::uuid, 'entfernen', 'Verstoß gegen die Richtlinien, Probe 200.', 'regeln') ->> 'ok')::boolean`)
    + chef + pruefe(`… Zeile weg (${i + 1})`, `not ${zeile(id, 'true')}`)
    + `insert into public.beschwerden (id, meldung_id, von, rolle, text) values ('${u(50 + i)}', current_setting('p200.m')::uuid, '${b}', 'betroffen', 'Bitte noch einmal prüfen, Probe 200.');\n`
    + als(mod) + pruefe(`Beschwerde aufgehoben (${i + 1})`, `(public.beschwerde_entscheiden('${u(50 + i)}', 'aufgehoben', 'Kein Verstoß erkennbar, Probe 200.') ->> 'ok')::boolean`)).join('')
  + chef + pruefe('Wiederhergestellt mit Text und „bearbeitet“', zeile(VON_B, `m.text = 'von B, neu' and m.edited_at is not null and m.deleted_at is null`))
  + pruefe('Zurückgenommenes bleibt nach dem Wiederherstellen leer', zeile(u(40), `m.text = '' and m.deleted_at is not null`))
  // ------------------------------------- Gründer löscht fremde Nachrichten
  // a schreibt, b hat die Community angelegt, mod ist Mitglied, fremder hat nur eine andere Community.
  + `delete from public.blocks where user_id in ('${mod}','${fremder}');\ndelete from public.profile_bans where user_id in ('${mod}','${fremder}');
insert into public.communities (id, name, visibility, created_by) values ('${u(60)}','Probe 200 andere','public','${fremder}');
insert into public.community_members (community_id, user_id) values ('${COMM}','${mod}'), ('${u(60)}','${a}'), ('${u(60)}','${fremder}') on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name) values ('${u(61)}','${u(60)}','p200x','p200x');
insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${u(62)}','${KANAL}','${a}','G Text'), ('${u(64)}','${GEHEIM}','${a}','G geheim'), ('${u(65)}','${u(61)}','${a}','G andere'), ('${u(66)}','${KANAL}','${a}','G gesperrt');
insert into public.community_channel_messages (id, channel_id, sender_id, text, media_url, media_type) values ('${u(63)}','${KANAL}','${a}','G Bild',${BILD2},'image');
insert into public.kanalnachricht_reaktionen (message_id, user_id, emoji) values ('${u(62)}','${mod}','👍');\n`
  + [[mod, 'Mitglied'], [fremder, 'Gründer einer anderen Community'], [a, 'Absender als anderes Konto ausgegeben', b]].map(([k, n, als_]) => als(k) + (als_
    ? verboten(`${n}: abgewiesen`, zurueck(u(62), als_), '42501', 'Nicht erlaubt')
    : verboten(`${n}: löscht nicht`, zurueck(u(62), k), '42501', NICHT_ZURUECK) + verboten(`${n}: Kennung des Gründers hilft nicht`, zurueck(u(62), b), '42501', 'Nicht erlaubt')
      + trifft(`${n}: direktes Löschen trifft nichts`, `delete from public.community_channel_messages where id = '${u(62)}'`, 0)
      + trifft(`${n}: direktes Ändern trifft nichts`, `update public.community_channel_messages set text = '' where id = '${u(62)}'`, 0))).join('')
  + als(b) + pruefe('Gründer meldet das Bild, bevor er es löscht', `(${melden(u(63))} ->> 'ok')::boolean`)
  // Das Recht hängt an zwei Spalten: Niemand darf sie auf sich umhängen.
  + `insert into public.community_channels (id, community_id, slug, name, erstellt_von) values ('${u(68)}','${COMM}','p200m','p200m','${mod}');\n`
  + als(mod) + trifft('Unterthema lässt sich nicht in die eigene Community umhängen', `update public.community_channels set community_id = '${u(60)}' where id in ('${KANAL}','${u(68)}')`, 0)
  + trifft('Mitglied macht sich nicht zum Gründer', `update public.communities set created_by = '${mod}' where id = '${COMM}'`, 0)
  + als(fremder) + trifft('Fremder macht sich nicht zum Gründer', `update public.communities set created_by = '${fremder}' where id = '${COMM}'`, 0)
  + trifft('Fremder hängt das Unterthema nicht um', `update public.community_channels set community_id = '${u(60)}' where id = '${KANAL}'`, 0)
  + verboten('Community unter fremdem Namen anlegen', `insert into public.communities (id, name, created_by) values ('${u(69)}','Probe 200 falsch','${b}')`, '42501')
  + als(b) + verboten('Gründer löscht nicht in der anderen Community', zurueck(u(65), b), '42501', NICHT_ZURUECK)
  + verboten('Gründer bearbeitet fremde weiter nicht', aendern(u(62), 'x', b), '42501', NICHT_AENDERN)
  + verboten('Gründer löscht keinen Anrufeintrag', zurueck(ANRUF, b), '42501', NICHT_ZURUECK)
  + trifft('Gründer: direktes Löschen trifft nichts', `delete from public.community_channel_messages where id = '${u(62)}'`, 0)
  + chef + sperre(b) + als(b) + verboten('Gesperrter Gründer löscht nichts Fremdes', zurueck(u(66), b), '42501', NICHT_ZURUECK)
  + chef + `delete from public.profile_bans where user_id = '${b}';\n` + als(b)
  + pruefe('Gründer löscht fremden Text', `public.kanal_nachricht_zuruecknehmen('${b}','${u(62)}') is null`)
  + pruefe('… auch im privaten Unterthema', `public.kanal_nachricht_zuruecknehmen('${b}','${u(64)}') is null`)
  + pruefe('… und ein gemeldetes Bild, ohne dessen Adresse zu bekommen', `public.kanal_nachricht_zuruecknehmen('${b}','${u(63)}') is null`)
  + pruefe('Zweimal löschen ist kein Fehler', `public.kanal_nachricht_zuruecknehmen('${b}','${u(62)}') is null`)
  + als(a) + pruefe('Der Absender sieht: leer und vom Ersteller', `${zeile(u(62), `m.text = '' and m.deleted_at is not null and m.vom_ersteller`)} and ${zeile(u(63), 'm.media_url is null and m.vom_ersteller')}`)
  + pruefe('Selbst Zurückgenommenes trägt den Vermerk nicht', zeile(VON_A, 'm.deleted_at is not null and m.vom_ersteller is null'))
  + verboten('Vermerk beim Einfügen gefälscht', `insert into public.community_channel_messages (channel_id, sender_id, text, vom_ersteller) values ('${KANAL}','${a}','x', true)`, '42501')
  + chef + pruefe('Die Reaktion ist weg', `not exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${u(62)}')`)
  + pruefe('Die Meldung behält Text und Bildadresse', `(select beleg ->> 'text' = 'G Bild' and beleg ->> 'medien' = ${BILD2} and status = 'eingegangen' from public.reports where target_id = '${u(63)}')`)
  + pruefe('Die gemeldete Datei ist vorgemerkt, der Server bekommt sie nicht', `exists (select 1 from public.medien_loeschauftraege x where public.medien_adresse(x.pfad) = ${BILD2} and x.frist) and not ${geholt('', BILD2)}`)
  + pruefe('Nach der Entscheidung bekommt er sie', geholt(`update public.reports set status = 'erledigt' where target_id = '${u(63)}'`, BILD2))
  + `select set_config('p200.m', (select id::text from public.reports where target_id = '${u(63)}'), true);\n`
  + als(mod) + pruefe('Moderation entscheidet über die gelöschte Nachricht', `(public.meldung_entscheiden(current_setting('p200.m')::uuid, 'entfernen', 'Verstoß gegen die Richtlinien, Probe 200.', 'regeln') ->> 'ok')::boolean`)
  + chef + `insert into public.beschwerden (id, meldung_id, von, rolle, text) values ('${u(67)}', current_setting('p200.m')::uuid, '${a}', 'betroffen', 'Bitte noch einmal prüfen, Probe 200.');\n`
  + als(mod) + pruefe('Beschwerde aufgehoben', `(public.beschwerde_entscheiden('${u(67)}', 'aufgehoben', 'Kein Verstoß erkennbar, Probe 200.') ->> 'ok')::boolean`)
  + chef + pruefe('Vom Gründer Gelöschtes kommt so nicht zurück', zeile(u(63), `m.text = '' and m.media_url is null and m.vom_ersteller`))
  // ------------------------------------------ CHECK aus 184 nach einer Rücknahme
  + chef + verboten('184 scheitert an geleerten Zeilen (darum der Hinweis in der Reihenfolge)', CHECK184, '23514')
  + pruefe('… der CHECK aus 200 steht danach noch', `(select pg_get_constraintdef(oid) ~ 'deleted_at' from pg_constraint where conname = 'kanalnachricht_nicht_leer')`)
  + (WEITER ? () => '' : verboten)('Direkt mit Stempel einfügen geht nicht', `set local role authenticated; perform set_config('request.jwt.claims', json_build_object('sub','${a}','role','authenticated')::text, true); insert into public.community_channel_messages (channel_id, sender_id, text, reaktion_am) values ('${KANAL}','${a}','x', now())`, '42501')
  // ---------------------------------------------- Auskunft, Zurücksetzen
  + als(a) + `${reagiere(VON_B)};\n` + chef.replace(/select set_config[^;]*;/g, '') + pruefe('Auskunft nennt Reaktionen', `(select intern.datenauskunft(false) -> 'kanalreaktionen')::text ~ '${VON_B}'`)
  + als(a) + `select public.zuruecksetzen('${a}');\n` + chef + pruefe('Zurücksetzen leert Reaktionen', `not exists (select 1 from public.kanalnachricht_reaktionen where user_id = '${a}')`)
  + pruefe('Nachricht weg, Reaktion weg', `exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${FREMD}')`) + `delete from public.community_channel_messages where id = '${FREMD}';\n`
  + pruefe('… auch über den Fremdschlüssel', `not exists (select 1 from public.kanalnachricht_reaktionen where message_id = '${FREMD}')`)
  + `do $$ begin raise exception '${marker}%', current_setting('p200.fehlt', true); end $$;`;
  const e = await frage(sql, { erwarteterFehler: /./ });
  const text = String(e?.message ?? JSON.stringify(e));
  assert.ok(text.includes(marker), text);
  const fehlt = text.split(marker)[1].split('\n').filter((z) => z.startsWith('- '));
  if (fehlt.length) { console.log(`${fehlt.length} von ${anzahl} rot:\n${fehlt.join('\n')}`); process.exitCode = 1; return; }
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 200, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 1500)); process.exitCode = 1; });
