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
  user_id     uuid not null references public.profiles(id) on delete cascade,
  erstellt_am timestamptz not null default now(),
  gilt_bis    timestamptz not null,
  constraint handle_reservierungen_name_gueltig check (public.handle_gueltig(name))
);

-- Höchstens eine Reservierung je Konto (auch eine abgelaufene Zeile zählt,
-- bis sie weggeräumt ist — das erledigt handle_reservieren selbst).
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
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.handle_reservierungen r
     where r.name = public.handle_normal(p_name)
       and r.gilt_bis > now()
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
  -- Eigene Reservierung ist mit der Übernahme verbraucht; abgelaufene
  -- fremde Zeilen für diesen Namen gleich mit wegräumen.
  delete from public.handle_reservierungen
   where name = v_name
     and (user_id = new.id or gilt_bis <= now());
  return new;
end;
$$;

revoke execute on function intern.handle_reservierung_pruefen() from public, anon;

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
  if intern.handle_reserviert_fremd(v_name, wer) then
    return jsonb_build_object(
      'frei', false,
      'grund', 'reserviert',
      'meldung', 'Dieser Benutzername ist reserviert.'
    );
  end if;

  if wer is not null and exists (
    select 1 from public.handle_reservierungen
     where name = v_name and user_id = wer and gilt_bis > now()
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

revoke execute on function public.freier_handle(text) from public, anon;


-- ---------------------------------------------------------------------------
-- 7. handle_new_user (Ausgang Schema 34): reservierter Wunsch → Ersatzname
-- ---------------------------------------------------------------------------
-- Nur der Namensteil ändert sich. Ohne diese Prüfung fiele der Insert in den
-- exception-Block und das Konto stünde ohne Profil da.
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
    final := public.freier_handle(
      coalesce(nullif(wunsch, ''), split_part(coalesce(new.email, ''), '@', 1))
    );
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

  begin
    insert into public.profiles (id, handle, name, phone)
    values (new.id, final, anzeige, nummer)
    on conflict (id) do nothing;
  exception when others then
    raise warning 'Profil für % konnte nicht angelegt werden: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon;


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

  perform pg_advisory_xact_lock(intern.handle_sperrschluessel(v_name));

  if exists (select 1 from public.profiles where handle = '@' || v_name and id = wer) then
    return jsonb_build_object('ok', false, 'grund', 'eigener', 'meldung', 'Das ist schon dein Benutzername.');
  end if;
  if exists (select 1 from public.profiles where handle = '@' || v_name) then
    return jsonb_build_object('ok', false, 'grund', 'vergeben', 'meldung', 'Dieser Benutzername ist schon vergeben.');
  end if;

  -- Abgelaufenes wegräumen: diesen Namen (gleich von wem) und das eigene Konto.
  delete from public.handle_reservierungen
   where gilt_bis <= now() and (name = v_name or user_id = wer);

  if intern.handle_reserviert_fremd(v_name, wer) then
    return jsonb_build_object('ok', false, 'grund', 'reserviert', 'meldung', 'Dieser Benutzername ist reserviert.');
  end if;

  select * into eigen from public.handle_reservierungen where user_id = wer;
  if found then
    if eigen.name = v_name then
      return jsonb_build_object('ok', true, 'handle', '@' || eigen.name, 'gilt_bis', eigen.gilt_bis);
    end if;
    return jsonb_build_object('ok', false, 'grund', 'schon_reserviert',
      'meldung', 'Du hast schon @' || eigen.name || ' reserviert. Gib ihn zuerst frei.');
  end if;

  bis := now() + intern.handle_reservierung_dauer();
  begin
    insert into public.handle_reservierungen (name, user_id, gilt_bis) values (v_name, wer, bis);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'grund', 'reserviert', 'meldung', 'Dieser Benutzername ist reserviert.');
  end;
  return jsonb_build_object('ok', true, 'handle', '@' || v_name, 'gilt_bis', bis);
end;
$$;

create or replace function public.meine_handle_reservierung()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('handle', '@' || r.name, 'gilt_bis', r.gilt_bis)
    from public.handle_reservierungen r
   where r.user_id = auth.uid() and r.gilt_bis > now()
$$;

create or replace function public.handle_reservierung_freigeben()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  wer uuid := auth.uid();
  n   int;
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  delete from public.handle_reservierungen where user_id = wer;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'freigegeben', n > 0);
end;
$$;

create or replace function public.handle_reservierung_uebernehmen()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  wer    uuid := auth.uid();
  v_name text;
begin
  if wer is null then
    return jsonb_build_object('ok', false, 'meldung', 'Nicht angemeldet.');
  end if;
  select name into v_name from public.handle_reservierungen
   where user_id = wer and gilt_bis > now();
  if v_name is null then
    return jsonb_build_object('ok', false, 'grund', 'keine', 'meldung', 'Du hast keine gültige Reservierung.');
  end if;
  return public.handle_aendern(v_name);
end;
$$;

revoke execute on function public.handle_reservieren(text) from public, anon;
revoke execute on function public.meine_handle_reservierung() from public, anon;
revoke execute on function public.handle_reservierung_freigeben() from public, anon;
revoke execute on function public.handle_reservierung_uebernehmen() from public, anon;
grant execute on function public.handle_reservieren(text) to authenticated;
grant execute on function public.meine_handle_reservierung() to authenticated;
grant execute on function public.handle_reservierung_freigeben() to authenticated;
grant execute on function public.handle_reservierung_uebernehmen() to authenticated;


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
