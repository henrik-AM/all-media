/**
 * Probe Schema 180 (Belege gemeldeter Karussells, vorgemerkte Bunny-Uploads) in
 * einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe180.js
 *   VORHER=1 …   ohne das Schema: zeigt, dass die Lücken vorher offen waren
 *
 * A  Autor eines Karussells mit vier Bildern, B meldet, M moderiert
 */
const fs = require('node:fs');
const path = require('node:path');

const NR = '180';
const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf181181-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const [A, B, M, KARUSSELL, ALTWEG, EINZEL] = [id(1), id(2), id(3), id(31), id(32), id(33)];
const SHA = 'a'.repeat(64);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or raise_exception or object_not_in_prerequisite_state then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const dienst = (s) => `reset role;set local role service_role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe${NR}-${n}@example.invalid','{"name":"Probe Reste ${n}","handle":"@preste${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const objekt = (pfad, u = A) =>
  `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${pfad}','${u}','image/jpeg',1000,'${SHA}');`;
const adr = (p) => `public.medien_adresse('${p}')`;
const liste = (...p) => `array[${p.map((x) => `'${x}'`).join(',')}]`;
const medien = (...p) => `jsonb_build_array(${p.map((x) => `jsonb_build_object('typ','image','url',${adr(x)})`).join(',')})`;
const auftrag = (p) => `exists(select 1 from public.medien_loeschauftraege where pfad='${p}')`;
const fertig = (p) => `public.medien_upload_abschliessen('${p}','${A}','image/jpeg',1000,'${SHA}')`;
const faellig = `(select coalesce(array_agg(h.pfad order by h.pfad),'{}') from public.medien_loeschauftraege_holen(200) h where h.pfad like '%${PRAEFIX}%')`;
const wieder = `update public.medien_loeschauftraege set zuletzt=null where pfad like '%${PRAEFIX}%';`;

const bild = (n) => `posts/${A}-${n}-aa.jpg`;
const [k1, k2, k3, k4, a1, a2, e1, e2] = [1, 2, 3, 4, 5, 6, 7, 8].map(bild);
const [u1, u2, u3, u4, frei] = [11, 12, 13, 14, 15].map(bild);

