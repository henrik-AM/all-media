-- ===========================================================================
--  All Media — Schema 192: Geplante Nachrichten im Messenger
--  Messenger-Feedback (Dezember 2026) Kasten 14 · Stand 25.12.2026
--
--  1. intern.geplante_nachrichten: ein Plan je Zeile, seine Kennung wird die
--     Kennung der Nachricht. Schlüssel ist (sender_id, id): Trifft jemand die
--     Kennung eines fremden Plans, erfährt er davon nichts.
--     Kein Direktzugriff, nur über die Funktionen unten.
--     Für Zweierchats liegt hier nur Geheimtext, verschlossen auf dem Gerät mit
--     der geplanten Uhrzeit als Sendezeit (Format 2, Schema 127).
--  2. intern.geplante_lauf(): jede Minute über pg_cron, ohne App. Je Plan eine
--     eigene Transaktion: sperren, ALLES neu prüfen, Nachricht und Kuverts
--     anlegen, Plan löschen. Das geschieht zusammen oder gar nicht.
--  3. Kuverts merken sich den öffentlichen Schlüssel: `krypto_schluessel`
--     wird unter derselben Kennung erneuert. Passt er nicht mehr, geht das
--     Kuvert nicht mit. intern.geplante_nachtraege nennt dem Absendergerät,
--     welche Geräte noch eins brauchen.
--
--  Ohne Sitzung (cron) antworten konto_freigegeben() und nicht_gesperrt() mit
--  „ja“ und is_chat_member() mit „nein“. Darum prüft die Zustellung selbst.
--
--  4. Datenschutz Fassung 10.
--
--  Nach 191, VOR der App. Idempotent, ohne begin/commit.
--  Wird intern.datenauskunft oder zuruecksetzen neu eingespielt → diese Datei erneut.
-- ===========================================================================

create table if not exists intern.geplante_nachrichten (
  id                  uuid not null,
  sender_id           uuid not null references public.profiles(id) on delete cascade,
  chat_id             uuid not null references public.chats(id) on delete cascade,
  faellig             timestamptz not null,
  krypto              smallint not null default 0,
  text                text not null default '',
  chiffre             text,
  krypto_nonce        text,
  absender_schluessel text,
  -- [{ s: Schlüsselkennung, o: öffentlicher Schlüssel, n: Nonce, c: Chiffre }]
  kuverts             jsonb not null default '[]'::jsonb,
  markiert            uuid[] not null default '{}',
  -- Zweierchat: Für wen sie geschrieben ist. Ein neues Gegenüber bekommt sie nicht.
  empfaenger          uuid,
  version             integer not null default 1,
  zustand             text not null default 'geplant' check (zustand in ('geplant', 'gescheitert')),
  grund               text check (grund in ('empfang', 'schluessel', 'verspaetet', 'fehler')),
  versuche            smallint not null default 0,
  erstellt            timestamptz not null default now(),
  geaendert           timestamptz not null default now(),
  primary key (sender_id, id),
  constraint geplant_krypto_stimmig check (
    (krypto = 0 and chiffre is null and krypto_nonce is null and absender_schluessel is null
       and jsonb_array_length(kuverts) = 0 and btrim(text) <> '')
    or (krypto = 2 and text = '' and chiffre is not null and krypto_nonce is not null
       and absender_schluessel is not null and jsonb_array_length(kuverts) > 0)),
  constraint geplant_groesse check (char_length(text) <= 20000 and char_length(coalesce(chiffre, '')) <= 160000)
);
alter table intern.geplante_nachrichten add column if not exists empfaenger uuid;
create index if not exists geplante_nachrichten_faellig on intern.geplante_nachrichten (faellig) where zustand = 'geplant';
create index if not exists geplante_nachrichten_sender on intern.geplante_nachrichten (sender_id, chat_id);
create index if not exists geplante_nachrichten_chat on intern.geplante_nachrichten (chat_id);

-- Geräte, die beim Zustellen kein gültiges Kuvert hatten.
create table if not exists intern.geplante_nachtraege (
  message_id uuid primary key references public.messages(id) on delete cascade,
  sender_id  uuid not null references public.profiles(id) on delete cascade,
  absender_schluessel text not null,
  fehlend    jsonb not null, -- [{ s, o }]
  erstellt   timestamptz not null default now()
);
create index if not exists geplante_nachtraege_sender on intern.geplante_nachtraege (sender_id);

/*
 * Abgebrochen oder zugestellt, ohne Text; Chats und Unterthemen (196). Geht nur die Antwort auf
 * das Planen verloren, legt „Erneut versuchen“ sonst wieder an, was inzwischen ein anderes
 * Gerät gelöscht hat. Nach sieben Tagen weg.
 */
