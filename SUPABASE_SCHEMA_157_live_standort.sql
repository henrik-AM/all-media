-- 09.12.2026 · E16-6 Nachlauf · Befristeter Live-Standort im Messenger-Einzelchat.
-- Ein Wert je Freigabe. Kein Eintrag im Nachrichtenverlauf und keine Realtime-Publikation.
create table if not exists intern.live_standorte (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  eigner uuid not null references public.profiles(id) on delete cascade,
  empfaenger uuid not null references public.profiles(id) on delete cascade,
  bis timestamptz not null,
  aktiv_bis timestamptz not null,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  geaendert timestamptz,
  unique (chat_id, eigner)
);

alter table intern.live_standorte enable row level security;
revoke all on intern.live_standorte from public, anon, authenticated;
drop policy if exists nur_freigegebene on intern.live_standorte;
create policy nur_freigegebene on intern.live_standorte as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

create or replace function intern.live_standort_erlaubt(p_chat uuid, p_eigner uuid, p_empfaenger uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.chats c
    where c.id = p_chat and not c.is_group and c.bereich = 'messenger'
      and (select count(*) from public.chat_members m where m.chat_id = c.id) = 2
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = p_eigner)
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = p_empfaenger)
  )
  and p_eigner <> p_empfaenger
  and exists (
    select 1 from public.contacts k
    where k.status = 'friend'
      and ((k.user_id = p_eigner and k.contact_id = p_empfaenger)
        or (k.user_id = p_empfaenger and k.contact_id = p_eigner))
  )
  and not intern.blockiert_messenger(p_eigner, p_empfaenger)
  and public.sichtbar_fuer(p_eigner, 'standort', p_empfaenger);
$$;

create or replace function public.live_standort_start(p_chat uuid, p_empfaenger uuid, p_minuten integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  freigabe uuid;
begin
  if ich is null or not public.konto_freigegeben() or p_minuten is null
      or p_minuten not in (15, 60, 480)
      or not coalesce(intern.live_standort_erlaubt(p_chat, ich, p_empfaenger), false) then
    raise exception 'Standortfreigabe für diesen Kontakt nicht möglich.' using errcode = '42501';
  end if;
  insert into intern.live_standorte (chat_id, eigner, empfaenger, bis, aktiv_bis)
  values (p_chat, ich, p_empfaenger, now() + make_interval(mins => p_minuten), now() + interval '45 seconds')
  on conflict (chat_id, eigner) do update
    set id = gen_random_uuid(), empfaenger = excluded.empfaenger, bis = excluded.bis,
        aktiv_bis = excluded.aktiv_bis, lat = null, lng = null, geaendert = null
  returning id into freigabe;
  return freigabe;
end;
$$;

create or replace function public.live_standort_schreiben(p_id uuid, p_lat double precision, p_lng double precision)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.konto_freigegeben() or p_lat is null or p_lng is null
      or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return false;
  end if;
  update intern.live_standorte s
  set lat = p_lat, lng = p_lng,
      geaendert = case when (s.lat, s.lng) is distinct from (p_lat, p_lng) then now() else s.geaendert end,
      aktiv_bis = least(s.bis, now() + interval '45 seconds')
  where s.id = p_id and s.eigner = auth.uid() and s.bis > now() and s.aktiv_bis > now()
    and intern.live_standort_erlaubt(s.chat_id, s.eigner, s.empfaenger);
  return found;
end;
$$;

create or replace function public.live_standort_lesen(p_chat uuid)
returns table (lat double precision, lng double precision, geaendert timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.lat, s.lng, s.geaendert from intern.live_standorte s
  where s.chat_id = p_chat and s.empfaenger = auth.uid() and public.konto_freigegeben()
    and s.bis > now() and s.aktiv_bis > now() and s.geaendert is not null
    and intern.live_standort_erlaubt(s.chat_id, s.eigner, s.empfaenger);
$$;

create or replace function public.live_standort_beenden(p_id uuid)
returns boolean language sql security definer set search_path = '' as $$
  with geloescht as (
    delete from intern.live_standorte s where s.id = p_id and s.eigner = auth.uid()
    returning 1
  ) select exists (select 1 from geloescht);
$$;

revoke execute on function intern.live_standort_erlaubt(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.live_standort_start(uuid, uuid, integer),
  public.live_standort_schreiben(uuid, double precision, double precision),
  public.live_standort_lesen(uuid), public.live_standort_beenden(uuid) from public, anon;
grant execute on function public.live_standort_start(uuid, uuid, integer),
  public.live_standort_schreiben(uuid, double precision, double precision),
  public.live_standort_lesen(uuid), public.live_standort_beenden(uuid) to authenticated;

create index if not exists live_standorte_aktiv_bis on intern.live_standorte (aktiv_bis);

-- Nach Verbindungsabbruch ist die Position sofort nach Ablauf der Lease
-- unsichtbar und wird spätestens im nächsten Bereinigungslauf entfernt.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'all-media-live-standorte-bereinigen',
  '* * * * *',
  $$delete from intern.live_standorte where aktiv_bis <= now()$$
);
