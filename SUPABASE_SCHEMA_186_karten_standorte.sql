-- =====================================================================
-- SUPABASE_SCHEMA_186_karten_standorte.sql — 24.12.2026
--
-- Messenger-Feedback (Dezember 2026) Kasten 12: echte Standorte auf der
-- Friend-Map. Henriks Entscheidung F1 (23.12.2026): Vorgabe aus, Dauer, genau
-- oder ungefähr, Nadel verschwindet nach 24 Stunden, unter 18 nur befristet
-- (höchstens 24 Stunden) und nur für Kontakte, Eltern sehen die Einstellung,
-- nicht den Ort.
--
-- 1. intern.karten_standorte: eine Zeile je Konto = die laufende Freigabe
--    samt letztem Ort. Keine Zeile = aus. Kein Verlauf, kein Realtime, kein
--    Clientrecht; Zugang nur über die Funktionen unten.
-- 2. Lesen prüft bei JEDEM Aufruf: Freigabe gilt, Ort jünger als 24 Stunden,
--    Konto frei, gegenseitiger Kontakt, Stufe „Standort“, keine Blockierung.
--    Gegenseitig, weil sich jeder selbst als Kontakt eines anderen eintragen
--    kann (Regel „Eigene Kontakte“): die Zeile des Betrachters allein beweist
--    nichts.
-- 3. Ohne bekanntes Geburtsdatum gilt die Regel für unter 18.
-- 4. friend_pins (Prozentwerte, nie echte Orte) wird geleert und gesperrt. Die
--    Tabelle selbst bleibt lesbar, solange ältere App-Stände sie beim Start
--    abfragen; ohne sie lüden diese gar nichts mehr.
-- 5. Datenschutz Fassung 7 (Muster wie 179). ZUSAMMEN mit dem Ausliefern des
--    neuen Texts einspielen.
--
-- Nach 185/184. Idempotent, ohne begin/commit.
-- 106 neu eingespielt → meine_kinder() von hier nachziehen; 47/62/85/87/88/139
-- → Abschnitt 4; 167/173/174/178 → Abschnitt 3.
-- =====================================================================


-- ---------------------------------------------------------------- 1: Tabelle

create table if not exists intern.karten_standorte (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  id        uuid not null default gen_random_uuid(),
  genau     boolean not null default false,
  beginn    timestamptz not null default now(),
  bis       timestamptz,
  lat       double precision check (lat between -90 and 90),
  lng       double precision check (lng between -180 and 180),
  geaendert timestamptz,
  check ((lat is null) = (lng is null) and (lat is null) = (geaendert is null))
);

alter table intern.karten_standorte enable row level security;
revoke all on intern.karten_standorte from public, anon, authenticated;
drop policy if exists nur_freigegebene on intern.karten_standorte;
create policy nur_freigegebene on intern.karten_standorte as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));


-- ---------------------------------------------------------------- 2: Regeln