create table if not exists intern.geplante_abschluesse (
  sender_id uuid not null references public.profiles(id) on delete cascade,
  id        uuid not null,
  art       text not null check (art in ('abgebrochen', 'zugestellt')),
  am        timestamptz not null default now(),
  primary key (sender_id, id)
);
create index if not exists geplante_abschluesse_am on intern.geplante_abschluesse (am);
alter table intern.geplante_abschluesse enable row level security;
revoke all on intern.geplante_abschluesse from public, anon, authenticated;

/* Was aus einem Plan wurde, den es nicht mehr gibt: 'zugestellt', 'weg' (abgebrochen) oder null. */
create or replace function intern.geplante_abschluss(p_sender uuid, p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case x.art when 'zugestellt' then 'zugestellt' else 'weg' end
    from intern.geplante_abschluesse x where x.sender_id = p_sender and x.id = p_id;
$$;
revoke execute on function intern.geplante_abschluss(uuid, uuid) from public, anon, authenticated;

/*
 * Planen und Abbrechen derselben Kennung nacheinander: Sonst sucht das Abbrechen, bevor der Plan
 * steht, und beide gehen hinaus. Immer die erste Sperre; die Zustellung braucht sie nicht.
 */
create or replace function intern.plansperre(p_sender uuid, p_id uuid)
returns void language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('plan:' || p_sender::text || ':' || p_id::text, 0));
$$;
revoke execute on function intern.plansperre(uuid, uuid) from public, anon, authenticated;

/* Jeder Abbruch wird vermerkt. Mehr als 2000 je Konto bleiben nicht liegen: Der älteste Abbruch weicht. */
create or replace function intern.geplante_abbruch_vermerken(p_sender uuid, p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select count(*) from intern.geplante_abschluesse x where x.sender_id = p_sender) >= 2000 then
    delete from intern.geplante_abschluesse x where x.sender_id = p_sender
      and x.id = (select y.id from intern.geplante_abschluesse y where y.sender_id = p_sender and y.art = 'abgebrochen' order by y.am, y.id limit 1);
  end if;
  insert into intern.geplante_abschluesse (sender_id, id, art) values (p_sender, p_id, 'abgebrochen') on conflict do nothing;
end $$;
revoke execute on function intern.geplante_abbruch_vermerken(uuid, uuid) from public, anon, authenticated;

alter table intern.geplante_nachrichten enable row level security;
alter table intern.geplante_nachtraege  enable row level security;
revoke all on intern.geplante_nachrichten, intern.geplante_nachtraege from public, anon, authenticated;

-- ------------------------------------------------------------- Prüfregeln --

/* Gleiche Regel wie `sendeweg` in gemeinsam/krypto.js: Darf es offen gehen? */
create or replace function intern.chat_verlangt_krypto(p_chat uuid, p_sender uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats c where c.id = p_chat and not coalesce(c.is_group, false))
     and (exists (select 1 from public.krypto_schluessel k join public.chat_members m on m.user_id = k.user_id
                   where m.chat_id = p_chat and k.user_id <> p_sender)
       or exists (select 1 from public.messages n where n.chat_id = p_chat and n.krypto > 0));
$$;
revoke execute on function intern.chat_verlangt_krypto(uuid, uuid) from public, anon, authenticated;

/* Alles, was sonst die Regeln auf `messages` prüfen, ohne Sitzung. */
create or replace function intern.geplante_erlaubt(p_chat uuid, p_sender uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.konto_stand(p_sender) = 'frei'
     and not public.gesperrt(p_sender, 'alles')
     and exists (select 1 from public.chats c where c.id = p_chat
                  and coalesce(c.bereich, 'messenger') = 'messenger'
                  and c.anfrage_zustand not in ('wartet', 'abgelehnt')
                  -- Zu zweit heißt zu zweit: weder verlassen noch ein Dritter.
                  and (coalesce(c.is_group, false)
                       or (select count(*) from public.chat_members m where m.chat_id = p_chat) = 2))
     and exists (select 1 from public.chat_members m where m.chat_id = p_chat and m.user_id = p_sender)
     and intern.darf_schreiben(p_chat, p_sender);
$$;
revoke execute on function intern.geplante_erlaubt(uuid, uuid) from public, anon, authenticated;

/* Geräte der Mitglieder ohne gültiges Kuvert, als [{ s, o }]. */
create or replace function intern.geplante_ohne_kuvert(p_chat uuid, p_kuverts jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('s', k.id, 'o', k.oeffentlich)), '[]'::jsonb)
    from public.chat_members m join public.krypto_schluessel k on k.user_id = m.user_id
   where m.chat_id = p_chat
     and not exists (select 1 from jsonb_to_recordset(p_kuverts) as q(s uuid, o text) where q.s = k.id and q.o = k.oeffentlich);
