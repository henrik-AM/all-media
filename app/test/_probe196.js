/**
 * Schema 196 (geplante Nachrichten in Unterthemen). a plant, b und c sind
 * Mitglieder, d gehört nicht dazu. Eigene Testkonten, alles in einer verworfenen
 * Transaktion. Gleichzeitige Läufe: test/geplant-kanal-gleichzeitig.cjs.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten, PLAETZE } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b, pruefHandle, platz } = konten();
const { pruefId: c, partnerId: d } = PLAETZE[platz === 4 ? 3 : 4];
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_196_geplante_kanalnachrichten.sql'), 'utf8');
let anzahl = 0;
const zaehl = (sql) => { anzahl++; return sql; };
const pruefe = (name, ausdruck) => zaehl(`do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
/** Muss mit genau diesem Fehler scheitern; der Satz darf keine Kennung nennen. */
const verboten = (name, befehl, codes = "'42501'", satz = null) => zaehl(`do $p$ declare ging boolean := false; begin
    begin ${befehl}; ging := true;
    exception when others then
      if sqlstate not in (${codes}) ${satz ? `or sqlerrm <> '${satz}'` : ''} then raise exception 'FALSCHER FEHLER bei ${name}: % %', sqlstate, sqlerrm; end if;
    end;
    if ging then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
const ansprueche = (konto) => `select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);`;
const als = (konto) => `reset role; ${ansprueche(konto)} set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;
const u = (n) => `19600000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OFFEN = u(1), PRIVAT = u(2); // Communitys
const K = u(11), KP = u(12), KG = u(13), KW = u(14); // offen; in privater Community; privates Unterthema; zum Löschen
const NEIN = 'In diesem Unterthema lässt sich keine Nachricht planen.';
const ruf = (konto, kanal, nr, text = 'Probe 196', { wann = "now() + interval '1 hour'", version = 'null' } = {}) =>
  `public.kanalnachricht_planen('${konto}', '${kanal}', '${u(nr)}', ${wann}, '${text}', ${version})`;
const planen = (nr, kanal, text, o) => `${als(a)} ${pruefe(`Plan ${nr} angenommen`, `${ruf(a, kanal, nr, text, o)} ->> 'zustand' = 'geplant'`)} ${chef}`;
const faellig = (nr, vor = '1 second') => `update intern.geplante_kanalnachrichten set faellig = now() - interval '${vor}' where id = '${u(nr)}';`;
const lauf = `call intern.geplante_kanal_lauf(false);`;
const da = (nr) => `exists (select 1 from public.community_channel_messages where id = '${u(nr)}')`;
const planDa = (nr) => `exists (select 1 from intern.geplante_kanalnachrichten where id = '${u(nr)}')`;
const grund = (nr) => `(select grund from intern.geplante_kanalnachrichten where id = '${u(nr)}' and zustand = 'gescheitert')`;
let laufend = 100;
/** Vor der Zustellung ändert sich etwas; der Plan darf nicht hinaus. */
const scheitert = (name, hin, zurueck, kanal = K) => { const nr = ++laufend; return `
${planen(nr, kanal)} ${hin}; ${faellig(nr)} ${lauf}
${pruefe(name, `not ${da(nr)} and ${grund(nr)} = 'kanal'`)}
${als(a)} ${verboten(`${name}: auch nicht neu planbar`, `perform ${ruf(a, kanal, 99)}`)} ${chef} ${zurueck};`; };
/** Die Regel der Zustellung gegen ein echtes Senden über die RLS, je Konto und Unterthema. */
const gleich = (name) => [a, b, c, d].flatMap((konto) => [K, KP, KG, u(98)].map((kanal) => zaehl(`do $p$ declare soll boolean; ging boolean := false; begin
    soll := intern.kanal_schreiben_erlaubt('${kanal}', '${konto}');
    perform set_config('request.jwt.claim.sub', '${konto}', true);
    perform set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
    begin
      set local role authenticated;
      insert into public.community_channel_messages (channel_id, sender_id, text) values ('${kanal}', '${konto}', 'Vergleich');
      ging := true; raise exception using errcode = 'PX196';
    exception when insufficient_privilege or sqlstate 'PX196' then null; end;
    if ging is distinct from soll then raise exception 'FEHLT: ${name}, Konto ${[a, b, c, d].indexOf(konto)}, Unterthema ${kanal.slice(-2)}: Senden %, Regel %', ging, soll; end if;
  end $p$;`))).join('\n') + chef;

async function main() {
  const marker = 'Probe 196 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (${[a, b, c, d].map((x) => `public.ist_testkonto('${x}')`).join(' and ')}) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from intern.geplante_kanalnachrichten where sender_id in ('${a}','${b}','${c}','${d}');
delete from public.blocks where user_id in ('${a}','${b}') and blocked_user_id in ('${a}','${b}');
delete from public.mutes where user_id = '${b}' and muted_user_id = '${a}';
delete from public.profile_bans where user_id in ('${a}','${b}','${c}','${d}');
delete from public.user_settings where user_id = '${a}' and schluessel ilike 'kanalFrist%';
insert into public.communities (id, name, visibility, created_by) values ('${OFFEN}','Probe 196 offen','public','${b}'), ('${PRIVAT}','Probe 196 privat','private','${b}');
insert into public.community_members (community_id, user_id) select x, y from unnest(array['${OFFEN}','${PRIVAT}']::uuid[]) x, unnest(array['${a}','${b}','${c}']::uuid[]) y on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name, privat, erstellt_von) values
  ('${K}','${OFFEN}','p196','p196',false,'${b}'), ('${KP}','${PRIVAT}','p196','p196',false,'${b}'), ('${KG}','${OFFEN}','p196g','p196g',true,'${b}'), ('${KW}','${OFFEN}','p196w','p196w',false,'${b}');
insert into public.unterthema_mitglieder (channel_id, user_id) values ('${KG}','${a}') on conflict do nothing;

-- Planen und Rechte
create temp table klingel on commit drop as select count(*) n from realtime.messages where topic = 'kanal:${K}';
${planen(20, K, `Hallo ${pruefHandle} geplant`)}
${als(a)}
${verboten('Vergangenheit', `perform ${ruf(a, K, 21, 'x', { wann: "now() - interval '1 second'" })}`, "'22023'")}
${verboten('Mehr als ein Jahr', `perform ${ruf(a, K, 21, 'x', { wann: "now() + interval '400 days'" })}`, "'22023'")}
${verboten('Leerer Text', `perform ${ruf(a, K, 21, '  ')}`, "'22023'")}
${verboten('Im Namen eines anderen', `perform ${ruf(b, K, 21)}`)}
${verboten('Tabelle direkt lesen', `perform 1 from intern.geplante_kanalnachrichten`)}
${verboten('Tabelle direkt schreiben', `insert into intern.geplante_kanalnachrichten (sender_id, id, channel_id, faellig, text) values ('${b}','${u(21)}','${K}',now(),'x')`)}
${verboten('Zustellung selbst auslösen', `call intern.geplante_kanal_lauf(false)`)}
${verboten('Einzelne Zustellung selbst auslösen', `perform intern.geplante_kanal_zustellen_eine('${a}','${u(20)}')`)}
${verboten('Regel nicht abfragbar', `perform intern.kanal_schreiben_erlaubt('${K}','${b}')`)}
${pruefe('Ich sehe meinen Plan', `(select x ->> 'text' = 'Hallo ${pruefHandle} geplant' and x ->> 'version' = '1' from jsonb_array_elements(public.geplante_kanalnachrichten('${a}', '${K}')) x)`)}
${pruefe('Im anderen Unterthema steht er nicht', `public.geplante_kanalnachrichten('${a}', '${KG}') = '[]'::jsonb`)}
${[[b, 'Ersteller'], [c, 'Mitglied'], [d, 'Nichtmitglied']].map(([x, wer], i) => `${als(x)}
${pruefe(`${wer} erfährt nichts`, `public.geplante_kanalnachrichten('${x}') = '[]'::jsonb and position('${u(20)}' in public.meine_daten()::text) = 0 and not ${da(20)}`)}
${verboten(`${wer} fragt für mich`, `perform public.geplante_kanalnachrichten('${a}')`)}
${verboten(`${wer} bricht für mich ab`, `perform public.geplante_kanalnachricht_abbrechen('${a}', '${u(20)}')`)}
${pruefe(`${wer}: fremde und erfundene Kennung antworten gleich`, `public.geplante_kanalnachricht_abbrechen('${x}', '${u(20)}') = 'weg' and public.geplante_kanalnachricht_abbrechen('${x}', '${u(97)}') = 'weg'
  and ${ruf(x, K, 20, 'x', { version: 1 })} = '{"zustand":"weg"}'::jsonb and ${ruf(x, K, 97, 'x', { version: 1 })} = '{"zustand":"weg"}'::jsonb`)}
