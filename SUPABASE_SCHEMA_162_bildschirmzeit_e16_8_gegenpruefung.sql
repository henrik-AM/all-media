-- =============================================================================
--  Schema 162 — Bildschirmzeit E16-8, Befunde der Gegenprüfung (11.12.2026)
--
--  Einstellungsfeedback 11.26, Kasten 8. Codex-Gegenprüfung Runde 1:
--
--   R1/2  bildschirmzeit_setzen(): Speichern Kind und Elternteil gleichzeitig
--         und gibt es noch keine Regelzeile, sperrt FOR UPDATE nichts — das
--         Kind konnte die eben angelegten Elternregeln samt eltern_id
--         überschreiben. Jetzt zuerst eine Sperre je Zielkonto.
--   R1/5  bildschirmzeit_mehr(): Beginn der laufenden Auszeit rechnete mit
--         „jetzt minus Minuten seit von“ — in der Nacht der Zeitumstellung
--         verschob sich der Beginn um eine Stunde, frühere Überschreitungen
--         fielen aus der Zählung. Jetzt als Ortszeit-Datum + „von“ in der
--         Zeitzone des Kontos.
--   R1/9  bildschirmzeit_mehr(): ein Doppelklick verbrauchte zwei
--         Überschreitungen. Läuft für die Auszeit noch eine gegebene
--         Überschreitung oder wurde für dasselbe Ziel vor < 10 s eine gegeben,
--         kommt dieselbe Antwort ohne neue Zeile.
--
--  Ausgangspunkt: bildschirmzeit_setzen aus Schema 83, bildschirmzeit_mehr
--  aus Schema 161 (SUPABASE_REIHENFOLGE.md).
-- =============================================================================

create or replace function public.bildschirmzeit_setzen(
  p_regeln jsonb, p_zeitzone text default null, p_ziel uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_ich       uuid := auth.uid();
  v_ziel      uuid := coalesce(p_ziel, auth.uid());
  alt       public.bildschirmzeit_regeln;
  kontrolle uuid;
  fehler    text;
  zone      text := p_zeitzone;
begin
  if v_ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;

  fehler := public.bildschirmzeit_pruefen(p_regeln);
  if fehler is not null then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig', 'meldung', fehler);
  end if;

  if zone is not null and not exists (select 1 from pg_timezone_names where name = zone) then
    zone := null;
  end if;

  -- Schema 162 (R1/2): auch ohne vorhandene Zeile nacheinander — sonst
  -- überschreibt ein gleichzeitiger Speichervorgang des Kindes die Elternregeln.
  perform pg_advisory_xact_lock(hashtext('bildschirmzeit_setzen:' || v_ziel::text));

  select * into alt from public.bildschirmzeit_regeln where user_id = v_ziel for update;
  kontrolle := public.bildschirmzeit_kontrolle(v_ziel);

  if v_ziel = v_ich then
    if kontrolle is not null then
      fehler := public.bildschirmzeit_lockerer(alt.regeln, p_regeln);
      if fehler is not null then
        return jsonb_build_object('ok', false, 'grund', 'eltern', 'meldung', fehler);
      end if;
      -- Die Zeitzone bleibt, wie sie war: sonst ließe sich der Tag verschieben.
      zone := null;
    end if;
  else
    if public.bildschirmzeit_eltern_von(v_ziel) is distinct from v_ich then
      return jsonb_build_object('ok', false, 'grund', 'nicht_erlaubt',
                                'meldung', 'Du kannst die Bildschirmzeit dieses Kontos nicht festlegen.');
    end if;
    kontrolle := v_ich;
    -- Die Zone des Kindes bleibt; nur beim ersten Mal die des Elternteils.
    if alt.user_id is not null then zone := null; end if;
  end if;

  insert into public.bildschirmzeit_regeln as r (user_id, regeln, zeitzone, eltern_id, geaendert_von, updated_at)
  values (v_ziel, p_regeln, coalesce(zone, 'Europe/Berlin'), kontrolle, v_ich, now())
  on conflict (user_id) do update
     set regeln = excluded.regeln,
         zeitzone = coalesce(zone, r.zeitzone),
         eltern_id = kontrolle,
         geaendert_von = v_ich,
         updated_at = now();

  return jsonb_build_object('ok', true, 'eltern', kontrolle is not null);
end;
$$;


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
  zone    text;
  ort     timestamp;
  beginn  timestamptz;
  letzte  public.bildschirmzeit_freigaben;
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  if p_ziel is null or not (p_ziel = any(public.bildschirmzeit_bereiche() || array['gesamt', 'auszeit'])) then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig');
  end if;

  heute := public.bildschirmzeit_heute(ich);
  select x.regeln, x.zeitzone into r, zone from public.bildschirmzeit_regeln x where x.user_id = ich;
  r := coalesce(r, '{}'::jsonb);
  zone := coalesce(zone, 'Europe/Berlin');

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
    -- Schema 162 (R1/5): Beginn = Ortsdatum + „von“ in der Zone des Kontos,
    -- ein Tag zurück, wenn „von“ heute noch nicht erreicht ist. Fest auch in
    -- der Nacht der Zeitumstellung.
    ort := now() at time zone zone;
    beginn := (date_trunc('day', ort) + make_interval(mins => von)) at time zone zone;
    if beginn > now() then
      beginn := (date_trunc('day', ort) - interval '1 day' + make_interval(mins => von)) at time zone zone;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('bildschirmzeit_mehr:' || ich::text));

  -- Schema 162 (R1/9): Doppelklick und laufende Auszeit-Freigabe zählen nicht doppelt.
  select * into letzte
    from public.bildschirmzeit_freigaben f
   where f.user_id = ich and f.ziel = p_ziel and f.art = 'mehr'
   order by f.created_at desc limit 1;
  if letzte.id is not null
     -- nur eine Freigabe aus demselben Zeitraum (Tag bzw. laufende Auszeit) zählt als Doppelklick (R2/5)
     and (case when p_ziel = 'auszeit' then letzte.created_at >= beginn else letzte.tag = heute end)
     and (letzte.created_at > now() - interval '10 seconds'
          or (p_ziel = 'auszeit' and letzte.created_at >= beginn
              and letzte.created_at + make_interval(mins => coalesce(letzte.minuten, 0)) > now())) then
    select count(*)::int into genutzt
      from public.bildschirmzeit_freigaben f
     where f.user_id = ich and f.ziel = p_ziel and f.art = 'mehr'
       and case when p_ziel = 'auszeit' then f.created_at >= beginn else f.tag = heute end;
    return jsonb_build_object('ok', true, 'minuten', letzte.minuten, 'uebrig', greatest(anzahl - genutzt, 0),
                              'schon_gegeben', true);
  end if;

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

revoke execute on function public.bildschirmzeit_setzen(jsonb, text, uuid) from public, anon;
revoke execute on function public.bildschirmzeit_mehr(text) from public, anon;
grant execute on function public.bildschirmzeit_setzen(jsonb, text, uuid) to authenticated;
grant execute on function public.bildschirmzeit_mehr(text) to authenticated;
