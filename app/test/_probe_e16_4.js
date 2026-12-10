#!/usr/bin/env node
/**
 * Schema E16-4 (Kasten 4: Zwei-Faktor, Geräte, Kopplung) in einer
 * VERWORFENEN Transaktion proben — Vorlage _probe97.js.
 *
 *   begin;
 *     Schemadatei komplett
 *     als Eigentümer: Probe-Sitzungen und einen bestätigten TOTP-Faktor für
 *       das Testkonto anlegen, Spenden-PIN/Entsperrcode des Testkontos merken
 *     als Testkonto / Prüfkonto / anon: normaler Weg und Angriff
 *   Ergebnis per raise → alles zurückgerollt, nichts bleibt.
 *
 * Nur die eigenen Konten (Prüfkonto, Testkonto).
 *
 * Start:  SUPABASE_TOKEN=… node test/_probe_e16_4.js <schemadatei>
 */

const fs = require('fs');
const path = require('path');

const PROJEKT = process.env.SUPABASE_PROJEKT || 'ijztosbjfybdgotpdixw';
const TOKEN = process.env.SUPABASE_TOKEN || '';
const DATEI = process.argv[2];
if (!TOKEN || !DATEI) {
  console.error('SUPABASE_TOKEN und Schemadatei nötig.');
  process.exit(1);
}

const PRUEFKONTO = '62616c1d-82e2-4ee4-aab9-950e40e438a4'; // all.media.prueflauf@web.de
const TESTKONTO = '3baafacd-bbdb-40fb-8ef4-a4e365ae00c4'; // test@all-media.app
const S1 = 'e1640000-0000-4000-8000-000000000001'; // Sitzung „dieses Gerät“ des Testkontos
const S2 = 'e1640000-0000-4000-8000-000000000002'; // zweites Gerät des Testkontos
const S3 = 'e1640000-0000-4000-8000-000000000003'; // Sitzung des Prüfkontos
const FAKTOR = 'e1640000-0000-4000-8000-0000000000f1';

let fehler = 0;
let anzahl = 0;
const pruefe = (name, wahr, zusatz = '') => {
  anzahl++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

const merke = (schluessel, ausdruck) =>
  `perform set_config('probe.erg', current_setting('probe.erg', true) || '${schluessel}=' || coalesce((${ausdruck})::text, 'null') || ' ', true);`;
const fehlerVon = (name, anweisung) => `
  begin ${anweisung}; ${merke(name, "'kein_fehler'")}
  exception when others then ${merke(name, "sqlerrm")}
  end;`;
const claims = (konto, aal, sitzung) =>
  JSON.stringify(
    Object.assign(
      { sub: konto, role: 'authenticated', aal },
      sitzung ? { session_id: sitzung } : {}
    )
  );
const als = (konto, aal, sitzung, rumpf) => `
  reset role;
  select set_config('request.jwt.claims', '${claims(konto, aal, sitzung)}', true),
         set_config('request.jwt.claim.sub', '${konto}', true);
  set local role authenticated;
  do $p$ declare n int; j jsonb; begin
    ${rumpf}
  end $p$;
  reset role;`;
const alsAnon = (rumpf) => `
  reset role;
  select set_config('request.jwt.claims', '{"role":"anon"}', true),
         set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  do $p$ declare n int; begin
    ${rumpf}
  end $p$;
  reset role;`;

const schema = fs.readFileSync(path.resolve(DATEI), 'utf8');

const sql = `
begin;
select set_config('probe.erg', '', true);
${schema}

-- Ausgangslage als Eigentümer
insert into auth.sessions (id, user_id, created_at, updated_at, aal, user_agent)
values ('${S1}', '${TESTKONTO}', now() - interval '2 days', now(), 'aal1', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'),
       ('${S2}', '${TESTKONTO}', now() - interval '5 days', now() - interval '3 hours', 'aal1', 'AllMedia/1 CFNetwork/1568 Darwin/24.0.0'),
       ('${S3}', '${PRUEFKONTO}', now(), now(), 'aal1', 'node');
delete from public.spendencodes where user_id = '${TESTKONTO}';
insert into public.entsperrcodes (user_id, code_hash, updated_at)
values ('${TESTKONTO}', extensions.crypt('abc123', extensions.gen_salt('bf', 4)), now())
on conflict (user_id) do update set code_hash = excluded.code_hash;
delete from public.entsperrcode_versuche where user_id = '${TESTKONTO}';

-- A: ohne Faktor, aal1 — alles wie bisher
${als(TESTKONTO, 'aal1', S1, `
  ${merke('A_frei', 'public.konto_freigegeben()')}
  ${fehlerVon('A_vorab', 'perform vorab.anfrage_pruefen()')}
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}';
  ${merke('A_fremdprofil', 'n')}
  -- Prüfläufe hinterlassen beim Testkonto Hunderte echte Sitzungen; die
  -- Liste ist auf 50 begrenzt. Belegt wird: das zweite Gerät steht drin.
  select count(*) into n from public.meine_geraete() g where g.id = '${S2}';
  ${merke('A_geraete', 'n')}
  select count(*) into n from public.meine_geraete() g where g.aktuell;
  ${merke('A_aktuell', 'n')}
  select count(*) into n from public.meine_geraete() g where g.id = '${S3}';
  ${merke('A_fremdgeraet', 'n')}
