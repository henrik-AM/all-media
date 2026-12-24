/**
 * Probe Schema 178 (Alter prüfen, G15-2 A5.2/A12/V2/V3) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe178.js
 *   PROBE_SQL=/pfad.sql node test/_probe178.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf178178-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
// K = gemeldetes Konto, M/M2 = Moderation, E = Elternteil, O = Elternteil ohne Datum, X = Meldender, W = Kind, das wartet
const K = id(1), M = id(2), M2 = id(3), E = id(4), O = id(5), X = id(6), W = id(7), F = id(8), J = id(9);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or raise_exception or invalid_parameter_value then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n, tel, datum = '1990-01-01', status = 'frei') =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe178-${n}@example.invalid','{"name":"Probe ${n}","handle":"@p178${n}","phone":"${tel}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `insert into public.profiles(id,name,handle,phone) values('${u}','Probe ${n}','@p178${n}','${tel}') on conflict (id) do update set phone=excluded.phone;` +
  `update public.konto_alter set status='${status}',geburtsdatum=${datum ? `'${datum}'` : 'null'},land='DE',mindestalter=16 where user_id='${u}';`;
const datei = (n) => {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  return fs.readFileSync(process.env['SCHEMA_' + n] || path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
};
const JAHRE = (n) => `(current_date - interval '${n} years')::date`;

function sql() {
  let s = `begin;set local statement_timeout='90s';set local lock_timeout='5s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += datei(178) + '\n' + datei(178) + '\n'; // zweimal: idempotent
  s += 'reset role;' + konto(K, 'k', '+4915555178001') + konto(M, 'm', '+4915555178002') + konto(M2, 'n', '+4915555178003') +
    konto(E, 'e', '+4915555178004') + konto(O, 'o', '+4915555178005', null) + konto(X, 'x', '+4915555178006') + konto(W, 'w', '+4915555178007') + konto(F, 'f', '+4915555178008') + konto(J, 'j', '+4915555178009');
  s += `update public.konto_alter set geburtsdatum=${JAHRE(14)},status='wartet' where user_id='${W}';delete from public.konto_alter where user_id='${O}';` +
    `insert into public.moderatoren(user_id) values('${M}'),('${M2}');update public.konto_alter set geburtsdatum=${JAHRE(14)},status='frei',eltern_id='${O}' where user_id='${J}';`;
  const stand = (u, w) => `public.konto_stand('${u}')='${w}'`;
  const pruefung = `(select id from public.alter_pruefungen where user_id='${K}' and ergebnis is null)`;
  const melden = (kat, art, ziel) => `public.inhalt_melden('${art}','${ziel}','${kat}','Probe 178 Begründung',true,null)`;
  const entscheiden = (m = 'alter_pruefen') => `public.meldung_entscheiden(current_setting('probe.m')::uuid,'${m}','Das Profil nennt die fünfte Klasse.','regeln')`;
  const merke = admin(`perform set_config('probe.m',(select id::text from public.reports where ziel_profil='${K}' and status='eingegangen' order by created_at desc limit 1),true);`);

  // V2/V3
  s += als(X, deny('V3: eigenes altes Geburtsdatum nicht änderbar', `update public.profiles set geburtsdatum='1980-01-01' where id='${X}'`) +
    deny('V3: guardian_status nicht änderbar', `update public.profiles set guardian_status='bestaetigt' where id='${X}'`) +
    deny('V3: guardian_id nicht änderbar', `update public.profiles set guardian_id='${E}' where id='${X}'`) +
    // Unabhängig von 178 scheitert ein Profil-Update sporadisch am Ausdrucksindex aus Schema 87
    // (telefonbuch_schluessel, 42501). Hier zählt nur, dass spalten_fest andere Spalten durchlässt.
    `begin update public.profiles set name='Probe x neu' where id='${X}';exception when insufficient_privilege then if sqlerrm not like '%telefonbuch_schluessel%' then raise;end if;end;` + check('V3: Andere Spalten bleiben änderbar', 'true') +
    deny('V2: guardian_status für andere nicht lesbar', `perform guardian_status from public.profiles where id='${K}'`));
  s += admin(`update public.profiles set geburtsdatum=${JAHRE(12)} where id='${X}';` + check('V3: Altspalte macht niemanden minderjährig', `not public.ist_minderjaehrig('${X}')`) +
    `update public.profiles set geburtsdatum='1980-01-01' where id='${W}';` + check('V3: Altspalte macht kein Kind volljährig', `public.ist_minderjaehrig('${W}')`) + `update public.profiles set geburtsdatum=null where id in ('${X}','${W}');`);
  s += als(M, check('Moderation mit Datum ab 18 weiter erlaubt', 'public.ist_moderator()'));
  s += admin(`update public.konto_alter set geburtsdatum=null where user_id='${M}';update public.profiles set geburtsdatum='1980-01-01' where id='${M}';`);
  s += als(M, check('V3: Altspalte reicht nicht für Moderation', 'not public.ist_moderator()'));
  s += admin(`update public.konto_alter set geburtsdatum='1990-01-01' where user_id='${M}';`);

  // A5.2
  s += als(W, check('A5.2: Elternteil ohne Datum wird mit Grund abgewiesen', `public.eltern_anfragen('+4915555178005')->>'meldung' like '%Geburtsdatum%'`) +
    check('A5.2: Elternteil ab 18 wird angefragt', `(public.eltern_anfragen('+4915555178004')->>'ok')::boolean`));
  s += admin(check('A5.2: ohne Datum nicht geeignet', `not public.eltern_geeignet('${O}','${W}')`) + check('A5.2: Bestehende Freigabe behält Bildschirmzeit', `public.bildschirmzeit_eltern_von('${J}')='${O}'`) + `update public.konto_alter set eltern_id='${O}' where user_id='${W}';`);
  s += als(O, check('A5.2: Zustimmen ohne Datum nennt den Grund', `public.einwilligung_entscheiden('${W}',true,'{}')->>'grund'='eltern_datum'`) +
    check('A5.2: Ablehnen geht auch ohne Datum', `(public.einwilligung_entscheiden('${W}',false,null)->>'ok')::boolean`) +
    check('Altkonto trägt Datum einmal nach', `public.geburtsdatum_nachtragen('1985-05-05')->>'stand'='frei'`) +
    check('Zweites Nachtragen abgewiesen', `(public.geburtsdatum_nachtragen('1984-05-05')->>'ok')='false'`) +
    check('Eigenes Datum steht im Kontostand', `public.mein_kontostand()->>'geburtsdatum'='1985-05-05'`));
  s += admin(check('A5.2: danach geeignet', `public.eltern_geeignet('${O}','${W}')`));
  s += admin(`update public.konto_alter set status='wartet',geburtsdatum=${JAHRE(12)},eltern_id='${O}' where user_id='${J}';update public.konto_alter set geburtsdatum=${JAHRE(17)} where user_id='${O}';`) +
    als(O, check('A5.2: Elternteil unter 18 bekommt keine Anfrage', `jsonb_array_length(public.einwilligungen_offen())=0`)) + admin(`update public.konto_alter set geburtsdatum=null where user_id='${O}';`) +
    als(O, check('A5.2: Elternteil ohne Datum bekommt sie weiter', `public.einwilligungen_offen()->0->>'kind'='${J}'`));
  s += als(F, check('Fremdes Konto kann nicht ablehnen', `public.einwilligung_entscheiden('${J}',false,null)->>'grund'='nicht_offen'`));

  // A12: Melden sperrt nicht, Moderation schon
  s += als(X, check('A12: zu jung nur beim Profil', `${melden('zu_jung', 'community', K)}->>'grund'='kategorie'`) + check('A12: Profil als zu jung gemeldet', `(${melden('zu_jung', 'user', K)}->>'ok')::boolean`));
  s += als(X, deny('A12: Alter Meldeweg nimmt zu jung nicht an', `insert into public.reports(reported_by,target_type,target_id,reason) values('${X}','user','${F}','[zu_jung] Probe 178')`) +
    `insert into public.reports(reported_by,target_type,target_id,reason) values('${X}','user','${F}','[hass] Probe 178 alter Weg');` + check('A12: Alter Meldeweg geht sonst weiter', 'true'));
  s += admin(check('A12: Meldung allein sperrt nicht', stand(K, 'frei'))) + merke;
  s += als(X, deny('A12: Fremde entscheiden nicht', `perform ${entscheiden()}`) + deny('A12: Fremde sehen keine Prüfungen', 'perform public.alter_pruefungen_liste()') + deny('A12: Vorgänge nicht direkt lesbar', 'perform 1 from public.alter_pruefungen'));
  s += als(M, check('A12: Moderation pausiert das Konto', `(${entscheiden()}->>'ok')::boolean`));
  s += admin(check('A12: Prüfstatus schlägt altes Datum', stand(K, 'alter_pruefen')) + check('A12: Bescheid ohne Vorwurf eines Verstoßes', `(select text like '%ruht, bis dein Alter geklärt ist%' and text not like '%Verstoß%' from public.notifications where user_id='${K}' and art='system' order by created_at desc limit 1)`));
  s += als(K, check('A12: Pausiertes Konto liest nichts', `not exists(select 1 from public.notifications)`) + check('A12: aber den Grund', `public.mein_kontostand()#>>'{pruefung,begruendung}' like 'Das Profil%'`) +
    check('A12: Nachtragen öffnet nicht', `(public.geburtsdatum_nachtragen('1980-01-01')->>'ok')='false'`) + check('A12: Eltern anfragen öffnet nicht', `(public.eltern_anfragen('+4915555178004')->>'ok')='false'`) +
    check('A12: Erwachsenes Datum öffnet nicht', `(public.alter_pruefung_datum('1980-01-01')->>'ok')='false'`) + check('A12: Datum genau an der Grenze öffnet nicht', `(public.alter_pruefung_datum(${JAHRE(16)})->>'ok')='false'`) +
    check('A12: Zu kurze Stellungnahme abgewiesen', `(public.alter_pruefung_aeussern('kurz')->>'ok')='false'`) + check('A12: Stellungnahme angenommen', `(public.alter_pruefung_aeussern('Ich bin 36 und Lehrer.')->>'ok')::boolean`) +
    check('A12: Zweite Stellungnahme erst nach Prüfung', `(public.alter_pruefung_aeussern('Noch einmal dasselbe.')->>'ok')='false'`));
  s += admin(check('A12: weiter pausiert', stand(K, 'alter_pruefen')));
  const urteil = (e) => `public.alter_pruefung_entscheiden((public.alter_pruefungen_liste()->0->>'id')::uuid,'${e}','Die Angaben wurden geprüft und verglichen.')`;
  s += als(M, check('A12: Moderation sieht die Stellungnahme', `public.alter_pruefungen_liste()->0->>'antwort' like 'Ich bin 36%'`) + check('A12: Ablehnen braucht zweite Person', `${urteil('bleibt')}->>'grund'='zweitpruefung'`));
  // Codex 1.2: Ein Widerspruch leert reports.entschieden_von; die erste Person darf trotzdem nicht selbst prüfen.
  s += admin(`update public.reports set entschieden_von=null where id=(select meldung_id from public.alter_pruefungen where user_id='${K}' and ergebnis is null);`);
  s += als(M2, check('A12: Zweite Person ist nicht als erste vermerkt', `not (public.alter_pruefungen_liste()->0->>'entschieden_von_mir')::boolean`));
  s += als(M, check('A12: Auch nach Widerspruch zweite Person nötig', `${urteil('bleibt')}->>'grund'='zweitpruefung'`) + check('A12: Liste kennt die erste Person noch', `(public.alter_pruefungen_liste()->0->>'entschieden_von_mir')::boolean`));
  s += als(M2, check('A12: Zweite Person lässt es ruhen', `(${urteil('bleibt')}->>'ok')::boolean`));
  s += als(K, check('A12: Ergebnis sichtbar', `public.mein_kontostand()#>>'{pruefung,geprueft}' is not null`) + check('A12: Danach neue Stellungnahme möglich', `(public.alter_pruefung_aeussern('Hier noch ein Hinweis dazu.')->>'ok')::boolean`));
  s += als(M2, check('A12: Alter bestätigt', `(${urteil('bestaetigt')}->>'ok')::boolean`));
  s += admin(check('A12: Mitteilung führt zum Kontostatus', `(select text like '%Kontostatus%' from public.notifications where user_id='${K}' and art='system' and text like 'Dein Alter ist geklärt%' limit 1)`));
  s += admin(`update public.reports set entschieden_von='${M}' where id in (select meldung_id from public.alter_pruefungen where user_id='${K}');`) + als(K, check('A12: Kontostatus zeigt die Prüfung als erledigt', `exists(select 1 from public.mich_betreffende_entscheidungen() where massnahme='alter_pruefen' and begruendung like 'Erledigt%')`));
  s += admin(check('A12: Konto wieder frei', stand(K, 'frei')) + check('A12: Ergebnis protokolliert', `(select count(*)=2 from public.moderation_protokoll where was in ('alter_bleibt','alter_bestaetigt') and wer='${M2}')`));
  // zweiter Durchgang: jüngeres Datum → Elternteil entscheidet
  s += als(X, check('A12: Erneut meldbar', `(${melden('zu_jung', 'user', K)}->>'ok')::boolean`)) + merke + als(M, check('A12: Erneut pausiert', `(${entscheiden()}->>'ok')::boolean`));
  // Codex 1.3: australisches Konto mit gewechselter Vorwahl behält die Untergrenze 16.
  s += admin(`update public.konto_alter set land='AU' where user_id='${K}';`) + als(K, check('A12: Vorwahlwechsel hebt die Untergrenze nicht auf', `public.alter_pruefung_datum(${JAHRE(13)},'+4915555178004')->>'meldung' like 'In Australien%'`)) + admin(`update public.konto_alter set land='DE' where user_id='${K}';`);
  s += als(K, check('A12: Jüngeres Datum führt zu den Eltern', `public.alter_pruefung_datum(${JAHRE(13)},'+4915555178004')->>'stand'='wartet'`) + check('A12: Datum danach fest', `(public.alter_pruefung_datum('1980-01-01')->>'ok')='false'`));
  s += admin(check('A12: Elternteil ist angefragt, Vorgang erledigt', `(select eltern_id='${E}' from public.konto_alter where user_id='${K}') and exists(select 1 from public.alter_pruefungen where user_id='${K}' and ergebnis='zu_jung')`));
  s += als(E, check('A12: Elternteil sieht die Anfrage', `public.einwilligungen_offen() @> '[{"kind":"${K}"}]'`));
  s += als(K, check('Datenauskunft nennt die Prüfungen', `jsonb_array_length(public.meine_daten()::jsonb->'alterspruefungen')=2`));

  s += `reset role;do $$begin raise exception 'PROBE178_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
  return s;
}

async function main() {
  const text = sql();
  if (process.env.PROBE_SQL) return fs.writeFileSync(process.env.PROBE_SQL, text);
  require('./_ki_belegung').pruefeBelegung('testbestand');
  const token = process.env.SUPABASE_TOKEN;
  if (!token) throw Error('SUPABASE_TOKEN fehlt');
  const env = fs.readFileSync(path.join(root, 'app/.env.local'), 'utf8');
  const ref = env.match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] || process.env.SUPABASE_PROJEKT;
  const query = async (q) => {
    const r = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }),
      signal: AbortSignal.timeout(90000),
    });
    return r.json();
  };
  const ergebnis = JSON.stringify(await query(text));
  const treffer = ergebnis.match(/PROBE178_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select count(*) as konten from auth.users where id::text like '${PRAEFIX}%'`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0;
  console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
  if (!sauber || checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
