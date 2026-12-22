/**
 * Probe Schema 175 (Chat-Fotos) in einer verworfenen Transaktion.
 *
 *   SUPABASE_TOKEN=… node test/_probe175.js
 *   PROBE_SQL=/pfad.sql node test/_probe175.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const PRAEFIX = 'cf175175-0000-4000-8000-';
const id = (n) => PRAEFIX + String(n).padStart(12, '0');
const A = id(1), B = id(2), CHAT = id(10), N1 = id(11);
const SHA = 'a'.repeat(64);
const checks = [];

const check = (n, e) => { checks.push(n); return `perform pg_temp.pruefe('${n}',(${e}));`; };
const deny = (n, s) => {
  checks.push(n);
  return `begin ${s};perform pg_temp.pruefe('${n}',false);exception when insufficient_privilege or check_violation or raise_exception then if sqlerrm like 'PRUEFFEHLER:%' then raise;end if;perform pg_temp.pruefe('${n}',true);end;`;
};
const als = (u, s) =>
  `reset role;select set_config('request.jwt.claims','{"sub":"${u}","role":"authenticated"}',true),set_config('request.jwt.claim.sub','${u}',true);set local role authenticated;do $probe$ declare n bigint;t text;begin ${s} end $probe$;reset role;select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true);`;
const admin = (s) => `reset role;do $probe$ declare n bigint;t text;begin ${s} end $probe$;`;
const konto = (u, n) =>
  `insert into auth.users(id,email,raw_user_meta_data) values('${u}','probe175-${n}@example.invalid','{"name":"Probe 175 ${n}","handle":"@p175${n}","geburtsdatum":"1990-01-01","land":"DE"}');` +
  `update public.konto_alter set status='frei',geburtsdatum='1990-01-01' where user_id='${u}';`;
const objekt = (pfad, typ, bytes = 1000) =>
  `insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${pfad}','${A}','${typ}',${bytes},'${SHA}')`;
const P = `messages/${A}-1-aa.amk.jpg`;
const OFFEN = `messages/${A}-2-bb.jpg`;

function datei(n) {
  const f = fs.readdirSync(root).find((p) => p.startsWith(`SUPABASE_SCHEMA_${n}_`));
  // begin/commit der Datei entfernen: die Probe läuft in EINER verworfenen Transaktion.
  return fs.readFileSync(path.join(root, f), 'utf8').replace(/^(begin|commit);$/gm, '');
}

function sql() {
  let s = `begin;set local statement_timeout='90s';select set_config('probe.erg','',true);` +
    `create function pg_temp.pruefe(n text,b boolean) returns void language plpgsql as $$begin if b is not true then raise exception 'PRUEFFEHLER:%',n;end if;perform set_config('probe.erg',current_setting('probe.erg',true)||n||'|',true);end $$;\n`;
  s += datei(175) + '\n' + datei(175) + '\n'; // zweimal: idempotent
  s += 'reset role;' + konto(A, 'a') + konto(B, 'b');
  s += `insert into public.chats(id,is_group,created_by) values('${CHAT}',false,'${A}');insert into public.chat_members(chat_id,user_id) values('${CHAT}','${A}'),('${CHAT}','${B}') on conflict do nothing;`;

  s += admin(
    `${objekt(P, 'application/octet-stream')};` + check('Verschlossene Datei in messages angenommen', `exists(select 1 from public.medien_objekte where pfad='${P}')`) +
    `${objekt(OFFEN, 'image/jpeg')};` + check('Offenes Foto weiter angenommen', `exists(select 1 from public.medien_objekte where pfad='${OFFEN}')`) +
    deny('octet-stream ohne Kennung abgelehnt', objekt(`messages/${A}-3-cc.jpg`, 'application/octet-stream')) +
    deny('Kennung mit falschem Typ abgelehnt', objekt(`messages/${A}-4-dd.amk.jpg`, 'image/jpeg')) +
    deny('Kennung in Großschrift umgeht nichts', objekt(`messages/${A}-5-ee.AMK.JPG`, 'image/jpeg')) +
    deny('Verschlossen außerhalb von messages abgelehnt', objekt(`posts/${A}-6-ff.amk.jpg`, 'application/octet-stream')) +
    deny('Verschlossen über 10 MB abgelehnt', objekt(`messages/${A}-7-gg.amk.jpg`, 'application/octet-stream', 10486017)) +
    deny('HTML bleibt abgelehnt', objekt(`messages/${A}-8-hh.html`, 'text/html')));

  // Absender schickt, Empfänger darf lesen, Fremde nicht verwenden, Löschrecht.
  s += als(A, check('Eigene Datei ohne Nachricht löschbar', `public.medium_loeschrecht('${P}')='bunny'`) +
    `insert into public.messages(id,chat_id,sender_id,text,media_url,media_type) values('${N1}','${CHAT}','${A}','Foto',public.medien_adresse('${P}'),'image');` +
    check('In Nachricht verwendet: nicht löschbar', `public.medium_loeschrecht('${P}') is null`));
  s += als(B, check('Empfänger bekommt die Datei', `exists(select 1 from public.medien_leseliste(array['${P}']))`) +
    check('Empfänger darf nicht löschen', `public.medium_loeschrecht('${P}') is null`) +
    deny('Empfänger kann die Datei nicht als eigene senden', `insert into public.messages(chat_id,sender_id,text,media_url,media_type) values('${CHAT}','${B}','Foto',public.medien_adresse('${P}'),'image')`) +
    deny('Löschschutz-Funktion nicht direkt aufrufbar', `perform public.bunny_medium_referenziert('${P}')`));
  s += als(B, check('Empfänger meldet über inhalt_melden', `(public.inhalt_melden('message','${N1}','sexuell','Probe 175 Begründung',true,null)->>'ok')::boolean`));
  s += als(A, `update public.messages set deleted_at=now(),text='',media_url=null,media_type=null where id='${N1}';` +
    check('Gemeldet und zurückgenommen: Datei bleibt', `public.medium_loeschrecht('${P}') is null`));
  s += als(B, check('Zurückgenommen: Empfänger bekommt die Datei nicht mehr', `not exists(select 1 from public.medien_leseliste(array['${P}']))`));
  s += admin(`update public.reports set status='entschieden' where target_id='${N1}';`);
  s += als(A, check('Meldung entschieden: wieder löschbar', `public.medium_loeschrecht('${P}')='bunny'`));
  s += admin(`update public.reports set kategorie='kindesmissbrauch' where target_id='${N1}';`);
  s += als(A, check('Kindesmissbrauch: bleibt auch nach Entscheidung', `public.medium_loeschrecht('${P}') is null`));

  s += `reset role;do $$begin raise exception 'PROBE175_ROLLBACK:%',current_setting('probe.erg',true);end $$;rollback;`;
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
  const treffer = ergebnis.match(/PROBE175_ROLLBACK:([^"\\]*)/);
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
