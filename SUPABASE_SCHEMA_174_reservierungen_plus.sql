-- ===========================================================================
-- Schema 174 – Nutzernamen reservieren: bis zu 5 (bezahlt) bzw. 8 mit Plus
-- ===========================================================================
-- Datum:  21.12.2026
-- Kasten: G15-7 „Nutzernamen reservieren“, Zeile 7.1 (Idee ID-1312-17)
-- Vault:  2.Gehirn.md/02 Projekte/All Media/Feedback/G15-7 – Nutzernamen reservieren.md
--
-- Henriks Entscheidung (21.12.2026):
--   * Normale Konten: bis zu 5 Reservierungen gleichzeitig, JEDE kostet einen
--     Betrag. Der Preis steht noch nicht fest – solange er fehlt, können
--     normale Konten nicht reservieren („Preis folgt“).
--   * All Media Plus (kostenpflichtige Version, nur Zusatzfunktionen, nichts
--     Wesentliches; Preis folgt): 8 Reservierungen enthalten, mehr gibt es nicht.
--   * Dauer 30 Tage (Schema 173). Längere Dauer gegen Aufpreis für Plus: später.
--
-- Diese Datei baut auf Schema 173 auf und ändert:
--   1. eine Reservierung je Konto → mehrere (Grenze in handle_reservieren)
--   2. intern.preise (Beträge, vorerst leer) und intern.preis()
--   3. public.plus_mitgliedschaften (nur Server/Verwaltung schreibt) + intern.ist_plus()
--   4. intern.handle_reservierung_kontingent()
--   5. handle_reservieren (Grenze, kostenlose Plus-Reservierungen, Preis)
--   6. meine_handle_reservierungen() (Liste + Kontingent); meine_handle_reservierung() bleibt
--   7. Datenauskunft: Plus-Mitgliedschaft
-- Ein Bezahlweg ist NICHT Teil dieser Datei: ohne Preis gibt es nichts zu bezahlen.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1. Mehrere Reservierungen je Konto
-- ---------------------------------------------------------------------------
drop index if exists public.handle_reservierungen_ein_name_je_konto;
create index if not exists handle_reservierungen_konto
  on public.handle_reservierungen (user_id, gilt_bis);


-- ---------------------------------------------------------------------------
-- 2. Preise (intern; ein Betrag NULL heißt „Preis folgt“)
-- ---------------------------------------------------------------------------
create table if not exists intern.preise (
  produkt      text primary key,
  betrag_cent  integer check (betrag_cent is null or betrag_cent >= 0),
  waehrung     text not null default 'EUR',
  beschreibung text not null,
  geaendert_am timestamptz not null default now()
);
revoke all on intern.preise from public, anon, authenticated;

insert into intern.preise (produkt, betrag_cent, beschreibung) values
  ('handle_reservierung',          null, 'Eine Reservierung eines Wunschnamens für 30 Tage (normale Konten)'),
  ('plus',                         null, 'All Media Plus (enthält 8 Reservierungen)'),
  ('handle_reservierung_laenger',  null, 'Längere Reservierungsdauer für Plus-Konten')
on conflict (produkt) do nothing;

create or replace function intern.preis(p_produkt text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select betrag_cent from intern.preise where produkt = p_produkt
$$;
revoke execute on function intern.preis(text) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 3. All Media Plus
-- ---------------------------------------------------------------------------
-- Schreiben nur über die Verwaltung (service_role / künftiger Bezahlweg).
-- gilt_bis NULL = unbefristet.
create table if not exists public.plus_mitgliedschaften (
  user_id  uuid primary key references public.profiles(id) on delete cascade,
  seit     timestamptz not null default now(),
  gilt_bis timestamptz,
  quelle   text not null default 'verwaltung'
);

alter table public.plus_mitgliedschaften enable row level security;
drop policy if exists nur_freigegebene on public.plus_mitgliedschaften;
create policy nur_freigegebene on public.plus_mitgliedschaften as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));
drop policy if exists eigene_lesen on public.plus_mitgliedschaften;
create policy eigene_lesen on public.plus_mitgliedschaften for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.plus_mitgliedschaften from public, anon, authenticated;
grant select on public.plus_mitgliedschaften to authenticated;
grant all on public.plus_mitgliedschaften to service_role;

create or replace function intern.ist_plus(p_konto uuid)
returns boolean
language sql
volatile
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.plus_mitgliedschaften
     where user_id = p_konto
       and (gilt_bis is null or gilt_bis > clock_timestamp())
  )
