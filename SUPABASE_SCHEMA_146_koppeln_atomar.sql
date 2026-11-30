-- =====================================================================
-- SUPABASE_SCHEMA_146_koppeln_atomar.sql — 30.11.2026
--
-- Einstellungen 16.11., Kasten 4 (E16-4), Codex-Gegenprüfung Runde 2:
--  - Befund 7: „Mit der Spenden-PIN koppeln“ nutzte entsperrcode_entfernen().
--    Wurde die Spenden-PIN inzwischen (auf einem anderen Gerät) entfernt,
--    löschte das trotzdem den eigenen Entsperrcode — danach entsperrte gar
--    nichts mehr, und die Oberfläche meldete „Gekoppelt“. Jetzt eine eigene
--    Funktion: PIN-Bestand und bisheriger Code werden in derselben
--    Transaktion unter Kontosperre geprüft.
--  - Befund 6 (für die neuen Wege): Codeänderungen eines Kontos laufen
--    nacheinander (pg_advisory_xact_lock je Konto) — auch in
--    spendencode_aus_entsperrcode (Fassung 145).
--
-- Einspielen:
--   SUPABASE_TOKEN=sbp_... node tools/sql-einspielen.mjs SUPABASE_SCHEMA_146_koppeln_atomar.sql
-- =====================================================================

create or replace function public.entsperrcode_koppeln(p_bisher text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ich  uuid := auth.uid();
  hash text;
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  perform pg_advisory_xact_lock(hashtext('e16-4-codes:' || ich::text));
  if (select count(*) from public.entsperrcode_versuche v
       where v.user_id = ich and v.art = 'setzen' and v.created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'grund', 'zu_viele_versuche',
                              'meldung', 'Zu viele Versuche. Versuch es in einer Stunde noch einmal.');
  end if;
  if not exists (select 1 from public.spendencodes s where s.user_id = ich) then
    return jsonb_build_object('ok', false, 'grund', 'keine_pin',
                              'meldung', 'Du hast keine Spenden-PIN mehr. Leg erst eine fest, dann kannst du koppeln.');
  end if;
  select c.code_hash into hash from public.entsperrcodes c where c.user_id = ich for update;
  if hash is null then
    return jsonb_build_object('ok', true, 'schon', true);
  end if;
  insert into public.entsperrcode_versuche (user_id, art, erfolg) values (ich, 'setzen', false);
  if p_bisher is null or extensions.crypt(btrim(p_bisher), hash) <> hash then
    return jsonb_build_object('ok', false, 'grund', 'bisher_falsch', 'meldung', 'Der bisherige Code stimmt nicht.');
  end if;
  delete from public.entsperrcodes where user_id = ich and code_hash = hash;
  update public.entsperrcode_versuche set erfolg = true
   where id = (select max(id) from public.entsperrcode_versuche where user_id = ich and art = 'setzen');
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.entsperrcode_koppeln(text) from public, anon;
grant  execute on function public.entsperrcode_koppeln(text) to authenticated;

-- Fassung 145 + Kontosperre am Anfang (Befund 6).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.spendencode_aus_entsperrcode(text)'::regprocedure);
  if d not like '%pg_advisory_xact_lock%' then
    d := replace(d,
      E'  if (select count(*) from public.entsperrcode_versuche v',
      E'  perform pg_advisory_xact_lock(hashtext(''e16-4-codes:'' || ich::text));\n  if (select count(*) from public.entsperrcode_versuche v');
    execute d;
  end if;
  if pg_get_functiondef('public.spendencode_aus_entsperrcode(text)'::regprocedure) not like '%pg_advisory_xact_lock%' then
    raise exception 'spendencode_aus_entsperrcode ohne Kontosperre';
  end if;
end $$;

revoke execute on function public.spendencode_aus_entsperrcode(text) from public, anon;
grant  execute on function public.spendencode_aus_entsperrcode(text) to authenticated;
