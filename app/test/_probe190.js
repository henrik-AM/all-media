/**
 * Schema 190 (Stickersammlung, Altersgrenze der GIF-Suche). a und b sind eigene
 * Testkonten. Alles in einer verworfenen Transaktion.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_190_sticker_gif.sql'), 'utf8');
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
const pfad = (konto, n, endung = 'jpg') => `messages/${konto}-190-${n}.${endung}`;
const adr = (p) => `public.medien_adresse('${p}')`;
const datei = (konto, p) => `insert into storage.objects (bucket_id, name, owner, owner_id) values ('media', '${p}', '${konto}', '${konto}');`;
const rein = (konto, p, form = 'kreis') => `insert into public.sticker_sammlung (user_id, media_url, form) values ('${konto}', ${adr(p)}, '${form}')`;
const alter = (datum, status = 'frei') => `update public.konto_alter set geburtsdatum = ${datum}, status = '${status}' where user_id = '${a}';`;
const pA = pfad(a, 1), pA2 = pfad(a, 2), pB = pfad(b, 1), pZu = pfad(a, 3, 'amk.jpg');

async function main() {
  const marker = 'Probe 190 vollständig';
  const sql = `begin;
${schema}
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if;
end $$;
-- Nur in dieser Transaktion: der Altersschutz der Tabelle lässt Änderungen sonst nicht zu.
alter table public.konto_alter disable trigger user;
delete from public.sticker_sammlung where user_id in ('${a}','${b}');
${[[a, pA], [a, pA2], [b, pB], [a, pZu]].map(([k, p]) => datei(k, p)).join('\n')}

${als(a)}
${rein(a, pA)};
${pruefe('Eigener Sticker liegt in der Sammlung', `(select count(*) from public.sticker_sammlung) = 1`)}
${pruefe('Eigentümer sieht die Datei', `public.medium_sichtbar('${pA}')`)}
${verboten('Sticker für ein anderes Konto', rein(b, pA2))}
${verboten('Fremde Datei in die eigene Sammlung', rein(a, pB))}
${verboten('Verschlossene Datei', rein(a, pZu), "'23514'")}
${verboten('Fremde Adresse', `insert into public.sticker_sammlung (user_id, media_url) values ('${a}', 'https://fremd.example/messages/x.jpg')`, "'23514'")}
${verboten('Unbekannte Form', rein(a, pA2, 'stern'), "'23514'")}
${verboten('Zweimal derselbe', rein(a, pA), "'23505'")}
${verboten('Ändern', `update public.sticker_sammlung set form = 'eckig'`)}

${als(b)}
${pruefe('Andere sehen die Sammlung nicht', `not exists (select 1 from public.sticker_sammlung)`)}
${pruefe('Andere sehen die Datei nicht', `not public.medium_sichtbar('${pA}')`)}
delete from public.sticker_sammlung where user_id = '${a}';
${chef}
${pruefe('Fremdes Löschen wirkt nicht', `(select count(*) from public.sticker_sammlung where user_id = '${a}') = 1`)}
${pruefe('Datei gilt als benutzt', `public.bunny_medium_referenziert('${pA}') and not public.bunny_medium_referenziert('${pA2}')`)}
set local role anon;
${verboten('Ohne Anmeldung lesen', `perform 1 from public.sticker_sammlung`)}
${verboten('Ohne Anmeldung nach der GIF-Suche fragen', `perform public.gif_suche_erlaubt()`)}
reset role;

-- Datenauskunft
${als(a)}
${pruefe('Datenauskunft nennt den Sticker', `position('${pA}' in public.meine_daten()::text) > 0`)}
${chef}

-- Obergrenze
insert into public.sticker_sammlung (user_id, media_url) select '${a}', public.medien_adresse('messages/${a}-190-v' || n || '.jpg') from generate_series(1, 99) n;
${als(a)}
${verboten('Der 101. Sticker', rein(a, pA2), "'23514'")}
delete from public.sticker_sammlung where media_url like '%-190-v%';
${rein(a, pA2)};
${pruefe('Nach dem Löschen ist wieder Platz', `(select count(*) from public.sticker_sammlung) = 2`)}
${chef}

-- Altersgrenze
${[['36 Jahre', `date '1990-01-01'`, 'frei', true],
    ['genau 16 heute', `(current_date - interval '16 years')::date`, 'frei', true],
    ['morgen 16', `(current_date - interval '16 years' + interval '1 day')::date`, 'frei', false],
    ['15 Jahre', `(current_date - interval '15 years')::date`, 'frei', false],
    ['ohne Geburtsdatum', 'null', 'frei', false],
    ['ohne Datum, Status ohne_datum', 'null', 'ohne_datum', false],
    ['wartet auf Eltern', `date '1990-01-01'`, 'wartet', false]].map(([name, datum, status, soll]) => `${alter(datum, status)} ${als(a)}
${pruefe(`GIF-Suche: ${name} ist ${soll ? 'erlaubt' : 'gesperrt'}`, `public.gif_suche_erlaubt() = ${soll}`)} ${chef}`).join('\n')}
create temp table alter190 as select * from public.konto_alter where user_id = '${a}';
delete from public.konto_alter where user_id = '${a}';
${als(a)} ${pruefe('GIF-Suche: ohne Alterszeile gesperrt', `public.gif_suche_erlaubt() = false`)} ${chef}
insert into public.konto_alter select * from alter190;
${alter(`date '1990-01-01'`)}
alter table public.konto_alter enable trigger user;

-- Zurücksetzen und Kontolöschung
${als(a)} do $t$ begin perform public.zuruecksetzen('${a}'); end $t$; ${chef}
${pruefe('Zurücksetzen leert die Sammlung', `not exists (select 1 from public.sticker_sammlung where user_id = '${a}')`)}
${als(a)} ${rein(a, pA)}; ${chef}
do $t$ begin perform public.konto_loeschen_ausfuehren('${a}'); end $t$;
${pruefe('Kontolöschung nimmt Zeile und Datei mit', `not exists (select 1 from public.sticker_sammlung where user_id = '${a}') and exists (select 1 from public.medien_loeschauftraege where pfad = '${pA}')`)}
do $$ begin raise exception '${marker}'; end $$;`;
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message ?? JSON.stringify(ergebnis), new RegExp(marker));
  console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 190, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 900)); process.exitCode = 1; });
