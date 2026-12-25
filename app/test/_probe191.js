/**
 * Schema 191 (eigene Angaben zu Kontakten, Nummer in Kontaktkarten). a trägt ein,
 * b ist die eingetragene Person, c liest die Karte. Eigene Testkonten, ausgedachte Angaben. Alles in einer verworfenen Transaktion.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten, PLAETZE } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b, platz } = konten();
// Drittes Konto: das eines anderen Platzes, nur in der verworfenen Transaktion.
const c = PLAETZE[platz === 4 ? 3 : 4].pruefId;
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_191_kontaktangaben.sql'), 'utf8');
let anzahl = 0;
const zaehl = (sql) => { anzahl++; return sql; };
const pruefe = (name, ausdruck) => zaehl(`do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`);
/** Der Befehl muss mit einem der erwarteten Fehler scheitern. */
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
const bild = (n) => `avatars/${a}-191-${n}.jpg`;
const adr = (p) => `public.medien_adresse('${p}')`;
const speichern = (konto, wen, angaben, rest = '') =>
  `perform public.kontakt_speichern('${konto}', '${wen}', '${JSON.stringify(angaben)}'::jsonb${rest})`;
const tu = (befehl) => `do $t$ begin ${befehl}; end $t$;`;
const ANGABEN = { spitzname: 'Probe Spitz', notiz: 'Probe Notiz 191', geburtstag: '--02-29', email: 'probe@beispiel.test', adresse: 'Musterweg 1', firma: 'Muster AG' };
const CHAT = '19100000-0000-4000-8000-000000000001', CHAT2 = '19100000-0000-4000-8000-000000000002';
const KARTE = '19100000-0000-4000-8000-0000000000a1', KARTE2 = '19100000-0000-4000-8000-0000000000a2';
const nummer = (id = KARTE) => `public.kontaktkarten_nummern(array['${id}']::uuid[]) ->> '${id}'`;
const DA = `${nummer()} = '+4915100000191'`, WEG = `${nummer()} is null`;
/** Zustand herstellen, als c lesen, Zustand zurücknehmen. */
const wenn = (name, hin, zurueck, soll = WEG) => `${hin}; ${als(c)} ${pruefe(name, soll)} ${chef} ${zurueck};`;

async function main() {
  const marker = 'Probe 191 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}') and public.ist_testkonto('${c}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}','${c}') or blocked_user_id in ('${a}','${b}','${c}');
delete from public.contacts where user_id in ('${a}','${b}','${c}') and contact_id in ('${a}','${b}','${c}');
delete from public.user_settings where schluessel = 'nummerWeitergeben' and user_id in ('${a}','${b}','${c}');
insert into public.contacts (user_id, contact_id, status, herkunft) values
  ('${a}','${b}','friend','nummer'), ('${b}','${a}','friend','nummer'), ('${a}','${c}','friend','nummer'), ('${c}','${a}','friend','nummer');
insert into storage.objects (bucket_id, name, owner, owner_id) values
  ('media', '${bild(1)}', '${a}', '${a}'), ('media', '${bild(2)}', '${a}', '${a}');
insert into public.chats (id, is_group, created_by) values ('${CHAT}', true, '${a}');
insert into public.chat_members (chat_id, user_id) values ('${CHAT}','${a}'), ('${CHAT}','${c}');

-- 5.2 Eintragen und Lesen
${als(a)}
${tu(speichern(a, b, ANGABEN, `, ${adr(bild(1))}, '${CHAT}', true`))}
${pruefe('Alle Angaben stehen', `exists (select 1 from public.contacts where contact_id = '${b}' and spitzname = 'Probe Spitz' and notiz = 'Probe Notiz 191' and geburtstag = '--02-29' and email = 'probe@beispiel.test' and adresse = 'Musterweg 1' and firma = 'Muster AG')`)}
${pruefe('Bild und Favorit stehen', `exists (select 1 from public.kontakt_bilder where kontakt_id = '${b}' and media_url = ${adr(bild(1))}) and exists (select 1 from public.chat_members where chat_id = '${CHAT}' and user_id = '${a}' and is_favorite)`)}
${verboten('Halbes Speichern', speichern(a, b, { ...ANGABEN, firma: 'Halb' }, `, null, '${CHAT2}', true`), "'P0002'")}
${pruefe('Nach dem Fehler steht noch alles wie vorher', `(select firma from public.contacts where contact_id = '${b}') = 'Muster AG'`)}
${['2023-02-29', '1899-01-01', '--13-01', '01.02.2000', '--02-30'].map((g) => verboten(`Geburtstag ${g}`, speichern(a, b, { geburtstag: g }), "'23514'")).join('\n')}
${verboten('E-Mail ohne @', speichern(a, b, { email: 'keine' }), "'23514'")}
${verboten('Zu lange Adresse', speichern(a, b, { adresse: 'x'.repeat(301) }), "'23514'")}
${verboten('Für ein anderes Konto speichern', speichern(b, a, ANGABEN))}
${verboten('Person ohne Kontakt', speichern(a, a, ANGABEN), "'P0002'")}
${verboten('Fremdes Bild', speichern(a, b, ANGABEN, `, public.medien_adresse('avatars/${b}-191-9.jpg')`), "'42501','23514'")}
${pruefe('Datenauskunft nennt Angaben und Bild', `position('Musterweg 1' in public.meine_daten()::text) > 0 and position('${bild(1)}' in (public.meine_daten() -> 'kontaktbilder')::text) > 0`)}

