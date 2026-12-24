/**
 * Schema 186 (Friend-Map: echte Standorte) mit eigenen Testkonten und
 * ausgedachten Orten. Die Transaktion wird verworfen.
 *
 * Jede Ablehnung steht neben einem erlaubten Gegenstück: `sieht` vorher,
 * `sieht` nachher wieder.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_186_karten_standorte.sql'), 'utf8');
let anzahl = 0;
const pruefe = (name, ausdruck) => {
  anzahl++;
  return `do $p$ begin
    if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if;
  end $p$;`;
};
/** Erwartet einen Fehler mit diesem SQLSTATE. */
const lehntAb = (name, befehl, code) => {
  anzahl++;
  return `do $p$ begin
    begin ${befehl}; exception when others then
      if sqlstate <> '${code}' then raise exception 'FEHLT: ${name} (%: %)', sqlstate, sqlerrm; end if;
      return;
    end;
    raise exception 'FEHLT: ${name}';
  end $p$;`;
};
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true);
  set local role authenticated;`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);`;
const n = `(select count(*) from public.karte_standorte_lesen('${b}') where user_id = '${a}')`;
const sieht = (wann) => als(b) + pruefe(`Kontakt sieht den Ort (${wann})`, `${n} = 1`);
const siehtNicht = (wann) => als(b) + pruefe(`Kein Ort: ${wann}`, `${n} = 0`);
const id = "current_setting('probe.id')::uuid";
const vorher = `(public.karte_standort_stand('${a}') ->> 'id')::uuid`;
const start = (genau, minuten) => `${als(a)} select set_config('probe.id', public.karte_standort_start('${a}', ${vorher}, ${genau}, ${minuten}) ->> 'id', true);`;
const schreibe = (la, ln) => `public.karte_standort_schreiben(${id}, ${la}, ${ln})`;
const alter = (s, wert) => `${chef} update intern.karten_standorte set ${s} = ${wert} where user_id = '${a}';`;

