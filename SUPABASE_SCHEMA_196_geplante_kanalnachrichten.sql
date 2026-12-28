-- ===========================================================================
--  All Media — Schema 196: Geplante Nachrichten in Community-Unterthemen
--  Paket OF Allein 14 (ID-1312-3) · Stand 25.12.2026
--
--  Gegenstück zu 192 (Messenger), gleiche Grenzen: nur Text, höchstens ein Jahr
--  voraus, über eine Stunde Verspätung geht nichts mehr hinaus.
--
--  1. intern.geplante_kanalnachrichten: ein Plan je Zeile, seine Kennung wird die
--     Kennung der Nachricht. Schlüssel ist (sender_id, id): Trifft jemand die
--     Kennung eines fremden Plans, erfährt er davon nichts.
--     Kein Direktzugriff, nur über die Funktionen unten. Unterthemen sind nicht
--     Ende-zu-Ende verschlüsselt, der Text liegt also lesbar auf dem Server.
--  2. intern.kanal_schreiben_erlaubt(): die INSERT-Regeln von
--     community_channel_messages ohne Sitzung. Ohne Sitzung (cron) antworten
--     konto_freigegeben() und nicht_gesperrt() mit „ja“ und kanal_sichtbar()
--     nur für öffentliche Communitys. ÄNDERT SICH EINE DIESER REGELN, HIER
--     NACHZIEHEN; test/_probe196.js vergleicht beide.
--  3. intern.geplante_kanal_lauf(): jede Minute über pg_cron, ohne App.
--     Markierungen, Mitteilungen, Klingel und Löschfrist kommen aus den
--     Auslösern der Nachricht, also erst bei der Zustellung.
--
--  Nach 192, VOR der App. Idempotent, ohne begin/commit.
--  Wird intern.datenauskunft oder zuruecksetzen neu eingespielt → diese Datei erneut.
-- ===========================================================================

create table if not exists intern.geplante_kanalnachrichten (
  sender_id  uuid not null references public.profiles(id) on delete cascade,
  id         uuid not null,
  channel_id uuid not null references public.community_channels(id) on delete cascade,
  faellig    timestamptz not null,
  text       text not null check (btrim(text) <> '' and char_length(text) <= 20000),
  version    integer not null default 1,
  zustand    text not null default 'geplant' check (zustand in ('geplant', 'gescheitert')),
  grund      text check (grund in ('kanal', 'verspaetet', 'fehler')),
  versuche   smallint not null default 0,
  erstellt   timestamptz not null default now(),
  geaendert  timestamptz not null default now(),
  primary key (sender_id, id)
);
create index if not exists geplante_kanalnachrichten_faellig on intern.geplante_kanalnachrichten (faellig) where zustand = 'geplant';
create index if not exists geplante_kanalnachrichten_kanal on intern.geplante_kanalnachrichten (channel_id);

alter table intern.geplante_kanalnachrichten enable row level security;
revoke all on intern.geplante_kanalnachrichten from public, anon, authenticated;

-- ------------------------------------------------------------- Prüfregel --

/* Was die Regeln „Im Kanal schreiben“, nur_freigegebene, nicht_gesperrt und nicht_ausgeblendet verlangen. */
create or replace function intern.kanal_schreiben_erlaubt(p_kanal uuid, p_sender uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.konto_stand(p_sender) = 'frei'
     and not public.gesperrt(p_sender, 'alles')
     and public.unterthema_zugang(p_kanal, p_sender)
     and exists (select 1 from public.community_channels k join public.communities c on c.id = k.community_id
                  where k.id = p_kanal and c.moderiert_am is null
                    and (c.visibility = 'public' or c.created_by = p_sender
                         or exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = p_sender)));
$$;
revoke execute on function intern.kanal_schreiben_erlaubt(uuid, uuid) from public, anon, authenticated;

-- -------------------------------------------------------------- Zustellung --

/*
 * Ausblenden (102) und Zustellen nacheinander: Nach einer bestätigten Ausblendung kommt nichts mehr an.
 * Zustellungen teilen sich die Sperre. Eine Zeilensperre überkreuzte sich mit dem Austritt (Plan → Mitgliederzahl).
 * Eine Sperre für alle Communitys und je Anweisung, nicht je Zeile: Ein Zeilenauslöser hält die Community
 * schon, während er wartet. Dann wartet der Austritt auf sie und die Zustellung auf den Austritt.
 */
