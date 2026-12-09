-- =====================================================================
-- SUPABASE_SCHEMA_150_privates_profil_profiltexte.sql — 03.12.2026
--
-- Einstellungsfeedback 11.26, Kasten 6.7 und 6.2 (E16-6).
--
-- A. Privates Profil wirkt (Q54, Q74)
--    `profiles.privat` machte bisher nur Community-Freundschaften zur
--    Anfrage (Schema 98). Beiträge, Reposts und Videos-Storys eines
--    privaten Profils sah trotzdem jeder. Jetzt wie bei Instagram/TikTok:
--      * Folgen wird bei einem privaten Profil zur Anfrage
--        (follows.angenommen = false), die der Inhaber annimmt oder ablehnt.
--      * Beiträge, Reposts und Storys sehen nur der Inhaber und angenommene
--        Follower. Storys, die im Messenger geteilt sind, sehen Messenger-
--        Kontakte weiterhin (das private Messenger-Profil ist ein anderes).
--      * Wird das Profil öffentlich, werden offene Anfragen angenommen.
--      * „Nur Follower" (Likes, Profilbild/Info) zählt nur angenommene.
--    Bestehende Follows bleiben angenommen.
--
-- B. Profilbild und Info je Bereich wirken (Q25–Q27)
--    Bereiche aus Schema 148. Durchsetzung in der Datenbank:
--      * Info: `about` (Messenger-Info) und `bio` (Profiltext Videos/
--        Communitys) sind für Clients nicht mehr direkt lesbar; profil_texte()
--        liefert sie nur, wenn die Einstellung den Betrachter zulässt.
--      * Profilbild: die Bilddatei wird nur unterschrieben, wenn der Betrachter
--        sie in mindestens einem der beiden Bereiche sehen darf. Es gibt nur
--        EIN Profilbild — wer es in einem Bereich sehen darf, kann es also
--        grundsätzlich laden; die Oberfläche zeigt es je Bereich nach der
--        jeweiligen Einstellung (Flags aus profil_texte()).
--
-- Den Spaltenentzug für about/bio macht Schema 151 — getrennt, weil ältere
-- Clients (PROFIL_SPALTEN mit about/bio) dann 42501 bekommen. 151 geht erst
-- mit der Auslieferung von App/Website live; 150 ist mit altem Code verträglich.
--
-- Idempotent, ohne begin/commit. Hängt ab von 148, 98, 119, 125, 128, 115.
-- =====================================================================


-- ================================================================ A: Folgeanfragen

alter table public.follows add column if not exists angenommen boolean not null default true;

create or replace function public.folgen_vorgaben()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    new.angenommen := not coalesce((select p.privat from public.profiles p where p.id = new.followee_id), false);
  end if;
  return new;
end $$;
revoke execute on function public.folgen_vorgaben() from public, anon, authenticated;

drop trigger if exists folgen_vorgaben on public.follows;
create trigger folgen_vorgaben before insert on public.follows
  for each row execute function public.folgen_vorgaben();

-- Angenommen setzt nur folgeanfrage_annehmen() (definer); ein Client darf
-- die Spalte nicht selbst umschalten.
create or replace function public.folgen_angenommen_fest()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' and new.angenommen is distinct from old.angenommen then
    raise exception 'Folgeanfragen nimmt nur die angefragte Person an' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.folgen_angenommen_fest() from public, anon, authenticated;

drop trigger if exists folgen_angenommen_fest on public.follows;
create trigger folgen_angenommen_fest before update on public.follows
  for each row execute function public.folgen_angenommen_fest();

-- Lesen: angenommene Follows sieht jeder (Listen, Zahlen); offene Anfragen
-- nur die beiden Beteiligten.
drop policy if exists "Folgen lesen" on public.follows;
create policy "Folgen lesen" on public.follows
  for select to authenticated
  using (angenommen or auth.uid() in (follower_id, followee_id));

-- Ablehnen und Follower entfernen: die gefolgte Person darf die Zeile löschen.
drop policy if exists "Follower entfernen" on public.follows;
create policy "Follower entfernen" on public.follows
  for delete to authenticated
  using (auth.uid() = followee_id);

