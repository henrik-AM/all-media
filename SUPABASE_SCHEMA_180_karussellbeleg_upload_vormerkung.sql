-- ===========================================================================
-- Schema 180 – Belege gemeldeter Karussells und vorgemerkte Bunny-Uploads
-- ===========================================================================
-- Datum:  23.12.2026
-- Anlass: Reste aus Schema 177 („Konto löschen“, Paket 2).
--
-- 1. Der Beleg einer Meldung nannte nur media_url, also das erste Bild. Nahm
--    der Autor danach ein anderes Bild aus dem Karussell, galt dessen Datei als
--    unbenutzt: Er durfte sie löschen, und mit dem Konto ging sie sowieso.
--    Jetzt hält ein Auslöser beim Eingang der Meldung ALLE Dateien des Beitrags
--    in beleg.medien_alle fest (Liste von Adressen, in der Reihenfolge des
--    Beitrags, Vorschaubild zuletzt). beleg.medien bleibt, wie es war.
--    Ein eigener Auslöser statt einer neuen Fassung von inhalt_melden() und
--    meldung_vorbelegen(): Beide Wege laufen durch ihn, und die Funktionen
--    dürfen sich unabhängig davon ändern (Schema 178).
-- 2. Vier Leser kannten nur beleg.medien: Löschrecht (175), Löschaufträge und
--    Löschsperre im Speicher (177), Ansicht der Moderation (102).
-- 3. Bunny-Uploads: Endete der Server zwischen Upload und Datenbankzeile, blieb
--    die Datei für immer liegen. Der Server merkt den Pfad jetzt VOR dem Upload
--    in medien_loeschauftraege vor. medien_upload_abschliessen() legt die Zeile an
--    und nimmt die Vormerkung in derselben Transaktion zurück. Sonst räumt
--    der stündliche Lauf die Datei nach einer Stunde weg.
--
-- Ersetzt bunny_medium_referenziert() aus 175, medien_loeschauftraege_holen()
-- und intern.medium_ist_beleg() aus 177, gemeldetes_medium() aus 102. Wer eine
-- davon neu einspielt, muss dieses Schema nachziehen.
-- VOR dem Server ausliefern; der alte Server läuft damit weiter.
-- Probe: app/test/_probe180.js
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Alle Dateien eines gemeldeten Beitrags festhalten
-- ---------------------------------------------------------------------------
create or replace function intern.beleg_enthaelt(p_beleg jsonb, p_adresse text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_beleg->>'medien' = p_adresse, false) or coalesce(p_beleg->'medien_alle' ? p_adresse, false);
$$;
revoke execute on function intern.beleg_enthaelt(jsonb, text) from public, anon, authenticated;

create or replace function intern.beitrag_medien(p_medien jsonb, p_media_url text, p_thumbnail_url text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(x.adresse order by x.nr), '[]'::jsonb)
    from (select y.adresse, min(y.nr) as nr
            from (select m.wert->>'url' as adresse, m.nr
                    from jsonb_array_elements(case when jsonb_typeof(p_medien) = 'array' then p_medien else '[]'::jsonb end)
                         with ordinality m(wert, nr)
                  union all select p_media_url, 0
                  union all select p_thumbnail_url, 1000000) y
           where y.adresse is not null and y.adresse <> ''
           group by y.adresse) x;
$$;
revoke execute on function intern.beitrag_medien(jsonb, text, text) from public, anon, authenticated;

create or replace function intern.meldung_medien_festhalten() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  alle jsonb;
begin
  if new.target_type is distinct from 'post' or new.target_id is null then return new; end if;
  -- Erst das Profil des Autors, dann der Beitrag: dieselbe Reihenfolge wie beim
  -- Löschen des Kontos. Umgekehrt (der Fremdschlüssel ziel_profil sperrt das
  -- Profil erst beim Einfügen) blockierten sich beide (40P01).
  perform 1 from public.profiles pr
    where pr.id = (select p.user_id from public.posts p where p.id = new.target_id) for key share;
  -- for share: Ein gleichzeitiges Bearbeiten wartet, bis die Meldung steht. Danach
  -- sieht das Löschrecht den Beleg.
  select intern.beitrag_medien(p.medien, p.media_url, p.thumbnail_url) into alle
    from public.posts p where p.id = new.target_id
     -- Wie inhalt_melden(): Wer den Beitrag nicht sehen kann, hält auch keine Bilder fest (alter Weg).
     and public.beitrag_lesbar(p.id)
     for share;
  -- Auch eine leere Liste zählt: Es gab nichts (Sichtbares) festzuhalten.
  new.beleg := coalesce(new.beleg, '{}'::jsonb) || jsonb_build_object('medien_alle', coalesce(alle, '[]'::jsonb));
  return new;
