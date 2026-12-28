/**
 * Schema 192 (geplante Nachrichten). a plant, b empfängt, c ist dritte Person.
 * Eigene Testkonten, alles in einer verworfenen Transaktion. Gleichzeitige
 * Läufe prüft test/geplant-gleichzeitig.cjs, echte Verschlüsselung expo-web-m23-14.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten, PLAETZE } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b, pruefHandle, platz } = konten();
const c = PLAETZE[platz === 4 ? 3 : 4].pruefId;
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_192_geplante_nachrichten.sql'), 'utf8');
let anzahl = 0;
const zaehl = (sql) => { anzahl++; return sql; };
const pruefe = (name, ausdruck) => zaehl(`do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
const verboten = (name, befehl, codes = "'42501'") => zaehl(`do $p$ declare ging boolean := false; begin
    begin ${befehl}; ging := true;
    exception when others then
      if sqlstate not in (${codes}) then raise exception 'FALSCHER FEHLER bei ${name}: % %', sqlstate, sqlerrm; end if;
    end;
    if ging then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
  set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;
const u = (n) => `19200000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ZWEI = u(1), VIELE = u(2), COMM = u(3);
const SA = u(11), SB = u(12), SB2 = u(13), SC = u(14), SA2 = u(15);
const K = (n) => Buffer.alloc(32, n).toString('base64');
const kuvert = (s, o) => ({ s, o, n: 'n', c: 'c' });
const ZU = (mehr = {}) => ({ krypto: 2, chiffre: 'Q0hJRkZSRQ==', nonce: 'bm9uY2U=', absender: K(1), kuverts: [kuvert(SA, K(1)), kuvert(SB, K(2))], markiert: [b, c], ...mehr });
const KLAR = (text = 'Probe 192 offen') => ({ krypto: 0, text });
const ruf = (konto, chat, nr, paket, { wann = "now() + interval '1 hour'", version = 'null' } = {}) =>
  `public.nachricht_planen('${konto}', '${chat}', '${u(nr)}', ${wann}, '${JSON.stringify(paket)}'::jsonb, ${version})`;
const planen = (nr, chat, paket, o) => `${als(a)} ${pruefe(`Plan ${nr} angenommen`, `${ruf(a, chat, nr, paket, o)} ->> 'zustand' = 'geplant'`)} ${chef}`;
/** Fällig machen. Der Geheimtext ist hier nur Füllung, die Sendezeit darf also wandern. */
const faellig = (nr, vor = '1 second') => `update intern.geplante_nachrichten set faellig = now() - interval '${vor}' where id = '${u(nr)}';`;
const lauf = `call intern.geplante_lauf(false);`;
const da = (nr) => `exists (select 1 from public.messages where id = '${u(nr)}')`;
const grund = (nr) => `(select grund from intern.geplante_nachrichten where id = '${u(nr)}' and zustand = 'gescheitert')`;
/** Vor der Zustellung ändert sich etwas; der Plan darf nicht hinaus. */
let laufend = 100;
const scheitert = (name, hin, zurueck, soll = 'empfang', chat = ZWEI, paket = ZU()) => { const nr = ++laufend; return `
${planen(nr, chat, paket)} ${hin}; ${faellig(nr)} ${lauf}
${pruefe(name, `not ${da(nr)} and ${grund(nr)} = '${soll}'`)} ${zurueck};`; };

async function main() {
  const marker = 'Probe 192 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}') and public.ist_testkonto('${c}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}','${c}') or blocked_user_id in ('${a}','${b}','${c}');
delete from public.krypto_schluessel where user_id in ('${a}','${b}','${c}');
delete from intern.geplante_nachrichten where sender_id in ('${a}','${b}','${c}');
delete from public.visibility_settings where user_id in ('${a}','${b}') and bereich = 'dm';
delete from public.user_settings where user_id = '${a}' and schluessel ilike 'nachrichtenFrist%';
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values
  ('${SA}','${a}','p192a','${K(1)}'), ('${SB}','${b}','p192b','${K(2)}'), ('${SC}','${c}','p192c','${K(3)}');
insert into public.chats (id, is_group, created_by, bereich, anfrage_zustand) values
  ('${ZWEI}', false, '${a}', 'messenger', 'angenommen'), ('${VIELE}', true, '${a}', 'messenger', 'offen'), ('${COMM}', true, '${a}', 'community', 'offen');
insert into public.chat_members (chat_id, user_id) values ('${ZWEI}','${a}'), ('${ZWEI}','${b}'),
  ('${VIELE}','${a}'), ('${VIELE}','${b}'), ('${VIELE}','${c}'), ('${COMM}','${a}'), ('${COMM}','${b}');
