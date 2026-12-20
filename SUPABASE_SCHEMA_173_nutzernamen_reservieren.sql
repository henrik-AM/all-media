-- ===========================================================================
-- All Media — Schema 173: Nutzernamen reservieren (19.12.2026)
--
-- Kasten G15-7 (Generelles Feedback 15.12.2026, Idee ID-1312-17):
--   „WhatsApp: Nutzernamen schon reservierbar … vllt bezahltes All Media Pro
--    Abo einführen, welches diese Funktion beinhaltet oder für einmal Zahlung“
--   Vault: 02 Projekte/All Media/Feedback/All-Media-Feedback-15-12-Kaesten.md
--
-- REGEL (7.1)
--
--   * Jedes Konto (App und Website teilen dasselbe Konto und denselben
--     Benutzernamen) darf höchstens EINEN Wunschnamen reservieren.
--   * Dauer: intern.handle_reservierung_dauer() = 30 Tage. Danach ist der
--     Name ohne weiteres Zutun wieder frei (geprüft wird immer gilt_bis > now(),
--     abgelaufene Zeilen räumt die nächste Reservierung oder Übernahme weg).
--   * Freigabe: jederzeit durch das Konto selbst; der Name ist sofort frei.
--   * Übernahme: nur das reservierende Konto kann den Namen als Benutzernamen
--     setzen. Mit der Übernahme endet die Reservierung; der alte Name wird frei
--     wie bei jeder Namensänderung.
--   * Kostenlos. All Media Pro / Einmalzahlung bleiben Entscheidungsoptionen
--     (mehr Namen, längere Dauer); hier ist nichts davon gebaut.
--
-- SCHUTZ (7.2, 7.3)
--
--   Jeder Weg, der einen Benutzernamen vergibt, achtet auf fremde
--   Reservierungen: handle_frei, handle_aendern, handle_new_user,
--   freier_handle und — für direkte UPDATEs auf profiles.handle, die die
--   Regel „Eigenes Profil aendern“ zulässt — der Auslöser
--   handle_reservierung_pruefen.
--   Alle Wege nehmen dieselbe Transaktionssperre je Name
--   (intern.handle_sperrschluessel), damit Reservieren und Umbenennen
--   desselben Namens nie gleichzeitig durchgehen. Dazu eindeutige Indizes
--   auf name und user_id als zweite Sicherung.
--
-- ERSETZT (Kette in SUPABASE_REIHENFOLGE.md)
--
--   handle_frei      ← Schema 39 (Bremse bleibt)
--   handle_aendern   ← Schema 4
--   handle_new_user  ← Schema 34 (Telefonnummer-Logik bleibt unverändert)
--   freier_handle    ← Schema 3
--   intern.datenauskunft ← Schema 167, nur am Anker um eine Zeile ergänzt
--
-- Alles idempotent.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1. Tabelle
-- ---------------------------------------------------------------------------
create table if not exists public.handle_reservierungen (
  name        text primary key,                 -- ohne @, Form wie handle_normal()
  id          uuid not null default gen_random_uuid(),  -- R2/3: je Reservierung neu
  user_id     uuid not null references public.profiles(id) on delete cascade,
  erstellt_am timestamptz not null default now(),
  gilt_bis    timestamptz not null,
  constraint handle_reservierungen_name_gueltig check (public.handle_gueltig(name))
);

-- Höchstens eine Reservierung je Konto (auch eine abgelaufene Zeile zählt,
-- bis sie weggeräumt ist — das erledigt handle_reservieren selbst).
alter table public.handle_reservierungen add column if not exists id uuid not null default gen_random_uuid();

create unique index if not exists handle_reservierungen_ein_name_je_konto
  on public.handle_reservierungen (user_id);

alter table public.handle_reservierungen enable row level security;

drop policy if exists nur_freigegebene on public.handle_reservierungen;
create policy nur_freigegebene on public.handle_reservierungen as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

-- Lesen nur die eigene; Schreiben nur über die Funktionen unten.
drop policy if exists eigene_lesen on public.handle_reservierungen;
create policy eigene_lesen on public.handle_reservierungen for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.handle_reservierungen from public, anon, authenticated;
grant select on public.handle_reservierungen to authenticated;
grant all on public.handle_reservierungen to service_role;


