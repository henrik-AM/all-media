-- E16-12 · 13.12.2026 · Q67/Q73
-- Der manuelle Nutzerstatus gilt für eine eigene Zielgruppe. Ohne ausdrückliche
-- Freigabe bleibt das vor diesem Schema gewählte Verhalten unverändert.

alter table public.visibility_settings drop constraint if exists visibility_settings_bereich_check;
alter table public.visibility_settings add constraint visibility_settings_bereich_check
  check (bereich in ('standort', 'story', 'repost', 'onlinestatus', 'ptt', 'likes', 'download', 'dm',
                     'kommentare', 'markierung', 'profilbild_messenger', 'info_messenger',
                     'profilbild_profil', 'info_profil', 'nutzerstatus'));
alter table public.visibility_exceptions drop constraint if exists visibility_exceptions_bereich_check;
alter table public.visibility_exceptions add constraint visibility_exceptions_bereich_check
  check (bereich in ('standort', 'story', 'repost', 'onlinestatus', 'ptt', 'likes', 'download', 'dm',
                     'kommentare', 'markierung', 'profilbild_messenger', 'info_messenger',
                     'profilbild_profil', 'info_profil', 'nutzerstatus'));

create or replace function intern.nutzerstatus_fuer(profil uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce(s.wert, 'Aktiv')
    from public.visibility_settings v
    left join public.user_settings s on s.user_id = v.user_id and s.schluessel = 'nutzerstatus'
   where v.user_id = profil and v.bereich = 'nutzerstatus'
     and (s.wert is null or s.wert in ('Aktiv', 'Beschäftigt', 'Unsichtbar'))
     and public.sichtbar_fuer(profil, 'nutzerstatus', (select auth.uid()));
$$;
revoke execute on function intern.nutzerstatus_fuer(uuid) from public, anon, authenticated;
grant execute on function intern.nutzerstatus_fuer(uuid) to authenticated;

-- Auch alte Clients und direkte Presence-Leser dürfen für „Unsichtbar“ keinen
-- Zeitstempel bekommen. Das eigene Schreiben bleibt durch die Eigentümerregel möglich.
drop policy if exists nutzerstatus_sichtbar on public.presence;
create policy nutzerstatus_sichtbar on public.presence
  as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or intern.nutzerstatus_fuer(user_id) is distinct from 'Unsichtbar');

create or replace function public.praesenz_mit_status(profil uuid)
returns table (zuletzt timestamptz, status text)
language sql stable security invoker set search_path = ''
as $$
  select p.last_seen, case intern.nutzerstatus_fuer(profil)
    when 'Aktiv' then 'Aktiv'
    when 'Beschäftigt' then 'Beschäftigt'
  end
  from public.presence p
  where p.user_id = profil;
$$;
revoke execute on function public.praesenz_mit_status(uuid) from public, anon, authenticated;
grant execute on function public.praesenz_mit_status(uuid) to authenticated;

-- Nur diese Darstellungswahl ist im Videos-Profil sichtbar. Das Profilbild
-- selbst wird weiterhin ausschließlich über die bestehende Medienfreigabe geladen.
create or replace function public.videos_profilbanner(profil uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select s.wert
    from public.user_settings s
    join public.profiles p on p.id = s.user_id
   where p.id = profil and s.schluessel = 'profilbanner'
     and s.wert in ('Farbverlauf', 'Eigenes Bild')
     and (select public.konto_freigegeben())
     and (p.id = (select auth.uid()) or (
       public.profil_freigegeben(p.id)
       and not public.blockiert_in(p.id, (select auth.uid()), 'videos')
       and (not p.privat or exists (
         select 1 from public.follows f
          where f.followee_id = p.id and f.follower_id = (select auth.uid()) and f.angenommen
       ))
     ))
     and (s.wert <> 'Eigenes Bild' or public.sichtbar_fuer(p.id, 'profilbild_profil', (select auth.uid())));
$$;
revoke execute on function public.videos_profilbanner(uuid) from public, anon, authenticated;
grant execute on function public.videos_profilbanner(uuid) to authenticated;
