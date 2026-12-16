-- =====================================================================
-- SUPABASE_SCHEMA_169_datenschutz_fassung_3.sql — 16.12.2026
--
-- Auftrag Henrik 16.12.2026: offene Punkte der Website-Integration
-- (Welle-3-Abnahme, Bericht All-Media-Welle-3-Mailversand-10-12-2026.md).
-- Seit 10.12.2026 verschickt Supabase Konto-Mails über Brevo-SMTP; Brevo
-- schreibt Links auf eigene Weiterleitungsadressen um (Klickverfolgung).
-- Die Datenschutzerklärung nennt Brevo jetzt (Fassung 3).
--
-- Muster wie Schema 140: neue Fassung = neue Zeile, nie überschreiben
-- (Schema 106). Prüfsumme = erste 16 Hex-Zeichen
-- sha256(Rechtstexte.alsText('datenschutz')), wie test:recht. Nach 140.
--
-- Wirkung: geltende_fassung('datenschutz') liefert ab Einspielen Fassung 3.
-- Bestehende Konten sehen sie über zustimmung_offen() zur Kenntnis.
-- Einspielen zusammen mit dem Ausliefern des neuen Texts (App + Website),
-- sonst passen Registrierungs-Metadaten und geltende Fassung nicht.
--
-- Prüfkonten (ist_testkonto, Schema 62) bekommen die Kenntnisnahme von
-- Fassung 3 nachgetragen, wenn sie Fassung 2 schon zur Kenntnis genommen
-- hatten — sonst stünde jeder Prüflauf vor „Neue Bedingungen“.
-- Echte Konten bekommen NICHTS nachgetragen.
--
-- Legt keine Tabelle und keine Funktion an → keine Rechte, kein
-- nur_freigegebene nötig.
-- =====================================================================

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz',           3, '910bec7e0ab55a11', 'kenntnis',   '2026-12-16')
on conflict (dokument, version) do nothing;

insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 3
 where e.dokument = 'datenschutz' and e.version = 2 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 3)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;