`)}

-- B: Kopplung umgekehrt
${als(TESTKONTO, 'aal1', S1, `
  j := public.spendencode_aus_entsperrcode('falsch1');
  ${merke('B_falsch', "j->>'grund'")}
  j := public.spendencode_aus_entsperrcode('abc123');
  ${merke('B_ok', "j->>'ok'")}
  j := public.spendencode_aus_entsperrcode('abc123');
  ${merke('B_doppelt', "j->>'grund'")}
`)}
select count(*) from public.entsperrcodes where user_id = '${TESTKONTO}' \\gset
do $$ begin ${merke('B_pin', `(select count(*) from public.spendencodes where user_id = '${TESTKONTO}')`)} end $$;
do $$ begin ${merke('B_eigen_weg', `(select count(*) from public.entsperrcodes where user_id = '${TESTKONTO}')`)} end $$;
do $$ begin ${merke('B_pin_stimmt', `public.spendencode_stimmt('${TESTKONTO}', 'ABC123')`)} end $$;
-- B2: zu kurz als PIN
delete from public.spendencodes where user_id = '${TESTKONTO}';
insert into public.entsperrcodes (user_id, code_hash, updated_at)
values ('${TESTKONTO}', extensions.crypt('1234', extensions.gen_salt('bf', 4)), now())
on conflict (user_id) do update set code_hash = excluded.code_hash;
${als(TESTKONTO, 'aal1', S1, `
  j := public.spendencode_aus_entsperrcode('1234');
  ${merke('B2_kurz', "j->>'grund'")}
`)}

-- G: Koppeln atomar (Schema 146). Stand: eigener Code '1234', keine PIN.
${als(TESTKONTO, 'aal1', S1, `
  j := public.entsperrcode_koppeln('1234');
  ${merke('G_ohne_pin', "j->>'grund'")}
`)}
do $$ begin ${merke('G_code_bleibt', `(select count(*) from public.entsperrcodes where user_id = '${TESTKONTO}')`)} end $$;
insert into public.spendencodes (user_id, code_hash, geaendert_am) values ('${TESTKONTO}', extensions.crypt('ABCDEF', extensions.gen_salt('bf', 4)), now());
${als(TESTKONTO, 'aal1', S1, `
  j := public.entsperrcode_koppeln('9999');
  ${merke('G_falsch', "j->>'grund'")}
  j := public.entsperrcode_koppeln('1234');
  ${merke('G_ok', "j->>'ok'")}
`)}
do $$ begin ${merke('G_code_weg', `(select count(*) from public.entsperrcodes where user_id = '${TESTKONTO}')`)} end $$;
${alsAnon(`
  ${fehlerVon('G_anon', "perform public.entsperrcode_koppeln('1234')")}
`)}

-- C: Prüfkonto greift fremdes Gerät an
${als(PRUEFKONTO, 'aal1', S3, `
  j := public.geraet_abmelden('${S2}');
  ${merke('C_fremd', "j->>'grund'")}
`)}
do $$ begin ${merke('C_steht', `(select count(*) from auth.sessions where id = '${S2}')`)} end $$;

-- D: Testkonto meldet zweites Gerät ab, nicht sich selbst
${als(TESTKONTO, 'aal1', S1, `
  j := public.geraet_abmelden('${S1}');
  ${merke('D_selbst', "j->>'grund'")}
  j := public.geraet_abmelden('${S2}');
  ${merke('D_ok', "j->>'ok'")}
`)}
-- … und das abgemeldete Gerät kommt nicht mehr hinein
${als(TESTKONTO, 'aal1', S2, `
  ${merke('D_frei_weg', 'public.konto_freigegeben()')}
  ${fehlerVon('D_vorab', 'perform vorab.anfrage_pruefen()')}
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}';
  ${merke('D_fremdprofil', 'n')}
`)}

-- E: Zwei-Faktor bestätigt
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values ('${FAKTOR}', '${TESTKONTO}', 'Probe', 'totp', 'verified', now(), now(), 'PROBEPROBEPROBE');
${als(TESTKONTO, 'aal1', S1, `
  ${merke('E_aal1_frei', 'public.konto_freigegeben()')}
  ${fehlerVon('E_aal1_vorab', 'perform vorab.anfrage_pruefen()')}
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}';
  ${merke('E_aal1_fremd', 'n')}
  select count(*) into n from public.profiles where id = '${TESTKONTO}';
  ${merke('E_aal1_eigen', 'n')}
  j := public.geraet_abmelden('${S1}');
  ${merke('E_aal1_abmelden', "j->>'grund'")}