end $$;
revoke execute on function intern.meldung_medien_festhalten() from public, anon, authenticated;
-- Auslöser laufen nach Namen: nach meldung_vorbelegen, das den Beleg beim alten Weg neu setzt.
drop trigger if exists meldung_vorbelegen_medien on public.reports;
create trigger meldung_vorbelegen_medien before insert on public.reports
  for each row execute function intern.meldung_medien_festhalten();

-- Kein Nachtrag für ältere Meldungen: Der Beitrag kann seither geändert sein,
-- seine heutigen Bilder wären ein falscher Beleg. Live waren am 23.12.2026 keine
-- Beitragsmeldungen offen.

-- ---------------------------------------------------------------------------
-- 2. Die vier Leser
-- ---------------------------------------------------------------------------
-- Fassung 175.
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
    or exists(select 1 from public.reports r where intern.beleg_enthaelt(r.beleg,public.medien_adresse(p_pfad))
                and (r.status='eingegangen' or r.kategorie='kindesmissbrauch'));
$$;
-- Wie Schema 134: niemand ruft sie direkt auf (Orakel über Unsichtbares).
revoke execute on function public.bunny_medium_referenziert(text) from public, anon, authenticated;

-- Fassung 177.
create or replace function intern.medium_ist_beleg(p_pfad text)
returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.reports r
                  where intern.beleg_enthaelt(r.beleg, public.medien_adresse(p_pfad))
                    and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'));
end $$;
revoke execute on function intern.medium_ist_beleg(text) from public, anon;
grant execute on function intern.medium_ist_beleg(text) to authenticated;

-- Fassung 102.
create or replace function public.gemeldetes_medium(pfad text)
returns boolean
language sql stable security definer set search_path = public as $$
  select public.ist_moderator()
     and exists (select 1 from public.reports r
                  where r.status = 'eingegangen' and r.kategorie <> 'kindesmissbrauch'
                    and intern.beleg_enthaelt(r.beleg, public.medien_adresse(pfad)));
