/**
 * Schema 193 (Wortfilter, Québec, Einladung ansehen). a ist Autor und Ersteller, b tritt bei, c ist blockiert.
 * Eigene Testkonten. Alles in einer verworfenen Transaktion.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten, PLAETZE } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b, platz } = konten();
// Drittes Konto: das eines anderen Platzes, nur in der verworfenen Transaktion.
const c = PLAETZE[platz === 4 ? 3 : 4].pruefId;
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_193_jugendschutz_hilfe.sql'), 'utf8');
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
const tu = (befehl) => `do $t$ begin ${befehl}; end $t$;`;
const gleich = (name, a1, b1) => pruefe(name, `(${a1}) is not distinct from (${b1})`);
const POST = '19300000-0000-4000-8000-000000000001', COMM = '19300000-0000-4000-8000-000000000002', KANAL = '19300000-0000-4000-8000-000000000003';
const NEU1 = '19300000-0000-4000-8000-0000000000b1', NEU2 = '19300000-0000-4000-8000-0000000000b2';
const PRIVAT = 'privatprobeabcdef23', THEMA = 'themaprobeabcdefg23';
/** Fremde Wörter dürfen nicht hängen bleiben; echte Beleidigungen schon. */
const HARMLOS = ['Spastik', 'spastische Lähmung', 'Idiotie', 'Pfotzer', 'Alexander Wichert', 'Scunthorpe', 'Adolf Fick', 'schlampig', 'Nutter Butter',
  'das bringt dich um den Schlaf', 'Kysely', 'Mongolei', 'Niggemann', 'Arsch', 'Suizidprävention', 'Selbstverletzung', 'Ich kann nicht mehr', 'Wichita', 'tötet dich'];
const TREFFER = { 'wichser_99': 'wichser', 'deinhurensohn': 'hurensohn', 'HURENSÖHNE': 'hurensöhne', 'Fick   dich!': 'fick dich', 'bring dich um': 'bring dich um', 'so ein Arschloch': 'arschloch' };
const FILTER = "'P0001'";
const kommentar = (text) => `insert into public.comments (post_id, user_id, text) values ('${POST}', '${a}', '${text}')`;
const registrieren = (id, handle, name, mail) => `insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated', '${mail}',
  '${JSON.stringify({ handle, name, geburtsdatum: '1990-01-01' })}'::jsonb, now(), now());`;
const mitglied = (wer) => `exists (select 1 from public.community_members where community_id = '${COMM}' and user_id = '${wer}')`;

async function main() {
  const marker = 'Probe 193 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}') and public.ist_testkonto('${c}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}','${b}','${c}') or blocked_user_id in ('${a}','${b}','${c}');

-- 0. Der Filter schaltet mit den Texten ein: Solange Fassung 1 gilt, findet er nirgends etwas.
update public.rechtstext_fassungen set gilt_ab = now() + interval '1 day' where dokument = 'nutzungsbedingungen' and version >= 2;
${gleich('Vor Fassung 2: Filter schweigt, auch bei Namen', `intern.wortfilter('hurensohn', 'kommentar')`, 'null::text')}
savepoint vor_fassung_2;
${registrieren(NEU1, 'hurensohn193', 'Hurensohn', 'probe193a@beispiel.test')}
${pruefe('Vor Fassung 2: Registrierung ändert den Namen nicht', `(select name from public.profiles where id = '${NEU1}') = 'Hurensohn'`)}
rollback to vor_fassung_2;
update public.rechtstext_fassungen set gilt_ab = now() where dokument = 'nutzungsbedingungen' and version = 2;
-- 1. Wortfilter: Trefferliste
${HARMLOS.map((w) => gleich(`„${w}“ ist frei`, `intern.wortfilter('${w}', 'kommentar')`, 'null::text')).join('\n')}
${Object.entries(TREFFER).map(([w, t]) => gleich(`„${w}“ wird erkannt`, `intern.wortfilter('${w}', 'name')`, `'${t}'`)).join('\n')}
${gleich('„Der Idiot“ geht als Beitrag', `intern.wortfilter('Der Idiot von Dostojewski', 'beitrag')`, 'null::text')}
${gleich('„Idiot“ geht nicht als Kommentar (wie bisher)', `intern.wortfilter('Du Idiot', 'kommentar')`, `'idiot'`)}

-- 1a. Umgehen mit Unsichtbarem, Strichen oder Länge
${Object.entries({ 'Schreibrichtung 200E': "U&'huren\\200Esohn'", 'Schreibrichtung 202E': "U&'huren\\202Esohn'", 'Bindezeichen 034F': "U&'huren\\034Fsohn'", 'Variante FE0F': "U&'huren\\FE0Fsohn'",
    'durchgestrichen': "U&'h\\0336u\\0336r\\0336e\\0336n\\0336s\\0336o\\0336h\\0336n'", 'hinter 19900 Zeichen': "repeat('a ', 9950) || 'hurensohn'" })
    .map(([n, t]) => gleich(`Umgehen: ${n}`, `intern.wortfilter(${t}, 'kommentar')`, `'hurensohn'`)).join('\n')}
