-- ===========================================================================
-- Schema 177 – Konto löschen, auch mit Fotos und Videos bei Bunny
-- ===========================================================================
-- Datum:  23.12.2026
-- Anlass: Fund A10 (G15-2, 15.12.2026). medien_objekte.owner_id verweist mit
--         `on delete restrict` auf profiles (Schema 115). Jedes Konto mit einer
--         Datei bei Bunny ließ sich nicht löschen (23503). Beitragsdateien im
--         Supabase-Speicher sind für Clients löschgesperrt (Schema 134) – auch
--         daran blieb konto_loeschen() hängen (grund 'medien').
--
-- Ablauf jetzt: konto_loeschen() löscht das Konto und merkt IN DERSELBEN
-- Transaktion alle Dateien zum Löschen vor (medien_loeschauftraege). Die Bytes
-- entfernt der Server mit der Dienstrolle (web/server/loeschauftraege.js):
-- sofort danach, beim Start und stündlich, bis es geklappt hat. Es gibt damit
-- weder ein Konto ohne Fotos noch Fotos, die niemand mehr löscht.
--
--   * Die Zeile in medien_objekte bleibt ohne Eigentümer als Löschmarke
--     (konto_geloescht_am, geloescht_am), bis die Datei weg ist. geloescht_am
--     sperrt sie sofort für alle Leser (bunny_ursprung_frei, Schema 116).
--   * Gemeldete Dateien wartet der Auftrag ab: solange die Meldung offen ist,
--     bei Kindesmissbrauch solange es sie gibt – dieselbe Regel wie in
--     bunny_medium_referenziert (Schema 175). Sonst wäre Kontolöschen der Weg,
--     ein Beweisbild loszuwerden. Die Moderation sieht den Beleg weiter.
--   * Der Fremdschlüssel bleibt `restrict`: Wer ein Konto auf anderem Weg
--     löscht, soll laut scheitern, statt Dateien zu verwaisen.
--
-- Ersetzt konto_loeschen_ausfuehren() und konto_loeschen() aus 103 sowie
-- bunny_umzug_loeschmarke() aus 116. Wer 103 oder 116 neu einspielt, muss 177
-- nachziehen. VOR App und Server ausliefern; alte Clients laufen damit weiter.
-- Probe: app/test/_probe177.js
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Löschaufträge (nur Dienstrolle)
-- ---------------------------------------------------------------------------
create table if not exists public.medien_loeschauftraege (
  pfad     text primary key,
  angelegt timestamptz not null default now(),
  versuche integer not null default 0,
  zuletzt  timestamptz
);
alter table public.medien_loeschauftraege enable row level security;
revoke all on public.medien_loeschauftraege from public, anon, authenticated, service_role;
drop policy if exists nur_freigegebene on public.medien_loeschauftraege;
create policy nur_freigegebene on public.medien_loeschauftraege as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

-- ---------------------------------------------------------------------------
-- 2. Löschmarke in medien_objekte
-- ---------------------------------------------------------------------------
alter table public.medien_objekte add column if not exists konto_geloescht_am timestamptz;
alter table public.medien_objekte drop constraint if exists medien_objekte_owner_altbestand_check;
alter table public.medien_objekte add constraint medien_objekte_owner_altbestand_check check (
  owner_id is not null
  or (pfad like 'beispiel/%' and migriert_am is not null)
  or (konto_geloescht_am is not null and geloescht_am is not null)
);

-- Fassung 116, dazu: Die Marke eines gelöschten Kontos darf wirklich weg.
create or replace function public.bunny_umzug_loeschmarke() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.konto_geloescht_am is not null then return old; end if;
  if old.migriert_am is not null then
    update public.medien_objekte set geloescht_am=coalesce(geloescht_am,now()) where pfad=old.pfad;
    return null;
  end if;
  return old;
end $$;
revoke execute on function public.bunny_umzug_loeschmarke() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Alle Dateien eines Kontos vormerken
-- ---------------------------------------------------------------------------
create or replace function intern.medien_zum_loeschen_vormerken(ich uuid) returns void
language plpgsql security definer set search_path = public, storage as $$
begin
  -- Dieselbe Sperre wie bunny_objekt_vorgaben: kein Upload dazwischen.
  perform pg_advisory_xact_lock(hashtextextended(ich::text,115));

  insert into public.medien_loeschauftraege (pfad)
    select m.pfad from public.medien_objekte m
     where m.owner_id = ich and m.pfad not like 'beispiel/%'
    union
    select o.name from storage.objects o
     where o.bucket_id = 'media' and (o.owner_id = ich::text or o.owner = ich)
       and o.name not like 'beispiel/%'
  on conflict (pfad) do nothing;

  -- Eine Community überlebt ihren Gründer (created_by → null), sein Bild nicht.
  update public.communities c set bild_url = null
   where c.bild_url is not null
     and exists (select 1 from public.medien_loeschauftraege a where c.bild_url = public.medien_adresse(a.pfad));

  update public.medien_objekte
     set owner_id = null, konto_geloescht_am = now(), geloescht_am = coalesce(geloescht_am, now())
   where owner_id = ich and pfad not like 'beispiel/%';
  -- Gemeinsame Beispielmedien bleiben, nur ohne Eigentümer.
  update public.medien_objekte set owner_id = null
   where owner_id = ich and pfad like 'beispiel/%' and migriert_am is not null;
