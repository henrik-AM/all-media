-- ============================================================================
-- Schema 194 (25.12.2026, OF Allein 15): Story nachträglich bearbeiten,
-- Abstimmungen im Livestream, gemeinsame Freunde unter Videos.
--
-- 1. Story: Text, Filter und Markierungen bis eine Stunde nach dem Posten,
--    nur über story_bearbeiten(). Medium, Bereich und Ablauf bleiben. Direkt
--    schreiben kann weiterhin niemand: `stories` hat keine erlaubende
--    UPDATE-Regel, und das soll so bleiben.
-- 2. Live-Abstimmung: eigene Tabellen ohne Zugriff für Clients. `polls` taugt
--    dafür nicht: dort liest jeder alle Stimmen, jeder darf an fremde Beiträge
--    eine Umfrage hängen, und die Einfachwahl prüft nur der Client.
-- 3. Gemeinsame Freunde = gegenseitiges, angenommenes Folgen mit beiden.
--
-- Läuft ohne und mit Schema 192/193; mehrfach einspielbar.
-- ============================================================================

-- ------------------------------------------------------- 1. Story bearbeiten --

alter table public.stories add column if not exists bearbeitet_am timestamptz;

/** Solange lässt sich eine Story ändern. */
create or replace function intern.story_frist_offen(p_erstellt timestamptz, p_bis timestamptz)
returns boolean language sql volatile set search_path = '' as $$
  select p_erstellt + interval '1 hour' > clock_timestamp() and p_bis > clock_timestamp();
$$;

/*
 * Wer wurde je in dieser Story markiert? Markieren, entfernen und wieder
 * markieren meldet sich nur einmal, und wer seine Markierung selbst entfernt,
 * lässt sich in derselben Story nicht noch einmal markieren.
 */
create table if not exists intern.story_markierung_verlauf (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selbst_entfernt boolean not null default false,
  primary key (story_id, user_id)
);
create index if not exists story_markierung_verlauf_user_idx on intern.story_markierung_verlauf (user_id);
alter table intern.story_markierung_verlauf enable row level security;
revoke all on intern.story_markierung_verlauf from public, anon, authenticated;
insert into intern.story_markierung_verlauf (story_id, user_id)
  select t.story_id, t.user_id from public.story_tags t on conflict do nothing;

/*
 * Ersetzt die Fassung aus Schema 72. Neu: die Stunde gilt auch für den direkten
 * Weg über story_tags, Blockierte werden in jedem Bereich ausgenommen (der
 * Hinweis geht auch in den Messenger- oder Community-Chat), und eine selbst
 * entfernte Markierung kommt nicht wieder.
 */