update public.chats set anfrage_zustand = 'angenommen', updated_at = now() - interval '1 day' where id in ('${ZWEI}','${VIELE}');
update public.chat_members set is_read = true where chat_id in ('${ZWEI}','${VIELE}');

-- Planen und Rechte
${planen(20, ZWEI, ZU())}
${pruefe('Auf dem Server nur Geheimtext', `(select text = '' and chiffre is not null and krypto = 2 from intern.geplante_nachrichten where id = '${u(20)}')`)}
${pruefe('Markiert nur Mitglieder', `(select markiert = array['${b}']::uuid[] from intern.geplante_nachrichten where id = '${u(20)}')`)}
${als(a)}
${verboten('Klartext im verschlüsselten Zweierchat', `perform ${ruf(a, ZWEI, 21, KLAR())}`, "'55000'")}
${verboten('Verschlüsselt mit Klartext daneben umgeht nichts', `perform ${ruf(a, ZWEI, 21, { ...ZU(), krypto: 1 })}`)}
${verboten('Fremder Absenderschlüssel', `perform ${ruf(a, ZWEI, 21, ZU({ absender: K(2) }))}`)}
${verboten('Nur Kuverts für mich', `perform ${ruf(a, ZWEI, 21, ZU({ kuverts: [kuvert(SA, K(1))] }))}`, "'55000'")}
${verboten('Nur Kuverts für Fremde', `perform ${ruf(a, ZWEI, 21, ZU({ kuverts: [kuvert(SC, K(3))] }))}`, "'55000'")}
${verboten('Vergangenheit', `perform ${ruf(a, ZWEI, 21, ZU(), { wann: "now() - interval '1 second'" })}`, "'22023'")}
${verboten('Mehr als ein Jahr', `perform ${ruf(a, ZWEI, 21, ZU(), { wann: "now() + interval '400 days'" })}`, "'22023'")}
${verboten('Im Namen eines anderen', `perform ${ruf(b, ZWEI, 21, ZU())}`)}
${verboten('Community-Chat', `perform ${ruf(a, COMM, 21, KLAR())}`)}
${verboten('Leerer Text', `perform ${ruf(a, VIELE, 21, KLAR('  '))}`, "'23514'")}
${verboten('Tabelle direkt lesen', `perform 1 from intern.geplante_nachrichten`)}
${verboten('Zustellung selbst auslösen', `call intern.geplante_lauf(false)`)}
${verboten('Einzelne Zustellung selbst auslösen', `perform intern.geplante_zustellen_eine('${a}', '${u(20)}')`)}
${pruefe('Ich sehe meinen Plan mit meinem Kuvert', `(select x -> 'kuvert' ->> 'chiffre' = 'c' and x ->> 'neu_verschliessen' = 'false' from jsonb_array_elements(public.geplante_nachrichten('${a}', '${SA}', '${ZWEI}')) x)`)}
${pruefe('Die Liste nennt keine fremden Kuverts', `position('${SB}' in public.geplante_nachrichten('${a}', '${SA}')::text) = 0`)}
${als(b)}
${pruefe('Der Empfänger erfährt nichts', `public.geplante_nachrichten('${b}', '${SB}') = '[]'::jsonb and position('${u(20)}' in public.meine_daten()::text) = 0`)}
${verboten('Der Empfänger fragt für mich', `perform public.geplante_nachrichten('${a}')`)}
${verboten('Der Empfänger bricht ab', `perform public.geplante_abbrechen('${a}', '${u(20)}')`)}
${pruefe('… auch nicht im eigenen Namen', `public.geplante_abbrechen('${b}', '${u(20)}') = 'weg'`)}
${chef} delete from intern.geplante_abschluesse where sender_id = '${b}'; ${als(b)}
-- Kennung eines fremden Plans: jede Antwort wie bei einer freien Kennung (58)
${pruefe('Fremde Kennung ändern antwortet wie frei', `${ruf(b, VIELE, 20, KLAR(), { version: 1 })} = ${ruf(b, VIELE, 58, KLAR(), { version: 1 })}`)}
${pruefe('Fremde Kennung planen antwortet wie frei', `${ruf(b, VIELE, 20, KLAR('von b'))} = ${ruf(b, VIELE, 58, KLAR('von b'))}`)}
${chef} ${pruefe('Der fremde Plan bleibt unberührt', `(select chat_id = '${ZWEI}' and krypto = 2 and version = 1 from intern.geplante_nachrichten where id = '${u(20)}' and sender_id = '${a}')`)}
${als(b)} ${pruefe('Abbrechen trifft nur den eigenen', `public.geplante_abbrechen('${b}', '${u(20)}') = 'abgebrochen' and public.geplante_abbrechen('${b}', '${u(58)}') = 'abgebrochen'`)}
${chef} ${pruefe('… der fremde steht noch', `(select count(*) = 1 from intern.geplante_nachrichten where id = '${u(20)}' and sender_id = '${a}')`)}
${als(c)} ${verboten('Fremde planen nicht im Chat', `perform ${ruf(c, ZWEI, 22, KLAR())}`)}
${chef} set local role anon;
${verboten('Ohne Anmeldung planen', `perform ${ruf(a, ZWEI, 21, ZU())}`)}
${verboten('Ohne Anmeldung lesen', `perform public.geplante_nachrichten('${a}')`)}
${chef}
${pruefe('Vorher ändert sich am Chat nichts', `(select updated_at < now() - interval '1 hour' from public.chats where id = '${ZWEI}') and (select is_read from public.chat_members where chat_id = '${ZWEI}' and user_id = '${b}') and not ${da(20)}`)}
${lauf} ${pruefe('Nicht zu früh', `not ${da(20)}`)}

