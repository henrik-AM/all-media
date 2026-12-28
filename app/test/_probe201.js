/** Schema 201 (Codex-Befunde zum Messenger-Feedback Dezember 2026, Kasten 5). Eigene Testkonten, verworfene Transaktion. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');
const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_201_export_kontakt_kuverts.sql'), 'utf8');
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
const n = (z) => `20100000-0000-4000-8000-0000000000${z}`;
const GRUPPE = n('01'), ZWEI = n('02'), ALT1 = n('11'), ALT2 = n('12'), NEU = n('13'), KA = n('21'), KB = n('22'), KARTE = n('31'), HALB = n('32'), ZWEITE = n('33');
const ENDE = `'2025-12-31 23:00+00'::timestamptz`;
const leeren = (stand, chat = GRUPPE) => `perform public.chat_leeren_geprueft('${chat}', ${ENDE}, ${stand})`;
const STAND = `(select jsonb_object_agg(id, edited_at) from public.messages where chat_id = '${GRUPPE}' and created_at <= ${ENDE})`;
const nachricht = (id, mehr = {}) => `'${JSON.stringify({ id, chat_id: ZWEI, sender_id: a, text: '', krypto: 1, chiffre: 'x', krypto_nonce: 'x', absender_schluessel: 'x', contact_user_id: b, ...mehr })}'::jsonb`;
const kuverts = (...ids) => `'${JSON.stringify(ids.map((schluessel_id) => ({ schluessel_id, nonce: 'n', chiffre: 'c' })))}'::jsonb`;
const da = (id) => `(select count(*) from public.messages where id = '${id}')`;
const PFAD = `avatars/${a}-201-kontakt.jpg`;

async function main() {
  const marker = 'Probe 201 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}') or blocked_user_id in ('${a}','${b}');
delete from public.contacts where user_id in ('${a}','${b}') and contact_id in ('${a}','${b}');
insert into public.chats (id, is_group, created_by) values ('${GRUPPE}', true, '${a}'), ('${ZWEI}', false, '${a}');
insert into public.chat_members (chat_id, user_id) values ('${GRUPPE}','${a}'), ('${GRUPPE}','${b}'), ('${ZWEI}','${a}'), ('${ZWEI}','${b}');
insert into public.messages (id, chat_id, sender_id, text, created_at) values
  ('${ALT1}','${GRUPPE}','${b}','Alt eins','2025-05-01'), ('${ALT2}','${GRUPPE}','${b}','Alt zwei','2025-06-01'), ('${NEU}','${GRUPPE}','${b}','Neu', now());

-- 1. Leeren nach dem Export
create temp table stand as select ${STAND} as s; grant select on stand to authenticated;
${als(b)}
update public.messages set text = 'Alt zwei, geändert', edited_at = now() where id = '${ALT2}';
${als(a)}
${verboten('Seit dem Export bearbeitet', leeren('(select s from stand)'), "'PT409'")}
${pruefe('… nichts geleert', `(select geleert_bis from public.chat_members where chat_id = '${GRUPPE}' and user_id = '${a}') is null`)}
${verboten('Ohne Stand', leeren('null'), "'22023'")}
${chef}
delete from public.messages where id = '${ALT1}';
-- Was der Export auslässt oder dieses Konto nicht sieht, hält das Leeren nicht auf
-- Die Frist setzt sonst nur ein Auslöser, und nie in die Vergangenheit.
alter table public.messages disable trigger user;
insert into public.messages (id, chat_id, sender_id, text, created_at, deleted_at, selbstloeschung_am) values
  ('${n('14')}','${GRUPPE}','${b}','','2025-07-01', now(), null), ('${n('15')}','${GRUPPE}','${b}','Abgelaufen','2025-07-02', null, now() - interval '1 minute'), ('${n('16')}','${GRUPPE}','${b}','Verborgen','2025-07-03', null, null);
alter table public.messages enable trigger user;
insert into public.nachrichten_verborgen (user_id, message_id) values ('${a}','${n('16')}');
truncate stand; insert into stand select jsonb_build_object('${ALT2}', edited_at) from public.messages where id = '${ALT2}';
-- Codex Runde 3: nach dem Sichern kommt eine Nachricht aus demselben Zeitraum an
insert into public.messages (id, chat_id, sender_id, text, created_at) values ('${n('17')}','${GRUPPE}','${b}','Spät zugestellt','2025-12-31 22:59+00');
${als(a)} ${verboten('Nach dem Sichern kam eine dazu', leeren('(select s from stand)'), "'PT409'")} ${chef}
delete from public.messages where id = '${n('17')}';
${als(a)}
do $t$ begin ${leeren('(select s from stand)')}; end $t$;
${pruefe('Neuer Stand: Vorjahre geleert, dieses Jahr nicht', `(select geleert_bis from public.chat_members where chat_id = '${GRUPPE}' and user_id = '${a}') = ${ENDE}`)}
${chef}
${pruefe('Beim Gegenüber bleibt alles', `(select geleert_bis from public.chat_members where chat_id = '${GRUPPE}' and user_id = '${b}') is null`)}
delete from public.chat_members where chat_id = '${GRUPPE}' and user_id = '${b}';
${als(b)}
${verboten('Fremder Chat', leeren(`'{}'::jsonb`))}

-- 2. Nachricht samt Schlüsseln, erste Nachricht einer Anfrage
${chef}
update public.chats set anfrage_zustand = 'wartet', anfrage_von = '${a}' where id = '${ZWEI}';
delete from intern.anfrage_verbraucht where von = '${a}' and an = '${b}';
insert into public.krypto_schluessel (id, user_id, geraet, oeffentlich) values ('${KA}','${a}','probe201a','pa'), ('${KB}','${b}','probe201b','pb');
${als(a)}
${verboten('Ein Schlüssel passt nicht', `perform public.nachricht_mit_kuverts(${nachricht(HALB)}, ${kuverts(KA, n('99'))})`, "'42501','23503'")}
${verboten('Ohne Schlüssel', `perform public.nachricht_mit_kuverts(${nachricht(HALB)}, '[]'::jsonb)`, "'22023'")}
${verboten('Unverschlüsselt', `perform public.nachricht_mit_kuverts(${nachricht(HALB, { krypto: 0 })}, ${kuverts(KA)})`, "'22023'")}
${verboten('Im Namen anderer', `perform public.nachricht_mit_kuverts(${nachricht(HALB, { sender_id: b })}, ${kuverts(KA)})`)}
${pruefe('Gescheitert: keine Nachricht', `${da(HALB)} = 0`)}
${chef}
${pruefe('Gescheitert: Die eine Nachricht ist nicht verbraucht', `not exists (select 1 from intern.anfrage_verbraucht where von = '${a}' and an = '${b}')`)}
${als(a)}
do $t$ begin perform public.nachricht_mit_kuverts(${nachricht(KARTE)}, ${kuverts(KA, KB)}); end $t$;
${pruefe('Zweiter Versuch geht hinaus', `${da(KARTE)} = 1`)}
${pruefe('Wiederholung mit derselben Kennung: dieselbe Antwort', `public.nachricht_mit_kuverts(${nachricht(KARTE)}, ${kuverts(KA, KB)}) ->> 'id' = '${KARTE}'`)}
${verboten('Eine weitere vor der Annahme', `perform public.nachricht_mit_kuverts(${nachricht(ZWEITE)}, ${kuverts(KA, KB)})`)}
${chef}
${pruefe('Genau eine Nachricht mit zwei Schlüsseln', `(select count(*) from public.messages where chat_id = '${ZWEI}') = 1 and (select count(*) from public.message_keys where message_id = '${KARTE}') = 2`)}

-- 2b. Fenster vor dem Deploy: Die alte App sendet Nachricht und Schlüssel einzeln und leert ohne Vergleich, wie bisher
update public.chats set anfrage_zustand = 'angenommen' where id = '${ZWEI}';
${als(a)}
do $t$ begin
  insert into public.messages (id, chat_id, sender_id, text, krypto, chiffre, krypto_nonce, absender_schluessel) values ('${n('18')}','${ZWEI}','${a}','',1,'x','x','x');
  insert into public.message_keys (message_id, schluessel_id, nonce, chiffre) values ('${n('18')}','${KA}','n','c'), ('${n('18')}','${KB}','n','c');
  perform public.chat_leeren('${ZWEI}', '2025-01-01'::timestamptz);
end $t$;
${pruefe('Alte App: einzeln senden und leeren geht weiter', `${da(n('18'))} = 1 and (select geleert_bis from public.chat_members where chat_id = '${ZWEI}' and user_id = '${a}') = '2025-01-01'::timestamptz`)}
${chef}

-- 3. Kontaktbild
insert into public.medien_loeschauftraege (pfad, bunny, hochladen_bis) values ('${PFAD}', true, now() + interval '1 hour');
${pruefe('Hochladen abgeschlossen', `public.kontaktbild_upload_abschliessen('${PFAD}', '${a}', 'image/jpeg', 10, repeat('0', 64))`)}
${pruefe('… und zugleich zum Aufräumen vorgemerkt', `exists (select 1 from public.medien_objekte where pfad = '${PFAD}' and owner_id = '${a}') and exists (select 1 from public.medien_loeschauftraege where pfad = '${PFAD}' and frist and hochladen_bis > now() + interval '50 minutes')`)}
${verboten('Anderer Ordner', `perform public.kontaktbild_upload_abschliessen('posts/x.jpg', '${a}', 'image/jpeg', 10, 'x')`, "'22023'")}
${als(a)}
${verboten('Nicht für Nutzer', `perform public.kontaktbild_upload_abschliessen('${PFAD}', '${a}', 'image/jpeg', 10, 'x')`)}

-- Ohne Anmeldung
reset role; set local role anon;
${verboten('Ohne Anmeldung leeren', leeren(`'{}'::jsonb`))}
${verboten('Ohne Anmeldung senden', `perform public.nachricht_mit_kuverts('{}'::jsonb, '[]'::jsonb)`)}
reset role;
do $$ begin raise exception '${marker}'; end $$;`;
  // Der gewollte Fehler am Ende verwirft alles und belegt, dass jede Zeile lief.
  const r = await frage(sql, { erwarteterFehler: /./ }).catch((e) => e);
  assert.ok(String(r?.message ?? JSON.stringify(r)).includes(marker), 'Probe lief nicht bis zum Ende: ' + String(r?.message ?? JSON.stringify(r)).slice(0, 300));
  console.log(` ${anzahl} von ${anzahl} Prüfungen bestanden (Schema 201, verworfen)`);
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
