-- =====================================================================
-- SUPABASE_SCHEMA_179_datenschutz_fassung_6.sql — 23.12.2026
--
-- Kasten G15-2, A7 (und A12): Datenschutz Fassung 6 nennt App-Updates über
-- Expo, die Website über Cloudflare und die Prüfung des Alters.
-- „Für Eltern“ Fassung 2 (A9.4) braucht hier keine Zeile: der Text wird nur
-- angezeigt, niemand bestätigt ihn (ZUSTIMMUNG_PFLICHT/ZUR_KENNTNIS).
--
-- Muster wie Schema 176: neue Fassung = neue Zeile, nie überschreiben.
-- Prüfsumme = erste 16 Hex-Zeichen sha256(Rechtstexte.alsText('datenschutz')).
-- Nach 178. ZUSAMMEN mit dem Ausliefern des neuen Texts einspielen, sonst
-- meldet „Zustimmen“ die falsche Fassung.
--
-- Prüfkonten bekommen die Kenntnisnahme nachgetragen, echte Konten NICHTS.
-- Keine Tabelle, keine Funktion.
-- =====================================================================

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 6, 'e347fa48d5fc350b', 'kenntnis', '2026-12-23')
on conflict (dokument, version) do nothing;

insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 6
 where e.dokument = 'datenschutz' and e.version = 5 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 6)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;
