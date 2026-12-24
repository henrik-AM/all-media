-- ===========================================================================
-- Schema 183 – Dokumente aus Gruppen und Unterthemen werden wirklich übertragen
-- ===========================================================================
-- Datum:  24.12.2026
-- Anlass: Messenger-Feedback (Dezember 2026), Kasten 3, Punkt 3.2. Bis dahin
--         schrieb die App bei einem Dokument nur Name und Größe; die Datei blieb
--         auf dem Gerät des Absenders, niemand konnte sie öffnen.
--
-- Im Zweierchat geht ein Dokument denselben verschlossenen Weg wie ein Foto
-- (Schema 175, „.amk.jpg“) und braucht nichts Neues. In Gruppen und Unterthemen
-- liegt es offen im Behälter AMD1 (gemeinsam/krypto.js, dokumentEinpacken) unter
-- „.dok.jpg“: beim Medienspeicher immer application/octet-stream, nie eine Seite
-- oder ein Bild.
--
-- Der Constraint nimmt die neue Endung NUR in messages/, NUR als octet-stream
-- und NUR bis 10 MB + Zuschlag an. Alles andere bleibt wie in 175.
--
-- Reihenfolge: nach 175. VOR dem Ausliefern von Server und App einspielen.
-- Wer 115 oder 175 neu einspielt, muss 183 nachziehen. Keine neue Tabelle,
-- keine Funktion, keine Rechte.
-- ===========================================================================

begin;

alter table public.medien_objekte drop constraint if exists medien_objekte_typ_check;
alter table public.medien_objekte add constraint medien_objekte_typ_check check (
  case when pfad ~* '\.(amk|dok)\.jpg$'
    then typ = 'application/octet-stream' and pfad ~ '^messages/[A-Za-z0-9._-]+\.(amk|dok)\.jpg$' and bytes <= 10486016
    else typ in ('image/jpeg','image/png','image/webp','video/mp4','audio/mp4')
  end
);

commit;