${chef} delete from intern.geplante_abschluesse where sender_id = '${x}'; ${als(x)}
${pruefe(`${wer}: Planen unter der fremden Kennung verrät und ändert nichts`, `${ruf(x, K, 20, 'fremd')} = '{"zustand":"geplant","version":1}'::jsonb and public.geplante_kanalnachricht_abbrechen('${x}', '${u(20)}') = 'abgebrochen'`)}`).join('\n')}
${verboten('Nichtmitglied im privaten Unterthema', `perform ${ruf(d, KG, 21)}`, "'42501'", NEIN)}
${verboten('Nichtmitglied in privater Community', `perform ${ruf(d, KP, 21)}`, "'42501'", NEIN)}
${verboten('Erfundenes Unterthema: derselbe Satz', `perform ${ruf(d, u(98), 21)}`, "'42501'", NEIN)}
${chef} set local role anon;
${verboten('Ohne Anmeldung planen', `perform ${ruf(a, K, 21)}`)}
${verboten('Ohne Anmeldung lesen', `perform public.geplante_kanalnachrichten('${a}')`)}
${verboten('Ohne Anmeldung abbrechen', `perform public.geplante_kanalnachricht_abbrechen('${a}', '${u(20)}')`)}
${chef}
${pruefe('Mein Plan steht unverändert', `(select text like 'Hallo%' and version = 1 and sender_id = '${a}' from intern.geplante_kanalnachrichten where id = '${u(20)}')`)}
${lauf} ${pruefe('Nicht zu früh, keine Klingel, keine Markierung', `not ${da(20)} and (select count(*) from realtime.messages where topic = 'kanal:${K}') = (select n from klingel) and not exists (select 1 from public.markierungen where quelle_id = '${u(20)}')`)}

-- Ändern und Abbrechen
${als(a)}
${pruefe('Ändern mit richtiger Fassung', `${ruf(a, K, 20, `Neu ${pruefHandle}`, { version: 1, wann: "now() + interval '2 hours'" })} = '{"zustand":"geplant","version":2}'::jsonb`)}
${pruefe('Veraltete Fassung ändert nichts', `${ruf(a, K, 20, 'Alt', { version: 1 })} ->> 'zustand' = 'veraltet'`)}
${verboten('Plan wandert nicht in ein anderes Unterthema', `perform ${ruf(a, KG, 20, 'x', { version: 2 })}`)}
${pruefe('Derselbe Aufruf noch einmal: geplant, Fassung bleibt', `${ruf(a, K, 20, `Neu ${pruefHandle}`, { wann: "now() + interval '2 hours'" })} = '{"zustand":"geplant","version":2}'::jsonb and ${ruf(a, K, 20, `Neu ${pruefHandle}`, { version: 1, wann: "now() + interval '2 hours'" })} ->> 'zustand' = 'geplant'`)}
${pruefe('Wiederholtes Planen ohne Fassung überschreibt nichts und legt nichts doppelt an', `${ruf(a, K, 20, 'Alt')} = '{"zustand":"veraltet","version":2}'::jsonb and ${ruf(a, K, 20, 'Alt', { wann: "now() - interval '1 second'" })} ->> 'zustand' = 'veraltet' and jsonb_array_length(public.geplante_kanalnachrichten('${a}')) = 1`)}
${pruefe('Abbrechen', `public.geplante_kanalnachricht_abbrechen('${a}', '${u(20)}') = 'abgebrochen'`)}
${pruefe('Zweimal abbrechen', `public.geplante_kanalnachricht_abbrechen('${a}', '${u(20)}') = 'weg'`)}
${pruefe('Ändern nach Abbruch belebt nichts', `${ruf(a, K, 20, 'x', { version: 3 })} ->> 'zustand' = 'weg'`)}
${pruefe('Wiederholtes Planen nach Abbruch belebt nichts', `${ruf(a, K, 20)} = '{"zustand":"weg"}'::jsonb and public.geplante_kanalnachrichten('${a}') = '[]'::jsonb`)}
${pruefe('Abbruch kommt vor dem Planen an', `public.geplante_kanalnachricht_abbrechen('${a}', '${u(22)}') = 'weg' and ${ruf(a, K, 22)} ->> 'zustand' = 'weg' and ${ruf(a, K, 22, 'x', { wann: "now() - interval '1 minute'" })} ->> 'zustand' = 'weg'`)}
${chef}
${planen(23, K, 'Meine Fassung')} update intern.geplante_kanalnachrichten set zustand = 'gescheitert', grund = 'verspaetet' where id = '${u(23)}'; ${als(a)}
${pruefe('Gescheitert: Die Wiederholung sagt es und belebt nichts', `${ruf(a, K, 23, 'Meine Fassung')} = '{"zustand":"gescheitert","version":1,"grund":"verspaetet"}'::jsonb and ${ruf(a, K, 23, 'Meine Fassung', { wann: "now() - interval '1 second'" })} ->> 'zustand' = 'gescheitert'`)} ${chef} delete from intern.geplante_kanalnachrichten where id = '${u(23)}';
${planen(24, K, 'Knapp an der Stunde')} update intern.geplante_kanalnachrichten set faellig = clock_timestamp() - interval '1 hour' + interval '1 second' where id = '${u(24)}';
create temp table regel on commit drop as select pg_get_functiondef('intern.kanal_schreiben_erlaubt(uuid,uuid)'::regprocedure) d;
create or replace function intern.kanal_schreiben_erlaubt(p_kanal uuid, p_sender uuid) returns boolean language sql volatile security definer set search_path = '' as $f$ select pg_sleep(1.3)::text = '' $f$;
${lauf} ${pruefe('Stundengrenze während der Prüfung überschritten: geht nicht hinaus', `not ${da(24)} and ${grund(24)} = 'verspaetet'`)} do $$ begin execute (select d from regel); end $$; delete from intern.geplante_kanalnachrichten where id = '${u(24)}';
insert into intern.geplante_kanalnachrichten (sender_id, id, channel_id, faellig, text) select '${a}', gen_random_uuid(), '${K}', now() + interval '1 day', 'voll' from generate_series(1, 100);
${als(a)} ${verboten('Höchstens 100 Pläne', `perform ${ruf(a, K, 21)}`, "'54000'")} ${chef} delete from intern.geplante_kanalnachrichten where text = 'voll';

-- Zustellen, verglichen mit einer gewöhnlichen Nachricht
insert into public.user_settings (user_id, schluessel, wert) values ('${a}', 'kanalFrist:${K}', 'Nach 24 Stunden') on conflict (user_id, schluessel) do update set wert = excluded.wert;
create temp table glocke on commit drop as select id from public.notifications where user_id = '${b}';
${planen(30, K, `Hallo ${pruefHandle}`)} ${faellig(30)} ${lauf} ${lauf}
create temp table geplant on commit drop as select art, bereich, target_type, target_id, actor_id, text from public.notifications where user_id = '${b}' and id not in (select id from glocke);
insert into glocke select id from public.notifications where user_id = '${b}' and id not in (select id from glocke);
${als(a)} insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${u(31)}', '${K}', '${a}', 'Hallo ${pruefHandle}'); ${chef}
create temp table normal on commit drop as select art, bereich, target_type, target_id, actor_id, text from public.notifications where user_id = '${b}' and id not in (select id from glocke);
${pruefe('Zugestellt, Plan weg', `${da(30)} and not ${planDa(30)}`)}
${pruefe('Genau eine Mitteilung, gleich der einer gewöhnlichen Nachricht', `(select count(*) from geplant) = 1 and (select count(*) from normal) = 1 and not exists (table geplant except table normal)`)}
${pruefe('Zeile wie bei einer gewöhnlichen Nachricht', `(select to_jsonb(x) - 'id' - 'created_at' from public.community_channel_messages x where id = '${u(30)}') = (select to_jsonb(x) - 'id' - 'created_at' from public.community_channel_messages x where id = '${u(31)}')`)}
${pruefe('Löschfrist zählt ab Zustellung', `(select selbstloeschung_am = now() + interval '24 hours' from public.community_channel_messages where id = '${u(30)}')`)}
${pruefe('Klingel erst jetzt', `(select count(*) from realtime.messages where topic = 'kanal:${K}') > (select n from klingel)`)}
delete from public.user_settings where user_id = '${a}' and schluessel = 'kanalFrist:${K}';
${als(c)} ${pruefe('Mitglied liest sie', da(30))}
${als(a)} ${pruefe('Abbrechen danach sagt es', `public.geplante_kanalnachricht_abbrechen('${a}', '${u(30)}') = 'zugestellt'`)}
${pruefe('Wiederholtes Planen danach sagt es', `${ruf(a, K, 30)} ->> 'zustand' = 'zugestellt'`)} ${chef}
${planen(32, K)} ${faellig(32, '20 minutes')} ${lauf} ${pruefe('20 Minuten Verspätung geht noch', da(32))}
${planen(33, K)} ${faellig(33, '61 minutes')} ${lauf} ${pruefe('Über eine Stunde nicht mehr', `not ${da(33)} and ${grund(33)} = 'verspaetet'`)}
${planen(35, K, 'Folge')} ${planen(34, K, 'Folge')} ${faellig(34)} ${faellig(35)} update intern.geplante_kanalnachrichten set erstellt = now() - interval '1 hour' where id = '${u(35)}'; ${lauf}
${pruefe('Zwei zur selben Minute in Planfolge', `(select created_at from public.community_channel_messages where id = '${u(35)}') < (select created_at from public.community_channel_messages where id = '${u(34)}')`)}
-- Wer stummschaltet oder blockiert, wird behandelt wie bei einer gewöhnlichen Nachricht: Sie kommt an, ohne Mitteilung.
${[['Blockiert', `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}','${a}','videos'), ('${b}','${a}','communitys') on conflict do nothing`, `delete from public.blocks where user_id = '${b}' and blocked_user_id = '${a}'`],
  ['Community stumm', `update public.community_members set is_muted = true, stumm_bis = null where community_id = '${OFFEN}' and user_id = '${b}'`, `update public.community_members set is_muted = false where community_id = '${OFFEN}' and user_id = '${b}'`]].map(([n, hin, her], i) => `
${hin}; truncate glocke; insert into glocke select id from public.notifications where user_id = '${b}';
${planen(36 + i, K, `Hallo ${pruefHandle}`)} ${faellig(36 + i)} ${lauf}
${als(a)} insert into public.community_channel_messages (channel_id, sender_id, text) values ('${K}', '${a}', 'Hallo ${pruefHandle}'); ${chef}
${pruefe(`${n}: kommt an, keine Mitteilung, wie beim Senden`, `${da(36 + i)} and not exists (select 1 from public.notifications where user_id = '${b}' and id not in (select id from glocke))`)} ${her};`).join('')}
-- Ein defekter Plan neben einem guten
${planen(38, K, 'stoert')} ${planen(39, K, 'geht')} ${faellig(38, '2 seconds')} ${faellig(39)}
create function pg_temp.stoeren() returns trigger language plpgsql as $s$ begin if new.text = 'stoert' then raise exception 'Probe'; end if; return new; end $s$;
create trigger probe196 before insert on public.community_channel_messages for each row execute function pg_temp.stoeren();
${lauf} ${pruefe('Der gute geht trotzdem', `${da(39)} and not ${da(38)} and (select versuche = 1 and zustand = 'geplant' from intern.geplante_kanalnachrichten where id = '${u(38)}')`)}
${lauf} ${lauf} ${pruefe('Nach drei Versuchen steht es beim Absender', `${grund(38)} = 'fehler'`)}
drop trigger probe196 on public.community_channel_messages;

