-- =============================================================================
-- SUPABASE_SCHEMA_155_privatsphaere_runde3.sql — 04.12.2026
-- Einstellungsfeedback 11.26, Kasten 6 (E16-6): Befunde der Gegenprüfung
-- (Codex Sol 6.2, Runde 3 — letzte Runde; nicht mehr gegengeprüft).
--
--   R3-2  markierung_vorschlaege(): Profilbild nur, wenn die Person es im
--         Bereich freigibt (Messenger-Chat → profilbild_messenger, sonst
--         profilbild_profil). Sonst Initialen.
--   R3-4  kommentar_like_zahlen(): keine Zahlen für ausgeblendete/moderierte
--         Kommentare oder Antworten auf ausgeblendete.
--   R3-5  liker_namen(): nur angenommene Follows (offene Anfrage zählt nicht).
-- Alle drei per DO-Block auf der live gültigen Fassung (Ankerstellen geprüft).
-- =============================================================================
do $$
declare
  d text;
  alt text;
  neu text;
begin
  -- R3-2
  d := pg_get_functiondef('public.markierung_vorschlaege(text,uuid,uuid)'::regprocedure);
  if position('profilbild_messenger' in d) = 0 then
    alt := 'select p.id, p.name, p.handle, p.avatar_url, p.color,';
    if (length(d) - length(replace(d, alt, ''))) / length(alt) <> 1 then
      raise exception 'R3-2: Ankerstelle nicht genau einmal';
    end if;
    d := replace(d, alt, $n$select p.id, p.name, p.handle,
         case when public.sichtbar_fuer(p.id,
                case when p_chat is not null and exists (select 1 from public.chats c where c.id = p_chat and c.bereich = 'messenger')
                     then 'profilbild_messenger' else 'profilbild_profil' end,
                ich.k) then p.avatar_url end,
         p.color,$n$);
    execute d;
  end if;

  -- R3-4
  d := pg_get_functiondef('public.kommentar_like_zahlen(uuid[])'::regprocedure);
  if position('kommentar_ausgeblendet' in d) = 0 then
    alt := 'public.beitrag_lesbar(b.id) and public.konto_freigegeben()';
    if (length(d) - length(replace(d, alt, ''))) / length(alt) <> 1 then
      raise exception 'R3-4: Ankerstelle nicht genau einmal';
    end if;
    d := replace(d, alt, alt || ' and c.moderiert_am is null and not intern.kommentar_ausgeblendet(c.id)'
      || ' and (c.reply_to is null or not intern.kommentar_ausgeblendet(c.reply_to))');
    execute d;
  end if;

  -- R3-5
  d := pg_get_functiondef('public.liker_namen(uuid[],uuid)'::regprocedure);
  if position('f.angenommen' in d) = 0 then
    alt := 'where f.follower_id = wer and f.followee_id = x.user_id)';
    if (length(d) - length(replace(d, alt, ''))) / length(alt) <> 1 then
      raise exception 'R3-5: Ankerstelle nicht genau einmal';
    end if;
    d := replace(d, alt, 'where f.follower_id = wer and f.followee_id = x.user_id and f.angenommen)');
    execute d;
  end if;
end $$;