$$;
revoke execute on function intern.geplante_ohne_kuvert(uuid, jsonb) from public, anon, authenticated;

/* Ist das Gegenüber noch da, für das geplant wurde? */
create or replace function intern.geplante_empfaenger_da(p_chat uuid, p_empfaenger uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats c where c.id = p_chat and c.is_group)
      or exists (select 1 from public.chat_members m where m.chat_id = p_chat and m.user_id = p_empfaenger);
$$;
revoke execute on function intern.geplante_empfaenger_da(uuid, uuid) from public, anon, authenticated;

-- -------------------------------------------------------------- Zustellung --

/* Blockieren und Zustellen im Zweierchat nacheinander: Nach einer bestätigten Blockierung kommt nichts mehr an. */
create or replace function intern.zustellsperre(p_a uuid, p_b uuid)
returns void language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('zustellen:' || least(p_a, p_b)::text || ':' || greatest(p_a, p_b)::text, 0));
$$;
revoke execute on function intern.zustellsperre(uuid, uuid) from public, anon, authenticated;
create or replace function intern.zustellung_abwarten() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.zustellsperre(new.user_id, new.blocked_user_id);
  return new;
end $$;
revoke execute on function intern.zustellung_abwarten() from public, anon, authenticated;
drop trigger if exists zustellung_abwarten on public.blocks;
create trigger zustellung_abwarten before insert or update on public.blocks
  for each row execute function intern.zustellung_abwarten();

/*
 * Ein Plan. Sperrfolge: Kontopaar → Profile der Mitglieder → Chat → Mitglieder → Plan.
 * Kontolöschung und Chatlöschung beginnen oben in derselben Folge, sonst 40P01.
 */
