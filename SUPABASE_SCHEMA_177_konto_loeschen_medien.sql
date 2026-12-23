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
--   * Ein Pfad kann bei Bunny A und im Supabase-Speicher B gehören: Hochladen
--     prüft dort nur den Ordner. Der Auftrag merkt sich deshalb, WELCHE Datei
--     gemeint ist (bunny, speicher_id). Sonst könnte B eine Kopie unter As Pfad
--     ablegen und mit seinem Konto As Datei löschen (Gegenprüfung R1).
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
  bunny    boolean not null default false, -- Datei des Kontos liegt bei Bunny
  speicher_id uuid,                        -- storage.objects.id der Datei DES KONTOS
  meldungen uuid[] not null default '{}',  -- Meldungen des Beitrags, zu dem die Datei gehörte
  angelegt timestamptz not null default now(),
  versuche integer not null default 0,
  fassung  integer not null default 0,     -- steigt bei jedem Abholen und jeder Erweiterung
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

  insert into public.medien_loeschauftraege (pfad, bunny, speicher_id)
    select coalesce(m.pfad, o.name), m.pfad is not null, o.id
      from (select pfad from public.medien_objekte where owner_id = ich) m
      full join (select id, name from storage.objects
                  where bucket_id = 'media' and (owner_id = ich::text or owner = ich)) o on o.name = m.pfad
     where coalesce(m.pfad, o.name) not like 'beispiel/%'
  on conflict (pfad) do update
     set bunny = medien_loeschauftraege.bunny or excluded.bunny,
         speicher_id = coalesce(medien_loeschauftraege.speicher_id, excluded.speicher_id),
         -- Ein gerade laufender Abruf kennt das Neue nicht und darf nicht quittieren.
         zuletzt = null, fassung = medien_loeschauftraege.fassung + 1;

  -- Der Beleg einer Meldung nennt nur das erste Medium (Schema 102). Zum
  -- gemeldeten Karussell gehören alle Bilder.
  update public.medien_loeschauftraege a set meldungen = g.ids
    from (select b.pfad, array_agg(distinct r.id) as ids
            from public.reports r
            join public.posts p on r.target_type = 'post' and p.id = r.target_id and p.user_id = ich
            join public.medien_loeschauftraege b
              on p.media_url = public.medien_adresse(b.pfad) or p.thumbnail_url = public.medien_adresse(b.pfad)
              or p.medien @> jsonb_build_array(jsonb_build_object('url', public.medien_adresse(b.pfad)))
           where r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'
           group by b.pfad) g
   where a.pfad = g.pfad;

  -- Eine Community überlebt ihren Gründer (created_by → null), sein Bild nicht.
  -- Nur wenn die Datei wirklich ihm gehört, nicht bei einer Kopie unter fremdem Pfad.
  update public.communities c set bild_url = null
   where c.bild_url is not null
     and exists (select 1 from public.medien_loeschauftraege a
                  where c.bild_url = public.medien_adresse(a.pfad)
                    and not exists (select 1 from public.medien_objekte m where m.pfad = a.pfad and m.owner_id <> ich));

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
returns table (pfad text, bunny boolean, speicher boolean, fassung integer)
language sql volatile security definer set search_path = public as $$
  with faellig as (
    select a.pfad from public.medien_loeschauftraege a
     where (a.zuletzt is null or a.zuletzt < now() - interval '2 minutes')
       and not exists (select 1 from public.reports r
                        where (r.beleg->>'medien' = public.medien_adresse(a.pfad) or r.id = any (a.meldungen))
                          and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'))
     order by a.versuche, a.angelegt, a.pfad
     limit least(greatest(coalesce(p_anzahl, 50), 1), 200)
     for update of a skip locked
  )
  update public.medien_loeschauftraege a set versuche = a.versuche + 1, fassung = a.fassung + 1, zuletzt = now()
    from faellig f where a.pfad = f.pfad
  returning a.pfad,
    -- Nie eine Datei, deren Zeile einem lebenden Konto gehört.
    a.bunny and not exists (select 1 from public.medien_objekte m where m.pfad = a.pfad and m.konto_geloescht_am is null),
    exists (select 1 from storage.objects o where o.id = a.speicher_id and o.bucket_id = 'media' and o.name = a.pfad),
    a.fassung;
$$;
revoke execute on function public.medien_loeschauftraege_holen(integer) from public, anon, authenticated;
grant execute on function public.medien_loeschauftraege_holen(integer) to service_role;

-- Meldet entfernte Dateien. Liegt das Original noch im Supabase-Speicher,
-- bleibt der Auftrag stehen, ebenso wenn er seit dem Abholen erweitert oder
-- erneut abgeholt wurde (fassung). Gibt die Zahl der erledigten zurück.
create or replace function public.medien_loeschauftraege_erledigt(p_pfade text[], p_fassungen integer[])
returns integer
language plpgsql volatile security definer set search_path = public, storage as $$
declare
  fertig text[];
begin
  with weg as (
    delete from public.medien_loeschauftraege a
     using unnest(p_pfade, p_fassungen) as f(pfad, fassung)
     where a.pfad = f.pfad and a.fassung = f.fassung
       and not exists (select 1 from storage.objects o where o.id = a.speicher_id)
    returning a.pfad)
  select array_agg(pfad) into fertig from weg;
  delete from public.medien_objekte where pfad = any (fertig) and konto_geloescht_am is not null;
  return coalesce(cardinality(fertig), 0);
end $$;
revoke execute on function public.medien_loeschauftraege_erledigt(text[], integer[]) from public, anon, authenticated;
grant execute on function public.medien_loeschauftraege_erledigt(text[], integer[]) to service_role;

-- Ein Upload, der beim Löschen gerade lief, taucht erst danach im Speicher auf.
-- Der Server ruft das stündlich. Nur Dateien ab Einführung dieses Schemas.
create or replace function public.medien_verwaiste_vormerken()
returns integer
language plpgsql volatile security definer set search_path = public, storage as $$
declare
  n integer;
begin
  insert into public.medien_loeschauftraege (pfad, speicher_id)
    select o.name, o.id from storage.objects o
     where o.bucket_id = 'media' and o.owner_id is not null and o.name not like 'beispiel/%'
       and o.created_at > timestamptz '2026-12-23' and o.created_at < now() - interval '10 minutes'
       and not exists (select 1 from auth.users u where u.id::text = o.owner_id)
  on conflict (pfad) do update set speicher_id = excluded.speicher_id, zuletzt = null, fassung = medien_loeschauftraege.fassung + 1
     where medien_loeschauftraege.speicher_id is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.medien_verwaiste_vormerken() from public, anon, authenticated;
grant execute on function public.medien_verwaiste_vormerken() to service_role;

-- Bunny-Datei ohne Zeile (Beleg abgelehnt, Aufräumen gescheitert): nachtragen.
create or replace function public.medien_loeschauftrag_nachtragen(p_pfad text)
returns void
language sql volatile security definer set search_path = public as $$
  insert into public.medien_loeschauftraege (pfad, bunny)
    select p_pfad, true
     where p_pfad not like 'beispiel/%' and not exists (select 1 from public.medien_objekte m where m.pfad = p_pfad)
  on conflict (pfad) do update set bunny = true, zuletzt = null, fassung = medien_loeschauftraege.fassung + 1;
$$;
revoke execute on function public.medien_loeschauftrag_nachtragen(text) from public, anon, authenticated;
grant execute on function public.medien_loeschauftrag_nachtragen(text) to service_role;

-- Alte Clients löschen eigene Dateien selbst, bevor sie konto_loeschen rufen.
-- Gemeldete Belege darf auch dieser Weg nicht entfernen.
create or replace function intern.medium_ist_beleg(p_pfad text)
returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.reports r
                  where r.beleg->>'medien' = public.medien_adresse(p_pfad)
                    and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'));
end $$;
revoke execute on function intern.medium_ist_beleg(text) from public, anon;
grant execute on function intern.medium_ist_beleg(text) to authenticated;
drop policy if exists beleg_loeschsperre on storage.objects;
create policy beleg_loeschsperre on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'media' or not intern.medium_ist_beleg(name));

-- ---------------------------------------------------------------------------
-- 6. Selbstprüfung
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['public.medien_loeschauftraege_holen(integer)','public.medien_loeschauftraege_erledigt(text[],integer[])',
                           'public.medien_verwaiste_vormerken()','public.medien_loeschauftrag_nachtragen(text)',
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
