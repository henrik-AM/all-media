-- =============================================================================
--  Schema 161 · Bildschirmzeit: begrenzte Überschreitung, Pausen je Bereich,
--  Verlauf für die Analyse
--
--  11.12.2026 · Einstellungsfeedback 11.26, Kasten 8 (E16-8), Q33–Q37.
--  Vault: 02 Projekte/All Media/Feedback/Einstellungsfeedback 11.26 - Kästen.md
--
--  1. Regeln kennen drei neue Angaben (gemeinsam/bildschirmzeit.js):
--       ueberziehen   {an, anzahl 1–5, minuten 1–30} — „nach einem Limit noch
--                     x-mal y Minuten selbst genehmigen, dann gesperrt“.
--                     Fehlt die Angabe, ist sie AUS (bis hier gab es fest
--                     einmal 15 Min. für jeden).
--       pauseDauer    1–120 Min.: so lange weg zählt als Pause (bisher fest 5).
--       pauseBereiche Teilmenge von messenger/videos/communitys.
--     bildschirmzeit_pruefen() und bildschirmzeit_lockerer() rechnen wie
--     pruefen()/lockerer() in JS; test:bildschirmzeit vergleicht beide.
--  2. bildschirmzeit_mehr() nimmt Anzahl und Minuten aus den GESPEICHERTEN
--     Regeln, nie vom Gerät. Gezählt je Ziel und Tag, bei der Auszeit je
--     laufender Auszeit (seit ihrem Beginn) — Neustart, zweites Gerät oder
--     Website bringen keine neuen Freigaben. Haben Eltern die Regeln gesetzt,
--     gilt ihre Einstellung (sie stehen in denselben Regeln).
--  3. bildschirmzeit_verlauf(p_tage, p_ziel): die gemessenen Tage für die
--     Analyse (bis 60 Tage), gleiche Rechteprüfung wie bildschirmzeit_stand.
--
--  Ersetzt bildschirmzeit_pruefen, bildschirmzeit_lockerer und
--  bildschirmzeit_mehr aus Schema 83 (SUPABASE_REIHENFOLGE.md).
-- =============================================================================

-- ---------------------------------------------------------------------------
--  Hilfen (intern, ohne Ausführungsrecht für Clients)
-- ---------------------------------------------------------------------------

-- Ist die Überschreitung an? Nur mit gültiger Anzahl UND Minuten (normalisieren()).
create or replace function public.bz_ueb_an(r jsonb)
returns boolean language sql immutable as $$
  select coalesce(r -> 'ueberziehen' ->> 'an', '') = 'true'
     and coalesce(public.bz_int(r -> 'ueberziehen' -> 'anzahl') between 1 and 5, false)
     and coalesce(public.bz_int(r -> 'ueberziehen' -> 'minuten') between 1 and 30, false);
$$;

create or replace function public.bz_ueb_anzahl(r jsonb)
returns int language sql immutable as $$
  select case when coalesce(public.bz_int(r -> 'ueberziehen' -> 'anzahl') between 1 and 5, false)
              then public.bz_int(r -> 'ueberziehen' -> 'anzahl') else 3 end;
$$;

create or replace function public.bz_ueb_minuten(r jsonb)
returns int language sql immutable as $$
  select case when coalesce(public.bz_int(r -> 'ueberziehen' -> 'minuten') between 1 and 30, false)
              then public.bz_int(r -> 'ueberziehen' -> 'minuten') else 5 end;
$$;

create or replace function public.bz_pause_dauer(r jsonb)
returns int language sql immutable as $$
  select case when coalesce(public.bz_int(r -> 'pauseDauer') between 1 and 120, false)
              then public.bz_int(r -> 'pauseDauer') else 5 end;
$$;