-- Ändern und Abbrechen
${als(a)}
${pruefe('Ändern mit richtiger Fassung', `${ruf(a, ZWEI, 20, ZU({ chiffre: 'TkVV' }), { version: 1, wann: "now() + interval '2 hours'" })} = '{"zustand":"geplant","version":2}'::jsonb`)}
${pruefe('Veraltete Fassung ändert nichts', `${ruf(a, ZWEI, 20, ZU({ chiffre: 'QUxU' }), { version: 1 })} ->> 'zustand' = 'veraltet'`)}
${pruefe('Wiederholtes Planen ohne Fassung überschreibt nichts und legt nichts doppelt an', `${ruf(a, ZWEI, 20, ZU({ chiffre: 'QUxU' }))} = '{"zustand":"veraltet","version":2}'::jsonb and jsonb_array_length(public.geplante_nachrichten('${a}')) = 1`)}
${pruefe('Abbrechen', `public.geplante_abbrechen('${a}', '${u(20)}') = 'abgebrochen'`)}
${pruefe('Zweimal abbrechen', `public.geplante_abbrechen('${a}', '${u(20)}') = 'weg'`)}
${pruefe('Ändern nach Abbruch belebt nichts', `${ruf(a, ZWEI, 20, ZU(), { version: 3 })} ->> 'zustand' = 'weg'`)}
${chef}

