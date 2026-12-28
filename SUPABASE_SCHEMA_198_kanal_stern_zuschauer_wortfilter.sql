-- ============================================================================
-- Schema 198 (26.12.2026, OF Allein 21): Unterthemen, Zuschauerzahl, Wortfilter.
--
-- 1. Stern an Nachrichten in Community-Unterthemen. `message_stars` verweist auf
--    `messages`; Unterthemen liegen in `community_channel_messages`, dort
--    scheiterte jeder Stern am Fremdschlüssel. Eigene Tabelle, nur eigene Zeilen.
-- 2. Weiterleiten aus Unterthemen: medienreferenz_pruefen() ließ als Vorlage nur
--    Nachrichten aus Chats gelten. Videos und Sprachnachrichten behalten ihre
--    Adresse, darum gilt jetzt auch eine Vorlage aus einem lesbaren Unterthema.
-- 3. Zuschauerzahl im Livestream: Der Gastgeber sah eine erfundene, laufend
--    wachsende Zahl. Jetzt zählt ein kurzlebiges Lebenszeichen je Zuschauer.
-- 4. Wortfilter (Schema 193) auch für Frage und Antworten der Live-Abstimmung (194).
-- 5. Profillinks: Wer das einzelne Linkfeld leert, verliert nur den ersten Link.
--
-- Nach 187, 193 und 194, VOR App und Server. Mehrfach einspielbar.
-- Probe: app/test/_probe198.js
-- ============================================================================

-- --------------------------------------------------- 1. Stern im Unterthema --

create table if not exists public.kanalnachricht_sterne (
  message_id uuid not null references public.community_channel_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists kanalnachricht_sterne_user_idx on public.kanalnachricht_sterne (user_id);
alter table public.kanalnachricht_sterne enable row level security;

drop policy if exists nur_freigegebene on public.kanalnachricht_sterne;
create policy nur_freigegebene on public.kanalnachricht_sterne as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));
drop policy if exists "Eigene Sterne lesen" on public.kanalnachricht_sterne;
create policy "Eigene Sterne lesen" on public.kanalnachricht_sterne for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Eigene Sterne entfernen" on public.kanalnachricht_sterne;
create policy "Eigene Sterne entfernen" on public.kanalnachricht_sterne for delete to authenticated
  using (user_id = (select auth.uid()));
-- Nur an Nachrichten, die ich lesen darf: Die Regeln von community_channel_messages gelten in der
-- Unterabfrage mit. Sonst verriete der Fremdschlüssel, ob es eine Kennung gibt.
drop policy if exists "Eigene Sterne setzen" on public.kanalnachricht_sterne;
create policy "Eigene Sterne setzen" on public.kanalnachricht_sterne for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.community_channel_messages m where m.id = message_id));

revoke all on public.kanalnachricht_sterne from public, anon, authenticated;
grant select, delete, insert (message_id, user_id) on public.kanalnachricht_sterne to authenticated;

-- ------------------------------------------- 2. Weiterleiten aus Unterthemen --

-- Gewinner 198, ersetzt 187: Vorlage darf auch aus einem Unterthema stammen.
-- Läuft weiter als Aufrufer: RLS entscheidet, ob die Vorlage lesbar ist.
create or replace function public.medienreferenz_pruefen()
returns trigger language plpgsql set search_path = public as $$
declare
  s text;
  adresse text;
  p text;
  weiter uuid;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  foreach s in array tg_argv loop
    adresse := to_jsonb(new) ->> s;
    if adresse is null then continue; end if;
    if tg_op = 'UPDATE' and adresse is not distinct from (to_jsonb(old) ->> s) then
      continue;
    end if;
    -- Fremde Formen weist schon der CHECK aus Schema 95 ab.
    if not public.medien_adresse_gueltig(adresse) then continue; end if;
    p := substr(adresse, length(public.medien_adresse('')) + 1);
    if split_part(p, '/', 1) = 'beispiel' then continue; end if;
    if public.medium_selbst_hochgeladen(p) then continue; end if;

    -- Weiterleiten: die Vorlage muss für den Schreibenden lesbar sein
    -- (RLS auf messages und community_channel_messages greift, die Funktion läuft als Aufrufer).
    if tg_table_name = 'messages' and s = 'media_url' then
      weiter := (to_jsonb(new) ->> 'forwarded_from')::uuid;
      if weiter is not null and (exists (
           select 1 from public.messages m
            where m.media_url = adresse and m.sender_id = weiter
              and m.deleted_at is null
              and (m.chat_id = (to_jsonb(new) ->> 'chat_id')::uuid
                   or not exists (select 1 from public.chats c where c.id = m.chat_id and c.datenschutz)))
         or exists (
           select 1 from public.community_channel_messages k
            where k.media_url = adresse and k.sender_id = weiter)) then
        continue;
      end if;
    end if;

    raise exception 'Dieses Medium darfst du nicht verwenden' using errcode = '42501';
  end loop;
  return new;
