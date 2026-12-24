-- =====================================================================
-- SUPABASE_SCHEMA_178_alter_pruefen.sql — 23.12.2026
--
-- Kasten G15-2 (Kinderdatenschutz), Abhilfen ohne offene Entscheidung:
--   A5.2  Wer für ein Kind NEU zustimmt, muss ein hinterlegtes Geburtsdatum ab
--         18 haben. Unbekanntes Alter zählt nicht mehr als volljährig.
--         Bestehende Freigaben und deren Bildschirmzeit bleiben.
--   A12   Meldegrund `zu_jung`, Maßnahme `alter_pruefen`: Das Konto ruht, bis
--         das Alter geklärt ist. Nur eine Entscheidung der Moderation setzt
--         den Prüfstatus, nie eine Meldung allein.
--   V2    guardian_status ist für andere Konten nicht mehr lesbar.
--   V3    Maßgeblich ist nur noch konto_alter; die Altspalten in profiles
--         (geburtsdatum, guardian_id, guardian_status) sind fest.
-- NICHT enthalten: A4 (Altkonten nachfragen) — eigene Datei.
--
-- Ausgangspunkt jeder ersetzten Funktion ist die geltende Fassung (52, 58,
-- 85, 102, 106, 172). VOR der App einspielen: die alte App kommt damit aus,
-- nur ihr Formular „Alter und Erziehungsberechtigte/r“ meldet dann einen Fehler.
-- Probe: app/test/_probe178.js
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. V3: ein einziges Geburtsdatum
-- ---------------------------------------------------------------------
-- Altangabe übernehmen, wo es noch keine Alterszeile gibt. Status 'frei':
-- niemand wird hierdurch gesperrt, der Jugendschutz bleibt erhalten.
insert into public.konto_alter (user_id, geburtsdatum, land, mindestalter, status)
select p.id, p.geburtsdatum, g.land, g.mindestalter, 'frei'
  from public.profiles p
  join auth.users u on u.id = p.id
 cross join lateral public.altersgrenze_fuer(p.phone) g
 where p.geburtsdatum is not null
on conflict (user_id) do nothing;

-- Prüfkonten bekommen ein erwachsenes Datum, damit sie als Elternteil und
-- Moderator prüfbar bleiben. Echte Konten bekommen hier NICHTS.
insert into public.konto_alter (user_id, geburtsdatum, land, mindestalter, status)
select p.id, date '1990-01-01', g.land, g.mindestalter, 'frei'
  from public.profiles p
  join auth.users u on u.id = p.id
 cross join lateral public.altersgrenze_fuer(p.phone) g
 where public.ist_testkonto(p.id)
on conflict (user_id) do nothing;

revoke select (guardian_status) on public.profiles from anon, authenticated;
revoke update (geburtsdatum) on public.profiles from anon, authenticated;
-- Das Tabellenrecht UPDATE deckt weiter alle Spalten; darum der Auslöser.
drop trigger if exists altersspalten_fest on public.profiles;
create trigger altersspalten_fest before update on public.profiles
  for each row execute function public.spalten_fest('geburtsdatum', 'guardian_id', 'guardian_status');

CREATE OR REPLACE FUNCTION public.ist_moderator()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- Nur Volljährige mit bekanntem Geburtsdatum (Gate 2, Fund 20): Moderatoren
  -- sehen Belege zu Gewalt, Sexuellem, Selbstverletzung.
  select auth.uid() is not null
     and public.konto_freigegeben()
     and exists (select 1 from public.moderatoren where user_id = auth.uid())
     and coalesce(
           (select public.alter_in_jahren(ka.geburtsdatum) from public.konto_alter ka
             where ka.user_id = auth.uid()),
           0) >= 18;
$function$;

CREATE OR REPLACE FUNCTION public.ist_minderjaehrig(k uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (select public.alter_in_jahren(ka.geburtsdatum) < 18
       from public.konto_alter ka where ka.user_id = k),
    false);
$function$;

-- ---------------------------------------------------------------------
-- 2. A12: Prüfstatus und Prüfvorgang
-- ---------------------------------------------------------------------
alter table public.konto_alter drop constraint if exists konto_alter_status_check;
alter table public.konto_alter add constraint konto_alter_status_check
  check (status in ('frei', 'wartet', 'abgelehnt', 'ohne_datum', 'alter_pruefen'));

-- Ein Vorgang je Prüfung, zugleich Nachweis des Ergebnisses. Geht mit dem Konto.
create table if not exists public.alter_pruefungen (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  meldung_id    uuid references public.reports(id) on delete set null,
  vorher        text not null,
  begruendung   text not null,
  seit          timestamptz not null default now(),
  antwort       text check (antwort is null or length(antwort) <= 2000),
  antwort_am    timestamptz,
  geprueft_text text,
  geprueft_am   timestamptz,
  ergebnis      text check (ergebnis in ('bestaetigt', 'zu_jung')),
  erledigt_am   timestamptz
);
-- Wer pausiert hat, steht fest hier: reports.entschieden_von wird bei einem Widerspruch geleert (Codex 1.2).
alter table public.alter_pruefungen add column if not exists pausiert_von uuid references auth.users(id) on delete set null;
create unique index if not exists alter_pruefungen_offen_idx
  on public.alter_pruefungen (user_id) where ergebnis is null;
create index if not exists alter_pruefungen_meldung_idx on public.alter_pruefungen (meldung_id);
alter table public.alter_pruefungen enable row level security;
revoke all on public.alter_pruefungen from public, anon, authenticated;
drop policy if exists nur_freigegebene on public.alter_pruefungen;
create policy nur_freigegebene on public.alter_pruefungen as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

-- Die Prüfung zählt VOR der Datumsregel: sonst bliebe ein Konto mit
-- falschem, älterem Datum einfach frei.

CREATE OR REPLACE FUNCTION public.konto_stand(p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case
             when k.status = 'alter_pruefen' then 'alter_pruefen'
             when k.status = 'frei' then 'frei'
             when k.geburtsdatum is not null
                  and public.alter_in_jahren(k.geburtsdatum) >= k.mindestalter then 'frei'
             else k.status
           end
      from public.konto_alter k
     where k.user_id = p_user
  ), 'frei');
$function$;

CREATE OR REPLACE FUNCTION public.mein_kontostand()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when auth.uid() is null then jsonb_build_object('stand', 'abgemeldet')
    else coalesce((
      select jsonb_build_object(
               'stand', public.konto_stand(k.user_id),
               'land', g.name,
               'mindestalter', k.mindestalter,
               'eltern', (select handle from public.profiles where id = k.eltern_id),
               'angefragt_am', k.angefragt_am,
               'geburtsdatum', k.geburtsdatum,
               'pruefung', case when k.status = 'alter_pruefen' then (
                 select jsonb_build_object('seit', a.seit, 'begruendung', a.begruendung,
                                           'antwort', a.antwort, 'antwort_am', a.antwort_am,
                                           'geprueft', a.geprueft_text, 'geprueft_am', a.geprueft_am)
                   from public.alter_pruefungen a
                  where a.user_id = k.user_id and a.ergebnis is null) end
             )
        from public.konto_alter k
        left join public.altersgrenzen g on g.land = k.land
       where k.user_id = auth.uid()
    ), jsonb_build_object('stand', 'frei'))
  end;
$function$;

alter table public.reports drop constraint if exists reports_kategorie_check;
alter table public.reports add constraint reports_kategorie_check
  check (kategorie in ('kindesmissbrauch', 'gewalt_drohung', 'hass', 'mobbing', 'sexuell', 'selbstverletzung',
                       'betrug_spam', 'urheberrecht', 'privatsphaere', 'jugendgefaehrdend', 'falschinfo',
                       'sonstiges_recht', 'regelverstoss', 'eigenes_gesicht', 'zu_jung', 'problem'));
alter table public.reports drop constraint if exists reports_massnahme_check;
alter table public.reports add constraint reports_massnahme_check
  check (massnahme is null or massnahme in ('keine', 'entfernen', 'sperren', 'entfernen_sperren', 'warnen', 'alter_pruefen'));