create or replace function intern.ausblendsperre(p_geteilt boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_geteilt then perform pg_advisory_xact_lock_shared(hashtextextended('ausblenden', 0));
  else perform pg_advisory_xact_lock(hashtextextended('ausblenden', 0));
  end if;
end $$;
revoke execute on function intern.ausblendsperre(boolean) from public, anon, authenticated;
create or replace function intern.ausblenden_abwarten() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.ausblendsperre(false);
  return null;
end $$;
revoke execute on function intern.ausblenden_abwarten() from public, anon, authenticated;
drop trigger if exists ausblenden_abwarten on public.communities;
create trigger ausblenden_abwarten before update of moderiert_am on public.communities
  for each statement execute function intern.ausblenden_abwarten();

/*
 * Ein Plan. Sperrfolge: Ausblendsperre → Profil → Community → Unterthema → Plan, die Zeilen
 * oben nur FOR KEY SHARE: Beitritt und Austritt zählen in communities mit und warten
 * darauf nicht. Löschen von Konto, Community oder Unterthema beginnt oben.
 */
create or replace function intern.geplante_kanal_zustellen_eine(p_sender uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  p     intern.geplante_kanalnachrichten;
  warum text;
  wann  timestamptz;
begin
  select * into p from intern.geplante_kanalnachrichten g where g.sender_id = p_sender and g.id = p_id;
  if p.id is null then return 'weg'; end if;
  begin
    perform intern.ausblendsperre(true);
    perform 1 from public.profiles x where x.id = p_sender for key share;
    perform 1 from public.communities c
      where c.id = (select k.community_id from public.community_channels k where k.id = p.channel_id) for key share;
    perform 1 from public.community_channels k where k.id = p.channel_id for key share;
    -- Wartet auf ein laufendes Ändern oder einen zweiten Lauf und liest danach neu.
    select * into p from intern.geplante_kanalnachrichten g
      where g.sender_id = p_sender and g.id = p_id and g.zustand = 'geplant' and g.faellig <= now() for update;
    if p.id is null then return 'weg'; end if;

    if p.faellig < clock_timestamp() - interval '1 hour' then warum := 'verspaetet';
    elsif not intern.kanal_schreiben_erlaubt(p.channel_id, p_sender) then warum := 'kanal';
    end if;
    if warum is not null then
      update intern.geplante_kanalnachrichten g set zustand = 'gescheitert', grund = warum, geaendert = now()
       where g.sender_id = p_sender and g.id = p_id;
      return warum;
    end if;

    -- clock_timestamp(): now() ist im ganzen Lauf gleich, zwei Pläne stünden sonst in zufälliger Folge.
    wann := clock_timestamp();
    select coalesce(max(m.created_at) + interval '1 millisecond', wann) into wann from public.community_channel_messages m
     where m.channel_id = p.channel_id and m.sender_id = p_sender and m.created_at >= wann and m.created_at < wann + interval '30 seconds';
    -- Noch einmal am Ende: Rechteprüfung und Zeitsuche können die Stundengrenze überschritten haben.
    if greatest(wann, clock_timestamp()) > p.faellig + interval '1 hour' then
      update intern.geplante_kanalnachrichten g set zustand = 'gescheitert', grund = 'verspaetet', geaendert = now()
       where g.sender_id = p_sender and g.id = p_id;
      return 'verspaetet';
    end if;
    insert into public.community_channel_messages (id, channel_id, sender_id, text, created_at)
    values (p.id, p.channel_id, p_sender, p.text, wann);
    delete from intern.geplante_kanalnachrichten g where g.sender_id = p_sender and g.id = p_id;
    insert into intern.geplante_abschluesse (sender_id, id, art) values (p_sender, p_id, 'zugestellt')
    on conflict (sender_id, id) do update set art = excluded.art, am = now();
    return 'zugestellt';
  exception
    -- Gerade gesperrt: nächste Minute noch einmal.
    when lock_not_available or deadlock_detected or serialization_failure then return 'spaeter';
    when others then
      raise warning 'Geplante Kanalnachricht %: %', p_id, sqlstate;
  end;
  -- Hierher nur nach einem Fehler; alles aus dem Block oben ist zurückgerollt.
  begin
    update intern.geplante_kanalnachrichten g
       set versuche = g.versuche + 1, geaendert = now(),
           zustand = case when g.versuche >= 2 then 'gescheitert' else g.zustand end,
           grund   = case when g.versuche >= 2 then 'fehler' else g.grund end
   where g.sender_id = p_sender and g.id = p_id and g.zustand = 'geplant' and g.version = p.version;
  exception when lock_not_available or deadlock_detected then return 'spaeter';
  end;
  return 'fehler';
end $$;
revoke execute on function intern.geplante_kanal_zustellen_eine(uuid, uuid) from public, anon, authenticated;

-- Je Plan eine Transaktion, siehe intern.geplante_lauf in Schema 192.
drop function if exists intern.geplante_kanal_zustellen();
create or replace procedure intern.geplante_kanal_lauf(p_je_plan boolean default true)
language plpgsql as $$
declare z record;
begin
  -- Je Unterthema in der Folge, in der geplant wurde. Feste Folge, damit zwei Läufe einander nicht über Kreuz sperren.
  for z in select x.sender_id, x.id from (select g.* from intern.geplante_kanalnachrichten g
                                           where g.zustand = 'geplant' and g.faellig <= now() order by g.faellig, g.erstellt limit 500) x
            order by x.channel_id, x.faellig, x.erstellt, x.sender_id, x.id
  loop
    perform intern.geplante_kanal_zustellen_eine(z.sender_id, z.id);
    if p_je_plan then commit; end if;
  end loop;
  delete from intern.geplante_kanalnachrichten g where g.zustand = 'gescheitert' and g.geaendert < now() - interval '30 days';
end $$;
revoke execute on procedure intern.geplante_kanal_lauf(boolean) from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-geplante-kanalnachrichten', '* * * * *', 'call intern.geplante_kanal_lauf()');

-- Wer die Community verlässt oder aus einem privaten Unterthema genommen wird,
-- verliert seine Pläne dort; ein Wiedereintritt belebt sie nicht.
create or replace function intern.geplante_kanal_beim_verlassen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'community_members' then
    delete from intern.geplante_kanalnachrichten g using public.community_channels k
     where g.sender_id = old.user_id and k.id = g.channel_id and k.community_id = old.community_id;
  elsif not public.unterthema_zugang(old.channel_id, old.user_id) then
    delete from intern.geplante_kanalnachrichten g where g.sender_id = old.user_id and g.channel_id = old.channel_id;
  end if;
  return null;
end $$;
revoke execute on function intern.geplante_kanal_beim_verlassen() from public, anon, authenticated;
drop trigger if exists geplante_kanal_beim_verlassen on public.community_members;
create trigger geplante_kanal_beim_verlassen after delete on public.community_members
  for each row execute function intern.geplante_kanal_beim_verlassen();
drop trigger if exists geplante_kanal_beim_verlassen on public.unterthema_mitglieder;
create trigger geplante_kanal_beim_verlassen after delete on public.unterthema_mitglieder
  for each row execute function intern.geplante_kanal_beim_verlassen();

-- ------------------------------------------------------ Funktionen der App --

/*
 * Planen (p_version null) oder ändern (p_version = gesehene Fassung).
 * p_konto: Nach einem Kontowechsel darf ein laufender Aufruf nicht beim
 * anderen Konto landen. Ein wiederholter Aufruf mit derselben Kennung legt
 * nichts doppelt an.
 * Antwort: { zustand: 'geplant' | 'zugestellt' | 'weg' | 'veraltet', version }
 */
create or replace function public.kanalnachricht_planen(
  p_konto uuid, p_kanal uuid, p_id uuid, p_faellig timestamptz, p_text text, p_version integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  alt intern.geplante_kanalnachrichten;
  neu integer;
  comm uuid;
  wurde text;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if p_id is not null then perform intern.plansperre(ich, p_id); end if;
  if p_id is null or p_faellig is null or p_faellig <= clock_timestamp() then
    -- Ging nur die Antwort verloren und ist sie schon da, zählt das. Gilt auch für eine Änderung.
    if exists (select 1 from public.community_channel_messages m where m.id = p_id and m.sender_id = ich) then
      return jsonb_build_object('zustand', 'zugestellt');
    end if;
    wurde := intern.geplante_abschluss(ich, p_id);
    if wurde is not null then return jsonb_build_object('zustand', wurde); end if;
    select * into alt from intern.geplante_kanalnachrichten g where g.sender_id = ich and g.id = p_id and g.channel_id = p_kanal;
    if alt.id is not null and p_version is distinct from alt.version then
      if alt.zustand = 'gescheitert' then return jsonb_build_object('zustand', 'gescheitert', 'version', alt.version, 'grund', alt.grund); end if;
      -- Steht der eigene Versuch da, wartet er nur noch auf den nächsten Lauf.
      return jsonb_build_object('zustand', case when alt.faellig = p_faellig and alt.text = p_text then 'geplant' else 'veraltet' end, 'version', alt.version);
    end if;
    raise exception 'Der Zeitpunkt liegt in der Vergangenheit.' using errcode = '22023';
  end if;
  if p_faellig > now() + interval '366 days' then
    raise exception 'Höchstens ein Jahr im Voraus.' using errcode = '22023';
  end if;
  if btrim(coalesce(p_text, '')) = '' or char_length(p_text) > 20000 then
    raise exception 'Die Nachricht ist leer oder zu lang.' using errcode = '22023';
  end if;
  -- Gleiche Folge wie die Zustellung und jedes Löschen, sonst 40P01. Die beiden Mitgliedszeilen
  -- halten Austritt und Ausschluss auf: Sie räumen diesen Plan danach mit ab.
  perform 1 from public.profiles x where x.id = ich for key share;
  select k.community_id into comm from public.community_channels k where k.id = p_kanal;
  perform 1 from public.communities c where c.id = comm for key share;
  perform 1 from public.community_channels k where k.id = p_kanal for key share;
  perform 1 from public.community_members m where m.community_id = comm and m.user_id = ich for key share;
  perform 1 from public.unterthema_mitglieder m where m.channel_id = p_kanal and m.user_id = ich for key share;
  -- Ein Satz für alle Gründe: Er verrät nicht, ob es das Unterthema gibt.
  if not intern.kanal_schreiben_erlaubt(p_kanal, ich) then
    raise exception 'In diesem Unterthema lässt sich keine Nachricht planen.' using errcode = '42501';
  end if;

  select * into alt from intern.geplante_kanalnachrichten g where g.sender_id = ich and g.id = p_id for update;
  if alt.id is null then
    if exists (select 1 from public.community_channel_messages m where m.id = p_id and m.sender_id = ich) then
      return jsonb_build_object('zustand', 'zugestellt');
    end if;
    if p_version is not null then return jsonb_build_object('zustand', 'weg'); end if;
    wurde := intern.geplante_abschluss(ich, p_id);
    if wurde is not null then return jsonb_build_object('zustand', wurde); end if;
    -- Zwei Aufrufe zugleich zählen sonst beide denselben Stand.
    perform pg_advisory_xact_lock(hashtextextended('geplant_kanal:' || ich::text, 0));
    if (select count(*) from intern.geplante_kanalnachrichten g where g.sender_id = ich) >= 100 then
      raise exception 'Du hast schon 100 Nachrichten geplant.' using errcode = '54000';
    end if;
  elsif alt.channel_id <> p_kanal then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  elsif p_version is null and alt.zustand = 'gescheitert' then
    return jsonb_build_object('zustand', 'gescheitert', 'version', alt.version, 'grund', alt.grund);
  -- Derselbe Aufruf noch einmal ändert nichts; alles andere nur mit der gesehenen Fassung.
  elsif p_version is distinct from alt.version and alt.zustand = 'geplant' and alt.faellig = p_faellig and alt.text = p_text then
    return jsonb_build_object('zustand', 'geplant', 'version', alt.version);
  elsif p_version is distinct from alt.version then
    return jsonb_build_object('zustand', 'veraltet', 'version', alt.version);
  end if;

  insert into intern.geplante_kanalnachrichten as g (sender_id, id, channel_id, faellig, text)
  values (ich, p_id, p_kanal, p_faellig, p_text)
  on conflict (sender_id, id) do update set
    faellig = excluded.faellig, text = excluded.text, version = g.version + 1,
    zustand = 'geplant', grund = null, versuche = 0, geaendert = now()
    where g.channel_id = p_kanal
  returning g.version into neu;
  if neu is null then raise exception 'Nicht erlaubt' using errcode = '42501'; end if;
  return jsonb_build_object('zustand', 'geplant', 'version', neu);
end $$;

/* Eigene Pläne. p_kanal null: alle, für den Hinweis in der Liste der Unterthemen. */
create or replace function public.geplante_kanalnachrichten(p_konto uuid, p_kanal uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'channel_id', g.channel_id, 'faellig', g.faellig, 'text', g.text,
             'version', g.version, 'zustand', g.zustand, 'grund', g.grund) order by g.faellig, g.id)
      from intern.geplante_kanalnachrichten g
     where g.sender_id = ich and (p_kanal is null or g.channel_id = p_kanal)), '[]'::jsonb);