-- Bei der Zustellung geprüft, nicht nur beim Planen
${gleich('Regel gleich Senden')}
${scheitert('Konto gesperrt', `insert into public.profile_bans (user_id, bereich, grund) values ('${a}','alles','Probe 196'); ${gleich('gesperrt')}`, `delete from public.profile_bans where user_id = '${a}'`)}
${['alter_pruefen', 'wartet'].map((st) => scheitert(`Kontostand ${st}`, `create temp table merk on commit drop as select status, geburtsdatum from public.konto_alter where user_id = '${a}'; update public.konto_alter set status = '${st}', geburtsdatum = case when '${st}' = 'alter_pruefen' then geburtsdatum else (now() - interval '10 years')::date end where user_id = '${a}'; ${gleich(st)}`, `update public.konto_alter k set status = m.status, geburtsdatum = m.geburtsdatum from merk m where user_id = '${a}'; drop table merk`)).join('')}
${scheitert('Community ausgeblendet', `update public.communities set moderiert_am = now() where id = '${OFFEN}'; ${gleich('ausgeblendet')}`, `update public.communities set moderiert_am = null where id = '${OFFEN}'`)}
${scheitert('Unterthema wird privat, ich habe keinen Zugang', `update public.community_channels set privat = true where id = '${K}'; ${gleich('privat')}`, `update public.community_channels set privat = false where id = '${K}'`)}
${als(a)} ${pruefe('Gescheitertes lässt sich neu planen', `${ruf(a, K, 101, 'nochmal', { version: 1 })} ->> 'zustand' = 'geplant'`)} ${chef}
${pruefe('… und gilt wieder als geplant', `(select zustand = 'geplant' and grund is null and versuche = 0 from intern.geplante_kanalnachrichten where id = '${u(101)}')`)}
update intern.geplante_kanalnachrichten set geaendert = now() - interval '31 days' where zustand = 'gescheitert' and sender_id = '${a}';
${lauf} ${pruefe('Gescheitertes geht nach 30 Tagen, Geplantes bleibt', `not exists (select 1 from intern.geplante_kanalnachrichten where sender_id = '${a}' and zustand = 'gescheitert') and ${planDa(101)}`)}