`)}
${als(TESTKONTO, 'aal2', S1, `
  ${merke('E_aal2_frei', 'public.konto_freigegeben()')}
  ${fehlerVon('E_aal2_vorab', 'perform vorab.anfrage_pruefen()')}
  select count(*) into n from public.profiles where id = '${PRUEFKONTO}';
  ${merke('E_aal2_fremd', 'n')}
`)}
-- Andere Konten ohne Faktor merken nichts
${als(PRUEFKONTO, 'aal1', S3, `
  ${merke('E_anderes_frei', 'public.konto_freigegeben()')}
`)}
-- Unbestätigter Faktor sperrt nicht (Einrichtung läuft noch)
update auth.mfa_factors set status = 'unverified' where id = '${FAKTOR}';
${als(TESTKONTO, 'aal1', S1, `
  ${merke('E_unbestaetigt_frei', 'public.konto_freigegeben()')}
`)}

-- F: anon
${alsAnon(`
  ${fehlerVon('F_vorab', 'perform vorab.anfrage_pruefen()')}
  ${fehlerVon('F_geraete', 'perform public.meine_geraete()')}
  ${fehlerVon('F_intern', 'perform intern.sitzung_gueltig()')}
`)}
${als(TESTKONTO, 'aal1', S1, `
  ${fehlerVon('F_intern_auth', 'perform intern.sitzung_gueltig()')}
`)}

do $$ begin raise exception 'ERG %', current_setting('probe.erg', true); end $$;
`;

(async () => {
  // \\gset ist psql, nicht SQL — die Zeile wird entfernt.
  const text = sql.replace(/^select count\(\*\) from public\.entsperrcodes where user_id = '[^']+' \\gset\n/m, '');
  const antwort = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${PROJEKT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: text }),
  });
  const roh = await antwort.text();
  const m = roh.match(/ERG ([^"\\]*)/);
  if (!m) {
    console.error('Keine Ergebnisse — Antwort:', roh.slice(0, 1500));
    process.exit(2);
  }
  const erg = Object.fromEntries(
    m[1].trim().split(/ (?=[A-Z][A-Za-z0-9]*_)/).map((t) => {
      const i = t.indexOf('=');
      return [t.slice(0, i), t.slice(i + 1)];
    })
  );
  const ist = (k, w) => pruefe(`${k} = ${w}`, erg[k] === w, `ist ${erg[k]}`);
  const enthaelt = (k, w) => pruefe(`${k} enthält ${w}`, String(erg[k] || '').includes(w), `ist ${erg[k]}`);

  console.log('A — ohne Faktor wie bisher');
  ist('A_frei', 'true');
  ist('A_vorab', 'kein_fehler');
  ist('A_fremdprofil', '1');
  ist('A_geraete', '1');
  ist('A_aktuell', '1');
  ist('A_fremdgeraet', '0');
  console.log('B — Entsperrcode als Spenden-PIN');
  ist('B_falsch', 'bisher_falsch');
  ist('B_ok', 'true');
  ist('B_pin', '1');
  ist('B_doppelt', 'pin_vorhanden');
  ist('B_eigen_weg', '0');
  ist('B_pin_stimmt', 'true');
  ist('B2_kurz', 'ungueltig');
  console.log('G — Koppeln atomar');
  ist('G_ohne_pin', 'keine_pin');
  ist('G_code_bleibt', '1');
  ist('G_falsch', 'bisher_falsch');
  ist('G_ok', 'true');
  ist('G_code_weg', '0');
  enthaelt('G_anon', 'permission denied');
  console.log('C — fremdes Gerät');
  ist('C_fremd', 'nicht_gefunden');
  ist('C_steht', '1');
  console.log('D — Gerät abmelden');
  ist('D_selbst', 'dieses_geraet');
  ist('D_ok', 'true');
  ist('D_frei_weg', 'false');
  enthaelt('D_vorab', 'sitzung_beendet');
  ist('D_fremdprofil', '0');
  console.log('E — Zwei-Faktor');
  ist('E_aal1_frei', 'false');
  enthaelt('E_aal1_vorab', 'zwei_faktor_noetig');
  ist('E_aal1_fremd', '0');
  ist('E_aal1_eigen', '1');
  ist('E_aal1_abmelden', 'nicht_angemeldet');
  ist('E_aal2_frei', 'true');
  ist('E_aal2_vorab', 'kein_fehler');
  ist('E_aal2_fremd', '1');
  ist('E_anderes_frei', 'true');
  ist('E_unbestaetigt_frei', 'true');
  console.log('F — anon und Rechte');
  ist('F_vorab', 'kein_fehler');
  enthaelt('F_geraete', 'permission denied');
  enthaelt('F_intern', 'permission denied');
  enthaelt('F_intern_auth', 'permission denied');

  console.log(`\n${anzahl - fehler}/${anzahl} bestanden`);
  process.exit(fehler ? 1 : 0);
})();
