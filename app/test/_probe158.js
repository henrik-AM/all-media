/** Schema 158 in verworfener Transaktion, ausschließlich auf zwei Prüfkonten. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const beitrag = '15815815-0000-4000-8000-000000000001';
const wurzel = '15815815-0000-4000-8000-000000000002';
const antwort = '15815815-0000-4000-8000-000000000003';
const antwort2 = '15815815-0000-4000-8000-000000000004';
const schema = ['158_kommentarantworten_erhalten', '159_kommentarantwort_mitteilung']
  .map((datei) => fs.readFileSync(path.join(__dirname, `../../SUPABASE_SCHEMA_${datei}.sql`), 'utf8'))
  .join('\n');
const als = (konto) => `reset role;
  select set_config('request.jwt.claim.sub', '${konto}', true);
  set local role authenticated;`;
const marker = 'Probe 158 vollständig';
const sql = `begin;
${schema}
do $$ begin
  if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then
    raise exception 'Keine Testkonten';
  end if;
end $$;
insert into public.posts (id, user_id, kind, title) values ('${beitrag}', '${b}', 'post', 'Probe 158');
insert into public.comments (id, post_id, user_id, text)
  values ('${wurzel}', '${beitrag}', '${a}', 'Wurzel');
insert into public.comments (id, post_id, user_id, text, reply_to, antwort_an)
  values ('${antwort}', '${beitrag}', '${b}', 'Antwort', '${wurzel}', '${wurzel}'),
         ('${antwort2}', '${beitrag}', '${b}', 'Antwort auf Antwort', '${wurzel}', '${antwort}');
insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
  select '${a}', '${b}', 'comment', 'videos', 'comment', '${antwort}'
  where not exists (select from public.notifications where target_type = 'comment' and target_id = '${antwort}');
${als(b)}
do $$ begin
  delete from public.comments where id = '${wurzel}';
  if found then raise exception 'Fremder Kommentar wurde gelöscht'; end if;
  begin
    update public.comments set reply_to = null where id = '${antwort}';
    raise exception 'Antwort manuell gelöst';
  exception when insufficient_privilege then null;
  end;
end $$;
${als(a)}
do $$ begin
  delete from public.comments where id = '${wurzel}';
  if not found then raise exception 'Eigener Kommentar blieb stehen'; end if;
end $$;
${als(b)}
do $$ declare n int; begin
  if exists (select from public.comments where id = '${wurzel}') then raise exception 'Wurzel noch sichtbar'; end if;
  select count(*) into n from public.comments
  where id in ('${antwort}', '${antwort2}') and reply_to is null and antwort_an is null;
  if n <> 2 then raise exception 'Antworten nicht vollständig erhalten'; end if;
end $$;
reset role;
do $$ begin
  if not exists (select from public.notifications
    where target_type = 'comment' and target_id = '${antwort}') then
    raise exception 'Mitteilung zur erhaltenen Antwort fehlt';
  end if;
  delete from public.posts where id = '${beitrag}';
  if exists (select from public.notifications
    where target_type = 'comment' and target_id = '${antwort}') then
    raise exception 'Verwaiste Antwort-Mitteilung';
  end if;
  raise exception '${marker}';
end $$;`;

(async () => {
  const ergebnis = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(ergebnis?.message || '', new RegExp(marker));
  const reste = await frage(`select count(*)::int as anzahl from public.posts where id = '${beitrag}'`);
  assert.equal(reste[0]?.anzahl, 0);
  console.log('Schemas 158/159: 8/8 Prüfungen, Transaktion verworfen und Restbestand 0.');
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
