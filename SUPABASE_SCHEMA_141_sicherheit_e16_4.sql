-- =====================================================================
-- SUPABASE_SCHEMA_141_sicherheit_e16_4.sql — 26.11.2026
--
-- Einstellungen 16.11., Kasten 4 (E16-4): Spenden-PIN, Entsperrcode,
-- Passwort, Zwei-Faktor-Anmeldung und Geräte.
-- Vault: 02 Projekte/All Media/Feedback/Einstellungsfeedback 11.26 - Kästen.md
--
-- 1. Zwei-Faktor wirkt in der Datenbank, nicht nur in der Oberfläche
--    (4.5W). Wer eine bestätigte Authenticator-App hat, bekommt mit einem
--    reinen Passwort-Token (aal1) nichts mehr — sonst wäre die zweite
--    Stufe mit einem eigenen API-Aufruf umgehbar. Zwei Stellen:
--      a) intern.sitzung_gueltig() in public.konto_freigegeben(): wirkt in
--         allen 103 Regeln nur_freigegebene (Tabellen, Realtime) und in den
--         Definer-Funktionen, die konto_freigegeben() fragen.
--      b) vorab.anfrage_pruefen() als PostgREST db_pre_request: wirkt vor
--         JEDER REST- und RPC-Anfrage, auch vor Definer-Funktionen, die
--         konto_freigegeben() nicht fragen.
-- 2. Abgemeldete Geräte verlieren sofort den Zugriff (4.6W): dieselben zwei
--    Stellen prüfen, dass die Sitzung des Tokens (session_id) noch besteht.
--    Ohne das gälte ein Zugangstoken nach dem Abmelden bis zu einer Stunde.
-- 3. public.meine_geraete(), public.geraet_abmelden(uuid): echte Sitzungen
--    aus auth.sessions statt der festen Zeile „Dieses Gerät“.
-- 4. public.spendencode_aus_entsperrcode(text): die Kopplung „umgekehrt“
--    (Henrik Q12) — wer zuerst einen eigenen Entsperrcode hatte, kann ihn
--    als Spenden-PIN übernehmen; danach sind beide gekoppelt.
--
-- Tokens ohne session_id (Proben mit gesetzten Claims) gelten weiter;
-- echte Supabase-Tokens tragen sie immer. auth.uid() null (anon,
-- service_role) bleibt unberührt.
--
-- Einspielen:
--   SUPABASE_TOKEN=sbp_... node tools/sql-einspielen.mjs SUPABASE_SCHEMA_141_sicherheit_e16_4.sql
-- =====================================================================

create schema if not exists intern;

-- ---------------------------------------------------------------------
-- 1 + 2: Gilt die Sitzung dieses Tokens noch, und reicht ihre Stufe?
-- ---------------------------------------------------------------------
create or replace function intern.sitzung_gueltig()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is null
      or (
           -- Abgemeldet: die Sitzungszeile ist weg (geraet_abmelden, Passwort geändert, signOut).
           (nullif(auth.jwt() ->> 'session_id', '') is null
            or exists (select 1 from auth.sessions s
                        where s.id = (auth.jwt() ->> 'session_id')::uuid
                          and s.user_id = auth.uid()))
           and
           -- Zwei-Faktor: mit bestätigter App nur mit aal2.
           (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
            or not exists (select 1 from auth.mfa_factors f
                            where f.user_id = auth.uid() and f.status = 'verified'))
         );
$$;

revoke all on function intern.sitzung_gueltig() from public, anon, authenticated;

create or replace function public.konto_freigegeben()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is null
      or (public.konto_stand(auth.uid()) = 'frei' and intern.sitzung_gueltig());
$$;

revoke execute on function public.konto_freigegeben() from public, anon;
grant  execute on function public.konto_freigegeben() to authenticated;

-- Vor jeder PostgREST-Anfrage. PT403 → HTTP 403 mit dem Grund im Text.
-- Eigenes Schema `vorab`, das PostgREST nicht ausliefert: so ist die
-- Funktion keine aufrufbare RPC (test:rechte), PostgREST braucht aber
-- USAGE und EXECUTE für die Anfragerollen.
create schema if not exists vorab;
revoke all on schema vorab from public;
grant usage on schema vorab to anon, authenticated;

