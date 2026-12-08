-- =============================================================================
-- SUPABASE_SCHEMA_156_reset_folgt_privaten_beispielprofilen.sql — 09.12.2026
-- Einstellungsfeedback 11.26, Kasten 6 (E16-6), Gesamtlauf.
--
-- Seit Schema 150 wirkt „Privates Profil“. Die Beispielprofile @bob, @elif und
-- @greta sind privat; ihre Beispielbeiträge, Storys und Sammlungen sehen nur
-- angenommene Follower. zuruecksetzen() löscht alle Follows des Testkontos —
-- danach fehlten dem Testbestand Merkliste, Querformat-Videos usw.
--
-- Darum folgt das Testkonto nach dem Reset jedem privaten Beispielprofil
-- angenommen (wie ein Nutzer, dessen Anfrage angenommen wurde). Nur
-- Beispielprofile (demo), nur das zurückgesetzte Testkonto (die Funktion
-- prüft ist_testkonto(ziel) vorher). Anker: das Leeren der Follows.
-- folgen_vorgaben() (Schema 152) setzt beim Einfügen mit auth.uid() eine
-- offene Anfrage; das anschließende UPDATE läuft als Funktionsinhaber
-- (folgen_angenommen_fest sperrt nur die Rolle authenticated).
-- =============================================================================

do $$
declare
  d text;
  anker constant text := 'delete from public.follows       where follower_id = ziel;';
begin
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('Schema 156' in d) > 0 then
    return;
  end if;
  if (length(d) - length(replace(d, anker, ''))) / length(anker) <> 1 then
    raise exception 'Schema 156: Anker in zuruecksetzen() nicht genau einmal gefunden';
  end if;
  d := replace(d, anker, anker || $neu$
  -- Schema 156: privaten Beispielprofilen angenommen folgen (Testbestand).
  insert into public.follows (follower_id, followee_id, angenommen)
  select ziel, p.id, true
    from public.profiles p
   where p.demo and p.privat
  on conflict (follower_id, followee_id) do nothing;
  -- folgen_vorgaben() macht daraus eine offene Anfrage (auth.uid() gesetzt);
  -- annehmen wie folgeanfrage_annehmen(), hier als Funktionsinhaber.
  update public.follows f
     set angenommen = true
    from public.profiles p
   where f.follower_id = ziel and f.followee_id = p.id
     and p.demo and p.privat and not f.angenommen;$neu$);
  execute d;
end $$;
