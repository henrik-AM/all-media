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

-- Bisherige Glocken stehen je Beitrag. Bestehende Autoren-Markierungen
-- einmal pro Profil übernehmen. Eine ausdrücklich ausgeschaltete Glocke
-- bleibt auch bei erneutem Einspielen aus.
insert into public.user_settings (user_id, schluessel, wert)
select distinct n.user_id, 'vg:' || b.user_id, 'an'
from public.post_notify n join public.posts b on b.id = n.post_id
where n.user_id <> b.user_id
on conflict (user_id, schluessel) do nothing;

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

insert into intern.profilglocken_termin (beitrag_id, faellig)
select id, publish_at from public.posts where publish_at > now() and not coalesce(demo, false)
on conflict (beitrag_id) do nothing;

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

-- Annahmezeitpunkt für private Folgeanfragen. Bei älteren Folgen steht das
-- ursprüngliche Startdatum zur Verfügung.
create table if not exists intern.folgen_annahme (
  follower_id uuid not null,
  followee_id uuid not null,
  angenommen_am timestamptz not null default now(),
  primary key (follower_id, followee_id),
  foreign key (follower_id, followee_id)
    references public.follows(follower_id, followee_id) on delete cascade
);
alter table intern.folgen_annahme enable row level security;
revoke all on intern.folgen_annahme from public, anon, authenticated;
drop policy if exists nur_freigegebene on intern.folgen_annahme;
create policy nur_freigegebene on intern.folgen_annahme as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

create or replace function intern.folgen_annahme_vermerken()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into intern.folgen_annahme (follower_id, followee_id)
    values (new.follower_id, new.followee_id)
    on conflict (follower_id, followee_id) do update set angenommen_am = now();
  return new;
end $$;
revoke execute on function intern.folgen_annahme_vermerken() from public, anon, authenticated;

drop trigger if exists folgen_annahme_vermerken on public.follows;
create trigger folgen_annahme_vermerken after update of angenommen on public.follows
  for each row when (new.angenommen and not old.angenommen)
  execute function intern.folgen_annahme_vermerken();

-- Follower-Daten erhalten bei regulären Schreibzugriffen die Serverzeit.
create or replace function intern.folgen_zeit_fest()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.created_at = now();
    elsif new.created_at is distinct from old.created_at then
      raise exception 'Das Startdatum der Folge ist fest.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function intern.folgen_zeit_fest() from public, anon, authenticated;

drop trigger if exists folgen_zeit_fest on public.follows;
create trigger folgen_zeit_fest before insert or update of created_at on public.follows
  for each row execute function intern.folgen_zeit_fest();

create or replace function public.meine_inhalts_insights()
returns jsonb language sql stable security definer set search_path = '' as $$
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
    select (coalesce(a.angenommen_am, f.created_at) at time zone 'UTC')::date as tag, count(*) as anzahl
    from konto k join public.follows f on f.followee_id = k.id
    left join intern.folgen_annahme a using (follower_id, followee_id)
    where f.angenommen and coalesce(a.angenommen_am, f.created_at) >= ((k.heute - 59)::timestamp at time zone 'UTC')
      and coalesce(a.angenommen_am, f.created_at) <= now()
    group by 1
  ), sichtungen as (
    select s.tag, count(distinct (s.post_id, s.zuschauer)) as anzahl
    from konto k join public.posts b on b.user_id = k.id
    join public.konto_sichtungen s on s.post_id = b.id and s.tag between k.heute - 59 and k.heute
    where b.moderiert_am is null and (b.publish_at is null or b.publish_at <= now())
    group by s.tag
  ), inhalte as (
    select count(*) as anzahl, coalesce(sum(b.views), 0) as views
    from konto k join public.posts b on b.user_id = k.id
    where b.moderiert_am is null
  )
  select jsonb_build_object(
    'messbeginn', (select (seit at time zone 'UTC')::date from public.konto_analysen_start where id),
    'tage', (
      select jsonb_agg(jsonb_build_object('tag', t.tag, 'aufrufe', coalesce(a.anzahl, 0),
        'follower', coalesce(f.anzahl, 0), 'sichtungen', coalesce(s.anzahl, 0)) order by t.tag)
      from tage t
      left join aufrufe a on a.tag = t.tag
      left join folgende f on f.tag = t.tag
      left join sichtungen s on s.tag = t.tag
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
