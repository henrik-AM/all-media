-- =====================================================================
-- Schema 172 · G15-6 „Eigenes Gesicht in fremden Inhalten melden“ (19.12.2026)
-- =====================================================================
-- Kasten G15-6 (Idee ID-1312-19, Henrik: „unter ‚Melden‘ Punkt wie ‚Mein
-- Gesicht‘“). Neue Meldekategorie `eigenes_gesicht`: Ein Bild oder Video
-- zeigt das Gesicht der meldenden Person ohne Erlaubnis, auch als Deepfake.
--
-- Ändert nur die drei Stellen, die die Kategorien aufzählen (live gesucht:
-- prosrc/Constraint mit 'falschinfo'):
--   1. reports_kategorie_check   (Schema 102)
--   2. meldung_vorbelegen()      (Schema 102, alter Weg mit „[schluessel]“)
--   3. inhalt_melden()           (Schema 102)
-- Ausgangspunkt sind die LIVE-Fassungen vom 19.12.2026 (gleich Schema 102),
-- die Liste ist erweitert. Gegenprüfung R1/B1: Beitrag und Kommentar nur,
-- wenn der Beitrag nach beitrag_lesbar() (Schema 119/153) lesbar ist —
-- sonst verriet die Meldung, dass es einen verborgenen Beitrag gibt. Gleiche Signaturen → Rechte bleiben; sie
-- werden unten trotzdem wie in Schema 102 gesetzt.
--
-- Die Datenbank nimmt die Kategorie bei JEDER Art an. Die App bietet sie
-- nur bei Beitrag, Story und Nachrichten an (gemeinsam/meldung.js,
-- kategorienFuer); die alte Website zeigt die Liste ungefiltert und darf
-- dabei nicht an der Datenbank scheitern.
--
-- Moderation, Sichtbarkeit, Eingangsbestätigung: unverändert aus Schema 102
-- (meldungen_liste nur für ist_moderator(), meine_meldungen nur eigene,
-- reports ohne Leserecht, rechtsmitteilung an die meldende Person).
-- Probe: app/test/_probe172.js (verworfene Transaktion).
-- =====================================================================

alter table public.reports drop constraint if exists reports_kategorie_check;
alter table public.reports add constraint reports_kategorie_check
  check (kategorie in ('kindesmissbrauch', 'gewalt_drohung', 'hass', 'mobbing', 'sexuell',
                       'selbstverletzung', 'betrug_spam', 'urheberrecht', 'privatsphaere',
                       'jugendgefaehrdend', 'falschinfo', 'sonstiges_recht', 'regelverstoss',
                       'eigenes_gesicht', 'problem'));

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
  if k = 'eigenes_gesicht' then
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
revoke execute on function public.meldung_vorbelegen() from public, anon, authenticated;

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
        'eigenes_gesicht') then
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
revoke execute on function public.inhalt_melden(text, uuid, text, text, boolean, jsonb) from public, anon;
grant execute on function public.inhalt_melden(text, uuid, text, text, boolean, jsonb) to authenticated;