end $$;
revoke execute on function public.medienreferenz_pruefen() from public, anon, authenticated;

-- ---------------------------------------------- 3. Zuschauerzahl im Livestream --

create table if not exists public.stream_zuschauer (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Je offenem Player eine Zeile: Wer einen von zweien schließt, sieht im anderen noch zu.
  player uuid not null default '00000000-0000-0000-0000-000000000000',
  zuletzt timestamptz not null default clock_timestamp(),
  primary key (post_id, user_id, player)
);
create index if not exists stream_zuschauer_zuletzt_idx on public.stream_zuschauer (zuletzt);
create index if not exists stream_zuschauer_user_idx on public.stream_zuschauer (user_id);
alter table public.stream_zuschauer enable row level security;
drop policy if exists nur_freigegebene on public.stream_zuschauer;
create policy nur_freigegebene on public.stream_zuschauer as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));
-- Kein Zugriff für Clients: Wer zusieht, erfährt niemand, auch nicht der Streamer.
revoke all on public.stream_zuschauer from public, anon, authenticated;

/*
 * Lebenszeichen und Zahl in einem Aufruf (alle vier Sekunden). Wer sendet, zählt
 * nicht mit. Ohne Lebenszeichen gilt jemand nach 20 Sekunden als weg. NULL heißt
 * „unbekannt“ (nicht live, beendet, nicht sichtbar): Dann zeigt die App keine Zahl.
 * p_weg = true meldet diesen Player ab; die Antwort ist dann NULL.
 * Gezählt wird je Stream höchstens alle drei Sekunden, auch wenn viele zugleich
 * kommen oder gehen. Jedes Konto zählt einmal. Wer zusieht, sieht mindestens 1.
 */
