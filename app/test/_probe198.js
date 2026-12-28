/**
 * Schema 198 (OF Allein 21): Stern und Weiterleiten im Unterthema, Zuschauerzahl,
 * Wortfilter für Live-Abstimmungen. Eigene Testkonten, alles in einer verworfenen
 * Transaktion.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql'), 'utf8');
let anzahl = 0;
const merke = (name) => `raise exception 'FEHLT: %', $n$${name}$n$;`;
const pruefe = (name, ausdruck) => { anzahl++; return `do $p$ begin if not coalesce((${ausdruck}), false) then ${merke(name)} end if; end $p$;\n`; };
const verboten = (name, befehl, code, satz) => { anzahl++; return `do $p$ declare c text := 'kein Fehler'; s text := ''; begin
  begin ${befehl}; raise exception 'ging durch' using errcode = 'PX198'; exception when others then c := sqlstate; s := sqlerrm; end;
  if c <> '${code}' ${satz ? `or s <> $s$${satz}$s$` : ''} then raise exception 'FEHLT: % (% %)', $n$${name}$n$, c, s; end if; end $p$;\n`; };
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;
const u = (n) => `19800000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [COMM, KANAL, GEHEIM, GRUPPE, OFFEN, FREMD, STREAM, NIE] = [1, 2, 3, 4, 5, 6, 7, 8].map(u);
const VIDEO = `public.medien_adresse('messages/${b}-198.mp4')`, VERSTECKT = `public.medien_adresse('messages/${b}-198-geheim.mp4')`;

const stern = (id, wer = a) => `insert into public.kanalnachricht_sterne (message_id, user_id) values ('${id}','${wer}')`;
const weiter = (adresse, von) => `insert into public.messages (chat_id, sender_id, text, media_url, media_type, forwarded_from) values ('${GRUPPE}','${a}','',${adresse},'video',${von ? `'${von}'` : 'null'})`;
const zahl = `public.stream_zuschauen('${STREAM}')`;
const player = (n) => `public.stream_zuschauen('${STREAM}', false, '${u(100 + n)}')`;
/** Der Takt von drei Sekunden ist um: Die nächste Meldung zählt neu. */
const takt = `reset role; update intern.stream_stand set gezaehlt_am = clock_timestamp() - interval '4 seconds' where post_id = '${STREAM}';\n`;
const zeilen = `(select count(*) from public.stream_zuschauer where post_id = '${STREAM}')`;
const umfrage = (f, antw) => `perform public.stream_umfrage_starten('${STREAM}', $q$${f}$q$, array[${antw.map((x) => `$q$${x}$q$`)}])`;
const FILTER = '„hurensohn“ geht hier nicht. Formuliere es bitte anders.';

async function main() {
  const marker = 'Probe 198 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if; end $$;
delete from public.blocks where user_id in ('${a}','${b}');
delete from public.profile_bans where user_id in ('${a}','${b}');
insert into public.communities (id, name, visibility, created_by) values ('${COMM}','Probe 198','public','${b}');
insert into public.community_members (community_id, user_id) values ('${COMM}','${a}'), ('${COMM}','${b}') on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name, erstellt_von) values ('${KANAL}','${COMM}','p198','p198','${b}'), ('${GEHEIM}','${COMM}','p198g','p198g','${b}');
update public.community_channels set privat = true where id = '${GEHEIM}';
insert into public.community_channel_messages (id, channel_id, sender_id, text, media_url, media_type) values
  ('${OFFEN}','${KANAL}','${b}','',${VIDEO},'video'), ('${FREMD}','${GEHEIM}','${b}','',${VERSTECKT},'video');