create or replace function public.folgeanfrage_annehmen(p_von uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare ich uuid := auth.uid();
begin
  if ich is null or not public.konto_freigegeben() then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  update public.follows set angenommen = true
   where follower_id = p_von and followee_id = ich and not angenommen;
  if not found then
    return false;
  end if;
  delete from public.notifications
   where user_id = ich and actor_id = p_von and art = 'folge_anfrage';
  perform public.mitteilung_anlegen(p_von, ich, 'folge_ok', 'videos', 'user', ich);
  perform public.mitteilung_anlegen(ich, p_von, 'follow', 'videos', 'user', p_von);
  return true;
end $$;
revoke execute on function public.folgeanfrage_annehmen(uuid) from public, anon;
grant execute on function public.folgeanfrage_annehmen(uuid) to authenticated;

-- Mitteilungen: Anfrage statt „folgt dir".
alter table public.notifications drop constraint if exists notifications_art_check;
alter table public.notifications add constraint notifications_art_check check (
  art in ('like', 'comment', 'follow', 'mention', 'share', 'message', 'system', 'repost', 'story',
          'kanal', 'beitritt', 'nachricht', 'einladung', 'anfrage', 'anfrage_ok', 'messenger_anfrage',
          'messenger_ok', 'ptt', 'beitritt_anfrage', 'beitritt_ok', 'freund_anfrage', 'freund_ok',
          'folge_anfrage', 'folge_ok')
  or art = 'instant');

create or replace function public.mitteilung_bei_folgen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.mitteilung_anlegen(
    new.followee_id, new.follower_id,
    case when new.angenommen then 'follow' else 'folge_anfrage' end,
    'videos', 'user', new.follower_id
  );
  return new;
end $$;

create or replace function public.mitteilung_weg_bei_folgen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notifications
   where user_id = old.followee_id
     and actor_id = old.follower_id
     and art in ('follow', 'folge_anfrage');
  return old;
end $$;

-- Wird das Profil öffentlich, gelten offene Anfragen als angenommen.
create or replace function public.folgeanfragen_bei_oeffentlich()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.privat and not new.privat then
    update public.follows set angenommen = true where followee_id = new.id and not angenommen;
    delete from public.notifications where user_id = new.id and art = 'folge_anfrage';
  end if;
  return new;
end $$;
revoke execute on function public.folgeanfragen_bei_oeffentlich() from public, anon, authenticated;

drop trigger if exists folgeanfragen_bei_oeffentlich on public.profiles;
create trigger folgeanfragen_bei_oeffentlich after update of privat on public.profiles
  for each row execute function public.folgeanfragen_bei_oeffentlich();


-- ================================================================ A: Inhalte nur für Follower

create or replace function public.profil_inhalt_sichtbar(eigner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select eigner = auth.uid()
      or not coalesce((select p.privat from public.profiles p where p.id = eigner), false)
      or exists (select 1 from public.follows f
                  where f.follower_id = auth.uid() and f.followee_id = eigner and f.angenommen);
$$;
revoke execute on function public.profil_inhalt_sichtbar(uuid) from public, anon, authenticated;

create or replace function intern.profil_inhalt_sichtbar(eigner uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.profil_inhalt_sichtbar(eigner) $$;
revoke execute on function intern.profil_inhalt_sichtbar(uuid) from public, anon;
grant execute on function intern.profil_inhalt_sichtbar(uuid) to authenticated;

drop policy if exists privat_nur_follower on public.posts;
create policy privat_nur_follower on public.posts as restrictive
  for select to authenticated
  using (intern.profil_inhalt_sichtbar(user_id));

drop policy if exists privat_nur_follower on public.reposts;
create policy privat_nur_follower on public.reposts as restrictive
  for select to authenticated
  using (intern.profil_inhalt_sichtbar(user_id));

-- Storys: Videos-Storys nur für Follower; im Messenger geteilte sehen
-- Messenger-Kontakte; Markierte sehen „ihre" Story.
drop policy if exists privat_nur_follower on public.stories;
create policy privat_nur_follower on public.stories as restrictive
  for select to authenticated
  using (intern.profil_inhalt_sichtbar(user_id)
         or (in_messenger and intern.ist_messenger_kontakt(user_id, (select auth.uid())))
         or intern.ist_story_markiert(id, (select auth.uid())));

-- Definer-Wege, die an RLS vorbeigehen: Schreiben auf Beiträge (Schema 119).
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
  );
$$;
revoke execute on function public.beitrag_lesbar(uuid) from public, anon;
grant execute on function public.beitrag_lesbar(uuid) to authenticated;

-- „Nur Follower" zählt nur angenommene (sonst schaltete eine bloße Anfrage
-- die Likes frei).
do $$
declare d text := pg_get_functiondef('public.sichtbar_fuer(uuid,text,uuid)'::regprocedure);
begin
  if position('f.followee_id = eigner and f.angenommen' in d) = 0 then
    d := replace(d, 'where f.follower_id = betrachter and f.followee_id = eigner)',
                    'where f.follower_id = betrachter and f.followee_id = eigner and f.angenommen)');
    if position('f.followee_id = eigner and f.angenommen' in d) = 0 then
      raise exception 'sichtbar_fuer: Follower-Zeile nicht gefunden';
    end if;
    execute d;
  end if;
end $$;

-- Instants zwischen Followern: nur angenommene.
do $$
declare d text := pg_get_functiondef('intern.instant_beziehung_zwischen(uuid,uuid)'::regprocedure);
begin
  if d !~ 'angenommen' then
    d := replace(d, 'from public.follows where follower_id=', 'from public.follows where angenommen and follower_id=');
    if d !~ 'angenommen' then
      raise exception 'instant_beziehung_zwischen: follows-Zeile nicht gefunden';
    end if;
    execute d;
  end if;
end $$;


-- ================================================================ B: Profiltexte und Profilbild

-- Darf der Aufrufer das Profilbild von `eigner` überhaupt laden?
create or replace function public.profilbild_sichtbar(eigner uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select eigner = auth.uid()
      or public.sichtbar_fuer(eigner, 'profilbild_messenger', auth.uid())
      or public.sichtbar_fuer(eigner, 'profilbild_profil', auth.uid());
$$;
revoke execute on function public.profilbild_sichtbar(uuid) from public, anon, authenticated;

create or replace function intern.profilbild_sichtbar(eigner uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.profilbild_sichtbar(eigner) $$;
revoke execute on function intern.profilbild_sichtbar(uuid) from public, anon;
grant execute on function intern.profilbild_sichtbar(uuid) to authenticated;

-- Texte und Bild-Flags je Bereich. Ein Aufruf für die ganze Personenliste.
create or replace function public.profil_texte(p_ids uuid[])
returns table (id uuid, about text, bio text, bild_messenger boolean, bild_profil boolean)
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
     and (p.id = auth.uid() or public.profil_freigegeben(p.id));
$$;
revoke execute on function public.profil_texte(uuid[]) from public, anon;
grant execute on function public.profil_texte(uuid[]) to authenticated;

-- Bilddatei: Profilbilder nur, wenn der Betrachter sie sehen darf.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.medium_sichtbar(text)'::regprocedure);
  if position('profilbild_sichtbar' in d) = 0 then
    d := replace(d, 'exists (select 1 from public.profiles where avatar_url = adresse)',
                    'exists (select 1 from public.profiles pb where pb.avatar_url = adresse and intern.profilbild_sichtbar(pb.id))');
    if position('profilbild_sichtbar' in d) = 0 then
      raise exception 'medium_sichtbar: Profilbildzeile nicht gefunden';
    end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.bunny_medium_lesbar(text)'::regprocedure);
  if position('profilbild_sichtbar' in d) = 0 then
    d := replace(d, 'exists(select 1 from public.profiles where avatar_url=public.medien_adresse(p_pfad))',
                    'exists(select 1 from public.profiles pb where pb.avatar_url=public.medien_adresse(p_pfad) and intern.profilbild_sichtbar(pb.id))');
    if position('profilbild_sichtbar' in d) = 0 then
      raise exception 'bunny_medium_lesbar: Profilbildzeile nicht gefunden';
    end if;
    execute d;
  end if;
end $$;


-- ================================================================ Nachweis

do $$
begin
  if pg_get_functiondef('public.beitrag_lesbar(uuid)'::regprocedure) not like '%profil_inhalt_sichtbar%' then
    raise exception 'beitrag_lesbar prüft das private Profil nicht';
  end if;
end $$;
