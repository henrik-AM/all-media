-- ============================================================================
-- Schema 200 (26.12.2026, OF Allein 23): Reagieren, Bearbeiten und Zurücknehmen
-- in Community-Unterthemen.
--
-- Unterthemen liegen in `community_channel_messages`. Die App schrieb alle drei
-- Aktionen in die Tabellen der Chats: Reaktion und Bearbeiten scheiterten, das
-- Zurücknehmen traf still keine Zeile, und die Nachricht blieb für alle stehen.
--
-- 1. kanalnachricht_reaktionen: je Person und Nachricht eine Reaktion.
-- 2. deleted_at auf community_channel_messages; die Zeile bleibt für Bezüge stehen.
-- 3. kanal_nachricht_aendern() und kanal_nachricht_zuruecknehmen(): nur die eigene.
--    Eine Änderungsregel auf der Tabelle gibt es weiter nicht.
-- 4. inhalt_melden(): Zurückgenommenes lässt sich nicht mehr melden (wie im Chat).
--
-- Nach 178, 184, 194, 196, 198 und 199, VOR App und Server. Mehrfach einspielbar. Wird
-- intern.datenauskunft, zuruecksetzen oder inhalt_melden neu eingespielt → 200 erneut.
-- Probe: app/test/_probe200.js
-- ============================================================================

-- ---------------------------------------------------- 1. Reaktionen --

create table if not exists public.kanalnachricht_reaktionen (
  message_id uuid not null references public.community_channel_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists kanalnachricht_reaktionen_user_idx on public.kanalnachricht_reaktionen (user_id);
alter table public.kanalnachricht_reaktionen enable row level security;

alter table public.community_channel_messages add column if not exists deleted_at timestamptz;

drop policy if exists nur_freigegebene on public.kanalnachricht_reaktionen;
create policy nur_freigegebene on public.kanalnachricht_reaktionen as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));
drop policy if exists nicht_gesperrt on public.kanalnachricht_reaktionen;
create policy nicht_gesperrt on public.kanalnachricht_reaktionen as restrictive for insert to authenticated
  with check ((select public.nicht_gesperrt()));
drop policy if exists nicht_gesperrt_aendern on public.kanalnachricht_reaktionen;
create policy nicht_gesperrt_aendern on public.kanalnachricht_reaktionen as restrictive for update to authenticated
  using (true) with check ((select public.nicht_gesperrt()));
-- In allen Unterabfragen gelten die Leseregeln von community_channel_messages mit: privates
-- Unterthema, ausgeblendete Community und Löschfrist. Unlesbar und unbekannt klingen gleich.
drop policy if exists "Reaktionen im Unterthema lesen" on public.kanalnachricht_reaktionen;
create policy "Reaktionen im Unterthema lesen" on public.kanalnachricht_reaktionen for select to authenticated
  using (exists (select 1 from public.community_channel_messages m where m.id = message_id));
drop policy if exists "Eigene Reaktion setzen" on public.kanalnachricht_reaktionen;
create policy "Eigene Reaktion setzen" on public.kanalnachricht_reaktionen for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.community_channel_messages m where m.id = message_id and m.deleted_at is null));
drop policy if exists "Eigene Reaktion wechseln" on public.kanalnachricht_reaktionen;
create policy "Eigene Reaktion wechseln" on public.kanalnachricht_reaktionen for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.community_channel_messages m where m.id = message_id and m.deleted_at is null));
drop policy if exists "Eigene Reaktion entfernen" on public.kanalnachricht_reaktionen;
create policy "Eigene Reaktion entfernen" on public.kanalnachricht_reaktionen for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.kanalnachricht_reaktionen from public, anon, authenticated;
grant select, delete, insert (message_id, user_id, emoji), update (emoji) on public.kanalnachricht_reaktionen to authenticated;

-- Klingel wie bei message_reactions (Schema 100). Fällt die Reaktion mit ihrer
-- Nachricht, klingelt schon der Auslöser der Nachricht.
create or replace function intern.chat_klingel_kanalreaktion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kanal uuid;
begin
  for kanal in select distinct m.channel_id from zeilen z join public.community_channel_messages m on m.id = z.message_id loop
    perform public.chat_klingeln('kanal:' || kanal, 'reaktion');
  end loop;
  return null;
end $$;
revoke execute on function intern.chat_klingel_kanalreaktion() from public, anon, authenticated;
drop trigger if exists chat_klingel_neu on public.kanalnachricht_reaktionen;
drop trigger if exists chat_klingel_geaendert on public.kanalnachricht_reaktionen;
drop trigger if exists chat_klingel_weg on public.kanalnachricht_reaktionen;
create trigger chat_klingel_neu after insert on public.kanalnachricht_reaktionen
  referencing new table as zeilen for each statement execute function intern.chat_klingel_kanalreaktion();
create trigger chat_klingel_geaendert after update on public.kanalnachricht_reaktionen
  referencing new table as zeilen for each statement execute function intern.chat_klingel_kanalreaktion();
create trigger chat_klingel_weg after delete on public.kanalnachricht_reaktionen
  referencing old table as zeilen for each statement execute function intern.chat_klingel_kanalreaktion();

-- --------------------------------------------- 2. Zurückgenommene Zeilen --

drop policy if exists "Zurückgenommen nur vom Server" on public.community_channel_messages;
create policy "Zurückgenommen nur vom Server" on public.community_channel_messages as restrictive for insert to authenticated
  with check (deleted_at is null);