-- Antwort verloren, ein anderes Gerät hat gelöscht: Die Wiederholung legt nichts wieder an
${als(a)} ${pruefe('Wiederholung nach Abbruch', `${ruf(a, ZWEI, 20, ZU())} = '{"zustand":"weg"}'::jsonb and public.geplante_nachrichten('${a}') = '[]'::jsonb`)}
${pruefe('Abbruch kommt vor dem Planen an', `public.geplante_abbrechen('${a}', '${u(70)}') = 'weg' and ${ruf(a, ZWEI, 70, ZU())} ->> 'zustand' = 'weg' and ${ruf(a, ZWEI, 70, ZU(), { wann: "now() - interval '1 minute'" })} ->> 'zustand' = 'weg'`)}
${verboten('Vermerke nicht direkt lesbar', `perform 1 from intern.geplante_abschluesse`)}
${pruefe('Auskunft nennt den Vermerk', `position('${u(20)}' in (public.meine_daten() -> 'abgeschlossene_plaene')::text) > 0`)} ${chef}
${pruefe('Der Vermerk enthält keinen Text', `(select array_agg(column_name::text order by column_name) from information_schema.columns where table_schema = 'intern' and table_name = 'geplante_abschluesse') = '{am,art,id,sender_id}'`)}
${planen(71, VIELE, KLAR('Wartet auf den Lauf'))} ${faellig(71)} ${als(a)}
${pruefe('Termin gerade vorbei, noch nicht zugestellt: steht als geplant', `${ruf(a, VIELE, 71, KLAR('Wartet auf den Lauf'), { wann: "now() - interval '1 second'" })} ->> 'zustand' = 'geplant'`)} ${chef}
${planen(72, VIELE, KLAR('Meine Fassung'))} ${als(a)}
${pruefe('Derselbe Aufruf noch einmal: geplant, Fassung bleibt', `${ruf(a, VIELE, 72, KLAR('Meine Fassung'))} = '{"zustand":"geplant","version":1}'::jsonb`)}
${pruefe('Zweites Gerät ändert', `${ruf(a, VIELE, 72, KLAR('Vom zweiten Gerät'), { version: 1 })} ->> 'version' = '2'`)}
${pruefe('Verspätete Wiederholung überschreibt die Änderung nicht', `${ruf(a, VIELE, 72, KLAR('Meine Fassung'))} = '{"zustand":"veraltet","version":2}'::jsonb and ${ruf(a, VIELE, 72, KLAR('Meine Fassung'), { wann: "now() - interval '1 second'" })} ->> 'zustand' = 'veraltet'`)}
${pruefe('Antwort auf das Ändern verloren: noch einmal gilt als geplant', `${ruf(a, VIELE, 72, KLAR('Vom zweiten Gerät'), { version: 1 })} = '{"zustand":"geplant","version":2}'::jsonb`)} ${chef} ${faellig(72)} ${als(a)}
${pruefe('… auch wenn der Termin inzwischen vorbei ist', `${ruf(a, VIELE, 72, KLAR('Vom zweiten Gerät'), { version: 1, wann: "now() - interval '1 second'" })} ->> 'zustand' = 'geplant'`)}
${verboten('Nie gespeicherte Änderung mit altem Termin bleibt abgelehnt', `perform ${ruf(a, VIELE, 72, KLAR('Neu'), { version: 2, wann: "now() - interval '2 seconds'" })}`, "'22023'")} ${chef}
update intern.geplante_nachrichten set zustand = 'gescheitert', grund = 'verspaetet' where id = '${u(72)}'; ${als(a)}
${pruefe('Gescheitert: Die Wiederholung sagt es und belebt nichts', `${ruf(a, VIELE, 72, KLAR('Meine Fassung'))} = '{"zustand":"gescheitert","version":2,"grund":"verspaetet"}'::jsonb and ${ruf(a, VIELE, 72, KLAR('Meine Fassung'), { wann: "now() - interval '1 second'" })} ->> 'zustand' = 'gescheitert'`)} ${chef}
delete from intern.geplante_nachrichten where id = '${u(72)}';
insert into intern.geplante_abschluesse (sender_id, id, art, am) select '${a}', gen_random_uuid(), 'abgebrochen', now() - interval '1 day' from generate_series(1, 2000); ${als(a)}
${pruefe('Auch nach 2000 Vermerken zählt ein Abbruch', `public.geplante_abbrechen('${a}', '${u(73)}') = 'weg' and ${ruf(a, VIELE, 73, KLAR('Kommt zu spät an'))} ->> 'zustand' = 'weg'`)} ${chef}
delete from intern.geplante_abschluesse where sender_id = '${a}' and am = now() - interval '1 day';
${planen(74, VIELE, KLAR('Knapp an der Stunde'))} update intern.geplante_nachrichten set faellig = clock_timestamp() - interval '1 hour' + interval '1 second' where id = '${u(74)}';
create temp table regel on commit drop as select pg_get_functiondef('intern.geplante_erlaubt(uuid,uuid)'::regprocedure) d;
create or replace function intern.geplante_erlaubt(p_chat uuid, p_sender uuid) returns boolean language sql volatile security definer set search_path = '' as $f$ select pg_sleep(1.3)::text = '' $f$;
${lauf} ${pruefe('Stundengrenze während der Prüfung überschritten: geht nicht hinaus', `not ${da(74)} and ${grund(74)} = 'verspaetet'`)} do $$ begin execute (select d from regel); end $$; delete from intern.geplante_nachrichten where id = '${u(74)}';
update intern.geplante_abschluesse set am = now() - interval '8 days' where id = '${u(70)}'; ${lauf}
${pruefe('Vermerk geht nach sieben Tagen, der jüngere bleibt', `not exists (select 1 from intern.geplante_abschluesse where id = '${u(70)}') and exists (select 1 from intern.geplante_abschluesse where id = '${u(20)}' and sender_id = '${a}')`)}
delete from public.messages where id = '${u(71)}'; ${als(a)}
${pruefe('Zugestellt und gelöscht: Wiederholung meldet zugestellt', `${ruf(a, VIELE, 71, KLAR('x'))} ->> 'zustand' = 'zugestellt'`)} ${chef}

