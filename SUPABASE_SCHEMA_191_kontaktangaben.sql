-- ===========================================================================
--  All Media — Schema 191: Eigene Angaben zu Kontakten, Nummer in Kontaktkarten
--  Messenger-Feedback (Dezember 2026) Kasten 5 · Stand 25.12.2026
--
--  1. contacts: Geburtstag, E-Mail, Adresse, Firma. Sie stehen in der eigenen
--     Zeile neben spitzname und notiz: Die Regel „Eigene Kontakte“ zeigt sie
--     nur dem Konto, das sie eingetragen hat, nie der eingetragenen Person.
--     Auskunft, Zurücksetzen und Kontolöschung nehmen die Zeile schon mit.
--  2. kontakt_speichern(): alles aus „Bearbeiten“ in einem Schritt, damit
--     „Speichern“ nie nur halb gelingt. kontakt_entfernen() ebenso.
--     Beide laufen mit den Rechten des Aufrufers (RLS gilt).
--  3. kontaktkarten_nummern(): Telefonnummer zu Kontaktkarten im Messenger.
--     Nur mit Freigabe der geteilten Person (Einstellung
--     nummerWeitergeben = 'an', Auslieferung aus) und nur, wenn der Absender
--     ihre Nummer selbst hat. Die Nummer steht nie in der Nachricht.
--  4. Datenauskunft nennt auch die eigenen Kontaktbilder (fehlten bisher).
--  5. Datenschutz Fassung 9.
--
--  Nach 190, VOR der App. Idempotent, ohne begin/commit.
--  Wird intern.datenauskunft, bunny_medium_referenziert oder intern.medien_zum_loeschen_vormerken neu eingespielt → diese Datei erneut.
-- ===========================================================================

-- ------------------------------------------------------------- 1. Angaben --

alter table public.contacts add column if not exists geburtstag text;
alter table public.contacts add column if not exists email      text;
alter table public.contacts add column if not exists adresse    text;
alter table public.contacts add column if not exists firma      text;

-- Geburtstag mit Jahr (JJJJ-MM-TT) oder ohne (--MM-TT).
create or replace function intern.geburtstag_gueltig(p text) returns boolean
language plpgsql immutable set search_path = pg_catalog as $$
begin
  if p !~ '^(\d{4}|-)-\d{2}-\d{2}$' then return false; end if;
  -- Ohne Jahr gilt ein Schaltjahr, sonst fehlte der 29. Februar.
  perform make_date(case when p like '--%' then 2000 else left(p, 4)::int end,
                    substr(right(p, 5), 1, 2)::int, right(p, 2)::int);
  return p like '--%' or left(p, 4)::int >= 1900;
exception when others then
  return false;
end $$;
-- Die Prüfregel läuft mit den Rechten des Schreibenden.
revoke execute on function intern.geburtstag_gueltig(text) from public, anon;
grant  execute on function intern.geburtstag_gueltig(text) to authenticated, service_role;

alter table public.contacts drop constraint if exists contacts_angaben_check;
alter table public.contacts add constraint contacts_angaben_check check (
      (geburtstag is null or intern.geburtstag_gueltig(geburtstag))
  and (email   is null or (char_length(email) between 3 and 254 and email ~ '^[^\s@]+@[^\s@]+$'))
  and (adresse is null or char_length(adresse) between 1 and 300)
  and (firma   is null or char_length(firma)   between 1 and 120));

-- ------------------------------------------- 2. Speichern und Entfernen --

/*
 * p_konto: das Konto, das die Oberfläche zeigt. Nach einem Kontowechsel darf
 * ein noch laufendes Speichern nicht beim anderen Konto landen.
 * p_bild: null = Bild bleibt, '' = entfernen, sonst neue Adresse.
 * p_chat/p_favorit: null = Favorit bleibt.
 */
