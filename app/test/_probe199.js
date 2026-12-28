/**
 * Schema 199 (OF Allein 22): die eine Nachricht vor der Annahme je Paar statt je
 * Chat, Anruf ohne leere Anfrage, Zeitraum des Spendenziels aus der Datenbank.
 * Eigene Testkonten, alles in einer verworfenen Transaktion (Schemas 197 und 198 gehen mit).
 *
 * ALT=1 misst dieselben Prüfungen ohne Schema 199 und listet, was dort fehlt.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const ALT = process.env.ALT === '1', SAMMELN = ALT || !!process.env.S199;
const { partnerId: a, pruefId: b } = konten();
const c = ['3baafacd-bbdb-40fb-8ef4-a4e365ae00c4', 'cf188d34-1c06-4032-baaa-fddc1962f1e5'].find((x) => x !== a); // @test oder @test2, eigene Testkonten
const datei = (n) => fs.readFileSync(path.join(__dirname, '../..', n), 'utf8');
const S197 = datei('SUPABASE_SCHEMA_197_sperren_und_rechte.sql') + datei('SUPABASE_SCHEMA_198_kanal_stern_zuschauer_wortfilter.sql'), S199 = process.env.S199 ? fs.readFileSync(process.env.S199, 'utf8') : datei('SUPABASE_SCHEMA_199_anfrage_und_spendenzeitraum.sql'); // S199=<Datei>: ältere Fassung messen
let anzahl = 0;
const merke = (name) => (SAMMELN ? `insert into rot values ($n$${name}$n$);` : `raise exception 'FEHLT: %', $n$${name}$n$;`);
const pruefe = (name, ausdruck) => { anzahl++; return `do $p$ declare w boolean; begin begin w := (${ausdruck}); exception when others then w := false; end; if not coalesce(w, false) then ${merke(name)} end if; end $p$;\n`; };
const verboten = (name, befehl, code, satz) => { anzahl++; return `do $p$ declare c text := 'kein Fehler'; s text := ''; begin
  begin ${befehl}; raise exception 'ging durch' using errcode = 'PX199'; exception when others then c := sqlstate; s := sqlerrm; end;
  if c <> '${code}' ${satz ? `or s <> $s$${satz}$s$` : ''} then ${merke(name)} end if; end $p$;\n`; };
/** Muss gehen; ohne Schema darf es scheitern, ohne den Rest abzubrechen. */
const geht = (name, befehl) => { anzahl++; return `do $p$ declare f text; begin begin ${befehl}; exception when others then f := sqlerrm; end; if f is not null then ${SAMMELN ? merke(name) : `raise exception 'FEHLT: % (%)', $n$${name}$n$, f;`} end if; end $p$;\n`; };
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;
const u = (n) => `19900000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WARTE = 'Warte, bis die Anfrage angenommen wurde.', ZUERST = 'Schreib zuerst eine Nachricht';

const paar = (x, wer = 'user_id') => `((${wer} = '${a}' and ${x} = '${b}') or (${wer} = '${b}' and ${x} = '${a}'))`;
const chatsMit = `(select c.id from public.chats c where not c.is_group and c.bereich = 'community' and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = '${a}') and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = '${b}'))`;
const offene = `(select count(*) from public.notifications where user_id = '${b}' and actor_id = '${a}' and art = 'anfrage')`;
/** Alles zwischen den beiden weg, wie es die Datenbank selbst täte. */
const leer = chef + `delete from public.chats c where not c.is_group and (c.created_by in ('${a}','${b}') and c.name like 'P199%' or c.id in (select x.chat_id from public.chat_members x join public.chat_members y on y.chat_id = x.chat_id where x.user_id = '${a}' and y.user_id = '${b}'));
delete from public.contacts where ${paar('contact_id')};
delete from public.notifications where user_id = '${b}' and actor_id = '${a}';\n` + (ALT ? '' : `delete from intern.anfrage_verbraucht where ${paar('an', 'von')};\n`);
const anschreiben = `perform public.zweierchat_anlegen('${b}', 'community', 'P199')`;
const chat = `(select id from public.chats where created_by = '${a}' and name = 'P199' and not is_group and exists (select 1 from public.chat_members m where m.chat_id = chats.id and m.user_id = '${a}') order by exists (select 1 from public.chat_members m where m.chat_id = chats.id and m.user_id = '${b}') desc, created_at desc, id limit 1)`; // zuerst der mit beiden: In einer Transaktion ist created_at gleich
/** Kennung des Chats festhalten: Nach dem Verlassen ist er nicht mehr zu sehen. */
const halten = `select set_config('p199.chat', (${chat})::text, true);\n`;
const C = `current_setting('p199.chat')::uuid`;
const schreib = (id, text = 'Probe', wer = a, wo = C) => `insert into public.messages (id, chat_id, sender_id, text) values ('${u(id)}', ${wo}, '${wer}', '${text}')`;
const verschluesselt = (id, spalten = '', werte = '') => `insert into public.messages (id, chat_id, sender_id, text, krypto, chiffre, krypto_nonce, absender_schluessel, created_at, krypto_gesendet_am${spalten}) values ('${u(id)}', ${C}, '${a}', '', 2, 'Y2hpZmZyZQ==', 'bm9uY2U=', 'c2NobHVlc3NlbA==', now(), now()${werte})`;
const neu = leer + als(a) + geht('Anschreiben geht', anschreiben) + halten;
const frei = `public.anfrage_erlaubt(${C}, '${a}')`;
const merker = (wo) => (ALT ? 'false' : `(select ${wo} from intern.anfrage_verbraucht where von = '${a}' and an = '${b}' and bereich = 'community')`);

const spende = (o) => `update public.profiles set spende = '${typeof o === 'string' ? o : JSON.stringify(o)}' where id = '${a}'`;
const stand = (seit) => `(select summe_cent || '/' || spender from public.spendenstand('${a}'${seit ? `, ${seit}` : ''}))`;
const seit = `(select (spende::jsonb ->> 'seit')::timestamptz from public.profiles where id = '${a}')`;

/** Vor Fassung 15 vermerkt niemand etwas, danach kommt der Bestand genau einmal. */
const FASSUNG = (wann) => `update public.rechtstext_fassungen set gilt_ab = ${wann} where dokument = 'datenschutz' and version >= 15;\n`;
const RUHT = `delete from intern.anfrage_verbraucht; delete from intern.anfrage_bestand;\n` + FASSUNG(`now() + interval '1 day'`)
  + neu + geht('Vor Fassung 15: Nachricht 100', schreib(100)) + pruefe('… nichts vermerkt', merker('count(*) = 0')) + pruefe('… Schreibfeld wie bisher zu', `not ${frei}`)
  + als(b) + geht('… ablehnen', `update public.chats set anfrage_zustand = 'abgelehnt' where id = ${C}`) + chef + pruefe('… auch das nicht vermerkt', merker('count(*) = 0'))
  + `select intern.anfrage_bestand_uebernehmen();\n` + pruefe('… Übernahme von Hand tut nichts', `${merker('count(*) = 0')} and not exists (select 1 from intern.anfrage_bestand)`)
  + FASSUNG('now()') + `delete from intern.anfrage_bestand;\n`
  // Niemand hat übernommen: Der erste Versuch eines Umwegs holt den Bestand nach.
  + als(a) + geht('Ab Fassung 15: zweiter Chat anlegen', `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(930)}', 'P199', false, 'community', '${a}')`)
  + verboten('… der erste Auslöser übernimmt den Bestand und sperrt', `insert into public.chat_members (chat_id, user_id) values ('${u(930)}','${a}'), ('${u(930)}','${b}')`, '42501', WARTE)
  + chef + `select intern.anfrage_bestand_uebernehmen();\n` + pruefe('Umschalten: Abgelehntes ist eingetragen', merker('count(*) = 1'))
  + `delete from intern.anfrage_verbraucht where von = '${a}' and an = '${b}'; select intern.anfrage_bestand_uebernehmen();\n` + pruefe('Zweites Umschalten trägt nichts nach', merker('count(*) = 0'))
  // Die auslösende Nachricht selbst darf sich nicht im Weg stehen.
  + leer + `delete from intern.anfrage_bestand;\n` + als(a) + geht('Übernahme durch die erste Nachricht: anschreiben', `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(931)}', 'P199', false, 'community', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${u(931)}','${a}'), ('${u(931)}','${b}')`)
  + chef + `delete from intern.anfrage_bestand;\n` + als(a) + geht('… Nachricht geht', schreib(101, 'Probe', a, `'${u(931)}'`)) + chef + pruefe('… und ist vermerkt', merker(`count(*) = 1`)) + leer;

