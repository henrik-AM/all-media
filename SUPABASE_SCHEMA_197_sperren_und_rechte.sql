-- ===========================================================================
--  All Media — Schema 197: Sperren und Rechte im Chat
--  Paket OF Allein 20 · Stand 26.12.2026
--
--  1. @-Markierung: Eine Blockierung im Messenger gilt für Markierungen in
--     Messenger-Chats, eine in Communitys für Community-Chats und Unterthemen.
--     Vorher zählte nur die Blockierung in Videos, der Blockierte kam mit einer
--     Mitteilung durch. Dieselbe Regel gilt für die Vorschläge beim Tippen.
--  2. Chat-Anfrage: Vor der Annahme geht genau eine Nachricht, auch wenn zwei
--     Geräte gleichzeitig senden, und sie trägt keine Datei und ist kein Anruf.
--     anfrage_erlaubt() (Schema 125) bleibt die Auskunft für App und RLS.
--  3. Ereignis im Unterthema: kanal_ereignis_aendern() bekommt den Stand, den
--     das Gerät kennt. Ist er veraltet, wird nichts überschrieben. Ältere
--     App-Fassungen schicken keinen Stand und können nur unbearbeitete
--     Ereignisse ändern.
--
--  Nach 196, VOR dem Code. Idempotent, ohne begin/commit.
--  86/149 neu eingespielt → Abschnitt 1; 189 → Abschnitt 3 nachziehen.
-- ===========================================================================

-- ------------------------------------------------- 1. @-Markierung und Sperre --

/** Hat eine der beiden Personen die andere in diesem Bereich blockiert? Ohne Bereich: nein. */
create or replace function intern.markierung_blockiert(p_a uuid, p_b uuid, p_bereich text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from public.blocks b
                  where b.bereich = p_bereich
                    and ((b.user_id = p_a and b.blocked_user_id = p_b) or (b.user_id = p_b and b.blocked_user_id = p_a)));
end;
$$;

