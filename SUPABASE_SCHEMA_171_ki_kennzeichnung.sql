-- =====================================================================
-- SUPABASE_SCHEMA_171_ki_kennzeichnung.sql — 17.12.2026
--
-- Kasten G15-5 (Generelles Feedback 15.12., Ideen ID-1312-11/12):
--   „AI-Inhalte müssen klar gekennzeichnet werden.“
--   „Konten, auf denen regelmäßig KI-generierter Inhalt gepostet wird,
--    müssen mit einem KI-Label gekennzeichnet sein.“
-- Vault: 02 Projekte/All Media/Feedback/G15-5 – KI-Kennzeichnung.md
--
-- 1. Beitragslabel
--    posts.ki_generiert  — der Beitrag ist ganz oder teilweise KI-generiert
--    posts.ki_von        — wer das Label gesetzt hat: 'autor' | 'moderation'
--    Herkunft: Die Autorin/der Autor gibt es beim Veröffentlichen an
--    (Pflichtauswahl Ja/Nein) und kann es danach in den Beitragsoptionen
--    selbst berichtigen. Ein falsch fehlendes Label melden andere über
--    „Falsche Informationen“; die Moderation setzt es dann über
--    ki_kennzeichnung_moderieren(). Ein von der Moderation gesetztes Label
--    kann die Autorin/der Autor NICHT selbst entfernen (Auslöser unten).
--    ki_von setzt nie der Client: der Auslöser leitet es ab.
--
-- 2. Kontolabel (Henrik, 17.12.2026, Handy-Antwort „ja“)
--    Ein Konto trägt das Label „KI-Konto“, solange es in den letzten
--    30 Tagen mindestens 3 veröffentlichte, nicht ausgeblendete Beiträge mit
--    KI-Label hat. Fällt die Zahl unter 3 (Beitrag älter als 30 Tage,
--    gelöscht, Label berichtigt, von der Moderation entfernt), fällt das
--    Kontolabel weg. Nichts davon wird gespeichert, es wird jedes Mal neu
--    gezählt: ki_konten(ids) liefert die IDs mit Label.
--    Geplante, noch nicht veröffentlichte Beiträge zählen erst ab
--    publish_at.
--
-- Seit Gegenprüfung R1: ki_konten zählt mit den Leseregeln der fragenden
-- Person (invoker), stories.ki_generiert für Storys aus KI-Beiträgen.
--
-- Rechte: neue Funktionen nur für authenticated (EXECUTE geht sonst an
-- PUBLIC). Keine neue Tabelle → kein nur_freigegebene. Die neuen Spalten
-- liegen in posts; dort gibt es keine Spalten-Grants (Schema 95: Schutz per
-- Auslöser), deshalb schützt ki_kennzeichnung_schuetzen() ki_von.
-- Nach 170 einspielen (kein Bezug).
-- =====================================================================

alter table public.posts add column if not exists ki_generiert boolean not null default false;
alter table public.posts add column if not exists ki_von text;

-- Gegenprüfung R1/12: `in (…)` mit NULL wäre „unbekannt“ und damit erlaubt.
alter table public.posts drop constraint if exists posts_ki_von_check;
alter table public.posts add constraint posts_ki_von_check
  check ((ki_generiert and ki_von is not null and ki_von in ('autor', 'moderation'))
      or (not ki_generiert and ki_von is null));

-- Teilindex für die Kontozählung: nur gekennzeichnete Beiträge.
create index if not exists posts_ki_konto_idx
  on public.posts (user_id, created_at) where ki_generiert;


-- ---------------------------------------------------------------------
-- Auslöser: Client setzt nur ki_generiert, ki_von leitet die DB ab.
-- Ein Moderationslabel bleibt gegen die Autorin/den Autor bestehen.
-- ---------------------------------------------------------------------

create or replace function public.ki_kennzeichnung_schuetzen()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Für jeden Schreibweg, auch Definer-Funktionen: Wiederherstellen aus einer
  -- Sicherung vor Schema 171 (Schema 102, jsonb_populate_record) liefert NULL
  -- (Gegenprüfung R1/6). Fehlender Wert heißt „nicht gekennzeichnet“.
  new.ki_generiert := coalesce(new.ki_generiert, false);
  if not new.ki_generiert then
    new.ki_von := null;
  elsif new.ki_von is null then
    new.ki_von := 'autor';
  end if;
  -- Definer-Funktionen (Moderation, Zurücksetzen) laufen nicht als
  -- authenticated und setzen ki_von selbst.
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.ki_von := case when new.ki_generiert then 'autor' end;
    return new;
  end if;
  if new.ki_generiert is not distinct from old.ki_generiert then
    new.ki_von := old.ki_von;
    return new;
  end if;
  if old.ki_von = 'moderation' then
    raise exception 'Die KI-Kennzeichnung hat die Moderation gesetzt. Du kannst sie nicht selbst entfernen.'
      using errcode = '42501';
  end if;
  new.ki_von := case when new.ki_generiert then 'autor' end;
  return new;