end $$;
revoke execute on function intern.medien_zum_loeschen_vormerken(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Konto löschen (Fassungen 103)
-- ---------------------------------------------------------------------------
create or replace function public.konto_loeschen_ausfuehren(ich uuid)
returns void
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  nummer   text;
  sperre   record;
  kind     record;
begin
  select phone into nummer from public.profiles where id = ich;

  -- Laufende Sperre → Nummer bis Sperrende merken (nur Hash).
  select max(b.bis_at) as bis, bool_or(b.bis_at is null) as unbefristet
    into sperre
    from public.profile_bans b
   where b.user_id = ich and not b.aufgehoben and (b.bis_at is null or b.bis_at > now());
  if nummer is not null and nummer <> '' and (sperre.unbefristet or sperre.bis is not null) then
    insert into public.gesperrte_nummern (hash, bis)
    values (public.nummer_hash(nummer), case when sperre.unbefristet then null else sperre.bis end)
    on conflict (hash) do update set bis = excluded.bis;
  end if;

  -- Elternteil löscht: Kontrolle endet, Kinder erfahren es.
  for kind in
    select k.user_id from public.konto_alter k where k.eltern_id = ich
  loop
    delete from public.bildschirmzeit_regeln where user_id = kind.user_id;
    perform public.rechtsmitteilung(kind.user_id,
      'Dein Elternteil hat sein All-Media-Konto gelöscht. Die Elternkontrolle (Bildschirmzeit) ist damit beendet.',
      null);
  end loop;

  -- Schema 177: Dateien vormerken, sonst hält medien_objekte das Konto fest.
  perform intern.medien_zum_loeschen_vormerken(ich);

  delete from auth.users where id = ich;
end $$;
revoke execute on function public.konto_loeschen_ausfuehren(uuid) from public, anon, authenticated;

create or replace function public.konto_loeschen(p_bestaetigung text)
returns jsonb
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  ich      uuid := auth.uid();
begin
  if ich is null then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet');
  end if;
  -- Zweite Sicherung neben der Passwortabfrage im Client: Ein versehentlicher
  -- oder fremder Aufruf ohne das Wort löscht nichts.
  if p_bestaetigung is distinct from 'LOESCHEN' then
    return jsonb_build_object('ok', false, 'grund', 'bestaetigung');
  end if;
  -- Prüf- und Testkonten werden nie gelöscht (Testbestand).
  if public.ist_testkonto(ich) then
    return jsonb_build_object('ok', false, 'grund', 'testkonto');
  end if;
  perform public.konto_loeschen_ausfuehren(ich);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.konto_loeschen(text) from public, anon;
grant execute on function public.konto_loeschen(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Abarbeiten (nur Dienstrolle)
-- ---------------------------------------------------------------------------
-- Holt fällige Aufträge und zählt den Versuch. Ein Auftrag kommt frühestens
-- nach zwei Minuten wieder: Zwei Server arbeiten nicht am selben.
create or replace function public.medien_loeschauftraege_holen(p_anzahl integer default 50)
returns table (pfad text, bunny boolean)
language sql volatile security definer set search_path = public as $$
  with faellig as (
    select a.pfad from public.medien_loeschauftraege a
     where (a.zuletzt is null or a.zuletzt < now() - interval '2 minutes')
       and not exists (select 1 from public.reports r
                        where r.beleg->>'medien' = public.medien_adresse(a.pfad)
                          and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'))
     order by a.versuche, a.angelegt, a.pfad
     limit least(greatest(coalesce(p_anzahl, 50), 1), 200)
     for update of a skip locked
  )
  update public.medien_loeschauftraege a set versuche = a.versuche + 1, zuletzt = now()
    from faellig f where a.pfad = f.pfad
  returning a.pfad, exists (select 1 from public.medien_objekte m where m.pfad = a.pfad);
$$;
revoke execute on function public.medien_loeschauftraege_holen(integer) from public, anon, authenticated;
grant execute on function public.medien_loeschauftraege_holen(integer) to service_role;

-- Meldet entfernte Dateien. Liegt das Original noch im Supabase-Speicher,
-- bleibt der Auftrag stehen. Gibt die Zahl der erledigten Aufträge zurück.
create or replace function public.medien_loeschauftraege_erledigt(p_pfade text[])
returns integer
language plpgsql volatile security definer set search_path = public, storage as $$
declare
  fertig text[];
begin
  select array_agg(a.pfad) into fertig from public.medien_loeschauftraege a
   where a.pfad = any (p_pfade)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'media' and o.name = a.pfad);
  delete from public.medien_objekte where pfad = any (fertig) and konto_geloescht_am is not null;
  delete from public.medien_loeschauftraege where pfad = any (fertig);
  return coalesce(cardinality(fertig), 0);
end $$;
revoke execute on function public.medien_loeschauftraege_erledigt(text[]) from public, anon, authenticated;
grant execute on function public.medien_loeschauftraege_erledigt(text[]) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Selbstprüfung
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['public.medien_loeschauftraege_holen(integer)','public.medien_loeschauftraege_erledigt(text[])',
                           'intern.medien_zum_loeschen_vormerken(uuid)','public.konto_loeschen_ausfuehren(uuid)'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then
      raise exception 'Schema 177: % ist für Clients aufrufbar', f;
    end if;
  end loop;
  if has_table_privilege('authenticated','public.medien_loeschauftraege','select')
     or has_table_privilege('anon','public.medien_loeschauftraege','select') then
    raise exception 'Schema 177: Löschaufträge für Clients lesbar';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
