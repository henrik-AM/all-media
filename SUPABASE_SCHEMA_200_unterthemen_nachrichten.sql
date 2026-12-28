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
-- 3. kanal_nachricht_aendern(): nur die eigene. kanal_nachricht_zuruecknehmen(): die eigene, und wer
--    die Community angelegt hat, auch fremde in ihren Unterthemen (Henrik, 27.12.2026).
--    Eine Änderungsregel auf der Tabelle gibt es weiter nicht.
-- 4. inhalt_melden(): Zurückgenommenes lässt sich nicht mehr melden (wie im Chat).
--    meldung_entscheiden(): sichert den Stand unter Sperre, sonst kam Zurückgenommenes wieder.
-- 5. Eine Sperrreihenfolge für alles, was Nachrichten samt Reaktionen löscht: Chats → Reaktionen →
--    Nachrichten → Löschauftrag. Davor Meldungen und eigene Communitys. Betrifft Community und Unterthema löschen, zuruecksetzen(), den
--    Fristlauf aus 163 und die Kontolöschung (177).
--
-- Nach 178, 184, 194, 196, 198 und 199, VOR App und Server. Mehrfach einspielbar. Wird
-- intern.datenauskunft, zuruecksetzen, inhalt_melden, meldung_entscheiden (102, 178), der Zeitplan aus 163
-- konto_loeschen_ausfuehren (177) oder intern.medien_zum_loeschen_vormerken (177, 191) neu eingespielt → 200 erneut.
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
alter table public.community_channel_messages add column if not exists reaktion_am timestamptz;
-- Wahr, wenn der Ersteller der Community eine fremde Nachricht gelöscht hat. Ohne not null: Eine Beschwerde
-- stellt Zeilen wieder her, die vor 200 gesichert wurden und die Spalte nicht kennen.
alter table public.community_channel_messages add column if not exists vom_ersteller boolean;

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

-- Jede Änderung stempelt die Nachricht (reaktion_am). Daran erkennen offene Chats auch bei alten
-- Nachrichten, dass sie neu laden müssen, ohne alle Reaktionen abzufragen; es klingelt der Auslöser
-- der Nachricht. Die Sperre reiht Reaktion und Rücknahme: Wer zu spät kommt, wird abgewiesen.
-- Fällt die Reaktion mit ihrer Nachricht, ist die Zeile schon weg und nichts zu stempeln.
create or replace function intern.kanalreaktion_vermerken()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m record;
begin
  for m in select x.id, x.deleted_at from public.community_channel_messages x
            where x.id in (select z.message_id from zeilen z) order by x.id for no key update loop
    if tg_op <> 'DELETE' and m.deleted_at is not null then
      raise exception 'Diese Nachricht wurde zurückgenommen.' using errcode = '42501';
    end if;
    update public.community_channel_messages x set reaktion_am = clock_timestamp() where x.id = m.id;
  end loop;
  return null;
end $$;
revoke execute on function intern.kanalreaktion_vermerken() from public, anon, authenticated;
drop trigger if exists reaktion_neu on public.kanalnachricht_reaktionen;
drop trigger if exists reaktion_geaendert on public.kanalnachricht_reaktionen;
drop trigger if exists reaktion_weg on public.kanalnachricht_reaktionen;
create trigger reaktion_neu after insert on public.kanalnachricht_reaktionen
  referencing new table as zeilen for each statement execute function intern.kanalreaktion_vermerken();
create trigger reaktion_geaendert after update on public.kanalnachricht_reaktionen
  referencing new table as zeilen for each statement execute function intern.kanalreaktion_vermerken();
create trigger reaktion_weg after delete on public.kanalnachricht_reaktionen
  referencing old table as zeilen for each statement execute function intern.kanalreaktion_vermerken();

-- --------------------------------------------- 2. Zurückgenommene Zeilen --

drop policy if exists "Zurückgenommen nur vom Server" on public.community_channel_messages;
create policy "Zurückgenommen nur vom Server" on public.community_channel_messages as restrictive for insert to authenticated
  with check (deleted_at is null and reaktion_am is null and vom_ersteller is null);