-- ---------------------------------------------------------------------------
-- 2. Hilfen (intern, nicht über PostgREST erreichbar)
-- ---------------------------------------------------------------------------
create or replace function intern.handle_reservierung_dauer()
returns interval
language sql
immutable
as $$ select interval '30 days' $$;

-- Ein Schlüssel je Name für pg_advisory_xact_lock.
create or replace function intern.handle_sperrschluessel(p_name text)
returns bigint
language sql
immutable
as $$ select hashtextextended('handle:' || public.handle_normal(p_name), 173) $$;

-- Ist der Name für jemand anderen als p_konto gültig reserviert?
-- p_konto null = für jeden fremd (Registrierung, Erzeugung).
create or replace function intern.handle_reserviert_fremd(p_name text, p_konto uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  -- clock_timestamp(): nach einem Sperrwartepunkt zählt die echte Uhrzeit (R1/3).
  select exists (
    select 1 from public.handle_reservierungen r
     where r.name = public.handle_normal(p_name)
       and r.gilt_bis > clock_timestamp()
       and (p_konto is null or r.user_id <> p_konto)
  )
$$;

revoke execute on function intern.handle_reservierung_dauer() from public, anon;
revoke execute on function intern.handle_sperrschluessel(text) from public, anon;
revoke execute on function intern.handle_reserviert_fremd(text, uuid) from public, anon;
grant execute on function intern.handle_reservierung_dauer() to authenticated, service_role;
grant execute on function intern.handle_sperrschluessel(text) to authenticated, service_role;
grant execute on function intern.handle_reserviert_fremd(text, uuid) to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- 3. Auslöser: kein Konto setzt einen fremd reservierten Namen
-- ---------------------------------------------------------------------------
-- Gilt für jede Rolle (auch für security-definer-Funktionen), deshalb ohne
-- current_user-Bedingung. Die eigene Reservierung passt durch und endet hier.
create or replace function intern.handle_reservierung_pruefen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if tg_op = 'UPDATE' and new.handle is not distinct from old.handle then
    return new;
  end if;
  if new.handle is null then
    return new;
  end if;
  v_name := public.handle_normal(new.handle);
  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));
  if intern.handle_reserviert_fremd(v_name, new.id) then
    raise exception 'Dieser Benutzername ist reserviert.' using errcode = 'P0001';
  end if;
  -- R1/4: Ein nicht (mehr) freigegebenes Konto übernimmt seine Reservierung nicht.
  if auth.uid() = new.id and not (select public.konto_freigegeben())
     and exists (select 1 from public.handle_reservierungen
                  where name = v_name and user_id = new.id and gilt_bis > clock_timestamp()) then
    raise exception 'Dein Konto ist noch nicht freigegeben.' using errcode = 'P0001';
  end if;
  -- Eigene Reservierung ist mit der Übernahme verbraucht; abgelaufene
  -- fremde Zeilen für diesen Namen gleich mit wegräumen.
  delete from public.handle_reservierungen
   where name = v_name
     and (user_id = new.id or gilt_bis <= clock_timestamp());
  return new;
end;
$$;

revoke execute on function intern.handle_reservierung_pruefen() from public, anon;

-- R1/5: Jeder Benutzername steht in kanonischer Form (klein, mit @, ohne
-- Leerraum). Dann ist der exakte Vergleich `handle = '@' || handle_normal(x)`
-- überall gleichbedeutend mit dem normalisierten. Bestand 20.12.2026: 0 Abweichungen.
alter table public.profiles drop constraint if exists profiles_handle_kanonisch;
alter table public.profiles add constraint profiles_handle_kanonisch check (
  handle is null or handle = '@' || public.handle_normal(handle)
);

drop trigger if exists handle_reservierung_pruefen on public.profiles;
create trigger handle_reservierung_pruefen
  before insert or update of handle on public.profiles
  for each row execute function intern.handle_reservierung_pruefen();