const dateiPfad = () => process.env.SCHEMA_DATEI ||
  path.join(root, fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${NR}_`)));
const schema = () => fs.readFileSync(dateiPfad(), 'utf8').replace(/^(begin|commit);$/gm, '');

function sql() {
  const vorher = process.env.VORHER === '1';
  let s = `begin;set local statement_timeout='90s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true and ${!vorher} then raise exception 'PRUEFFEHLER:%',n;end if;if b then perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end if;end $$;\n`;
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(M, 'm');
  s += admin([k1, k2, k3, k4, a1, a2, e1, e2, frei].map((p) => objekt(p)).join('') +
    `insert into public.posts(id,user_id,kind,description,medien) values('${KARUSSELL}','${A}','post','Karussell',${medien(k1, k2, k3)});` +
    `insert into public.posts(id,user_id,kind,description,medien) values('${ALTWEG}','${A}','post','Alter Weg',${medien(a1, a2)});` +
    `insert into public.posts(id,user_id,kind,description,media_url,thumbnail_url) values('${EINZEL}','${A}','post','Einzelbild',${adr(e1)},${adr(e2)});`);
  if (!vorher) {
    s += schema() + '\n' + schema() + '\n'; // zweimal: idempotent
  }
  const loeschbar = (p) => `public.medium_loeschrecht('${p}') is not null`;

  s += als(B, check('B meldet das Karussell', `(public.inhalt_melden('post','${KARUSSELL}','sexuell','Probe Begründung',true,null)->>'ok')::boolean`) +
    `insert into public.reports(reported_by,target_type,target_id,reason) values('${B}','post','${ALTWEG}','[hass] alter Weg');`);
  s += admin(check('Beleg nennt alle Bilder in ihrer Reihenfolge, medien bleibt das erste', `(select beleg->'medien_alle'=jsonb_build_array(${adr(k1)},${adr(k2)},${adr(k3)}) and beleg->>'medien'=${adr(k1)} from public.reports where target_id='${KARUSSELL}')`) +
    check('Alter Weg (direkte Zeile) hält die Bilder ebenso fest', `(select beleg->'medien_alle'=jsonb_build_array(${adr(a1)},${adr(a2)}) from public.reports where target_id='${ALTWEG}')`));
  // A nimmt k2 und k3 heraus und legt k4 hinein.
  s += als(A, `update public.posts set medien=${medien(k1, k4)} where id='${KARUSSELL}';` +
    check('Herausgenommenes gemeldetes Bild: nicht löschbar', `not (${loeschbar(k2)}) and not (${loeschbar(k3)})`) +
    deny('Beleg nicht direkt lesbar', `perform beleg from public.reports where target_id='${KARUSSELL}';if not found then raise exception 'nichts sichtbar';end if`));
  s += admin(`insert into public.moderatoren(user_id) values('${M}') on conflict do nothing;`);
  s += als(M, check('Moderation darf das herausgenommene Bild lesen', `public.gemeldetes_medium('${k2}') and public.gemeldetes_medium('${k3}')`) +
    check('… ein nicht gemeldetes nicht', `not public.gemeldetes_medium('${k4}')`));
  s += als(B, check('Kein Moderator: nein', `not public.gemeldetes_medium('${k2}')`));

  if (!vorher) {
    s += als(A, deny('Vormerken nicht aufrufbar', `perform public.medien_upload_vormerken('${u1}')`) + deny('Abschließen nicht aufrufbar', `perform ${fertig(u1)}`));
    s += dienst(check('Upload vorgemerkt', `public.medien_upload_vormerken('${u1}') and public.medien_upload_vormerken('${u2}') and public.medien_upload_vormerken('${u4}')`) +
      check('Zweimal vormerken ändert nichts', `not public.medien_upload_vormerken('${u1}')`) +
      check('Datei mit Zeile wird nie vorgemerkt', `not public.medien_upload_vormerken('${k4}')`) +
      check('Beispiel und fremde Form abgelehnt', `not public.medien_upload_vormerken('beispiel/x.jpg') and not public.medien_upload_vormerken('posts/../x')`) +
      check('Laufender Upload wird nicht abgeholt', `cardinality(${faellig})=0`));
    s += dienst(check('Abschließen legt die Zeile an', fertig(u1)) + check('… ohne Vormerkung nicht', `not ${fertig(u3)}`));
    s += admin(check('Zeile da: Vormerkung weg', `not ${auftrag(u1)} and ${auftrag(u2)}`) +
      `update public.medien_loeschauftraege set hochladen_bis=now()-interval '1 second' where pfad='${u2}';`);
    s += dienst(check('Abgelaufene Vormerkung ohne Zeile wird fällig, die laufende nicht', `${faellig}=${liste(u2)}`));
    s += admin(check('Schon abgeholter Upload: keine Zeile, Auftrag bleibt', `not ${fertig(u2)} and ${auftrag(u2)} and not exists(select 1 from public.medien_objekte where pfad='${u2}')`) +
      `perform public.medien_loeschauftraege_erledigt(array['${u2}'],array[(select fassung from public.medien_loeschauftraege where pfad='${u2}')]);` +
      check('… auch nachdem der Aufräumlauf quittiert hat', `not ${auftrag(u2)} and not ${fertig(u2)}`));
    // Unsichtbarer Beitrag (geplant): Der alte Meldeweg darf seine Bilder nicht festhalten.
    s += admin(`update public.posts set publish_at=now()+interval '1 day' where id='${EINZEL}';`);
    s += als(B, `insert into public.reports(reported_by,target_type,target_id,reason) values('${B}','post','${EINZEL}','[hass] blind');`);
    s += admin(check('Unsichtbarer Beitrag: Meldung ja, Bilder nein', `(select beleg->'medien_alle'='[]'::jsonb from public.reports where target_id='${EINZEL}')`));
    s += admin(`insert into public.medien_loeschauftraege(pfad,bunny) values('${u3}',true);` + objekt(u3) +
      check('Ein echter Löschauftrag bleibt beim Einfügen stehen', auftrag(u3)) + `delete from public.medien_loeschauftraege where pfad='${u3}';`);
  }

  if (!vorher) {
    const beginnen = (p, u = A) => `public.medien_loeschen_beginnen('${p}','${u}')`;
    s += als(A, deny('Löschmarke nicht aufrufbar', `perform ${beginnen(u1)}`) + deny('Marke zurücknehmen nicht aufrufbar', `perform public.medien_loeschen_abbrechen('${u1}','${A}')`));
    s += dienst(check('Verwendete und gemeldete Datei wird nicht markiert', `${beginnen(k4)} is null and ${beginnen(k2)} is null`) +
      check('Fremde Datei wird nicht markiert', `${beginnen(u1, B)} is null`) +
      check('Freie Datei: markiert, zweimal erkannt', `${beginnen(u1)}='neu' and ${beginnen(u1)}='schon'`));
    s += als(A, `update public.posts set medien=${medien(k1, k4, u1)} where id='${KARUSSELL}';` + check('Markierte Datei liest auch über einen neuen Beitrag niemand', `not public.bunny_ursprung_frei('${u1}')`) +
      `update public.posts set medien=${medien(k1, k4)} where id='${KARUSSELL}';`);
    s += dienst(`perform public.medien_loeschen_abbrechen('${u1}','${A}');` + check('Abbruch: Marke weg, erneut löschbar', `${beginnen(u1)}='neu'`));
  }

  s += als(A, check('Konto gelöscht', `(public.konto_loeschen('LOESCHEN')->>'ok')::boolean`));
  s += dienst(`select string_agg(h.pfad,',') into t from public.medien_loeschauftraege_holen(200) h;` +
    check('Konto weg: herausgenommene Bilder bleiben als Beleg', `t not like '%${k2}%' and t not like '%${k3}%'`) +
    check('… das nie gemeldete Bild geht', `t like '%${frei}%'`) +
    (vorher ? '' : check('… und ein erst nach der Meldung eingefügtes, auch das des unsichtbaren Beitrags', `t like '%${k4}%' and t like '%${e1}%'`)) +
    check('Bilder des alten Wegs bleiben', `t not like '%${a1}%' and t not like '%${a2}%'`));
  s += als(M, check('Moderation sieht das Bild auch nach der Kontolöschung', `public.gemeldetes_medium('${k2}') and public.bunny_medium_anbieter('${k2}')='bunny'`));
  s += admin(`update public.reports set status='entschieden' where target_id='${KARUSSELL}';${wieder}`);
  s += dienst(check('Meldung entschieden: alle Bilder werden fällig', `${faellig} @> ${liste(k1, k2, k3)}`));

  s += `reset role;do $$begin raise exception 'PROBE_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
  return s;
}

async function main() {
  const text = sql();
  if (process.env.PROBE_SQL) return fs.writeFileSync(process.env.PROBE_SQL, text);
  require('./_ki_belegung').pruefeBelegung('testbestand');
  const token = process.env.SUPABASE_TOKEN;
  if (!token) throw Error('SUPABASE_TOKEN fehlt');
  const env = fs.readFileSync(path.join(root, 'app/.env.local'), 'utf8');
  const ref = process.env.SUPABASE_PROJEKT || env.match(/https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  const query = async (q) => {
    const r = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${ref}/database/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(90000),
    });
    return r.json();
  };
  const ergebnis = JSON.stringify(await query(text));
  const treffer = ergebnis.match(/PROBE_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select count(*) as konten from auth.users where id::text like '${PRAEFIX}%'`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0;
  console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
  if (!sauber || checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