$$;
revoke execute on function public.gemeldetes_medium(text) from public, anon;
grant execute on function public.gemeldetes_medium(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Uploads vormerken
-- ---------------------------------------------------------------------------
alter table public.medien_loeschauftraege add column if not exists hochladen_bis timestamptz;

-- Fassung 177, dazu hochladen_bis und alle Bilder des Belegs.
create or replace function public.medien_loeschauftraege_holen(p_anzahl integer default 50)
returns table (pfad text, bunny boolean, speicher boolean, fassung integer)
language sql volatile security definer set search_path = public as $$
  with faellig as (
    select a.pfad from public.medien_loeschauftraege a
     where (a.zuletzt is null or a.zuletzt < now() - interval '2 minutes')
       -- Vorgemerkter Upload: erst, wenn er sicher zu Ende ist.
       and (a.hochladen_bis is null or a.hochladen_bis < now())
       and not exists (select 1 from public.reports r
                        where (intern.beleg_enthaelt(r.beleg, public.medien_adresse(a.pfad))
                               -- meldungen (177) hält alle heutigen Bilder des Beitrags. Nötig nur, wo der
                               -- Beleg sie nicht genau nennt; bei Kindesmissbrauch bleibt vorsorglich alles.
                               or (r.id = any (a.meldungen)
                                   and (r.kategorie = 'kindesmissbrauch' or not coalesce(r.beleg ? 'medien_alle', false))))
                          and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'))
     order by a.versuche, a.angelegt, a.pfad
     limit least(greatest(coalesce(p_anzahl, 50), 1), 200)
     for update of a skip locked
  )
  update public.medien_loeschauftraege a set versuche = a.versuche + 1, fassung = a.fassung + 1, zuletzt = now()
    from faellig f where a.pfad = f.pfad
  returning a.pfad,
    -- Nie eine Datei, deren Zeile einem lebenden Konto gehört.
    a.bunny and not exists (select 1 from public.medien_objekte m where m.pfad = a.pfad and m.konto_geloescht_am is null),
    exists (select 1 from storage.objects o where o.id = a.speicher_id and o.bucket_id = 'media' and o.name = a.pfad),
    a.fassung;
$$;
revoke execute on function public.medien_loeschauftraege_holen(integer) from public, anon, authenticated;
grant execute on function public.medien_loeschauftraege_holen(integer) to service_role;

-- Der Server ruft das unmittelbar vor dem Upload. Eine Stunde liegt weit über
-- der Zeitgrenze des Uploads (120 s): Der Auftrag trifft nie eine Datei, die
-- gerade erst ankommt. Pfade mit Zeile und wartende Löschaufträge bleiben unberührt.
create or replace function public.medien_upload_vormerken(p_pfad text)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_pfad is null or p_pfad !~ '^(messages|stories|avatars|posts|insights|ptt)/[0-9a-f-]{36}-[A-Za-z0-9._-]+$'
     or exists (select 1 from public.medien_objekte m where m.pfad = p_pfad) then
    return false;
  end if;
  insert into public.medien_loeschauftraege (pfad, bunny, hochladen_bis)
    values (p_pfad, true, now() + interval '1 hour')
  on conflict (pfad) do nothing;
  return found;
end $$;
revoke execute on function public.medien_upload_vormerken(text) from public, anon, authenticated;
grant execute on function public.medien_upload_vormerken(text) to service_role;

-- Nach dem Upload: Vormerkung zurücknehmen und Zeile anlegen, beides oder nichts.
-- false, wenn die Vormerkung fehlt oder der Aufräumlauf sie schon abgeholt hat
-- (er sperrt dieselbe Zeile): Dann ist die Datei weg oder wird gerade gelöscht.
create or replace function public.medien_upload_abschliessen(
  p_pfad text, p_owner uuid, p_typ text, p_bytes bigint, p_sha256 text, p_sekunden double precision default null)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from public.medien_loeschauftraege
   where pfad = p_pfad and hochladen_bis is not null and speicher_id is null and zuletzt is null;
  if not found then return false; end if;
  insert into public.medien_objekte (pfad, owner_id, typ, bytes, sha256, sekunden)
    values (p_pfad, p_owner, p_typ, p_bytes, p_sha256, p_sekunden);
  return true;
end $$;
revoke execute on function public.medien_upload_abschliessen(text, uuid, text, bigint, text, double precision) from public, anon, authenticated;
grant execute on function public.medien_upload_abschliessen(text, uuid, text, bigint, text, double precision) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Eine einzelne Datei löschen
-- ---------------------------------------------------------------------------
-- Zwischen medium_loeschrecht() und dem Löschen bei Bunny konnte die Datei noch in
-- einen Beitrag kommen und gemeldet werden. Der Server markiert sie deshalb vorher:
-- Ab dann liest sie niemand mehr (bunny_ursprung_frei), also auch nicht über einen
-- Beitrag, der erst jetzt entsteht. 'neu' = jetzt markiert, 'schon' = war es bereits,
-- null = nicht seine Datei oder inzwischen verwendet.
create or replace function public.medien_loeschen_beginnen(p_pfad text, p_owner uuid)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  vorher timestamptz;
begin
  select m.geloescht_am into vorher from public.medien_objekte m
   where m.pfad = p_pfad and m.owner_id = p_owner for update;
  -- Eigene Anweisung: sieht auch, was während des Wartens auf die Sperre dazukam.
  if not found or public.bunny_medium_referenziert(p_pfad) then return null; end if;
  if vorher is not null then return 'schon'; end if;
  update public.medien_objekte set geloescht_am = now() where pfad = p_pfad;
  return 'neu';
end $$;
revoke execute on function public.medien_loeschen_beginnen(text, uuid) from public, anon, authenticated;
grant execute on function public.medien_loeschen_beginnen(text, uuid) to service_role;

-- Bunny hat nicht gelöscht: Marke zurück, die Datei bleibt sichtbar und löschbar.
create or replace function public.medien_loeschen_abbrechen(p_pfad text, p_owner uuid)
returns void
language sql volatile security definer set search_path = public as $$
  update public.medien_objekte set geloescht_am = null
   where pfad = p_pfad and owner_id = p_owner and konto_geloescht_am is null;
$$;
revoke execute on function public.medien_loeschen_abbrechen(text, uuid) from public, anon, authenticated;
grant execute on function public.medien_loeschen_abbrechen(text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Selbstprüfung
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['public.medien_upload_vormerken(text)','public.medien_loeschauftraege_holen(integer)',
                           'public.bunny_medium_referenziert(text)','intern.beleg_enthaelt(jsonb,text)',
                           'intern.beitrag_medien(jsonb,text,text)','intern.meldung_medien_festhalten()',
                           'public.medien_upload_abschliessen(text,uuid,text,bigint,text,double precision)',
                           'public.medien_loeschen_beginnen(text,uuid)','public.medien_loeschen_abbrechen(text,uuid)'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then
      raise exception 'Schema 180: % ist für Clients aufrufbar', f;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.gemeldetes_medium(text)', 'execute') then
    raise exception 'Schema 180: gemeldetes_medium ist anonym aufrufbar';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