create or replace function intern.geplante_zustellen_eine(p_sender uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  p       intern.geplante_nachrichten;
  warum   text;
  fehlend jsonb;
  wann    timestamptz;
begin
  select * into p from intern.geplante_nachrichten g where g.sender_id = p_sender and g.id = p_id;
  if p.id is null then return 'weg'; end if;
  begin
    if p.empfaenger is not null then perform intern.zustellsperre(p.sender_id, p.empfaenger); end if;
    perform 1 from public.profiles x
      where x.id = p.sender_id or x.id in (select m.user_id from public.chat_members m where m.chat_id = p.chat_id)
      order by x.id for key share;
    perform 1 from public.chats c where c.id = p.chat_id for no key update;
    -- „Chat leeren“ zieht den Strich vorher oder wartet: Er liegt nie zwischen Zeitstempel und Zustellung.
    perform 1 from public.chat_members m where m.chat_id = p.chat_id order by m.user_id for no key update;
    -- Wartet auf ein laufendes Ändern oder einen zweiten Lauf und liest danach neu.
    select * into p from intern.geplante_nachrichten g
      where g.sender_id = p_sender and g.id = p_id and g.zustand = 'geplant' and g.faellig <= now() for update;
    if p.id is null then return 'weg'; end if;

    -- now() steht seit Beginn der Transaktion, also vor dem Warten auf die Sperren.
    if p.faellig < clock_timestamp() - interval '1 hour' then warum := 'verspaetet';
    elsif not intern.geplante_erlaubt(p.chat_id, p.sender_id) or not intern.geplante_empfaenger_da(p.chat_id, p.empfaenger) then warum := 'empfang';
    elsif p.krypto = 0 and intern.chat_verlangt_krypto(p.chat_id, p.sender_id) then warum := 'schluessel';
    elsif p.krypto = 2 and (
         exists (select 1 from public.chats c where c.id = p.chat_id and c.is_group)
      -- Ohne eigenen gültigen Absenderschlüssel stünde beim Empfänger „nicht prüfbar“.
      or not exists (select 1 from public.krypto_schluessel k where k.user_id = p.sender_id and k.oeffentlich = p.absender_schluessel)
      or not exists (select 1 from jsonb_to_recordset(p.kuverts) as q(s uuid, o text)
                       join public.krypto_schluessel k on k.id = q.s and k.oeffentlich = q.o
                       join public.chat_members m on m.chat_id = p.chat_id and m.user_id = k.user_id
                      where k.user_id <> p.sender_id)) then warum := 'schluessel';
    end if;

    -- Immer die wahre Zeit: Rückdatiert stünde die Nachricht hinter Neuerem, Geleertem oder schon Gesichertem.
    -- clock_timestamp(): now() ist im ganzen Lauf gleich, zwei Pläne stünden sonst in zufälliger Folge.
    wann := clock_timestamp();
    select coalesce(max(m.created_at) + interval '1 millisecond', wann) into wann from public.messages m
     where m.chat_id = p.chat_id and m.created_at >= wann and m.created_at < wann + interval '30 seconds';
    -- Noch einmal am Ende: Prüfungen und Zeitsuche können die Stundengrenze überschritten haben.
    if warum is null and greatest(wann, clock_timestamp()) > p.faellig + interval '1 hour' then warum := 'verspaetet'; end if;
    -- messages_krypto_stimmig und die Geräte erlauben höchstens 5 Minuten Abstand zur Sendezeit.
    if warum is null and p.krypto = 2 and wann > p.faellig + interval '5 minutes' then warum := 'verspaetet'; end if;
    if warum is not null then
      update intern.geplante_nachrichten g set zustand = 'gescheitert', grund = warum, geaendert = now()
       where g.sender_id = p_sender and g.id = p_id;
      return warum;
    end if;

    insert into public.messages (id, chat_id, sender_id, text, created_at, krypto, chiffre, krypto_nonce, absender_schluessel, krypto_gesendet_am)
    values (p.id, p.chat_id, p.sender_id, p.text, wann, p.krypto, p.chiffre, p.krypto_nonce, p.absender_schluessel,
            case when p.krypto = 2 then p.faellig end);

    if p.krypto = 2 then
      insert into public.message_keys (message_id, schluessel_id, nonce, chiffre)
      select p.id, k.id, q.n, q.c
        from jsonb_to_recordset(p.kuverts) as q(s uuid, o text, n text, c text)
        join public.krypto_schluessel k on k.id = q.s and k.oeffentlich = q.o
        join public.chat_members m on m.chat_id = p.chat_id and m.user_id = k.user_id
      on conflict do nothing;
      fehlend := intern.geplante_ohne_kuvert(p.chat_id, p.kuverts);
      if jsonb_array_length(fehlend) > 0 then
        insert into intern.geplante_nachtraege (message_id, sender_id, absender_schluessel, fehlend)
        values (p.id, p.sender_id, p.absender_schluessel, fehlend);
      end if;
      -- Klartext löst der Auslöser markierung_text selbst auf.
      if cardinality(p.markiert) > 0 then
        perform public.markierungen_abgleichen('message', p.id, p.sender_id,
          (select coalesce(array_agg(m.user_id), '{}') from public.chat_members m where m.chat_id = p.chat_id and m.user_id = any (p.markiert)));
      end if;
    end if;
    update public.chats c set updated_at = now() where c.id = p.chat_id;
    delete from intern.geplante_nachrichten g where g.sender_id = p_sender and g.id = p_id;
    insert into intern.geplante_abschluesse (sender_id, id, art) values (p_sender, p_id, 'zugestellt')
    on conflict (sender_id, id) do update set art = excluded.art, am = now();
    return 'zugestellt';
  exception
    -- Gerade gesperrt: nächste Minute noch einmal.
    when lock_not_available or deadlock_detected or serialization_failure then return 'spaeter';
    when others then
      raise warning 'Geplante Nachricht %: %', p_id, sqlstate;
  end;
  -- Hierher nur nach einem Fehler; alles aus dem Block oben ist zurückgerollt. Inzwischen Geändertes zählt neu.
  begin
    update intern.geplante_nachrichten g
       set versuche = g.versuche + 1, geaendert = now(),
           zustand = case when g.versuche >= 2 then 'gescheitert' else g.zustand end,
           grund   = case when g.versuche >= 2 then 'fehler' else g.grund end
     where g.sender_id = p_sender and g.id = p_id and g.zustand = 'geplant' and g.version = p.version;
  exception when lock_not_available or deadlock_detected then return 'spaeter';
  end;
  return 'fehler';
end $$;
revoke execute on function intern.geplante_zustellen_eine(uuid, uuid) from public, anon, authenticated;

/*
 * Je Plan eine Transaktion: Eine Zustellung ist sofort sichtbar und hält keine Sperre über den
 * Rest des Laufs. Darum eine Prozedur; commit verträgt weder security definer noch set.
 * p_je_plan = false nur für Prüfläufe, die ihre Transaktion verwerfen.
 */
drop function if exists intern.geplante_zustellen();
create or replace procedure intern.geplante_lauf(p_je_plan boolean default true)
language plpgsql as $$
declare z record;
begin
  -- Je Chat in der Folge, in der geplant wurde. Feste Folge nach Chat, damit zwei Läufe einander nicht über Kreuz sperren.
  for z in select x.sender_id, x.id from (select g.sender_id, g.id, g.chat_id, g.faellig, g.erstellt from intern.geplante_nachrichten g
                               where g.zustand = 'geplant' and g.faellig <= now() order by g.faellig, g.erstellt limit 500) x
             order by x.chat_id, x.faellig, x.erstellt, x.sender_id, x.id
  loop
    perform intern.geplante_zustellen_eine(z.sender_id, z.id);
    if p_je_plan then commit; end if;
  end loop;
  delete from intern.geplante_nachrichten g where g.zustand = 'gescheitert' and g.geaendert < now() - interval '30 days';
  delete from intern.geplante_nachtraege n where n.erstellt < now() - interval '30 days';
  delete from intern.geplante_abschluesse x where x.am < now() - interval '7 days';
end $$;
revoke execute on procedure intern.geplante_lauf(boolean) from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-geplante-nachrichten', '* * * * *', 'call intern.geplante_lauf()');

-- Wer einen Chat verlässt, nimmt seine Pläne mit; ein Wiedereintritt belebt sie nicht.
create or replace function intern.geplante_beim_verlassen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from intern.geplante_nachrichten g where g.chat_id = old.chat_id and g.sender_id = old.user_id;
  return null;
end $$;
revoke execute on function intern.geplante_beim_verlassen() from public, anon, authenticated;
drop trigger if exists geplante_beim_verlassen on public.chat_members;
create trigger geplante_beim_verlassen after delete on public.chat_members
  for each row execute function intern.geplante_beim_verlassen();

-- ------------------------------------------------------ Funktionen der App --

/*
 * Planen (p_version null) oder ändern (p_version = gesehene Fassung).
 * p_konto: Nach einem Kontowechsel darf ein laufender Aufruf nicht beim
 * anderen Konto landen. Ein wiederholter Aufruf mit derselben Kennung legt
 * nichts doppelt an und überschreibt nichts: Steht etwas anderes da, heißt es
 * „veraltet“, und die App entscheidet anhand der gesehenen Fassung.
 * Antwort: { zustand: 'geplant' | 'zugestellt' | 'weg' | 'veraltet' | 'gescheitert', version, grund }
 */
create or replace function public.nachricht_planen(
  p_konto uuid, p_chat uuid, p_id uuid, p_faellig timestamptz, p_paket jsonb, p_version integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ich     uuid := auth.uid();
  alt     intern.geplante_nachrichten;
  neu     intern.geplante_nachrichten;
  art     smallint := coalesce((p_paket ->> 'krypto')::smallint, 0);
  k_liste jsonb := '[]'::jsonb;
  k_mark  uuid[] := '{}';
  wem     uuid;
  wurde   text;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if p_id is not null then perform intern.plansperre(ich, p_id); end if;
  if p_id is null or p_faellig is null or p_faellig <= clock_timestamp() then
    -- Ging nur die Antwort verloren und ist sie schon da, zählt das. Gilt auch für eine Änderung.
    if exists (select 1 from public.messages m where m.id = p_id and m.sender_id = ich) then
      return jsonb_build_object('zustand', 'zugestellt');
    end if;
    wurde := intern.geplante_abschluss(ich, p_id);
    if wurde is not null then return jsonb_build_object('zustand', wurde); end if;
    select * into alt from intern.geplante_nachrichten g where g.sender_id = ich and g.id = p_id and g.chat_id = p_chat;
    if alt.id is not null and p_version is distinct from alt.version then
      if alt.zustand = 'gescheitert' then return jsonb_build_object('zustand', 'gescheitert', 'version', alt.version, 'grund', alt.grund); end if;
      -- Verschlüsseltes vergleicht nur die App. Steht der eigene Versuch da, wartet er nur noch auf den nächsten Lauf.
      return jsonb_build_object('zustand', case when alt.krypto = 0 and alt.faellig = p_faellig and alt.text = coalesce(p_paket ->> 'text', '') then 'geplant' else 'veraltet' end, 'version', alt.version);
    end if;
    raise exception 'Der Zeitpunkt liegt in der Vergangenheit.' using errcode = '22023';
  end if;
  if p_faellig > now() + interval '366 days' then
    raise exception 'Höchstens ein Jahr im Voraus.' using errcode = '22023';
  end if;
  -- Gleiche Folge wie die Zustellung und jedes Löschen (Profil → Chat → Mitglied → Plan), sonst 40P01.
  -- Die Mitgliedszeile hält den Austritt auf: Er räumt diesen Plan danach mit ab.
  perform 1 from public.profiles x where x.id = ich for key share;
  perform 1 from public.chats c where c.id = p_chat for key share;
  perform 1 from public.chat_members m where m.chat_id = p_chat and m.user_id = ich for key share;
  -- Ein Satz für alle Gründe: Er verrät keine Einstellung des Gegenübers.
  if not intern.geplante_erlaubt(p_chat, ich) then
    raise exception 'In diesem Chat lässt sich keine Nachricht planen.' using errcode = '42501';
  end if;

  select * into alt from intern.geplante_nachrichten g where g.sender_id = ich and g.id = p_id for update;
  if alt.id is null then
    if exists (select 1 from public.messages m where m.id = p_id and m.sender_id = ich) then
      return jsonb_build_object('zustand', 'zugestellt');
    end if;
    if p_version is not null then return jsonb_build_object('zustand', 'weg'); end if;
    wurde := intern.geplante_abschluss(ich, p_id);
    if wurde is not null then return jsonb_build_object('zustand', wurde); end if;
    -- Zwei Aufrufe zugleich zählen sonst beide denselben Stand.
    perform pg_advisory_xact_lock(hashtextextended('geplant:' || ich::text, 0));
    if (select count(*) from intern.geplante_nachrichten g where g.sender_id = ich) >= 100 then
      raise exception 'Du hast schon 100 Nachrichten geplant.' using errcode = '54000';
    end if;
  elsif alt.chat_id <> p_chat then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  elsif p_version is null and alt.zustand = 'gescheitert' then
    return jsonb_build_object('zustand', 'gescheitert', 'version', alt.version, 'grund', alt.grund);
  -- Derselbe Aufruf noch einmal ändert nichts; alles andere nur mit der gesehenen Fassung.
  elsif p_version is distinct from alt.version and art = 0 and alt.krypto = 0 and alt.zustand = 'geplant' and alt.faellig = p_faellig and alt.text = coalesce(p_paket ->> 'text', '') then
    return jsonb_build_object('zustand', 'geplant', 'version', alt.version);
  elsif p_version is distinct from alt.version then
    return jsonb_build_object('zustand', 'veraltet', 'version', alt.version);
  -- Auch das Auffrischen der Schlüssel kommt hier vorbei: nie für ein neues Gegenüber, auch nicht nach dem Scheitern.
  elsif not intern.geplante_empfaenger_da(p_chat, alt.empfaenger) then
    raise exception 'In diesem Chat lässt sich keine Nachricht planen.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chats c where c.id = p_chat and c.is_group) then
    select m.user_id into wem from public.chat_members m where m.chat_id = p_chat and m.user_id <> ich;
  end if;

  if art = 0 then
    if intern.chat_verlangt_krypto(p_chat, ich) then
      raise exception 'Diese Nachricht muss verschlüsselt geplant werden.' using errcode = '55000';
    end if;
  elsif art = 2 then
    if exists (select 1 from public.chats c where c.id = p_chat and c.is_group)
       or not exists (select 1 from public.krypto_schluessel k where k.user_id = ich and k.oeffentlich = p_paket ->> 'absender') then
      raise exception 'Nicht erlaubt' using errcode = '42501';
    end if;
    if jsonb_typeof(p_paket -> 'kuverts') is distinct from 'array' or jsonb_array_length(p_paket -> 'kuverts') > 5000 then
      raise exception 'Kuverts ungültig' using errcode = '22023';
    end if;
    -- Nur Geräte der Mitglieder; fremde Kennungen fallen weg.
    select coalesce(jsonb_agg(jsonb_build_object('s', q.s, 'o', q.o, 'n', q.n, 'c', q.c)), '[]'::jsonb) into k_liste
      from jsonb_to_recordset(p_paket -> 'kuverts') as q(s uuid, o text, n text, c text)
      join public.krypto_schluessel k on k.id = q.s
      join public.chat_members m on m.chat_id = p_chat and m.user_id = k.user_id
     where q.o is not null and char_length(q.n) <= 64 and char_length(q.c) <= 200;
    if not exists (select 1 from jsonb_to_recordset(k_liste) as q(s uuid, o text) join public.krypto_schluessel k on k.id = q.s and k.oeffentlich = q.o
                    where k.user_id <> ich) then
      raise exception 'Das Gerät deines Gegenübers hat gewechselt. Bitte erneut versuchen.' using errcode = '55000';
    end if;
    if jsonb_typeof(p_paket -> 'markiert') = 'array' then
      select coalesce(array_agg(x.user_id), '{}') into k_mark from (
        select m.user_id from public.chat_members m
         where m.chat_id = p_chat and m.user_id::text in (select jsonb_array_elements_text(p_paket -> 'markiert')) limit 20) x;
    end if;
  else
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;

  insert into intern.geplante_nachrichten as g
    (id, sender_id, chat_id, faellig, krypto, text, chiffre, krypto_nonce, absender_schluessel, kuverts, markiert, empfaenger)
  values (p_id, ich, p_chat, p_faellig, art, case when art = 0 then coalesce(p_paket ->> 'text', '') else '' end,
          case when art = 2 then p_paket ->> 'chiffre' end, case when art = 2 then p_paket ->> 'nonce' end,
          case when art = 2 then p_paket ->> 'absender' end, k_liste, k_mark, wem)
  on conflict (sender_id, id) do update set
    faellig = excluded.faellig, krypto = excluded.krypto, text = excluded.text, chiffre = excluded.chiffre,
    krypto_nonce = excluded.krypto_nonce, absender_schluessel = excluded.absender_schluessel, kuverts = excluded.kuverts,
    markiert = excluded.markiert, empfaenger = excluded.empfaenger, version = g.version + 1, zustand = 'geplant', grund = null, versuche = 0, geaendert = now()
    where g.chat_id = p_chat
  returning * into neu;
  if neu.id is null then raise exception 'Nicht erlaubt' using errcode = '42501'; end if;
  return jsonb_build_object('zustand', 'geplant', 'version', neu.version);
end $$;

/* Eigene Pläne mit dem Kuvert dieses Geräts. p_chat null: alle, für das Auffrischen. */
create or replace function public.geplante_nachrichten(p_konto uuid, p_schluessel uuid default null, p_chat uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', g.id, 'chat_id', g.chat_id, 'sender_id', g.sender_id, 'faellig', g.faellig, 'krypto', g.krypto, 'text', g.text,
        'chiffre', g.chiffre, 'krypto_nonce', g.krypto_nonce, 'absender_schluessel', g.absender_schluessel,
        'version', g.version, 'zustand', g.zustand, 'grund', g.grund,
        'kuvert', (select jsonb_build_object('nonce', q.n, 'chiffre', q.c) from jsonb_to_recordset(g.kuverts) as q(s uuid, n text, c text)
                    where q.s = p_schluessel limit 1),
        'neu_verschliessen', g.zustand = 'geplant' and intern.geplante_empfaenger_da(g.chat_id, g.empfaenger) and case when g.krypto = 0 then intern.chat_verlangt_krypto(g.chat_id, ich)
          else intern.geplante_ohne_kuvert(g.chat_id, g.kuverts) <> '[]'::jsonb
            or not exists (select 1 from public.krypto_schluessel k where k.user_id = ich and k.oeffentlich = g.absender_schluessel) end
      ) order by g.faellig, g.id)
      from intern.geplante_nachrichten g
     where g.sender_id = ich and (p_chat is null or g.chat_id = p_chat)), '[]'::jsonb);
