/** Schema 160 mit dem eigenen Kontenpaar prüfen. Die Transaktion wird in jedem Fall verworfen. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { frage } = require('./_aufraeumen');
const { pruefId, partnerId } = require('./_kontenpool').konten();

const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_160_mitteilungen_je_bereich.sql'), 'utf8');

async function main() {
  const vorher = await frage("select to_regprocedure('intern.mitteilung_bereich_filtern()') is not null as vorhanden");
  const probe = await frage(`
    begin;
    ${schema}
    do $probe$
    declare
      an uuid := '${pruefId}';
      von uuid := '${partnerId}';
      gruppe uuid;
      einzelchat uuid;
      id uuid;
      ziel uuid := gen_random_uuid();
    begin
      if not exists (select 1 from public.profiles where profiles.id = an)
        or not exists (select 1 from public.profiles where profiles.id = von) then
        raise exception 'E16-7 Prüfkonten fehlen';
      end if;
      if has_function_privilege('anon', 'intern.mitteilung_bereich_filtern()', 'execute')
        or has_function_privilege('authenticated', 'intern.mitteilung_bereich_filtern()', 'execute') then
        raise exception 'E16-7 Auslöser darf von Clients gerufen werden';
      end if;

      insert into public.user_settings (user_id, schluessel, wert)
        values (an, 'ms:videos:p:' || von, 'an')
        on conflict (user_id, schluessel) do update set wert = 'an';
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'follow', 'videos', 'user', ziel) returning notifications.id into id;
      if id is not null then raise exception 'E16-7 Profilfilter Videos'; end if;

      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'freund_ok', 'communities', 'user', ziel) returning notifications.id into id;
      if id is null then raise exception 'E16-7 Communitys müssen unabhängig bleiben'; end if;

      insert into public.chats (name, is_group, bereich, created_by)
        values ('E16-7 verworfene Prüfgruppe', true, 'community', von) returning chats.id into gruppe;
      insert into public.user_settings (user_id, schluessel, wert)
        values (an, 'ms:communities:g:' || gruppe, 'an');
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'mention', 'communities', 'chat', gruppe) returning notifications.id into id;
      if id is not null then raise exception 'E16-7 Gruppenfilter Communitys'; end if;

      insert into public.user_settings (user_id, schluessel, wert)
        values (an, 'ms:communities:c:' || ziel, 'an');
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'beitritt', 'communities', 'community', ziel) returning notifications.id into id;
      if id is not null then raise exception 'E16-7 Communityfilter'; end if;

      update public.user_settings set wert = 'aus' where user_id = an and schluessel = 'ms:videos:p:' || von;
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'follow', 'videos', 'user', ziel) returning notifications.id into id;
      if id is null then raise exception 'E16-7 Entstummen'; end if;


      insert into public.chats (name, is_group, bereich, created_by)
        values ('E16-7 verworfener Einzelchat', false, 'messenger', von) returning chats.id into einzelchat;
      insert into public.chat_members (chat_id, user_id, notifications_off) values (einzelchat, an, true);

      insert into public.user_settings (user_id, schluessel, wert)
        values (an, 'ms:communities:p:' || von, 'an')
        on conflict (user_id, schluessel) do update set wert = 'an';
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'messenger_ok', 'communities', 'chat', einzelchat) returning notifications.id into id;
      if id is not null then raise exception 'E16-7 Messenger-Ziel gehört in die Stummliste der Community-Glocke'; end if;

      update public.user_settings set wert = 'aus' where user_id = an and schluessel = 'ms:communities:p:' || von;
      insert into public.user_settings (user_id, schluessel, wert)
        values (an, 'ms:messenger:p:' || von, 'an')
        on conflict (user_id, schluessel) do update set wert = 'an';
      insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id)
        values (an, von, 'messenger_ok', 'communities', 'chat', einzelchat) returning notifications.id into id;
      if id is null then raise exception 'E16-7 Messenger-Stummliste und Chat-Schalter lassen die Community-Glocke wie bisher'; end if;

      raise exception 'E16-7 8 von 8 Prüfungen, Transaktion verworfen';
    end $probe$;
  `, { erwarteterFehler: /E16-7 8 von 8 Prüfungen/ });
  assert.match(probe?.message || '', /8 von 8 Prüfungen/);
  const danach = await frage("select to_regprocedure('intern.mitteilung_bereich_filtern()') is not null as vorhanden");
  assert.deepEqual(danach, vorher);
  console.log('Schema 160: 8/8 in verworfener Transaktion, Katalogzustand danach bestätigt.');
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