create or replace function intern.darf_story_markieren(ziel_story uuid, wen uuid, wer uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  s record;
begin
  select x.user_id, x.created_at, x.expires_at into s from public.stories x where x.id = ziel_story;
  if s.user_id is null or wer is null or wen is null or s.user_id <> wer or wen = wer then
    return false;
  end if;
  if not intern.story_frist_offen(s.created_at, s.expires_at) then
    return false;
  end if;
  if exists (select 1 from public.blocks b
              where (b.user_id = wen and b.blocked_user_id = wer) or (b.user_id = wer and b.blocked_user_id = wen)) then
    return false;
  end if;
  if exists (select 1 from intern.story_markierung_verlauf v
              where v.story_id = ziel_story and v.user_id = wen and v.selbst_entfernt) then
    return false;
  end if;
  return public.darf_markieren_person(wer, wen);
end;
$$;

/** Ersetzt die Fassung aus Schema 75; neu ist nur der Verlauf (einmal melden). */
create or replace function public.mitteilung_bei_story_markierung()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_story     public.stories%rowtype;
  v_von       uuid;
  v_chat      uuid;
begin
  select * into v_story from public.stories where id = new.story_id;
  if v_story.id is null then
    return new;
  end if;
  v_von := coalesce(auth.uid(), v_story.user_id);

  -- Wer sich selbst markiert, bekommt nichts.
  if v_von = new.user_id then
    return new;
  end if;

  -- Schema 194: je Story und Person nur einmal, auch nach Entfernen und Neusetzen.
  insert into intern.story_markierung_verlauf (story_id, user_id)
  values (new.story_id, new.user_id) on conflict do nothing;
  if not found then
    return new;
  end if;

  -- (3) Glocke nur, wenn die Story in Videos steht.
  if v_story.in_videos then
    perform public.mitteilung_anlegen(
      new.user_id, v_von, 'mention', 'videos', 'story', new.story_id
    );
  end if;

  -- (2) Der Chat: Messenger, sonst Community, sonst neue Community-Anfrage.
  v_chat := coalesce(
    public.zweierchat(v_von, new.user_id, 'messenger'),
    public.zweierchat(v_von, new.user_id, 'community')
  );

  if v_chat is null then
    insert into public.chats (is_group, created_by, bereich)
    values (false, v_von, 'community')
    returning id into v_chat;

    insert into public.chat_members (chat_id, user_id)
    values (v_chat, v_von), (v_chat, new.user_id)
    on conflict do nothing;

    -- Als Anfrage, damit der Empfänger annimmt oder ablehnt wie bei jeder
    -- ersten Nachricht von Fremden. Das UPDATE (statt gleich beim INSERT)
    -- ist Absicht: mitteilung_bei_chatanfrage() meldet die Anfrage in der
    -- Communitys-Glocke nur beim Wechsel offen -> wartet.
    update public.chats
       set anfrage_zustand = 'wartet', anfrage_von = v_von
     where id = v_chat and anfrage_zustand = 'offen';
  end if;

  -- Gleiche Story, gleicher Chat: nicht doppelt.
  if not exists (
    select 1 from public.messages
     where chat_id = v_chat and reply_to_story = new.story_id
       and hinweis = 'story_markierung' and sender_id = v_von
  ) then
    insert into public.messages (chat_id, sender_id, text, reply_to_story, hinweis, krypto)
    values (v_chat, v_von, '', new.story_id, 'story_markierung', 0);
  end if;

  update public.chats set updated_at = now() where id = v_chat;
  return new;
end $$;

/**
 * Beim Posten: Markierungen und Namensschilder entstehen mit der Story in einem Schritt.
 * Ein Schild bleibt nur für Personen, die sich markieren lassen und sich wieder austragen
 * können. Gilt für jeden Client, auch für ältere Fassungen der App.
 */
create or replace function intern.story_markierungen_anlegen()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  if auth.uid() is distinct from new.user_id then return null; end if;
  -- Feste Folge: Jede Markierung sperrt einen Chat. Zwei Storys mit denselben Personen warteten sonst über Kreuz.
  for person in
    select q.id from (
      select pr.id from jsonb_array_elements(new.overlays -> 'markiert') with ordinality as x(e, nr)
        join public.profiles pr on pr.id::text = x.e ->> 'userId'
       where pr.id <> new.user_id group by pr.id order by min(x.nr) limit 20) q
     order by q.id
  loop
    if intern.darf_story_markieren(new.id, person, new.user_id) then
      insert into public.story_tags (story_id, user_id) values (new.id, person) on conflict do nothing;
    end if;
  end loop;
  update public.stories s
     set overlays = intern.story_overlays(new.overlays, array(select t.user_id from public.story_tags t where t.story_id = new.id))
   where s.id = new.id;
  return null;
end;
$$;
drop trigger if exists story_markierungen_anlegen on public.stories;
create trigger story_markierungen_anlegen after insert on public.stories
  for each row when (jsonb_typeof(new.overlays -> 'markiert') = 'array' and new.overlays -> 'markiert' <> '[]'::jsonb)
  execute function intern.story_markierungen_anlegen();

/**
 * Sich selbst austragen, jederzeit. Sperrt zuerst die Story wie story_bearbeiten();
 * andersherum (erst die Markierung, dann die Story) verklemmten sich beide.
 * Darum löscht kein Client direkt aus story_tags. Unbekannt und „nicht markiert“ klingen gleich.
 */
create or replace function public.story_austragen(p_story uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or not public.konto_freigegeben() then raise exception 'Nicht erlaubt' using errcode = '42501'; end if;
  perform 1 from public.stories s where s.id = p_story and public.ist_story_markiert(s.id, ich) for no key update;
  if not found then return false; end if;
  delete from public.story_tags t where t.story_id = p_story and t.user_id = ich;
  return found;
end;
$$;
revoke delete on public.story_tags from authenticated, anon;

/** Zweite Sicherung, falls das Löschrecht zurückkommt: Verfassende nur in der ersten Stunde, sich selbst immer. */
create or replace function intern.story_markierung_frist()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.user_id
     and exists (select 1 from public.stories s where s.id = old.story_id and not intern.story_frist_offen(s.created_at, s.expires_at)) then
    raise exception 'Eine Story lässt sich nur in der ersten Stunde bearbeiten.' using errcode = '55000';
  end if;
  return old;
end;
$$;
drop trigger if exists story_markierung_frist on public.story_tags;
create trigger story_markierung_frist before delete on public.story_tags
  for each row when (current_user = 'authenticated') execute function intern.story_markierung_frist();

/**
 * Eigener Auslöser neben mitteilung_weg_story_markierung: Mit der Markierung geht
 * auch das Namensschild auf der Story. Dazu merkt er sich, wer sich selbst entfernt hat.
 */
create or replace function intern.story_markierung_selbst_weg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.stories s
     set overlays = jsonb_set(s.overlays, '{markiert}', coalesce((select jsonb_agg(m.e order by m.nr)
           from jsonb_array_elements(s.overlays -> 'markiert') with ordinality as m(e, nr)
          where m.e ->> 'userId' is distinct from old.user_id::text), '[]'::jsonb))
   where s.id = old.story_id and jsonb_typeof(s.overlays -> 'markiert') = 'array'
     and s.overlays -> 'markiert' @> jsonb_build_array(jsonb_build_object('userId', old.user_id));
  if auth.uid() is distinct from old.user_id then
    return null;
  end if;
  -- Beim Löschen von Story oder Konto gibt es die Elternzeile nicht mehr: dann nichts merken.
  insert into intern.story_markierung_verlauf (story_id, user_id, selbst_entfernt)
  select s.id, p.id, true from public.stories s, public.profiles p
   where s.id = old.story_id and p.id = old.user_id
  on conflict (story_id, user_id) do update set selbst_entfernt = true;
  return null;
end;
$$;
drop trigger if exists story_markierung_selbst_weg on public.story_tags;
create trigger story_markierung_selbst_weg after delete on public.story_tags
  for each row execute function intern.story_markierung_selbst_weg();

create or replace function intern.story_zahl(p jsonb, p_min numeric, p_max numeric, p_ersatz numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'number' then least(p_max, greatest(p_min, (p #>> '{}')::numeric)) else p_ersatz end;
$$;

/*
 * Dieselbe Form wie overlaysPruefen() in gemeinsam/story.js; story-bearbeiten-einheit.js
 * vergleicht die Listen. Schilder nur für p_personen, Namen aus dem Profil.
 * NULL, wenn nichts übrig bleibt.
 */
create or replace function intern.story_overlays(p jsonb, p_personen uuid[])
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  texte jsonb;
  schilder jsonb;
  filter text := case when p ->> 'filter' = any (array['keiner','warm','kalt','sw','sepia','kino','sonne','nacht'])
                      then p ->> 'filter' else 'keiner' end;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'text', left(btrim(t.e ->> 'text', E' \t\n\r'), 200),
           'schrift', case when t.e ->> 'schrift' = any (array['klassisch','kraeftig','serif','schreibmaschine','hand'])
                           then t.e ->> 'schrift' else 'klassisch' end,
           'farbe', case when t.e ->> 'farbe' = any (array['#FFFFFF','#000000','#FF3B30','#FF9500','#FFCC00','#34C759','#0A84FF','#AF52DE','#FF2D55'])
                         then t.e ->> 'farbe' else '#FFFFFF' end,
           'hintergrund', coalesce(t.e -> 'hintergrund' = 'true'::jsonb, false),
           'groesse', intern.story_zahl(t.e -> 'groesse', 14, 64, 28),
           'x', intern.story_zahl(t.e -> 'x', 0.05, 0.95, 0.5),
           'y', intern.story_zahl(t.e -> 'y', 0.05, 0.95, 0.5)) order by t.nr), '[]'::jsonb)
    into texte
    from (select e, nr from jsonb_array_elements(case when jsonb_typeof(p -> 'texte') = 'array' then p -> 'texte' else '[]'::jsonb end)
            with ordinality as x(e, nr)
           where jsonb_typeof(e -> 'text') = 'string' and btrim(e ->> 'text', E' \t\n\r') <> ''
           order by nr limit 10) t;

  select coalesce(jsonb_agg(jsonb_build_object('userId', q.id, 'name', left(q.name, 60), 'x', q.x, 'y', q.y) order by q.nr), '[]'::jsonb)
    into schilder
    from (select distinct on (pr.id) pr.id, pr.name, x.nr,
                 intern.story_zahl(x.e -> 'x', 0.05, 0.95, 0.5) as x, intern.story_zahl(x.e -> 'y', 0.05, 0.95, 0.75) as y
            from jsonb_array_elements(case when jsonb_typeof(p -> 'markiert') = 'array' then p -> 'markiert' else '[]'::jsonb end)
                   with ordinality as x(e, nr)
            join public.profiles pr on pr.id::text = x.e ->> 'userId'
           where pr.id = any (p_personen)
           order by pr.id, x.nr) q;

  if filter = 'keiner' and jsonb_array_length(texte) = 0 and jsonb_array_length(schilder) = 0 then
    return null;
  end if;
  return jsonb_build_object('filter', filter, 'texte', texte, 'markiert', schilder);
end;
$$;

/*
 * Die eigene Story ändern. p_stand ist `bearbeitet_am`, wie der Client es
 * gelesen hat (null = nie geändert): Zwei Geräte überschreiben sich so nicht.
 * Antwort: der gespeicherte Stand und wie viele Markierungen nicht gingen.
 */
create or replace function public.story_bearbeiten(p_story uuid, p_overlays jsonb, p_stand timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  s public.stories%rowtype;
  gewollt uuid[];
  person uuid;
  abgelehnt integer := 0;
  geaendert boolean := false;
  neu jsonb;
begin
  if ich is null or not public.konto_freigegeben() or not public.nicht_gesperrt() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if p_overlays is not null and (jsonb_typeof(p_overlays) <> 'object' or pg_column_size(p_overlays) > 65536) then
    raise exception 'Diese Bearbeitung ist ungültig.' using errcode = '22023';
  end if;
  -- Fremd, gelöscht und nie dagewesen klingen gleich.
  select * into s from public.stories x where x.id = p_story and x.user_id = ich for no key update;
  if not found then
    raise exception 'Diese Story gibt es nicht mehr.' using errcode = '42501';
  end if;
  if not intern.story_frist_offen(s.created_at, s.expires_at) then
    raise exception 'Eine Story lässt sich nur in der ersten Stunde bearbeiten.' using errcode = '55000';
  end if;
  if s.bearbeitet_am is distinct from p_stand then
    raise exception 'Diese Story wurde inzwischen woanders geändert. Öffne sie neu.' using errcode = '55000';
  end if;

  -- Dieselbe feste Folge wie in story_markierungen_anlegen().
  select coalesce(array_agg(q.id order by q.id), '{}') into gewollt from (
    select pr.id from jsonb_array_elements(case when jsonb_typeof(p_overlays -> 'markiert') = 'array'
                                                then p_overlays -> 'markiert' else '[]'::jsonb end) with ordinality as x(e, nr)
      join public.profiles pr on pr.id::text = x.e ->> 'userId'
     where pr.id <> ich group by pr.id order by min(x.nr) limit 20) q;

  delete from public.story_tags t where t.story_id = s.id and t.user_id <> all (gewollt);
  geaendert := found;
  foreach person in array gewollt loop
    if exists (select 1 from public.story_tags t where t.story_id = s.id and t.user_id = person) then
      continue;
    end if;
    if intern.darf_story_markieren(s.id, person, ich) then
      insert into public.story_tags (story_id, user_id) values (s.id, person) on conflict do nothing;
      geaendert := true;
    else
      abgelehnt := abgelehnt + 1;
    end if;
  end loop;

  neu := intern.story_overlays(p_overlays, array(select t.user_id from public.story_tags t where t.story_id = s.id));
  if geaendert or neu is distinct from s.overlays then
    update public.stories x set overlays = neu, bearbeitet_am = clock_timestamp() where x.id = s.id
      returning x.bearbeitet_am into s.bearbeitet_am;
  end if;
  return jsonb_build_object('overlays', neu, 'bearbeitet_am', s.bearbeitet_am, 'abgelehnt', abgelehnt);
end;
$$;

-- `bearbeitet_am` setzt nur die Datenbank, auch beim Anlegen.
create or replace function intern.story_bearbeitet_leer()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then new.bearbeitet_am := null; end if;
  return new;
end;
$$;
drop trigger if exists story_bearbeitet_leer on public.stories;
create trigger story_bearbeitet_leer before insert on public.stories
  for each row execute function intern.story_bearbeitet_leer();

-- Meldung: der Beleg hält auch Texte und Schilder fest, sonst wären sie nach dem Bearbeiten weg.
do $$
declare
  d text := pg_get_functiondef('public.inhalt_melden(text,uuid,text,text,boolean,jsonb)'::regprocedure);
  alt text := 'jsonb_build_object(''medien'', media_url, ''text'', caption, ''erstellt'', created_at)';
begin
  if position('''bearbeitung'', overlays' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'inhalt_melden: Anker nicht gefunden'; end if;
    execute replace(d, alt, 'jsonb_build_object(''medien'', media_url, ''text'', caption, ''bearbeitung'', overlays, ''erstellt'', created_at)');
  end if;
end $$;

-- ------------------------------------------------------- 2. Live-Abstimmung --

/*
 * Stand der Sendung, EINE Regel für Anzeige, Stimmen, Kommentare und Aufräumen.
 * Der Beitrag bleibt bis zur Wahl über die Aufzeichnung „live“, deshalb steht das
 * Ende hier. `gesehen_am` ist das letzte Lebenszeichen der Person, die sendet
 * (Schema 198). Nach einer Minute ohne gilt die Sendung als unterbrochen: Stimmen
 * warten, die Abstimmung bleibt offen, mit dem nächsten Lebenszeichen geht es weiter.
 * Nach fünf Minuten endet sie endgültig. NULL = nie gemeldet (alte Fassung).
 * `zahl` ist die zuletzt gezählte Zuschauerzahl.
 */
create table if not exists intern.stream_stand (
  post_id uuid primary key references public.posts(id) on delete cascade,
  gesehen_am timestamptz,
  beendet_am timestamptz,
  zahl integer,
  gezaehlt_am timestamptz
);
alter table intern.stream_stand enable row level security;
revoke all on intern.stream_stand from public, anon, authenticated;

create or replace function intern.stream_stufe(p_post uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare x intern.stream_stand%rowtype;
begin
  if not exists (select 1 from public.posts b where b.id = p_post and b.format = 'live') then return 'beendet'; end if;
  select * into x from intern.stream_stand y where y.post_id = p_post;
  return case when x.beendet_am is not null or x.gesehen_am < clock_timestamp() - interval '5 minutes' then 'beendet'
              when x.gesehen_am < clock_timestamp() - interval '60 seconds' then 'unterbrochen'
              else 'laeuft' end;
end;
$$;

create or replace function intern.stream_laeuft(p_post uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  return intern.stream_stufe(p_post) = 'laeuft';
end;
$$;

/** Für die Anzeige: laeuft, unterbrochen oder beendet. NULL: gibt es nicht oder darf ich nicht sehen. */
create or replace function public.stream_zustand(p_post uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.konto_freigegeben() or not public.beitrag_lesbar(p_post) then return null; end if;
  return intern.stream_stufe(p_post);
end;
$$;

/**
 * Neue Live-Kommentare nur, solange gesendet wird: nicht, wenn die Wahl zur Aufzeichnung offen
 * ist, und nicht mehr, wenn sie als Video veröffentlicht ist (ein noch offener Player). Vorhandene bleiben.
 */
create or replace function intern.stream_kommentar_offen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if intern.stream_stufe(new.post_id) = 'beendet' then
    raise exception 'Der Livestream ist beendet.' using errcode = '55000';
  end if;
  return new;
end;
$$;
drop trigger if exists stream_kommentar_offen on public.stream_comments;
create trigger stream_kommentar_offen before insert on public.stream_comments
  for each row when (current_user = 'authenticated') execute function intern.stream_kommentar_offen();

create table if not exists public.stream_umfragen (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  frage text not null check (length(frage) between 1 and 200),
  antworten text[] not null check (cardinality(antworten) between 2 and 12),
  created_at timestamptz not null default now(),
  beendet_am timestamptz
);
create unique index if not exists stream_umfragen_eine_offene on public.stream_umfragen (post_id) where beendet_am is null;
create index if not exists stream_umfragen_post_idx on public.stream_umfragen (post_id, created_at desc);
create index if not exists stream_umfragen_user_idx on public.stream_umfragen (user_id);

create table if not exists public.stream_umfrage_stimmen (
  umfrage_id uuid not null references public.stream_umfragen(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  antwort smallint not null check (antwort between 0 and 11),
  created_at timestamptz not null default now(),
  primary key (umfrage_id, user_id)
);
create index if not exists stream_umfrage_stimmen_user_idx on public.stream_umfrage_stimmen (user_id);

do $$
declare t text;
begin
  foreach t in array array['stream_umfragen', 'stream_umfrage_stimmen'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists nur_freigegebene on public.%I', t);
    execute format('create policy nur_freigegebene on public.%I as restrictive for all to authenticated
      using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()))', t);
    -- Kein Zugriff für Clients: Wer wie gestimmt hat, erfährt niemand, auch nicht der Streamer.
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

/** Der Stand für ich: Zahlen je Antwort erst nach der eigenen Stimme, nach dem Ende oder für den Streamer. */
create or replace function intern.stream_umfrage_stand(p_umfrage uuid, ich uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  u public.stream_umfragen%rowtype;
  eigene smallint;
  zahlen jsonb;
  gesamt integer;
begin
  select * into u from public.stream_umfragen x where x.id = p_umfrage;
  if not found then return null; end if;
  select s.antwort into eigene from public.stream_umfrage_stimmen s where s.umfrage_id = u.id and s.user_id = ich;
  select jsonb_agg(z.n order by z.i), coalesce(sum(z.n), 0)::int into zahlen, gesamt
    from (select i, (select count(*) from public.stream_umfrage_stimmen s where s.umfrage_id = u.id and s.antwort = i) as n
            from generate_series(0, cardinality(u.antworten) - 1) i) z;
  return jsonb_build_object('id', u.id, 'frage', u.frage, 'antworten', to_jsonb(u.antworten), 'beendet', u.beendet_am is not null,
    'eigene', eigene, 'gesamt', gesamt,
    'stimmen', case when eigene is not null or u.beendet_am is not null or u.user_id = ich then zahlen end);
end;
$$;

create or replace function public.stream_umfrage_starten(p_post uuid, p_frage text, p_antworten text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  frage text := btrim(regexp_replace(coalesce(p_frage, ''), '\s+', ' ', 'g'));
  antw text[];
  neu uuid;
begin
  if ich is null or not public.konto_freigegeben() or not public.nicht_gesperrt() or public.gesperrt(ich, 'videos') then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  -- Hält den Stream fest: Beenden und Starten laufen nacheinander.
  perform 1 from public.posts b where b.id = p_post and b.user_id = ich and b.kind = 'clip' and b.format = 'live'
     and b.moderiert_am is null for no key update;
  if not found then
    raise exception 'Abstimmungen gehen nur in deinem laufenden Livestream.' using errcode = '42501';
  end if;
  -- Zählt zugleich als Lebenszeichen der Person, die sendet. Nach dem endgültigen Ende nicht mehr.
  insert into intern.stream_stand as x (post_id, gesehen_am) values (p_post, clock_timestamp())
  on conflict (post_id) do update set gesehen_am = clock_timestamp() where intern.stream_stufe(p_post) <> 'beendet';
  if not found then
    raise exception 'Abstimmungen gehen nur in deinem laufenden Livestream.' using errcode = '42501';
  end if;
  select array_agg(btrim(regexp_replace(a, '\s+', ' ', 'g')) order by nr) into antw
    from unnest(p_antworten) with ordinality as x(a, nr) where btrim(coalesce(a, '')) <> '';
  if length(frage) not between 1 and 200 or coalesce(cardinality(antw), 0) not between 2 and 12
     or exists (select 1 from unnest(antw) a where length(a) > 100)
     or (select count(distinct lower(a)) from unnest(antw) a) <> cardinality(antw) then
    raise exception 'Bitte gib eine Frage und zwei bis zwölf verschiedene Antworten ein.' using errcode = '22023';
  end if;
  if exists (select 1 from public.stream_umfragen u where u.post_id = p_post and u.beendet_am is null) then
    raise exception 'Es läuft schon eine Abstimmung. Beende sie zuerst.' using errcode = '55000';
  end if;
  if (select count(*) from public.stream_umfragen u where u.post_id = p_post) >= 50 then
    raise exception 'Mehr als 50 Abstimmungen je Livestream gehen nicht.' using errcode = '54000';
  end if;
  insert into public.stream_umfragen (post_id, user_id, frage, antworten) values (p_post, ich, frage, antw) returning id into neu;
  return intern.stream_umfrage_stand(neu, ich);
end;
$$;

create or replace function public.stream_umfrage_beenden(p_umfrage uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  -- Wartet auf laufende Stimmen (for share). Zweimal beenden ändert den Zeitpunkt nicht.
  update public.stream_umfragen u set beendet_am = coalesce(u.beendet_am, clock_timestamp())
   where u.id = p_umfrage and u.user_id = ich;
  if not found then
    raise exception 'Diese Abstimmung gibt es nicht mehr.' using errcode = '42501';
  end if;
  return intern.stream_umfrage_stand(p_umfrage, ich);
end;
$$;

/** Eine Stimme je Konto; solange offen, ersetzt eine neue die alte. */
create or replace function public.stream_umfrage_stimmen(p_umfrage uuid, p_antwort integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  u public.stream_umfragen%rowtype;
begin
  if ich is null or not public.konto_freigegeben() or not public.nicht_gesperrt() or public.gesperrt(ich, 'videos') then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select * into u from public.stream_umfragen x where x.id = p_umfrage for share;
  -- Fehlt und „darfst du nicht sehen“ klingen gleich.
  if not found or not public.beitrag_lesbar(u.post_id)
     or not exists (select 1 from public.posts b where b.id = u.post_id and b.format = 'live') then
    raise exception 'Diese Abstimmung gibt es nicht mehr.' using errcode = '42501';
  end if;
  if not intern.stream_laeuft(u.post_id) then
    raise exception '%', case when intern.stream_stufe(u.post_id) = 'beendet' then 'Der Livestream ist beendet.'
      else 'Der Livestream ist gerade unterbrochen. Stimm ab, sobald es weitergeht.' end using errcode = '55000';
  end if;
  if u.user_id = ich then
    raise exception 'In deiner eigenen Abstimmung kannst du nicht abstimmen.' using errcode = '42501';
  end if;
  if u.beendet_am is not null then
    raise exception 'Diese Abstimmung ist beendet.' using errcode = '55000';
  end if;
  if p_antwort is null or p_antwort not between 0 and cardinality(u.antworten) - 1 then
    raise exception 'Diese Antwort gibt es nicht.' using errcode = '22023';
  end if;
  insert into public.stream_umfrage_stimmen (umfrage_id, user_id, antwort) values (u.id, ich, p_antwort)
  on conflict (umfrage_id, user_id) do update set antwort = excluded.antwort, created_at = now();
  return intern.stream_umfrage_stand(u.id, ich);
end;
$$;

/** Die laufende oder letzte Abstimmung. Eine beendete sehen Zuschauer noch zwei Minuten. */
create or replace function public.stream_umfrage(p_post uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  u public.stream_umfragen%rowtype;
begin
  if ich is null or not public.konto_freigegeben() or not public.beitrag_lesbar(p_post) then return null; end if;
  select x.* into u from public.stream_umfragen x join public.posts b on b.id = x.post_id and b.format = 'live'
   where x.post_id = p_post order by (x.beendet_am is null) desc, x.created_at desc limit 1;
  if not found or (u.user_id <> ich and u.beendet_am < now() - interval '2 minutes') then return null; end if;
  return intern.stream_umfrage_stand(u.id, ich);
end;
$$;

/*
 * Stream zu Ende (veröffentlicht): Abstimmungen und Stimmen gehen mit. Gezeigt
 * werden sie danach nirgends mehr. Beim Löschen des Beitrags macht das der Fremdschlüssel.
 */
create or replace function intern.stream_umfragen_weg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stream_umfragen u where u.post_id = new.id;
  delete from intern.stream_stand x where x.post_id = new.id;
  return null;
end;
$$;
drop trigger if exists stream_umfragen_weg on public.posts;
create trigger stream_umfragen_weg after update of format on public.posts
  for each row when (old.format = 'live' and new.format is distinct from 'live') execute function intern.stream_umfragen_weg();

-- ---------------------------------------------------- 3. Gemeinsame Freunde --

/** Darf dieses Konto unter „Gemeinsame Freunde“ vorkommen? */
create or replace function intern.gemeinsam_zeigbar(k uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return public.konto_stand(k) = 'frei'
     -- konto_stand nennt Altkonten ohne Angabe „frei“.
     and exists (select 1 from public.konto_alter x where x.user_id = k and x.geburtsdatum is not null)
     and not public.gesperrt(k, 'videos')
     and exists (select 1 from auth.users u where u.id = k and u.deleted_at is null
                   and (u.banned_until is null or u.banned_until <= now()))
     and not exists (select 1 from public.user_settings e
                      where e.user_id = k and e.schluessel = 'gemeinsameFreunde' and e.wert = 'aus');
end;
$$;

create or replace function intern.irgendwo_blockiert(a uuid, b uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from public.blocks x
                  where (x.user_id = a and x.blocked_user_id = b) or (x.user_id = b and x.blocked_user_id = a));
end;
$$;

/*
 * Freunde unter Videos: beide folgen sich, beide angenommen. Genannt wird nur,
 * wer mit mir UND mit p_ziel befreundet ist. Leer heißt absichtlich nicht,
 * warum: keine, abgeschaltet, privat oder blockiert sehen gleich aus. Eine
 * Gesamtzahl gibt es nicht. Konten unter 18 wie überall unter Videos (Henrik,
 * 09.10.2026): ohne Freigabe oder ohne Geburtsdatum nie, sonst wie andere.
 */
create or replace function public.gemeinsame_freunde(p_ziel uuid)
returns table (id uuid, name text, handle text, color text, avatar_url text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  ich uuid := auth.uid();
  welt boolean;
begin
  if ich is null or p_ziel is null or p_ziel = ich or not public.konto_freigegeben()
     or not intern.gemeinsam_zeigbar(ich) or not intern.gemeinsam_zeigbar(p_ziel)
     or intern.irgendwo_blockiert(ich, p_ziel) or not public.profil_inhalt_sichtbar(p_ziel) then
    return;
  end if;
  welt := public.ist_testkonto(ich) or coalesce((select p.demo from public.profiles p where p.id = ich), false);
  return query
    select p.id, p.name, p.handle, p.color, case when public.profilbild_sichtbar(p.id) then p.avatar_url end
      from public.follows a
      join public.follows b on b.follower_id = a.followee_id and b.followee_id = ich and b.angenommen
      join public.follows c on c.follower_id = p_ziel and c.followee_id = a.followee_id and c.angenommen
      join public.follows d on d.follower_id = a.followee_id and d.followee_id = p_ziel and d.angenommen
      join public.profiles p on p.id = a.followee_id
     where a.follower_id = ich and a.angenommen
       and (public.ist_testkonto(p.id) or coalesce(p.demo, false)) = welt
       and intern.gemeinsam_zeigbar(p.id)
       and not intern.irgendwo_blockiert(ich, p.id)
       and not intern.irgendwo_blockiert(p_ziel, p.id)
     order by p.name, p.id
     limit 100;
end;
$$;

-- ------------------------------------------------------------------ Rechte --

revoke execute on function public.story_austragen(uuid), public.stream_zustand(uuid), public.story_bearbeiten(uuid, jsonb, timestamptz), public.stream_umfrage_starten(uuid, text, text[]),
  public.stream_umfrage_beenden(uuid), public.stream_umfrage_stimmen(uuid, integer), public.stream_umfrage(uuid),
  public.gemeinsame_freunde(uuid), public.mitteilung_bei_story_markierung() from public, anon;
grant execute on function public.story_austragen(uuid), public.stream_zustand(uuid), public.story_bearbeiten(uuid, jsonb, timestamptz), public.stream_umfrage_starten(uuid, text, text[]),
  public.stream_umfrage_beenden(uuid), public.stream_umfrage_stimmen(uuid, integer), public.stream_umfrage(uuid),
  public.gemeinsame_freunde(uuid) to authenticated;
revoke execute on function intern.story_frist_offen(timestamptz, timestamptz), intern.story_markierung_selbst_weg(),
  intern.story_zahl(jsonb, numeric, numeric, numeric), intern.story_overlays(jsonb, uuid[]), intern.story_bearbeitet_leer(),
  intern.stream_umfrage_stand(uuid, uuid), intern.stream_umfragen_weg(), intern.stream_laeuft(uuid), intern.stream_stufe(uuid), intern.stream_kommentar_offen(), intern.story_markierungen_anlegen(), intern.story_markierung_frist(), intern.gemeinsam_zeigbar(uuid),
  intern.irgendwo_blockiert(uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------- Auskunft und Zurücksetzen --
do $$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
begin
  if position('stream_umfrage_stimmen' in d) = 0 then
    d := replace(d, '(''stream_kommentare'',',
      '(''live_abstimmungen'', ''stream_umfragen'', ''user_id'', ''{}''),' || chr(10)
      || '      (''live_abstimmungen_stimmen'', ''stream_umfrage_stimmen'', ''user_id'', ''{}''),' || chr(10) || '      (''stream_kommentare'',');
    if position('stream_umfrage_stimmen' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;
  -- Letztes Lebenszeichen und Ende eigener Sendungen, solange beides gespeichert ist.
  if position('live_sendungen' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'',',
      '''live_sendungen'', coalesce((select jsonb_agg(jsonb_build_object(''post_id'', x.post_id, ''gesehen_am'', x.gesehen_am, ''beendet_am'', x.beendet_am) order by x.post_id)' || chr(10) ||
      '        from intern.stream_stand x join public.posts b on b.id = x.post_id where b.user_id = ich), ''[]''::jsonb),' || chr(10) || '      ''telefonbuch_abgleich_anzahl'',');
    if position('live_sendungen' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('stream_umfrage_stimmen' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.stream_comments)', E'\n  delete from public.stream_umfrage_stimmen where user_id = ziel;\\1');
    if position('stream_umfrage_stimmen' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rechtstexte: Datenschutz Fassung 12
-- gilt_ab vor dem Einspielen auf den Live-Tag setzen. Die Prüfsumme enthält den Text
-- der Fassungen davor: Ändert sich dort etwas, hier neu berechnen (test:recht nennt sie).
-- ---------------------------------------------------------------------------

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 12, '403a7ffd979da816', 'kenntnis', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select distinct e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from (values ('datenschutz', 11, 12)) as v(dokument, alt, neu)
  join public.einwilligungen e on e.dokument = v.dokument and e.version = v.alt and e.art in ('zustimmung', 'kenntnis')
  join public.rechtstext_fassungen f on f.dokument = v.dokument and f.version = v.neu
 where public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = v.dokument and x.version = v.neu);


-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('authenticated', 'public.stream_umfragen', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.stream_umfrage_stimmen', 'select, insert, update, delete')
     or has_function_privilege('anon', 'public.gemeinsame_freunde(uuid)', 'execute')
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'stories' and cmd in ('UPDATE', 'ALL') and permissive = 'PERMISSIVE') then
    raise exception 'Schema 194: Rechte zu weit';
  end if;
end $$;
