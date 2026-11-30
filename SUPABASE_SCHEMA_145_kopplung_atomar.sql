-- =====================================================================
-- SUPABASE_SCHEMA_145_kopplung_atomar.sql — 30.11.2026
--
-- Einstellungen 16.11., Kasten 4 (E16-4), Codex-Gegenprüfung Runde 1:
--  - Befund 8: spendencode_aus_entsperrcode() prüfte den Entsperrcode und
--    löschte später „den“ Code — eine parallele Änderung ging dabei still
--    verloren. Jetzt: Zeile gesperrt (for update), gelöscht wird nur der
--    geprüfte Hash, eine gleichzeitig angelegte PIN wird nicht überschrieben.
--  - Befund 1 (vorsorglich): service_role ruft den db_pre_request-Hook
--    ausdrücklich auf (live war es schon erlaubt, 30.11. geprüft).
-- Grundlage: SUPABASE_SCHEMA_141_sicherheit_e16_4.sql (live).
--
-- Einspielen:
--   SUPABASE_TOKEN=sbp_... node tools/sql-einspielen.mjs SUPABASE_SCHEMA_145_kopplung_atomar.sql
-- =====================================================================

create or replace function public.spendencode_aus_entsperrcode(p_code text)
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
  if (select count(*) from public.entsperrcode_versuche v
       where v.user_id = ich and v.art = 'setzen' and v.created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'grund', 'zu_viele_versuche',
                              'meldung', 'Zu viele Versuche. Versuch es in einer Stunde noch einmal.');
  end if;
  if exists (select 1 from public.spendencodes s where s.user_id = ich) then
    return jsonb_build_object('ok', false, 'grund', 'pin_vorhanden',
                              'meldung', 'Du hast schon eine Spenden-PIN.');
  end if;
  -- Zeile sperren: eine parallele Änderung wartet, statt danach still gelöscht zu werden.
  select c.code_hash into hash from public.entsperrcodes c where c.user_id = ich for update;
  if hash is null then
    return jsonb_build_object('ok', false, 'grund', 'kein_eigener',
                              'meldung', 'Du hast keinen eigenen Entsperrcode.');
  end if;

  insert into public.entsperrcode_versuche (user_id, art, erfolg) values (ich, 'setzen', false);
  if p_code is null or extensions.crypt(btrim(p_code), hash) <> hash then
    return jsonb_build_object('ok', false, 'grund', 'bisher_falsch', 'meldung', 'Der Entsperrcode stimmt nicht.');
  end if;
  if not public.spendencode_gueltig(btrim(p_code)) then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig',
                              'meldung', 'Dein Entsperrcode passt nicht als Spenden-PIN: sie braucht 6 bis 16 Buchstaben oder Ziffern. Leg stattdessen eine neue Spenden-PIN fest.');
  end if;

  insert into public.spendencodes (user_id, code_hash, geaendert_am)
  values (ich, extensions.crypt(public.spendencode_normal(p_code), extensions.gen_salt('bf', 8)), now())
  on conflict (user_id) do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'grund', 'pin_vorhanden', 'meldung', 'Du hast schon eine Spenden-PIN.');
  end if;
  -- Gekoppelt heißt: kein eigener Code mehr, die Spenden-PIN entsperrt (Schema 87).
  delete from public.entsperrcodes where user_id = ich and code_hash = hash;

  update public.entsperrcode_versuche set erfolg = true
   where id = (select max(id) from public.entsperrcode_versuche where user_id = ich and art = 'setzen');
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.spendencode_aus_entsperrcode(text) from public, anon;
grant  execute on function public.spendencode_aus_entsperrcode(text) to authenticated;

grant usage on schema vorab to service_role;
grant execute on function vorab.anfrage_pruefen() to service_role;

do $$
begin
  if pg_get_functiondef('public.spendencode_aus_entsperrcode(text)'::regprocedure) not like '%for update%' then
    raise exception 'spendencode_aus_entsperrcode ohne Zeilensperre';
  end if;
end $$;