end;
$$;
revoke execute on function public.ki_kennzeichnung_schuetzen() from public, anon;
grant execute on function public.ki_kennzeichnung_schuetzen() to authenticated;

drop trigger if exists ki_kennzeichnung_schuetzen on public.posts;
create trigger ki_kennzeichnung_schuetzen
  before insert or update of ki_generiert, ki_von on public.posts
  for each row execute function public.ki_kennzeichnung_schuetzen();


-- ---------------------------------------------------------------------
-- Berichtigen durch die Autorin/den Autor. Eigene Funktion statt freiem
-- UPDATE, damit App und Website dieselbe Antwort bekommen (abgelehntes
-- UPDATE meldet sonst still 0 Zeilen).
-- ---------------------------------------------------------------------

create or replace function public.ki_kennzeichnung_setzen(p_beitrag uuid, p_ki boolean)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  n int;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  update public.posts
     set ki_generiert = coalesce(p_ki, false)
   where id = p_beitrag and user_id = auth.uid();
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Nur eigene Beiträge lassen sich kennzeichnen' using errcode = '42501';
  end if;
  return coalesce(p_ki, false);
end;
$$;
revoke execute on function public.ki_kennzeichnung_setzen(uuid, boolean) from public, anon;
grant execute on function public.ki_kennzeichnung_setzen(uuid, boolean) to authenticated;


-- ---------------------------------------------------------------------
-- Berichtigen durch die Moderation (Meldung „Falsche Informationen“ oder
-- Widerspruch der Autorin/des Autors). Setzt oder entfernt das Label für
-- fremde Beiträge; ein gesetztes Label kann die Autorin/der Autor danach
-- nicht entfernen. Entfernen setzt ki_von zurück, dann darf die
-- Autorin/der Autor wieder selbst entscheiden.
-- ---------------------------------------------------------------------