-- ---------------------------------------------------------------------------
-- 4. handle_frei (Ausgang Schema 39): auch „reserviert“
-- ---------------------------------------------------------------------------
create or replace function public.handle_frei(eingabe text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text := public.handle_normal(eingabe);
  wer    uuid := auth.uid();
begin
  if not public.takt_pruefen('handle_frei', 30, interval '1 hour') then
    return jsonb_build_object(
      'frei', false,
      'grund', 'zu_viele',
      'meldung', 'Zu viele Prüfungen von diesem Anschluss. Bitte versuche es später noch einmal.'
    );
  end if;

  if not public.handle_gueltig(v_name) then
    return jsonb_build_object(
      'frei', false,
      'grund', 'ungueltig',
      'meldung', 'Drei bis vierundzwanzig Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.'
    );
  end if;

  if exists (select 1 from public.profiles where handle = '@' || v_name) then
    return jsonb_build_object(
      'frei', false,
      'grund', 'vergeben',
      'meldung', 'Dieser Benutzername ist schon vergeben.'
    );
  end if;

  -- Schema 173: fremd reserviert gilt wie vergeben; die eigene Reservierung
  -- ist für das eigene Konto frei (und wird so angezeigt).
  -- R2/5: Ohne Kontofreigabe zählt auch die eigene Reservierung als „reserviert“.
  if wer is not null and not (select public.konto_freigegeben()) then
    wer := null;
  end if;

  if intern.handle_reserviert_fremd(v_name, wer) then
    return jsonb_build_object(
      'frei', false,
      'grund', 'reserviert',
      'meldung', 'Dieser Benutzername ist reserviert.'
    );
  end if;

  if wer is not null and exists (
    select 1 from public.handle_reservierungen
     where name = v_name and user_id = wer and gilt_bis > clock_timestamp()
  ) then
    return jsonb_build_object('frei', true, 'handle', '@' || v_name, 'eigene_reservierung', true);
  end if;

  return jsonb_build_object('frei', true, 'handle', '@' || v_name);
end;
$$;

comment on function public.handle_frei(text) is
  'Ja/Nein, ob ein Benutzername frei ist (auch: fremd reserviert = nicht frei, Schema 173). Fuer die Registrierung, deshalb auch ohne Anmeldung. Gebremst auf 30 je Stunde und Anschluss (Schema 39).';

revoke all on function public.handle_frei(text) from public;
grant execute on function public.handle_frei(text) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- 5. handle_aendern (Ausgang Schema 4): Sperre + Reservierung
-- ---------------------------------------------------------------------------
create or replace function public.handle_aendern(eingabe text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text := public.handle_normal(eingabe);
  wer    uuid := auth.uid();
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;

  if not public.handle_gueltig(v_name) then
    return jsonb_build_object(
      'ok', false,
      'meldung', 'Drei bis vierundzwanzig Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.'
    );
  end if;

  -- R1/2: Sperrreihenfolge wie beim direkten UPDATE (Auslöser): erst die
  -- eigene Profilzeile, dann der Name. Sonst können sich beide Wege verklemmen.
  perform 1 from public.profiles where id = wer for no key update;
  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));

  if exists (select 1 from public.profiles where handle = '@' || v_name and id <> wer) then
    return jsonb_build_object('ok', false, 'meldung', 'Dieser Benutzername ist schon vergeben.');
  end if;

  if intern.handle_reserviert_fremd(v_name, wer) then
    return jsonb_build_object('ok', false, 'grund', 'reserviert', 'meldung', 'Dieser Benutzername ist reserviert.');
  end if;

  -- Der Auslöser handle_reservierung_pruefen beendet eine eigene Reservierung.
  update public.profiles set handle = '@' || v_name, updated_at = now() where id = wer;
  return jsonb_build_object('ok', true, 'handle', '@' || v_name);
end;
$$;

revoke all on function public.handle_aendern(text) from public, anon;
grant execute on function public.handle_aendern(text) to authenticated;


