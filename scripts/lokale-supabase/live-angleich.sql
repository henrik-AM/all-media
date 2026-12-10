-- ===========================================================================
-- Live-Angleich für die LOKALE Supabase (läuft nach allen Schemadateien, einspielen.js).
--
-- Abgleich 10.12.2026 (Katalogvergleich lokal ↔ live, nur gelesen): Nach dem Einspielen
-- aller Schemadateien von main weicht die lokale Datenbank an diesen Stellen von live ab,
-- OHNE dass eine Schemadatei auf main die Live-Fassung erklärt. Live gilt als Vorbild.
--
-- Bewusst NICHT angeglichen (live aus unfertigen Zweigen, kommen mit deren Merge):
--   Schema 157 live_standort* und 158 Kommentarantworten (codex/e16-6-nachlauf),
--   kontaktnummer_setzen() (codex/e16-3-registrierung, Schema 144 dort).
--
-- Gegenprobe: scripts/lokale-supabase/katalog-vergleich.sh
-- Nie gegen Live ausführen.
-- ===========================================================================

-- 1. Trigger-Funktionen aus Schema 44: live ohne EXECUTE für PUBLIC.
--    `alter default privileges in schema …` (23/37) nimmt das globale PUBLIC-Recht nicht weg.
revoke execute on function public.mitteilung_bei_beitritt()  from public;
revoke execute on function public.mitteilung_bei_folgen()    from public;
revoke execute on function public.mitteilung_bei_like()      from public;
revoke execute on function public.mitteilung_bei_repost()    from public;
revoke execute on function public.mitteilung_bei_storylike() from public;

-- 2. Regeln aus Schema 8, die live nicht mehr bestehen.
drop policy if exists "Eigene Story aendern"   on public.stories;
drop policy if exists "Eigene Medien ersetzen" on storage.objects;

-- 3. Alter Auslöser auf communities: live durch medienreferenz_pruefen (Schema 117/118) ersetzt.
--    Lokal bleibt er, weil Schema 99 außer Reihe nach 103 nachgeholt wird.
drop trigger if exists bunny_referenz_pruefen on public.communities;

