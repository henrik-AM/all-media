-- =====================================================================
-- SUPABASE_SCHEMA_176_datenschutz_fassung_5.sql — 22.12.2026
--
-- Datenschutzerklärung Fassung 5 zu Schema 175: Fotos in Zweierchats sind
-- Ende-zu-Ende verschlüsselt; beim Melden gehen Text, Foto und der Schlüssel
-- genau dieser Nachricht mit.
--
-- Muster wie Schema 170: neue Fassung = neue Zeile, nie überschreiben.
-- Prüfsumme = erste 16 Hex-Zeichen sha256(Rechtstexte.alsText('datenschutz')).
-- Nach 170. ZUSAMMEN mit dem Ausliefern des neuen Texts einspielen — getrennt
-- von 175, das VOR der App kommt.
--
-- Prüfkonten bekommen die Kenntnisnahme nachgetragen, echte Konten NICHTS.
-- Keine Tabelle, keine Funktion.
-- =====================================================================

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz',           5, '36b98a50e924eb99', 'kenntnis',   '2026-12-22')
on conflict (dokument, version) do nothing;

insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 5
 where e.dokument = 'datenschutz' and e.version = 4 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 5)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;
