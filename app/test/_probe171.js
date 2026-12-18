/**
 * Probe Schema 171 (G15-5 KI-Kennzeichnung) in einer verworfenen Transaktion.
 *
 * Spielt SUPABASE_SCHEMA_171 innerhalb der Transaktion ein (auf Live vor dem
 * Einspielen, lokal danach idempotent), legt drei Wegwerfkonten an
 * (A Autor, B fremd, M Moderation), prüft normalen Weg UND Angriffe und
 * verwirft alles. Danach Kontrolle, dass nichts geblieben ist.
 *
 *   SUPABASE_TOKEN=… node test/_probe171.js            (Live)
 *   scripts/lokale-supabase/pruefen-lokal.sh -- node test/_probe171.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf171171-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), M = id(3);
const P1 = id(101), P2 = id(102), P3 = id(103), P4 = id(104), P5 = id(105), P6 = id(106);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
// Eigener Fehlerfall für den CHECK (23514) — die übrigen deny-Prüfungen
// dürfen nicht an einem CHECK-Fehler grün werden.
const denyCheck = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when check_violation then perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s, rolle = 'authenticated') =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"${rolle}"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role ${rolle};do $probe$ declare n bigint;x boolean;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe171-${n}@example.invalid','{"name":"Probe 171 ${n}","handle":"@probe171${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const kiKonto = (u) => `exists(select 1 from public.ki_konten(array['${u}'::uuid]) k where k='${u}')`;

function schema171() {
  const f = fs.readdirSync(root).find((p) => p.startsWith('SUPABASE_SCHEMA_171_'));
  return fs.readFileSync(path.join(root, f), 'utf8');
}

function sql() {
  let s = `begin;set local statement_timeout='60s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += schema171() + '\n';
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b') + konto(M, 'm');
  s += `insert into public.moderatoren(user_id) values('${M}');`;

  // 5.1 Herkunft: Autor setzt beim Anlegen, ki_von leitet die DB ab.
  s += als(A,
    `insert into public.posts(id,user_id,kind,description,ki_generiert,ki_von) values('${P1}','${A}','post','ki 1',true,'moderation');` +
    `insert into public.posts(id,user_id,kind,description) values('${P2}','${A}','post','vergleich');` +
    check('Anlegen mit KI: ki_von=autor (Client kann moderation nicht setzen)', `(select ki_generiert and ki_von='autor' from public.posts where id='${P1}')`) +
    check('Vergleichsbeitrag ohne KI: false/null', `(select not ki_generiert and ki_von is null from public.posts where id='${P2}')`) +
    `update public.posts set ki_von='moderation' where id='${P1}';` +
    check('Direktes UPDATE ki_von bleibt autor', `(select ki_von='autor' from public.posts where id='${P1}')`) +
    `x:=public.ki_kennzeichnung_setzen('${P1}',false);` +
    check('Autor entfernt eigenes Label', `(select not ki_generiert and ki_von is null from public.posts where id='${P1}')`) +
    `x:=public.ki_kennzeichnung_setzen('${P1}',true);` +
    check('Autor setzt Label wieder', `(select ki_generiert and ki_von='autor' from public.posts where id='${P1}')`) +
    deny('Autor darf Moderations-RPC nicht', `x:=public.ki_kennzeichnung_moderieren('${P2}',true)`));

  // Zweites Konto: sieht das Label, darf es nicht ändern.
  s += als(B,
    check('Zweitkonto liest Label am fremden Beitrag', `(select ki_generiert from public.posts where id='${P1}')`) +
    check('Zweitkonto: Vergleichsbeitrag ohne Label', `(select not ki_generiert from public.posts where id='${P2}')`) +
    deny('Zweitkonto kann fremdes Label nicht über RPC ändern', `x:=public.ki_kennzeichnung_setzen('${P1}',false)`) +
    `update public.posts set ki_generiert=false where id='${P1}';` +
    deny('Zweitkonto kann Moderations-RPC nicht', `x:=public.ki_kennzeichnung_moderieren('${P1}',false)`));
  s += admin(check('Fremdes UPDATE blieb ohne Wirkung', `(select ki_generiert from public.posts where id='${P1}')`));

  // Moderation berichtigt eine falsche Zuordnung (fehlendes Label).
  s += als(M,
    `x:=public.ki_kennzeichnung_moderieren('${P2}',true);` +
    check('Moderation setzt Label: ki_von=moderation', `(select ki_generiert and ki_von='moderation' from public.posts where id='${P2}')`));
  s += als(A,
    deny('Autor kann Moderationslabel nicht über RPC entfernen', `x:=public.ki_kennzeichnung_setzen('${P2}',false)`) +
    deny('Autor kann Moderationslabel nicht per UPDATE entfernen', `update public.posts set ki_generiert=false where id='${P2}'`) +
    `update public.posts set description='geändert' where id='${P2}';` +
    check('Andere Änderung lässt Moderationslabel stehen', `(select ki_generiert and ki_von='moderation' and description='geändert' from public.posts where id='${P2}')`));
  s += als(M,
    `x:=public.ki_kennzeichnung_moderieren('${P2}',false);` +
    check('Moderation nimmt Label zurück', `(select not ki_generiert and ki_von is null from public.posts where id='${P2}')`));

  // 5.4 Kontolabel: Schwelle 3 in 30 Tagen, Wegfall.
  s += als(B,
    check('Kontolabel bei 1 KI-Beitrag: nein', `not ${kiKonto(A)}`));
  s += als(A,
    `insert into public.posts(id,user_id,kind,description,ki_generiert) values('${P3}','${A}','post','ki 2',true);`);
  s += als(B, check('Knapp darunter (2 von 3): kein Kontolabel', `not ${kiKonto(A)}`));
  s += als(A,
    `insert into public.posts(id,user_id,kind,description,ki_generiert,publish_at) values('${P6}','${A}','post','geplant',true,now()+interval '2 days');`);
  s += als(B, check('Geplanter KI-Beitrag zählt noch nicht', `not ${kiKonto(A)}`));
  s += als(A,
    `insert into public.posts(id,user_id,kind,description,ki_generiert) values('${P4}','${A}','post','ki 3',true);`);
  s += als(B,
    check('Bei Erreichen (3 von 3): Kontolabel', kiKonto(A)) +
    check('Kontolabel nicht für Zweitkonto selbst', `not ${kiKonto(B)}`));
  s += admin(`update public.posts set created_at=now()-interval '31 days' where id='${P1}';`);
  s += als(B, check('Wegfall: ein Beitrag älter als 30 Tage', `not ${kiKonto(A)}`));
  s += admin(`update public.posts set created_at=now()-interval '29 days' where id='${P1}';`);
  s += als(B, check('29 Tage alt zählt wieder', kiKonto(A)));
  s += als(A, `x:=public.ki_kennzeichnung_setzen('${P4}',false);`);
  s += als(B, check('Wegfall: Autor berichtigt einen Beitrag', `not ${kiKonto(A)}`));
  s += als(A, `x:=public.ki_kennzeichnung_setzen('${P4}',true);`);
  s += admin(`update public.posts set moderiert_am=now() where id='${P3}';`);
  s += als(B, check('Wegfall: ausgeblendeter Beitrag zählt nicht', `not ${kiKonto(A)}`));
  s += admin(`update public.posts set moderiert_am=null where id='${P3}';`);
  s += als(A,
    `insert into public.posts(id,user_id,kind,description) values('${P5}','${A}','post','ohne ki');` +
    `delete from public.posts where id='${P4}';`);
  s += als(B, check('Wegfall: gelöschter KI-Beitrag, Nicht-KI-Beitrag zählt nicht', `not ${kiKonto(A)}`));
  s += als(A, check('Eigenes Konto fragt eigenen Stand ab', `not ${kiKonto(A)}`));

  // R1/2: Kontolabel folgt den Leseregeln der fragenden Person.
  s += als(A, `x:=public.ki_kennzeichnung_setzen('${P1}',true);insert into public.posts(id,user_id,kind,description,ki_generiert) values('${id(107)}','${A}','post','ki 4',true);`);
  s += als(B, check('Wieder 3: Kontolabel für B', kiKonto(A)));
  s += admin(`update public.profiles set privat=true where id='${A}';`);
  s += als(B, check('Privates Profil ohne Folgefreigabe: kein Kontolabel (keine Lesbarkeit)', `not ${kiKonto(A)}`));
  s += als(A, check('Privates Profil: Konto selbst sieht eigenes Label', kiKonto(A)));
  s += admin(`update public.profiles set privat=false where id='${A}';insert into public.blocks(user_id,blocked_user_id,bereich) values('${A}','${B}','videos');`);
  s += als(B, check('In Videos blockiert: kein Kontolabel', `not ${kiKonto(A)}`));
  s += admin(`delete from public.blocks where user_id='${A}' and blocked_user_id='${B}';`);
  s += als(B, check('Nach Entblocken wieder Kontolabel', kiKonto(A)));
  // R1/3: publish_at zurückdatieren schiebt nichts aus dem Fenster (Zählung nach created_at).
  s += als(A, deny('Veröffentlichter Beitrag: publish_at nicht änderbar (zurückdatieren)', `update public.posts set publish_at=now()-interval '60 days' where id='${P1}'`));
  s += als(B, check('Zurückdatieren abgelehnt: Kontolabel bleibt', kiKonto(A)));
  // R1/6 + R1/12: Wiederherstellen mit NULL, CHECK ohne NULL-Lücke.
  s += admin(`insert into public.posts select * from jsonb_populate_record(null::public.posts, (select to_jsonb(p) - 'ki_generiert' - 'ki_von' from public.posts p where id='${P5}') || jsonb_build_object('id','${id(108)}'));` +
    check('Wiederherstellung ohne KI-Felder: false/null', `(select not ki_generiert and ki_von is null from public.posts where id='${id(108)}')`));
  s += admin(`begin insert into public.posts(id,user_id,kind,description,ki_generiert,ki_von) values('${id(109)}','${A}','post','x',true,null);` +
    `perform pg_temp.pruefe('Definer: true ohne Herkunft wird autor',(select ki_von='autor' from public.posts where id='${id(109)}'));end;`);
  checks.push('Definer: true ohne Herkunft wird autor');
  s += admin(denyCheck('CHECK: ki_von ohne Label abgelehnt', `alter table public.posts disable trigger ki_kennzeichnung_schuetzen;update public.posts set ki_von='autor' where id='${P5}'`) + `alter table public.posts enable trigger ki_kennzeichnung_schuetzen;`);
  // R1/8: Story aus KI-Beitrag trägt das Label.
  s += als(A, `insert into public.stories(id,user_id,media_type,caption,in_videos,in_messenger,ki_generiert) values('${id(110)}','${A}','image','s',true,true,true);` +
    check('Story mit KI-Label gespeichert', `(select ki_generiert from public.stories where id='${id(110)}')`));
  // R2/3: Fenster nach created_at — ein alter Beitrag zählt auch mit neuem publish_at nicht wieder.
  s += als(M, `insert into public.posts(id,user_id,kind,description,ki_generiert) values('${id(111)}','${M}','post','m1',true),('${id(112)}','${M}','post','m2',true),('${id(113)}','${M}','post','m3',true);`);
  s += als(B, check('Fenster: 3 frische KI-Beiträge → Kontolabel', kiKonto(M)));
  s += admin(`update public.posts set created_at=now()-interval '31 days' where id='${id(111)}';`);
  s += als(B, check('Fenster: einer älter als 30 Tage → kein Kontolabel', `not ${kiKonto(M)}`));
  s += als(M, deny('Fenster: altes publish_at nicht neu setzbar', `update public.posts set publish_at=now()-interval '1 day' where id='${id(111)}'`));
  s += als(B, check('Fenster: alter Beitrag bleibt draußen', `not ${kiKonto(M)}`));
  // R3/4: Vergangenheit beim Anlegen heißt „sofort“; lange geplanter Beitrag zählt ab Veröffentlichung.
  s += als(M, `insert into public.posts(id,user_id,kind,description,ki_generiert,publish_at) values('${id(117)}','${M}','post','alt',true,now()-interval '60 days');` +
    check('Anlegen mit vergangenem publish_at: gilt als sofort (null)', `(select publish_at is null from public.posts where id='${id(117)}')`));
  s += admin(`delete from public.posts where id='${id(117)}';insert into public.posts(id,user_id,kind,description,ki_generiert,publish_at,created_at) values('${id(118)}','${M}','post','lange geplant',true,now()-interval '1 day',now()-interval '40 days');`);
  s += als(B, check('Vor 40 Tagen angelegt, gestern veröffentlicht: zählt (wieder 3)', kiKonto(M)));
  // R2/2: Story aus Beitrag leitet das Label ab und zieht Berichtigungen nach.
  s += als(A, `insert into public.stories(id,user_id,media_type,caption,in_videos,in_messenger,ki_generiert,ki_beitrag) values('${id(114)}','${A}','image','s',true,true,false,'${P3}');` +
    check('Story aus KI-Beitrag: Label abgeleitet (eigene Angabe false übergangen)', `(select ki_generiert from public.stories where id='${id(114)}')`) +
    `x:=public.ki_kennzeichnung_setzen('${P3}',false);` +
    check('Berichtigung am Beitrag zieht in die Story nach', `(select not ki_generiert from public.stories where id='${id(114)}')`) +
    `x:=public.ki_kennzeichnung_setzen('${P3}',true);` +
    check('Erneutes Label zieht nach', `(select ki_generiert from public.stories where id='${id(114)}')`));
  s += als(B, `insert into public.stories(id,user_id,media_type,caption,in_videos,in_messenger,ki_beitrag) values('${id(115)}','${B}','image','s',true,true,'${P6}');` +
    check('Story-Bezug auf unlesbaren (geplanten) Beitrag wird verworfen', `(select ki_beitrag is null and not ki_generiert from public.stories where id='${id(115)}')`));
  // R3/2: Wiederherstellung durch die Moderation behält den Bezug, auch ohne Lesezugriff.
  s += admin(`perform set_config('allmedia.wiederherstellen','an',true);insert into public.stories(id,user_id,media_type,caption,in_videos,in_messenger,ki_beitrag) values('${id(119)}','${B}','image','s',true,true,'${P6}');perform set_config('allmedia.wiederherstellen','',true);` +
    check('Wiederherstellung: Bezug bleibt, Label aus dem Beitrag', `(select ki_beitrag='${P6}' and ki_generiert from public.stories where id='${id(119)}')`));
  // R2/1: Wiederherstellung einer Story ohne KI-Feld.
  s += admin(`insert into public.stories select * from jsonb_populate_record(null::public.stories, (select to_jsonb(t) - 'ki_generiert' - 'ki_beitrag' from public.stories t where id='${id(110)}') || jsonb_build_object('id','${id(116)}'));` +
    check('Story-Wiederherstellung ohne KI-Feld: false', `(select not ki_generiert from public.stories where id='${id(116)}')`));

  // Rechte
  s += `reset role;set local role anon;do $probe$ declare n bigint;begin ` +
    deny('anon darf ki_konten nicht', `perform public.ki_konten(array['${A}'::uuid])`) +
    deny('anon darf ki_kennzeichnung_setzen nicht', `perform public.ki_kennzeichnung_setzen('${P1}',true)`) +
    ` end $probe$;reset role;`;
  s += admin(check('Rechte: EXECUTE nicht an PUBLIC', `not exists(select 1 from information_schema.routine_privileges where routine_schema='public' and routine_name like 'ki\\_%' and grantee in ('PUBLIC','anon'))`));

  s += `reset role;do $$begin raise exception 'PROBE171_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE171_ROLLBACK:([^"\\]*)/);
  const ok = new Set(treffer?.[1].split('|') || []);
  for (const c of checks) console.log(`${ok.has(c) ? 'OK  ' : 'FEHL'} ${c}`);
  if (!treffer) console.error(ergebnis.slice(0, 2000));
  console.log(`${checks.filter((c) => ok.has(c)).length}/${checks.length} Prüfungen, verworfen`);
  const nach = await query(`select (select count(*) from auth.users where id::text like '${PRAEFIX}%') as konten, (select count(*) from public.posts where id::text like '${PRAEFIX}%')+(select count(*) from public.stories where id::text like '${PRAEFIX}%') as beitraege`);
  const sauber = Array.isArray(nach) && Number(nach[0]?.konten) === 0 && Number(nach[0]?.beitraege) === 0;
  console.log(`Rollback-Kontrolle ${sauber ? '1/1' : '0/1'}`);
  if (!sauber || checks.some((c) => !ok.has(c))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