create or replace function vorab.anfrage_pruefen()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if nullif(auth.jwt() ->> 'session_id', '') is not null
     and not exists (select 1 from auth.sessions s
                      where s.id = (auth.jwt() ->> 'session_id')::uuid
                        and s.user_id = auth.uid()) then
    raise exception using errcode = 'PT403', message = 'sitzung_beendet',
      detail = 'Dieses Gerät wurde abgemeldet. Bitte melde dich neu an.';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f
                  where f.user_id = auth.uid() and f.status = 'verified') then
    raise exception using errcode = 'PT403', message = 'zwei_faktor_noetig',
      detail = 'Bestätige die Anmeldung mit dem Code aus deiner Authenticator-App.';
  end if;
end;
$$;

-- PostgREST ruft sie als anon/authenticated auf.
revoke all on function vorab.anfrage_pruefen() from public;
grant execute on function vorab.anfrage_pruefen() to anon, authenticated;

alter role authenticator set pgrst.db_pre_request = 'vorab.anfrage_pruefen';
notify pgrst, 'reload config';

-- ---------------------------------------------------------------------
-- 3: Geräte = echte Sitzungen
-- ---------------------------------------------------------------------
create or replace function public.meine_geraete()
returns table (id uuid, user_agent text, created_at timestamptz, zuletzt timestamptz, aal text, aktuell boolean)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         s.user_agent,
         s.created_at,
         greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC') as zuletzt,
         s.aal::text,
         s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid as aktuell
    from auth.sessions s
   where s.user_id = auth.uid()
     and public.konto_freigegeben()
     and (s.not_after is null or s.not_after > now())
   order by (s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) desc,
            greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC') desc
   limit 50;
$$;

revoke execute on function public.meine_geraete() from public, anon;
grant  execute on function public.meine_geraete() to authenticated;

create or replace function public.geraet_abmelden(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ich uuid := auth.uid();
  n   int;
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  if p_id is null then
    return jsonb_build_object('ok', false, 'grund', 'ungueltig');
  end if;
  if p_id = nullif(auth.jwt() ->> 'session_id', '')::uuid then
    -- Dieses Gerät meldet sich über „Abmelden“ ab, nicht über die Liste.
    return jsonb_build_object('ok', false, 'grund', 'dieses_geraet');
  end if;
  -- refresh_tokens hängen per on delete cascade an der Sitzung.
  delete from auth.sessions s where s.id = p_id and s.user_id = ich;
  get diagnostics n = row_count;
  if n = 0 then
    return jsonb_build_object('ok', false, 'grund', 'nicht_gefunden');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.geraet_abmelden(uuid) from public, anon;
grant  execute on function public.geraet_abmelden(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4: Entsperrcode als Spenden-PIN übernehmen (Kopplung umgekehrt)
-- ---------------------------------------------------------------------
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
  select c.code_hash into hash from public.entsperrcodes c where c.user_id = ich;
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
  values (ich, extensions.crypt(public.spendencode_normal(p_code), extensions.gen_salt('bf', 8)), now());
  -- Gekoppelt heißt: kein eigener Code mehr, die Spenden-PIN entsperrt (Schema 87).
  delete from public.entsperrcodes where user_id = ich;

  update public.entsperrcode_versuche set erfolg = true
   where id = (select max(id) from public.entsperrcode_versuche where user_id = ich and art = 'setzen');
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.spendencode_aus_entsperrcode(text) from public, anon;
grant  execute on function public.spendencode_aus_entsperrcode(text) to authenticated;

-- ---------------------------------------------------------------------
-- Prüfblock
-- ---------------------------------------------------------------------
do $$
begin
  if pg_get_functiondef('public.konto_freigegeben()'::regprocedure) not like '%intern.sitzung_gueltig()%' then
    raise exception 'konto_freigegeben ohne Sitzungsprüfung';
  end if;
  if has_function_privilege('anon', 'public.meine_geraete()', 'execute')
     or has_function_privilege('anon', 'public.geraet_abmelden(uuid)', 'execute')
     or has_function_privilege('anon', 'public.spendencode_aus_entsperrcode(text)', 'execute')
     or has_function_privilege('authenticated', 'intern.sitzung_gueltig()', 'execute') then
    raise exception 'Rechte zu weit';
  end if;
end $$;
