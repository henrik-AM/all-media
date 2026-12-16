-- =====================================================================
-- SUPABASE_SCHEMA_170_datenschutz_fassung_4.sql — 16.12.2026
--
-- Auftrag Henrik 16.12.2026: Brevo-Platzhalter der Datenschutzerklärung
-- auflösen (Nachlauf zu Schema 169). Quelle: Brevos Nutzungsbedingungen
-- (deutsche Fassung), Anhang 2 (DACH: Vertragspartner Brevo GmbH, Berlin),
-- Anhang 3 (Datenschutzvereinbarung = AVV, Anlage 2 Unterauftragsverarbeiter).
-- Die Datenschutzerklärung nennt jetzt Firmierung, Serverstandorte und
-- Übermittlungen in die USA (Fassung 4).
--
-- Muster wie Schema 140/169: neue Fassung = neue Zeile, nie überschreiben
-- (Schema 106). Prüfsumme = erste 16 Hex-Zeichen
-- sha256(Rechtstexte.alsText('datenschutz')), wie test:recht. Nach 169.
--
-- Wirkung: geltende_fassung('datenschutz') liefert ab Einspielen Fassung 4.
-- Bestehende Konten sehen sie über zustimmung_offen() zur Kenntnis.
-- Einspielen zusammen mit dem Ausliefern des neuen Texts (App + Website),
-- sonst passen Registrierungs-Metadaten und geltende Fassung nicht.
--
-- Prüfkonten (ist_testkonto, Schema 62) bekommen die Kenntnisnahme von
-- Fassung 4 nachgetragen, wenn sie Fassung 3 schon zur Kenntnis genommen
-- hatten. Echte Konten bekommen NICHTS nachgetragen.
--
-- Legt keine Tabelle und keine Funktion an → keine Rechte, kein
-- nur_freigegebene nötig.
-- =====================================================================

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz',           4, 'dc1031ded3df8ec8', 'kenntnis',   '2026-12-16')
on conflict (dokument, version) do nothing;

insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 4
 where e.dokument = 'datenschutz' and e.version = 3 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 4)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;