async function main() {
  const marker = 'Probe 186 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
delete from public.blocks where user_id in ('${a}', '${b}') and blocked_user_id in ('${a}', '${b}');
delete from public.visibility_settings where user_id = '${a}' and bereich = 'standort';
delete from public.visibility_exceptions where user_id = '${a}' and bereich = 'standort';
insert into public.contacts (user_id, contact_id, status) values ('${a}', '${b}', 'friend'), ('${b}', '${a}', 'friend')
  on conflict (user_id, contact_id) do update set status = 'friend';
update public.konto_alter set geburtsdatum = '1990-01-01', eltern_id = null, mindestalter = 16, status = 'frei' where user_id = '${a}';
delete from intern.karten_standorte where user_id in ('${a}', '${b}');

${pruefe('Keine Clientrechte an der Tabelle', "not has_table_privilege('authenticated', 'intern.karten_standorte', 'select,insert,update,delete')")}
${pruefe('Anonym nichts aufrufbar', `not exists (select 1 from pg_proc p where p.proname like 'karte%standort%' and has_function_privilege('anon', p.oid, 'execute'))`)}
${pruefe('Helfer nicht für Clients', "not has_function_privilege('authenticated', 'intern.karte_standort_erlaubt(uuid,uuid)', 'execute')")}
${pruefe('Prozentwerte weg', 'not exists (select 1 from public.friend_pins)')}
${pruefe('Keine Funktion schreibt Prozentwerte', `not exists (select 1 from pg_proc where prosrc ~ '(insert into|delete from) public.friend_pins')`)}
${pruefe('Nicht in Realtime', "not exists (select 1 from pg_publication_tables where tablename = 'karten_standorte')")}
${pruefe('Bereinigung steht im Plan', "exists (select 1 from cron.job where jobname = 'all-media-karten-standorte-bereinigen')")}

${als(a)}
${pruefe('Vorgabe aus', `not (public.karte_standort_stand('${a}') ->> 'aktiv')::boolean`)}
${pruefe('friend_pins bleibt für alte App-Stände lesbar', '(select count(*) from public.friend_pins) = 0')}
${lehntAb('friend_pins nicht mehr beschreibbar', `insert into public.friend_pins (user_id, x, y) values ('${a}', 1, 1)`, '42501')}
${siehtNicht('ohne Freigabe')}
${start(true, 60)}
${siehtNicht('Freigabe ohne Ort')}
${als(a)}
${pruefe('Erster Ort', `${schreibe(50.123456, 8.654321)} = 'geschrieben'`)}
${sieht('genau')}
${pruefe('Genau auf vier Stellen', `(select lat = 50.1235 and lng = 8.6543 and genau and vor_sekunden >= 0 from public.karte_standorte_lesen('${b}') where user_id = '${a}')`)}
${lehntAb('Betrachter liest die Tabelle nicht direkt', 'perform 1 from intern.karten_standorte', '42501')}
${pruefe('Betrachter schreibt nicht in fremde Freigabe', `${schreibe(1, 1)} = 'aus'`)}
${pruefe('Betrachter beendet nur Eigenes', `not public.karte_standort_beenden(${id})`)}
${sieht('nach fremdem Beenden')}
${als(a)}
${lehntAb('Unmöglicher Ort', `perform ${schreibe(91, 8)}`, '22023')}
${lehntAb('Ort NaN', `perform ${schreibe("'NaN'", 8)}`, '22023')}
${pruefe('Zu schnell: nichts geschrieben', `${schreibe(51, 9)} = 'unveraendert'`)}
${alter('geaendert', "now() - interval '1 minute'")} ${als(a)}
${pruefe('Kaum bewegt: nichts geschrieben', `${schreibe(50.1236, 8.6543)} = 'unveraendert'`)}
${pruefe('Merklich bewegt: geschrieben', `${schreibe(50.1335, 8.6543)} = 'geschrieben'`)}
${alter('geaendert', "now() - interval '5 minutes'")} ${als(a)}
${pruefe('Nach fünf Minuten auch ohne Bewegung', `${schreibe(50.1335, 8.6543)} = 'geschrieben'`)}
${pruefe('Kein Verlauf: eine Zeile', `public.karte_standort_stand('${a}') ->> 'lat' = '50.1335'`)}

${chef} insert into public.visibility_settings (user_id, bereich, stufe) values ('${a}', 'standort', 'niemand')
  on conflict (user_id, bereich) do update set stufe = excluded.stufe;
${siehtNicht('Stufe Niemand')}
${chef} update public.visibility_settings set stufe = 'niemand_bis_auf' where user_id = '${a}' and bereich = 'standort';
${siehtNicht('Niemand bis auf, leere Liste')}
${chef} insert into public.visibility_exceptions (user_id, bereich, target_id, liste) values ('${a}', 'standort', '${b}', 'erlaubt');
${sieht('Niemand bis auf, eingetragen')}
${chef} update public.visibility_settings set stufe = 'alle_bis_auf' where user_id = '${a}' and bereich = 'standort';
insert into public.visibility_exceptions (user_id, bereich, target_id, liste) values ('${a}', 'standort', '${b}', 'gesperrt');
${siehtNicht('ausgenommen')}
${chef} update public.visibility_settings set stufe = 'alle' where user_id = '${a}' and bereich = 'standort';
${sieht('Stufe Alle')}
${chef} delete from public.contacts where user_id = '${a}' and contact_id = '${b}';
${siehtNicht('nur der Betrachter hat eingetragen (Fremder mit Nummer)')}
${chef} insert into public.contacts (user_id, contact_id, status) values ('${a}', '${b}', 'pending');
${siehtNicht('offene Anfrage')}
${chef} update public.contacts set status = 'friend' where user_id = '${a}' and contact_id = '${b}';
delete from public.contacts where user_id = '${b}' and contact_id = '${a}';
${siehtNicht('Betrachter hat den Kontakt gelöscht')}
${chef} insert into public.contacts (user_id, contact_id, status) values ('${b}', '${a}', 'friend');
${sieht('wieder gegenseitig')}
${['messenger', 'videos', 'communitys'].map((bereich) => `${chef} insert into public.blocks (user_id, blocked_user_id, bereich) values ('${a}', '${b}', '${bereich}');
${siehtNicht(`blockiert in ${bereich}`)}
${chef} delete from public.blocks where user_id = '${a}' and blocked_user_id = '${b}';`).join('\n')}
insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}', '${a}', 'messenger');
${siehtNicht('Betrachter hat blockiert')}
${chef} delete from public.blocks where user_id = '${b}' and blocked_user_id = '${a}';
update public.konto_alter set status = 'abgelehnt', geburtsdatum = current_date - interval '12 years' where user_id = '${a}';
${siehtNicht('Konto ruht (Zustimmung zurückgenommen)')}
${chef} update public.konto_alter set status = 'frei', geburtsdatum = '1990-01-01' where user_id = '${a}';
${sieht('Konto wieder frei')}

