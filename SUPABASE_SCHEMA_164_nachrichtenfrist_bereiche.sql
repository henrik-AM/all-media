-- 12.12.2026 · E16-9, Gegenprüfung Runde 1
-- Die Kontovorgabe im Messenger gilt nur im Messenger. In Communitys
-- braucht jeder Chat und jedes Unterthema eine eigene ausdrückliche Wahl.

create or replace function intern.nachrichtenfrist_setzen()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  frist text;
  bereich text;
  kontoVorgabe boolean;
begin
  if tg_op = 'UPDATE' then
    new.selbstloeschung_am := old.selbstloeschung_am;
    return new;
  end if;

  if new.anruf_art is not null or (pg_catalog.to_jsonb(new) ->> 'ptt_sitzung') = 'true' then
    new.selbstloeschung_am := null;
    return new;
  end if;

  bereich := case when tg_table_name = 'messages'
    then pg_catalog.concat('nachrichtenFrist:', pg_catalog.to_jsonb(new) ->> 'chat_id')
    else pg_catalog.concat('kanalFrist:', pg_catalog.to_jsonb(new) ->> 'channel_id')
  end;

  kontoVorgabe := tg_table_name = 'messages' and exists (
    select 1 from public.chats c
    where c.id = (pg_catalog.to_jsonb(new) ->> 'chat_id')::uuid and c.bereich = 'messenger'
  );

  select s.wert into frist
    from public.user_settings s
   where s.user_id = new.sender_id and (s.schluessel = bereich or (kontoVorgabe and s.schluessel = 'nachrichtenFrist'))
     and s.wert in ('Aus', 'Nach 24 Stunden', 'Nach 7 Tagen', 'Nach 90 Tagen')
   order by (s.schluessel = bereich) desc
   limit 1;

  new.selbstloeschung_am := pg_catalog.now() + case frist
    when 'Nach 24 Stunden' then interval '24 hours'
    when 'Nach 7 Tagen' then interval '168 hours'
    when 'Nach 90 Tagen' then interval '2160 hours'
    else null
  end;
  return new;
end;
$$;
revoke execute on function intern.nachrichtenfrist_setzen() from public, anon, authenticated;