-- ---------------------------------------------------------------------------
-- 6. freier_handle (Ausgang Schema 3): erzeugte Namen meiden Reservierungen
-- ---------------------------------------------------------------------------
create or replace function public.freier_handle(wunsch text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  basis    text;
  kandidat text;
  zaehler  int := 1;
begin
  -- Nur Buchstaben, Ziffern, Punkt und Unterstrich; alles andere fliegt raus.
  basis := lower(regexp_replace(coalesce(wunsch, ''), '[^a-zA-Z0-9._]', '', 'g'));
  basis := trim(both '.' from basis);
  if basis = '' then
    basis := 'nutzer';
  end if;
  basis := left(basis, 24);

  kandidat := '@' || basis;
  while exists (select 1 from public.profiles where handle = kandidat)
        or intern.handle_reserviert_fremd(kandidat, null) loop
    zaehler := zaehler + 1;
    kandidat := '@' || basis || zaehler::text;
    -- Reißleine, damit die Schleife unter keinen Umständen hängen bleibt.
    if zaehler > 9999 then
      kandidat := '@' || basis || substr(md5(random()::text), 1, 6);
      exit;
    end if;
  end loop;

  return kandidat;
end;
$$;

revoke execute on function public.freier_handle(text) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 7. handle_new_user (Ausgang Schema 34): reservierter Wunsch → Ersatzname
-- ---------------------------------------------------------------------------
-- Nur der Namensteil ändert sich. Ohne diese Prüfung fiele der Insert in den
-- exception-Block und das Konto stünde ohne Profil da.
-- R2/1: Ein gültiger, freier, gesperrter Ersatzname. `versuch` > 1 hängt einen
-- Zufallsteil an. Die Basis wird so gekürzt, dass jeder Kandidat die Regel
-- handle_gueltig (3–24 Zeichen, Anfang/Ende alphanumerisch) erfüllt.
create or replace function intern.handle_ersatz(wunsch text, email text, versuch int)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  basis    text;
  kandidat text;
  runde    int := 0;
begin
  basis := lower(regexp_replace(coalesce(nullif(wunsch, ''), split_part(coalesce(email, ''), '@', 1)), '[^a-zA-Z0-9._]', '', 'g'));
  basis := regexp_replace(basis, '\.{2,}', '.', 'g');
  basis := left(basis, 16);
  basis := regexp_replace(basis, '^[._]+|[._]+$', '', 'g');
  if char_length(basis) < 3 then
    basis := 'nutzer';
  end if;
  loop
    runde := runde + 1;
    kandidat := case when versuch <= 1 and runde = 1 then basis
                     when runde < 50 and versuch <= 1 then basis || runde::text
                     else basis || substr(md5(random()::text || clock_timestamp()::text), 1, 6) end;
    continue when not public.handle_gueltig(kandidat);
    -- R3/1: Ersatznamen nur per try-Sperre. Hält eine andere Registrierung die
    -- Sperre, nächster Kandidat — so wartet jede Registrierung höchstens auf
    -- eine einzige Sperre (den Wunschnamen) und es entsteht kein Zyklus.
    if not pg_try_advisory_xact_lock(intern.handle_sperrschluessel(kandidat)) then
      if runde > 200 then
        raise exception 'Kein freier Ersatzname gefunden';
      end if;
      continue;
    end if;
    exit when not exists (select 1 from public.profiles where handle = '@' || kandidat)
          and not intern.handle_reserviert_fremd(kandidat, null);
    if runde > 200 then
      raise exception 'Kein freier Ersatzname gefunden';
    end if;
  end loop;
  return '@' || kandidat;
end;
$$;

revoke execute on function intern.handle_ersatz(text, text, int) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  wunsch  text := public.handle_normal(new.raw_user_meta_data ->> 'handle');
  anzeige text;
  final   text;
  nummer  text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  versuch int;
  fehler_constraint text;
begin
  anzeige := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(wunsch, ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Neues Konto'
  );

  if public.handle_gueltig(wunsch) then
    perform pg_advisory_xact_lock(intern.handle_sperrschluessel(wunsch));
  end if;

  if public.handle_gueltig(wunsch)
     and not exists (select 1 from public.profiles where handle = '@' || wunsch)
     and not intern.handle_reserviert_fremd(wunsch, null) then
    final := '@' || wunsch;
  else
    final := intern.handle_ersatz(wunsch, new.email, 1);
  end if;

  /*
   * Eine schon vergebene Nummer wird weggelassen, nicht abgewiesen (Schema 34).
   * Ohne diese Pruefung schlaegt der Eindeutigkeits-Index
   * `profiles_phone_einmalig` zu, der insert faellt in den exception-Block,
   * und das Konto stuende ganz ohne Profil da.
   */
  if nummer is not null and exists (
    select 1
      from public.profiles p
     where p.phone is not null
       and p.phone <> ''
       and public.nummer_vergleichsform(p.phone) = public.nummer_vergleichsform(nummer)
  ) then
    raise warning 'Telefonnummer für % ist schon vergeben und wurde nicht übernommen', new.id;
    nummer := null;
  end if;

  /*
   * R2/1: Gleichzeitige Vergabe desselben Namens oder derselben Nummer führt
   * zu einem neuen Versuch (anderer Name bzw. ohne Nummer), nicht mehr zu
   * einem stillen Konto ohne Profil. Ein Fehler, der auch nach fünf Versuchen
   * bleibt, bricht die Registrierung ab (Auth-Zeile wird mit zurückgerollt).
   */
  for versuch in 1..5 loop
    begin
      insert into public.profiles (id, handle, name, phone)
      values (new.id, final, anzeige, nummer)
      on conflict (id) do nothing;
      return new;
    exception
      when unique_violation then
        get stacked diagnostics fehler_constraint = constraint_name;
        if fehler_constraint like 'profiles_phone%' then
          raise warning 'Telefonnummer für % gleichzeitig vergeben, ohne Nummer angelegt', new.id;
          nummer := null;
        else
          final := intern.handle_ersatz(wunsch, new.email, versuch + 1);
        end if;
      when raise_exception then
        -- Auslöser handle_reservierung_pruefen: inzwischen reserviert.
        final := intern.handle_ersatz(wunsch, new.email, versuch + 1);
    end;
  end loop;
  raise exception 'Profil für % konnte nicht angelegt werden', new.id;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 8. Die Funktionen für App und Website
-- ---------------------------------------------------------------------------
create or replace function public.handle_reservieren(eingabe text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text := public.handle_normal(eingabe);
  wer    uuid := auth.uid();
  eigen  public.handle_reservierungen;
  bis    timestamptz;
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'grund', 'abgemeldet', 'meldung', 'Nicht angemeldet.');
  end if;
  if not (select public.konto_freigegeben()) then
    return jsonb_build_object('ok', false, 'grund', 'nicht_freigegeben', 'meldung', 'Dein Konto ist noch nicht freigegeben.');
  end if;
  if not public.handle_gueltig(v_name) then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig',
      'meldung', 'Drei bis vierundzwanzig Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.');
  end if;

  -- R2/2: gleiche Sperrreihenfolge wie Umbenennen: Profilzeile, dann Name.
  perform 1 from public.profiles where id = wer for no key update;
  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));

  if exists (select 1 from public.profiles where handle = '@' || v_name and id = wer) then
    return jsonb_build_object('ok', false, 'grund', 'eigener', 'meldung', 'Das ist schon dein Benutzername.');
  end if;
  if exists (select 1 from public.profiles where handle = '@' || v_name) then
    return jsonb_build_object('ok', false, 'grund', 'vergeben', 'meldung', 'Dieser Benutzername ist schon vergeben.');
  end if;

  -- Abgelaufenes wegräumen: diesen Namen (gleich von wem) und das eigene Konto.
  delete from public.handle_reservierungen
   where gilt_bis <= clock_timestamp() and (name = v_name or user_id = wer);

  if intern.handle_reserviert_fremd(v_name, wer) then
    return jsonb_build_object('ok', false, 'grund', 'reserviert', 'meldung', 'Dieser Benutzername ist reserviert.');
  end if;

  select * into eigen from public.handle_reservierungen where user_id = wer;
  if found then
    if eigen.name = v_name then
      return jsonb_build_object('ok', true, 'handle', '@' || eigen.name, 'gilt_bis', eigen.gilt_bis, 'id', eigen.id);
    end if;
    return jsonb_build_object('ok', false, 'grund', 'schon_reserviert',
      'meldung', 'Du hast schon @' || eigen.name || ' reserviert. Gib ihn zuerst frei.');
  end if;

  bis := clock_timestamp() + intern.handle_reservierung_dauer();
  begin
    insert into public.handle_reservierungen (name, user_id, gilt_bis) values (v_name, wer, bis)
    returning * into eigen;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'grund', 'reserviert', 'meldung', 'Dieser Benutzername ist reserviert.');
  end;
  return jsonb_build_object('ok', true, 'handle', '@' || v_name, 'gilt_bis', bis, 'id', eigen.id);