${gleich('Über 20000 Zeichen: abgelehnt, nicht abgeschnitten', `intern.wortfilter(repeat('a ', 10001), 'kommentar')`, `'zu langer Text'`)}
${gleich('Umlaut aus zwei Zeichen', `intern.wortfilter(U&'to\\0308te dich', 'kommentar')`, `'töte dich'`)}
${['Ich bring dich um 8 Uhr nach Hause', 'ich bring dich um halb acht', 'bring dich um zwölf heim', 'ich bring dich um 18:30 Uhr hin', 'ich bring dich um kurz nach acht hin'].map((w) => gleich(`„${w}“ ist frei`, `intern.wortfilter('${w}', 'kommentar')`, 'null::text')).join('\n')}
${['bring dich um!', 'ich bring dich um du Opfer', 'ich bring dich um!!!1', 'ich bring dich um, dreister Kerl', 'ich bring dich um 1000 mal', 'ich bring dich um dreister Kerl', 'ich bring dich um kurz und schmerzlos'].map((w) => gleich(`„${w}“ bleibt gesperrt`, `intern.wortfilter('${w}', 'kommentar')`, `'bring dich um'`)).join('\n')}

-- 1b. Durchgesetzt am Client vorbei, auch bei der zweiten Person
${als(a)}
insert into public.posts (id, user_id, kind, title, description) values ('${POST}', '${a}', 'post', '', 'Probe 193');
${tu(kommentar('Schöne Spastik-Reha'))}
${verboten('Kommentar mit Beleidigung', kommentar('so ein Wichser'), FILTER)}
${verboten('Kommentar mit 5 Mio. Zeichen', `insert into public.comments (post_id, user_id, text) values ('${POST}', '${a}', repeat('a ', 2500000))`, "'22001'")}
${verboten('Vorabfrage mit 5 Mio. Zeichen', `perform public.wortfilter_pruefen(repeat('a ', 2500000), 'kommentar')`, "'22001'")}
${verboten('Kommentar nachträglich ändern', `update public.comments set text = 'Hurensohn' where post_id = '${POST}' and user_id = '${a}'`, "'P0001','42501'")}
${verboten('Beitrag mit Beleidigung', `insert into public.posts (user_id, kind, title, description) values ('${a}', 'post', '', 'du Hurensohn')`, FILTER)}
${verboten('Titel mit Beleidigung', `insert into public.posts (user_id, kind, title, description) values ('${a}', 'clip', 'Arschloch', '')`, FILTER)}
${verboten('Beitrag ändern', `update public.posts set description = 'du Hurensohn' where id = '${POST}'`, FILTER)}
${verboten('Anzeigename', `update public.profiles set name = 'Hurensohn' where id = '${a}'`, FILTER)}
${gleich('handle_aendern lehnt mit Satz ab', `public.handle_aendern('hurensohn_7') ->> 'grund'`, `'wortfilter'`)}
${gleich('handle_frei lehnt ab', `public.handle_frei('hurensohn_7') ->> 'grund'`, `'wortfilter'`)}
${pruefe('Suizidgedanken werden nie gesperrt', `public.wortfilter_pruefen('ich will nicht mehr leben', 'kommentar') is null`)}
${tu(kommentar('ich will nicht mehr leben'))}
${verboten('Unbekannte Stelle (kein Weg für Chats)', `perform public.wortfilter_pruefen('x', 'chat')`, "'22023'")}
${als(b)}
${verboten('Zweite Person: Kommentar', `insert into public.comments (post_id, user_id, text) values ('${POST}', '${b}', 'Missgeburt')`, FILTER)}
${chef}
-- Altbestand sperrt keine anderen Änderungen
alter table public.posts disable trigger wortfilter;
update public.posts set description = 'alt: Hurensohn' where id = '${POST}';
alter table public.posts enable trigger wortfilter;
${als(a)}
${tu(`update public.posts set location = 'Köln' where id = '${POST}'`)}
${tu(`update public.posts set description = 'alt: Hurensohn', location = 'Bonn' where id = '${POST}'`)}
${chef}
-- Widerspruch erfolgreich: Der alte Text kommt zurück, auch wenn er heute nicht mehr durchginge
${als(a)}
${verboten('Ohne den Schalter bleibt es gesperrt', kommentar('alt: Hurensohn'), FILTER)}
${chef} select set_config('request.jwt.claim.sub', '${b}', true); select set_config('allmedia.wiederherstellen', 'an', true);
${tu(kommentar('alt: Hurensohn'))} select set_config('allmedia.wiederherstellen', '', true); ${chef}
${gleich('Alter Text bleibt, Ort geht', `select location from public.posts where id = '${POST}'`, `'Bonn'`)}