insert into public.chats (id, name, is_group, bereich, created_by) values ('${GRUPPE}','P198',true,'messenger','${a}');
insert into public.chat_members (chat_id, user_id) values ('${GRUPPE}','${a}'), ('${GRUPPE}','${b}');
insert into public.posts (id, user_id, kind, title, format) values ('${STREAM}','${b}','clip','Livestream','live');
`
  // --------------------------------------------------------------- Stern
  + als(a) + pruefe('Aufbau: offenes Unterthema lesbar, privates nicht', `exists (select 1 from public.community_channel_messages where id = '${OFFEN}') and not exists (select 1 from public.community_channel_messages where id = '${FREMD}')`)
  + `${stern(OFFEN)};\n` + pruefe('Eigener Stern steht', `exists (select 1 from public.kanalnachricht_sterne where message_id = '${OFFEN}')`)
  + verboten('Zweimal derselbe', stern(OFFEN), '23505')
  + verboten('Stern für ein anderes Konto', stern(OFFEN, b), '42501')
  + verboten('Unlesbare Nachricht', stern(FREMD), '42501') + verboten('Unbekannte Nachricht klingt gleich', stern(NIE), '42501')
  + verboten('Zeitpunkt nicht selbst setzen', `insert into public.kanalnachricht_sterne (message_id, user_id, created_at) values ('${OFFEN}','${a}', now())`, '42501')
  + verboten('Ändern', `update public.kanalnachricht_sterne set message_id = '${FREMD}'`, '42501')
  + als(b) + pruefe('Andere sehen ihn nicht', `not exists (select 1 from public.kanalnachricht_sterne)`)
  + `delete from public.kanalnachricht_sterne where message_id = '${OFFEN}';\n` + chef + pruefe('… und entfernen ihn nicht', `exists (select 1 from public.kanalnachricht_sterne where user_id = '${a}')`)
  + `set local role anon;\n` + verboten('Anonym', `perform 1 from public.kanalnachricht_sterne`, '42501')
  + als(a) + `delete from public.kanalnachricht_sterne where message_id = '${OFFEN}';\n` + pruefe('Eigenen Stern entfernen', `not exists (select 1 from public.kanalnachricht_sterne)`)
  + `${stern(OFFEN)};\n`

  // ------------------------------------------------------- Weiterleiten
  + `${weiter(VIDEO, b)};\n` + pruefe('Video aus lesbarem Unterthema weiterleiten', `exists (select 1 from public.messages where chat_id = '${GRUPPE}' and media_url = ${VIDEO})`)
  + chef + `delete from public.messages where chat_id = '${GRUPPE}';\n` + als(a)
  + verboten('Ohne Herkunft', weiter(VIDEO), '42501') + verboten('Falsche Herkunft', weiter(VIDEO, a), '42501')
  + verboten('Aus unlesbarem Unterthema', weiter(VERSTECKT, b), '42501', 'Dieses Medium darfst du nicht verwenden')
  + verboten('Unterthema übernimmt keine fremde Datei', `insert into public.community_channel_messages (channel_id, sender_id, text, media_url, media_type) values ('${KANAL}','${a}','',${VIDEO},'video')`, '42501')

  // ---------------------------------------------------------- Zuschauer
  // Gastgeber mit alter App: nie ein Lebenszeichen, auch nicht durch Zuschauer mit neuer App.
  + chef + `insert into public.posts (id, user_id, kind, title, format, created_at) values ('${u(97)}','${b}','clip','Alte App','live', now() - interval '2 hours');\n`
  + als(a) + pruefe('Alter Gastgeber: Zuschauer sieht eine Zahl', `public.stream_zuschauen('${u(97)}') = 1`)
  + chef + `select intern.stream_zuschauer_aufraeumen();\n` + als(a) + pruefe('… auch nach dem Aufräumen läuft die Sendung', `public.stream_zustand('${u(97)}') = 'laeuft'`)
  + `insert into public.stream_comments (post_id, user_id, text) values ('${u(97)}','${a}','Hallo');\n` + pruefe('… und Kommentare gehen durch', `exists (select 1 from public.stream_comments where post_id = '${u(97)}')`) + chef
  + als(b) + pruefe('Niemand da: 0, der Gastgeber zählt nicht', `${zahl} = 0`)
  // Gerade eben 0 gezählt: Bis zur nächsten Zählung keine Zahl statt einer falschen.
  + als(a) + pruefe('Zuschauer kommt direkt nach der Zählung: noch keine Zahl', `${zahl} is null`) + takt + als(a) + pruefe('Zuschauer meldet sich: 1', `${zahl} = 1`) + pruefe('Zweites Lebenszeichen zählt nicht doppelt', `${zahl} = 1`)
  + takt + als(b) + pruefe('Gastgeber sieht 1', `${zahl} = 1`)
  + verboten('Liste ist für den Gastgeber nicht lesbar', `perform 1 from public.stream_zuschauer`, '42501')
  + verboten('Eintrag nicht selbst schreiben', `insert into public.stream_zuschauer (post_id, user_id) values ('${STREAM}','${b}')`, '42501')
  + als(a) + pruefe('Abmelden: keine Zahl', `public.stream_zuschauen('${STREAM}', true) is null`)
  + takt + als(b) + pruefe('Danach wieder 0', `${zahl} = 0`)
  // Codex-Runde 1: Anwesenheit je Player, gezählt je Konto, höchstens alle drei Sekunden.
  + takt + als(a) + pruefe('Zwei Player, ein Konto: 1', `${player(1)} = 1 and ${player(2)} = 1`) + `select public.stream_zuschauen('${STREAM}', true, '${u(101)}');\n`
  + takt + als(b) + pruefe('Einen von zwei Playern geschlossen: weiter 1', `${zahl} = 1`)
  + als(a) + `select ${Array.from({ length: 12 }, (_, i) => player(i + 10)).join(', ')};\n` + chef + pruefe('Höchstens zehn Einträge je Konto', `${zeilen} = 10`)
  + `delete from public.stream_zuschauer where post_id = '${STREAM}'; update intern.stream_stand set zahl = 7, gezaehlt_am = clock_timestamp() where post_id = '${STREAM}';\n`
  + als(b) + pruefe('Frisch gezählt: nicht noch einmal zählen', `${zahl} = 7`) + als(a) + pruefe('Wer dazukommt, zählt im Takt nicht neu', `${zahl} = 7`)
  + chef + `update intern.stream_stand set zahl = 0;\n` + als(a) + pruefe('Wer nach der Zählung dazukommt, liest keine falsche Zahl', `${player(3)} is null`) + chef + pruefe('… ohne den Stand zu ändern', `(select zahl = 0 from intern.stream_stand where post_id = '${STREAM}')`)
  + `delete from public.stream_zuschauer where post_id = '${STREAM}' and player = '${u(103)}';\n` + als(a)
  + `select public.stream_zuschauen('${STREAM}', true);\n`
  + als(a) + `select ${zahl};\n` + chef + `update public.stream_zuschauer set zuletzt = now() - interval '21 seconds'; update intern.stream_stand set gezaehlt_am = null;\n`
  + als(b) + pruefe('Ohne Lebenszeichen nach 20 Sekunden weg', `${zahl} = 0`)
  + chef + `select intern.stream_zuschauer_aufraeumen();\n` + pruefe('Aufräumen lässt Frisches stehen', `${zeilen} = 1`)
  + `update public.stream_zuschauer set zuletzt = now() - interval '31 seconds'; select intern.stream_zuschauer_aufraeumen();\n` + pruefe('… und löscht Altes', `${zeilen} = 0`)
  + `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}','${a}','videos');\n` + als(a) + pruefe('Blockiert: keine Zahl', `${zahl} is null`)
  + chef + pruefe('… und kein Eintrag', `${zeilen} = 0`) + `delete from public.blocks where user_id = '${b}';\n`
  + `set local role anon;\n` + verboten('Anonym', `perform ${zahl}`, '42501')
  + als(a) + pruefe('Unbekannter Beitrag: keine Zahl', `public.stream_zuschauen('${NIE}') is null`) + `select ${zahl};\n`

  // --------------------------------------------------------- Wortfilter
  + als(b) + verboten('Frage mit Beleidigung', umfrage('Ist er ein Hurensohn?', ['Ja', 'Nein']), 'P0001', FILTER)
  + verboten('Dritte Antwort mit Beleidigung', umfrage('Wer gewinnt?', ['Anna', 'Ben', 'der Hurensohn']), 'P0001', FILTER)
  + verboten('Mit unsichtbarem Zeichen', umfrage('Wer gewinnt?', ['Anna', 'Huren\u200bsohn']), 'P0001', FILTER)
  + pruefe('Abgelehnt: nichts gespeichert', `public.stream_umfrage('${STREAM}') is null`)
  + `do $$ begin ${umfrage('Was tut er? "Ich, {du}"', ['bring dich', 'um', 'Sonst "nichts", \\{ja}'])}; end $$;\n`
  + pruefe('Harmloses geht, auch über zwei Antworten hinweg und mit Sonderzeichen', `(public.stream_umfrage('${STREAM}') ->> 'frage') = 'Was tut er? "Ich, {du}"'`)
  + verboten('Vorhandene Abstimmung ist für Clients nicht änderbar', `update public.stream_umfragen set frage = 'x'`, '42501')

  // ----------------------------------------------- Beenden vor der Wahl zur Aufzeichnung
  + chef + `update public.profiles set live = '"Livestream"' where id = '${b}';\n`
  + als(a) + verboten('Fremde beenden nicht', `perform public.stream_beenden('${STREAM}')`, '42501')
  + `savepoint ende;\n` + als(b) + `select public.stream_beenden('${STREAM}'); select public.stream_beenden('${STREAM}');\n`
  + pruefe('Beendet: Abstimmung ist zu', `(public.stream_umfrage('${STREAM}') ->> 'beendet')::boolean`) + pruefe('Beendet: Gastgeber ohne Zahl', `${zahl} is null`)
  + als(a) + pruefe('Beendet: Offener Player bekommt keine Zahl', `${zahl} is null`)
  + chef + pruefe('… und hinterlässt keinen Eintrag', `${zeilen} = 0`) + pruefe('Beendet: Profil nicht mehr live, Beitrag wartet auf die Wahl', `(select live is null from public.profiles where id = '${b}') and (select format = 'live' from public.posts where id = '${STREAM}')`)
  + `rollback to ende;\n` + als(a) + `select ${zahl};\n` + chef
  + `update intern.stream_stand set gesehen_am = clock_timestamp() - interval '61 seconds' where post_id = '${STREAM}'; select intern.stream_zuschauer_aufraeumen();\n`
  + pruefe('Sendende App seit einer Minute weg: Abstimmung bleibt offen', `exists (select 1 from public.stream_umfragen where post_id = '${STREAM}' and beendet_am is null)`)
  + als(a) + pruefe('… und keine Zahl', `${zahl} is null`) + als(b) + `select ${zahl};\n` + takt + als(a) + pruefe('Meldet sie sich wieder, geht es weiter', `${zahl} = 1`)
  + chef + `savepoint lang; update intern.stream_stand set gesehen_am = clock_timestamp() - interval '301 seconds' where post_id = '${STREAM}'; select intern.stream_zuschauer_aufraeumen();\n`
  + pruefe('Nach fünf Minuten: Sendung und Abstimmung endgültig zu', `(select beendet_am is not null from intern.stream_stand where post_id = '${STREAM}') and not exists (select 1 from public.stream_umfragen where post_id = '${STREAM}' and beendet_am is null)`)
  + als(b) + pruefe('… ein spätes Lebenszeichen öffnet sie nicht wieder', `${zahl} is null and public.stream_zustand('${STREAM}') = 'beendet'`) + chef + `rollback to lang;\n`

  // ------------------------------------------------------- Profillinks (Schema 88)
  + als(a) + `update public.profiles set links = '[{"url":"https://eins.de","titel":"E"},{"url":"https://zwei.de","titel":"Z"},{"url":"https://drei.de","titel":""}]' where id = '${a}';\n`
  + `update public.profiles set link = '' where id = '${a}';\n` + pruefe('Einzellink geleert: nur der erste geht, der nächste rückt nach', `(select link = 'https://zwei.de' and jsonb_array_length(links) = 2 and links->0->>'titel' = 'Z' from public.profiles where id = '${a}')`)
  + `update public.profiles set link = 'vier.de' where id = '${a}';\n` + pruefe('Einzellink ersetzt: die übrigen bleiben', `(select link = 'https://vier.de' and links->1->>'url' = 'https://drei.de' from public.profiles where id = '${a}')`)
  + `update public.profiles set link = '' where id = '${a}'; update public.profiles set link = '' where id = '${a}';\n` + pruefe('Bis zum letzten', `(select link = '' and links = '[]'::jsonb from public.profiles where id = '${a}')`)

  // ------------------------------------------------------ Ende, Auskunft
  + chef + pruefe('Vor dem Ende steht ein Eintrag', `${zeilen} = 1`) + als(b) + `update public.posts set format = 'standard' where id = '${STREAM}';\n`
  + chef + pruefe('Nach dem Ende ist er weg', `${zeilen} = 0`) + als(a) + pruefe('Nach dem Ende keine Zahl', `${zahl} is null`)
  + chef + `insert into public.stream_zuschauer (post_id, user_id) values ('${STREAM}','${a}');\n`
  + als(a) + chef.replace(/select set_config[^;]*;/g, '')
  + pruefe('Auskunft nennt Stern und Zuschauen', `(select intern.datenauskunft(false)::text) ~ 'markierte_kanalnachrichten' and (select intern.datenauskunft(false)::text) ~ 'livestream_zuschauen'`)
  + als(a) + `select public.zuruecksetzen('${a}');\n` + chef + pruefe('Zurücksetzen leert beides', `not exists (select 1 from public.kanalnachricht_sterne where user_id = '${a}') and not exists (select 1 from public.stream_zuschauer where user_id = '${a}')`)
  + `insert into public.kanalnachricht_sterne (message_id, user_id) values ('${OFFEN}','${a}'); delete from public.community_channel_messages where id = '${OFFEN}';\n` + pruefe('Nachricht weg, Stern weg', `not exists (select 1 from public.kanalnachricht_sterne)`)
  + pruefe('Fassungen 14 und 3 eingetragen', `(select count(*) = 2 from public.rechtstext_fassungen where (dokument, version) in (('datenschutz',14),('nutzungsbedingungen',3)))`)
  + `do $$ begin raise exception '${marker}'; end $$;`;
  const e = await frage(sql, { erwarteterFehler: /./ });
  const text = String(e?.message ?? JSON.stringify(e));
  assert.ok(text.includes(marker), text);
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 198, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 1500)); process.exitCode = 1; });
