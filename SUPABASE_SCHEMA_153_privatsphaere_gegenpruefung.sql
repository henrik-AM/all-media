-- =============================================================================
-- SUPABASE_SCHEMA_153_privatsphaere_gegenpruefung.sql — 03.12.2026
-- Einstellungsfeedback 11.26, Kasten 6 (E16-6): Befunde der Gegenprüfung
-- (Codex Sol 6.2, Runde 1) zu den Schemas 148–152.
--
--   R1-1  follows: Bezugsspalten fest — eine angenommene Zeile ließ sich per
--         UPDATE auf ein anderes (privates) Profil umbiegen.
--   R1-2  Story-Stufe ≠ „Alle“: Videos-Storys wurden in den Messenger
--         verschoben (sichtbar für Kontakte ohne Folgeannahme). Jetzt wird
--         nur noch zurückgenommen, nie ein neues Ziel geöffnet.
--   R1-4  profil_texte(): auch der Aufrufer muss freigegeben sein.
--   R1-5  like_zahlen()/liker_namen(): privates Profil wie beitrag_lesbar().
--   R1-6  personen_vorschlaege(): nur angenommene Follows; Sammlungen privater
--         Profile nur für angenommene Follower.
--   R1-7  gruppenHinzufuegenCommunity übernimmt den bisherigen Wert von
--         gruppenHinzufuegen (galt vor Schema 148 auch für Community-Gruppen).
--   R1-8  Videos-Sperre: Beiträge der Person sind unsichtbar, Kommentieren
--         geht nicht mehr.
--   R1-10 Freundschaft/Beitrittsanfrage enden nur bei einer Communitys-Sperre.
-- =============================================================================

-- ---------------------------------------------------------------- R1-1 ------
create or replace function public.folgen_angenommen_fest()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    if new.angenommen is distinct from old.angenommen then
      raise exception 'Folgeanfragen nimmt nur die angefragte Person an' using errcode = '42501';
    end if;
    if new.follower_id is distinct from old.follower_id or new.followee_id is distinct from old.followee_id then
      raise exception 'Wem gefolgt wird, lässt sich nicht umschreiben' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.folgen_angenommen_fest() from public, anon, authenticated;

-- ---------------------------------------------------------------- R1-2 ------
create or replace function public.story_in_videos_zuruecknehmen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.bereich = 'story' and new.stufe is distinct from 'alle' then
    update public.profiles
       set story_in_videos = false
     where id = new.user_id
       and story_in_videos;
    -- Nur Storys, die schon im Messenger stehen, verlieren Videos. Reine
    -- Videos-Storys bleiben, wo sie sind — die neue Stufe gilt für sie über
    -- „Aktuelle Storys lesen“ ohnehin. Nie ein Ziel dazu öffnen (R1-2).
    update public.stories
       set in_videos = false
     where user_id = new.user_id
       and in_videos
       and in_messenger;
  end if;
  return new;
end;
$$;
revoke execute on function public.story_in_videos_zuruecknehmen() from public, anon, authenticated;

create or replace function public.storys_aus_videos_nehmen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.story_in_videos and not new.story_in_videos then
    update public.stories
       set in_videos = false
     where user_id = new.id
       and in_videos
       and in_messenger;
  end if;
  return new;
end;
$$;
revoke execute on function public.storys_aus_videos_nehmen() from public, anon, authenticated;

