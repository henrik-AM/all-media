-- ===========================================================================
--  All Media — Schema 189: Abstimmung, Ereignis, Standortanfrage im Chat
--  Messenger-Feedback (Dezember 2026) Kasten 6 · Stand 25.12.2026
--
--  1. chat_antworten: Stimmen und Zusagen, eine Zeile je Nachricht und Person.
--     Es stehen nur NUMMERN darin. Frage, Antworttexte und Ereignisdaten sind
--     der Text der Nachricht (gemeinsam/chatkarten.js) und laufen im
--     Zweierchat durch die Verschlüsselung. Schreiben nur über
--     chat_antwort_setzen(); lesen darf, wer die Nachricht lesen darf.
--  2. Ereignisse im Unterthema lassen sich ändern und absagen
--     (community_channel_messages.edited_at, kanal_ereignis_aendern()).
--  3. Standortanfrage als Karte im Chat (hinweis = 'standortanfrage'). Stellen,
--     annehmen, ablehnen, zurücknehmen nur über Funktionen. Fragen darf nur,
--     wer den Standort auch sehen dürfte: Schema 157 UND Schema 186
--     (gegenseitiger Kontakt, keine Blockierung, Stufe „Standort“, nicht das
--     Eltern-Konto). Eine offene Anfrage je Person und Chat, 24 Stunden gültig.
--  4. Datenauskunft und Zurücksetzen kennen chat_antworten.
--
--  Nach 188, VOR dem Code. Idempotent, ohne begin/commit.
--  188 neu eingespielt → messages_hinweis_check von hier nachziehen;
--  187 → intern.datenschutz_hinweis_fest(); 11/23 → Abschnitt 3 (Rechte);
--  47/62/85/87/88/139/167/173/174/178/186 → Abschnitt 4.
-- ===========================================================================

-- -------------------------------------------------- 1. Stimmen und Zusagen --

