-- ===========================================================================
-- Schema 175 – Chat-Fotos werden wirklich übertragen
-- ===========================================================================
-- Datum:  22.12.2026
-- Anlass: Henrik, 22.12.2026: Fotos in Zweierchats verschlüsselt, in Gruppen
--         und Unterthemen unverschlüsselt wie deren Texte.
--
-- Bis dahin schrieb die App bei einem Chat-Foto nur den Text „Foto“; die Datei
-- blieb auf dem Gerät. Jetzt liegt sie in messages/. Im Zweierchat verschließt
-- das Gerät die Bytes mit dem Sitzungsschlüssel der Nachricht
-- (gemeinsam/krypto.js, dateiVerschliessen); der Name endet auf „.amk.jpg“.
--
--   1. medien_objekte nimmt verschlossene Dateien an: Typ
--      application/octet-stream NUR für messages/….amk.jpg bis 10 MB — und
--      umgekehrt unter diesem Namen nichts anderes.
--   2. Gemeldete Dateien lassen sich nicht löschen. Bis hierher konnte, wer
--      gemeldet wurde, die Nachricht zurücknehmen und das Beweisbild entfernen,
--      bevor jemand die Meldung ansah.
--
-- Der Eimer `media` bleibt unverändert: live liegen Chat-Fotos bei Bunny; der
-- Supabase-Weg (nur lokale Prüfläufe) legt sie als image/jpeg ab.
--
-- Reihenfolge: nach 115, 133 und 134. VOR dem Ausliefern der App einspielen.
-- Wer 133 neu einspielt, muss 175 nachziehen. Keine neue Tabelle.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Verschlossene Dateien
-- ---------------------------------------------------------------------------
alter table public.medien_objekte drop constraint if exists medien_objekte_typ_check;
alter table public.medien_objekte add constraint medien_objekte_typ_check check (
  case when pfad ~* '\.amk\.jpg$'
    then typ = 'application/octet-stream' and pfad ~ '^messages/[A-Za-z0-9._-]+\.amk\.jpg$' and bytes <= 10486016
    else typ in ('image/jpeg','image/png','image/webp','video/mp4','audio/mp4')
  end
);

-- ---------------------------------------------------------------------------
-- 2. Gemeldete Dateien bleiben, solange die Meldung offen ist
--    (Fassung 133 + reports). Bei Kindesmissbrauch, solange es die Meldung
--    gibt: Die Datei ist Beweismittel (Art. 18 DSA).
-- ---------------------------------------------------------------------------
create or replace function public.bunny_medium_referenziert(p_pfad text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.posts where media_url=public.medien_adresse(p_pfad) or thumbnail_url=public.medien_adresse(p_pfad)
                  or medien @> jsonb_build_array(jsonb_build_object('url',public.medien_adresse(p_pfad))))
    or exists(select 1 from public.stories where media_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.messages where media_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.insights where media_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.ptt_messages where audio_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.community_channel_messages where media_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.sammlungen where titelbild_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.profiles where avatar_url=public.medien_adresse(p_pfad))
    or exists(select 1 from public.communities c where to_jsonb(c)->>'bild_url'=public.medien_adresse(p_pfad))
    or exists(select 1 from public.reports r where r.beleg->>'medien'=public.medien_adresse(p_pfad)
                and (r.status='eingegangen' or r.kategorie='kindesmissbrauch'));
$$;
-- Wie Schema 134: niemand ruft sie direkt auf (Orakel über Unsichtbares).
revoke execute on function public.bunny_medium_referenziert(text) from public, anon, authenticated;

do $$
begin
  if has_function_privilege('authenticated','public.bunny_medium_referenziert(text)','execute')
     or has_function_privilege('anon','public.bunny_medium_referenziert(text)','execute') then
    raise exception 'Schema 175: bunny_medium_referenziert ist direkt aufrufbar';
  end if;
  if position('reports' in pg_get_functiondef('public.bunny_medium_referenziert(text)'::regprocedure)) = 0
     or position('medien @>' in pg_get_functiondef('public.bunny_medium_referenziert(text)'::regprocedure)) = 0 then
    raise exception 'Schema 175: Löschschutz unvollständig';
  end if;
end $$;

commit;