create or replace function public.kontakt_speichern(
  p_konto uuid, p_kontakt uuid, p_angaben jsonb, p_bild text default null, p_chat uuid default null, p_favorit boolean default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  update public.contacts c set
      spitzname  = nullif(btrim(p_angaben ->> 'spitzname'), ''),
      notiz      = nullif(btrim(p_angaben ->> 'notiz'), ''),
      geburtstag = nullif(btrim(p_angaben ->> 'geburtstag'), ''),
      email      = nullif(btrim(p_angaben ->> 'email'), ''),
      adresse    = nullif(btrim(p_angaben ->> 'adresse'), ''),
      firma      = nullif(btrim(p_angaben ->> 'firma'), '')
   where c.user_id = ich and c.contact_id = p_kontakt and c.status = 'friend';
  if not found then
    raise exception 'Diese Person steht nicht in deinen Kontakten.' using errcode = 'P0002';
  end if;

  if p_bild = '' then
    delete from public.kontakt_bilder b where b.owner_id = ich and b.kontakt_id = p_kontakt;
  elsif p_bild is not null then
    insert into public.kontakt_bilder as b (owner_id, kontakt_id, media_url) values (ich, p_kontakt, p_bild)
    on conflict (owner_id, kontakt_id) do update set media_url = excluded.media_url;
  end if;

  if p_chat is not null and p_favorit is not null then
    update public.chat_members m set is_favorite = p_favorit where m.chat_id = p_chat and m.user_id = ich;
    if not found then
      raise exception 'Diesen Chat gibt es nicht mehr.' using errcode = 'P0002';
    end if;
  end if;
end $$;
revoke execute on function public.kontakt_speichern(uuid, uuid, jsonb, text, uuid, boolean) from public, anon;
grant  execute on function public.kontakt_speichern(uuid, uuid, jsonb, text, uuid, boolean) to authenticated;

create or replace function public.kontakt_entfernen(p_konto uuid, p_kontakt uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  -- Das eigene Kontaktbild nimmt der Auslöser kontaktbild_mitnehmen mit.
  delete from public.contacts c where c.user_id = ich and c.contact_id = p_kontakt and c.status = 'friend';
  if not found then
    raise exception 'Diese Person steht nicht in deinen Kontakten.' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.kontakt_entfernen(uuid, uuid) from public, anon;
grant  execute on function public.kontakt_entfernen(uuid, uuid) to authenticated;

-- Endet ein Kontakt (entfernt oder im Messenger blockiert), geht auch das eigene Bild.
create or replace function intern.kontaktbild_mitnehmen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.kontakt_bilder b where b.owner_id = old.user_id and b.kontakt_id = old.contact_id;
  return null;
end $$;
revoke execute on function intern.kontaktbild_mitnehmen() from public, anon, authenticated;
drop trigger if exists kontaktbild_mitnehmen on public.contacts;
create trigger kontaktbild_mitnehmen after delete on public.contacts
  for each row execute function intern.kontaktbild_mitnehmen();

-- Ersetzte und entfernte Kontaktbilder zum Löschen vormerken (Weg aus 177/187:
-- gelöscht wird erst, wenn nichts mehr auf die Datei zeigt).
create or replace function intern.kontaktbild_datei_vormerken() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pfad text;
begin
  if tg_op = 'UPDATE' and new.media_url = old.media_url then return null; end if;
  if not public.medien_adresse_gueltig(old.media_url) then return null; end if;
  v_pfad := pg_catalog.substr(old.media_url, pg_catalog.length(public.medien_adresse('')) + 1);
  if v_pfad not like 'avatars/%' then return null; end if;
  insert into public.medien_loeschauftraege (pfad, bunny, speicher_id, frist)
  values (v_pfad,
          exists (select 1 from public.medien_objekte m where m.pfad = v_pfad),
          (select o.id from storage.objects o where o.bucket_id = 'media' and o.name = v_pfad),
          true)
  on conflict (pfad) do nothing;
  return null;
end $$;
revoke execute on function intern.kontaktbild_datei_vormerken() from public, anon, authenticated;
drop trigger if exists kontaktbild_datei_vormerken on public.kontakt_bilder;
create trigger kontaktbild_datei_vormerken after delete or update of media_url on public.kontakt_bilder
  for each row execute function intern.kontaktbild_datei_vormerken();

-- Hochgeladen, aber nie gespeichert: Nach einer Stunde geht die Datei weg,
-- außer dann zeigt etwas auf sie. Nur eigene Dateien.
create or replace function public.kontaktbild_vormerken(p_konto uuid, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  ich    uuid := auth.uid();
  v_pfad text;
  v_bunny boolean;
  v_id   uuid;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if p_url is null or not public.medien_adresse_gueltig(p_url) then
    raise exception 'Ungültige Adresse' using errcode = '22023';
  end if;
  v_pfad  := pg_catalog.substr(p_url, pg_catalog.length(public.medien_adresse('')) + 1);
  v_bunny := exists (select 1 from public.medien_objekte m where m.pfad = v_pfad and m.owner_id = ich);
  select o.id into v_id from storage.objects o
   where o.bucket_id = 'media' and o.name = v_pfad and (o.owner_id = ich::text or o.owner = ich);
  if v_pfad not like 'avatars/%' or (not v_bunny and v_id is null) then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  insert into public.medien_loeschauftraege (pfad, bunny, speicher_id, frist, hochladen_bis)
  values (v_pfad, v_bunny, v_id, true, now() + interval '1 hour')
  on conflict (pfad) do nothing;
end $$;
revoke execute on function public.kontaktbild_vormerken(uuid, text) from public, anon;
grant  execute on function public.kontaktbild_vormerken(uuid, text) to authenticated;

-- Sperrreihenfolge: Entfernen und Speichern sperren Kontakt → Bild → Löschauftrag.
-- Die Kontolöschung begann beim Löschauftrag; gleichzeitig ergab das 40P01.
do $$
declare d text;
begin
  d := pg_get_functiondef('intern.medien_zum_loeschen_vormerken(uuid)'::regprocedure);
  if position('kontakt_bilder' in d) = 0 then
    d := replace(d, 'insert into public.medien_loeschauftraege (pfad, bunny, speicher_id)' || chr(10) || '    select coalesce',
      '-- Schema 191: erst Kontakte und Kontaktbilder, dann Löschaufträge.' || chr(10) ||
      '  perform 1 from public.contacts c where c.user_id = ich order by c.contact_id for update;' || chr(10) ||
      '  perform 1 from public.kontakt_bilder b where b.owner_id = ich order by b.kontakt_id for update;' || chr(10) || chr(10) ||
      '  insert into public.medien_loeschauftraege (pfad, bunny, speicher_id)' || chr(10) || '    select coalesce');
    if position('kontakt_bilder' in d) = 0 then raise exception 'medien_zum_loeschen_vormerken: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- --------------------------------------------- 3. Nummer in Kontaktkarten --

/*
 * Nachricht → Nummer. Ein Konto kann contact_user_id frei setzen; darum zählt
 * nicht die Karte, sondern ob der Absender die Nummer kennt (dieselbe
 * Bedingung wie meine_kontaktnummern) UND die geteilte Person das Weitergeben
 * erlaubt hat. Alles wird bei jedem Lesen neu geprüft: Schaltet sie es aus,
 * verschwindet die Nummer auch aus alten Karten.
 */
create or replace function public.kontaktkarten_nummern(p_nachrichten uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
begin
  if ich is null or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_nachrichten), 0) > 200 then
    raise exception 'Zu viele Karten auf einmal.' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_object_agg(m.id::text, p.phone)
      from public.messages m
      join public.chats c on c.id = m.chat_id and c.bereich = 'messenger'
      join public.chat_members ich_m on ich_m.chat_id = m.chat_id and ich_m.user_id = ich
      join public.profiles p on p.id = m.contact_user_id
     where m.id = any (p_nachrichten)
       and nullif(p.phone, '') is not null
       and m.deleted_at is null and m.moderiert_am is null
       and (m.selbstloeschung_am is null or m.selbstloeschung_am > now())
       and (ich_m.geleert_bis is null or m.created_at > ich_m.geleert_bis)
       and not exists (select 1 from public.nachrichten_verborgen v where v.message_id = m.id and v.user_id = ich)
       and exists (select 1 from public.user_settings s
                    where s.user_id = p.id and s.schluessel = 'nummerWeitergeben' and s.wert = 'an')
       and exists (select 1 from public.contacts k
                    where k.user_id = p.id and k.contact_id = m.sender_id and k.status = 'friend' and k.herkunft = 'nummer')
       and not exists (select 1 from public.blocks b
                        where (b.user_id = p.id and b.blocked_user_id in (ich, m.sender_id))
                           or (b.blocked_user_id = p.id and b.user_id in (ich, m.sender_id)))
  ), '{}'::jsonb);