${alter('geaendert', "now() - interval '24 hours 1 second'")}
${siehtNicht('Ort älter als 24 Stunden')}
${chef} select intern.karten_standorte_bereinigen();
${pruefe('Alter Ort gelöscht, Freigabe läuft weiter', `(select lat is null and lng is null from intern.karten_standorte where user_id = '${a}')`)}
${als(a)}
${pruefe('Danach wieder schreibbar', `${schreibe(50.2, 8.7)} = 'geschrieben'`)}
${sieht('nach neuem Ort')}
${alter('bis', "now() - interval '1 second'")}
${siehtNicht('Dauer abgelaufen')}
${als(a)}
${pruefe('Abgelaufen: Schreiben sagt aus', `${schreibe(50.4, 8.7)} = 'aus'`)}
${pruefe('Abgelaufen: Stand aus', `not (public.karte_standort_stand('${a}') ->> 'aktiv')::boolean`)}
${chef} select intern.karten_standorte_bereinigen();
${pruefe('Abgelaufene Freigabe gelöscht', `not exists (select 1 from intern.karten_standorte where user_id = '${a}')`)}

${start(true, 480)} ${pruefe('Neue Freigabe', `${schreibe(50.3, 8.8)} = 'geschrieben'`)}
${start(false, 480)}
${siehtNicht('Wechsel auf ungefähr löscht den genauen Ort')}
${als(a)} ${pruefe('Ungefähr geschrieben', `${schreibe(50.1234, 8.6789)} = 'geschrieben'`)}
${chef} ${pruefe('Ungefähr gerundet gespeichert', `(select lat = 50.1 and lng = 8.7 and not genau from intern.karten_standorte where user_id = '${a}')`)}
${als(a)}
${pruefe('Auskunft kennt den Ort', `public.meine_daten() -> 'standort_auf_der_karte' ->> 'lat' = '50.1'`)}
${pruefe('Auskunft ohne Prozentwerte', `not (public.meine_daten() ? 'angeheftete_freunde')`)}
${lehntAb('Start mit veralteter Freigabe', `perform public.karte_standort_start('${a}', gen_random_uuid(), true, 60)`, '55000')}
${lehntAb('Start ohne Kenntnis der laufenden', `perform public.karte_standort_start('${a}', null, true, 60)`, '55000')}
${lehntAb('Start für ein anderes Konto', `perform public.karte_standort_start('${b}', null, true, 60)`, '42501')}
${lehntAb('Stand für ein anderes Konto', `perform public.karte_standort_stand('${b}')`, '42501')}
${pruefe('Beenden einer fremden Kennung ändert nichts', "not public.karte_standort_beenden(gen_random_uuid())")}
${sieht('nach falscher Kennung')}
${pruefe('Orte nur für das eigene Konto', `not exists (select 1 from public.karte_standorte_lesen('${a}'))`)}
${pruefe('Ende nicht verraten', `(select rest_sekunden is null from public.karte_standorte_lesen('${b}') where user_id = '${a}')`)}
${alter('bis', "now() + interval '40 seconds'")} ${als(b)}
${pruefe('Kurz vor Schluss mit Restzeit', `(select rest_sekunden between 38 and 40 from public.karte_standorte_lesen('${b}') where user_id = '${a}')`)}
${als(a)}
${pruefe('Stand nennt die Restzeit', `(public.karte_standort_stand('${a}') ->> 'rest_sekunden')::int between 38 and 40`)}
${pruefe('Beenden', `public.karte_standort_beenden(${id})`)}
${lehntAb('Verspätete Änderung schaltet nicht wieder ein', `perform public.karte_standort_start('${a}', ${id}, true, 60)`, '55000')}
${pruefe('Verspätetes Schreiben legt nichts an', `${schreibe(50.5, 8.7)} = 'aus' and not (public.karte_standort_stand('${a}') ->> 'aktiv')::boolean`)}
${siehtNicht('beendet')}