-- 1c. Registrierung bricht nie ab
${registrieren(NEU1, 'hurensohn193', 'Hurensohn', 'probe193a@beispiel.test')}
${registrieren(NEU2, 'wichser.193', '', 'wichser@beispiel.test')}
${pruefe('Gesperrter Name: Konto mit anderem Namen', `exists (select 1 from public.profiles where id = '${NEU1}' and name = 'Neues Konto' and handle not ilike '%hurensohn%')`)}
${pruefe('Auch die E-Mail liefert keinen gesperrten Namen', `exists (select 1 from public.profiles where id = '${NEU2}' and handle not ilike '%wichser%' and name not ilike '%wichser%')`)}

-- 2. Québec
${gleich('514 ist Québec, 14', `select land || mindestalter from public.altersgrenze_fuer('+1 (514) 123-4567')`, `'CA-QC-51414'`)}
${gleich('416 (Toronto) bleibt 13', `select land || mindestalter from public.altersgrenze_fuer('+14161234567')`, `'US13'`)}
${gleich('0151 bleibt Deutschland', `select land from public.altersgrenze_fuer('0151 4181234')`, `'DE'`)}
${gleich('Québec hat 13 Zeilen', `select count(*)::int from public.altersgrenzen where land like 'CA-QC-%'`, '13')}

-- 3. Einladung: ansehen trägt nichts ein
insert into public.communities (id, name, topic, visibility, created_by) values ('${COMM}', 'Probe 193', 'Test', 'private', '${a}');
insert into public.community_members (community_id, user_id) values ('${COMM}', '${a}') on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name, erstellt_von) values ('${KANAL}', '${COMM}', 'thema-193', 'Thema 193', '${a}');
insert into public.einladungen (code, community_id, channel_id, erstellt_von) values ('${PRIVAT}', '${COMM}', null, '${a}'), ('${THEMA}', '${COMM}', '${KANAL}', '${a}');
${als(b)}
${pruefe('Vorschau nennt Name, privat, noch nicht Mitglied', `(select e ->> 'name' = 'Probe 193' and (e ->> 'privat')::boolean and not (e ->> 'mitglied')::boolean and (e ->> 'mitglieder')::int = 1 from public.einladung_ansehen('${PRIVAT}') e)`)}
${chef} ${pruefe('Nach der Vorschau kein Mitglied', `not ${mitglied(b)}`)} ${als(b)}
${verboten('Unterthema-Code öffnet keine private Community', `perform public.einladung_ansehen('${THEMA}')`, FILTER)}
${verboten('Annehmen ebenso', `perform public.einladung_annehmen('${THEMA}')`, FILTER)}
${verboten('Falscher Code', `perform public.einladung_ansehen('gibtesnichtabcdef23')`, FILTER)}
${pruefe('Annehmen liefert die Community', `public.einladung_annehmen('${PRIVAT}') ->> 'community_id' = '${COMM}'`)}
${chef} ${pruefe('Nach dem Annehmen Mitglied', mitglied(b))} ${als(b)}
${pruefe('Vorschau sagt jetzt: schon Mitglied', `(public.einladung_ansehen('${PRIVAT}') ->> 'mitglied')::boolean`)}
${pruefe('Unterthema: Mitglied der Community, aber noch nicht dort', `not (public.einladung_ansehen('${THEMA}') ->> 'mitglied')::boolean and public.einladung_ansehen('${THEMA}') ->> 'unterthema' = 'Thema 193'`)}
${chef}
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}', '${c}', 'messenger'), ('${a}', '${c}', 'videos');
${als(c)}
${pruefe('Nur im Messenger oder bei Videos blockiert: Einladung gilt', `public.einladung_ansehen('${PRIVAT}') ->> 'name' = 'Probe 193' and public.einladung_annehmen('${PRIVAT}') ->> 'community_id' = '${COMM}'`)}
${chef}
delete from public.blocks where user_id = '${a}' and blocked_user_id = '${c}';
delete from public.community_members where community_id = '${COMM}' and user_id = '${c}';
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}', '${c}', 'communitys');
${als(c)}
${verboten('Blockierte sehen keine Vorschau', `perform public.einladung_ansehen('${PRIVAT}')`, FILTER)}
${verboten('Blockierte treten nicht bei', `perform public.einladung_annehmen('${PRIVAT}')`, FILTER)}
${verboten('Direkt an die Prüfung', `perform intern.einladung_pruefen('${PRIVAT}')`)}
${verboten('Direkt an den Filter', `perform intern.wortfilter('x', 'name')`)}
${chef}
set local role anon;
${verboten('Ohne Anmeldung: Vorschau', `perform public.einladung_ansehen('${PRIVAT}')`)}
${verboten('Ohne Anmeldung: Annehmen', `perform public.einladung_annehmen('${PRIVAT}')`)}
${verboten('Ohne Anmeldung: Filter', `perform public.wortfilter_pruefen('x', 'name')`)}
reset role;
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: /./ });
  assert.ok(String(ergebnis?.message).includes(marker), ergebnis?.message ?? JSON.stringify(ergebnis));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 193, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
