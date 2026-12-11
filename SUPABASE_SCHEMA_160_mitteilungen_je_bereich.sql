-- 11.12.2026 · Einstellungsfeedback E16-7, 7.2
-- Stummschaltungen gelten für künftige Mitteilungen. Die vorhandenen
-- Teilnehmer-, Zugangs-, Blockier- und globalen Stummregeln gelten weiterhin.

create or replace function intern.mitteilung_bereich_filtern()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  bereich text;
  gruppen_id uuid;
  community_id uuid;
begin
  if new.bereich = 'system' or new.actor_id is null then
    return new;
  end if;

  bereich := case new.bereich
    when 'nachrichten' then 'messenger'
    when 'aktivitaet' then 'videos'
    else new.bereich
  end;
  if new.target_type = 'chat' then
    -- Maßgeblich ist die Glocke, in der die Mitteilung ankommt.
    -- Eine angenommene Messenger-Anfrage kann in Communitys erscheinen.
    select c.id into gruppen_id
      from public.chats c where c.id = new.target_id and c.is_group;
  elsif new.target_type = 'community' then
    community_id := new.target_id;
  elsif new.target_type = 'channel' then
    select c.community_id into community_id
      from public.community_channels c where c.id = new.target_id;
  end if;

  if exists (
    select 1 from public.user_settings s
     where s.user_id = new.user_id and s.wert = 'an'
       and s.schluessel in (
         'ms:' || bereich || ':p:' || new.actor_id,
         'ms:' || bereich || ':g:' || gruppen_id,
         'ms:' || bereich || ':c:' || community_id
       )
  ) then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function intern.mitteilung_bereich_filtern() from public, anon, authenticated;

drop trigger if exists mitteilung_bereich_filtern on public.notifications;
create trigger mitteilung_bereich_filtern before insert on public.notifications
  for each row execute function intern.mitteilung_bereich_filtern();
