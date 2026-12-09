-- =============================================================================
-- SUPABASE_SCHEMA_154_privatsphaere_runde2.sql — 04.12.2026
-- Einstellungsfeedback 11.26, Kasten 6 (E16-6): Befunde der Gegenprüfung
-- (Codex Sol 6.2, Runde 2).
--
--   R2-4  like_zahlen(), liker_namen(), kommentar_like_zahlen(): dieselbe
--         Lesbarkeit wie der Beitrag selbst (beitrag_lesbar: privates Profil,
--         Videos-Sperre, geplant, moderiert) und nur für freigegebene Konten.
--   R2-5  Eigene Kommentare bleiben lesbar und damit lösch-/änderbar, auch
--         wenn der Beitrag nach einer Sperre oder privatem Profil unsichtbar ist.
-- =============================================================================

-- ---------------------------------------------------------------- R2-4 ------
do $$
declare
  d text;
  f text;
  alt constant text := 'public.beitrag_sichtbar(b.user_id, b.demo)';
  neu constant text := 'public.beitrag_lesbar(b.id) and public.konto_freigegeben()';
begin
  foreach f in array array['public.like_zahlen(uuid[])', 'public.liker_namen(uuid[],uuid)', 'public.kommentar_like_zahlen(uuid[])'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('public.beitrag_lesbar(b.id)' in d) = 0 then
      if (length(d) - length(replace(d, alt, ''))) / length(alt) <> 1 then
        raise exception 'R2-4: Ankerstelle in % nicht genau einmal', f;
      end if;
      d := replace(d, alt, neu);
      execute d;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- R2-5 ------
drop policy if exists nur_sichtbare_beitraege_lesen on public.comments;
create policy nur_sichtbare_beitraege_lesen on public.comments as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public.beitrag_lesbar(post_id));