end $$;
revoke execute on function public.kontaktkarten_nummern(uuid[]) from public, anon;
grant  execute on function public.kontaktkarten_nummern(uuid[]) to authenticated;

-- ------------------------------------------- 4. Datenauskunft, Verweise --

do $$
declare d text;
begin
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('kontakt_bilder' in d) = 0 then
    d := replace(d, '(''folge_ich'',',
      '(''kontaktbilder'', ''kontakt_bilder'', ''owner_id'', ''{}''),' || chr(10) || '      (''folge_ich'',');
    if position('kontakt_bilder' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;

  -- Ein noch benutztes Kontaktbild darf der Löschauftrag nie mitnehmen.
  d := pg_get_functiondef('public.bunny_medium_referenziert(text)'::regprocedure);
  if position('kontakt_bilder' in d) = 0 then
    d := replace(d, 'or exists(select 1 from public.sammlungen where',
      'or exists(select 1 from public.kontakt_bilder where media_url=public.medien_adresse(p_pfad))' || chr(10) ||
      '    or exists(select 1 from public.sammlungen where');
    if position('kontakt_bilder' in d) = 0 then raise exception 'bunny_medium_referenziert: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ------------------------------------------------ 5. Datenschutz Fassung 9 --

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 9, '788cbca0372bd410', 'kenntnis', '2026-12-25')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 9
 where e.dokument = 'datenschutz' and e.version = 8 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 9)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('anon', 'public.contacts', 'select')
     or has_function_privilege('anon', 'public.kontakt_speichern(uuid,uuid,jsonb,text,uuid,boolean)', 'execute')
     or has_function_privilege('anon', 'public.kontakt_entfernen(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.kontaktbild_vormerken(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.kontaktkarten_nummern(uuid[])', 'execute') then
    raise exception 'Schema 191: Rechte zu weit';
  end if;
  if (select count(*) from pg_policy where polrelid = 'public.contacts'::regclass and polpermissive) <> 1 then
    raise exception 'Schema 191: contacts hat eine zweite offene Regel';
  end if;
end $$;

notify pgrst, 'reload schema';