create or replace function public.ki_kennzeichnung_moderieren(p_beitrag uuid, p_ki boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if not public.ist_moderator() then
    raise exception 'Nur für die Moderation' using errcode = '42501';
  end if;
  update public.posts
     set ki_generiert = coalesce(p_ki, false),
         ki_von = case when coalesce(p_ki, false) then 'moderation' end
   where id = p_beitrag;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Beitrag nicht gefunden' using errcode = 'P0002';
  end if;
  return coalesce(p_ki, false);
end;
$$;
revoke execute on function public.ki_kennzeichnung_moderieren(uuid, boolean) from public, anon;
grant execute on function public.ki_kennzeichnung_moderieren(uuid, boolean) to authenticated;


-- ---------------------------------------------------------------------
-- Kontolabel: welche der übergebenen Konten haben in den letzten 30 Tagen
-- mindestens 3 veröffentlichte, nicht ausgeblendete KI-Beiträge?
--
-- security INVOKER (Gegenprüfung R1/2): gezählt wird nur, was die fragende
-- Person nach den Leseregeln von posts selbst sehen darf — Blockieren je
-- Bereich (Schema 149/153), private Profile ohne Folgefreigabe (Schema 150),
-- nicht freigegebene Konten (Schema 52), ausgeblendete (Schema 102) und
-- geplante Beiträge (Schema 95). Damit verrät die Funktion nichts, was die
-- Leseregeln verbergen; wer die Beiträge nicht sehen darf, sieht auch das
-- Kontolabel nicht.
--
-- Zeitfenster (R1/3, R2/3, R3/4): gezählt wird ab dem Veröffentlichungs-
-- zeitpunkt coalesce(publish_at, created_at). Der ist fest:
-- ki_veroeffentlichung_fest() (unten) lässt Clients publish_at nur in der
-- Zukunft setzen und nach der Veröffentlichung nicht mehr ändern; created_at
-- schützt Schema 95. So lässt sich das Fenster weder vor- noch zurückdatieren,
-- und ein lange im Voraus geplanter Beitrag zählt ab seiner Veröffentlichung.
-- Gibt nur IDs zurück. Höchstens 500 IDs.
-- ---------------------------------------------------------------------

create or replace function public.ki_veroeffentlichung_fest()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Ein Zeitpunkt in der Vergangenheit heißt „sofort“: dann gilt created_at.
    if new.publish_at is not null and new.publish_at <= now() then
      new.publish_at := null;
    end if;
    return new;
  end if;
  if new.publish_at is distinct from old.publish_at then
    if coalesce(old.publish_at, old.created_at) <= now() then
      raise exception 'Der Veröffentlichungszeitpunkt eines veröffentlichten Beitrags lässt sich nicht ändern.'
        using errcode = '42501';
    end if;
    -- Geplanter Beitrag: neuer Termin nicht in der Vergangenheit.
    if new.publish_at is not null and new.publish_at < now() then
      new.publish_at := now();
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.ki_veroeffentlichung_fest() from public, anon, authenticated;

drop trigger if exists ki_veroeffentlichung_fest on public.posts;
create trigger ki_veroeffentlichung_fest
  before insert or update of publish_at on public.posts
  for each row execute function public.ki_veroeffentlichung_fest();

create or replace function public.ki_konten(p_ids uuid[])
returns setof uuid
language sql
stable
security invoker
set search_path = public
as $$
  select p.user_id
    from public.posts p
   where auth.uid() is not null
     and p.user_id = any (p_ids[1:500])
     and p.ki_generiert
     and p.moderiert_am is null
     and coalesce(p.publish_at, p.created_at) <= now()
     and coalesce(p.publish_at, p.created_at) > now() - interval '30 days'
   group by p.user_id
  having count(*) >= 3;
$$;
revoke execute on function public.ki_konten(uuid[]) from public, anon;
grant execute on function public.ki_konten(uuid[]) to authenticated;


-- ---------------------------------------------------------------------
-- Story aus einem Beitrag (Gegenprüfung R1/8, R2/1, R2/2): „Zu Story
-- hinzufügen“ trägt das KI-Label des Beitrags. Die Story merkt sich den
-- Ursprungsbeitrag (ki_beitrag); das Label wird IMMER aus ihm abgeleitet —
-- beim Anlegen, bei jeder Änderung der Story und wenn sich das Label des
-- Beitrags ändert (Berichtigung, Moderation). Die Eigentümerin/der Eigentümer
-- kann es an einer solchen Story nicht selbst setzen oder entfernen.
-- Ohne Ursprungsbeitrag (eigene Aufnahme) bleibt der eigene Wert.
-- NULL (z. B. Wiederherstellung aus einer Sicherung vor Schema 171, Schema
-- 102 jsonb_populate_record) wird false.
-- ---------------------------------------------------------------------

alter table public.stories add column if not exists ki_generiert boolean not null default false;
-- Bewusst ohne Fremdschlüssel: 23503 würde die Existenz fremder
-- Beitrags-IDs verraten (Schema 124). Der Auslöser prüft die Lesbarkeit.
alter table public.stories add column if not exists ki_beitrag uuid;
create index if not exists stories_ki_beitrag_idx on public.stories (ki_beitrag) where ki_beitrag is not null;

create or replace function public.story_ki_ableiten()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Nur einen Beitrag, den die Person lesen darf (sonst wäre die Story ein
  -- Orakel für das KI-Label fremder, unsichtbarer Beiträge). Geprüft beim
  -- Anlegen und wenn sich der Bezug ändert — nicht beim Nachziehen.
  -- Nicht bei der Wiederherstellung durch die Moderation (Schema 102 setzt
  -- allmedia.wiederherstellen): dort zählt der Bezug der Sicherung, nicht der
  -- Lesezugriff der Moderatorin/des Moderators (R3/2).
  if new.ki_beitrag is not null
     and (tg_op = 'INSERT' or new.ki_beitrag is distinct from old.ki_beitrag)
     and coalesce(current_setting('allmedia.wiederherstellen', true), '') <> 'an'
     and not public.beitrag_lesbar(new.ki_beitrag) then
    new.ki_beitrag := null;
  end if;
  if new.ki_beitrag is not null then
    -- FOR SHARE (R3/3): eine gleichzeitige Berichtigung am Beitrag wartet auf
    -- diese Story bzw. diese Story auf die Berichtigung — so sieht entweder
    -- das Nachziehen die Story oder die Story den neuen Wert.
    new.ki_generiert := coalesce((select p.ki_generiert from public.posts p where p.id = new.ki_beitrag for share), false);
  else
    new.ki_generiert := coalesce(new.ki_generiert, false);
  end if;
  return new;
end;
$$;
revoke execute on function public.story_ki_ableiten() from public, anon, authenticated;

drop trigger if exists story_ki_ableiten on public.stories;
create trigger story_ki_ableiten
  before insert or update on public.stories
  for each row execute function public.story_ki_ableiten();

create or replace function public.story_ki_nachziehen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.stories s
     set ki_generiert = new.ki_generiert
   where s.ki_beitrag = new.id
     and s.ki_generiert is distinct from new.ki_generiert;
  return null;
end;
$$;
revoke execute on function public.story_ki_nachziehen() from public, anon, authenticated;

drop trigger if exists story_ki_nachziehen on public.posts;
create trigger story_ki_nachziehen
  after update of ki_generiert on public.posts
  for each row when (old.ki_generiert is distinct from new.ki_generiert)
  execute function public.story_ki_nachziehen();