end;
$$;

create or replace function public.meine_handle_reservierung()
returns jsonb
language sql
volatile
security definer set search_path = public
as $$
  select jsonb_build_object('handle', '@' || r.name, 'gilt_bis', r.gilt_bis, 'id', r.id)
    from public.handle_reservierungen r
   where r.user_id = auth.uid() and r.gilt_bis > clock_timestamp()
     and (select public.konto_freigegeben())
$$;

-- R1/3: Freigeben und Übernehmen nennen den Namen, den die Oberfläche zeigt.
-- Unter der Namenssperre wird geprüft, dass genau diese Reservierung noch
-- gilt; sonst „geändert“ und die Oberfläche lädt neu.
drop function if exists public.handle_reservierung_freigeben();
drop function if exists public.handle_reservierung_uebernehmen();
drop function if exists public.handle_reservierung_freigeben(text);
drop function if exists public.handle_reservierung_uebernehmen(text);

-- R2/3: zusätzlich die Reservierungs-ID, damit eine alte Anzeige nach
-- Freigabe und erneuter Reservierung desselben Namens nichts trifft.
create or replace function public.handle_reservierung_freigeben(erwartet text, reservierung uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  wer    uuid := auth.uid();
  v_name text := public.handle_normal(erwartet);
  n      int;
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  if not public.handle_gueltig(v_name) then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig', 'meldung', 'Unbekannte Reservierung.');
  end if;
  -- Freigeben ist Aufräumen: auch für nicht (mehr) freigegebene Konten erlaubt.
  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));
  delete from public.handle_reservierungen where user_id = wer and name = v_name and id = reservierung;
  get diagnostics n = row_count;
  if n = 0 then
    return jsonb_build_object('ok', false, 'grund', 'geaendert',
      'meldung', 'Diese Reservierung gibt es nicht mehr. Die Anzeige wurde aktualisiert.');
  end if;
  return jsonb_build_object('ok', true, 'freigegeben', true);
