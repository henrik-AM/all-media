-- 13.12.2026 · Einstellungsfeedback E16-11, 11.1 und 11.3
-- Profilglocken sind private Einstellungen und verwenden die vorhandene
-- Mitteilungskette. Insights liefern ausschließlich aggregierte eigene Zahlen.

-- Bestehende Mitteilungsarten und Ziele dieses Projekts mitführen.
do $$
declare
  c record;
begin
  for c in
    select conname, pg_get_expr(conbin, conrelid) as ausdruck,
      case conname when 'notifications_art_check' then 'art' else 'target_type' end as spalte,
      case conname when 'notifications_art_check' then 'profil_beitrag' else 'clip' end as wert
    from pg_constraint
    where conrelid = 'public.notifications'::regclass
      and conname in ('notifications_art_check', 'notifications_target_type_check')
  loop
    if position(quote_literal(c.wert) in c.ausdruck) > 0 then continue; end if;
    execute format('alter table public.notifications drop constraint %I', c.conname);
    execute format('alter table public.notifications add constraint %I check ((%s) or %I = %L)',
      c.conname, c.ausdruck, c.spalte, c.wert);
  end loop;
end $$;

create index if not exists user_settings_profilglocke
  on public.user_settings (schluessel) where schluessel like 'vg:%' and wert = 'an';

-- Geplante Inhalte gelangen erst ab publish_at in die Mitteilungen.
create table if not exists intern.profilglocken_termin (
  beitrag_id uuid primary key references public.posts(id) on delete cascade,
  faellig timestamptz not null
);
create index if not exists profilglocken_termin_faellig on intern.profilglocken_termin (faellig);
alter table intern.profilglocken_termin enable row level security;
revoke all on intern.profilglocken_termin from public, anon, authenticated;
drop policy if exists nur_freigegebene on intern.profilglocken_termin;
create policy nur_freigegebene on intern.profilglocken_termin as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

create or replace function intern.profilglocke_mitteilen(beitrag uuid)
returns void language sql security definer set search_path = '' as $$
  select public.mitteilung_anlegen(s.user_id, b.user_id, 'profil_beitrag', 'videos',
    case b.kind when 'clip' then 'clip' when 'reel' then 'video' else 'post' end, b.id)
  from public.posts b
  join public.profiles p on p.id = b.user_id
  join public.user_settings s on s.schluessel = 'vg:' || b.user_id
  where b.id = beitrag and not coalesce(b.demo, false) and b.moderiert_am is null
    and (b.publish_at is null or b.publish_at <= now())
    and s.schluessel like 'vg:%' and s.wert = 'an'
    and public.konto_stand(s.user_id) = 'frei'
    and not exists (
      select 1 from public.blocks bl where bl.bereich = 'videos' and (
        (bl.user_id = s.user_id and bl.blocked_user_id = b.user_id)
        or (bl.user_id = b.user_id and bl.blocked_user_id = s.user_id)
      )
    )
    and (not p.privat or exists (
      select 1 from public.follows f
      where f.follower_id = s.user_id and f.followee_id = b.user_id and f.angenommen
    ));
$$;
revoke execute on function intern.profilglocke_mitteilen(uuid) from public, anon, authenticated;

create or replace function intern.profilglocke_neuer_beitrag()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.demo, false) then return new; end if;
  if new.publish_at > now() then
    insert into intern.profilglocken_termin (beitrag_id, faellig) values (new.id, new.publish_at);
  else
    perform intern.profilglocke_mitteilen(new.id);
  end if;
  return new;
end $$;
revoke execute on function intern.profilglocke_neuer_beitrag() from public, anon, authenticated;

drop trigger if exists profilglocke_neuer_beitrag on public.posts;
create trigger profilglocke_neuer_beitrag after insert on public.posts
  for each row execute function intern.profilglocke_neuer_beitrag();

create or replace function intern.profilglocke_termin_aendern()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update intern.profilglocken_termin set faellig = coalesce(new.publish_at, now()) where beitrag_id = new.id;
  return new;
end $$;
revoke execute on function intern.profilglocke_termin_aendern() from public, anon, authenticated;

drop trigger if exists profilglocke_termin_aendern on public.posts;
create trigger profilglocke_termin_aendern after update of publish_at on public.posts
  for each row when (old.publish_at is distinct from new.publish_at)
  execute function intern.profilglocke_termin_aendern();

create or replace function intern.profilglocke_faellige_mitteilen()
returns void language sql security definer set search_path = '' as $$
  with faellige as (
    select beitrag_id from intern.profilglocken_termin where faellig <= now()
    order by faellig limit 250 for update skip locked
  ), geloescht as (
    delete from intern.profilglocken_termin t using faellige f
    where t.beitrag_id = f.beitrag_id returning t.beitrag_id
  )
  select intern.profilglocke_mitteilen(beitrag_id) from geloescht;
$$;
revoke execute on function intern.profilglocke_faellige_mitteilen() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-profilglocken', '* * * * *', 'select intern.profilglocke_faellige_mitteilen()');

create or replace function public.meine_inhalts_insights()
returns jsonb language sql stable set search_path = '' as $$
  with konto as (
    select auth.uid() as id, (now() at time zone 'UTC')::date as heute
    where auth.uid() is not null and public.konto_freigegeben()
  ), tage as (
    select k.heute - n as tag
    from konto k cross join generate_series(0, 59) n
  ), aufrufe as (
    select (v.created_at at time zone 'UTC')::date as tag, count(*) as anzahl
    from konto k join public.profile_views v on v.profile_id = k.id
    where v.created_at >= ((k.heute - 59)::timestamp at time zone 'UTC')
      and v.created_at <= now()
    group by 1
  ), folgende as (
    select (f.created_at at time zone 'UTC')::date as tag, count(*) as anzahl
    from konto k join public.follows f on f.followee_id = k.id
    where f.angenommen and f.created_at >= ((k.heute - 59)::timestamp at time zone 'UTC')
      and f.created_at <= now()
    group by 1
  ), inhalte as (
    select count(*) as anzahl, coalesce(sum(b.views), 0) as views
    from konto k join public.posts b on b.user_id = k.id
  )
  select jsonb_build_object(
    'tage', (
      select jsonb_agg(jsonb_build_object('tag', t.tag, 'aufrufe', coalesce(a.anzahl, 0),
        'follower', coalesce(f.anzahl, 0)) order by t.tag)
      from tage t left join aufrufe a on a.tag = t.tag left join folgende f on f.tag = t.tag
    ),
    'besucher30', (
      select count(distinct v.viewer_id)
      from public.profile_views v where v.profile_id = k.id
        and v.created_at >= ((k.heute - 29)::timestamp at time zone 'UTC') and v.created_at <= now()
    ),
    'follower', (select count(*) from public.follows f where f.followee_id = k.id and f.angenommen),
    'beitraege', i.anzahl,
    'aufrufe', i.views
  )
  from konto k cross join inhalte i;
$$;
revoke execute on function public.meine_inhalts_insights() from public, anon;
grant execute on function public.meine_inhalts_insights() to authenticated;