-- Hochgeladen, nie gespeichert
insert into storage.objects (bucket_id, name, owner, owner_id) values ('media', '${bild(3)}', '${a}', '${a}');
${als(a)}
${tu(`perform public.kontaktbild_vormerken('${a}', ${adr(bild(3))})`)}
${verboten('Fremde Datei vormerken', `perform public.kontaktbild_vormerken('${a}', public.medien_adresse('avatars/${b}-191-9.jpg'))`)}
${verboten('Für ein anderes Konto vormerken', `perform public.kontaktbild_vormerken('${b}', ${adr(bild(3))})`)}
${chef}
${pruefe('Vorgemerkt, frühestens in einer Stunde', `exists (select 1 from public.medien_loeschauftraege where pfad = '${bild(3)}' and frist and hochladen_bis > now() + interval '50 minutes')`)}
${pruefe('Vorher holt es niemand', `not exists (select 1 from public.medien_loeschauftraege_holen(200) h where h.pfad = '${bild(3)}')`)}
update public.medien_loeschauftraege set hochladen_bis = now() - interval '1 second' where pfad = '${bild(3)}';
${als(a)} ${tu(speichern(a, b, ANGABEN, `, ${adr(bild(3))}`))} ${chef}
${pruefe('Gespeichert: bleibt', `not exists (select 1 from public.medien_loeschauftraege_holen(200) h where h.pfad = '${bild(3)}')`)}
${als(a)} ${tu(speichern(a, b, ANGABEN, `, ${adr(bild(1))}`))} ${chef}
${pruefe('Nicht gespeichert: geht weg', `exists (select 1 from public.medien_loeschauftraege_holen(200) h where h.pfad = '${bild(3)}')`)}

-- Die eingetragene Person und Dritte
${[[b, 'Eingetragene Person'], [c, 'Dritte Person']].map(([k, wer]) => `${als(k)}
${pruefe(`${wer} liest keine Zeile`, `not exists (select 1 from public.contacts where user_id = '${a}') and not exists (select 1 from public.contacts where email = 'probe@beispiel.test' or firma = 'Muster AG')`)}
${pruefe(`${wer} liest kein Kontaktbild`, `not exists (select 1 from public.kontakt_bilder where owner_id = '${a}')`)}
update public.contacts set notiz = 'fremd' where user_id = '${a}';
delete from public.contacts where user_id = '${a}';
${pruefe(`${wer}: Auskunft schweigt`, `position('Musterweg 1' in public.meine_daten()::text) = 0`)}
${verboten(`${wer} entfernt nicht für andere`, `perform public.kontakt_entfernen('${a}', '${b}')`)}`).join('\n')}
${chef}
${pruefe('Fremdes Ändern und Löschen wirkt nicht', `(select notiz from public.contacts where user_id = '${a}' and contact_id = '${b}') = 'Probe Notiz 191'`)}
set local role anon;
${verboten('Ohne Anmeldung lesen', `perform 1 from public.contacts`)}
${verboten('Ohne Anmeldung speichern', speichern(a, b, ANGABEN))}
${verboten('Ohne Anmeldung vormerken', `perform public.kontaktbild_vormerken('${a}', '')`)}
${verboten('Ohne Anmeldung nach Nummern fragen', `perform public.kontaktkarten_nummern('{}')`)}
reset role;