CREATE OR REPLACE FUNCTION public.markierungen_abgleichen(p_art text, p_quelle uuid, p_von uuid, p_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_erlaubt uuid[];
  v_ziel uuid := public.markierung_ziel(p_art, p_quelle);
  -- Der Ort der Nachricht entscheidet, welche Blockierung zählt. Beitrag und Kommentar
  -- (videos) prüft schon darf_markieren_person().
  v_bereich text := case p_art
    when 'message' then (select case when c.bereich = 'community' then 'communitys' else 'messenger' end from public.chats c where c.id = v_ziel)
    when 'kanal' then 'communitys' end;
  r record;
begin
  select coalesce(array_agg(distinct k), '{}') into v_erlaubt
    from unnest(coalesce(p_ids, '{}')) as k
   where public.darf_markieren_person(p_von, k)
     and public.markierung_sichtbar(p_art, p_quelle, k)
     and not intern.markierung_blockiert(p_von, k, v_bereich);

  -- Aus dem Text verschwunden: Markierung und Mitteilung weg.
  for r in
    delete from public.markierungen
     where quelle_art = p_art and quelle_id = p_quelle
       and not (markiert_id = any (v_erlaubt))
    returning markiert_id, von_id
  loop
    perform public.markierung_mitteilung_weg(p_art, p_quelle, r.markiert_id, r.von_id, v_ziel);
  end loop;

  -- Neu dazugekommen: nur diese bekommen eine Mitteilung.
  for r in
    insert into public.markierungen (quelle_art, quelle_id, markiert_id, von_id)
    select p_art, p_quelle, k, p_von from unnest(v_erlaubt) as k
    on conflict (quelle_art, quelle_id, markiert_id) do nothing
    returning markiert_id
  loop
    perform public.markierung_mitteilung(p_art, p_quelle, r.markiert_id, p_von);
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.markierung_vorschlaege(p_suche text DEFAULT NULL::text, p_chat uuid DEFAULT NULL::uuid, p_kanal uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, name text, handle text, avatar_url text, color text, rang text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with ich as (select auth.uid() as k),
  s as (select lower(trim(both from regexp_replace(coalesce(p_suche, ''), '^@+', ''))) as t),
  mitglied as (
    -- Mitglieder des Chats — nur, wenn ich selbst drin bin.
    select cm.user_id as k from public.chat_members cm, ich
     where p_chat is not null and cm.chat_id = p_chat
       and exists (select 1 from public.chat_members x where x.chat_id = p_chat and x.user_id = ich.k)
    union
    -- Mitglieder der Community eines Unterthemas — nur, wenn ich sie sehe.
    select m.user_id from public.community_channels ch
      join public.community_members m on m.community_id = ch.community_id
     where p_kanal is not null and ch.id = p_kanal
       and public.community_sichtbar(ch.community_id)
  ),
  nah as (
    select c.contact_id as k from public.contacts c, ich where c.user_id = ich.k and c.status = 'friend'
    union
    select f.followee_id from public.follows f, ich where f.follower_id = ich.k
    union
    select f.follower_id from public.follows f, ich where f.followee_id = ich.k
  ),
  kandidaten as (
    select p.id, 0 as stufe from public.profiles p join mitglied on mitglied.k = p.id
    union all
    select p.id, 1 from public.profiles p join nah on nah.k = p.id
    union all
    select p.id, 2 from public.profiles p, s
     where length(s.t) >= 2
       and (p.handle ilike '@' || s.t || '%' or p.name ilike '%' || s.t || '%')
  ),
  beste as (
    select k.id, min(k.stufe) as stufe from kandidaten k group by k.id
  )
  select p.id, p.name, p.handle,
         case when public.sichtbar_fuer(p.id,
                case when p_chat is not null and exists (select 1 from public.chats c where c.id = p_chat and c.bereich = 'messenger')
                     then 'profilbild_messenger' else 'profilbild_profil' end,
                ich.k) then p.avatar_url end,
         p.color,
         case b.stufe when 0 then 'mitglied' when 1 then 'nah' else 'suche' end
    from beste b
    join public.profiles p on p.id = b.id
    cross join ich
    cross join s
   where ich.k is not null
     and p.id <> ich.k
     and (s.t = '' or p.handle ilike '@%' || s.t || '%' or p.name ilike '%' || s.t || '%')
     and public.darf_markieren_person(ich.k, p.id)
     -- Schema 197: Wen die Markierung nicht erreicht, den schlägt das Feld nicht vor.
     and not intern.markierung_blockiert(ich.k, p.id, case
           when p_kanal is not null then 'communitys'
           when p_chat is not null then (select case when c.bereich = 'community' then 'communitys' else 'messenger' end from public.chats c where c.id = p_chat) end)
   order by b.stufe, (p.handle ilike '@' || s.t || '%') desc, p.name
   limit 20;
$function$;

-- -------------------------------------------- 2. Die eine Nachricht vor Annahme --

/**
 * Die Regel in der RLS liest den Stand vom Beginn der Anweisung: Zwei Geräte
 * zugleich sehen beide „noch keine Nachricht“. Hier hält eine Zeilensperre auf
 * dem Chat das zweite auf, danach wird neu gelesen (VOLATILE, eigener Stand je Abfrage).
 * Sperrfolge wie überall: erst Profil, dann Chat.
 * Hinweise (Story-Markierung, Schema 75) setzt nur die Datenbank selbst, sie sind
 * keine Nachricht. Schickt ein Gerät einen mit, hat anlegen_vorgaben ihn schon
 * geleert: Auslöser laufen nach dem Alphabet, der Name hier muss dahinter liegen.
 */
create or replace function intern.erste_nachricht_pruefen()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.chats;
begin
  -- Aus der gesendeten Textnachricht wird nachträglich keine Datei und kein Anruf. Leeren (Zurücknehmen) geht.
  if tg_op = 'UPDATE' then
    if auth.uid() = new.sender_id
       and ((new.media_url is not null and new.media_url is distinct from old.media_url)
         or (new.media_type is not null and new.media_type is distinct from old.media_type)
         or (new.anruf_art is not null and new.anruf_art is distinct from old.anruf_art))
       and exists (select 1 from public.chats x where x.id = new.chat_id and x.anfrage_von = new.sender_id and x.anfrage_zustand in ('wartet', 'abgelehnt')) then
      raise exception 'Vor der Annahme geht nur eine Textnachricht.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.hinweis is not null or auth.uid() is distinct from new.sender_id then return new; end if;
  if not exists (select 1 from public.chats x where x.id = new.chat_id and x.anfrage_von = new.sender_id and x.anfrage_zustand in ('wartet', 'abgelehnt')) then
    return new;
  end if;
  perform 1 from public.profiles p where p.id = new.sender_id for key share;
  select * into c from public.chats x where x.id = new.chat_id for no key update;
  if c.anfrage_zustand = 'abgelehnt'
     or (c.anfrage_zustand = 'wartet' and exists (select 1 from public.messages m where m.chat_id = new.chat_id and m.sender_id = new.sender_id)) then
    raise exception 'Warte, bis die Anfrage angenommen wurde.' using errcode = '42501';
  end if;
  if c.anfrage_zustand = 'wartet' and (new.media_url is not null or new.media_type is not null or new.anruf_art is not null) then
    raise exception 'Vor der Annahme geht nur eine Textnachricht.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists erste_nachricht on public.messages;
create trigger erste_nachricht before insert on public.messages
  for each row execute function intern.erste_nachricht_pruefen();
drop trigger if exists erste_nachricht_bleibt_text on public.messages;
create trigger erste_nachricht_bleibt_text before update of media_url, media_type, anruf_art on public.messages
  for each row execute function intern.erste_nachricht_pruefen();

-- ------------------------------------------ 3. Ereignis mit Fassungsvergleich --

drop function if exists public.kanal_ereignis_aendern(uuid, uuid, text);

CREATE OR REPLACE FUNCTION public.kanal_ereignis_aendern(p_konto uuid, p_nachricht uuid, p_text text, p_stand timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ich uuid := auth.uid();
  k   public.community_channel_messages;
  am  timestamptz := now();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() or not public.nicht_gesperrt() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select * into k from public.community_channel_messages x where x.id = p_nachricht for update;
  if k.id is null or k.sender_id <> ich or not public.kanal_sichtbar(k.channel_id) or intern.kanal_ausgeblendet(k.channel_id)
     or k.selbstloeschung_am <= now() or k.text !~ '^📅 Ereignis: ' then
    raise exception 'Dieses Ereignis lässt sich nicht ändern.' using errcode = '42501';
  end if;
  if p_text is null or p_text !~ '^📅 (Ereignis|Abgesagt): ' or length(p_text) > 4000 then
    raise exception 'Das ist kein Ereignis.' using errcode = '22023';
  end if;
  -- Nach der Zeilensperre: Der Zweite von zwei gleichzeitigen Aufrufen sieht hier schon den neuen Stand.
  if k.edited_at is distinct from p_stand then
    raise exception 'Das Ereignis wurde inzwischen geändert. Bitte öffne es noch einmal.' using errcode = '55000';
  end if;
  update public.community_channel_messages x set text = p_text, edited_at = am where x.id = k.id;
  return am;
end;
$function$;

-- ----------------------------------------------------------------- Rechte --

revoke execute on function intern.markierung_blockiert(uuid, uuid, text), intern.erste_nachricht_pruefen() from public, anon, authenticated;
revoke execute on function public.markierungen_abgleichen(text, uuid, uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.markierung_vorschlaege(text, uuid, uuid), public.kanal_ereignis_aendern(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.markierung_vorschlaege(text, uuid, uuid), public.kanal_ereignis_aendern(uuid, uuid, text, timestamptz) to authenticated;