-- Gewinner 200, ersetzt 184: Eine zurückgenommene Nachricht darf leer sein.
alter table public.community_channel_messages drop constraint if exists kanalnachricht_nicht_leer;
alter table public.community_channel_messages add constraint kanalnachricht_nicht_leer check (
  coalesce(text, '') <> '' or media_url is not null or media_type is not null
  or place_id is not null or contact_user_id is not null or shared_post_id is not null
  or anruf_art is not null or ptt_sitzung or shared_post_weg is not null or deleted_at is not null
);

-- ------------------------------------------ 3. Bearbeiten und Zurücknehmen --

/**
 * Die eigene Nachricht ändern. Abstimmungen, Sticker und GIFs bleiben fest; Ereignisse
 * gehen über kanal_ereignis_aendern(). Gibt den neuen Stand (edited_at) zurück.
 */
create or replace function public.kanal_nachricht_aendern(p_konto uuid, p_nachricht uuid, p_text text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  k   public.community_channel_messages;
  am  timestamptz := now();
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() or not public.nicht_gesperrt() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select * into k from public.community_channel_messages x where x.id = p_nachricht and x.sender_id = ich for update;
  if k.id is null or not intern.kanal_schreiben_erlaubt(k.channel_id, ich) or k.selbstloeschung_am <= now()
     or k.deleted_at is not null or k.anruf_art is not null or k.ptt_sitzung
     or k.media_type in ('sticker', 'gif') or k.text ~ '^(📊|📅) (Abstimmung|Ereignis|Abgesagt): ' then
    raise exception 'Diese Nachricht lässt sich nicht ändern.' using errcode = '42501';
  end if;
  if p_text is null or btrim(p_text) = '' then
    raise exception 'Die Nachricht ist leer.' using errcode = '22023';
  end if;
  -- Aus einer Nachricht wird keine Karte: Stimmen und Zusagen hingen sonst an einem nachträglichen Text.
  if p_text ~ '^(📊|📅) (Abstimmung|Ereignis|Abgesagt): ' then
    raise exception 'Daraus lässt sich keine Abstimmung und kein Ereignis machen.' using errcode = '22023';
  end if;
  if char_length(p_text) > 20000 then
    raise exception 'Der Text ist zu lang (höchstens 20.000 Zeichen).' using errcode = '22023';
  end if;
  update public.community_channel_messages x set text = p_text, edited_at = am where x.id = k.id;
  return am;
end;
$$;

/**
 * Die eigene Nachricht für alle zurücknehmen. Die Zeile bleibt für Antworten stehen, jeder Inhalt
 * geht weg. Auch gesperrte Konten dürfen das (Schema 102) und wer die Community verlassen hat.
 * Gibt die Adresse des Anhangs zurück, damit die App die Datei löscht. Zweimal ist kein Fehler.
 */
create or replace function public.kanal_nachricht_zuruecknehmen(p_konto uuid, p_nachricht uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  k   public.community_channel_messages;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  select * into k from public.community_channel_messages x where x.id = p_nachricht and x.sender_id = ich for update;
  if k.id is null or intern.kanal_ausgeblendet(k.channel_id) or k.selbstloeschung_am <= now()
     or k.anruf_art is not null or k.ptt_sitzung then
    raise exception 'Diese Nachricht lässt sich nicht zurücknehmen.' using errcode = '42501';
  end if;
  if k.deleted_at is not null then return null; end if;
  update public.community_channel_messages x
     set deleted_at = now(), text = '', media_url = null, media_type = null, file_name = null, file_size = null,
         place_id = null, contact_user_id = null, shared_post_id = null
   where x.id = k.id;
  return k.media_url;
end;
$$;

revoke execute on function public.kanal_nachricht_aendern(uuid, uuid, text),
  public.kanal_nachricht_zuruecknehmen(uuid, uuid) from public, anon;
grant execute on function public.kanal_nachricht_aendern(uuid, uuid, text),
  public.kanal_nachricht_zuruecknehmen(uuid, uuid) to authenticated;

-- ------------------------------ 4. Melden, Auskunft und Zurücksetzen (am Anker) --
do $$
declare
  d text := pg_get_functiondef('public.inhalt_melden(text,uuid,text,text,boolean,jsonb)'::regprocedure);
  alt constant text := 'where id = p_ziel and public.kanal_sichtbar(channel_id)';
begin
  if position(alt || ' and deleted_at is null' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'inhalt_melden: Anker nicht gefunden'; end if;
    execute replace(d, alt, alt || ' and deleted_at is null');
  end if;
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('kanalnachricht_reaktionen' in d) = 0 then
    d := replace(d, '(''markierte_kanalnachrichten'',',
      '(''kanalreaktionen'', ''kanalnachricht_reaktionen'', ''user_id'', ''{}''),' || chr(10) || '      (''markierte_kanalnachrichten'',');
    if position('kanalnachricht_reaktionen' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('kanalnachricht_reaktionen' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.kanalnachricht_sterne where user_id = ziel;)',
      E'\\1\n  delete from public.kanalnachricht_reaktionen where user_id = ziel;');
    if position('kanalnachricht_reaktionen' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('anon', 'public.kanalnachricht_reaktionen', 'select, insert, update, delete')
     or has_column_privilege('authenticated', 'public.kanalnachricht_reaktionen', 'message_id', 'update')
     or has_function_privilege('anon', 'public.kanal_nachricht_aendern(uuid,uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.kanal_nachricht_zuruecknehmen(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.chat_klingel_kanalreaktion()', 'execute') then
    raise exception 'Schema 200: Rechte zu weit';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'community_channel_messages'
              and permissive = 'PERMISSIVE' and cmd in ('UPDATE', 'DELETE', 'ALL')) then
    raise exception 'Schema 200: Nachrichten im Unterthema dürfen nur über die Funktionen geändert werden';
  end if;
end $$;