-- ---------------------------------------------------------------- R1-4 ------
create or replace function public.profil_texte(p_ids uuid[])
returns table(id uuid, about text, bio text, bild_messenger boolean, bild_profil boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         case when public.sichtbar_fuer(p.id, 'info_messenger', auth.uid()) then p.about end,
         case when public.sichtbar_fuer(p.id, 'info_profil', auth.uid()) then p.bio end,
         public.sichtbar_fuer(p.id, 'profilbild_messenger', auth.uid()),
         public.sichtbar_fuer(p.id, 'profilbild_profil', auth.uid())
    from public.profiles p
   where auth.uid() is not null
     and cardinality(p_ids) <= 1000
     and p.id = any (p_ids)
     and (p.id = auth.uid() or (public.konto_freigegeben() and public.profil_freigegeben(p.id)));
$$;
revoke execute on function public.profil_texte(uuid[]) from public, anon;
grant execute on function public.profil_texte(uuid[]) to authenticated;

-- ------------------------------------------------------------ R1-5, R1-6 ----
do $$
declare
  d text;
  f text;
begin
  -- like_zahlen / liker_namen: privates Profil wie in beitrag_lesbar().
  foreach f in array array['public.like_zahlen(uuid[])', 'public.liker_namen(uuid[],uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('public.profil_inhalt_sichtbar(b.user_id)' in d) = 0 then
      if position('and public.beitrag_sichtbar(b.user_id, b.demo)' in d) = 0 then
        raise exception 'R1-5: Ankerstelle in % nicht gefunden', f;
      end if;
      d := replace(d, 'and public.beitrag_sichtbar(b.user_id, b.demo)',
        'and public.beitrag_sichtbar(b.user_id, b.demo) and public.profil_inhalt_sichtbar(b.user_id)');
      execute d;
    end if;
  end loop;

  -- personen_vorschlaege: offene Folgeanfragen zählen nicht als „gefolgt“.
  d := pg_get_functiondef('public.personen_vorschlaege(text,integer)'::regprocedure);
  if position('f.angenommen' in d) = 0 then
    d := replace(d, $a$     where f.follower_id = v_ich
       and f.followee_id not in (select k from blockiert)$a$,
      $b$     where f.follower_id = v_ich and f.angenommen
       and f.followee_id not in (select k from blockiert)$b$);
    d := replace(d, $a$      join public.follows f on f.follower_id = g.k
      join public.profiles p on p.id = g.k$a$,
      $b$      join public.follows f on f.follower_id = g.k and f.angenommen
      join public.profiles p on p.id = g.k$b$);
    d := replace(d, $a$select f.follower_id as k from public.follows f where f.followee_id = v_ich$a$,
      $b$select f.follower_id as k from public.follows f where f.followee_id = v_ich and f.angenommen$b$);
    if (length(d) - length(replace(d, 'f.angenommen', ''))) / length('f.angenommen') <> 3 then
      raise exception 'R1-6: personen_vorschlaege nicht dreimal umgestellt';
    end if;
    execute d;
  end if;
end $$;

-- Sammlungen (Highlights, Playlists) privater Profile: nur Inhaber und
-- angenommene Follower. Die Inhalte hängen an der Sammlung.
drop policy if exists privat_nur_follower on public.sammlungen;
create policy privat_nur_follower on public.sammlungen as restrictive for select to authenticated
  using (intern.profil_inhalt_sichtbar(user_id));
drop policy if exists privat_nur_follower on public.sammlung_inhalte;
create policy privat_nur_follower on public.sammlung_inhalte as restrictive for select to authenticated
  using (exists (select 1 from public.sammlungen s where s.id = sammlung_inhalte.sammlung_id));

-- ---------------------------------------------------------------- R1-7 ------
insert into public.user_settings (user_id, schluessel, wert, updated_at)
select u.user_id, 'gruppenHinzufuegenCommunity', u.wert, now()
  from public.user_settings u
 where u.schluessel = 'gruppenHinzufuegen'
on conflict (user_id, schluessel) do nothing;

-- ---------------------------------------------------------------- R1-8 ------
create or replace function public.beitrag_lesbar(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.posts b
     where b.id = p_post
       and b.moderiert_am is null
       and public.beitrag_sichtbar(b.user_id, b.demo)
       and (b.publish_at is null or b.publish_at <= now() or b.user_id = auth.uid())
       and public.profil_inhalt_sichtbar(b.user_id)
       and (auth.uid() is null or not public.blockiert_in(auth.uid(), b.user_id, 'videos'))
  );
$$;

drop policy if exists nicht_blockiert_videos on public.posts;
create policy nicht_blockiert_videos on public.posts as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or not intern.blockiert_videos((select auth.uid()), user_id));

create or replace function intern.darf_kommentieren(ziel_post uuid, wer uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  eigner uuid;
begin
  select b.user_id into eigner from public.posts b where b.id = ziel_post;
  if eigner is null then
    return false;
  end if;
  if eigner <> wer and public.blockiert_in(eigner, wer, 'videos') then
    return false;
  end if;
  return public.sichtbar_fuer(eigner, 'kommentare', wer);
end;
$$;
revoke execute on function intern.darf_kommentieren(uuid, uuid) from public, anon;
grant execute on function intern.darf_kommentieren(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- R1-10 -----
create or replace function public.freundschaft_bei_blockierung()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.bereich is distinct from 'communitys' then
    return new;
  end if;
  delete from public.freundschaften
   where (von = new.user_id and an = new.blocked_user_id)
      or (von = new.blocked_user_id and an = new.user_id);
  return new;
end $$;
revoke execute on function public.freundschaft_bei_blockierung() from public, anon, authenticated;

create or replace function public.beitrittsanfrage_bei_blockierung()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.bereich is distinct from 'communitys' then
    return new;
  end if;
  delete from public.community_beitrittsanfragen a
   using public.communities c
   where c.id = a.community_id
     and ((a.user_id = new.user_id and c.created_by = new.blocked_user_id)
       or (a.user_id = new.blocked_user_id and c.created_by = new.user_id));
  return new;
end $$;
revoke execute on function public.beitrittsanfrage_bei_blockierung() from public, anon, authenticated;
