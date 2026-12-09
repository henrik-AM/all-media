-- =============================================================================
-- SUPABASE_SCHEMA_152_folgeanfrage_vorgabe_fix.sql — 03.12.2026
-- Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): privates Profil wirkt.
--
-- Fund im eigenen Prüflauf (test:e16-6): folgen_vorgaben() aus Schema 150 ist
-- security definer und prüfte `current_user = 'authenticated'`. In einer
-- definer-Funktion ist current_user der Eigentümer, nie 'authenticated' — die
-- Vorgabe griff also nie, und jedes Folgen auf ein privates Profil galt sofort
-- als angenommen. Jetzt: auth.uid() (aus dem JWT, auch im definer gesetzt).
-- Wege ohne Nutzer (SQL-Token, Testbestand) behalten den Standardwert.
--
-- folgen_angenommen_fest() bleibt: sie ist security invoker, dort stimmt
-- current_user (sonst könnte niemand die eigene Anfrage nicht selbst annehmen;
-- folgeanfrage_annehmen ist definer und darf deshalb).
-- =============================================================================

create or replace function public.folgen_vorgaben()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.angenommen := not coalesce((select p.privat from public.profiles p where p.id = new.followee_id), false);
  end if;
  return new;
end $$;

revoke execute on function public.folgen_vorgaben() from public, anon, authenticated;

-- Bestand: Folgen auf private Profile, die seit Schema 150 durch den Fehler
-- ohne Annahme durchgingen, gibt es nur aus Prüfläufen (Schema 150 ist von
-- heute, kein Client legte bis dahin Anfragen an). Bewusst nicht angefasst:
-- bestehende Follower privater Profile gelten als angenommen (Schema 150).