end $$;

/* Antwort: 'abgebrochen', 'zugestellt' (zu spät) oder 'weg'. */
create or replace function public.geplante_kanalnachricht_abbrechen(p_konto uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  gab_es boolean;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  perform intern.plansperre(ich, p_id);
  -- Wartet auf eine laufende Zustellung; danach ist die Zeile weg und zählt nicht mehr.
  -- Gleiche Folge wie Planen und Zustellen: erst das Profil.
  perform 1 from public.profiles x where x.id = ich for key share;
  delete from intern.geplante_kanalnachrichten g where g.sender_id = ich and g.id = p_id;
  gab_es := found;
  if not gab_es and (exists (select 1 from public.community_channel_messages m where m.id = p_id and m.sender_id = ich)
                     or intern.geplante_abschluss(ich, p_id) = 'zugestellt') then
    return 'zugestellt';
  end if;
  -- Vermerk wie in geplante_abbrechen (192).
  perform intern.geplante_abbruch_vermerken(ich, p_id);
  return case when gab_es then 'abgebrochen' else 'weg' end;
end $$;

revoke execute on function public.kanalnachricht_planen(uuid, uuid, uuid, timestamptz, text, integer) from public, anon;
revoke execute on function public.geplante_kanalnachrichten(uuid, uuid) from public, anon;
revoke execute on function public.geplante_kanalnachricht_abbrechen(uuid, uuid) from public, anon;
grant execute on function public.kanalnachricht_planen(uuid, uuid, uuid, timestamptz, text, integer) to authenticated;
grant execute on function public.geplante_kanalnachrichten(uuid, uuid) to authenticated;
grant execute on function public.geplante_kanalnachricht_abbrechen(uuid, uuid) to authenticated;

-- ------------------------------------------- Datenauskunft, Zurücksetzen --

do $$
declare d text;
begin
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('geplante_kanalnachrichten' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'',',
      '''geplante_kanalnachrichten'', coalesce((select jsonb_agg(to_jsonb(g) - ''sender_id'' - ''versuche'' order by g.faellig)' || chr(10) ||
      '        from intern.geplante_kanalnachrichten g where g.sender_id = ich), ''[]''::jsonb),' || chr(10) || '      ''telefonbuch_abgleich_anzahl'',');
    d := replace(d, 'return jsonb_build_object(''json_bytes'', bytes);',
      'bytes := bytes + coalesce((select sum(octet_length(g.text) + 300)' || chr(10) ||
      '      from intern.geplante_kanalnachrichten g where g.sender_id = ich), 0);' || chr(10) ||
      '    return jsonb_build_object(''json_bytes'', bytes);');
    if (length(d) - length(replace(d, 'intern.geplante_kanalnachrichten', ''))) / length('intern.geplante_kanalnachrichten') <> 2 then
      raise exception 'datenauskunft: Anker nicht gefunden';
    end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('geplante_kanalnachrichten' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.location_requests)', E'\n  delete from intern.geplante_kanalnachrichten where sender_id = ziel;\\1');
    if position('geplante_kanalnachrichten' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rechtstexte: Datenschutz Fassung 13
-- gilt_ab vor dem Einspielen auf den Live-Tag setzen. Die Prüfsumme enthält den Text
-- der Fassungen davor: Ändert sich dort etwas, hier neu berechnen (test:recht nennt sie).
-- ---------------------------------------------------------------------------

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 13, 'f16910a8b2bfcfb6', 'kenntnis', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select distinct e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from (values ('datenschutz', 12, 13)) as v(dokument, alt, neu)
  join public.einwilligungen e on e.dokument = v.dokument and e.version = v.alt and e.art in ('zustimmung', 'kenntnis')
  join public.rechtstext_fassungen f on f.dokument = v.dokument and f.version = v.neu
 where public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = v.dokument and x.version = v.neu);


-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('authenticated', 'intern.geplante_kanalnachrichten', 'select, insert, update, delete')
     or has_function_privilege('authenticated', 'intern.kanal_schreiben_erlaubt(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.ausblendsperre(boolean)', 'execute')
     or has_function_privilege('authenticated', 'intern.geplante_kanal_lauf(boolean)', 'execute')
     or has_function_privilege('authenticated', 'intern.geplante_kanal_zustellen_eine(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.kanalnachricht_planen(uuid,uuid,uuid,timestamptz,text,integer)', 'execute')
     or has_function_privilege('anon', 'public.geplante_kanalnachrichten(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.geplante_kanalnachricht_abbrechen(uuid,uuid)', 'execute') then
    raise exception 'Schema 196: Rechte zu weit';
  end if;
  if (select count(*) from cron.job where jobname = 'all-media-geplante-kanalnachrichten') <> 1 then
    raise exception 'Schema 196: Zeitplan fehlt';
  end if;
end $$;

notify pgrst, 'reload schema';