CREATE OR REPLACE FUNCTION public.meldung_vorbelegen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text;
begin
  new.status := 'eingegangen';
  new.massnahme := null; new.begruendung := null; new.grundlage := null; new.sperre_bis := null;
  new.entschieden_von := null; new.entschieden_am := null; new.entfernte_zeile := null;
  if current_setting('allmedia.melden', true) = 'an' then
    return new;
  end if;

  if new.target_type is null or new.target_type not in ('post', 'comment', 'story', 'user', 'message')
     or new.target_id is null then
    raise exception 'Diese Meldung geht nur über inhalt_melden()' using errcode = '22023';
  end if;
  new.reported_by := auth.uid();
  new.gutglaeubig := false;
  new.beleg := jsonb_build_object('weg', 'alt');
  k := substring(coalesce(new.reason, '') from '^\[([a-z_]+)\]');
  -- G15-6 R3: Der neue Grund nur über inhalt_melden() (Leseprüfung,
  -- Medienbeleg, Eingangsbestätigung). Beide Clients nutzen ihn längst.
  if k in ('eigenes_gesicht', 'zu_jung') then
    raise exception 'Diese Meldung geht nur über inhalt_melden()' using errcode = '22023';
  end if;
  new.kategorie := case when k in ('kindesmissbrauch', 'gewalt_drohung', 'hass', 'mobbing', 'sexuell',
      'selbstverletzung', 'betrug_spam', 'urheberrecht', 'privatsphaere', 'jugendgefaehrdend',
      'falschinfo', 'sonstiges_recht', 'regelverstoss') then k else 'regelverstoss' end;
  new.ziel_profil := case new.target_type
    when 'post' then (select user_id from public.posts where id = new.target_id)
    when 'comment' then (select user_id from public.comments where id = new.target_id)
    when 'story' then (select user_id from public.stories where id = new.target_id)
    when 'user' then (select id from public.profiles where id = new.target_id)
    when 'message' then (select sender_id from public.messages
                          where id = new.target_id and public.is_chat_member(chat_id))
    end;
  -- Keine Selbstmeldung, wie in inhalt_melden() (Codex-Fund F8, 31.10.2026):
  -- Sonst erführe man als Meldender die Begründung einer Entscheidung über
  -- sich selbst, auch wenn sie den Betroffenen gegenüber zurückgestellt ist.
  if new.ziel_profil is not null and new.ziel_profil = auth.uid() then
    raise exception 'Eigene Inhalte kannst du nicht melden' using errcode = '22023';
  end if;
  -- Dieselbe Meldung noch einmal: still übergehen, der alte Client sagt trotzdem „Danke".
  if exists (select 1 from public.reports where reported_by = new.reported_by and status = 'eingegangen'
              and target_type = new.target_type and target_id = new.target_id and kategorie = new.kategorie) then
    return null;
  end if;
  -- Bremse wie in inhalt_melden().
  if (select count(*) from public.reports
       where reported_by = new.reported_by and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Zu viele Meldungen in kurzer Zeit' using errcode = '54000';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.inhalt_melden(p_art text, p_ziel uuid, p_kategorie text, p_begruendung text, p_gutglaeubig boolean DEFAULT false, p_beleg jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ich      uuid := auth.uid();
  eigner   uuid;
  beleg    jsonb := '{}'::jsonb;
  zeile    jsonb;
  neu      public.reports%rowtype;
  begr     text := btrim(coalesce(p_begruendung, ''));
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  if p_art is null or p_art not in ('post', 'comment', 'story', 'user', 'message', 'community',
                                     'kanal_nachricht', 'problem') then
    return jsonb_build_object('ok', false, 'grund', 'art');
  end if;
  if p_art = 'problem' then
    p_kategorie := 'problem';
  elsif p_kategorie is null or p_kategorie not in ('kindesmissbrauch', 'gewalt_drohung', 'hass', 'mobbing',
        'sexuell', 'selbstverletzung', 'betrug_spam', 'urheberrecht', 'privatsphaere',
        'jugendgefaehrdend', 'falschinfo', 'sonstiges_recht', 'regelverstoss',
        'eigenes_gesicht', 'zu_jung') then
    return jsonb_build_object('ok', false, 'grund', 'kategorie');
  end if;
  -- A12: Das Alter betrifft die Person, also nur das Profil.
  if p_kategorie = 'zu_jung' and p_art <> 'user' then
    return jsonb_build_object('ok', false, 'grund', 'kategorie');
  end if;
  -- Art. 16 Abs. 2 a/d DSA: hinreichend begründet und in gutem Glauben.
  -- Bei Kindesmissbrauch reicht die Kategorie — niemand soll das Material
  -- beschreiben müssen.
  if p_kategorie <> 'kindesmissbrauch' and length(begr) < 10 then
    return jsonb_build_object('ok', false, 'grund', 'begruendung');
  end if;
  if p_art <> 'problem' and not coalesce(p_gutglaeubig, false) then
    return jsonb_build_object('ok', false, 'grund', 'gutglaeubig');
  end if;
  if p_art <> 'problem' and p_ziel is null then
    return jsonb_build_object('ok', false, 'grund', 'ziel');
  end if;
  -- Bremse: zwanzig Meldungen je Stunde reichen jedem Menschen.
  if (select count(*) from public.reports
       where reported_by = ich and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'grund', 'zu_viele');
  end if;
  -- Dasselbe Ziel mit derselben Kategorie noch offen gemeldet: dieselbe
  -- Meldung zurückgeben, keine zweite Zeile (Gate 2, Fund 9). Eine andere
  -- Kategorie (z. B. erst Hass, dann Kindesmissbrauch) ist eine neue Meldung.
  if p_art <> 'problem' then
    select id into neu.id from public.reports
     where reported_by = ich and status = 'eingegangen' and target_type = p_art and target_id = p_ziel
       and kategorie = p_kategorie
     limit 1;
    if neu.id is not null then
      return jsonb_build_object('ok', true, 'id', neu.id, 'schon', true);
    end if;
  end if;

  -- Ziel nachschlagen, Beleg sichern. Wer etwas nicht sehen kann, kann es
  -- auch nicht melden (gleiche Antwort wie „gibt es nicht").
  if p_art = 'post' then
    select user_id, jsonb_build_object('beschreibung', description, 'titel', title, 'medien', media_url,
                                       'art', kind, 'erstellt', created_at)
      into eigner, beleg from public.posts where id = p_ziel and public.beitrag_sichtbar(user_id, demo)
       -- G15-6 R1/B1: dieselbe Leseregel wie posts (privates Profil, Blockieren, geplant, ausgeblendet).
       and public.beitrag_lesbar(id);
  elsif p_art = 'comment' then
    select c.user_id, jsonb_build_object('text', c.text, 'beitrag', c.post_id, 'erstellt', c.created_at)
      into eigner, beleg from public.comments c join public.posts p on p.id = c.post_id
     where c.id = p_ziel and public.beitrag_sichtbar(p.user_id, p.demo) and public.beitrag_lesbar(p.id)
       -- G15-6 R2/B3: wie die Regel nicht_ausgeblendet auf comments.
       and c.moderiert_am is null
       and (c.reply_to is null or not intern.kommentar_ausgeblendet(c.reply_to));
  elsif p_art = 'story' then
    -- Dieselbe Bedingung wie die Leseregel „Aktuelle Storys lesen" (Schema 68), Gate 2, Fund 15.
    select user_id, jsonb_build_object('medien', media_url, 'text', caption, 'erstellt', created_at)
      into eigner, beleg from public.stories s
     where s.id = p_ziel
       and ((s.expires_at > now()
             and public.sichtbar_fuer(s.user_id, 'story', ich)
             and (s.in_videos or (s.in_messenger and public.ist_messenger_kontakt(s.user_id, ich))
                  or public.ist_story_markiert(s.id, ich)))
            -- G15-6 R3: wie die Regel stories_im_highlight — abgelaufene
            -- Story, die im Highlight ihres Kontos weiter sichtbar ist.
            or (public.sichtbar_fuer(s.user_id, 'story', ich)
                and (s.in_videos or (s.in_messenger and public.ist_messenger_kontakt(s.user_id, ich)))
                and exists (select 1 from public.sammlung_inhalte si
                              join public.sammlungen sa on sa.id = si.sammlung_id
                             where si.story_id = s.id and sa.art = 'highlight' and sa.user_id = s.user_id)))
       -- G15-6 R2/B2: wie die Regel privat_nur_follower auf stories.
       and (intern.profil_inhalt_sichtbar(s.user_id)
            or (s.in_messenger and intern.ist_messenger_kontakt(s.user_id, ich))
            or intern.ist_story_markiert(s.id, ich));
  elsif p_art = 'user' then
    -- Wartende Kinderkonten sind für niemanden da (Schema 52/101).
    select id, jsonb_build_object('name', name, 'handle', handle, 'info', about)
      into eigner, beleg from public.profiles where id = p_ziel and public.konto_stand(id) = 'frei';
  elsif p_art = 'community' then
    select created_by, jsonb_build_object('name', name, 'thema', topic, 'bio', bio, 'link', link)
      into eigner, beleg from public.communities where id = p_ziel and public.community_sichtbar(id);
  elsif p_art = 'kanal_nachricht' then
    select sender_id, jsonb_build_object('text', text, 'medien', media_url, 'datei', file_name,
                                         'kanal', channel_id, 'erstellt', created_at)
      into eigner, beleg from public.community_channel_messages
     where id = p_ziel and public.kanal_sichtbar(channel_id)
       -- G15-6 R2/B3: wie nachrichtenfrist_lesen und nicht_ausgeblendet.
       and (selbstloeschung_am is null or selbstloeschung_am > now())
       and not intern.kanal_ausgeblendet(channel_id);
  elsif p_art = 'message' then
    -- Nur Beteiligte. Gespeichert wird, was der Server ohnehin hat (Chiffre,
    -- Medienadresse), dazu der Klartext, den der Meldende freigibt, und bei
    -- E2E der Schlüssel GENAU DIESER Nachricht (p_beleg.sitzung).
    select sender_id, jsonb_build_object('chat', chat_id, 'medien', media_url, 'datei', file_name,
                                         'krypto', krypto, 'chiffre', chiffre, 'nonce', krypto_nonce,
                                         'klartext_server', case when krypto is null or krypto = 0 then text end,
                                         'erstellt', created_at)
      into eigner, beleg from public.messages m
     where m.id = p_ziel and m.deleted_at is null and public.is_chat_member(m.chat_id)
       -- G15-6 R2/B3: wie nachrichtenfrist_lesen (Schema 163).
       and (m.selbstloeschung_am is null or m.selbstloeschung_am > now());
    if found then
      -- Der Sitzungsschlüssel ist 32 Byte, Base64 genau 44 Zeichen — alles
      -- andere ist kein Schlüssel (Gate 2, Fund 29).
      beleg := beleg || jsonb_build_object(
        'klartext_gemeldet', left(coalesce(p_beleg ->> 'text', ''), 5000),
        'sitzung', case when coalesce(p_beleg ->> 'sitzung', '') ~ '^[A-Za-z0-9+/]{43}=$'
                        then p_beleg ->> 'sitzung' end);
    end if;
  end if;

  -- select … into setzt beleg auf NULL, wenn es das Ziel nicht gibt.
  if p_art <> 'problem' and (beleg is null or beleg = '{}'::jsonb) then
    return jsonb_build_object('ok', false, 'grund', 'ziel');
  end if;
  if eigner = ich then
    return jsonb_build_object('ok', false, 'grund', 'selbst');
  end if;

  beleg := coalesce(beleg, '{}'::jsonb);
  -- Nur auf diesem Weg darf der Auslöser Beleg und Kategorie stehen lassen.
  perform set_config('allmedia.melden', 'an', true);
  insert into public.reports (reported_by, target_type, target_id, reason, kategorie, ziel_profil,
                              beleg, gutglaeubig)
  values (ich, p_art, p_ziel, left(begr, 4000), p_kategorie, eigner, beleg, coalesce(p_gutglaeubig, false))
  returning * into neu;
  perform set_config('allmedia.melden', '', true);

  -- Art. 16 Abs. 4 DSA: Eingangsbestätigung.
  perform public.rechtsmitteilung(ich,
    case when p_art = 'problem'
         then 'Danke, deine Nachricht ist angekommen. Wir melden uns, sobald wir sie bearbeitet haben.'
         else 'Danke, deine Meldung ist angekommen. Wir prüfen sie und sagen dir, was wir entschieden haben.' end,
    neu.id);

  return jsonb_build_object('ok', true, 'id', neu.id);
end $function$;

CREATE OR REPLACE FUNCTION public.massnahme_text(p_massnahme text, p_bis timestamp with time zone)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case p_massnahme
    when 'keine' then 'Wir haben nichts entfernt und nichts gesperrt'
    when 'warnen' then 'Du bekommst eine Verwarnung; bei weiteren Verstößen kann dein Konto gesperrt werden'
    when 'alter_pruefen' then 'Dein Konto ruht, bis dein Alter geklärt ist'
    when 'entfernen' then 'Der Inhalt wurde entfernt'
    when 'sperren' then 'Das Konto wurde gesperrt' || coalesce(' bis ' || to_char(p_bis at time zone 'Europe/Berlin', 'DD.MM.YYYY'), ' ohne Enddatum')
    when 'entfernen_sperren' then 'Der Inhalt wurde entfernt und das Konto gesperrt'
         || coalesce(' bis ' || to_char(p_bis at time zone 'Europe/Berlin', 'DD.MM.YYYY'), ' ohne Enddatum')
    else '' end;
$function$;

CREATE OR REPLACE FUNCTION public.massnahme_text_meldend(p_massnahme text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case p_massnahme
    when 'keine' then 'Wir haben nichts entfernt und nichts gesperrt'
    when 'warnen' then 'Die Person wurde verwarnt'
    when 'alter_pruefen' then 'Wir prüfen das Alter der Person; bis dahin ruht das Konto'
    when 'entfernen' then 'Der Inhalt wurde entfernt'
    when 'sperren' then 'Das Konto wurde gesperrt'
    when 'entfernen_sperren' then 'Der Inhalt wurde entfernt und das Konto gesperrt'
    else '' end;
$function$;

CREATE OR REPLACE FUNCTION public.meldung_entscheiden(p_id uuid, p_massnahme text, p_begruendung text, p_grundlage text, p_sperre_tage integer DEFAULT NULL::integer, p_bestaetigt text DEFAULT NULL::text, p_zurueckstellen boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ich   uuid := auth.uid();
  r     public.reports%rowtype;
  zeile jsonb;
  bis   timestamptz;
  begr  text := btrim(coalesce(p_begruendung, ''));
  anlass text;
  text_betroffen text;
  sperrt boolean := p_massnahme in ('sperren', 'entfernen_sperren');
  rechtsbehelf constant text :=
    ' Du kannst innerhalb von sechs Monaten in der App widersprechen (Einstellungen → Kontostatus). '
    || 'Außerdem kannst du dich an eine zertifizierte außergerichtliche Streitbeilegungsstelle '
    || 'oder an ein Gericht wenden. Diese Entscheidung hat ein Mensch getroffen, nicht ein Automat.';
begin
  if not public.ist_moderator() then
    raise exception 'nicht erlaubt' using errcode = '42501';
  end if;
  select * into r from public.reports where id = p_id for update;
  if r.id is null then return jsonb_build_object('ok', false, 'grund', 'meldung'); end if;
  if r.status <> 'eingegangen' then return jsonb_build_object('ok', false, 'grund', 'schon_entschieden'); end if;
  if r.ziel_profil = ich or r.reported_by = ich then
    return jsonb_build_object('ok', false, 'grund', 'befangen');
  end if;
  if p_massnahme is null or p_massnahme not in ('keine', 'entfernen', 'sperren', 'entfernen_sperren', 'warnen', 'alter_pruefen') then
    return jsonb_build_object('ok', false, 'grund', 'massnahme');
  end if;
  if r.target_type = 'problem' then
    update public.reports set status = 'erledigt', massnahme = 'keine', begruendung = nullif(begr, ''),
           entschieden_von = ich, entschieden_am = now() where id = p_id;
    insert into public.moderation_protokoll (wer, was, meldung_id) values (ich, 'problem_erledigt', p_id);
    perform public.rechtsmitteilung(r.reported_by,
      coalesce('Zu deiner Nachricht: ' || nullif(begr, ''), 'Deine Nachricht ist bearbeitet.'), p_id);
    return jsonb_build_object('ok', true);
  end if;
  -- Art. 17 Abs. 3: Tatsachen und Grundlage gehören in jede Begründung.
  if length(begr) < 20 then return jsonb_build_object('ok', false, 'grund', 'begruendung'); end if;
  if p_massnahme <> 'keine' and (p_grundlage is null or p_grundlage not in ('gesetz', 'regeln')) then
    return jsonb_build_object('ok', false, 'grund', 'grundlage');
  end if;
  -- Art. 17 Abs. 3 d: bei Rechtsverstoß die Vorschrift nennen.
  if p_massnahme <> 'keine' and p_grundlage = 'gesetz' and begr !~ '(§|Art\.)' then
    return jsonb_build_object('ok', false, 'grund', 'norm');
  end if;
  if (sperrt or p_massnahme = 'alter_pruefen') and r.ziel_profil is null then
    return jsonb_build_object('ok', false, 'grund', 'kein_konto');
  end if;
  -- Kindesmissbrauch: Inhalt sofort weg ja, Konto erst nach Bestätigung (Fund 5).
  if r.kategorie = 'kindesmissbrauch' and p_massnahme <> 'keine' and p_grundlage <> 'gesetz' then
    return jsonb_build_object('ok', false, 'grund', 'grundlage');
  end if;
  if r.kategorie = 'kindesmissbrauch' and sperrt and length(btrim(coalesce(p_bestaetigt, ''))) < 10 then
    return jsonb_build_object('ok', false, 'grund', 'bestaetigung');
  end if;
  -- Ohne Enddatum nur in schweren Fällen; sonst befristet (BGH III ZR 179/20, DSA Art. 23; Fund 19).
  if sperrt and coalesce(p_sperre_tage, 0) <= 0 and r.kategorie not in ('kindesmissbrauch', 'gewalt_drohung') then
    return jsonb_build_object('ok', false, 'grund', 'sperre_dauer');
  end if;
  if p_massnahme in ('entfernen', 'entfernen_sperren') and r.target_type = 'user' then
    return jsonb_build_object('ok', false, 'grund', 'massnahme');
  end if;
  if coalesce(p_zurueckstellen, false)
     and (r.kategorie not in ('kindesmissbrauch', 'gewalt_drohung') or p_massnahme in ('keine', 'alter_pruefen')) then
    return jsonb_build_object('ok', false, 'grund', 'zurueckstellen');
  end if;
  if p_sperre_tage is not null and p_sperre_tage > 0 then
    bis := now() + make_interval(days => least(p_sperre_tage, 3650));
  end if;

  -- Entfernen: vollständige Zeile sichern, dann löschen bzw. leeren. Ist der
  -- Inhalt schon weg (frühere Entscheidung, selbst gelöscht), wird nichts
  -- behauptet (Fund 9).
  if p_massnahme in ('entfernen', 'entfernen_sperren') then
    -- Beitrag und Kommentar: ausblenden statt löschen (Codex-Fund F11).
    if r.target_type = 'post' then
      select to_jsonb(x) into zeile from public.posts x where id = r.target_id and moderiert_am is null;
      update public.posts set moderiert_am = now() where id = r.target_id and moderiert_am is null;
    elsif r.target_type = 'comment' then
      select to_jsonb(x) into zeile from public.comments x where id = r.target_id and moderiert_am is null;
      update public.comments set moderiert_am = now() where id = r.target_id and moderiert_am is null;
    elsif r.target_type = 'story' then
      select to_jsonb(x) into zeile from public.stories x where id = r.target_id;
      delete from public.stories where id = r.target_id;
    elsif r.target_type = 'kanal_nachricht' then
      select to_jsonb(x) into zeile from public.community_channel_messages x where id = r.target_id;
      delete from public.community_channel_messages where id = r.target_id;
    elsif r.target_type = 'community' then
      select to_jsonb(x) into zeile from public.communities x where id = r.target_id and moderiert_am is null;
      update public.communities set moderiert_am = now() where id = r.target_id;
    elsif r.target_type = 'message' then
      select to_jsonb(x) into zeile from public.messages x where id = r.target_id and deleted_at is null;
      update public.messages
         set deleted_at = now(), text = '',
             -- Gültiger unverschlüsselter Leerzustand (Codex-Fund F7): krypto = 1
             -- ohne Chiffre verletzt messages_krypto_stimmig (Schema 31) und
             -- rollte die ganze Entscheidung samt Sperre zurück.
             krypto = 0, chiffre = null, krypto_nonce = null, absender_schluessel = null,
             media_url = null, media_type = null, file_name = null, file_size = null,
             moderiert_am = now()
       where id = r.target_id;
    end if;
    if zeile is null then
      return jsonb_build_object('ok', false, 'grund', 'ziel_weg');
    end if;
  end if;

  -- Der Gesperrte liest seine Sperre (Schema 11, „Eigene Banne lesen“).
  -- Bei zurückgestellter Begründung steht dort darum nur ein neutraler Satz;
  -- begruendung_nachsenden() trägt die Begründung nach (Codex-Fund F3).
  if sperrt then
    insert into public.profile_bans (user_id, bereich, grund, ausloeser, bis_at)
    values (r.ziel_profil, 'alles',
            case when coalesce(p_zurueckstellen, false) then public.sperrgrund_zurueckgestellt()
                 else left(begr, 500) end,
            'meldung:' || p_id::text, bis);
  end if;

  -- A12: Konto ruht. Ein schon laufender Vorgang behält seinen Ausgangsstand.
  if p_massnahme = 'alter_pruefen' then
    insert into public.konto_alter (user_id, land, mindestalter, status)
    select r.ziel_profil, g.land, g.mindestalter, 'frei'
      from public.altersgrenze_fuer((select phone from public.profiles where id = r.ziel_profil)) g
    on conflict (user_id) do nothing;
    -- Erst die Zeile sperren; pausiert wird nur zusammen mit einem offenen Vorgang (Codex 2.1).
    perform 1 from public.konto_alter where user_id = r.ziel_profil for update;
    insert into public.alter_pruefungen (user_id, meldung_id, vorher, begruendung, pausiert_von)
    select k.user_id, p_id, k.status, begr, ich from public.konto_alter k
     where k.user_id = r.ziel_profil and k.status <> 'alter_pruefen';
    if found then
      update public.konto_alter set status = 'alter_pruefen' where user_id = r.ziel_profil;
    end if;
  end if;

  update public.reports
     set status = 'entschieden', massnahme = p_massnahme, begruendung = begr, grundlage = p_grundlage,
         sperre_bis = bis, entschieden_von = ich, entschieden_am = now(), entfernte_zeile = zeile
   where id = p_id;
  insert into public.moderation_protokoll (wer, was, meldung_id, daten)
  values (ich, 'entschieden', p_id, jsonb_build_object('massnahme', p_massnahme, 'grundlage', p_grundlage,
                                                       'bis', bis, 'bestaetigt', nullif(btrim(coalesce(p_bestaetigt, '')), ''),
                                                       'zurueckgestellt', coalesce(p_zurueckstellen, false)));

  -- Art. 16 Abs. 5: Meldenden informieren — aus seiner Sicht, mit allen Rechtsbehelfen (Fund 10, 12).
  -- Ist der Meldende selbst betroffen (Altbestand vor F8), gilt für ihn die
  -- Zurückstellung: keine Mitteilung jetzt, begruendung_nachsenden() schickt
  -- sie ihm als Betroffenem (Codex-Fund F8).
  if not (coalesce(p_zurueckstellen, false) and r.reported_by is not distinct from r.ziel_profil) then
  perform public.rechtsmitteilung(r.reported_by,
    'Wir haben deine Meldung geprüft. ' || public.massnahme_text_meldend(p_massnahme) || '. '
    || 'Begründung: ' || begr
    || ' Du kannst innerhalb von sechs Monaten widersprechen (Einstellungen → Meine Meldungen). '
    || 'Außerdem kannst du dich an eine zertifizierte außergerichtliche Streitbeilegungsstelle '
    || 'oder an ein Gericht wenden.', p_id);
  end if;
  -- Art. 17: Betroffenen informieren (nur, wenn etwas passiert ist) — mit
  -- Anlass und Fundstelle (Abs. 3 b, Abs. 4; Fund 11). Bei Kindesmissbrauch
  -- kein Auszug und kein Wort über Behörden (Fund 17).
  anlass := 'Anlass war eine Meldung zu ' || case r.target_type
      when 'post' then 'deinem Beitrag' when 'comment' then 'deinem Kommentar'
      when 'story' then 'deiner Story' when 'user' then 'deinem Profil'
      when 'message' then 'deiner Nachricht' when 'community' then 'deiner Community'
      when 'kanal_nachricht' then 'deiner Nachricht in einem Unterthema' else 'deinem Inhalt' end
    || case when r.target_type = 'user' then ''
            else ' vom ' || to_char(coalesce((coalesce(zeile, r.beleg) ->> 'created_at')::timestamptz,
                                             (r.beleg ->> 'erstellt')::timestamptz, r.created_at)
                                    at time zone 'Europe/Berlin', 'DD.MM.YYYY') end
    || case when r.kategorie = 'kindesmissbrauch' then ''
            else coalesce(': „' || left(nullif(btrim(coalesce(coalesce(zeile, r.beleg) ->> 'title', '')
                   || ' ' || coalesce(coalesce(zeile, r.beleg) ->> 'description',
                                      coalesce(zeile, r.beleg) ->> 'beschreibung',
                                      coalesce(zeile, r.beleg) ->> 'text',
                                      coalesce(zeile, r.beleg) ->> 'caption',
                                      coalesce(zeile, r.beleg) ->> 'name', '')), ''), 80) || '“', '') end
    || '.';
  if p_massnahme <> 'keine' then
    text_betroffen := public.massnahme_text(p_massnahme, bis) || '. ' || anlass || ' '
      || case when p_massnahme = 'alter_pruefen' then 'Grund: Mindestalter nach den Nutzungsbedingungen' else 'Grund: ' || case p_grundlage when 'gesetz' then 'Verstoß gegen geltendes Recht'
                                      else 'Verstoß gegen die Community-Richtlinien' end end
      || '. Begründung: ' || begr || '.' || rechtsbehelf
      || case when r.kategorie = 'selbstverletzung' then ' ' || public.hilfe_text() else '' end;
    if coalesce(p_zurueckstellen, false) then
      update public.reports set mitteilung_zurueck = text_betroffen where id = p_id;
    else
      perform public.rechtsmitteilung(r.ziel_profil, text_betroffen, p_id);
    end if;
  elsif r.kategorie = 'selbstverletzung' then
    perform public.rechtsmitteilung(r.ziel_profil, public.hilfe_text(), p_id);
  end if;
  return jsonb_build_object('ok', true);
end $function$;

-- ---------------------------------------------------------------------
-- 3. A12: Der Weg heraus
-- ---------------------------------------------------------------------
-- Stellungnahme des ruhenden Kontos. Das ist zugleich sein Widerspruch: Die
-- übrigen Widerspruchswege setzen ein freigegebenes Konto voraus.
create or replace function public.alter_pruefung_aeussern(p_text text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  ich uuid := auth.uid();
  t   text := btrim(coalesce(p_text, ''));
begin
  if ich is null or not intern.sitzung_gueltig() then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  if length(t) < 10 then
    return jsonb_build_object('ok', false, 'meldung', 'Bitte schreib in mindestens 10 Zeichen, warum dein Alter stimmt.');
  end if;
  update public.alter_pruefungen
     set antwort = left(t, 2000), antwort_am = now(), geprueft_text = null, geprueft_am = null
   where user_id = ich and ergebnis is null
     and (antwort is null or geprueft_am is not null);
  if not found then
    return jsonb_build_object('ok', false, 'meldung', 'Deine Stellungnahme liegt uns schon vor. Wir prüfen sie.');
  end if;
  return jsonb_build_object('ok', true);
end $function$;

-- Kontostatus (aus Schema 102): Eine abgeschlossene Altersprüfung steht als erledigt da.
create or replace function public.mich_betreffende_entscheidungen()
returns table (id uuid, art text, kategorie text, massnahme text, begruendung text, grundlage text,
               sperre_bis timestamptz, entschieden timestamptz, widerspruch_bis timestamptz,
               beschwerde_status text)
language sql stable security definer set search_path = public as $$
  select r.id, r.target_type, r.kategorie, r.massnahme,
         case when r.massnahme = 'alter_pruefen' and exists (
                select 1 from public.alter_pruefungen a
                 where a.user_id = auth.uid() and a.ergebnis = 'bestaetigt' and a.erledigt_am >= r.entschieden_am)
              then 'Erledigt, dein Alter ist bestätigt. Damals: ' else '' end || r.begruendung,
         r.grundlage, r.sperre_bis, r.entschieden_am, r.entschieden_am + interval '6 months',
         (select b.status from public.beschwerden b where b.meldung_id = r.id and b.von = auth.uid())
    from public.reports r
   where r.ziel_profil = auth.uid()
     and r.status = 'entschieden'
     and r.massnahme is not null and r.massnahme <> 'keine'
     and r.mitteilung_zurueck is null
   order by r.entschieden_am desc
   limit 200;
$$;
revoke execute on function public.mich_betreffende_entscheidungen() from public, anon;
grant execute on function public.mich_betreffende_entscheidungen() to authenticated;

-- Ein jüngeres Datum darf man selbst angeben: Dann entscheidet ein Elternteil.
-- Ein älteres oder ein Datum über der Grenze öffnet das Konto NIE von selbst.
create or replace function public.alter_pruefung_datum(p_datum date, p_eltern text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  ich    uuid := auth.uid();
  k      public.konto_alter;
  grenze public.altersgrenzen;
  unten  public.altersgrenzen;
  jahre  int := public.alter_in_jahren(p_datum);
  eltern uuid;
begin
  if ich is null or not intern.sitzung_gueltig() then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  select * into k from public.konto_alter where user_id = ich for update;
  if k.user_id is null or k.status <> 'alter_pruefen' then
    return jsonb_build_object('ok', false, 'meldung', 'Dein Alter wird gerade nicht geprüft.');
  end if;
  if jahre is null or jahre < 0 or jahre > 120 then
    return jsonb_build_object('ok', false, 'meldung', 'Bitte das Geburtsdatum prüfen.');
  end if;
  select * into grenze from public.altersgrenze_fuer((select phone from public.profiles where id = ich));
  -- Die strengere der beiden Grenzen: Ein Wechsel der Vorwahl hilft nicht.
  if jahre >= greatest(grenze.mindestalter, k.mindestalter) or (k.geburtsdatum is not null and p_datum < k.geburtsdatum) then
    return jsonb_build_object('ok', false, 'meldung',
      'Damit können wir das Konto nicht von selbst öffnen. Schreib uns stattdessen, warum dein Alter stimmt.');
  end if;
  -- Auch die absolute Untergrenze überlebt einen Wechsel der Vorwahl.
  select * into unten from public.altersgrenzen
   where land in (grenze.land, k.land) and untergrenze is not null order by untergrenze desc limit 1;
  if jahre < unten.untergrenze then
    return jsonb_build_object('ok', false, 'meldung',
      format('In %s ist All Media erst ab %s Jahren erlaubt. Dein Konto bleibt gesperrt.', unten.name, unten.untergrenze));
  end if;
  eltern := public.profil_zu_nummer(p_eltern);
  if not public.eltern_geeignet(eltern, ich) then eltern := null; end if;

  update public.konto_alter
     set geburtsdatum = p_datum, mindestalter = greatest(grenze.mindestalter, k.mindestalter),
         -- Das Land mit der Untergrenze bleibt stehen, sonst ginge sie beim nächsten Mal verloren.
         land = coalesce(unten.land, case when grenze.mindestalter >= k.mindestalter then grenze.land else k.land end),
         status = 'wartet', eltern_id = eltern, entschieden_am = null,
         angefragt_am = case when eltern is not null then now() end
   where user_id = ich;
  update public.alter_pruefungen set ergebnis = 'zu_jung', erledigt_am = now()
   where user_id = ich and ergebnis is null;
  insert into public.moderation_protokoll (wer, was, meldung_id, daten)
  select ich, 'alter_selbst_berichtigt', a.meldung_id, jsonb_build_object('pruefung', a.id)
    from public.alter_pruefungen a where a.user_id = ich order by a.erledigt_am desc nulls last limit 1;
  return jsonb_build_object('ok', true, 'stand', public.konto_stand(ich));
end $function$;

create or replace function public.alter_pruefungen_liste()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.ist_moderator() then
    raise exception 'nicht erlaubt' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', a.id, 'name', p.name, 'handle', p.handle, 'erstellt', a.seit,
            'begruendung', a.begruendung, 'antwort', a.antwort, 'antwort_am', a.antwort_am,
            'geprueft', a.geprueft_text,
            'alter_angegeben', public.alter_in_jahren(k.geburtsdatum),
            'mindestalter', k.mindestalter,
            'entschieden_von_mir', coalesce(a.pausiert_von, r.entschieden_von) is not distinct from auth.uid())
            order by (a.antwort is not null and a.geprueft_am is null) desc, a.seit), '[]'::jsonb)
            from public.alter_pruefungen a
            join public.konto_alter k on k.user_id = a.user_id
            join public.profiles p on p.id = a.user_id
            left join public.reports r on r.id = a.meldung_id
           where a.ergebnis is null and a.user_id <> auth.uid());
end $function$;

-- 'bestaetigt': Alter glaubhaft, das Konto bekommt seinen alten Stand zurück.
-- 'bleibt': Stellungnahme reicht nicht; das muss eine zweite Person sagen
-- (wie beim Widerspruch, Schema 102, Fund 13).
create or replace function public.alter_pruefung_entscheiden(p_id uuid, p_ergebnis text, p_begruendung text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  ich  uuid := auth.uid();
  a    public.alter_pruefungen;
  begr text := btrim(coalesce(p_begruendung, ''));
begin
  if not public.ist_moderator() then
    raise exception 'nicht erlaubt' using errcode = '42501';
  end if;
  if p_ergebnis is null or p_ergebnis not in ('bestaetigt', 'bleibt') then
    return jsonb_build_object('ok', false, 'grund', 'ergebnis');
  end if;
  if length(begr) < 20 then return jsonb_build_object('ok', false, 'grund', 'begruendung'); end if;
  select * into a from public.alter_pruefungen where id = p_id for update;
  if a.id is null or a.ergebnis is not null then
    return jsonb_build_object('ok', false, 'grund', 'schon_entschieden');
  end if;
  if a.user_id = ich or exists (select 1 from public.reports where id = a.meldung_id and reported_by = ich) then
    return jsonb_build_object('ok', false, 'grund', 'befangen');
  end if;
  if p_ergebnis = 'bleibt' then
    if a.antwort is null or a.geprueft_am is not null then
      return jsonb_build_object('ok', false, 'grund', 'ohne_stellungnahme');
    end if;
    if coalesce(a.pausiert_von, (select entschieden_von from public.reports where id = a.meldung_id)) = ich then
      return jsonb_build_object('ok', false, 'grund', 'zweitpruefung');
    end if;
    update public.alter_pruefungen set geprueft_text = left(begr, 2000), geprueft_am = now() where id = a.id;
  else
    update public.alter_pruefungen
       set ergebnis = 'bestaetigt', geprueft_text = left(begr, 2000), geprueft_am = now(), erledigt_am = now()
     where id = a.id;
    update public.konto_alter set status = a.vorher where user_id = a.user_id and status = 'alter_pruefen';
    perform public.rechtsmitteilung(a.user_id,
      case when public.konto_stand(a.user_id) = 'frei' then 'Dein Alter ist geklärt, dein Konto ist wieder offen.'
           else 'Dein Alter ist geklärt. Dein Konto braucht noch einen Schritt, die App zeigt ihn dir an.' end
      || ' Mehr dazu unter Kontostatus. Begründung: ' || begr, a.meldung_id);
  end if;
  insert into public.moderation_protokoll (wer, was, meldung_id, daten)
  values (ich, 'alter_' || p_ergebnis, a.meldung_id, jsonb_build_object('pruefung', a.id, 'begruendung', left(begr, 2000)));
  return jsonb_build_object('ok', true);
end $function$;

revoke execute on function public.alter_pruefung_aeussern(text) from public, anon;
revoke execute on function public.alter_pruefung_datum(date, text) from public, anon;
revoke execute on function public.alter_pruefungen_liste() from public, anon;
revoke execute on function public.alter_pruefung_entscheiden(uuid, text, text) from public, anon;
grant execute on function public.alter_pruefung_aeussern(text) to authenticated;
grant execute on function public.alter_pruefung_datum(date, text) to authenticated;
grant execute on function public.alter_pruefungen_liste() to authenticated;
grant execute on function public.alter_pruefung_entscheiden(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. A5.2: Nur nachweislich Volljährige stimmen zu
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.eltern_geeignet(p_eltern uuid, p_kind uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_eltern is not null
     and p_eltern <> p_kind
     and exists (select 1 from public.profiles where id = p_eltern)
     and public.konto_stand(p_eltern) = 'frei'
     and coalesce((
           select public.alter_in_jahren(k.geburtsdatum) >= 18
             from public.konto_alter k
            where k.user_id = p_eltern and k.geburtsdatum is not null
         ), false);
$function$;

CREATE OR REPLACE FUNCTION public.einwilligungen_offen()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', k.user_id,
           'handle', p.handle,
           'name', p.name,
           'telefon', p.phone,
           'alter', public.alter_in_jahren(k.geburtsdatum),
           'land', g.name,
           'mindestalter', k.mindestalter,
           'angefragt_am', k.angefragt_am
         ) order by k.angefragt_am), '[]'::jsonb)
    from public.konto_alter k
    join public.profiles p on p.id = k.user_id
    left join public.altersgrenzen g on g.land = k.land
   where k.eltern_id = auth.uid()
     and public.konto_stand(k.user_id) = 'wartet'
     and public.konto_freigegeben()
     -- A5.2: Wer selbst unter 18 ist, kann nicht zustimmen und bekommt das Blatt
     -- nicht mehr; ohne Datum bleibt es, dort wird das Datum eingetragen.
     and coalesce((select public.alter_in_jahren(e.geburtsdatum) >= 18
                     from public.konto_alter e
                    where e.user_id = auth.uid() and e.geburtsdatum is not null), true);
$function$;

CREATE OR REPLACE FUNCTION public.bildschirmzeit_eltern_von(p_kind uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select k.eltern_id
    from public.konto_alter k
   where k.user_id = p_kind
     and k.eltern_id is not null
     and k.status = 'frei'
     and k.geburtsdatum is not null
     and public.alter_in_jahren(k.geburtsdatum) < k.mindestalter
     -- Bestehende Freigabe: ein Elternkonto von früher ohne Datum behält die
     -- Bildschirmzeit. Neu zustimmen kann es erst mit Datum (eltern_geeignet).
     and k.eltern_id <> p_kind
     and public.konto_stand(k.eltern_id) = 'frei'
     and not public.ist_minderjaehrig(k.eltern_id);
$function$;

CREATE OR REPLACE FUNCTION public.eltern_anfragen(p_eltern text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ich     uuid := auth.uid();
  stand   text := public.konto_stand(auth.uid());
  eltern  uuid;
  bisher  integer;
  grenze  constant integer  := 40;
  fenster constant interval := interval '1 hour';
begin
  if ich is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  if stand not in ('wartet', 'abgelehnt') then
    return jsonb_build_object('ok', false, 'meldung', 'Dein Konto braucht keine Zustimmung.');
  end if;
  if coalesce(p_eltern, '') ~ '[A-Za-z@]' then
    return jsonb_build_object('ok', false, 'meldung', 'Bitte die Telefonnummer deines Elternteils eingeben, nicht den Benutzernamen.');
  end if;
  if length(public.nummer_vergleichsform(p_eltern)) < 6 then
    return jsonb_build_object('ok', false, 'meldung', 'Die Nummer ist zu kurz.');
  end if;

  -- Derselbe Zähler wie finde_per_nummer (Schema 38).
  delete from public.nummer_suche_takt where nutzer = ich and zeit < now() - fenster;
  select count(*) into bisher from public.nummer_suche_takt where nutzer = ich;
  if bisher >= grenze then
    return jsonb_build_object('ok', false, 'meldung', 'Zu viele Versuche. Bitte versuche es später noch einmal.');
  end if;
  insert into public.nummer_suche_takt (nutzer) values (ich);

  eltern := public.profil_zu_nummer(p_eltern);
  if eltern = ich then
    return jsonb_build_object('ok', false, 'meldung', 'Das ist deine eigene Nummer.');
  end if;
  if eltern is null then
    return jsonb_build_object('ok', false, 'meldung', 'Zu dieser Nummer gibt es bei All Media kein Konto.');
  end if;
  if public.konto_stand(eltern) = 'frei'
     and not exists (select 1 from public.konto_alter where user_id = eltern and geburtsdatum is not null) then
    return jsonb_build_object('ok', false, 'meldung',
      'Dieses Konto kann noch nicht zustimmen. Dein Elternteil muss zuerst unter Einstellungen → Allgemein → „Geburtsdatum“ das eigene Geburtsdatum eintragen.');
  end if;
  if not public.eltern_geeignet(eltern, ich) then
    return jsonb_build_object('ok', false, 'meldung', 'Dieses Konto kann nicht für dich zustimmen.');
  end if;

  update public.konto_alter
     set eltern_id = eltern, status = 'wartet', angefragt_am = now(), entschieden_am = null
   where user_id = ich and status in ('wartet', 'abgelehnt');
  -- Inzwischen pausiert oder freigegeben: nichts überschreiben.
  if not found then
    return jsonb_build_object('ok', false, 'meldung', 'Dein Konto braucht keine Zustimmung.');
  end if;

  return jsonb_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.einwilligung_entscheiden(p_kind uuid, p_zustimmen boolean, p_fassungen jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ich uuid := auth.uid();
  g   record;
  n   int := 0;
begin
  if ich is not null and p_zustimmen and public.konto_freigegeben()
     and not exists (select 1 from public.konto_alter where user_id = ich and geburtsdatum is not null) then
    return jsonb_build_object('ok', false, 'grund', 'eltern_datum',
                              'meldung', 'Trag zuerst dein Geburtsdatum ein: Einstellungen → Allgemein → „Geburtsdatum“.');
  end if;
  -- Ablehnen darf das angefragte Konto auch ohne Datum (die Zeile unten prüft eltern_id).
  if ich is null or not public.konto_freigegeben()
     or (coalesce(p_zustimmen, true) and not public.eltern_geeignet(ich, p_kind)) then
    return jsonb_build_object('ok', false, 'grund', 'kein_kind',
                              'meldung', 'Du kannst für dieses Konto nicht entscheiden.');
  end if;
  if p_zustimmen is null then
    return jsonb_build_object('ok', false, 'grund', 'netz', 'meldung', 'Die Entscheidung ist gerade nicht möglich.');
  end if;

  -- Zustimmen nur zu dem, was gezeigt wurde: jede geltende Fassung muss mit
  -- Version und Prüfsumme genau so im Aufruf stehen.
  if p_zustimmen then
    if p_fassungen is null or jsonb_typeof(p_fassungen) <> 'object' then
      return jsonb_build_object('ok', false, 'grund', 'veraltet');
    end if;
    for g in select distinct on (dokument) * from public.rechtstext_fassungen
              where gilt_ab <= now() order by dokument, version desc loop
      n := n + 1;
      if (p_fassungen -> g.dokument ->> 'version') is distinct from g.version::text
         or (p_fassungen -> g.dokument ->> 'pruefsumme') is distinct from g.pruefsumme then
        return jsonb_build_object('ok', false, 'grund', 'veraltet');
      end if;
    end loop;
    if n = 0 then
      return jsonb_build_object('ok', false, 'grund', 'dokument');
    end if;
  end if;

  update public.konto_alter
     set status = case when p_zustimmen then 'frei' else 'abgelehnt' end,
         entschieden_am = now()
   where user_id = p_kind
     and eltern_id = ich
     and status = 'wartet';
  if not found then
    return jsonb_build_object('ok', false, 'grund', 'nicht_offen', 'meldung', 'Diese Anfrage ist nicht mehr offen.');
  end if;

  if p_zustimmen then
    -- Beleg aus den geprüften Werten: dieselbe Auswahl wie oben, now() ist
    -- in der Transaktion fest, also dieselben Fassungen.
    insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
    select p_kind, g2.dokument, g2.version, g2.pruefsumme, 'eltern', ich, 'eltern'
      from (select distinct on (dokument) * from public.rechtstext_fassungen
             where gilt_ab <= now() order by dokument, version desc) g2
     where (p_fassungen -> g2.dokument ->> 'version') = g2.version::text
       and (p_fassungen -> g2.dokument ->> 'pruefsumme') = g2.pruefsumme;
  end if;

  return jsonb_build_object('ok', true, 'stand', public.konto_stand(p_kind));
end $function$;

CREATE OR REPLACE FUNCTION public.geburtsdatum_nachtragen(p_datum date, p_eltern text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ich    uuid := auth.uid();
  k      public.konto_alter;
  grenze public.altersgrenzen;
  jahre  int := public.alter_in_jahren(p_datum);
  eltern uuid;
begin
  select * into k from public.konto_alter where user_id = ich for update;
  -- Konten von vor Schema 52 haben keine Zeile oder eine ohne Datum: einmal eintragen.
  if ich is null or not intern.sitzung_gueltig()
     or (k.user_id is not null and (k.geburtsdatum is not null or k.status not in ('ohne_datum', 'frei'))) then
    return jsonb_build_object('ok', false, 'meldung', 'Das Geburtsdatum steht schon fest.');
  end if;
  if jahre is null or jahre < 0 or jahre > 120 then
    return jsonb_build_object('ok', false, 'meldung', 'Bitte das Geburtsdatum prüfen.');
  end if;

  select * into grenze from public.altersgrenze_fuer((select phone from public.profiles where id = ich));

  if grenze.untergrenze is not null and jahre < grenze.untergrenze then
    return jsonb_build_object('ok', false, 'meldung',
      format('In %s ist All Media erst ab %s Jahren erlaubt.', grenze.name, grenze.untergrenze));
  end if;

  if jahre < grenze.mindestalter then
    eltern := public.profil_zu_nummer(p_eltern);
    if not public.eltern_geeignet(eltern, ich) then eltern := null; end if;
  end if;

  insert into public.konto_alter (user_id, land, mindestalter, status)
  values (ich, grenze.land, grenze.mindestalter, 'ohne_datum') on conflict (user_id) do nothing;
  update public.konto_alter
     set geburtsdatum = p_datum,
         land = grenze.land,
         mindestalter = grenze.mindestalter,
         status = case when jahre < grenze.mindestalter then 'wartet' else 'frei' end,
         eltern_id = eltern,
         angefragt_am = case when eltern is not null then now() end
   where user_id = ich and geburtsdatum is null and status in ('ohne_datum', 'frei');
  if not found then
    return jsonb_build_object('ok', false, 'meldung', 'Das Geburtsdatum steht schon fest.');
  end if;

  return jsonb_build_object('ok', true, 'stand', public.konto_stand(ich));
end;
$function$;

-- Art. 15 DSGVO: Prüfvorgänge gehören in die eigene Datenauskunft.

CREATE OR REPLACE FUNCTION intern.datenauskunft(p_schaetzung boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
declare
  ich      uuid := auth.uid();
  ergebnis jsonb;
  eintrag  record;
  teil     jsonb;
  anzahl   bigint;
  mittel   numeric;
  bytes    bigint := 4096;
begin
  if ich is null then
    raise exception 'Nicht angemeldet';
  end if;

  if not p_schaetzung then
    ergebnis := jsonb_build_object(
      'erstellt_am', now(),
      'hinweis',
        'Auskunft nach Artikel 15 und 20 DSGVO. Enthalten ist, was zu diesem Konto gespeichert ist. '
        'Nachrichten anderer Menschen sind deren Daten und stehen deshalb nicht darin — auch nicht aus '
        'gemeinsamen Chats. Verschlüsselte Nachrichten stehen hier nur als Chiffre; lesbar sind sie '
        'nur auf deinen Geräten.',
      'konto', (select jsonb_build_object('email', u.email, 'angelegt', u.created_at,
                                          'letzte_anmeldung', u.last_sign_in_at)
                  from auth.users u where u.id = ich),
      'profil', (select to_jsonb(p) - 'demo' from public.profiles p where p.id = ich),
      'alter_und_eltern', (select to_jsonb(k) from public.konto_alter k where k.user_id = ich),
      'alterspruefungen', coalesce((select jsonb_agg(to_jsonb(a) - 'user_id' order by a.seit)
        from public.alter_pruefungen a where a.user_id = ich), '[]'::jsonb),
      'meine_kinder', coalesce((select jsonb_agg(jsonb_build_object('konto', k.user_id, 'status', k.status))
                                  from public.konto_alter k where k.eltern_id = ich), '[]'::jsonb),
      'telefonbuch_abgleich_anzahl', (select count(*) from public.telefonbuch t where t.user_id = ich),
      'profilaufrufe_gesamt', (select count(*) from public.profile_views pv where pv.profile_id = ich),
      'einstellungen', coalesce((select jsonb_object_agg(s.schluessel, s.wert)
                                   from public.user_settings s where s.user_id = ich), '{}'::jsonb)
    );
  end if;

  for eintrag in
    select * from (values
      ('beitraege',            'posts',                   'user_id',     '{demo}'::text[]),
      ('storys',               'stories',                 'user_id',     '{demo}'),
      ('kommentare',           'comments',                'user_id',     '{}'),
      ('eigene_nachrichten',   'messages',                'sender_id',   '{demo}'),
      ('community_nachrichten','community_channel_messages','sender_id', '{}'),
      ('push_to_talk',         'ptt_messages',            'sender_id',   '{}'),
      ('chats',                'chat_members',            'user_id',     '{}'),
      ('kontakte',             'contacts',                'user_id',     '{}'),
      ('folge_ich',            'follows',                 'follower_id', '{}'),
      ('communitys',           'community_members',       'user_id',     '{}'),
      ('communitys_erstellt',  'communities',             'created_by',  '{demo}'),
      ('likes',                'post_likes',              'user_id',     '{}'),
      ('kommentar_likes',      'comment_likes',           'user_id',     '{}'),
      ('story_likes',          'story_likes',             'user_id',     '{}'),
      ('story_aufrufe',        'story_views',             'user_id',     '{}'),
      ('reposts',              'reposts',                 'user_id',     '{}'),
      ('gespeichert',          'saves',                   'user_id',     '{}'),
      ('sammlungen',           'sammlungen',              'user_id',     '{}'),
      ('sammlung_beitraege',   'sammlung_beitraege',      'user_id',     '{}'),
      ('geteilt',              'shares',                  'shared_by',   '{}'),
      ('an_mich_geteilt',      'shares',                  'shared_to',   '{}'),
      ('reaktionen',           'message_reactions',       'user_id',     '{}'),
      ('markierte_nachrichten','message_stars',           'user_id',     '{}'),
      ('umfragen',             'polls',                   'user_id',     '{}'),
      ('umfrage_stimmen',      'poll_votes',              'user_id',     '{}'),
      ('markierungen_von_mir', 'markierungen',            'von_id',      '{}'),
      ('markierungen_von_mir_in_beitraegen','post_tags',  'user_id',     '{}'),
      ('markierungen_in_storys','story_tags',             'user_id',     '{}'),
      ('blockiert',            'blocks',                  'user_id',     '{}'),
      ('stummgeschaltet',      'mutes',                   'user_id',     '{}'),
      ('kein_interesse',       'kein_interesse',          'user_id',     '{}'),
      ('vorschlag_entfernt',   'vorschlag_entfernt',      'user_id',     '{}'),
      ('feed_lenkung',         'feed_lenkung',            'user_id',     '{}'),
      ('feed_neustart',        'feed_neustart',           'user_id',     '{}'),
      ('impressionen',         'post_impressions',        'user_id',     '{}'),
      ('profile_angesehen',    'profile_views',           'viewer_id',   '{}'),
      ('sichtbarkeit',         'visibility_settings',     'user_id',     '{}'),
      ('sichtbarkeit_ausnahmen','visibility_exceptions',  'user_id',     '{}'),
      ('benachrichtigungen_profile','post_notify',        'user_id',     '{}'),
      ('mitteilungen',         'notifications',           'user_id',     '{}'),
      ('online_zuletzt',       'presence',                'user_id',     '{}'),
      ('geraeteschluessel',    'krypto_schluessel',       'user_id',     '{}'),
      ('bildschirmzeit_regeln','bildschirmzeit_regeln',   'user_id',     '{}'),
      ('bildschirmzeit_nutzung','bildschirmzeit_nutzung', 'user_id',     '{}'),
      ('bildschirmzeit_freigaben','bildschirmzeit_freigaben','user_id',  '{}'),
      ('zahlungsmethoden',     'zahlungsmethoden',        'user_id',     '{anbieter_token}'),
      ('spenden_gesendet',     'donations',               'sender_id',   '{}'),
      ('spenden_erhalten',     'donations',               'empfaenger_id','{}'),
      ('spendencode_protokoll','spendencode_protokoll',   'user_id',     '{}'),
      ('insights_gesendet',    'insights',                'sender_id',   '{}'),
      ('insights_erhalten',    'insight_recipients',      'user_id',     '{}'),
      ('insight_ziele',        'insight_targets',         'user_id',     '{}'),
      ('insight_serien_a',     'insight_streaks',         'user_a',      '{}'),
      ('insight_serien_b',     'insight_streaks',         'user_b',      '{}'),
      ('standortanfragen',     'location_requests',       'sender_id',   '{}'),
      ('standortanfragen_an_mich','location_requests',    'ziel_id',     '{}'),
      ('telefonbuch_abgleiche','telefonbuch_abgleiche',   'user_id',     '{}'),
      ('nummer_suchen',        'nummer_treffer',          'nutzer',      '{}'),
      ('angeheftete_freunde',  'friend_pins',             'user_id',     '{}'),
      ('stream_kommentare',    'stream_comments',         'user_id',     '{}'),
      ('meldungen_von_mir',    'reports',                 'reported_by', '{beleg,entfernte_zeile,entschieden_von,mitteilung_zurueck}'),
      ('sperren_gegen_mich',   'profile_bans',            'user_id',     '{}'),
      ('beschwerden',          'beschwerden',             'von',         '{entschieden_von}'),
      ('freundschaften',       'freundschaften',          'von',         '{}'),
      ('unterthema_mitgliedschaften', 'unterthema_mitglieder', 'user_id', '{}'),
      ('enge_freunde',         'enge_freunde',           'user_id',     '{}'),
      ('video_gefaellt_nicht', 'post_dislikes',          'user_id',     '{}'),
      ('instants_gesendet',    'instants',               'absender',    '{bild_pfad}'),
      ('instant_oeffnungen',   'instant_empfaenger',     'empfaenger',  '{}'),
      ('einladungen',          'einladungen',             'erstellt_von','{}'),
      -- Schema 106: welcher Fassung zugestimmt (auch durch die Eltern).
      ('einwilligungen',       'einwilligungen',          'user_id',     '{}'),
      -- Schema 173: reservierter Benutzername.
      ('benutzername_reservierung', 'handle_reservierungen', 'user_id', '{}'),
      -- Schema 174: All Media Plus.
      ('plus_mitgliedschaft', 'plus_mitgliedschaften', 'user_id', '{}')
    ) as t(schluessel, tabelle, spalte, ohne)
  loop
    if to_regclass('public.' || eintrag.tabelle) is null
       or not exists (select 1 from information_schema.columns c
                       where c.table_schema = 'public' and c.table_name = eintrag.tabelle
                         and c.column_name = eintrag.spalte) then
      continue;
    end if;
    if p_schaetzung then
      -- Nur eine Stichprobe in Bytes und eine Anzahl; keine Auskunft erzeugen.
      execute format('select count(*) from public.%I where %I = $1', eintrag.tabelle, eintrag.spalte)
        into anzahl using ich;
      if anzahl > 0 then
        execute format(
          'select avg(octet_length((to_jsonb(t) - $2)::text)) from (select * from public.%I where %I = $1 limit 32) t',
          eintrag.tabelle, eintrag.spalte)
          into mittel using ich, eintrag.ohne;
        bytes := bytes + ceil(anzahl * (coalesce(mittel, 256) + 32));
      end if;
    else
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t) - $2), ''[]''::jsonb) from public.%I t where %I = $1',
        eintrag.tabelle, eintrag.spalte)
        into teil using ich, eintrag.ohne;
      ergebnis := ergebnis || jsonb_build_object(eintrag.schluessel, teil);
    end if;
  end loop;

  if p_schaetzung then
    return jsonb_build_object('json_bytes', bytes);
  end if;

  -- Entscheidungen über mich (Art. 17 DSA), ohne Beleg und ohne Moderator.
  -- Ohne zurückgestellte (Codex-Fund F3, 31.10.2026): Solange die Begründung
  -- wegen Ermittlungen wartet (reports.mitteilung_zurueck, Schema 102),
  -- steht die Entscheidung hier so wenig wie in
  -- mich_betreffende_entscheidungen() — sonst ließe sich die Zurückstellung
  -- (Art. 15 Abs. 4 DSGVO i. V. m. § 34 BDSG, Art. 18 DSA) per Auskunft umgehen.
  if to_regclass('public.reports') is not null
     and exists (select 1 from information_schema.columns where table_name = 'reports' and column_name = 'ziel_profil') then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''art'', target_type, ''massnahme'', massnahme,
               ''begruendung'', begruendung, ''grundlage'', grundlage, ''am'', entschieden_am)), ''[]''::jsonb)
               from public.reports where ziel_profil = $1 and massnahme is not null
                and (to_jsonb(reports) ->> ''mitteilung_zurueck'') is null'
      into teil using ich;
    ergebnis := ergebnis || jsonb_build_object('entscheidungen_ueber_mich', teil);
  end if;

  return ergebnis;
end $function$;