-- 4. starter_inhalte(): Live-Fassung (ohne testbestand_insight-Aufruf).
CREATE OR REPLACE FUNCTION public.starter_inhalte(ziel uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_chat     record;
  v_com      record;
  v_kanal    record;
  v_vorlage  record;
  v_neu      uuid;
  v_kanal_id uuid;
  v_person   uuid;
  v_post     uuid;
  v_chats    integer := 0;
  v_komm     integer := 0;
  v_eigene   integer := 0;
begin
  /*
   * Sicherheitspruefung vom 03.09.2026 (Sicherheitspruefung Fund 5).
   *
   * Die Funktion legt fuer `ziel` Kontakte, Follows, Chats und Nachrichten
   * an. Ohne Pruefung konnte sich damit jeder in die Kontaktliste eines
   * fremden Kontos schreiben.
   *
   * WARUM HIER NICHT DIE SCHLICHTE FORM `ziel is distinct from auth.uid()`:
   * diese Funktion wird auch von aussen aufgerufen, wo es gar keinen
   * angemeldeten Aufrufer gibt —
   *   1. vom Trigger `starter_nach_registrierung()`, der bei der
   *      Registrierung an `auth.users` haengt. Der laeuft in der Verbindung
   *      von GoTrue, nicht in einer Anfrage; `auth.uid()` ist dort null.
   *      Die schlichte Form wuerde jede Registrierung abbrechen.
   *   2. aus den Bestandsskripten (SCHEMA_6, SCHEMA_7), die als `postgres`
   *      ueber die Verwaltungs-API laufen.
   *   3. aus `zuruecksetzen(ziel)`, wo `ziel = auth.uid()` schon geprueft
   *      wurde — dieser Weg kommt also durch.
   *
   * Unterschieden wird an `session_user`: PostgREST — und nur PostgREST —
   * verbindet sich als `authenticator` und wechselt danach auf `anon` bzw.
   * `authenticated`. `session_user` bleibt dabei `authenticator` und wird,
   * anders als `current_user`, von `security definer` NICHT ueberschrieben.
   * Der Wert kommt aus der Verbindung, nicht aus der Anfrage: faelschen
   * laesst er sich von aussen nicht.
   *
   * Kurz: kommt der Aufruf ueber die REST-Schnittstelle, muss die Kennung
   * dem Aufrufer gehoeren. Kommt er aus der Datenbank selbst, bleibt es beim
   * bisherigen Verhalten.
   */
  if session_user = 'authenticator' and ziel is distinct from auth.uid() then
    raise exception 'nicht erlaubt';
  end if;

  if ziel is null then
    return jsonb_build_object('ok', false, 'grund', 'keine Kennung');
  end if;

  -- Nur in Claudes eigene Testkonten schreiben. Echte Konten, auch
  -- die zum Testen angelegten, bleiben unangetastet (Schema 62).
  if not public.ist_testkonto(ziel) then
    return jsonb_build_object('ok', false, 'grund', 'kein Testkonto');
  end if;

  -- Schema 139: gleiche Sperre wie zuruecksetzen() (Demo-Beitragszähler).
  perform pg_advisory_xact_lock(hashtext('all-media:zuruecksetzen'));

  -- --- Kontakte ---------------------------------------------------------
  insert into public.contacts (user_id, contact_id, status)
  select ziel, v.kontakt_id, v.status
  from public.vorlage_kontakte v
  where v.kontakt_id <> ziel
  on conflict do nothing;

  -- --- Folgen: den Leuten folgen, die man auch als Kontakt hat ----------
  insert into public.follows (follower_id, followee_id)
  select ziel, v.kontakt_id
  from public.vorlage_kontakte v
  where v.kontakt_id <> ziel and v.status = 'friend'
  on conflict do nothing;

  -- --- Chats ------------------------------------------------------------
  for v_chat in select * from public.vorlage_chats order by position loop
    -- Schon vorhanden? Dann nicht doppelt anlegen.
    if exists (
      select 1
      from public.chats c
      join public.chat_members m on m.chat_id = c.id
      where m.user_id = ziel and c.name = v_chat.name and c.bereich = v_chat.bereich
    ) then
      continue;
    end if;

    insert into public.chats (name, is_group, bereich, created_by)
    values (v_chat.name, v_chat.is_group, v_chat.bereich, ziel)
    returning id into v_neu;

    -- „is_read = false" macht die rote Zahl an Messenger und Chats sichtbar.
    insert into public.chat_members (chat_id, user_id, is_read)
    values (v_neu, ziel, not v_chat.ungelesen)
    on conflict do nothing;

    foreach v_person in array v_chat.mitglieder loop
      insert into public.chat_members (chat_id, user_id) values (v_neu, v_person)
      on conflict do nothing;
    end loop;

    insert into public.messages (chat_id, sender_id, text, created_at, demo)
    select v_neu, coalesce(n.sender_id, ziel), n.text,
           now() - make_interval(mins => n.minuten_zurueck), true
    from public.vorlage_nachrichten n
    where n.chat = v_chat.schluessel
    order by n.minuten_zurueck desc;

    v_chats := v_chats + 1;
  end loop;

  -- --- Öffentlichen Communitys beitreten --------------------------------
  -- Eine bleibt bewusst offen: sonst ist das Testkonto überall schon Mitglied
  -- und "einer Community beitreten" lässt sich gar nicht mehr ausprobieren.
  -- Genau daran scheiterte der Prüflauf _eigenes.js.
  insert into public.community_members (community_id, user_id)
  select c.id, ziel
  from public.communities c
  where c.demo and c.visibility = 'public' and c.name <> 'Musikproduktion'
  on conflict do nothing;

  -- --- Eigene, private Communitys ---------------------------------------
  for v_com in select * from public.vorlage_communities order by position loop
    if exists (select 1 from public.communities where created_by = ziel and name = v_com.name) then
      continue;
    end if;

    insert into public.communities (name, topic, bio, link, visibility, created_by, demo, mitglieder_basis)
    values (v_com.name, v_com.topic, v_com.bio, v_com.link, 'private', ziel, true, v_com.mitglieder_basis)
    returning id into v_neu;

    insert into public.community_members (community_id, user_id) values (v_neu, ziel)
    on conflict do nothing;

    for v_kanal in
      select * from public.vorlage_kanaele where community = v_com.schluessel order by position
    loop
      insert into public.community_channels (community_id, slug, name, topics, position)
      values (v_neu, v_kanal.slug, v_kanal.name, v_kanal.topics, v_kanal.position)
      returning id into v_kanal_id;

      insert into public.community_channel_messages (channel_id, sender_id, text, created_at)
      select v_kanal_id, coalesce(m.sender_id, ziel), m.text,
             now() - make_interval(mins => m.minuten_zurueck)
      from public.vorlage_kanalnachrichten m
      where m.community = v_com.schluessel and m.slug = v_kanal.slug
      order by m.minuten_zurueck desc;
    end loop;

    v_komm := v_komm + 1;
  end loop;

  -- --- Mitteilungen -----------------------------------------------------
  -- Der Satz („Anna gefällt dein Beitrag") entsteht erst beim Ausliefern,
  -- gespeichert wird nur, was passiert ist. Sonst müsste bei jeder
  -- Textänderung der ganze Bestand mitwandern.
  if not exists (select 1 from public.notifications where user_id = ziel) then
    insert into public.notifications (user_id, actor_id, art, bereich, target_type, target_id,
                                      read_at, created_at)
    select ziel, v.actor_id, v.art, v.bereich, v.target_type,
           coalesce(
             v.target_id,
             -- Zeigt die Mitteilung auf eine Community, die jeder Nutzer als
             -- eigene bekommt, wird hier seine eigene nachgeschlagen.
             (select c.id from public.communities c
               where c.name = v.target_name
                 and (c.created_by = ziel or c.visibility = 'public')
               order by (c.created_by = ziel) desc
               limit 1)
           ),
           case when v.gelesen then now() else null end,
           now() - make_interval(mins => v.minuten_zurueck)
    from public.vorlage_mitteilungen v;
  end if;

  -- =====================================================================
  -- Eigene Beiträge  (neu in SUPABASE_SCHEMA_7_testkonto.sql)
  -- =====================================================================
  --
  -- Ein eigener Beitrag wird an seiner Beschreibung wiedererkannt, nicht an
  -- einer festen Kennung: die Kennung muss je Konto verschieden sein, sonst
  -- könnte nur ein einziges Konto sie haben.

  for v_vorlage in select * from public.vorlage_eigene_beitraege order by position loop
    if exists (
      select 1 from public.posts
      where user_id = ziel and demo and description = v_vorlage.description
    ) then
      continue;
    end if;

    insert into public.posts
      (user_id, kind, format, media_url, thumbnail_url, title, description, location, music, duration,
       tags, views, zuschauer, untertitel, kapitel, demo, created_at)
    values
      (ziel, v_vorlage.kind, v_vorlage.format, v_vorlage.media_url, v_vorlage.thumbnail_url,
       v_vorlage.title, v_vorlage.description,
       v_vorlage.location, v_vorlage.music, v_vorlage.duration, v_vorlage.tags,
       v_vorlage.views, v_vorlage.zuschauer, v_vorlage.untertitel, v_vorlage.kapitel,
       true, now() - make_interval(mins => v_vorlage.minuten_zurueck));

    v_eigene := v_eigene + 1;
  end loop;

  -- --- Eigene Story -----------------------------------------------------
  -- Storys laufen nach 24 Stunden ab, und die Regel zeigt nur Storys mit
  -- expires_at > now().
  --
  -- Beim Zurücksetzen wird deshalb eine frische angelegt. Das reicht aber
  -- nicht: der Testbestand soll auch dann vollständig sein, wenn einen Tag
  -- lang niemand zurückgesetzt hat. Genau das ist am 01.09.2026 passiert —
  -- test:datenbank meldete "Eigene Story: FAIL", und im Testkonto war der
  -- eigene Storykreis leer, ohne dass jemand etwas gelöscht hätte.
  --
  -- Also dieselbe Lösung wie für die Beispielstorys in
  -- SUPABASE_SCHEMA_6_inhalte.sql: der Bestand läuft nicht ab. Was ein Nutzer
  -- selbst aufnimmt, bekommt weiterhin die üblichen 24 Stunden — das steuert
  -- die Vorgabe der Spalte, nicht diese Zeile hier.
  for v_vorlage in select * from public.vorlage_eigene_storys order by position loop
    if exists (
      select 1 from public.stories
      where user_id = ziel and caption = v_vorlage.caption and expires_at > now()
    ) then
      continue;
    end if;

    insert into public.stories (user_id, media_type, media_url, caption, created_at, expires_at, demo)
    values (ziel, v_vorlage.media_type, v_vorlage.media_url, v_vorlage.caption,
            now() - make_interval(mins => v_vorlage.minuten_zurueck),
            now() + interval '10 years', true);
  end loop;

  -- --- Merkliste --------------------------------------------------------
  -- Zwei fremde Beiträge gemerkt, damit der Reiter „Gespeichert" nicht leer
  -- ist.
  --
  -- WELCHE das sind, ist NICHT gleichgültig — die Bedingung muss `p.demo`
  -- mitprüfen. Warum, steht ausführlich in SUPABASE_SCHEMA_7_testkonto.sql
  -- an derselben Stelle: Beiträge mit `demo = true`, deren Besitzer KEIN
  -- Demoprofil ist, sieht ausschliesslich ihr Besitzer. Ohne den Join greift
  -- die Merkliste in fremde Starterinhalte, und der Reiter bleibt leer.
  insert into public.saves (user_id, post_id)
  select ziel, b.id
  from public.posts b
  join public.profiles p on p.id = b.user_id
  where b.demo and p.demo and b.user_id <> ziel
  order by b.created_at desc
  limit 2
  on conflict do nothing;

  -- --- Repost -----------------------------------------------------------
  insert into public.reposts (user_id, post_id)
  select ziel, b.id
  from public.posts b
  join public.profiles p on p.id = b.user_id
  where b.demo and p.demo and b.user_id <> ziel and b.kind = 'reel'
  order by b.created_at desc
  limit 1
  on conflict do nothing;

  -- --- Gefällt mir an fremden Beiträgen ---------------------------------
  insert into public.post_likes (user_id, post_id)
  select ziel, b.id
  from public.posts b
  join public.profiles p on p.id = b.user_id
  where b.demo and p.demo and b.user_id <> ziel
  order by b.created_at desc
  limit 3
  on conflict do nothing;

  -- --- Ein eigener Kommentar --------------------------------------------
  -- `p.demo` ist Pflicht, nicht Geschmack: `b.demo` allein trifft auch die
  -- Starterbeiträge anderer echter Konten, und die verbirgt
  -- beitrag_sichtbar(). Der Kommentar stand dann in der Tabelle und war für
  -- seinen eigenen Verfasser unsichtbar — dieselbe Falle wie bei Merkliste,
  -- Repost und Likes (Schema 42), hier am 21.09.2026 nachgezogen.
  --
  -- ACHTUNG: Diese Funktion steht auch in SUPABASE_SCHEMA_7_testkonto.sql.
  -- Beide Stellen tragen die Korrektur; wer nur eine ändert, verliert sie
  -- beim nächsten Einspielen der anderen.
  select b.id into v_post
  from public.posts b
  join public.profiles p on p.id = b.user_id
  where b.demo and p.demo and b.user_id <> ziel
  order by b.created_at desc
  limit 1;

  -- Nur fuer die Testkonten: Demo-Beitraege sieht jeder, und echte Konten
  -- bleiben unangetastet (Schema 60, 28.09.2026).
  if v_post is not null and exists (
    select 1 from auth.users u
     where u.id = ziel
       and public.ist_testkonto(u.id)  -- Schema 138: Kontenpool
  ) and not exists (
    select 1 from public.comments where user_id = ziel and post_id = v_post
  ) then
    insert into public.comments (post_id, user_id, text, created_at)
    values (v_post, ziel, 'Testkommentar — zum Prüfen von Antworten, Gefällt mir und Löschen.',
            now() - interval '30 minutes');
  end if;

  -- --- Eine markierte Nachricht -----------------------------------------
  -- Der Reiter „Markiert" in den Chateinstellungen wäre sonst leer.
  insert into public.message_stars (message_id, user_id)
  select n.id, ziel
  from public.messages n
  join public.chat_members m on m.chat_id = n.chat_id and m.user_id = ziel
  where n.sender_id <> ziel
  order by n.created_at desc
  limit 1
  on conflict do nothing;

  -- --- Eigener Punkt auf der Freundeskarte -------------------------------
  insert into public.friend_pins (user_id, x, y, place)
  values (ziel, 48, 40, 'Hamburg')
  on conflict (user_id) do nothing;

  -- --- Profiltexte -------------------------------------------------------
  -- Nur füllen, was leer ist. Wer sein Profil schon selbst geschrieben hat,
  -- bekommt es nicht überschrieben.
  update public.profiles
     set bio        = case when coalesce(bio, '')  = '' then 'Testkonto für All Media. Hier lässt sich jede Funktion einmal durchspielen, bevor die App öffentlich ist.' else bio end,
         link       = case when coalesce(link, '') = '' then 'all-media.app' else link end,
         about      = case when coalesce(about, '') = '' then 'Verfügbar' else about end,
         highlights = case when coalesce(array_length(highlights, 1), 0) = 0
                           then array['Test', 'Reisen', 'Technik']::text[] else highlights end,
         playlists  = case when coalesce(array_length(playlists, 1), 0) = 0
                           then array['Zum Prüfen', 'Später ansehen']::text[] else playlists end,
         -- „spende" ist JSON in einer Textspalte — so schreibt es
         -- handleSpende() in web/server/sync-handlers.js. Eine schlichte
         -- Zeichenkette wuerde die Oberflaeche beim Auslesen zerlegen.
         spende     = coalesce(spende,
                        '{"titel":"Testspendenziel","ziel":500,"gesammelt":120,"text":"Beispielziel zum Pruefen der Spendenkarte."}')
   where id = ziel;

  -- Profilaufrufe fuer die Statistik (Schema 17).
  perform public.testbestand_profilaufrufe(ziel);

  return jsonb_build_object('ok', true, 'chats', v_chats, 'communities', v_komm,
                            'eigene_beitraege', v_eigene);
end;
$function$;
