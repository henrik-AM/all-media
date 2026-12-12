-- 12.12.2026 · Einstellungsfeedback E16-9.4 (Q47)
-- Neue Nachrichten können eine vom Absender gewählte Frist haben.
-- Eine explizite Chatwahl geht der Kontovorgabe vor. Bestand und der alte,
-- wirkungslose Einstellungsschlüssel bleiben von der Bereinigung ausgenommen.

alter table public.messages add column if not exists selbstloeschung_am timestamptz;
alter table public.community_channel_messages add column if not exists selbstloeschung_am timestamptz;

create or replace function intern.nachrichtenfrist_setzen()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  frist text;
  bereich text;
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

  select s.wert into frist
    from public.user_settings s
   where s.user_id = new.sender_id and s.schluessel in (bereich, 'nachrichtenFrist')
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

drop trigger if exists nachrichtenfrist on public.messages;
create trigger nachrichtenfrist before insert or update of selbstloeschung_am on public.messages
  for each row execute function intern.nachrichtenfrist_setzen();

drop trigger if exists nachrichtenfrist on public.community_channel_messages;
create trigger nachrichtenfrist before insert or update of selbstloeschung_am on public.community_channel_messages
  for each row execute function intern.nachrichtenfrist_setzen();

drop policy if exists nachrichtenfrist_lesen on public.messages;
create policy nachrichtenfrist_lesen on public.messages as restrictive for select to authenticated
  using (selbstloeschung_am is null or selbstloeschung_am > now());

drop policy if exists nachrichtenfrist_lesen on public.community_channel_messages;
create policy nachrichtenfrist_lesen on public.community_channel_messages as restrictive for select to authenticated
  using (selbstloeschung_am is null or selbstloeschung_am > now());

create index if not exists messages_selbstloeschung_am on public.messages (selbstloeschung_am)
  where selbstloeschung_am is not null;
create index if not exists kanalnachrichten_selbstloeschung_am on public.community_channel_messages (selbstloeschung_am)
  where selbstloeschung_am is not null;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-nachrichtenfrist', '* * * * *', $cron$
  delete from public.messages
    where selbstloeschung_am <= now();
  delete from public.community_channel_messages
    where selbstloeschung_am <= now();
$cron$);