-- Zustellen
${planen(30, ZWEI, ZU())} ${faellig(30)}
insert into public.user_settings (user_id, schluessel, wert) values ('${a}', 'nachrichtenFrist', 'Nach 24 Stunden') on conflict (user_id, schluessel) do update set wert = excluded.wert;
${lauf} ${lauf}
${pruefe('Zugestellt mit beiden Kuverts, Plan weg', `${da(30)} and (select count(*) from public.message_keys where message_id = '${u(30)}') = 2 and not exists (select 1 from intern.geplante_nachrichten where id = '${u(30)}')`)}
${pruefe('Sendezeit ist die geplante', `(select abs(extract(epoch from created_at - krypto_gesendet_am)) < 300 and sender_id = '${a}' from public.messages where id = '${u(30)}')`)}
${pruefe('Löschfrist zählt ab Zustellung', `(select selbstloeschung_am = now() + interval '24 hours' from public.messages where id = '${u(30)}')`)}
${pruefe('Jetzt erst ungelesen und oben', `(select updated_at = now() from public.chats where id = '${ZWEI}') and not (select is_read from public.chat_members where chat_id = '${ZWEI}' and user_id = '${b}')`)}
${pruefe('Markierung steht', `exists (select 1 from public.markierungen where quelle_id = '${u(30)}' and markiert_id = '${b}')`)}
delete from public.user_settings where user_id = '${a}' and schluessel = 'nachrichtenFrist';
${als(b)} ${pruefe('Empfänger liest Nachricht und Kuvert', `${da(30)} and exists (select 1 from public.message_keys where message_id = '${u(30)}')`)} ${chef}
${als(a)} ${pruefe('Abbrechen danach sagt es', `public.geplante_abbrechen('${a}', '${u(30)}') = 'zugestellt'`)}
${pruefe('Wiederholtes Planen danach sagt es', `${ruf(a, ZWEI, 30, ZU())} ->> 'zustand' = 'zugestellt'`)} ${chef}
delete from public.messages where chat_id = '${ZWEI}';
${planen(31, ZWEI, ZU())} ${faellig(31, '4 minutes')} ${lauf}
${pruefe('4 Minuten Verspätung geht verschlüsselt noch, mit wahrer Zustellzeit', `(select created_at >= now() from public.messages where id = '${u(31)}')`)}
${planen(59, ZWEI, ZU())} ${faellig(59, '6 minutes')} ${lauf}
${pruefe('Verschlüsselt über 5 Minuten: gescheitert statt rückdatiert', `not ${da(59)} and ${grund(59)} = 'verspaetet'`)}
${planen(60, VIELE, KLAR('Zwanzig'))} ${faellig(60, '20 minutes')} ${lauf} ${pruefe('Unverschlüsselt gehen 20 Minuten', da(60))}
${planen(32, ZWEI, ZU())} ${faellig(32, '61 minutes')} ${lauf}
${pruefe('Über eine Stunde nicht mehr', `not ${da(32)} and ${grund(32)} = 'verspaetet'`)}
${planen(33, VIELE, KLAR('Hallo Gruppe geplant'))} ${faellig(33)} ${lauf}
${pruefe('Gruppe: Klartext, alle ungelesen', `(select text = 'Hallo Gruppe geplant' and krypto = 0 and created_at between now() and now() + interval '1 minute' from public.messages where id = '${u(33)}') and (select count(*) from public.chat_members where chat_id = '${VIELE}' and not is_read) = 2`)}
-- Codex Runde 2: Geleert, gelesen oder Neueres kurz vor der Zustellung. Sie steht trotzdem dahinter.
${planen(61, ZWEI, ZU())}
insert into public.messages (id, chat_id, sender_id, text, created_at) values ('${u(62)}', '${ZWEI}', '${b}', 'Neuer', now() - interval '10 seconds');
update public.chat_members set geleert_bis = now() - interval '1 second', last_read_at = now() - interval '1 second' where chat_id = '${ZWEI}';
${faellig(61, '4 minutes')} ${lauf}
${pruefe('Nach Neuerem, Geleertem und Gelesenem', `(select m.created_at > n.created_at and not exists (select 1 from public.chat_members c where c.chat_id = m.chat_id and (c.geleert_bis >= m.created_at or c.last_read_at >= m.created_at and c.user_id = '${b}')) from public.messages m, public.messages n where m.id = '${u(61)}' and n.id = '${u(62)}')`)}
update public.chat_members set geleert_bis = null, last_read_at = null where chat_id = '${ZWEI}';
delete from public.messages where chat_id = '${ZWEI}';

-- Zwei Absender zur selben Minute, beide verspätet: Folge des Planens
${planen(69, ZWEI, ZU())}
${als(b)} ${pruefe('b plant im selben Chat', `${ruf(b, ZWEI, 64, ZU({ absender: K(2) }))} ->> 'zustand' = 'geplant'`)} ${chef}
${faellig(69, '4 minutes')} ${faellig(64, '4 minutes')}
update intern.geplante_nachrichten set erstellt = now() - interval '1 hour' where id = '${u(69)}'; ${lauf}
${pruefe('Zwei Absender zur selben Minute in Planfolge', `(select created_at from public.messages where id = '${u(69)}') < (select created_at from public.messages where id = '${u(64)}')`)}
delete from public.messages where chat_id = '${ZWEI}';

-- Antwort verloren, Termin vorbei: Die Wiederholung erfährt, dass sie da ist
${planen(65, VIELE, KLAR('Antwort verloren'))} ${faellig(65)} ${lauf} ${als(a)}
${pruefe('Wiederholung nach dem Termin: zugestellt', `${ruf(a, VIELE, 65, KLAR('Antwort verloren'), { wann: "now() - interval '1 minute'" })} ->> 'zustand' = 'zugestellt'`)} ${chef}