create table if not exists public.chat_antworten (
  id               uuid primary key default gen_random_uuid(),
  message_id       uuid references public.messages (id) on delete cascade,
  kanal_message_id uuid references public.community_channel_messages (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  -- Nummern der Antworten ab 0, aufsteigend. Bei Ereignissen: 0 dabei, 1 vielleicht, 2 nicht dabei.
  auswahl          smallint[] not null check (cardinality(auswahl) between 1 and 12 and 0 <= all (auswahl) and 11 >= all (auswahl)),
  geaendert        timestamptz not null default now(),
  constraint chat_antworten_ein_ziel check (num_nonnulls(message_id, kanal_message_id) = 1),
  unique (message_id, user_id),
  unique (kanal_message_id, user_id)
);
create index if not exists chat_antworten_user on public.chat_antworten (user_id);

alter table public.chat_antworten enable row level security;
revoke all on public.chat_antworten from public, anon, authenticated;
grant select on public.chat_antworten to authenticated;

drop policy if exists nur_freigegebene on public.chat_antworten;
create policy nur_freigegebene on public.chat_antworten as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

-- Die Leseregeln der Nachricht gelten hier mit: Mitgliedschaft, Frist, „nur bei mir löschen“.
drop policy if exists "Antworten zur lesbaren Nachricht" on public.chat_antworten;
create policy "Antworten zur lesbaren Nachricht" on public.chat_antworten for select to authenticated
  using (
    (message_id is not null and exists (select 1 from public.messages m where m.id = message_id))
    or (kanal_message_id is not null and exists (select 1 from public.community_channel_messages k where k.id = kanal_message_id))
  );

/**
 * Die eigene Auswahl ganz ersetzen; leer nimmt sie zurück. Wie viele Antworten
 * es gibt, kann die Datenbank bei einer Chiffre nicht wissen: die Anzeige
 * übergeht Nummern, die es nicht gibt.
 */
create or replace function public.chat_antwort_setzen(p_konto uuid, p_nachricht uuid, p_kanal boolean, p_auswahl integer[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  ich  uuid := auth.uid();
  wahl smallint[];
  m    public.messages;
  k    public.community_channel_messages;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() or not public.nicht_gesperrt() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select array_agg(distinct x::smallint order by x::smallint) into wahl
    from unnest(coalesce(p_auswahl, '{}')) x where x between 0 and 11;
  if cardinality(coalesce(p_auswahl, '{}')) > 12 or (cardinality(p_auswahl) > 0 and wahl is null) then
    raise exception 'Diese Auswahl gibt es nicht.' using errcode = '22023';
  end if;

  if p_kanal then
    select * into k from public.community_channel_messages x where x.id = p_nachricht for share;
    if k.id is null or not public.kanal_sichtbar(k.channel_id) or intern.kanal_ausgeblendet(k.channel_id)
       or k.selbstloeschung_am <= now() or not intern.ist_chatkarte(k.text) then
      raise exception 'Diese Nachricht gibt es nicht mehr.' using errcode = '42501';
    end if;
  else
    select * into m from public.messages x where x.id = p_nachricht for share;
    if m.id is null or not public.is_chat_member(m.chat_id) or m.deleted_at is not null or m.moderiert_am is not null
       or m.hinweis is not null or m.selbstloeschung_am <= now()
       or (coalesce(m.krypto, 0) = 0 and not intern.ist_chatkarte(m.text)) then
      raise exception 'Diese Nachricht gibt es nicht mehr.' using errcode = '42501';
    end if;
    if not intern.darf_schreiben(m.chat_id, ich)
       or exists (select 1 from public.chats c where c.id = m.chat_id and c.anfrage_zustand in ('wartet', 'abgelehnt')) then
      raise exception 'In diesem Chat kannst du gerade nicht antworten.' using errcode = '42501';
    end if;
  end if;

  if wahl is null then
    delete from public.chat_antworten a
     where a.user_id = ich and (a.message_id = m.id or a.kanal_message_id = k.id);
  elsif p_kanal then
    insert into public.chat_antworten as a (kanal_message_id, user_id, auswahl) values (k.id, ich, wahl)
    on conflict (kanal_message_id, user_id) do update set auswahl = excluded.auswahl, geaendert = now();
  else
    insert into public.chat_antworten as a (message_id, user_id, auswahl) values (m.id, ich, wahl)
    on conflict (message_id, user_id) do update set auswahl = excluded.auswahl, geaendert = now();
  end if;
end;
$$;

/** Klartext einer Abstimmung oder eines Ereignisses? Köpfe wie in gemeinsam/chatkarten.js. */
create or replace function intern.ist_chatkarte(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_text ~ '^(📊 Abstimmung: |📅 Ereignis: |📅 Abgesagt: )', false);
$$;

/** Zurückgenommen oder von der Moderation entfernt: die Stimmen gehen mit. */
create or replace function intern.chat_antworten_weg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.chat_antworten a where a.message_id = new.id;
  end if;
  return null;
end;
$$;
drop trigger if exists chat_antworten_weg on public.messages;
create trigger chat_antworten_weg after update of deleted_at on public.messages
  for each row execute function intern.chat_antworten_weg();

/**
 * Die Stimmen zeigen auf die Nummer der Antwort. Würde der Text einer Abstimmung
 * nachträglich geändert (die App bietet das nicht an, ältere Fassungen schon),
 * zählten sie für andere Antworten. Ein Ereignis bleibt beim Ändern ein Ereignis,
 * eine Absage bleibt eine Absage (auch wenn ein zweites Gerät noch im Formular steht).
 */
create or replace function intern.chatkarte_fest()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.text is distinct from old.text and new.deleted_at is null and new.moderiert_am is null
     and intern.ist_chatkarte(old.text)
     and not (old.text like '📅 Ereignis: %' and new.text ~ '^📅 (Ereignis|Abgesagt): ') then
    raise exception 'Diese Karte lässt sich nicht bearbeiten.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists chatkarte_fest on public.messages;
create trigger chatkarte_fest before update of text on public.messages
  for each row execute function intern.chatkarte_fest();

/** Nur der offene Chat klingelt (Muster Schema 100). Kein Inhalt, keine Mitteilung. */
create or replace function intern.chat_klingel_antwort()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  z record;
begin
  for z in select distinct m.chat_id as ziel, 'chat:' as art from zeilen a join public.messages m on m.id = a.message_id
           union select distinct k.channel_id, 'kanal:' from zeilen a join public.community_channel_messages k on k.id = a.kanal_message_id
  loop
    perform public.chat_klingeln(z.art || z.ziel, 'antwort');
  end loop;
  return null;
end;
$$;
drop trigger if exists chat_klingel_neu on public.chat_antworten;
drop trigger if exists chat_klingel_geaendert on public.chat_antworten;
drop trigger if exists chat_klingel_weg on public.chat_antworten;
create trigger chat_klingel_neu after insert on public.chat_antworten
  referencing new table as zeilen for each statement execute function intern.chat_klingel_antwort();
create trigger chat_klingel_geaendert after update on public.chat_antworten
  referencing new table as zeilen for each statement execute function intern.chat_klingel_antwort();
create trigger chat_klingel_weg after delete on public.chat_antworten
  referencing old table as zeilen for each statement execute function intern.chat_klingel_antwort();

-- ------------------------------------------- 2. Ereignis im Unterthema ändern --

alter table public.community_channel_messages add column if not exists edited_at timestamptz;

drop policy if exists "Bearbeitet nur vom Server" on public.community_channel_messages;
create policy "Bearbeitet nur vom Server" on public.community_channel_messages as restrictive for insert to authenticated
  with check (edited_at is null);

/** Nur eigene Ereignisse, und sie bleiben Ereignisse: andere Nachrichten im Unterthema sind weiter fest. */
create or replace function public.kanal_ereignis_aendern(p_konto uuid, p_nachricht uuid, p_text text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  k   public.community_channel_messages;
  am  timestamptz := now();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() or not public.nicht_gesperrt() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select * into k from public.community_channel_messages x where x.id = p_nachricht for update;
  if k.id is null or k.sender_id <> ich or not public.kanal_sichtbar(k.channel_id) or intern.kanal_ausgeblendet(k.channel_id)
     or k.selbstloeschung_am <= now() or k.text !~ '^📅 Ereignis: ' then
    raise exception 'Dieses Ereignis lässt sich nicht ändern.' using errcode = '42501';
  end if;
  if p_text is null or p_text !~ '^📅 (Ereignis|Abgesagt): ' or length(p_text) > 4000 then
    raise exception 'Das ist kein Ereignis.' using errcode = '22023';
  end if;
  update public.community_channel_messages x set text = p_text, edited_at = am where x.id = k.id;
  return am;
end;
$$;

-- ------------------------------------------------------ 3. Standortanfrage --

alter table public.messages drop constraint if exists messages_hinweis_check;
alter table public.messages add constraint messages_hinweis_check
  check (hinweis is null or hinweis in ('story_markierung', 'story_like', 'datenschutz_an', 'datenschutz_aus', 'standortanfrage'));

-- Die Karte gehört zur Anfrage: Löschen oder „Zurücknehmen“ an der Nachricht vorbei geht nicht.
create or replace function intern.datenschutz_hinweis_fest()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.hinweis in ('datenschutz_an', 'datenschutz_aus', 'standortanfrage') then
    if tg_op = 'DELETE' then return null; end if;
    raise exception 'Dieser Hinweis lässt sich nicht ändern' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

alter table public.location_requests add column if not exists message_id uuid references public.messages (id) on delete cascade;
alter table public.location_requests add column if not exists minuten smallint;
alter table public.location_requests drop constraint if exists location_requests_zustand_check;
alter table public.location_requests add constraint location_requests_zustand_check
  check (zustand in ('offen', 'angenommen', 'abgelehnt', 'zurueckgenommen', 'abgelaufen'));
-- Anfragen von früher hatten keine Karte; niemand konnte sie beantworten.
update public.location_requests set zustand = 'abgelaufen' where zustand = 'offen' and message_id is null;
create unique index if not exists location_requests_eine_offen
  on public.location_requests (chat_id, sender_id) where zustand = 'offen';
create unique index if not exists location_requests_message on public.location_requests (message_id);

drop policy if exists "Standort anfragen" on public.location_requests;
drop policy if exists "Standortanfrage beantworten" on public.location_requests;
revoke all on public.location_requests from public, anon, authenticated;
grant select on public.location_requests to authenticated;

/** Fragen und Zusagen brauchen beide Regeln: 157 (Chat, Kontakt) und 186 (gegenseitig, Eltern, jede Blockierung). */
create or replace function intern.standortanfrage_erlaubt(p_chat uuid, p_eigner uuid, p_fragt uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce(intern.live_standort_erlaubt(p_chat, p_eigner, p_fragt), false)
     and coalesce(intern.karte_standort_erlaubt(p_eigner, p_fragt), false);
end;
$$;

create or replace function public.standortanfrage_stellen(p_konto uuid, p_chat uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ich  uuid := auth.uid();
  ziel uuid;
  nr   uuid;
  neu  uuid;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() or not public.nicht_gesperrt()
     or not public.is_chat_member(p_chat) then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  perform 1 from public.chats c where c.id = p_chat for no key update;
  select m.user_id into ziel from public.chat_members m where m.chat_id = p_chat and m.user_id <> ich limit 1;
  -- Ein Satz für alle Gründe: Er verrät keine Einstellung des Gegenübers.
  if not intern.standortanfrage_erlaubt(p_chat, ziel, ich) or not intern.darf_schreiben(p_chat, ich)
     or exists (select 1 from public.chats c where c.id = p_chat and c.anfrage_zustand in ('wartet', 'abgelehnt')) then
    raise exception 'Hier lässt sich kein Standort anfragen.' using errcode = '42501';
  end if;
  update public.location_requests r set zustand = 'abgelaufen'
   where r.chat_id = p_chat and r.sender_id = ich and r.zustand = 'offen' and r.created_at <= now() - interval '24 hours';
  if exists (select 1 from public.location_requests r where r.chat_id = p_chat and r.sender_id = ich and r.zustand = 'offen') then
    raise exception 'Deine letzte Anfrage ist noch offen.' using errcode = '55000';
  end if;
  insert into public.messages (chat_id, sender_id, text, hinweis, krypto)
  values (p_chat, ich, '', 'standortanfrage', 0) returning id into nr;
  insert into public.location_requests (chat_id, sender_id, ziel_id, message_id)
  values (p_chat, ich, ziel, nr) returning id into neu;
  update public.chats c set updated_at = now() where c.id = p_chat;
  return neu;
end;
$$;

/** Annehmen und Freigabe starten in einem Schritt: „angenommen“ ohne Freigabe gibt es nicht. */
create or replace function public.standortanfrage_annehmen(p_konto uuid, p_id uuid, p_minuten integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ich      uuid := auth.uid();
  r        public.location_requests;
  freigabe uuid;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  -- Erst der Chat, dann die Anfrage: dieselbe Reihenfolge wie beim Löschen des Chats.
  perform 1 from public.chats c where c.id = (select x.chat_id from public.location_requests x where x.id = p_id and x.ziel_id = ich) for key share;
  select * into r from public.location_requests x where x.id = p_id and x.ziel_id = ich for update;
  if r.id is null or r.message_id is null or r.zustand <> 'offen' or r.created_at <= now() - interval '24 hours' then
    raise exception 'Diese Anfrage ist nicht mehr offen.' using errcode = '55000';
  end if;
  if not intern.standortanfrage_erlaubt(r.chat_id, ich, r.sender_id) then
    raise exception 'Standortfreigabe für diesen Kontakt nicht möglich.' using errcode = '42501';
  end if;
  freigabe := public.live_standort_start(r.chat_id, r.sender_id, p_minuten);
  update public.location_requests x set zustand = 'angenommen', minuten = p_minuten, bis_at = now() + make_interval(mins => p_minuten) where x.id = r.id;
  return freigabe;
end;
$$;

/** Ablehnen kann nur die gefragte, zurücknehmen nur die fragende Person; beides nur, solange offen. */
create or replace function public.standortanfrage_schliessen(p_konto uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  neu text;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  update public.location_requests x
     set zustand = case when x.ziel_id = ich then 'abgelehnt' else 'zurueckgenommen' end
   where x.id = p_id and ich in (x.ziel_id, x.sender_id) and x.zustand = 'offen' and x.created_at > now() - interval '24 hours'
  returning x.zustand into neu;
  if neu is null then raise exception 'Diese Anfrage ist nicht mehr offen.' using errcode = '55000'; end if;
  return neu;
end;
$$;

/** Die Karte geht mit ihrer Anfrage (Konto gelöscht oder zurückgesetzt), sonst bliebe sie ohne Stand stehen. */
create or replace function intern.standortanfrage_karte_weg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.messages m where m.id = old.message_id;
  return null;
end;
$$;
drop trigger if exists standortanfrage_karte_weg on public.location_requests;
create trigger standortanfrage_karte_weg after delete on public.location_requests
  for each row when (old.message_id is not null) execute function intern.standortanfrage_karte_weg();

create or replace function intern.chat_klingel_standortanfrage()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.chat_klingeln('chat:' || new.chat_id, 'standortanfrage');
  return null;
end;
$$;
drop trigger if exists chat_klingel on public.location_requests;
create trigger chat_klingel after insert or update of zustand on public.location_requests
  for each row execute function intern.chat_klingel_standortanfrage();

revoke execute on function public.chat_antwort_setzen(uuid, uuid, boolean, integer[]),
  public.kanal_ereignis_aendern(uuid, uuid, text), public.standortanfrage_stellen(uuid, uuid),
  public.standortanfrage_annehmen(uuid, uuid, integer), public.standortanfrage_schliessen(uuid, uuid) from public, anon;
grant execute on function public.chat_antwort_setzen(uuid, uuid, boolean, integer[]),
  public.kanal_ereignis_aendern(uuid, uuid, text), public.standortanfrage_stellen(uuid, uuid),
  public.standortanfrage_annehmen(uuid, uuid, integer), public.standortanfrage_schliessen(uuid, uuid) to authenticated;
revoke execute on function intern.ist_chatkarte(text), intern.chat_antworten_weg(), intern.chatkarte_fest(), intern.chat_klingel_antwort(),
  intern.datenschutz_hinweis_fest(), intern.standortanfrage_erlaubt(uuid, uuid, uuid),
  intern.chat_klingel_standortanfrage(), intern.standortanfrage_karte_weg() from public, anon, authenticated;

-- ------------------------------------------- 4. Auskunft und Zurücksetzen --

do $$
declare
  d text := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
begin
  if position('chat_antworten' in d) = 0 then
    d := replace(d, '(''standortanfragen_an_mich'',',
      '(''abstimmungen_und_zusagen'', ''chat_antworten'', ''user_id'', ''{}''),' || chr(10) || '      (''standortanfragen_an_mich'',');
    if position('chat_antworten' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('chat_antworten' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.location_requests)', E'\n  delete from public.chat_antworten where user_id = ziel;\\1');
    if position('chat_antworten' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('authenticated', 'public.chat_antworten', 'insert, update, delete')
     or has_table_privilege('authenticated', 'public.location_requests', 'insert, update, delete')
     or has_function_privilege('anon', 'public.standortanfrage_stellen(uuid, uuid)', 'execute') then
    raise exception 'Schema 189: Rechte zu weit';
  end if;
end $$;