-- Ausschluss, Austritt, Löschen
${planen(50, KG)} ${planen(51, K)}
${als(b)} delete from public.unterthema_mitglieder where channel_id = '${KG}' and user_id = '${a}'; ${chef}
${pruefe('Aus dem privaten Unterthema genommen: Plan dort weg, der andere bleibt', `not ${planDa(50)} and ${planDa(51)}`)}
${gleich('nach Ausschluss')}
insert into public.unterthema_mitglieder (channel_id, user_id) values ('${KG}','${a}'), ('${K}','${a}') on conflict do nothing;
delete from public.unterthema_mitglieder where channel_id = '${K}' and user_id = '${a}';
${pruefe('Offenes Unterthema: Zeile dort weg ändert nichts', planDa(51))}
${planen(52, KP)}
${als(a)} delete from public.community_members where community_id = '${OFFEN}' and user_id = '${a}'; ${chef}
${pruefe('Austritt nimmt nur die Pläne dieser Community mit', `not ${planDa(51)} and ${planDa(52)}`)}
${gleich('nach Austritt')}
insert into public.community_members (community_id, user_id) values ('${OFFEN}','${a}') on conflict do nothing; ${lauf}
${pruefe('Wiedereintritt belebt nichts', `not ${planDa(51)} and not ${da(51)}`)}
${planen(53, KW)} ${als(b)} delete from public.community_channels where id = '${KW}'; ${chef} ${lauf} ${pruefe('Unterthema gelöscht: Plan weg, nichts gesendet', `not ${planDa(53)} and not ${da(53)}`)}
${als(b)} delete from public.communities where id = '${PRIVAT}'; ${chef} ${lauf} ${pruefe('Community gelöscht: Plan weg, nichts gesendet', `not ${planDa(52)} and not ${da(52)}`)}