${als(a)} ${lehntAb('Erfundene Dauer', `perform public.karte_standort_start('${a}', null, false, 2000)`, '22023')}
${start(false, 'null')} ${pruefe('Ab 18 unbefristet', `public.karte_standort_stand('${a}') ->> 'bis' is null and ${schreibe(50.1, 8.7)} = 'geschrieben'`)}
${sieht('ab 18 unbefristet')}
${alter('beginn', "now() - interval '23 hours'")} update public.konto_alter set geburtsdatum = current_date - interval '17 years' where user_id = '${a}';
${sieht('nachträglich unter 18, noch keine 24 Stunden')}
${alter('beginn', "now() - interval '24 hours 1 second'")}
${siehtNicht('nachträglich unter 18, 24 Stunden vorbei')}
${als(a)} ${lehntAb('Unter 18 nicht unbefristet', `perform public.karte_standort_start('${a}', null, false, null)`, '42501')}
${start(false, 1440)} ${pruefe('Unter 18 mit 24 Stunden', `(public.karte_standort_stand('${a}') ->> 'unter_18')::boolean and ${schreibe(50.1, 8.7)} = 'geschrieben'`)}
${sieht('unter 18, Kontakt')}
${alter('beginn', "now() - interval '23 hours'")} ${start(true, 1440)}
${pruefe('Unter 18 verlängert eine Änderung nicht', `(public.karte_standort_stand('${a}') ->> 'rest_sekunden')::int <= 3600 and ${schreibe(50.1, 8.7)} = 'geschrieben'`)}
${alter('beginn', 'now()')} ${start(false, 1440)} ${pruefe('Wieder ungefähr', `${schreibe(50.1, 8.7)} = 'geschrieben'`)}
${chef} update public.konto_alter set eltern_id = '${b}', geburtsdatum = current_date - interval '14 years' where user_id = '${a}';
${siehtNicht('Elternteil, obwohl Kontakt')}
${pruefe('Elternteil sieht die Einstellung', `(select (k -> 'standort' ->> 'aktiv')::boolean and not (k -> 'standort' ->> 'genau')::boolean and k -> 'standort' ->> 'stufe' = 'alle' and k -> 'standort' ->> 'bis' is not null from jsonb_array_elements(public.meine_kinder()) k where k ->> 'id' = '${a}')`)}
${pruefe('Elternteil bekommt keinen Ort', `public.meine_kinder()::text !~ '"(lat|lng)"'`)}
${chef} update public.konto_alter set geburtsdatum = '1990-01-01' where user_id = '${a}';
${siehtNicht('Elternteil auch nach dem 18. Geburtstag')}
${pruefe('Ab 18 sehen Eltern die Einstellung nicht mehr', `(select k -> 'standort' = 'null'::jsonb from jsonb_array_elements(public.meine_kinder()) k where k ->> 'id' = '${a}')`)}
${chef} update public.konto_alter set eltern_id = null, geburtsdatum = null where user_id = '${a}';
update public.profiles set geburtsdatum = null where id = '${a}';
${als(a)} ${lehntAb('Ohne Geburtsdatum nicht unbefristet', `perform public.karte_standort_start('${a}', null, false, null)`, '42501')}
${chef} ${pruefe('Fremdschlüssel löscht mit dem Konto', `(select confdeltype = 'c' from pg_constraint where conrelid = 'intern.karten_standorte'::regclass and contype = 'f')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message || '', new RegExp(marker));
  const rest = await frage(`select count(*)::int as anzahl from pg_proc where proname = 'karte_standort_stand'`);
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 186), Transaktion verworfen (Funktionen vorher schon da: ${rest[0].anzahl ? 'ja' : 'nein'}).`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
