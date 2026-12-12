-- 13.12.2026 · Einstellungsfeedback E16-11, 11.1 und 11.3
-- Profilglocken sind private Einstellungen und verwenden die vorhandene
-- Mitteilungskette. Insights liefern ausschließlich aggregierte eigene Zahlen.

alter table public.notifications drop constraint if exists notifications_art_check;
alter table public.notifications add constraint notifications_art_check check (
  art in ('like', 'comment', 'follow', 'mention', 'share', 'message', 'system', 'repost', 'story',
          'kanal', 'beitritt', 'nachricht', 'einladung', 'anfrage', 'anfrage_ok', 'messenger_anfrage',
          'messenger_ok', 'ptt', 'beitritt_anfrage', 'beitritt_ok', 'freund_anfrage', 'freund_ok',
          'folge_anfrage', 'folge_ok', 'instant', 'profil_beitrag'));

create index if not exists user_settings_profilglocke
  on public.user_settings (schluessel) where schluessel like 'vg:%' and wert = 'an';

create or replace function intern.profilglocke_neuer_beitrag()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.demo, false) or new.moderiert_am is not null then
    return new;
  end if;

  perform public.mitteilung_anlegen(s.user_id, new.user_id, 'profil_beitrag', 'videos',
    case when new.kind = 'post' then 'post' else 'video' end, new.id)
  from public.user_settings s
  join public.profiles p on p.id = new.user_id
  where s.schluessel = 'vg:' || new.user_id and s.schluessel like 'vg:%' and s.wert = 'an'
    and public.konto_stand(s.user_id) = 'frei'
    and not exists (
      select 1 from public.blocks b where b.bereich = 'videos' and (
        (b.user_id = s.user_id and b.blocked_user_id = new.user_id)
        or (b.user_id = new.user_id and b.blocked_user_id = s.user_id)
      )
    )
    and (not p.privat or exists (
      select 1 from public.follows f
      where f.follower_id = s.user_id and f.followee_id = new.user_id and f.angenommen
    ));

  return new;
end $$;
revoke execute on function intern.profilglocke_neuer_beitrag() from public, anon, authenticated;

drop trigger if exists profilglocke_neuer_beitrag on public.posts;
create trigger profilglocke_neuer_beitrag after insert on public.posts
  for each row execute function intern.profilglocke_neuer_beitrag();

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