drop function if exists public.stream_zuschauen(uuid, boolean);
create or replace function public.stream_zuschauen(p_post uuid, p_weg boolean default false, p_player uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  der_player uuid := coalesce(p_player, '00000000-0000-0000-0000-000000000000');
  sender uuid;
  stand intern.stream_stand%rowtype;
begin
  if ich is null then return null; end if;
  if p_weg then
    delete from public.stream_zuschauer z where z.post_id = p_post and z.user_id = ich and z.player = der_player;
    return null;
  end if;
  if not public.konto_freigegeben() or not public.beitrag_lesbar(p_post) then return null; end if;
  -- for share: Das Ende der Sendung wartet auf diesen Aufruf, danach bleibt kein Eintrag übrig.
  select b.user_id into sender from public.posts b where b.id = p_post and b.kind = 'clip' and b.format = 'live' for share;
  if not found then return null; end if;
  if sender = ich then
    insert into intern.stream_stand as x (post_id, gesehen_am) values (p_post, clock_timestamp())
    on conflict (post_id) do update set gesehen_am = clock_timestamp() where intern.stream_stufe(p_post) <> 'beendet';
  else
    insert into intern.stream_stand (post_id) values (p_post) on conflict do nothing;
  end if;
  if not intern.stream_laeuft(p_post) then return null; end if;

  if sender <> ich then
    update public.stream_zuschauer z set zuletzt = clock_timestamp()
     where z.post_id = p_post and z.user_id = ich and z.player = der_player;
    if not found then
      -- Höchstens zehn Player je Konto und Stream; weitere zeigen nur die Zahl.
      insert into public.stream_zuschauer (post_id, user_id, player)
      select p_post, ich, der_player
       where (select count(*) from public.stream_zuschauer z where z.post_id = p_post and z.user_id = ich) < 10
      on conflict do nothing;
    end if;
  end if;

  select * into stand from intern.stream_stand x where x.post_id = p_post;
  if stand.zahl is null or stand.gezaehlt_am is null or stand.gezaehlt_am <= clock_timestamp() - interval '3 seconds' then
    -- Zählt gerade jemand anderes, reicht dessen letzter Stand. Nur vor der ersten Zahl warten alle.
    if stand.zahl is null then
      select * into stand from intern.stream_stand x where x.post_id = p_post for update;
    else
      perform 1 from intern.stream_stand x where x.post_id = p_post for update skip locked;
      if not found then return case when sender = ich then stand.zahl else nullif(stand.zahl, 0) end; end if;
      select * into stand from intern.stream_stand x where x.post_id = p_post;
    end if;
    -- Unter der Sperre noch einmal: Wer gewartet hat, zählt nicht ein zweites Mal.
    if stand.beendet_am is not null then return null; end if;
    if stand.zahl is null or stand.gezaehlt_am is null or stand.gezaehlt_am <= clock_timestamp() - interval '3 seconds' then
      update intern.stream_stand x set gezaehlt_am = clock_timestamp(), zahl = (
        select count(distinct z.user_id) from public.stream_zuschauer z
         where z.post_id = p_post and z.user_id <> sender and z.zuletzt > clock_timestamp() - interval '20 seconds')
       where x.post_id = p_post returning x.zahl into stand.zahl;
    end if;
  end if;
  -- Seit der letzten Zählung (0) kamen vielleicht mehrere dazu: Bis zur nächsten lieber keine Zahl als eine falsche.
  return case when sender = ich then stand.zahl else nullif(stand.zahl, 0) end;
end;
$$;

/**
 * „Beenden“ getippt: sofort und in einem Schritt, nicht erst nach der Wahl über
 * die Aufzeichnung. Abstimmung zu, Zuschauer gelöscht, Profil nicht mehr live.
 * Wartet auf laufende Meldungen (for share dort). Zweimal beenden ist erlaubt.
 */
create or replace function public.stream_beenden(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  perform 1 from public.posts b where b.id = p_post and b.user_id = ich and b.kind = 'clip' and b.format = 'live' for no key update;
  if not found then
    raise exception 'Diesen Livestream gibt es nicht mehr.' using errcode = '42501';
  end if;
  insert into intern.stream_stand as x (post_id, beendet_am, zahl) values (p_post, clock_timestamp(), 0)
  on conflict (post_id) do update set beendet_am = coalesce(x.beendet_am, clock_timestamp()), zahl = 0;
  delete from public.stream_zuschauer z where z.post_id = p_post;
  update public.stream_umfragen u set beendet_am = clock_timestamp() where u.post_id = p_post and u.beendet_am is null;
  update public.profiles p set live = null where p.id = ich and p.live is not null;
end;
$$;

/**
 * Wer ohne Abmeldung weg ist (Absturz, kein Netz): Eintrag nach höchstens zwei Minuten
 * gelöscht. Meldet sich die sendende App fünf Minuten nicht, endet die Sendung samt
 * Abstimmung; eine kürzere Unterbrechung lässt die Abstimmung offen (Schema 194).
 */
create or replace function intern.stream_zuschauer_aufraeumen()
returns void language sql security definer set search_path = '' as $$
  delete from public.stream_zuschauer z where z.zuletzt < clock_timestamp() - interval '30 seconds';
  update intern.stream_stand x set beendet_am = clock_timestamp(), zahl = 0
   where x.post_id in (select y.post_id from intern.stream_stand y
                        where y.beendet_am is null and y.gesehen_am < clock_timestamp() - interval '5 minutes' for update skip locked);
  update public.stream_umfragen u set beendet_am = clock_timestamp()
   where u.id in (select o.id from public.stream_umfragen o where o.beendet_am is null and intern.stream_stufe(o.post_id) = 'beendet'
                     for update skip locked);
$$;
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-stream-zuschauer', '* * * * *', 'select intern.stream_zuschauer_aufraeumen()');

/** Sendung zu Ende (als Video veröffentlicht). Beim Löschen des Beitrags macht das der Fremdschlüssel. */
create or replace function intern.stream_zuschauer_weg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stream_zuschauer z where z.post_id = new.id;
  return null;
end;
$$;
drop trigger if exists stream_zuschauer_weg on public.posts;
create trigger stream_zuschauer_weg after update of format on public.posts
  for each row when (old.format = 'live' and new.format is distinct from 'live') execute function intern.stream_zuschauer_weg();

-- -------------------------------------- 4. Wortfilter für Live-Abstimmungen --

/*
 * Wie intern.wortfilter_ausloeser(), aber je Antwort einzeln: Als ein Text geprüft,
 * träfen Wörter über die Grenze zweier Antworten hinweg. Eigener Name, weil
 * Schema 193 genau vier Auslöser namens `wortfilter` erwartet.
 */
create or replace function intern.stream_umfrage_wortfilter()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  teil text;
  wort text;
begin
  -- Ohne Anmeldung schreibt nur die Wartung (wie in 193).
  if auth.uid() is null then return new; end if;
  foreach teil in array array_prepend(new.frage, new.antworten) loop
    wort := intern.wortfilter(teil, 'kommentar');
    if wort is not null then
      raise exception '„%“ geht hier nicht. Formuliere es bitte anders.', wort
        using errcode = 'P0001', hint = 'wortfilter';
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists stream_umfrage_wortfilter on public.stream_umfragen;
create trigger stream_umfrage_wortfilter before insert or update of frage, antworten on public.stream_umfragen
  for each row execute function intern.stream_umfrage_wortfilter();

-- ------------------------------------------- 5. Einzellink leeren (Schema 88) --

/*
 * Ersetzt die Fassung aus 88. Neu: Wer im kleinen Profilformular das eine Linkfeld
 * leert, entfernt nur den ersten Link; der nächste rückt als Einzellink nach.
 */
create or replace function public.profil_links_abgleichen()
returns trigger language plpgsql set search_path = public as $$
declare
  einzel text;
  rest   jsonb;
begin
  if new.links is null then
    new.links := '[]'::jsonb;
  end if;
  if tg_op = 'INSERT' then
    if jsonb_array_length(new.links) > 0 then
      new.link := new.links->0->>'url';
    end if;
    return new;
  end if;

  if new.links is distinct from old.links then
    -- Die neue Seite hat geschrieben: der erste Link ist der Einzellink.
    new.link := coalesce(new.links->0->>'url', '');
  elsif new.link is distinct from old.link then
    -- Ein Schreiber, der nur `link` kennt. Die übrigen Links bleiben immer stehen.
    einzel := btrim(coalesce(new.link, ''));
    rest := case when jsonb_array_length(coalesce(old.links, '[]'::jsonb)) > 1
                 then old.links - 0 else '[]'::jsonb end;
    if einzel = '' then
      new.links := rest;
      new.link := coalesce(rest->0->>'url', '');
    else
      if einzel !~* '^[a-z][a-z0-9+.-]*:' then
        einzel := 'https://' || einzel;
      end if;
      if public.profil_links_gueltig(jsonb_build_array(jsonb_build_object('url', einzel, 'titel', ''))) then
        new.links := jsonb_build_array(jsonb_build_object('url', einzel, 'titel', '')) || rest;
        new.link := einzel;
      else
        -- Keine gültige Webadresse (z. B. alter Freitext): die Liste nicht
        -- mit Unsinn füllen; `link` bleibt, wie der Schreiber es wollte.
        new.links := rest;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.profil_links_abgleichen() from public, anon;

-- ------------------------------------------------------------------ Rechte --

revoke execute on function public.stream_zuschauen(uuid, boolean, uuid), public.stream_beenden(uuid) from public, anon;
grant execute on function public.stream_zuschauen(uuid, boolean, uuid), public.stream_beenden(uuid) to authenticated;
revoke execute on function intern.stream_zuschauer_aufraeumen(), intern.stream_zuschauer_weg(),
  intern.stream_umfrage_wortfilter() from public, anon, authenticated;

-- ------------------------------------------- Auskunft und Zurücksetzen --
do $$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
begin
  if position('kanalnachricht_sterne' in d) = 0 then
    d := replace(d, '(''stream_kommentare'',',
      '(''markierte_kanalnachrichten'', ''kanalnachricht_sterne'', ''user_id'', ''{}''),' || chr(10)
      || '      (''livestream_zuschauen'', ''stream_zuschauer'', ''user_id'', ''{}''),' || chr(10) || '      (''stream_kommentare'',');
    if position('kanalnachricht_sterne' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('kanalnachricht_sterne' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.message_stars where user_id = ziel;)',
      E'\\1\n  delete from public.kanalnachricht_sterne where user_id = ziel;\n  delete from public.stream_zuschauer where user_id = ziel;');
    if position('kanalnachricht_sterne' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rechtstexte: Datenschutz Fassung 14 und Nutzungsbedingungen Fassung 3
-- gilt_ab vor dem Einspielen auf den Live-Tag setzen. Die Prüfsumme enthält den Text
-- der Fassungen davor (13 aus 196, 2 aus 193): Ändert sich dort etwas, hier neu berechnen.
-- ---------------------------------------------------------------------------

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 14, 'e0256a2eda47cc4a', 'kenntnis', '2027-01-02 04:00+01'),
  ('nutzungsbedingungen', 3, 'da2d4051a5878773', 'zustimmung', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select distinct e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from (values ('datenschutz', 13, 14), ('nutzungsbedingungen', 2, 3)) as v(dokument, alt, neu)
  join public.einwilligungen e on e.dokument = v.dokument and e.version = v.alt and e.art in ('zustimmung', 'kenntnis')
  join public.rechtstext_fassungen f on f.dokument = v.dokument and f.version = v.neu
 where public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = v.dokument and x.version = v.neu);

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('authenticated', 'public.stream_zuschauer', 'select, insert, update, delete')
     or has_table_privilege('anon', 'public.kanalnachricht_sterne', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.kanalnachricht_sterne', 'update')
     or has_function_privilege('anon', 'public.stream_zuschauen(uuid,boolean,uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.stream_umfrage_wortfilter()', 'execute') then
    raise exception 'Schema 198: Rechte zu weit';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.medienreferenz_pruefen()'::regprocedure) then
    raise exception 'Schema 198: medienreferenz_pruefen muss als Aufrufer laufen';
  end if;
  if (select count(*) from cron.job where jobname = 'all-media-stream-zuschauer') <> 1 then
    raise exception 'Schema 198: Aufräumjob fehlt';
  end if;
end $$;