-- Das Gegenüber geht, ein neues kommt: Der alte Plan ist nicht für diese Person
delete from public.krypto_schluessel where user_id = '${b}'; ${planen(66, ZWEI, KLAR('Nur fuer b'))}
delete from public.chat_members where chat_id = '${ZWEI}' and user_id = '${b}';
delete from public.krypto_schluessel where user_id = '${c}';
insert into public.chat_members (chat_id, user_id) values ('${ZWEI}','${c}');
update public.chats set anfrage_zustand = 'angenommen', anfrage_von = null where id = '${ZWEI}'; ${als(a)}
${verboten('Alter Plan nicht für das neue Gegenüber änderbar', `perform ${ruf(a, ZWEI, 66, KLAR('Nur fuer b'), { version: 1 })}`)} ${chef}
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${SC}','${c}','p192c','${K(3)}'); ${als(a)}
${pruefe('Auffrischen verschließt nicht für das neue Gegenüber', `(select x ->> 'neu_verschliessen' = 'false' from jsonb_array_elements(public.geplante_nachrichten('${a}', '${SA}', '${ZWEI}')) x where x ->> 'id' = '${u(66)}')`)} ${chef}
delete from public.krypto_schluessel where user_id = '${c}'; ${faellig(66)} ${lauf}
${pruefe('Neues Gegenüber bekommt den alten Plan nicht', `not ${da(66)} and ${grund(66)} = 'empfang'`)}
${als(a)} ${verboten('Gescheiterter Plan bindet sich nicht ans neue Gegenüber', `perform ${ruf(a, ZWEI, 66, KLAR('Nur fuer b'), { version: 1 })}`)}
${pruefe('… die Wiederholung ohne Fassung meldet nur, dass er gescheitert ist', `${ruf(a, ZWEI, 66, KLAR('Nur fuer b'))} ->> 'zustand' = 'gescheitert'`)} ${chef}
delete from public.chat_members where chat_id = '${ZWEI}' and user_id = '${c}';
insert into public.chat_members (chat_id, user_id) values ('${ZWEI}','${b}');
update public.chats set anfrage_zustand = 'angenommen', anfrage_von = null where id = '${ZWEI}';
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${SB}','${b}','p192b','${K(2)}'), ('${SC}','${c}','p192c','${K(3)}');
delete from intern.geplante_nachrichten where chat_id = '${ZWEI}';

-- Gleiche Minute: Folge des Planens, nicht der Kennung; auch bei 4 Minuten Verspätung
${[[36, 37, VIELE, KLAR('Folge'), '1 second'], [38, 39, ZWEI, ZU(), '4 minutes']].map(([x, y, chat, paket, vor]) => `${planen(y, chat, paket)} ${planen(x, chat, paket)} ${faellig(x, vor)} ${faellig(y, vor)}
update intern.geplante_nachrichten set erstellt = now() - interval '1 hour' where id = '${u(y)}'; ${lauf}
${pruefe(`Zwei zur selben Minute in Planfolge (${vor})`, `(select created_at from public.messages where id = '${u(y)}') < (select created_at from public.messages where id = '${u(x)}')`)}`).join('')}
${planen(55, VIELE, KLAR(`Hallo ${pruefHandle} geplant`))} ${faellig(55)} ${lauf}
${pruefe('Gruppe: @ im Klartext markiert auch ohne Sitzung', `exists (select 1 from public.markierungen where quelle_id = '${u(55)}' and markiert_id = '${b}')`)}
-- Zwei Konten, dieselbe Kennung: einer geht hinaus, der andere scheitert sichtbar
${planen(57, VIELE, KLAR('von a'))} ${als(b)} ${pruefe('Zweites Konto plant dieselbe Kennung', `${ruf(b, VIELE, 57, KLAR('von b'))} ->> 'zustand' = 'geplant'`)} ${chef}
${faellig(57)} ${lauf} ${lauf} ${lauf}
${pruefe('Gleiche Kennung: genau eine Nachricht, der andere Plan steht als gescheitert da', `(select count(*) = 1 from public.messages where id = '${u(57)}') and (select count(*) = 1 and bool_and(grund = 'fehler') from intern.geplante_nachrichten where id = '${u(57)}')`)}
delete from intern.geplante_nachrichten where id = '${u(57)}';
-- Ein defekter Plan neben einem guten
${planen(34, VIELE, KLAR('stoert'))} ${planen(35, VIELE, KLAR('geht'))} ${faellig(34, '2 seconds')} ${faellig(35)}
create function pg_temp.stoeren() returns trigger language plpgsql as $s$ begin if new.text = 'stoert' then raise exception 'Probe'; end if; return new; end $s$;
create trigger probe192 before insert on public.messages for each row execute function pg_temp.stoeren();
${lauf} ${pruefe('Der gute geht trotzdem', `${da(35)} and not ${da(34)} and (select versuche = 1 and zustand = 'geplant' from intern.geplante_nachrichten where id = '${u(34)}')`)}
${lauf} ${lauf} ${pruefe('Nach drei Versuchen steht es beim Absender', `${grund(34)} = 'fehler'`)}
drop trigger probe192 on public.messages;