-- Auskunft, Zurücksetzen, Kontolöschung
${planen(60, K, 'Auskunft 196')}
${als(a)} ${pruefe('Auskunft nennt Pläne', `position('Auskunft 196' in (public.meine_daten() -> 'geplante_kanalnachrichten')::text) > 0`)}
${[b, d].map((x) => `${als(x)} ${pruefe('Fremde Auskunft schweigt', `position('Auskunft 196' in public.meine_daten()::text) = 0`)}`).join('\n')} ${chef}
create temp table groesse on commit drop as select 0::bigint n;
${ansprueche(a)} update groesse set n = (intern.datenauskunft(true) ->> 'json_bytes')::bigint;
update intern.geplante_kanalnachrichten set text = repeat('x', 5000) where id = '${u(60)}';
${pruefe('Größenschätzung zählt sie mit', `(intern.datenauskunft(true) ->> 'json_bytes')::bigint - (select n from groesse) = 5000 - 12`)}
${als(a)} do $t$ begin perform public.zuruecksetzen('${a}'); end $t$; ${chef}
${pruefe('Zurücksetzen räumt Pläne ab', `not exists (select 1 from intern.geplante_kanalnachrichten where sender_id = '${a}')`)}
insert into public.community_members (community_id, user_id) values ('${OFFEN}','${a}') on conflict do nothing;
${planen(61, K, 'Loeschung 196')}
do $t$ begin perform public.konto_loeschen_ausfuehren('${a}'); end $t$;
${pruefe('Kontolöschung nimmt Pläne mit', `not exists (select 1 from intern.geplante_kanalnachrichten where sender_id = '${a}' or text = 'Loeschung 196')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: /./ });
  assert.ok(String(ergebnis?.message).includes(marker), ergebnis?.message ?? JSON.stringify(ergebnis));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 196, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
