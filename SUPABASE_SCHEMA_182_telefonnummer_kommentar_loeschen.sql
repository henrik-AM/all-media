-- =====================================================================
-- 182 · OF Allein 1 · 24.12.2026
--   A. Telefonnummer ändern scheiterte mit 42501 (telefonbuch_schluessel)
--   B. Kommentare unter dem eigenen Beitrag löschen (Henrik, 23.12.2026: ja)
--
-- Nach 181. Beliebig oft einspielbar.
-- Probe: app/test/_probe182.js
-- =====================================================================

-- ---------------------------------------------------------------------
--  A. Telefonnummer
-- ---------------------------------------------------------------------
/*
 * profiles_telefonbuch_idx (Schema 87) rechnet den Schlüssel der Nummer aus.
 * Postgres prüft das Recht auf eine Indexfunktion bei dem, der die Zeile
 * schreibt, und authenticated darf public.telefonbuch_schluessel nicht
 * ausführen. Jede Änderung der Nummer schlug deshalb fehl, andere
 * Profiländerungen immer dann, wenn die neue Zeilenfassung auf eine andere
 * Seite kam (kein HOT-Update).
 *
 * Das Recht an der Funktion in public bleibt entzogen: Schema 87 will, dass
 * niemand sie über die Schnittstelle aufruft, und prüft das selbst. Der Index
 * nutzt stattdessen eine Fassung in intern. Dieses Schema ist über PostgREST
 * nicht erreichbar. SECURITY DEFINER, damit kein weiteres Recht (Schema
 * extensions, nummer_vergleichsform) beim Schreibenden nötig ist.
 */
create or replace function intern.telefonbuch_schluessel(nummer text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$ select public.telefonbuch_schluessel(nummer) $$;

revoke all on function intern.telefonbuch_schluessel(text) from public, anon;
grant execute on function intern.telefonbuch_schluessel(text) to authenticated, service_role;

do $$
begin
  if coalesce(pg_get_indexdef(to_regclass('public.profiles_telefonbuch_idx')), '')
     not like '%intern.telefonbuch_schluessel(phone)%' then
    drop index if exists public.profiles_telefonbuch_idx;
    create index profiles_telefonbuch_idx
      on public.profiles (intern.telefonbuch_schluessel(phone))
      where phone is not null and phone <> '';
  end if;
end $$;

/*
 * personen_vorschlaege() vergleicht über denselben Ausdruck. Ohne diese
 * Anpassung fände der Planer den Index nicht mehr. Geändert wird nur der eine
 * Ausdruck in der Fassung, die gerade gilt.
 */
do $$
declare
  def text := pg_get_functiondef('public.personen_vorschlaege(text,integer)'::regprocedure);
begin
  if def not like '%intern.telefonbuch_schluessel(p.phone)%' then
    if def not like '%public.telefonbuch_schluessel(p.phone) = t.schluessel%' then
      raise exception 'personen_vorschlaege: Vergleich mit dem Adressbuch nicht gefunden';
    end if;
    execute replace(def, 'public.telefonbuch_schluessel(p.phone)', 'intern.telefonbuch_schluessel(p.phone)');
  end if;
end $$;

-- ---------------------------------------------------------------------
--  B. Kommentare unter dem eigenen Beitrag
-- ---------------------------------------------------------------------
/*
 * Zweite erlaubende Regel neben „Eigenen Kommentar loeschen" (Schema 19).
 * Die einschränkenden Regeln (nur_freigegebene, nicht_ausgeblendet) gelten
 * weiter für beide: Ein von der Moderation ausgeblendeter Kommentar bleibt.
 */
drop policy if exists "Kommentar unter eigenem Beitrag loeschen" on public.comments;
create policy "Kommentar unter eigenem Beitrag loeschen" on public.comments
  for delete to authenticated
  using (exists (select 1 from public.posts p
                  where p.id = comments.post_id and p.user_id = (select auth.uid())));

/*
 * Eine Meldung bleibt Beleg, auch wenn der Kommentar gelöscht wird.
 * inhalt_melden() hält den Text schon beim Melden fest. Der alte Weg (direktes
 * INSERT) schrieb nur {"weg":"alt"}; er bekommt den Text jetzt auch gleich.
 *
 * Die Sperre lässt ein gleichzeitiges Löschen warten: Entweder steht der Text
 * hier, oder der Kommentar war vorher weg, dann gibt es nichts zu melden.
 * Läuft nach meldung_vorbelegen (Schema 178), das den Beleg setzt
 * (Reihenfolge = Name). Wer den Kommentar nicht sehen kann, bekommt dieselbe
 * Antwort wie bei einem gelöschten, wie in inhalt_melden(). Beim Löschen selbst wird keine Meldung angefasst,
 * sonst sperrten Löschen und Moderation gegenläufig.
 */
create or replace function intern.meldung_kommentartext()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.comments;
begin
  if new.target_type = 'comment' and not (coalesce(new.beleg, '{}'::jsonb) ? 'text') then
    select * into k from public.comments c where c.id = new.target_id for share;
    if not found or k.moderiert_am is not null
       or (k.reply_to is not null and intern.kommentar_ausgeblendet(k.reply_to))
       or not public.beitrag_lesbar(k.post_id) then
      raise exception 'Dieser Kommentar ist nicht mehr da' using errcode = '22023';
    end if;
    new.beleg := coalesce(new.beleg, '{}'::jsonb)
      || jsonb_build_object('text', k.text, 'beitrag', k.post_id, 'erstellt', k.created_at);
  end if;
  return new;
end $$;
revoke all on function intern.meldung_kommentartext() from public, anon, authenticated;

drop trigger if exists meldung_vorbelegen_text on public.reports;
create trigger meldung_vorbelegen_text before insert on public.reports
  for each row execute function intern.meldung_kommentartext();

-- Meldungen von früher einmal nachtragen, solange der Kommentar noch da ist. Auch
-- entschiedene: Eine Beschwerde kann sie wieder öffnen.
update public.reports r
   set beleg = r.beleg || jsonb_build_object('text', k.text, 'beitrag', k.post_id, 'erstellt', k.created_at)
  from public.comments k
 where r.target_type = 'comment' and r.target_id = k.id
   and r.beleg ->> 'weg' = 'alt' and not (r.beleg ? 'text');

-- ---------------------------------------------------------------------
--  Selbstprüfung
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated', 'public.telefonbuch_schluessel(text)', 'execute') then
    raise exception 'public.telefonbuch_schluessel ist von außen aufrufbar';
  end if;
  if exists (select 1
               from pg_index i
               join pg_depend d on d.classid = 'pg_class'::regclass and d.objid = i.indexrelid
                               and d.refclassid = 'pg_proc'::regclass
              where i.indrelid = 'public.profiles'::regclass
                and not has_function_privilege('authenticated', d.refobjid, 'execute')) then
    raise exception 'Ein Index auf profiles braucht eine Funktion, die authenticated nicht ausführen darf';
  end if;
end $$;

notify pgrst, 'reload schema';