-- Bei der Zustellung geprüft, nicht nur beim Planen
${[[a, b, 'Ich blockiere'], [b, a, 'Ich werde blockiert']].map(([x, y, n]) => scheitert(n, `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${x}','${y}','messenger')`, `delete from public.blocks where user_id = '${x}'`)).join('')}
${scheitert('Nachrichten abgeschaltet', `insert into public.visibility_settings (user_id, bereich, stufe) values ('${b}','dm','niemand')`, `delete from public.visibility_settings where user_id = '${b}' and bereich = 'dm'`)}
${scheitert('Anfrage abgelehnt', `update public.chats set anfrage_zustand = 'abgelehnt', anfrage_von = '${a}' where id = '${ZWEI}'`, `update public.chats set anfrage_zustand = 'angenommen', anfrage_von = null where id = '${ZWEI}'`)}
${scheitert('Konto gesperrt', `insert into public.profile_bans (user_id, bereich, grund) values ('${a}','alles','Probe 192')`, `delete from public.profile_bans where user_id = '${a}'`)}
${scheitert('Alter wird geprüft', `create temp table merk on commit drop as select status from public.konto_alter where user_id = '${a}'; update public.konto_alter set status = 'alter_pruefen' where user_id = '${a}'`, `update public.konto_alter set status = (select status from merk) where user_id = '${a}'; drop table merk`)}
${scheitert('Gegenüber hat den Chat verlassen', `delete from public.chat_members where chat_id = '${ZWEI}' and user_id = '${b}'`, `insert into public.chat_members (chat_id, user_id) values ('${ZWEI}','${b}'); update public.chats set anfrage_zustand = 'angenommen', anfrage_von = null where id = '${ZWEI}'`)}
${scheitert('Mein Geräteschlüssel ist weg', `update public.krypto_schluessel set oeffentlich = '${K(9)}' where id = '${SA}'`, `update public.krypto_schluessel set oeffentlich = '${K(1)}' where id = '${SA}'`, 'schluessel')}
${scheitert('Gleiche Kennung, neuer Schlüssel beim Gegenüber', `update public.krypto_schluessel set oeffentlich = '${K(8)}' where id = '${SB}'`, `update public.krypto_schluessel set oeffentlich = '${K(2)}' where id = '${SB}'`, 'schluessel')}
${scheitert('Schlüssel des Gegenübers gelöscht', `delete from public.krypto_schluessel where id = '${SB}'`, `insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${SB}','${b}','p192b','${K(2)}')`, 'schluessel')}
${als(a)} ${pruefe('Gescheitertes lässt sich neu planen', `${ruf(a, ZWEI, 101, ZU(), { version: 1 })} ->> 'zustand' = 'geplant'`)} ${chef}
${pruefe('… und gilt wieder als geplant', `(select zustand = 'geplant' and grund is null and versuche = 0 from intern.geplante_nachrichten where id = '${u(101)}')`)}
update intern.geplante_nachrichten set geaendert = now() - interval '31 days' where zustand = 'gescheitert' and sender_id = '${a}';
${lauf} ${pruefe('Gescheitertes geht nach 30 Tagen', `not exists (select 1 from intern.geplante_nachrichten where sender_id = '${a}' and zustand = 'gescheitert')`)}

-- Klartextplan, dann meldet das Gegenüber ein Gerät an
delete from public.messages where chat_id = '${ZWEI}'; delete from public.krypto_schluessel where id = '${SB}';
${planen(40, ZWEI, KLAR())}
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${SB}','${b}','p192b','${K(2)}');
${als(a)} ${pruefe('Liste verlangt neues Verschließen', `(select (x ->> 'neu_verschliessen')::boolean from jsonb_array_elements(public.geplante_nachrichten('${a}', '${SA}', '${ZWEI}')) x where x ->> 'id' = '${u(40)}')`)} ${chef}
${faellig(40)} ${lauf} ${pruefe('Klartext geht nicht offen hinaus', `not ${da(40)} and ${grund(40)} = 'schluessel'`)}