-- Gewinner 200, ersetzt 184: Eine zurückgenommene Nachricht darf leer sein. Gibt es solche Zeilen,
-- scheitert der CHECK-Block aus 59, 90 und 184 mit 23514: ihn dann auslassen (SUPABASE_REIHENFOLGE.md).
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
  select * into k from public.community_channel_messages x where x.id = p_nachricht and x.sender_id = ich for no key update;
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
 * geht weg, auch Reaktionen und Stimmen. Auch gesperrte Konten dürfen das (Schema 102) und wer die
 * Community verlassen hat. Die Chatdatei wird in derselben Transaktion zum Löschen vorgemerkt wie bei
 * abgelaufenen Nachrichten (Schema 187): Bricht die App danach ab, räumt der Server auf. `frist` hält
 * den Auftrag, solange die Datei noch verwendet wird oder gemeldet ist. Die Adresse kommt zurück,
 * damit die App sofort löschen kann. Zweimal ist kein Fehler.
 *
 * Fremde Nachrichten löscht nur, wer die Community angelegt hat, zu der das Unterthema der Nachricht
 * gehört. Beides liest die Funktion selbst nach. vom_ersteller hält fest, dass es nicht der Absender war.
 * Eine Meldung behält ihren Beleg, und solange sie offen ist, auch die Datei. Die Adresse einer fremden
 * Datei kommt nicht zurück: Löschen darf sie nur der Server. Wer gesperrt ist, löscht nichts Fremdes.
 */
