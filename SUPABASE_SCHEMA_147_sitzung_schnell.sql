-- =====================================================================
-- SUPABASE_SCHEMA_147_sitzung_schnell.sql — 01.12.2026
--
-- Einstellungen 16.11., Kasten 4 (E16-4), nach dem Gesamtlauf 30.11.:
-- intern.sitzung_gueltig() (Schema 141) war eine SQL-Funktion mit
-- „security definer“ und „set search_path“. Solche Funktionen werden
-- nicht eingebettet und bei jedem Aufruf neu geplant: gemessen 0,38 ms je
-- Aufruf, die gleiche Prüfung in plpgsql (vorab.anfrage_pruefen) 0,06 ms.
-- konto_freigegeben() steckt in Helfern, die je Zeile laufen
-- (bunny_medium_lesbar, intern.instant_zugang, medium_upload_erlaubt …),
-- dort kostete das je Zeile mit.
--
-- Gleiche Logik, jetzt plpgsql (Plan bleibt je Sitzung im Cache).
-- Rechte unverändert: nur intern, kein Aufruf über PostgREST.
--
-- Einspielen:
--   SUPABASE_TOKEN=sbp_... node tools/sql-einspielen.mjs SUPABASE_SCHEMA_147_sitzung_schnell.sql
-- =====================================================================

create or replace function intern.sitzung_gueltig()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ich uuid := auth.uid();
  sid text;
begin
  if ich is null then
    return true;
  end if;
  sid := nullif(auth.jwt() ->> 'session_id', '');
  -- Abgemeldet: die Sitzungszeile ist weg (geraet_abmelden, Passwort geändert, signOut).
  if sid is not null and not exists (select 1 from auth.sessions s
                                      where s.id = sid::uuid and s.user_id = ich) then
    return false;
  end if;
  -- Zwei-Faktor: mit bestätigter App nur mit aal2.
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f
                  where f.user_id = ich and f.status = 'verified') then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function intern.sitzung_gueltig() from public, anon, authenticated;

do $$
begin
  if (select l.lanname from pg_proc p join pg_language l on l.oid = p.prolang
       where p.oid = 'intern.sitzung_gueltig()'::regprocedure) <> 'plpgsql' then
    raise exception 'sitzung_gueltig nicht ersetzt';
  end if;
  if has_function_privilege('authenticated', 'intern.sitzung_gueltig()', 'execute')
     or has_function_privilege('anon', 'intern.sitzung_gueltig()', 'execute') then
    raise exception 'sitzung_gueltig ist von außen aufrufbar';
  end if;
end $$;