/** Unter 18 oder ohne bekanntes Geburtsdatum. */
create or replace function intern.standort_unter_18(p_konto uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce(
    coalesce(
      (select public.alter_in_jahren(k.geburtsdatum) from public.konto_alter k
        where k.user_id = p_konto and k.geburtsdatum is not null),
      (select public.alter_in_jahren(p.geburtsdatum) from public.profiles p
        where p.id = p_konto and p.geburtsdatum is not null)
    ) < 18, true);
end;
$$;

/** Wann diese Freigabe endet; `infinity` = bis man sie beendet. Unter 18 nie später als 24 Stunden nach Beginn. */
create or replace function intern.karte_standort_ende(p_konto uuid, p_beginn timestamptz, p_bis timestamptz)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
begin
  if intern.standort_unter_18(p_konto) then
    return least(coalesce(p_bis, 'infinity'::timestamptz), p_beginn + interval '24 hours');
  end if;
  return coalesce(p_bis, 'infinity'::timestamptz);
end;
$$;

/** Darf p_betrachter den Kartenort von p_eigner sehen? */
create or replace function intern.karte_standort_erlaubt(p_eigner uuid, p_betrachter uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return p_eigner is not null and p_betrachter is not null and p_eigner <> p_betrachter
    and public.konto_stand(p_eigner) = 'frei'
    and exists (select 1 from public.contacts k
                 where k.user_id = p_eigner and k.contact_id = p_betrachter and k.status = 'friend')
    and exists (select 1 from public.contacts k
                 where k.user_id = p_betrachter and k.contact_id = p_eigner and k.status = 'friend')
    -- Blockiert in irgendeinem Bereich genügt.
    and not exists (select 1 from public.blocks b
                     where (b.user_id = p_eigner and b.blocked_user_id = p_betrachter)
                        or (b.user_id = p_betrachter and b.blocked_user_id = p_eigner))
    and public.sichtbar_fuer(p_eigner, 'standort', p_betrachter)
    -- F1: Eltern-Konten sehen die Einstellung, nicht den Ort des Kindes. Gilt,
    -- solange die Verknüpfung besteht, auch über den 18. Geburtstag hinaus.
    and not exists (select 1 from public.konto_alter a
                     where a.user_id = p_eigner and a.eltern_id = p_betrachter);
end;
$$;

revoke execute on function intern.standort_unter_18(uuid),
  intern.karte_standort_ende(uuid, timestamptz, timestamptz),
  intern.karte_standort_erlaubt(uuid, uuid) from public, anon, authenticated;

/**
 * p_konto nennt das Konto, für das der Client fragt: Beim Kontowechsel trägt er
 * schon die neue Sitzung, während die Oberfläche noch das alte Konto zeigt.
 * Stimmt es nicht, gibt es nichts.
 */
/** Mein eigener Stand, einschließlich dessen, was andere sehen könnten. */
create or replace function public.karte_standort_stand(p_konto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ich  uuid := auth.uid();
  z    intern.karten_standorte;
  ende timestamptz;
  da   boolean;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  select * into z from intern.karten_standorte s where s.user_id = ich;
  ende := intern.karte_standort_ende(ich, z.beginn, z.bis);
  if z.user_id is null or ende <= now() then
    return jsonb_build_object('aktiv', false, 'unter_18', intern.standort_unter_18(ich));
  end if;
  da := z.geaendert > now() - interval '24 hours';
  return jsonb_build_object(
    'aktiv', true, 'unter_18', intern.standort_unter_18(ich), 'id', z.id, 'genau', z.genau,
    'bis', case when ende = 'infinity'::timestamptz then null else ende end,
    'rest_sekunden', case when ende < 'infinity'::timestamptz then floor(extract(epoch from ende - now()))::integer end,
    'lat', case when da then z.lat end, 'lng', case when da then z.lng end,
    'vor_sekunden', case when da then floor(extract(epoch from now() - z.geaendert))::integer end);
end;
$$;

/**
 * Freigabe beginnen oder ändern. Der bisherige Ort verfällt dabei immer.
 * p_vorher ist die Freigabe, die der Client zuletzt sah (null: keine). Gilt sie
 * nicht mehr, wurde inzwischen beendet oder woanders begonnen: ein verspäteter
 * Aufruf schaltet dann nichts wieder ein.
 */
create or replace function public.karte_standort_start(p_konto uuid, p_vorher uuid, p_genau boolean, p_minuten integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  da  uuid;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  if p_genau is null or p_minuten not in (60, 480, 1440) then
    raise exception 'Diese Auswahl gibt es nicht.' using errcode = '22023';
  end if;
  if p_minuten is null and intern.standort_unter_18(ich) then
    raise exception 'Unter 18 geht das Teilen höchstens 24 Stunden am Stück.' using errcode = '42501';
  end if;
  delete from intern.karten_standorte s
   where s.user_id = ich and intern.karte_standort_ende(ich, s.beginn, s.bis) <= now();
  select s.id into da from intern.karten_standorte s where s.user_id = ich for update;
  if da is distinct from p_vorher then
    raise exception 'Deine Freigabe hat sich inzwischen geändert. Bitte noch einmal.' using errcode = '55000';
  end if;
  insert into intern.karten_standorte as s (user_id, genau, bis)
  values (ich, p_genau, now() + make_interval(mins => p_minuten))
  on conflict (user_id) do update
    set id = gen_random_uuid(), genau = excluded.genau, bis = excluded.bis,
        -- Unter 18 verlängert eine Änderung die 24 Stunden nicht.
        beginn = case when intern.standort_unter_18(ich) then s.beginn else now() end,
        lat = null, lng = null, geaendert = null
    -- Zwei gleichzeitige Starts aus „aus“ fanden oben beide keine Zeile.
    where s.id is not distinct from p_vorher;
  if not found then
    raise exception 'Deine Freigabe hat sich inzwischen geändert. Bitte noch einmal.' using errcode = '55000';
  end if;
  return public.karte_standort_stand(ich);
end;
$$;

/**
 * Letzten Ort ersetzen: 'geschrieben', 'unveraendert' oder 'aus'. Nur UPDATE,
 * nie INSERT: ein verspäteter Aufruf nach dem Beenden legt nichts wieder an.
 * „Ungefähr“ rundet hier noch einmal, was auch immer ankommt.
 */
create or replace function public.karte_standort_schreiben(p_id uuid, p_lat double precision, p_lng double precision)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  z   intern.karten_standorte;
  la  double precision;
  ln  double precision;
  weg double precision;
begin
  if ich is null or not public.konto_freigegeben() then return 'aus'; end if;
  if p_lat is null or p_lng is null or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) then
    raise exception 'Ungültiger Ort' using errcode = '22023';
  end if;
  select * into z from intern.karten_standorte s where s.user_id = ich and s.id = p_id for update;
  if z.user_id is null or intern.karte_standort_ende(ich, z.beginn, z.bis) <= now() then return 'aus'; end if;
  if z.genau then
    la := round(p_lat::numeric, 4);
    ln := round(p_lng::numeric, 4);
  else
    la := round((round((p_lat / 0.05)::numeric) * 0.05), 2);
    ln := round((round((p_lng / 0.05)::numeric) * 0.05), 2);
  end if;
  -- Kontingent: nur nach merklicher Bewegung oder einigen Minuten.
  if z.geaendert > now() - interval '30 seconds' then return 'unveraendert'; end if;
  if z.geaendert > now() - interval '270 seconds' then
    weg := 111320 * sqrt(power(la - z.lat, 2) + power((ln - z.lng) * cos(radians(la)), 2));
    if weg < 100 then return 'unveraendert'; end if;
  end if;
  update intern.karten_standorte s set lat = la, lng = ln, geaendert = now() where s.user_id = ich and s.id = p_id;
  return 'geschrieben';
end;
$$;

/** Genau diese Freigabe beenden: löscht die Zeile samt Ort. Geht immer, auch bei ruhendem Konto. */
create or replace function public.karte_standort_beenden(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from intern.karten_standorte s where s.user_id = auth.uid() and s.id = p_id;
  return found;
end;
$$;

/**
 * Die Orte meiner Kontakte, soweit ich sie sehen darf. rest_sekunden steht nur
 * da, wenn die Freigabe in den nächsten zwei Minuten endet: dann blendet der
 * Client sie selbst pünktlich aus. Sonst geht das Ende niemanden etwas an.
 */
create or replace function public.karte_standorte_lesen(p_konto uuid)
returns table (user_id uuid, lat double precision, lng double precision, genau boolean, vor_sekunden integer, rest_sekunden integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then return; end if;
  return query
    select s.user_id, s.lat, s.lng, s.genau, floor(extract(epoch from now() - s.geaendert))::integer,
           case when e.ende < now() + interval '2 minutes'
                then floor(extract(epoch from e.ende - now()))::integer end
      from intern.karten_standorte s
      cross join lateral (select least(intern.karte_standort_ende(s.user_id, s.beginn, s.bis),
                                       s.geaendert + interval '24 hours') as ende) e
      join public.contacts k on k.user_id = ich and k.contact_id = s.user_id
     where s.lat is not null and e.ende > now()
       and intern.karte_standort_erlaubt(s.user_id, ich)
     order by s.geaendert desc;
end;
$$;

revoke execute on function public.karte_standort_stand(uuid), public.karte_standort_start(uuid, uuid, boolean, integer),
  public.karte_standort_schreiben(uuid, double precision, double precision),
  public.karte_standort_beenden(uuid), public.karte_standorte_lesen(uuid) from public, anon;
grant execute on function public.karte_standort_stand(uuid), public.karte_standort_start(uuid, uuid, boolean, integer),
  public.karte_standort_schreiben(uuid, double precision, double precision),
  public.karte_standort_beenden(uuid), public.karte_standorte_lesen(uuid) to authenticated;

/** Abgelaufenes löschen, nicht nur verstecken. */
create or replace function intern.karten_standorte_bereinigen()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from intern.karten_standorte s
   where intern.karte_standort_ende(s.user_id, s.beginn, s.bis) <= now();
  update intern.karten_standorte s set lat = null, lng = null, geaendert = null
   where s.geaendert <= now() - interval '24 hours';
end;
$$;
revoke execute on function intern.karten_standorte_bereinigen() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-karten-standorte-bereinigen', '* * * * *',
                     'select intern.karten_standorte_bereinigen()');


-- ---------------------------------------------------------------- 3: Eltern und Auskunft

-- Fassung aus Schema 106 plus 'standort': die Einstellung des Kindes, nie der
-- Ort und nicht, wer auf den Listen steht. Nur solange die Elternkontrolle
-- besteht (bildschirmzeit_eltern_von): danach zeigt die App das Menü nicht mehr.
create or replace function public.meine_kinder()
returns jsonb
language sql stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', k.user_id,
           'name', p.name,
           'handle', p.handle,
           'stand', public.konto_stand(k.user_id),
           'mindestalter', k.mindestalter,
           'grenze_am', case when k.geburtsdatum is not null
                             then (k.geburtsdatum + make_interval(years => k.mindestalter))::date end,
           'entschieden_am', k.entschieden_am,
           'widerrufbar', public.konto_stand(k.user_id) = 'frei'
                          and k.status = 'frei'
                          and (k.geburtsdatum is null
                               or public.alter_in_jahren(k.geburtsdatum) < k.mindestalter),
           'standort', case when public.bildschirmzeit_eltern_von(k.user_id) = auth.uid() then coalesce(
             (select jsonb_build_object('aktiv', true, 'genau', s.genau,
                       'bis', intern.karte_standort_ende(s.user_id, s.beginn, s.bis))
                from intern.karten_standorte s
               where s.user_id = k.user_id and intern.karte_standort_ende(s.user_id, s.beginn, s.bis) > now()),
             jsonb_build_object('aktiv', false))
             || jsonb_build_object('stufe', coalesce(
                  (select v.stufe from public.visibility_settings v
                    where v.user_id = k.user_id and v.bereich = 'standort'), 'alle')) end
         ) order by p.name), '[]'::jsonb)
    from public.konto_alter k
    join public.profiles p on p.id = k.user_id
   where k.eltern_id = auth.uid()
     and public.konto_freigegeben();
$$;
revoke execute on function public.meine_kinder() from public, anon;
grant execute on function public.meine_kinder() to authenticated;

do $$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
begin
  if position('karten_standort' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'',',
      '''standort_auf_der_karte'', (select to_jsonb(s) - ''user_id'' - ''id'' from intern.karten_standorte s where s.user_id = ich),
      ''telefonbuch_abgleich_anzahl'',');
    d := regexp_replace(d, '\n[^\n]*''friend_pins''[^\n]*', '');
    if position('karten_standort' in d) = 0 or position('friend_pins' in d) > 0 then
      raise exception 'datenauskunft: Anker nicht gefunden';
    end if;
    execute d;
  end if;
end $$;


-- ---------------------------------------------------------------- 4: Prozentwerte weg

do $$
declare
  d text;
begin
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('friend_pins' in d) > 0 then
    d := regexp_replace(d, 'delete from public\.friend_pins\s+where user_id = ziel;',
                           'delete from intern.karten_standorte where user_id = ziel;');
    if position('friend_pins' in d) > 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.starter_inhalte(uuid)'::regprocedure);
  if position('friend_pins' in d) > 0 then
    d := regexp_replace(d,
      '\n[^\n]*Eigener Punkt auf der Freundeskarte[^\n]*\n\s*insert into public\.friend_pins[^;]*;', '');
    if position('friend_pins' in d) > 0 then raise exception 'starter_inhalte: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

drop policy if exists "Eigenen Pin setzen" on public.friend_pins;
revoke insert, update, delete, truncate on public.friend_pins from anon, authenticated;
delete from public.friend_pins;


-- ---------------------------------------------------------------- 5: Datenschutz Fassung 7

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 7, 'c7b925ea90dcdb20', 'kenntnis', '2026-12-24')
on conflict (dokument, version) do nothing;

insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 7
 where e.dokument = 'datenschutz' and e.version = 6 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 7)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;


-- ---------------------------------------------------------------- Nachweis

do $$
begin
  if has_table_privilege('authenticated', 'intern.karten_standorte', 'select, insert, update, delete')
     or has_function_privilege('anon', 'public.karte_standorte_lesen(uuid)', 'execute')
     or has_table_privilege('authenticated', 'public.friend_pins', 'insert') then
    raise exception 'Schema 186: Rechte zu weit';
  end if;
  if exists (select 1 from public.friend_pins) then raise exception 'Schema 186: Prozentwerte übrig'; end if;
end $$;
