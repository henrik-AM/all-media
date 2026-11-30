-- Rücknahme von SUPABASE_SCHEMA_141_sicherheit_e16_4.sql — nur im Notfall.
-- Stellt den Stand vor 141 her: kein db_pre_request, konto_freigegeben wie
-- Schema 52 (ohne Sitzungs- und Zwei-Faktor-Prüfung). Die neuen Funktionen
-- (meine_geraete, geraet_abmelden, spendencode_aus_entsperrcode) bleiben,
-- sie schaden ohne Oberfläche nicht.
--   SUPABASE_TOKEN=… node tools/sql-einspielen.mjs tools/ruecknahme-141.sql
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';

CREATE OR REPLACE FUNCTION public.konto_freigegeben()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is null or public.konto_stand(auth.uid()) = 'frei';
$function$;