-- 5.6 Nummer in der Kontaktkarte: a teilt b an c
update public.profiles set phone = '+4915100000191' where id = '${b}';
${als(a)}
insert into public.messages (id, chat_id, sender_id, text, contact_user_id) values ('${KARTE}', '${CHAT}', '${a}', 'Kontakt', '${b}');
${als(c)} ${pruefe('Ohne Freigabe keine Nummer', WEG)} ${chef}
insert into public.user_settings (user_id, schluessel, wert) values ('${b}', 'nummerWeitergeben', 'aus');
${als(c)} ${pruefe('Freigabe aus: keine Nummer', WEG)} ${chef}
update public.user_settings set wert = 'an' where user_id = '${b}' and schluessel = 'nummerWeitergeben';
${als(c)} ${pruefe('Mit Freigabe steht die Nummer da', DA)}
${pruefe('Über die Profile bleibt sie zu', `not has_column_privilege('authenticated', 'public.profiles', 'phone', 'select')`)} ${chef}
${als(b)} ${pruefe('Wer nicht im Chat ist, bekommt nichts', WEG)} ${chef}
${wenn('Zurückgenommen', `update public.messages set deleted_at = now() where id = '${KARTE}'`, `update public.messages set deleted_at = null where id = '${KARTE}'`)}
${wenn('Abgelaufen', `alter table public.messages disable trigger nachrichtenfrist; update public.messages set selbstloeschung_am = now() - interval '1 second' where id = '${KARTE}'`, `update public.messages set selbstloeschung_am = null where id = '${KARTE}'; alter table public.messages enable trigger nachrichtenfrist`)}
${wenn('Chat geleert', `update public.chat_members set geleert_bis = now() + interval '1 second' where chat_id = '${CHAT}' and user_id = '${c}'`, `update public.chat_members set geleert_bis = null where chat_id = '${CHAT}' and user_id = '${c}'`)}
${wenn('Bei mir gelöscht', `insert into public.nachrichten_verborgen (message_id, user_id) values ('${KARTE}', '${c}')`, `delete from public.nachrichten_verborgen where message_id = '${KARTE}'`)}
${wenn('Community-Chat', `update public.chats set bereich = 'community' where id = '${CHAT}'`, `update public.chats set bereich = 'messenger' where id = '${CHAT}'`)}
${wenn('Absender kennt die Nummer nicht mehr', `update public.contacts set herkunft = 'anfrage' where user_id = '${b}' and contact_id = '${a}'`, `update public.contacts set herkunft = 'nummer' where user_id = '${b}' and contact_id = '${a}'`)}
${wenn('Geteilte Person blockiert Leser', `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}','${c}','messenger')`, `delete from public.blocks where user_id = '${b}'`)}
${wenn('Leser blockiert geteilte Person', `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${c}','${b}','messenger')`, `delete from public.blocks where user_id = '${c}'`)}
${als(c)} ${pruefe('Danach wieder da', DA)}
-- Angriff: c baut selbst eine Karte auf b, ohne dessen Nummer zu haben
insert into public.messages (id, chat_id, sender_id, text, contact_user_id) values ('${KARTE2}', '${CHAT}', '${c}', 'Kontakt', '${b}');
${pruefe('Selbst gebaute Karte verrät keine Nummer', `${nummer(KARTE2)} is null`)} ${chef}

-- 5.3 / 5.4 Entfernen, Blockieren, Zurücksetzen, Löschen
${als(a)} ${tu(speichern(a, b, ANGABEN, `, ${adr(bild(2))}`))} ${chef}
${pruefe('Ersetztes Bild ist zum Löschen vorgemerkt', `exists (select 1 from public.medien_loeschauftraege where pfad = '${bild(1)}' and frist)`)}
${pruefe('Neues Bild gilt als benutzt, altes nicht', `public.bunny_medium_referenziert('${bild(2)}') and not public.bunny_medium_referenziert('${bild(1)}')`)}
${als(a)} ${tu(`perform public.kontakt_entfernen('${a}', '${b}')`)}
${pruefe('Kontakt, Angaben und Bild sind weg, der Chat bleibt', `not exists (select 1 from public.contacts where contact_id = '${b}') and not exists (select 1 from public.kontakt_bilder where kontakt_id = '${b}') and exists (select 1 from public.chats where id = '${CHAT}')`)}
${verboten('Zweimal entfernen', `perform public.kontakt_entfernen('${a}', '${b}')`, "'P0002'")} ${chef}
${pruefe('Auch die Datei ist vorgemerkt', `exists (select 1 from public.medien_loeschauftraege where pfad = '${bild(2)}')`)}
insert into public.contacts (user_id, contact_id, status, herkunft, email) values ('${a}','${b}','friend','nummer','probe@beispiel.test');
${als(a)} do $t$ begin perform public.zuruecksetzen('${a}'); end $t$; ${chef}
${pruefe('Zurücksetzen leert die Angaben', `not exists (select 1 from public.contacts where user_id = '${a}' and email is not null)`)}
insert into public.contacts (user_id, contact_id, status, herkunft, email) values ('${a}','${b}','friend','nummer','probe@beispiel.test')
  on conflict (user_id, contact_id) do update set email = excluded.email;
do $t$ begin perform public.konto_loeschen_ausfuehren('${a}'); end $t$;
${pruefe('Kontolöschung nimmt die Angaben mit', `not exists (select 1 from public.contacts where user_id = '${a}' or email = 'probe@beispiel.test')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: /./ });
  assert.ok(String(ergebnis?.message).includes(marker), ergebnis?.message ?? JSON.stringify(ergebnis));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 191, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