async function main() {
  const marker = 'Probe 199 vollständig';
  const sql = `begin;
create temp table rot (name text) on commit drop; grant all on rot to authenticated, anon;
${S197}
${ALT ? '' : S199 + S199}
create function public.datenauskunft_probe(s boolean) returns jsonb language sql security definer set search_path = '' as 'select intern.datenauskunft(s)';
create function public.loeschprobe(konto uuid) returns text language plpgsql as $f$ declare v int; n int; begin
  select count(*) into v from pg_temp.merkerzahl;
  begin perform public.konto_loeschen_ausfuehren(konto); if exists (select 1 from auth.users where id = konto) then return 'Konto noch da'; end if; select count(*) into n from pg_temp.merkerzahl; raise exception 'zurück' using errcode = 'PX200';
  exception when sqlstate 'PX200' then null; end; return v || ' → ' || n; end $f$;
${ALT ? '' : `create temp view merkerzahl as select 1 from intern.anfrage_verbraucht where von = '${a}' and an = '${b}';`}
do $$ begin if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if; end $$;
delete from public.blocks where user_id in ('${a}','${b}');
delete from public.profile_bans where user_id in ('${a}','${b}');
delete from public.visibility_settings where user_id in ('${a}','${b}');
delete from public.visibility_exceptions where user_id in ('${a}','${b}');
update public.profiles set privat = false where id in ('${a}','${b}');
` // ------------------------------------------------------- 1. Löschen und Verlassen
  + (ALT ? '' : RUHT)
  + neu + pruefe('Neue Anfrage: eine Nachricht frei', frei) + geht('Erste Nachricht', schreib(1)) + pruefe('Danach nichts mehr frei', `not ${frei}`)
  + geht('Löschen geht', `delete from public.messages where id = '${u(1)}'`) + pruefe('Gelöscht ist sie wirklich', `not exists (select 1 from public.messages where id = '${u(1)}')`)
  + pruefe('Gelöscht: Schreibfeld bleibt zu', `not ${frei}`) + verboten('Gelöscht: keine zweite', schreib(2), '42501')
  + geht('Verlassen geht', `delete from public.chat_members where chat_id = ${C} and user_id = '${a}'`)
  + verboten('Verlassen und neu anschreiben: kein neuer Chat', anschreiben, '42501', WARTE)
  + chef + pruefe('… und nur eine Mitteilung', `${offene} = 1`)
  + als(b) + geht('Das Gegenüber kann im alten Chat antworten', schreib(3, 'Antwort', b)) + chef + pruefe('Antwort nimmt an', `(select anfrage_zustand = 'angenommen' from public.chats where id = ${C})`)
  + als(a) + geht('Danach geht neu anschreiben', anschreiben) + halten + geht('… mit einer Nachricht', schreib(4)) + verboten('… und nur einer', schreib(5), '42501')

  // Der Chat ist ganz weg: Beide haben ihn verlassen.
  + neu + geht('Nachricht 6', schreib(6)) + `delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + als(b) + `delete from public.chat_members where chat_id = ${C} and user_id = '${b}';\n`
  + als(a) + `delete from public.chats where id = ${C};\n` + verboten('Beide weg: trotzdem kein neuer Chat', anschreiben, '42501', WARTE)
  + als(b) + geht('Das Gegenüber darf selbst anschreiben', `perform public.zweierchat_anlegen('${a}', 'community', 'P199b')`)
  + geht('… mit einer Nachricht', `insert into public.messages (id, chat_id, sender_id, text) select '${u(7)}', id, '${b}', 'Hallo' from public.chats where name = 'P199b' and created_by = '${b}'`)
  + als(a) + geht('… und ich darf antworten', `insert into public.messages (id, chat_id, sender_id, text) select '${u(8)}', id, '${a}', 'Hallo' from public.chats where name = 'P199b' and created_by = '${b}'`)
  + chef + (ALT ? '' : pruefe('Angenommen: Merker beider Richtungen weg', `not exists (select 1 from intern.anfrage_verbraucht where ${paar('an', 'von')})`))

  // Ablehnung
  + neu + geht('Nachricht 9', schreib(9)) + als(b) + geht('Ablehnen geht', `update public.chats set anfrage_zustand = 'abgelehnt' where id = ${C}`)
  + als(a) + `delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + verboten('Abgelehnt, verlassen, neu anschreiben: nein', anschreiben, '42501', WARTE)
  + neu + als(b) + geht('Ablehnen ohne Nachricht geht', `update public.chats set anfrage_zustand = 'abgelehnt' where id = ${C}`)
  + als(a) + `delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + verboten('Ohne Nachricht abgelehnt: auch nicht', anschreiben, '42501', WARTE)
  // Kontakt hebt die Anfrage auf.
  + chef + `insert into public.contacts (user_id, contact_id, status) values ('${b}','${a}','friend');\n` + als(a) + geht('Als Kontakt geführt: geht wieder', `perform public.zweierchat_anlegen('${b}', 'community', 'P199')`)

  // Direkt über die Schnittstelle
  + neu + geht('Nachricht 10', schreib(10)) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(900)}', 'P199', false, 'community', '${a}');\n`
  + verboten('Zweiter Chat mit derselben Person', `insert into public.chat_members (chat_id, user_id) values ('${u(900)}','${a}'), ('${u(900)}','${b}')`, '42501', WARTE)
  + leer + als(a) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(901)}', 'P199', false, 'community', '${a}');\n`
  + geht('Gegenüber zuerst eintragen', `insert into public.chat_members (chat_id, user_id) values ('${u(901)}','${b}'); insert into public.chat_members (chat_id, user_id) values ('${u(901)}','${a}')`)
  + pruefe('… ist auch eine Anfrage', `(select anfrage_zustand = 'wartet' and anfrage_von = '${a}' from public.chats where id = '${u(901)}')`)
  + leer + als(a) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(902)}', 'P199', false, 'community', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${u(902)}','${a}');\n`
  + geht('Allein im Chat schreiben', `${schreib(11, '1', a, `'${u(902)}'`)}; ${schreib(12, '2', a, `'${u(902)}'`)}`)
  + verboten('… und das Gegenüber danach eintragen: nein', `insert into public.chat_members (chat_id, user_id) values ('${u(902)}','${b}')`, '42501', WARTE)

  // „Für alle löschen“ und angenommene Chats
  + neu + geht('Nachricht 13', schreib(13)) + geht('Für alle löschen vor der Annahme geht', `update public.messages set deleted_at = now(), text = '' where id = '${u(13)}'`) + pruefe('… gibt nichts frei', `not ${frei}`)
  + als(b) + geht('Annehmen geht', `update public.chats set anfrage_zustand = 'angenommen' where id = ${C}`)
  + als(a) + geht('Angenommen: schreiben', `${schreib(14)}; ${schreib(15)}; ${schreib(16)}`) + geht('Angenommen: für alle löschen', `update public.messages set deleted_at = now(), text = '' where id = '${u(14)}'`)
  + geht('Angenommen: ganz löschen', `delete from public.messages where id = '${u(15)}'`) + pruefe('Beides ist passiert', `(select deleted_at is not null from public.messages where id = '${u(14)}') and not exists (select 1 from public.messages where id = '${u(15)}')`)
  + geht('… und weiter schreiben', schreib(17))

  // Verschlüsselt, Schlüssel kamen nicht an
  + neu + geht('Verschlüsselte Nachricht', verschluesselt(20)) + `delete from public.messages where id = '${u(20)}';\n` + pruefe('Ohne Schlüssel zurückgenommen: wieder frei', frei)
  + geht('Zweiter Versuch geht', verschluesselt(21)) + verboten('Danach nichts mehr', schreib(22), '42501')
  + [23, 24, 25, 26].map((n) => `delete from public.messages where id = '${u(n === 23 ? 21 : n - 1)}';\n` + geht(`Versuch ${n - 21} geht`, verschluesselt(n))).join('')
  + `delete from public.messages where id = '${u(26)}';\n` + pruefe('Nach fünf Freigaben ist Schluss', `not ${frei}`)
  // Codex-Runde 1: Verlassen nach erteilter Freigabe widerruft sie (die andere Reihenfolge steht bei V4-2).
  + neu + geht('Nachricht 27', verschluesselt(27)) + `delete from public.messages where id = '${u(27)}';\n` + pruefe('Freigabe erteilt', frei)
  + als(b) + geht('Gegenüber verlässt danach', `delete from public.chat_members where chat_id = ${C} and user_id = '${b}'`) + chef + pruefe('Freigabe widerrufen', ALT ? 'false' : `(select not v.frei and not v.verschlossen from intern.anfrage_verbraucht v where v.von = '${a}' and v.an = '${b}' and v.bereich = 'community')`)
  + als(a) + geht('Eigener Austritt danach', `delete from public.chat_members where chat_id = ${C} and user_id = '${a}'`) + verboten('… neu anschreiben: nein', anschreiben, '42501', WARTE)
  + neu + geht('Verschlüsselt mit lesbarem Kontakt', verschluesselt(30, ', contact_user_id', `, '${a}'`)) + `delete from public.messages where id = '${u(30)}';\n` + pruefe('… zählt trotz Löschen', `not ${frei}`)
  + neu + geht('Klartext 31', schreib(31)) + `do $p$ begin update public.messages set text = '', krypto = 2, chiffre = 'eA==', krypto_nonce = 'eA==', absender_schluessel = 'eA==', krypto_gesendet_am = now() where id = '${u(31)}'; exception when others then null; end $p$; delete from public.messages where id = '${u(31)}';\n` + pruefe('Nachträglich verschlüsselt und gelöscht: zählt', `not ${frei}`)
  + neu + geht('Verschlüsselt 32', verschluesselt(32)) + `do $p$ begin update public.messages set krypto = 0, chiffre = null, krypto_nonce = null, krypto_gesendet_am = null, text = 'lesbar' where id = '${u(32)}'; exception when others then null; end $p$; delete from public.messages where id = '${u(32)}';\n`
  + pruefe('Nachträglich lesbar gemacht und gelöscht: zählt, falls es ging', `not ${frei} or not exists (select 1 from public.messages where id = '${u(32)}')`)

  // Vorprüfung V4: Umwege um die eine Nachricht
  + ['verborgen', 'geleert'].map((art, i) => leer + als(a) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(910 + i)}', 'P199', false, 'community', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${u(910 + i)}','${a}');\n`
    + geht(`Allein vorschreiben (${art})`, `${schreib(70 + 2 * i, '1', a, `'${u(910 + i)}'`)}; ${schreib(71 + 2 * i, '2', a, `'${u(910 + i)}'`)}`)
    + geht(`… ${art}`, i ? `perform public.chat_leeren('${u(911)}')` : `perform public.nachrichten_verbergen(array['${u(70)}','${u(71)}']::uuid[])`)
    + verboten(`V4-1 Vorgeschrieben und ${art}, dann eintragen: nein`, `insert into public.chat_members (chat_id, user_id) values ('${u(910 + i)}','${b}')`, '42501', WARTE)).join('')
  + neu + geht('Nachricht 74', schreib(74)) + als(b) + geht('Gegenüber verlässt', `delete from public.chat_members where chat_id = ${C} and user_id = '${b}'`)
  + als(a) + geht('Löschen 74', `delete from public.messages where id = '${u(74)}'`) + pruefe('V4-2 Ohne Gegenüber: Schreibfeld zu', `not ${frei}`) + verboten('V4-2 Ohne Gegenüber schreiben: nein', schreib(75), '42501')
  + verboten('V4-2 Wieder eintragen: nein', `insert into public.chat_members (chat_id, user_id) values (${C},'${b}')`, '42501', WARTE) + verboten('V4-2 Neu anschreiben: nein', anschreiben, '42501', WARTE)
  + neu + als(b) + geht('Verlassen ohne Nachricht', `delete from public.chat_members where chat_id = ${C} and user_id = '${b}'`) + als(a) + verboten('V4-2 Nie geschrieben, Gegenüber weg: nein', schreib(76), '42501') + geht('… ein neuer Chat geht', anschreiben) + halten + geht('… mit einer Nachricht', schreib(77)) + verboten('… und nur einer', schreib(78), '42501')
  + neu + geht('Verschlüsselt 80', verschluesselt(80)) + als(b) + geht('Ablehnen 80', `update public.chats set anfrage_zustand = 'abgelehnt' where id = ${C}`)
  + als(a) + `delete from public.messages where id = '${u(80)}'; delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + verboten('V4-3 Abgelehnt, ohne Schlüssel gelöscht: nein', anschreiben, '42501', WARTE)
  + neu + geht('Verschlüsselt 81', verschluesselt(81)) + als(b) + `delete from public.chat_members where chat_id = ${C} and user_id = '${b}';\n`
  + als(a) + `delete from public.messages where id = '${u(81)}'; delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + verboten('V4-3 Verlassen statt abgelehnt: auch nein', anschreiben, '42501', WARTE)
  // Gegenüber austauschen: angenommener Chat mit c, c geht, b kommt.
  + leer + als(a) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(920)}', 'P199', false, 'community', '${a}');\n` + chef
  + `insert into public.chat_members (chat_id, user_id) values ('${u(920)}','${a}'), ('${u(920)}','${c}'); update public.chats set anfrage_zustand = 'angenommen', anfrage_von = '${a}' where id = '${u(920)}'; delete from public.chat_members where chat_id = '${u(920)}' and user_id = '${c}';\n`
  + als(a) + verboten('Angenommener Chat: Gegenüber austauschen geht nicht', `insert into public.chat_members (chat_id, user_id) values ('${u(920)}','${b}')`, '42501', WARTE)
  + leer + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(923)}', 'P199', false, 'community', '${b}'); insert into public.chat_members (chat_id, user_id) values ('${u(923)}','${b}'); insert into public.messages (id, chat_id, sender_id, text) values ('${u(83)}', '${u(923)}', '${b}', 'Fremd');\n`
  + als(a) + `do $p$ declare x text; y text; begin begin insert into public.chat_members (chat_id, user_id) values ('${u(923)}','${a}'); exception when others then x := sqlerrm; end; begin insert into public.chat_members (chat_id, user_id) values ('${u(999)}','${a}'); exception when others then y := sqlerrm; end; perform set_config('p199.fremd', (x is not distinct from y and x is not null)::text, true); end $p$;\n`
  + pruefe('Fremder Chat: gleiche Antwort wie bei keinem Chat', `current_setting('p199.fremd') = 'true'`)
  // Erlaubtes geht weiter.
  + leer + als(a) + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(924)}', 'P199', false, 'community', '${a}');\n` + geht('Neuer Chat: erst ich, dann das Gegenüber', `insert into public.chat_members (chat_id, user_id) values ('${u(924)}','${a}'); insert into public.chat_members (chat_id, user_id) values ('${u(924)}','${b}')`) + pruefe('… ist eine Anfrage', `(select anfrage_zustand = 'wartet' from public.chats where id = '${u(924)}')`)
  + neu + geht('Nachricht 84', schreib(84)) + als(b) + geht('Annehmen 84', `update public.chats set anfrage_zustand = 'angenommen' where id = ${C}`) + geht('Gegenüber verlässt den angenommenen Chat', `delete from public.chat_members where chat_id = ${C} and user_id = '${b}'`)
  + als(a) + pruefe('Allein im angenommenen Chat: Schreibfeld wie bisher offen', frei) + geht('… schreiben geht', schreib(85)) + geht('… neu anschreiben geht wie in der App', anschreiben) + pruefe('… als neuer Chat', `${chat} is not null and (select count(*) from public.chats where created_by = '${a}' and name = 'P199') = 2`)
  + leer + `insert into public.contacts (user_id, contact_id, status) values ('${b}','${a}','friend');\n` + als(a) + geht('Kontakt anschreiben', anschreiben) + halten + geht('Kontakt: mehrere Nachrichten', `${schreib(86)}; ${schreib(87)}`)
  + als(b) + geht('Kontakt verlässt', `delete from public.chat_members where chat_id = ${C} and user_id = '${b}'`) + als(a) + geht('Einzelchat mit einem Mitglied: schreiben geht weiter', schreib(88)) + geht('… verlassen und löschen geht', `delete from public.chat_members where chat_id = ${C} and user_id = '${a}'; delete from public.chats where id = ${C}`) + geht('… neu anschreiben geht', anschreiben)
  // Gruppen bleiben, wie sie sind.
  + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(921)}', 'P199', true, 'community', '${a}'); insert into public.chat_members (chat_id, user_id) values ('${u(921)}','${a}');\n`
  + geht('Gruppe: erst schreiben, dann jemanden holen geht', `${schreib(82, 'Hallo', a, `'${u(921)}'`)}; insert into public.chat_members (chat_id, user_id) values ('${u(921)}','${b}')`)
  // Erneut einspielen: nach einer Annahme kommt kein Vermerk zurück.
  + (ALT ? '' : neu + als(b) + geht('Ablehnen, dann', `update public.chats set anfrage_zustand = 'abgelehnt' where id = ${C}`) + geht('… selbst anschreiben', `perform public.zweierchat_anlegen('${a}', 'community', 'P199b')`)
    + chef + `insert into public.chats (id, name, is_group, bereich, created_by) values ('${u(922)}', 'P199', false, 'community', '${b}'); insert into public.chat_members (chat_id, user_id) values ('${u(922)}','${a}'), ('${u(922)}','${b}'); update public.chats set anfrage_zustand = 'wartet', anfrage_von = '${b}' where id = '${u(922)}'; update public.chats set anfrage_zustand = 'angenommen' where id = '${u(922)}';\n`
    + pruefe('Annahme im zweiten Chat löscht den Vermerk', merker('count(*) = 0')) + S199 + pruefe('V4-4 199 erneut: kein Vermerk', merker('count(*) = 0'))
    + `drop table intern.anfrage_verbraucht, intern.anfrage_bestand cascade;\n` + S199 + pruefe('V4-4 Erstes Einspielen lässt angenommene Paare aus', merker('count(*) = 0'))
    + `delete from public.chats where id = '${u(922)}'; drop table intern.anfrage_verbraucht, intern.anfrage_bestand cascade;\n` + S199 + pruefe('… und trägt abgelehnte ein', merker('count(*) = 1'))
    + `drop view if exists merkerzahl; create temp view merkerzahl as select 1 from intern.anfrage_verbraucht where von = '${a}' and an = '${b}';\n`)

  // Die Datenbank selbst
  + neu + geht('Nachricht 40', schreib(40)) + chef + `delete from public.messages where id = '${u(40)}';\n` + als(a) + pruefe('Frist der Datenbank gibt nichts frei', `not ${frei}`)
  + chef + `delete from public.chat_members where chat_id = ${C} and user_id = '${a}';\n` + als(a) + geht('Räumt die Datenbank auf, geht der Merker mit', anschreiben)
  + neu + geht('Nachricht 41', schreib(41)) + geht('Chat aufgeben', `delete from public.chat_members where chat_id = ${C} and user_id = '${a}'`) + geht('Zurücksetzen des Testkontos geht', `perform public.zuruecksetzen('${a}')`) + geht('… und gibt die Anfrage wieder frei', anschreiben)
  + chef + `set local role service_role;\n` + geht('Verwaltung kann Chats löschen', `delete from public.chats where name = 'P199' and created_by = '${a}'`)
  + (ALT ? '' : als(a) + verboten('Merker nicht lesbar', 'perform 1 from intern.anfrage_verbraucht', '42501') + pruefe('Fremde Anfragen nicht abfragbar', `not intern.anfrage_ist_verbraucht('${b}','${a}','community')`)
    + chef + 'set local role anon;\n' + verboten('Anonym: anfrage_erlaubt', `perform public.anfrage_erlaubt('${u(1)}','${a}')`, '42501') + verboten('Anonym: Anruf-Chat', `perform public.zweierchat_fuer_anruf('${b}')`, '42501'))

  // ------------------------------------------------------------- 2. Anruf ohne Chat
  + leer + als(a) + verboten('Anruf an Fremde: Grund statt Chat', `perform public.zweierchat_fuer_anruf('${b}', 'community', 'P199')`, '42501', ZUERST)
  + chef + pruefe('Kein Chat, keine Anfrage, keine Mitteilung', `not exists ${chatsMit} and ${offene} = 0`)
  + als(a) + geht('Danach ist die eine Nachricht noch frei', anschreiben) + halten + geht('… und geht', schreib(50)) + verboten('Anruf in die wartende Anfrage', `perform public.zweierchat_fuer_anruf('${b}', 'community')`, '42501', ZUERST)
  + leer + `insert into public.contacts (user_id, contact_id, status) values ('${b}','${a}','friend');\n` + als(a) + geht('Kontakt ohne Chat: Anruf legt ihn an', `perform public.zweierchat_fuer_anruf('${b}', 'community', 'P199')`) + pruefe('… ohne Anfrage', `(select anfrage_zustand = 'offen' from public.chats where id = ${chat})`)
  + pruefe('Zweiter Anruf: derselbe Chat', `public.zweierchat_fuer_anruf('${b}', 'community') = ${chat}`)

  // ---------------------------------------------------------- 3. Spendenzeitraum
  + chef + `delete from public.donations where empfaenger_id = '${a}'; delete from public.donations where sender_id = '${b}';\n`
  + `insert into public.donations (sender_id, empfaenger_id, betrag_cent, created_at) values ('${b}','${a}',500, now() - interval '2 days');\n`
  + als(a) + geht('Ziel anlegen mit altem Beginn', spende({ titel: 'P199', ziel: 100, seit: '2020-01-01T00:00:00.000Z' })) + pruefe('Beginn ist jetzt, nicht 2020', `${seit} > now() - interval '1 minute'`)
  + als(b) + pruefe('Alte Spende zählt nicht ins neue Ziel', `${stand()} = '0/0'`) + pruefe('Auch nicht mit altem Beginn vom Aufrufer', `${stand(`'2000-01-01'`)} = '0/0'`)
  + chef + `insert into public.donations (sender_id, empfaenger_id, betrag_cent, created_at) values ('${b}','${a}',700, now() + interval '1 second');\n`
  + als(b) + pruefe('Neue Spende zählt', `${stand()} = '700/1'`) + pruefe('Späterer Beginn vom Aufrufer blendet nichts aus', `${stand(`now() + interval '1 day'`)} = '700/1'`)
  + als(a) + `select set_config('p199.spende', (select spende from public.profiles where id = '${a}'), true);\n` + geht('Unverändert speichern', `update public.profiles set spende = current_setting('p199.spende') where id = '${a}'`) + pruefe('… behält den Beginn', `(select spende = current_setting('p199.spende') from public.profiles where id = '${a}')`)
  + pruefe('Die übrigen Angaben bleiben', `(select spende::jsonb ->> 'titel' = 'P199' and (spende::jsonb ->> 'ziel')::int = 100 from public.profiles where id = '${a}')`)
  + verboten('Unsinn statt Ziel', spende('kein json'), '22023') + geht('Ziel entfernen', `update public.profiles set spende = null where id = '${a}'`) + als(b) + pruefe('Ohne Ziel kein Betrag', `${stand()} = '0/0'`)
  + chef + `${spende({ titel: 'Bestand', ziel: 5 })};\n` + als(b) + pruefe('Ziel ohne Beginn (Testbestand) zählt alles', `${stand()} = '1200/2' or ${stand()} = '1200/1'`)
  + chef + `${spende({ titel: 'Bestand', seit: 'gestern abend' })};\n` + als(b) + pruefe('Unlesbarer Beginn wirft nicht', `${stand()} = '1200/1'`)
  + chef + `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}','${b}','videos');\n` + als(b) + pruefe('Blockiert: keine Zeile', `not exists (select 1 from public.spendenstand('${a}'))`)

  // -------------------------------------------- 4. Auskunft, Annahme, Kontolöschung
  + (ALT ? '' : neu + geht('Nachricht 60', schreib(60)) + geht('… gelöscht', `delete from public.messages where id = '${u(60)}'`)
    + pruefe('Auskunft nennt die eigene Anfrage auch nach dem Löschen', `public.datenauskunft_probe(false) -> 'gesendete_chat_anfragen' @> '[{"an":"${b}","bereich":"community"}]'`)
    + als(b) + pruefe('Auskunft des Gegenübers nennt sie nicht', `not (public.datenauskunft_probe(false) -> 'gesendete_chat_anfragen')::text ~ '${a}'`)
    + chef + `insert into public.stories (id, user_id, caption) values ('${u(90)}','${b}','P199');\ninsert into public.story_tags (story_id, user_id) values ('${u(90)}','${a}');\n`
    + als(a) + pruefe('Auskunft nennt die Story-Markierung', `public.datenauskunft_probe(false) -> 'story_markierungen_gemerkt' @> '[{"story_id":"${u(90)}","selbst_entfernt":false}]'`)
    + geht('Eigene Markierung entfernen', `delete from public.story_tags where story_id = '${u(90)}' and user_id = '${a}'`)
    + pruefe('… Auskunft nennt den Vermerk weiter, ohne die fremde Kennung', `public.datenauskunft_probe(false) -> 'story_markierungen_gemerkt' @> '[{"story_id":null,"selbst_entfernt":true}]' and not (public.datenauskunft_probe(false) -> 'story_markierungen_gemerkt')::text ~ '${u(90)}'`)
    + pruefe('Schätzung der Auskunft läuft', `(public.datenauskunft_probe(true) ->> 'json_bytes')::bigint > 4096`)
    + als(b) + pruefe('Auskunft der Story-Eigentümerin nennt sie nicht', `not (public.datenauskunft_probe(false) -> 'story_markierungen_gemerkt')::text ~ '${u(90)}'`)
    + chef + geht('Story löschen', `delete from public.stories where id = '${u(90)}'`) + pruefe('… nimmt den Verlauf mit', `not exists (select 1 from intern.story_markierung_verlauf where story_id = '${u(90)}')`)
    + chef + [['Absenders', a], ['Gegenübers', b]].map(([wer, id]) => pruefe(`Kontolöschung des ${wer} nimmt den Vermerk mit`, `public.loeschprobe('${id}') = '1 → 0'`)).join('')
    + pruefe('Die Löschproben sind zurückgenommen', merker('count(*) = 1')) + als(b) + geht('Gegenüber nimmt an', `update public.chats set anfrage_zustand = 'angenommen' where id = ${C}`) + chef + pruefe('Annahme löscht den Vermerk', merker('count(*) = 0'))
    + pruefe('Datenschutz Fassung 15 eingetragen', `exists (select 1 from public.rechtstext_fassungen where dokument = 'datenschutz' and version = 15)`))
  + chef + `do $$ begin raise exception '${marker} %', (select coalesce(string_agg(name, ' | '), '') from rot); end $$;`;
  const e = await frage(sql, { erwarteterFehler: /./ });
  const text = String(e?.message ?? JSON.stringify(e));
  assert.ok(text.includes(marker), text);
  if (SAMMELN) {
    const rot = text.slice(text.indexOf(marker) + marker.length).split('CONTEXT')[0].split(' | ');
    console.log(`${ALT ? 'Ohne Schema 199' : process.env.S199} rot: ${rot.length}\n  ${rot.join('\n  ')}`);
  } else console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 199, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 1800)); process.exitCode = 1; });