create or replace function public.kanal_nachricht_zuruecknehmen(p_konto uuid, p_nachricht uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  k   public.community_channel_messages;
  v_pfad text;
  fremd boolean;
begin
  if ich is null or ich is distinct from p_konto or not public.konto_freigegeben() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  -- Erst die Reaktionen, dann die Nachricht: Wer eine Reaktion wechselt oder wegnimmt, hält deren Zeile
  -- und stempelt danach die Nachricht. Umgekehrt blockierten sich beide (40P01).
  perform 1 from public.kanalnachricht_reaktionen r
    where r.message_id = p_nachricht
      and exists (select 1 from public.community_channel_messages x where x.id = p_nachricht
                    and (x.sender_id = ich or exists (select 1 from public.community_channels c join public.communities m on m.id = c.community_id
                                         where c.id = x.channel_id and m.created_by = ich)))
    order by r.user_id for update of r;
  select * into k from public.community_channel_messages x where x.id = p_nachricht
                    and (x.sender_id = ich or exists (select 1 from public.community_channels c join public.communities m on m.id = c.community_id
                                         where c.id = x.channel_id and m.created_by = ich))
    for no key update;
  fremd := k.sender_id is distinct from ich;
  if k.id is null or intern.kanal_ausgeblendet(k.channel_id) or k.selbstloeschung_am <= now()
     or k.anruf_art is not null or k.ptt_sitzung or (fremd and not public.nicht_gesperrt()) then
    raise exception 'Diese Nachricht lässt sich nicht zurücknehmen.' using errcode = '42501';
  end if;
  if k.deleted_at is not null then return null; end if;
  update public.community_channel_messages x
     set deleted_at = now(), text = '', media_url = null, media_type = null, file_name = null, file_size = null,
         place_id = null, contact_user_id = null, shared_post_id = null,
         vom_ersteller = case when fremd then true end
   where x.id = k.id;
  delete from public.kanalnachricht_reaktionen r where r.message_id = k.id;
  delete from public.chat_antworten a where a.kanal_message_id = k.id;
  if public.medien_adresse_gueltig(k.media_url) then
    v_pfad := pg_catalog.substr(k.media_url, pg_catalog.length(public.medien_adresse('')) + 1);
    -- Nur Chatdateien. Ein Beitrag oder Beispielbild gehört nicht der Nachricht.
    if v_pfad like 'messages/%' then
      insert into public.medien_loeschauftraege (pfad, bunny, speicher_id, frist)
      values (v_pfad,
              exists (select 1 from public.medien_objekte m where m.pfad = v_pfad),
              (select o.id from storage.objects o where o.bucket_id = 'media' and o.name = v_pfad),
              true)
      on conflict (pfad) do nothing;
    end if;
  end if;
  return case when not fremd then k.media_url end;
end;
$$;

revoke execute on function public.kanal_nachricht_aendern(uuid, uuid, text),
  public.kanal_nachricht_zuruecknehmen(uuid, uuid) from public, anon;
grant execute on function public.kanal_nachricht_aendern(uuid, uuid, text),
  public.kanal_nachricht_zuruecknehmen(uuid, uuid) to authenticated;

-- ------------------ 4. Melden, Moderation, Auskunft und Zurücksetzen (am Anker) --
do $$
declare
  d text := pg_get_functiondef('public.inhalt_melden(text,uuid,text,text,boolean,jsonb)'::regprocedure);
  alt constant text := 'where id = p_ziel and public.kanal_sichtbar(channel_id)';
  alt2 text;
begin
  if position(alt || ' and deleted_at is null' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'inhalt_melden: Anker nicht gefunden'; end if;
    execute replace(d, alt, alt || ' and deleted_at is null');
  end if;
  -- Der Beleg wird unter Sperre gelesen. Sonst konnte die Nachricht zwischen Lesen und Speichern der
  -- Meldung gelöscht werden, und der Aufräumer holte die Datei, bevor eine Meldung sie hielt.
  foreach alt2 in array array[
    'and not intern.kanal_ausgeblendet(channel_id)',
    'and (m.selbstloeschung_am is null or m.selbstloeschung_am > now())'] loop
    d := pg_get_functiondef('public.inhalt_melden(text,uuid,text,text,boolean,jsonb)'::regprocedure);
    if position(alt2 || ' for share;' in d) = 0 then
      if position(alt2 || ';' in d) = 0 then raise exception 'inhalt_melden: Anker für die Sperre nicht gefunden'; end if;
      execute replace(d, alt2 || ';', alt2 || ' for share;');
    end if;
  end loop;
  -- Entfernen liest den Stand für das Wiederherstellen unter Sperre. Ohne sie konnte eine Rücknahme
  -- dazwischen liegen, und eine erfolgreiche Beschwerde brachte den alten Inhalt zurück. Dieselbe
  -- Lücke bei Chatnachrichten in derselben Funktion.
  d := pg_get_functiondef('public.meldung_entscheiden(uuid,text,text,text,integer,text,boolean)'::regprocedure);
  foreach alt2 in array array[
    'select to_jsonb(x) into zeile from public.community_channel_messages x where id = r.target_id',
    'select to_jsonb(x) into zeile from public.messages x where id = r.target_id and deleted_at is null'] loop
    if position(alt2 || ' for update;' in d) = 0 then
      if position(alt2 || ';' in d) = 0 then raise exception 'meldung_entscheiden: Anker nicht gefunden'; end if;
      -- Reaktionen vor der Nachricht, wie in kanal_nachricht_zuruecknehmen().
      d := replace(d, alt2 || ';', case when alt2 like '%community_channel_messages%' then
        'perform 1 from public.kanalnachricht_reaktionen z where z.message_id = r.target_id order by z.user_id for update; ' else '' end
        || alt2 || ' for update;');
      execute d;
    end if;
  end loop;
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

-- ------------------------------------------------- 5. Sperrreihenfolge --
-- Wer eine Reaktion wechselt, hält deren Zeile und stempelt danach die Nachricht. Löscht eine Kaskade
-- zuerst die Nachricht und dann ihre Reaktionen, warten beide aufeinander (40P01). Ein Auslöser auf der
-- Nachricht käme zu spät: Postgres sperrt die Zeile, bevor er läuft.
create or replace function intern.kanalnachrichten_sperren(p_nachrichten uuid[], p_konto uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.kanalnachricht_reaktionen r
    where r.message_id = any (p_nachrichten) or r.user_id = p_konto
    order by r.message_id, r.user_id for update;
  -- for update, nicht schwächer: Sonst hebt das Löschen die Sperre erst später an und wartet dann auf
  -- eine neue Reaktion, die ihrerseits auf die Nachricht wartet.
  perform 1 from public.community_channel_messages x where x.id = any (p_nachrichten) order by x.id for update;
end $$;

create or replace function intern.unterthema_sperren() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.kanalnachrichten_sperren(case when tg_table_name = 'communities'
    then array(select m.id from public.community_channel_messages m
                 join public.community_channels c on c.id = m.channel_id where c.community_id = old.id)
    else array(select m.id from public.community_channel_messages m where m.channel_id = old.id) end);
  return old;
end $$;
drop trigger if exists nachrichten_sperren on public.communities;
create trigger nachrichten_sperren before delete on public.communities
  for each row execute function intern.unterthema_sperren();
drop trigger if exists nachrichten_sperren on public.community_channels;
create trigger nachrichten_sperren before delete on public.community_channels
  for each row execute function intern.unterthema_sperren();

-- Gewinner 200, ersetzt den Text des Zeitplans aus 163. Bedingung und Takt bleiben.
create or replace function intern.nachrichtenfrist_lauf() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform intern.kanalnachrichten_sperren(array(select x.id from public.community_channel_messages x where x.selbstloeschung_am <= now()));
  delete from public.messages where selbstloeschung_am <= now();
  delete from public.community_channel_messages where selbstloeschung_am <= now();
end $$;
select cron.schedule('all-media-nachrichtenfrist', '* * * * *', 'select intern.nachrichtenfrist_lauf()');

revoke execute on function intern.kanalnachrichten_sperren(uuid[], uuid), intern.unterthema_sperren(),
  intern.nachrichtenfrist_lauf() from public, anon, authenticated;

do $$
declare
  d text := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  alt text := 'perform pg_advisory_xact_lock(hashtext(''all-media:zuruecksetzen''));';
begin
  if position('kanalnachrichten_sperren' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'zuruecksetzen: Anker für die Sperre nicht gefunden'; end if;
    execute replace(d, alt, alt || '
  -- Schema 200: Reaktionen vor Nachrichten, auch für die eigenen Communitys.
  perform intern.kanalnachrichten_sperren(array(
    select m.id from public.community_channel_messages m where m.sender_id = ziel
    union select m.id from public.community_channel_messages m
      join public.community_channels c on c.id = m.channel_id join public.communities co on co.id = c.community_id
     where co.created_by = ziel), ziel);');
  end if;
  -- Zurücknehmen und Fristlauf sperren die Nachricht und merken dann die Datei vor. Die Kontolöschung
  -- merkte zuerst vor und löschte danach die Nachricht: Auch on conflict do nothing wartet darauf.
  d := pg_get_functiondef('intern.medien_zum_loeschen_vormerken(uuid)'::regprocedure);
  alt := 'insert into public.medien_loeschauftraege (pfad, bunny, speicher_id)';
  if position('kanalnachrichten_sperren' in d) = 0 then
    if position('kontakt_bilder' in d) = 0 or position(alt in d) = 0 then raise exception 'medien_zum_loeschen_vormerken: Anker nicht gefunden (191 fehlt?)'; end if;
    execute replace(d, alt, '-- Schema 200: Chats, Reaktionen und Nachrichten vor den Löschaufträgen.
  perform 1 from public.chats c where c.created_by = ich or c.id in (select m.chat_id from public.messages m where m.sender_id = ich)
    order by c.id for no key update;
  perform intern.kanalnachrichten_sperren(array(select m.id from public.community_channel_messages m where m.sender_id = ich), ich);
  perform 1 from public.messages m where m.sender_id = ich order by m.id for update;

  ' || alt);
  end if;
  -- Community löschen sperrt erst sie, dann ihre Nachrichten. Das Konto braucht sie für created_by → null.
  d := pg_get_functiondef('intern.medien_zum_loeschen_vormerken(uuid)'::regprocedure);
  alt := 'perform intern.kanalnachrichten_sperren(array(select m.id from public.community_channel_messages m where m.sender_id = ich), ich);';
  if position('public.communities c where c.created_by = ich' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'medien_zum_loeschen_vormerken: Anker für die Communitys nicht gefunden'; end if;
    execute replace(d, alt, 'perform 1 from public.communities c where c.created_by = ich order by c.id for no key update;
  ' || alt);
  end if;
  -- Entscheiden sperrt erst die Meldung, dann den Inhalt. Darum hier die Meldungen zuerst, und zwar bevor die
  -- laufende Sperre gelesen wird: Eine gerade verhängte zählt so noch für die Rufnummer.
  d := pg_get_functiondef('public.konto_loeschen_ausfuehren(uuid)'::regprocedure);
  alt := 'select phone into nummer from public.profiles where id = ich;';
  if position('public.reports r' in d) = 0 then
    if position(alt in d) = 0 then raise exception 'konto_loeschen_ausfuehren: Anker nicht gefunden'; end if;
    execute replace(d, alt, 'perform 1 from public.reports r where ich in (r.ziel_profil, r.reported_by, r.entschieden_von) order by r.id for no key update;
  ' || alt);
  end if;
end $$;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('anon', 'public.kanalnachricht_reaktionen', 'select, insert, update, delete')
     or has_column_privilege('authenticated', 'public.kanalnachricht_reaktionen', 'message_id', 'update')
     or has_function_privilege('anon', 'public.kanal_nachricht_aendern(uuid,uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.kanal_nachricht_zuruecknehmen(uuid,uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.kanalreaktion_vermerken()', 'execute')
     or has_function_privilege('authenticated', 'intern.kanalnachrichten_sperren(uuid[],uuid)', 'execute')
     or has_function_privilege('authenticated', 'intern.nachrichtenfrist_lauf()', 'execute') then
    raise exception 'Schema 200: Rechte zu weit';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'community_channel_messages'
              and permissive = 'PERMISSIVE' and cmd in ('UPDATE', 'DELETE', 'ALL')) then
    raise exception 'Schema 200: Nachrichten im Unterthema dürfen nur über die Funktionen geändert werden';
  end if;
end $$;