-- Neues Gerät zwischen Planen und Zustellen
${planen(41, ZWEI, ZU())}
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${SB2}','${b}','p192b2','${K(5)}');
${als(a)} ${pruefe('Neues Gerät: vorher neu verschließen', `(select (x ->> 'neu_verschliessen')::boolean from jsonb_array_elements(public.geplante_nachrichten('${a}', '${SA}', '${ZWEI}')) x where x ->> 'id' = '${u(41)}')`)} ${chef}
${faellig(41)} ${lauf} ${pruefe('Pünktlich an die alten Geräte', `${da(41)} and (select count(*) from public.message_keys where message_id = '${u(41)}') = 2`)}
${als(a)}
${pruefe('Absendergerät erfährt, was fehlt', `(select x -> 'geraete' = '[{"id":"${SB2}","oeffentlich":"${K(5)}"}]'::jsonb and x -> 'kuvert' ->> 'chiffre' = 'c' from jsonb_array_elements(public.geplante_nachtraege('${a}', '${SA}')) x where x ->> 'id' = '${u(41)}')`)}
insert into public.message_keys (message_id, schluessel_id, nonce, chiffre) values ('${u(41)}', '${SB2}', 'n', 'c');
${pruefe('Danach fehlt nichts mehr', `public.geplante_nachtraege('${a}', '${SA}') = '[]'::jsonb`)} ${chef}
${als(b)} ${pruefe('Andere sehen keine Nachträge', `public.geplante_nachtraege('${b}', '${SB}') = '[]'::jsonb`)}
${verboten('… auch nicht mit meiner Kennung', `perform public.geplante_nachtraege('${a}', '${SA}')`)} ${chef}

-- Verlassen, Auskunft, Zurücksetzen, Löschen
${planen(50, VIELE, KLAR('Geht mit dem Austritt'))}
${als(a)} delete from public.chat_members where chat_id = '${VIELE}' and user_id = '${a}'; ${chef}
${pruefe('Verlassen nimmt Pläne mit', `not exists (select 1 from intern.geplante_nachrichten where id = '${u(50)}')`)}
insert into public.chat_members (chat_id, user_id) values ('${VIELE}','${a}');
${planen(51, VIELE, KLAR('Auskunft 192'))} ${planen(52, ZWEI, ZU())}
${als(a)} ${pruefe('Auskunft nennt Pläne ohne Kuverts', `position('Auskunft 192' in (public.meine_daten() -> 'geplante_nachrichten')::text) > 0 and position('kuverts' in (public.meine_daten() -> 'geplante_nachrichten')::text) = 0`)}
${als(b)} ${pruefe('Fremde Auskunft schweigt', `position('Auskunft 192' in public.meine_daten()::text) = 0`)} ${chef}
${als(a)} do $t$ begin perform public.zuruecksetzen('${a}'); end $t$; ${chef}
${pruefe('Zurücksetzen räumt Pläne ab', `not exists (select 1 from intern.geplante_nachrichten where sender_id = '${a}') and not exists (select 1 from intern.geplante_abschluesse where sender_id = '${a}')`)}
insert into public.chats (id, is_group, created_by, bereich) values ('${u(4)}', true, '${b}', 'messenger');
insert into public.chat_members (chat_id, user_id) values ('${u(4)}','${a}'), ('${u(4)}','${b}');
${planen(53, u(4), KLAR('Loeschung 192'))}
do $t$ begin perform public.konto_loeschen_ausfuehren('${a}'); end $t$;
${pruefe('Kontolöschung nimmt Pläne mit', `not exists (select 1 from intern.geplante_nachrichten where sender_id = '${a}' or text = 'Loeschung 192')`)}
insert into public.chats (id, is_group, created_by, bereich, anfrage_zustand) values ('${u(5)}', false, '${b}', 'messenger', 'angenommen');
insert into public.chat_members (chat_id, user_id) values ('${u(5)}','${b}'), ('${u(5)}','${c}');
update public.chats set anfrage_zustand = 'angenommen' where id = '${u(5)}';
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${u(16)}','${b}','p192x','${K(6)}'), ('${u(17)}','${c}','p192y','${K(7)}');
${als(b)} ${pruefe('Plan an ein Konto, das gleich gelöscht wird', `${ruf(b, u(5), 54, ZU({ absender: K(6), kuverts: [kuvert(u(16), K(6)), kuvert(u(17), K(7))], markiert: [] }))} ->> 'zustand' = 'geplant'`)} ${chef}
do $t$ begin perform public.konto_loeschen_ausfuehren('${c}'); end $t$; ${faellig(54)} ${lauf}
${pruefe('Gegenüber gelöscht: nichts geht hinaus, kein Klartext bleibt', `not ${da(54)} and not exists (select 1 from intern.geplante_nachrichten where id = '${u(54)}' and (zustand = 'geplant' or text <> ''))`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: /./ });
  assert.ok(String(ergebnis?.message).includes(marker), ergebnis?.message ?? JSON.stringify(ergebnis));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 192, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