end $$;

/* Antwort: 'abgebrochen', 'zugestellt' (zu spät) oder 'weg'. */
create or replace function public.geplante_abbrechen(p_konto uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  gab_es boolean;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  perform intern.plansperre(ich, p_id);
  -- Gleiche Folge wie Planen und Zustellen: erst das Profil.
  perform 1 from public.profiles x where x.id = ich for key share;
  -- Wartet auf eine laufende Zustellung; danach ist die Zeile weg und zählt nicht mehr.
  delete from intern.geplante_nachrichten g where g.sender_id = ich and g.id = p_id;
  gab_es := found;
  if not gab_es and (exists (select 1 from public.messages m where m.id = p_id and m.sender_id = ich)
                     or intern.geplante_abschluss(ich, p_id) = 'zugestellt') then
    return 'zugestellt';
  end if;
  -- Auch ohne Fund vermerkt: Ein verspätet eintreffendes Planen legt sie nicht mehr an.
  perform intern.geplante_abbruch_vermerken(ich, p_id);
  return case when gab_es then 'abgebrochen' else 'weg' end;
end $$;

/* Zugestellte Nachrichten, denen Kuverts fehlen; nur für das Gerät, das sie verschlossen hat. */
create or replace function public.geplante_nachtraege(p_konto uuid, p_schluessel uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ich uuid := auth.uid();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', n.message_id, 'absender', n.absender_schluessel,
             'kuvert', jsonb_build_object('nonce', e.nonce, 'chiffre', e.chiffre), 'geraete', f.liste))
      from intern.geplante_nachtraege n
      join public.krypto_schluessel ks on ks.id = p_schluessel and ks.user_id = ich and ks.oeffentlich = n.absender_schluessel
      join public.messages m on m.id = n.message_id and m.deleted_at is null
      join public.message_keys e on e.message_id = n.message_id and e.schluessel_id = p_schluessel
      cross join lateral (
        select jsonb_agg(jsonb_build_object('id', k.id, 'oeffentlich', k.oeffentlich)) as liste
          from jsonb_to_recordset(n.fehlend) as q(s uuid, o text)
          join public.krypto_schluessel k on k.id = q.s and k.oeffentlich = q.o
          join public.chat_members cm on cm.chat_id = m.chat_id and cm.user_id = k.user_id
         where not exists (select 1 from public.message_keys x where x.message_id = n.message_id and x.schluessel_id = k.id)) f
     where n.sender_id = ich and f.liste is not null), '[]'::jsonb);