$$;
revoke execute on function intern.ist_plus(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 4. Kontingent je Konto
-- ---------------------------------------------------------------------------
-- grenze:    höchstens so viele gültige Reservierungen gleichzeitig
-- kostenlos: so viele davon sind im Tarif enthalten (Plus 8, sonst 0)
create or replace function intern.handle_reservierung_kontingent(p_konto uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  plus boolean := intern.ist_plus(p_konto);
begin
  return jsonb_build_object(
    'plus',       plus,
    'grenze',     case when plus then 8 else 5 end,
    'kostenlos',  case when plus then 8 else 0 end,
    'preis_cent', intern.preis('handle_reservierung'),
    'genutzt',    (select count(*) from public.handle_reservierungen
                    where user_id = p_konto and gilt_bis > clock_timestamp())
  );
end;
$$;
revoke execute on function intern.handle_reservierung_kontingent(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 5. Reservieren (Ausgangsfassung Schema 173)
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
  k      jsonb;
  preis  integer;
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

  -- Gleiche Sperrreihenfolge wie Umbenennen: Profilzeile, dann Name. Die
  -- Profilzeile serialisiert zugleich alle Reservierungen desselben Kontos,
  -- so kann die Grenze nicht durch gleichzeitige Anfragen überschritten werden.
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

  select * into eigen from public.handle_reservierungen where user_id = wer and name = v_name;
  if found then
    return jsonb_build_object('ok', true, 'handle', '@' || eigen.name, 'gilt_bis', eigen.gilt_bis, 'id', eigen.id);
  end if;

  k := intern.handle_reservierung_kontingent(wer);
  if (k->>'genutzt')::int >= (k->>'grenze')::int then
    return jsonb_build_object('ok', false, 'grund', 'grenze',
      'meldung', case when (k->>'plus')::boolean
        then 'Du hast schon 8 Namen reserviert – das ist das Maximum. Gib einen frei, um einen neuen zu reservieren.'
        else 'Du hast schon 5 Namen reserviert – das ist das Maximum. Gib einen frei, um einen neuen zu reservieren.' end);
  end if;

  if (k->>'genutzt')::int >= (k->>'kostenlos')::int then
    preis := intern.preis('handle_reservierung');
    if preis is null then
      return jsonb_build_object('ok', false, 'grund', 'preis_folgt',
        'meldung', 'Eine Reservierung kostet einen kleinen Betrag. Der Preis steht noch nicht fest – Reservieren ist bald möglich. Mit All Media Plus sind 8 Reservierungen enthalten.');
    end if;
    -- Preis steht fest, aber es gibt noch keinen Bezahlweg: nichts verschenken.
    return jsonb_build_object('ok', false, 'grund', 'zahlung_noetig', 'preis_cent', preis,
      'meldung', 'Eine Reservierung ist kostenpflichtig. Bezahlen ist in der App noch nicht möglich.');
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

revoke execute on function public.handle_reservieren(text) from public, anon;
grant execute on function public.handle_reservieren(text) to authenticated;


-- ---------------------------------------------------------------------------
-- 6. Eigene Reservierungen mit Kontingent
-- ---------------------------------------------------------------------------
create or replace function public.meine_handle_reservierungen()
returns jsonb
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  wer uuid := auth.uid();
begin
  if wer is null or not (select public.konto_freigegeben()) then
    return null;
  end if;
  return intern.handle_reservierung_kontingent(wer) || jsonb_build_object(
    'reservierungen', coalesce((
      select jsonb_agg(jsonb_build_object('handle', '@' || r.name, 'gilt_bis', r.gilt_bis, 'id', r.id)
                       order by r.erstellt_am, r.name)
        from public.handle_reservierungen r
       where r.user_id = wer and r.gilt_bis > clock_timestamp()
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.meine_handle_reservierungen() from public, anon;
grant execute on function public.meine_handle_reservierungen() to authenticated;

-- meine_handle_reservierung() (Schema 173) bleibt für ältere App-Stände: die
-- älteste gültige Reservierung.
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
   order by r.erstellt_am, r.name
   limit 1
$$;
revoke execute on function public.meine_handle_reservierung() from public, anon;
grant execute on function public.meine_handle_reservierung() to authenticated;


-- ---------------------------------------------------------------------------
-- 7. Datenauskunft (Schema 167): Plus-Mitgliedschaft gehört dazu
-- ---------------------------------------------------------------------------
do $anker$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  anker constant text := $a$('benutzername_reservierung', 'handle_reservierungen', 'user_id', '{}')$a$;
begin
  if position('plus_mitgliedschaften' in d) > 0 then
    return;
  end if;
  if position(anker in d) = 0 then
    raise exception 'Schema 174: Anker in intern.datenauskunft nicht gefunden (Schema 173 fehlt?)';
  end if;
  execute replace(d, anker, anker || $a$,
      -- Schema 174: All Media Plus.
      ('plus_mitgliedschaft', 'plus_mitgliedschaften', 'user_id', '{}')$a$);
end
$anker$;