end;
$$;

create or replace function public.handle_reservierung_uebernehmen(erwartet text, reservierung uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  wer    uuid := auth.uid();
  v_name text := public.handle_normal(erwartet);
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  if not (select public.konto_freigegeben()) then
    return jsonb_build_object('ok', false, 'grund', 'nicht_freigegeben', 'meldung', 'Dein Konto ist noch nicht freigegeben.');
  end if;
  if not public.handle_gueltig(v_name) then
    return jsonb_build_object('ok', false, 'grund', 'keine', 'meldung', 'Du hast keine gültige Reservierung.');
  end if;
  -- Gleiche Reihenfolge wie handle_aendern: Profilzeile, dann Name.
  perform 1 from public.profiles where id = wer for no key update;
  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));
  if not exists (select 1 from public.handle_reservierungen
                  where user_id = wer and name = v_name and id = reservierung and gilt_bis > clock_timestamp()) then
    return jsonb_build_object('ok', false, 'grund', 'keine',
      'meldung', 'Diese Reservierung gibt es nicht mehr. Die Anzeige wurde aktualisiert.');
  end if;
  return public.handle_aendern(v_name);
end;
$$;

revoke execute on function public.handle_reservieren(text) from public, anon;
revoke execute on function public.meine_handle_reservierung() from public, anon;
revoke execute on function public.handle_reservierung_freigeben(text, uuid) from public, anon;
revoke execute on function public.handle_reservierung_uebernehmen(text, uuid) from public, anon;
grant execute on function public.handle_reservieren(text) to authenticated;
grant execute on function public.meine_handle_reservierung() to authenticated;
grant execute on function public.handle_reservierung_freigeben(text, uuid) to authenticated;
grant execute on function public.handle_reservierung_uebernehmen(text, uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- 9. Datenauskunft (Schema 167): die eigene Reservierung gehört dazu
-- ---------------------------------------------------------------------------
do $anker$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  anker constant text := $a$('einwilligungen',       'einwilligungen',          'user_id',     '{}')$a$;
begin
  if position('handle_reservierungen' in d) > 0 then
    return;
  end if;
  if position(anker in d) = 0 then
    raise exception 'Schema 173: Anker in intern.datenauskunft nicht gefunden';
  end if;
  d := replace(d, anker, anker || $a$,
      -- Schema 173: reservierter Benutzername.
      ('benutzername_reservierung', 'handle_reservierungen', 'user_id', '{}')$a$);
  execute d;
end
$anker$;