-- Die Pausen-Gruppen; ohne Angabe alle drei.
create or replace function public.bz_pause_gruppen(r jsonb)
returns text[] language sql immutable as $$
  select case when jsonb_typeof(r -> 'pauseBereiche') = 'array'
              then array(select g from unnest(array['messenger', 'videos', 'communitys']) g
                          where r -> 'pauseBereiche' ? g)
              else array['messenger', 'videos', 'communitys'] end;
$$;

-- Minute des Tages jetzt in der Zeitzone des Kontos.
create or replace function public.bildschirmzeit_minute(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select (extract(hour from x) * 60 + extract(minute from x))::int
    from (select now() at time zone coalesce(
            (select r.zeitzone from public.bildschirmzeit_regeln r where r.user_id = p_user),
            'Europe/Berlin') as x) t;
$$;


-- ---------------------------------------------------------------------------
--  1. Regeln prüfen (pruefen() in gemeinsam/bildschirmzeit.js)
-- ---------------------------------------------------------------------------

create or replace function public.bildschirmzeit_pruefen(r jsonb)
returns text language plpgsql immutable as $$
declare
  k text;
  e jsonb;
  w text;
  n int;
begin
  if r is null or jsonb_typeof(r) <> 'object' then
    return 'Die Regeln sind unvollständig.';
  end if;
  if length(r::text) >= 4000 then
    return 'Die Regeln sind zu lang.';
  end if;
  for k in select jsonb_object_keys(r) loop
    if k not in ('gesamt', 'bereiche', 'auszeit', 'pause', 'pauseDauer', 'pauseBereiche', 'ueberziehen') then
      return format('Unbekannte Angabe „%s".', k);
    end if;
  end loop;

  if r ? 'gesamt' and jsonb_typeof(r -> 'gesamt') not in ('object', 'null') then
    return 'Das Tageslimit ist ungültig.';
  end if;
  foreach w in array array['werktag', 'wochenende'] loop
    if coalesce(jsonb_typeof(r -> 'gesamt' -> w), 'null') <> 'null' then
      n := public.bz_int(r -> 'gesamt' -> w);
      if n is null or n < 1 or n > 1440 then
        return 'Das Tageslimit muss zwischen 1 und 1440 Minuten liegen.';
      end if;
    end if;
  end loop;

  if r ? 'bereiche' then
    if jsonb_typeof(r -> 'bereiche') <> 'object' then
      return 'Die Bereiche sind ungültig.';
    end if;
    for k, e in select key, value from jsonb_each(r -> 'bereiche') loop
      if not (k = any(public.bildschirmzeit_bereiche())) then
        return format('Unbekannter Bereich „%s".', k);
      end if;
      if jsonb_typeof(e) <> 'object' or coalesce(e ->> 'modus', '') not in ('standard', 'immer', 'limit', 'gesperrt') then
        return 'Unbekannte Einstellung für einen Bereich.';
      end if;
      foreach w in array array['werktag', 'wochenende'] loop
        if coalesce(jsonb_typeof(e -> w), 'null') <> 'null' then
          n := public.bz_int(e -> w);
          if n is null or n < 1 or n > 1440 then
            return 'Ein Limit muss zwischen 1 und 1440 Minuten liegen.';
          end if;
        end if;
      end loop;
      if e ->> 'modus' = 'limit' and public.bz_int(e -> 'werktag') is null then
        return 'Ein Limit braucht eine Minutenzahl.';
      end if;
    end loop;
  end if;

  if coalesce(r -> 'auszeit' ->> 'an', '') = 'true' then
    if public.bz_minute(r -> 'auszeit' ->> 'von') is null or public.bz_minute(r -> 'auszeit' ->> 'bis') is null then
      return 'Die Auszeit braucht Beginn und Ende.';
    end if;
    if public.bz_minute(r -> 'auszeit' ->> 'von') = public.bz_minute(r -> 'auszeit' ->> 'bis') then
      return 'Beginn und Ende der Auszeit sind gleich.';
    end if;
  end if;

  if coalesce(jsonb_typeof(r -> 'pause'), 'null') <> 'null' then
    n := public.bz_int(r -> 'pause');
    if n is null or n < 0 or n > 240 then
      return 'Die Pausen-Erinnerung muss zwischen 0 und 240 Minuten liegen.';
    end if;
  end if;

  if coalesce(jsonb_typeof(r -> 'pauseDauer'), 'null') <> 'null' then
    n := public.bz_int(r -> 'pauseDauer');
    if n is null or n < 1 or n > 120 then
      return 'Die Pause muss zwischen 1 und 120 Minuten dauern.';
    end if;
  end if;

  if coalesce(jsonb_typeof(r -> 'pauseBereiche'), 'null') <> 'null' then
    if jsonb_typeof(r -> 'pauseBereiche') <> 'array'
       or exists (select 1 from jsonb_array_elements(r -> 'pauseBereiche') x
                   where jsonb_typeof(x) <> 'string' or x #>> '{}' not in ('messenger', 'videos', 'communitys')) then
      return 'Unbekannter Bereich für die Pausen-Erinnerung.';
    end if;
    if coalesce(public.bz_int(r -> 'pause'), 0) > 0 and jsonb_array_length(r -> 'pauseBereiche') = 0 then
      return 'Wähle mindestens einen Bereich für die Pausen-Erinnerung.';
    end if;
  end if;

  if coalesce(jsonb_typeof(r -> 'ueberziehen'), 'null') <> 'null' then
    e := r -> 'ueberziehen';
    if jsonb_typeof(e) <> 'object' then
      return 'Die Überschreitung ist ungültig.';
    end if;
    if coalesce(jsonb_typeof(e -> 'an'), 'null') not in ('null', 'boolean') then
      return 'Die Überschreitung ist ungültig.';
    end if;
    if coalesce(jsonb_typeof(e -> 'anzahl'), 'null') <> 'null' then
      n := public.bz_int(e -> 'anzahl');
      if n is null or n < 1 or n > 5 then
        return 'Höchstens 5-mal überschreiten.';
      end if;
    end if;
    if coalesce(jsonb_typeof(e -> 'minuten'), 'null') <> 'null' then
      n := public.bz_int(e -> 'minuten');
      if n is null or n < 1 or n > 30 then
        return 'Eine Überschreitung dauert 1 bis 30 Minuten.';
      end if;
    end if;
    if coalesce(e ->> 'an', '') = 'true'
       and (coalesce(jsonb_typeof(e -> 'anzahl'), 'null') = 'null' or coalesce(jsonb_typeof(e -> 'minuten'), 'null') = 'null') then
      return 'Die Überschreitung braucht Anzahl und Minuten.';
    end if;
  end if;
  return null;
end;
$$;


-- ---------------------------------------------------------------------------
--  2. Lockerer? (lockerer() in gemeinsam/bildschirmzeit.js)
-- ---------------------------------------------------------------------------

create or replace function public.bildschirmzeit_lockerer(alt jsonb, neu jsonb)
returns text language plpgsql immutable as $$
declare
  we boolean;
  b  text;
  a  int;
  n  int;
  ma text;
  mn text;
  m  int;
  ap int;
  np int;
begin
  alt := coalesce(alt, '{}'::jsonb);
  neu := coalesce(neu, '{}'::jsonb);

  foreach we in array array[false, true] loop
    a := public.bz_limit(alt -> 'gesamt', we);
    n := public.bz_limit(neu -> 'gesamt', we);
    if a is not null and (n is null or n > a) then
      return 'Das Tageslimit gesamt darf nur kleiner werden.';
    end if;
  end loop;

  foreach b in array public.bildschirmzeit_bereiche() loop
    ma := public.bz_modus(alt, b);
    mn := public.bz_modus(neu, b);
    if public.bz_rang(mn) > public.bz_rang(ma) then
      return public.bildschirmzeit_name(b) || ': nur strenger, nicht lockerer.';
    end if;
    if ma = 'limit' and mn = 'limit' then
      foreach we in array array[false, true] loop
        a := public.bz_limit(alt -> 'bereiche' -> b, we);
        n := public.bz_limit(neu -> 'bereiche' -> b, we);
        if n > a then
          return public.bildschirmzeit_name(b) || ': das Limit darf nur kleiner werden.';
        end if;
      end loop;
    end if;
  end loop;

  if public.bz_auszeit_an(alt) then
    if not public.bz_auszeit_an(neu) then
      return 'Die Auszeit darf nicht ausgeschaltet werden.';
    end if;
    for m in 0..1439 loop
      if public.bz_im_fenster(m, public.bz_minute(alt -> 'auszeit' ->> 'von'), public.bz_minute(alt -> 'auszeit' ->> 'bis'))
         and not public.bz_im_fenster(m, public.bz_minute(neu -> 'auszeit' ->> 'von'), public.bz_minute(neu -> 'auszeit' ->> 'bis')) then
        return 'Die Auszeit darf nur länger werden.';
      end if;
    end loop;
  end if;

  ap := coalesce(public.bz_int(alt -> 'pause'), 0);
  np := coalesce(public.bz_int(neu -> 'pause'), 0);
  if ap > 0 and (np = 0 or np > ap) then
    return 'Die Pausen-Erinnerung darf nur häufiger kommen.';
  end if;
  if ap > 0 then
    if public.bz_pause_dauer(neu) < public.bz_pause_dauer(alt) then
      return 'Die Pause darf nur länger werden.';
    end if;
    if not (public.bz_pause_gruppen(alt) <@ public.bz_pause_gruppen(neu)) then
      return 'Die Pausen-Erinnerung darf für keinen Bereich ausgeschaltet werden.';
    end if;
  end if;

  if public.bz_ueb_an(neu) and (not public.bz_ueb_an(alt)
       or public.bz_ueb_anzahl(neu) > public.bz_ueb_anzahl(alt)
       or public.bz_ueb_minuten(neu) > public.bz_ueb_minuten(alt)) then
    return 'Die Überschreitung darf nur seltener und kürzer werden.';
  end if;
  return null;
end;
$$;


-- ---------------------------------------------------------------------------
--  3. Begrenzte Überschreitung (mehrGenutzt()/status() in JS)
-- ---------------------------------------------------------------------------

create or replace function public.bildschirmzeit_mehr(p_ziel text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  ich     uuid := auth.uid();
  heute   date;
  r       jsonb;
  anzahl  int;
  minuten int;
  genutzt int;
  m       int;
  von     int;
  beginn  timestamptz;
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  if p_ziel is null or not (p_ziel = any(public.bildschirmzeit_bereiche() || array['gesamt', 'auszeit'])) then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig');
  end if;

  heute := public.bildschirmzeit_heute(ich);
  r := coalesce((select x.regeln from public.bildschirmzeit_regeln x where x.user_id = ich), '{}'::jsonb);

  if p_ziel <> 'gesamt' and p_ziel <> 'auszeit' and public.bz_modus(r, p_ziel) = 'gesperrt' then
    return jsonb_build_object('ok', false, 'grund', 'nur_mit_code',
                              'meldung', 'Ein gesperrter Bereich lässt sich nur mit dem Entsperrcode öffnen.');
  end if;
  if not public.bz_ueb_an(r) then
    return jsonb_build_object('ok', false, 'grund', 'aus',
                              'meldung', 'Selbst überschreiten ist ausgeschaltet. Öffnen geht nur mit dem Entsperrcode.');
  end if;
  anzahl := public.bz_ueb_anzahl(r);
  minuten := public.bz_ueb_minuten(r);

  if p_ziel = 'auszeit' then
    m := public.bildschirmzeit_minute(ich);
    von := public.bz_minute(r -> 'auszeit' ->> 'von');
    if not public.bz_auszeit_an(r) or not public.bz_im_fenster(m, von, public.bz_minute(r -> 'auszeit' ->> 'bis')) then
      return jsonb_build_object('ok', false, 'grund', 'nicht_noetig', 'meldung', 'Gerade ist keine Auszeit.');
    end if;
    -- Beginn der laufenden Auszeit: volle Minute minus Minuten seit „von“ (auszeitBeginn() in JS).
    beginn := date_trunc('minute', now()) - make_interval(mins => (((m - von) % 1440) + 1440) % 1440);
  end if;

  perform pg_advisory_xact_lock(hashtext('bildschirmzeit_mehr:' || ich::text));
  select count(*)::int into genutzt
    from public.bildschirmzeit_freigaben f
   where f.user_id = ich and f.ziel = p_ziel and f.art = 'mehr'
     and case when p_ziel = 'auszeit' then f.created_at >= beginn else f.tag = heute end;
  if genutzt >= anzahl then
    return jsonb_build_object('ok', false, 'grund', 'schon_genutzt', 'uebrig', 0,
                              'meldung', case when p_ziel = 'auszeit'
                                then format('Du hast alle %s Überschreitungen dieser Auszeit genutzt.', anzahl)
                                else format('Du hast heute alle %s Überschreitungen genutzt.', anzahl) end);
  end if;

  insert into public.bildschirmzeit_freigaben (user_id, tag, ziel, art, minuten, basis, von)
  values (ich, heute, p_ziel, 'mehr', minuten, public.bildschirmzeit_basis(ich, p_ziel), ich);
  return jsonb_build_object('ok', true, 'minuten', minuten, 'uebrig', anzahl - genutzt - 1);
end;
$$;


-- ---------------------------------------------------------------------------
--  4. Verlauf für die Analyse
-- ---------------------------------------------------------------------------

create or replace function public.bildschirmzeit_verlauf(p_tage int default 60, p_ziel uuid default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_ich  uuid := auth.uid();
  v_ziel uuid := coalesce(p_ziel, auth.uid());
  heute  date;
  tage   int := least(60, greatest(1, coalesce(p_tage, 60)));
begin
  if v_ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  if v_ziel <> v_ich and public.bildschirmzeit_eltern_von(v_ziel) is distinct from v_ich then
    return jsonb_build_object('ok', false, 'grund', 'nicht_erlaubt');
  end if;
  heute := public.bildschirmzeit_heute(v_ziel);
  return jsonb_build_object(
    'ok', true,
    'tag', heute,
    'tage', tage,
    'zeilen', coalesce((
      select jsonb_agg(jsonb_build_object('tag', n.tag, 'bereich', n.bereich, 'sekunden', n.sekunden) order by n.tag)
        from public.bildschirmzeit_nutzung n
       where n.user_id = v_ziel and n.tag between heute - (tage - 1) and heute), '[]'::jsonb));
end;
$$;


-- ---------------------------------------------------------------------------
--  Rechte
-- ---------------------------------------------------------------------------

revoke execute on function public.bz_ueb_an(jsonb)                   from public, anon, authenticated;
revoke execute on function public.bz_ueb_anzahl(jsonb)               from public, anon, authenticated;
revoke execute on function public.bz_ueb_minuten(jsonb)              from public, anon, authenticated;
revoke execute on function public.bz_pause_dauer(jsonb)              from public, anon, authenticated;
revoke execute on function public.bz_pause_gruppen(jsonb)            from public, anon, authenticated;
revoke execute on function public.bildschirmzeit_minute(uuid)        from public, anon, authenticated;
revoke execute on function public.bildschirmzeit_pruefen(jsonb)      from public, anon, authenticated;
revoke execute on function public.bildschirmzeit_lockerer(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.bildschirmzeit_mehr(text)          from public, anon;
revoke execute on function public.bildschirmzeit_verlauf(int, uuid)  from public, anon;
grant  execute on function public.bildschirmzeit_mehr(text)          to authenticated;
grant  execute on function public.bildschirmzeit_verlauf(int, uuid)  to authenticated;