end $$;

revoke execute on function public.nachricht_planen(uuid, uuid, uuid, timestamptz, jsonb, integer) from public, anon;
revoke execute on function public.geplante_nachrichten(uuid, uuid, uuid) from public, anon;
revoke execute on function public.geplante_abbrechen(uuid, uuid) from public, anon;
revoke execute on function public.geplante_nachtraege(uuid, uuid) from public, anon;
grant execute on function public.nachricht_planen(uuid, uuid, uuid, timestamptz, jsonb, integer) to authenticated;
grant execute on function public.geplante_nachrichten(uuid, uuid, uuid) to authenticated;
grant execute on function public.geplante_abbrechen(uuid, uuid) to authenticated;
grant execute on function public.geplante_nachtraege(uuid, uuid) to authenticated;

-- ------------------------------------------- Datenauskunft, Zurücksetzen --

do $$
declare d text;
begin
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('geplante_nachrichten' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'',',
      '''geplante_nachrichten'', coalesce((select jsonb_agg(to_jsonb(g) - ''sender_id'' - ''kuverts'' - ''versuche'' - ''empfaenger'' order by g.faellig)' || chr(10) ||
      '        from intern.geplante_nachrichten g where g.sender_id = ich), ''[]''::jsonb),' || chr(10) ||
      '      ''abgeschlossene_plaene'', coalesce((select jsonb_agg(to_jsonb(x) - ''sender_id'' order by x.am)' || chr(10) ||
      '        from intern.geplante_abschluesse x where x.sender_id = ich), ''[]''::jsonb),' || chr(10) || '      ''telefonbuch_abgleich_anzahl'',');
    d := replace(d, 'if p_schaetzung then' || chr(10) || '    return jsonb_build_object(''json_bytes'', bytes);',
      'if p_schaetzung then' || chr(10) ||
      '    bytes := bytes + coalesce((select sum(octet_length(g.text) + octet_length(coalesce(g.chiffre, '''')) + 500)' || chr(10) ||
      '      from intern.geplante_nachrichten g where g.sender_id = ich), 0);' || chr(10) ||
      '    return jsonb_build_object(''json_bytes'', bytes);');
    if (length(d) - length(replace(d, 'intern.geplante_nachrichten', ''))) / length('intern.geplante_nachrichten') <> 2 then
      raise exception 'datenauskunft: Anker nicht gefunden';
    end if;
    execute d;
  elsif position('abgeschlossene_plaene' in d) = 0 then
    -- Ein früherer Stand dieser Datei kannte die Vermerke noch nicht.
    d := replace(d, '''telefonbuch_abgleich_anzahl'',',
      '''abgeschlossene_plaene'', coalesce((select jsonb_agg(to_jsonb(x) - ''sender_id'' order by x.am)' || chr(10) ||
      '        from intern.geplante_abschluesse x where x.sender_id = ich), ''[]''::jsonb),' || chr(10) || '      ''telefonbuch_abgleich_anzahl'',');
    if position('abgeschlossene_plaene' in d) = 0 then raise exception 'datenauskunft: Anker für Vermerke nicht gefunden'; end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('geplante_nachrichten' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.location_requests)', E'\n  delete from intern.geplante_nachrichten where sender_id = ziel;\n  delete from intern.geplante_abschluesse where sender_id = ziel;\\1');
    if position('geplante_nachrichten' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  elsif position('geplante_abschluesse' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from intern\.geplante_nachrichten)', E'\n  delete from intern.geplante_abschluesse where sender_id = ziel;\\1');
    if position('geplante_abschluesse' in d) = 0 then raise exception 'zuruecksetzen: Anker für Vermerke nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ----------------------------------------------- Datenschutz Fassung 10 --

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 10, '6cbb9d64198c2415', 'kenntnis', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 10
 where e.dokument = 'datenschutz' and e.version = 9 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 10)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('authenticated', 'intern.geplante_nachrichten', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'intern.geplante_nachtraege', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'intern.geplante_abschluesse', 'select, insert, update, delete')
     or has_function_privilege('authenticated', 'intern.geplante_lauf(boolean)', 'execute')
     or has_function_privilege('authenticated', 'intern.zustellsperre(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.geplante_zustellen_eine(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.nachricht_planen(uuid,uuid,uuid,timestamptz,jsonb,integer)', 'execute')
     or has_function_privilege('anon', 'public.geplante_nachrichten(uuid,uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.geplante_abbrechen(uuid,uuid)', 'execute')
     or has_function_privilege('anon', 'public.geplante_nachtraege(uuid,uuid)', 'execute') then
    raise exception 'Schema 192: Rechte zu weit';
  end if;
  if (select count(*) from cron.job where jobname = 'all-media-geplante-nachrichten') <> 1 then
    raise exception 'Schema 192: Zeitplan fehlt';
  end if;
end $$;

notify pgrst, 'reload schema';
