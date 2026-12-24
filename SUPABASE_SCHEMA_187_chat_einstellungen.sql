-- =====================================================================
-- Schema 187 · Chat-Einstellungen, die wirken
-- Messenger-Feedback (Dezember 2026), Kasten 4 (24.12.2026)
-- =====================================================================
--
-- 1. Stummschalten mit Ende (4.1/4.2): stumm_bis an chat_members und
--    community_members. is_muted bleibt die Spalte, die alle lesen; ein
--    Minutenjob setzt sie nach Ablauf zurück. Das Ende rechnet der Server.
-- 2. nachrichten_verborgen (4.15): „nur bei mir löschen“. Eine Regel auf
--    messages blendet die Zeile für genau dieses Konto aus — damit auch in
--    Vorschau, Suche, Sternen und beim Unterschreiben des Mediums.
-- 3. chat_leeren (4.15): zieht nur noch den eigenen Strich geleert_bis. Bis
--    hierher löschte „Chat leeren“ zusätzlich die eigenen Nachrichten, also
--    auch beim Gegenüber.
-- 4. chat_speicher (4.14): Dateien eines Chats mit Größe.
-- 5. Erweiterter Chat-Datenschutz (4.9–4.11, F5): chats.datenschutz, nur über
--    chat_datenschutz_setzen(); jede Änderung steht als Hinweis im Chat. Ein
--    Medium aus so einem Chat lässt sich nicht in einem anderen verwenden.
-- 6. chat_code_pruefen (4.7/4.8): der eigene Entsperrcode, sonst die
--    Spenden-PIN, für die Chatsperre im Browser. Schaltet keine
--    Bildschirmzeit frei und nimmt nie den Code der Eltern. Sperren geht nur
--    mit Code, sonst stünde der Chat im Browser vor einer Tür ohne Schlüssel.
-- 7. Favoriten (4.12): Werte aus contacts nach chat_members übernommen.
-- 8. Selbstlöschung (4.6): Die Datei einer abgelaufenen Nachricht wird zum
--    Löschen vorgemerkt. Vorher verschwand nur die Zeile.
--
-- Nach 186. Idempotent, ohne begin/commit.
-- 78 neu eingespielt → mitteilung_stumm() von hier; 95 → chat_spalten_schuetzen();
-- 117 → medienreferenz_pruefen(); 163/164 → nachrichtenfrist_setzen();
-- 177/180 → medien_loeschauftraege_holen()/_erledigt().
-- =====================================================================

-- ------------------------------------------------- 1: Stumm mit Ende
alter table public.chat_members      add column if not exists stumm_bis timestamptz;
alter table public.community_members add column if not exists stumm_bis timestamptz;

-- Ältere App-Stände schreiben nur is_muted. Dann gilt: ohne Ende.
create or replace function intern.stumm_bis_abgleichen()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not coalesce(new.is_muted, false)
     or (new.is_muted is distinct from old.is_muted and new.stumm_bis is not distinct from old.stumm_bis) then
    new.stumm_bis := null;
  end if;
  return new;
end $$;
revoke execute on function intern.stumm_bis_abgleichen() from public, anon, authenticated;

drop trigger if exists stumm_bis_abgleichen on public.chat_members;
create trigger stumm_bis_abgleichen before update of is_muted, stumm_bis on public.chat_members
  for each row execute function intern.stumm_bis_abgleichen();
drop trigger if exists stumm_bis_abgleichen on public.community_members;
create trigger stumm_bis_abgleichen before update of is_muted, stumm_bis on public.community_members
  for each row execute function intern.stumm_bis_abgleichen();

-- Läuft als Aufrufer: Die Regeln der beiden Tabellen entscheiden.
create or replace function public.stumm_setzen(p_art text, p_id uuid, p_dauer text)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_bis timestamptz := case p_dauer when '8h' then now() + interval '8 hours' when '1w' then now() + interval '7 days' end;
  v_an boolean := p_dauer <> 'aus';
  n integer;
begin
  if p_dauer is null or p_dauer not in ('8h', '1w', 'immer', 'aus') then
    raise exception 'Unbekannte Dauer' using errcode = '22023';
  end if;
  if p_art = 'chat' then
    update public.chat_members set is_muted = v_an, stumm_bis = v_bis where chat_id = p_id and user_id = auth.uid();
  elsif p_art = 'community' then
    update public.community_members set is_muted = v_an, stumm_bis = v_bis where community_id = p_id and user_id = auth.uid();
  else
    raise exception 'Unbekannte Art' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Du bist hier nicht Mitglied' using errcode = '42501'; end if;
  return jsonb_build_object('stumm', v_an, 'bis', v_bis);
end $$;
revoke execute on function public.stumm_setzen(text, uuid, text) from public, anon;
grant  execute on function public.stumm_setzen(text, uuid, text) to authenticated;

-- Gewinner 187, ersetzt 78: ein abgelaufenes Stumm zählt nicht mehr.
create or replace function public.mitteilung_stumm(p_an uuid, p_von uuid, p_zielart text, p_ziel uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    exists (select 1 from public.mutes m
             where m.user_id = p_an and m.muted_user_id = p_von)
    or (p_zielart = 'community' and p_ziel is not null and exists (
          select 1 from public.community_members cm
           where cm.community_id = p_ziel and cm.user_id = p_an and cm.is_muted
             and (cm.stumm_bis is null or cm.stumm_bis > now())))
    or (p_zielart = 'chat' and p_ziel is not null and exists (
          select 1 from public.chat_members ch
           where ch.chat_id = p_ziel and ch.user_id = p_an and coalesce(ch.is_muted, false)
             and (ch.stumm_bis is null or ch.stumm_bis > now())));
$$;
revoke execute on function public.mitteilung_stumm(uuid, uuid, text, uuid) from public, anon, authenticated;

create index if not exists chat_members_stumm_bis on public.chat_members (stumm_bis) where stumm_bis is not null;
create index if not exists community_members_stumm_bis on public.community_members (stumm_bis) where stumm_bis is not null;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('all-media-stumm-ablauf', '* * * * *', $cron$
  update public.chat_members set is_muted = false, stumm_bis = null where stumm_bis <= now();
  update public.community_members set is_muted = false, stumm_bis = null where stumm_bis <= now();
$cron$);

-- ------------------------------------------- 2: nur bei mir löschen
create table if not exists public.nachrichten_verborgen (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
create index if not exists nachrichten_verborgen_nachricht on public.nachrichten_verborgen (message_id);
alter table public.nachrichten_verborgen enable row level security;
revoke all on public.nachrichten_verborgen from public, anon, authenticated;
grant select on public.nachrichten_verborgen to authenticated;
drop policy if exists "Eigene verborgene lesen" on public.nachrichten_verborgen;
create policy "Eigene verborgene lesen" on public.nachrichten_verborgen for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists nur_freigegebene on public.nachrichten_verborgen;
create policy nur_freigegebene on public.nachrichten_verborgen as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));

drop policy if exists nicht_verborgen on public.messages;
create policy nicht_verborgen on public.messages as restrictive for select to authenticated
  using (not exists (select 1 from public.nachrichten_verborgen v
                      where v.message_id = messages.id and v.user_id = (select auth.uid())));

create or replace function public.nachrichten_verbergen(p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  ich uuid := auth.uid();
  n integer;
begin
  if ich is null or not public.konto_freigegeben() then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) > 500 then raise exception 'Zu viele auf einmal' using errcode = '22023'; end if;
  insert into public.nachrichten_verborgen (user_id, message_id)
    select ich, m.id from public.messages m
     where m.id = any (p_ids)
       and exists (select 1 from public.chat_members cm where cm.chat_id = m.chat_id and cm.user_id = ich)
  on conflict do nothing;
  get diagnostics n = row_count;
  delete from public.message_stars where user_id = ich and message_id = any (p_ids);
  if n > 0 then perform public.chat_klingeln('nutzer:' || ich, 'liste'); end if;
  return n;
end $$;
revoke execute on function public.nachrichten_verbergen(uuid[]) from public, anon;
grant  execute on function public.nachrichten_verbergen(uuid[]) to authenticated;

-- --------------------------------------------------- 3: Chat leeren
-- p_bis: nur bis dahin (Vorjahre). Der Strich geht nie zurück und nie in die Zukunft.
create or replace function public.chat_leeren(p_chat uuid, p_bis timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  ich uuid := auth.uid();
  strich timestamptz;
begin
  if ich is null or not public.konto_freigegeben() then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  update public.chat_members
     set geleert_bis = greatest(geleert_bis, least(coalesce(p_bis, clock_timestamp()), clock_timestamp()))
   where chat_id = p_chat and user_id = ich
  returning geleert_bis into strich;
  if strich is null then raise exception 'Du bist hier nicht Mitglied' using errcode = '42501'; end if;
  delete from public.message_stars s using public.messages m
   where s.user_id = ich and s.message_id = m.id and m.chat_id = p_chat and m.created_at <= strich;
  return strich;
end $$;
revoke execute on function public.chat_leeren(uuid, timestamptz) from public, anon;
grant  execute on function public.chat_leeren(uuid, timestamptz) to authenticated;

-- ------------------------------------------------ 4: belegter Platz
create or replace function public.chat_speicher(p_chat uuid, p_vor timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  ich uuid := auth.uid();
  strich timestamptz;
  antwort jsonb;
begin
  if ich is null or not public.konto_freigegeben() then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  select geleert_bis into strich from public.chat_members where chat_id = p_chat and user_id = ich;
  if not found then raise exception 'Du bist hier nicht Mitglied' using errcode = '42501'; end if;

  with sichtbar as (
    select m.id, m.sender_id, m.created_at, m.media_url, m.media_type, m.file_size, m.deleted_at
      from public.messages m
     where m.chat_id = p_chat
       and (strich is null or m.created_at > strich)
       and (m.selbstloeschung_am is null or m.selbstloeschung_am > now())
       and not exists (select 1 from public.nachrichten_verborgen v where v.message_id = m.id and v.user_id = ich)
  ), dateien as (
    select s.id, s.sender_id, s.created_at,
           case s.media_type when 'video' then 'videos' when 'file' then 'dokumente' when 'audio' then 'sprache' else 'fotos' end as art,
           coalesce(
             (select o.bytes::bigint from public.medien_objekte o where o.pfad = p.pfad),
             (select (o.metadata ->> 'size')::bigint from storage.objects o where o.bucket_id = 'media' and o.name = p.pfad),
             s.file_size, 0) as bytes
      from sichtbar s
      cross join lateral (select substr(s.media_url, length(public.medien_adresse('')) + 1) as pfad) p
     where s.media_url is not null and s.deleted_at is null
  )
  select jsonb_build_object(
    'nachrichten', (select count(*) from sichtbar),
    'vorher', (select count(*) from sichtbar where p_vor is not null and created_at <= p_vor),
    'summen', coalesce((select jsonb_object_agg(t.art, jsonb_build_object('bytes', t.bytes, 'anzahl', t.anzahl))
                 from (select art, sum(bytes) as bytes, count(*) as anzahl from dateien group by art) t), '{}'::jsonb),
    'dateien', coalesce((select jsonb_agg(to_jsonb(d) order by d.bytes desc, d.created_at desc)
                 from (select * from dateien order by bytes desc, created_at desc limit 500) d), '[]'::jsonb)
  ) into antwort;
  return antwort;
end $$;
revoke execute on function public.chat_speicher(uuid, timestamptz) from public, anon;
grant  execute on function public.chat_speicher(uuid, timestamptz) to authenticated;

-- ---------------------------------- 5: Erweiterter Chat-Datenschutz
alter table public.chats add column if not exists datenschutz boolean not null default false;

alter table public.messages drop constraint if exists messages_hinweis_check;
alter table public.messages add constraint messages_hinweis_check
  check (hinweis is null or hinweis in ('story_markierung', 'datenschutz_an', 'datenschutz_aus'));

-- Gewinner 187, ersetzt 95: datenschutz nur über chat_datenschutz_setzen().
create or replace function public.chat_spalten_schuetzen()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' then
    return new;                -- eigene Funktionen und Auslöser der Datenbank
  end if;
  if tg_op = 'INSERT' then
    new.anfrage_zustand := 'offen';
    new.anfrage_von := null;
    new.messenger_anfrage := 'keine';
    new.messenger_anfrage_von := null;
    new.datenschutz := false;
    new.created_at := now();
    return new;
  end if;
  -- Der eine erlaubte Wechsel von anfrage_von: chat_anfrage_setzen (kein
  -- security definer, läuft also als authenticated) legt beim zweiten
  -- Mitglied die Anfrage an — offen → wartet, von = Ersteller.
  if new.anfrage_von is distinct from old.anfrage_von
     and not (old.anfrage_zustand = 'offen' and new.anfrage_zustand = 'wartet'
              and new.anfrage_von = old.created_by) then
    raise exception 'Diese Angabe des Chats lässt sich nicht ändern' using errcode = '42501';
  end if;
  if new.is_group is distinct from old.is_group
     or new.created_by is distinct from old.created_by
     or new.bereich is distinct from old.bereich
     or new.datenschutz is distinct from old.datenschutz
     or new.created_at is distinct from old.created_at then
    raise exception 'Diese Angabe des Chats lässt sich nicht ändern' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.chat_datenschutz_setzen(p_chat uuid, p_an boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  ich uuid := auth.uid();
  c public.chats;
begin
  if ich is null or p_an is null or not public.konto_freigegeben() then raise exception 'Nicht angemeldet' using errcode = '42501'; end if;
  if not exists (select 1 from public.chat_members where chat_id = p_chat and user_id = ich) then
    raise exception 'Du bist hier nicht Mitglied' using errcode = '42501';
  end if;
  select * into c from public.chats where id = p_chat for update;
  if c.datenschutz = p_an then return p_an; end if;
  -- Der Hinweis ist eine Nachricht: dieselben Regeln wie beim Senden.
  if c.anfrage_zustand in ('wartet', 'abgelehnt') then
    raise exception 'Das geht erst, wenn die Chat-Anfrage angenommen ist' using errcode = '42501';
  end if;
  if not public.nicht_gesperrt() or not intern.darf_schreiben(p_chat, ich) then
    raise exception 'In diesem Chat kannst du das gerade nicht ändern' using errcode = '42501';
  end if;
  update public.chats set datenschutz = p_an, updated_at = now() where id = p_chat;
  insert into public.messages (chat_id, sender_id, text, hinweis)
  values (p_chat, ich,
          case when p_an then 'Erweiterter Chat-Datenschutz eingeschaltet' else 'Erweiterter Chat-Datenschutz ausgeschaltet' end,
          case when p_an then 'datenschutz_an' else 'datenschutz_aus' end);
  return p_an;
end $$;
revoke execute on function public.chat_datenschutz_setzen(uuid, boolean) from public, anon;
grant  execute on function public.chat_datenschutz_setzen(uuid, boolean) to authenticated;

-- Der Hinweis gehört beiden: Der Absender kann ihn weder ändern noch löschen.
-- Löschen still, damit „Chat leeren“ älterer App-Stände nicht abbricht.
create or replace function intern.datenschutz_hinweis_fest()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.hinweis in ('datenschutz_an', 'datenschutz_aus') then
    if tg_op = 'DELETE' then return null; end if;
    raise exception 'Dieser Hinweis lässt sich nicht ändern' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function intern.datenschutz_hinweis_fest() from public, anon, authenticated;
drop trigger if exists datenschutz_hinweis_fest on public.messages;
create trigger datenschutz_hinweis_fest before update or delete on public.messages
  for each row execute function intern.datenschutz_hinweis_fest();

-- Gewinner 187, ersetzt 117: nicht aus einem geschützten Chat in einen anderen.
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
    -- (RLS auf messages greift, die Funktion läuft als Aufrufer).
    if tg_table_name = 'messages' and s = 'media_url' then
      weiter := (to_jsonb(new) ->> 'forwarded_from')::uuid;
      if weiter is not null and exists (
           select 1 from public.messages m
            where m.media_url = adresse and m.sender_id = weiter
              and m.deleted_at is null
              and (m.chat_id = (to_jsonb(new) ->> 'chat_id')::uuid
                   or not exists (select 1 from public.chats c where c.id = m.chat_id and c.datenschutz))) then
        continue;
      end if;
    end if;

    raise exception 'Dieses Medium darfst du nicht verwenden' using errcode = '42501';
  end loop;
  return new;
end $$;

-- ------------------------------------------- 6: Code für die Chatsperre
alter table public.entsperrcode_versuche drop constraint if exists entsperrcode_versuche_art_check;
alter table public.entsperrcode_versuche add constraint entsperrcode_versuche_art_check
  check (art in ('setzen', 'entsperren', 'chat'));

-- Ohne Code: sagt nur, ob einer da ist ('kein_code' oder 'code_noetig').
create or replace function public.chat_code_pruefen(p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ich uuid := auth.uid();
  v_hash text;
  eigen boolean := true;
  stimmt boolean;
begin
  if ich is null or not public.konto_freigegeben() then
    return jsonb_build_object('ok', false, 'grund', 'nicht_angemeldet', 'meldung', 'Melde dich bitte neu an.');
  end if;
  select c.code_hash into v_hash from public.entsperrcodes c where c.user_id = ich;
  if v_hash is null then
    eigen := false;
    select s.code_hash into v_hash from public.spendencodes s where s.user_id = ich;
  end if;
  if v_hash is null then
    return jsonb_build_object('ok', false, 'grund', 'kein_code', 'meldung', 'Leg zuerst einen Entsperrcode fest.');
  end if;
  if coalesce(p_code, '') = '' then
    return jsonb_build_object('ok', false, 'grund', 'code_noetig', 'art', case when eigen then 'eigen' else 'spenden' end);
  end if;

  -- Gleichzeitige Versuche nacheinander, sonst zählt die Grenze nicht. Falsche
  -- Versuche an der Bildschirmzeit zählen mit: Es ist derselbe Code.
  perform pg_advisory_xact_lock(hashtextextended('chatcode:' || ich, 0));
  if (select count(*) from public.entsperrcode_versuche v
       where v.user_id = ich and v.art in ('chat', 'entsperren') and not v.erfolg
         and v.created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'grund', 'zu_viele_versuche',
                              'meldung', 'Zu viele falsche Versuche. Versuch es in 15 Minuten noch einmal.');
  end if;
  stimmt := extensions.crypt(case when eigen then btrim(p_code) else public.spendencode_normal(p_code) end, v_hash) = v_hash;
  insert into public.entsperrcode_versuche (user_id, art, erfolg) values (ich, 'chat', coalesce(stimmt, false));
  if not coalesce(stimmt, false) then
    return jsonb_build_object('ok', false, 'grund', 'falsch', 'meldung', 'Der Code stimmt nicht.');
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.chat_code_pruefen(text) from public, anon;
grant  execute on function public.chat_code_pruefen(text) to authenticated;

create or replace function intern.hat_chat_code(p_konto uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entsperrcodes where user_id = p_konto)
      or exists (select 1 from public.spendencodes where user_id = p_konto);
$$;
revoke execute on function intern.hat_chat_code(uuid) from public, anon, authenticated;

create or replace function intern.chatsperre_braucht_code()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_locked and not coalesce(old.is_locked, false) and not intern.hat_chat_code(new.user_id) then
    raise exception 'Leg zuerst einen Entsperrcode fest' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function intern.chatsperre_braucht_code() from public, anon, authenticated;
drop trigger if exists chatsperre_braucht_code on public.chat_members;
create trigger chatsperre_braucht_code before update of is_locked on public.chat_members
  for each row execute function intern.chatsperre_braucht_code();

-- Wer seinen Code entfernt hat und noch gesperrte Chats besitzt, legt einen neuen
-- nur nach frischer Anmeldung fest. Sonst öffnete ihn jeder am offenen Browser.
create or replace function intern.neuer_code_bei_chatsperre()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() = new.user_id and not intern.hat_chat_code(new.user_id)
     and exists (select 1 from public.chat_members m where m.user_id = new.user_id and m.is_locked)
     and not public.frisch_angemeldet() then
    raise exception 'Du hast gesperrte Chats. Melde dich neu an und leg den Code dann fest.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function intern.neuer_code_bei_chatsperre() from public, anon, authenticated;
drop trigger if exists neuer_code_bei_chatsperre on public.entsperrcodes;
create trigger neuer_code_bei_chatsperre before insert on public.entsperrcodes
  for each row execute function intern.neuer_code_bei_chatsperre();
drop trigger if exists neuer_code_bei_chatsperre on public.spendencodes;
create trigger neuer_code_bei_chatsperre before insert on public.spendencodes
  for each row execute function intern.neuer_code_bei_chatsperre();

-- Der Schalter hatte bis hierher keine Wirkung. Ohne Code bliebe so ein Chat im
-- Browser für immer zu; deshalb steht er dort wieder auf aus.
update public.chat_members m set is_locked = false
 where m.is_locked and not intern.hat_chat_code(m.user_id);

-- ------------------------------------------------- 7a: Stummliste
-- Gruppen aus der Stummliste der Einstellungen („ms:<bereich>:g:<chat>“) stehen
-- ab jetzt nur noch in chat_members. Einmaliger Umzug; der alte Eintrag geht
-- dabei weg, auch bei inzwischen verlassenen Gruppen.
with alt as (
  delete from public.user_settings s
   where s.schluessel ~ '^ms:(messenger|communities):g:'
  returning s.user_id, s.wert, split_part(s.schluessel, ':', 4) as chat
)
update public.chat_members cm set is_muted = true, stumm_bis = null
  from alt where alt.wert = 'an' and cm.user_id = alt.user_id and cm.chat_id::text = alt.chat;

-- ------------------------------------------------------ 7: Favoriten
-- Umzug, kein Abgleich: Der alte Wert geht dabei weg, sonst setzte ein zweites
-- Einspielen einen inzwischen entfernten Favoriten wieder.
with ziel as (
  select k.user_id, k.contact_id, cm.chat_id
    from public.contacts k
    join public.chat_members cm on cm.user_id = k.user_id
    join public.chats c on c.id = cm.chat_id and not coalesce(c.is_group, false) and coalesce(c.bereich, 'messenger') = 'messenger'
    join public.chat_members g on g.chat_id = cm.chat_id and g.user_id = k.contact_id
   where k.is_favorite
), gesetzt as (
  update public.chat_members cm set is_favorite = true from ziel z
   where cm.chat_id = z.chat_id and cm.user_id = z.user_id
  returning cm.user_id
)
update public.contacts k set is_favorite = false from ziel z
 where k.user_id = z.user_id and k.contact_id = z.contact_id;

-- --------------------------------------------- 8: Selbstlöschung
-- Gewinner 187, ersetzt 164: Datenschutz-Hinweise laufen nicht ab.
create or replace function intern.nachrichtenfrist_setzen()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  frist text;
  bereich text;
  kontoVorgabe boolean;
begin
  if tg_op = 'UPDATE' then
    new.selbstloeschung_am := old.selbstloeschung_am;
    return new;
  end if;

  if new.anruf_art is not null or (pg_catalog.to_jsonb(new) ->> 'ptt_sitzung') = 'true'
     or (pg_catalog.to_jsonb(new) ->> 'hinweis') like 'datenschutz%' then
    new.selbstloeschung_am := null;
    return new;
  end if;

  bereich := case when tg_table_name = 'messages'
    then pg_catalog.concat('nachrichtenFrist:', pg_catalog.to_jsonb(new) ->> 'chat_id')
    else pg_catalog.concat('kanalFrist:', pg_catalog.to_jsonb(new) ->> 'channel_id')
  end;

  kontoVorgabe := tg_table_name = 'messages' and exists (
    select 1 from public.chats c
    where c.id = (pg_catalog.to_jsonb(new) ->> 'chat_id')::uuid and c.bereich = 'messenger'
  );

  select s.wert into frist
    from public.user_settings s
   where s.user_id = new.sender_id and (s.schluessel = bereich or (kontoVorgabe and s.schluessel = 'nachrichtenFrist'))
     and s.wert in ('Aus', 'Nach 24 Stunden', 'Nach 7 Tagen', 'Nach 90 Tagen')
   order by (s.schluessel = bereich) desc
   limit 1;

  new.selbstloeschung_am := pg_catalog.now() + case frist
    when 'Nach 24 Stunden' then interval '24 hours'
    when 'Nach 7 Tagen' then interval '168 hours'
    when 'Nach 90 Tagen' then interval '2160 hours'
    else null
  end;
  return new;
end;
$$;
revoke execute on function intern.nachrichtenfrist_setzen() from public, anon, authenticated;

alter table public.medien_loeschauftraege add column if not exists frist boolean not null default false;

create or replace function intern.abgelaufenes_medium_vormerken()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_pfad text;
begin
  if old.media_url is null or old.selbstloeschung_am is null or old.selbstloeschung_am > pg_catalog.now()
     or not public.medien_adresse_gueltig(old.media_url) then
    return null;
  end if;
  v_pfad := pg_catalog.substr(old.media_url, pg_catalog.length(public.medien_adresse('')) + 1);
  -- Nur Chatdateien. Ein Beitrag oder Beispielbild gehört nicht der Nachricht.
  if v_pfad not like 'messages/%' then return null; end if;
  insert into public.medien_loeschauftraege (pfad, bunny, speicher_id, frist)
  values (v_pfad,
          exists (select 1 from public.medien_objekte m where m.pfad = v_pfad),
          (select o.id from storage.objects o where o.bucket_id = 'media' and o.name = v_pfad),
          true)
  on conflict (pfad) do nothing;
  return null;
end $$;
revoke execute on function intern.abgelaufenes_medium_vormerken() from public, anon, authenticated;
drop trigger if exists abgelaufenes_medium_vormerken on public.messages;
create trigger abgelaufenes_medium_vormerken after delete on public.messages
  for each row execute function intern.abgelaufenes_medium_vormerken();
drop trigger if exists abgelaufenes_medium_vormerken on public.community_channel_messages;
create trigger abgelaufenes_medium_vormerken after delete on public.community_channel_messages
  for each row execute function intern.abgelaufenes_medium_vormerken();

-- Gewinner 187, ersetzt 180: Fristaufträge auch bei lebendem Konto, aber nur,
-- solange nichts mehr auf die Datei zeigt (weitergeleitet, gemeldet).
create or replace function public.medien_loeschauftraege_holen(p_anzahl integer default 50)
returns table (pfad text, bunny boolean, speicher boolean, fassung integer)
language sql security definer set search_path = public, storage as $$
  with faellig as (
    select a.pfad from public.medien_loeschauftraege a
     where (a.zuletzt is null or a.zuletzt < now() - interval '2 minutes')
       -- Vorgemerkter Upload: erst, wenn er sicher zu Ende ist.
       and (a.hochladen_bis is null or a.hochladen_bis < now())
       and not (a.frist and public.bunny_medium_referenziert(a.pfad))
       and not exists (select 1 from public.reports r
                        where (intern.beleg_enthaelt(r.beleg, public.medien_adresse(a.pfad))
                               -- meldungen (177) hält alle heutigen Bilder des Beitrags. Nötig nur, wo der
                               -- Beleg sie nicht genau nennt; bei Kindesmissbrauch bleibt vorsorglich alles.
                               or (r.id = any (a.meldungen)
                                   and (r.kategorie = 'kindesmissbrauch' or not coalesce(r.beleg ? 'medien_alle', false))))
                          and (r.status = 'eingegangen' or r.kategorie = 'kindesmissbrauch'))
     order by a.versuche, a.angelegt, a.pfad
     limit least(greatest(coalesce(p_anzahl, 50), 1), 200)
     for update of a skip locked
  )
  update public.medien_loeschauftraege a set versuche = a.versuche + 1, fassung = a.fassung + 1, zuletzt = now()
    from faellig f where a.pfad = f.pfad
  returning a.pfad,
    -- Nie eine Datei, deren Zeile einem lebenden Konto gehört — außer ihre Nachricht ist abgelaufen.
    a.bunny and (a.frist or not exists (select 1 from public.medien_objekte m where m.pfad = a.pfad and m.konto_geloescht_am is null)),
    exists (select 1 from storage.objects o where o.id = a.speicher_id and o.bucket_id = 'media' and o.name = a.pfad),
    a.fassung;
$$;
revoke execute on function public.medien_loeschauftraege_holen(integer) from public, anon, authenticated;
grant  execute on function public.medien_loeschauftraege_holen(integer) to service_role;

create or replace function public.medien_loeschauftraege_erledigt(p_pfade text[], p_fassungen integer[])
returns integer language plpgsql security definer set search_path = public, storage as $$
declare
  fertig text[];
  abgelaufen text[];
begin
  with weg as (
    delete from public.medien_loeschauftraege a
     using unnest(p_pfade, p_fassungen) as f(pfad, fassung)
     where a.pfad = f.pfad and a.fassung = f.fassung
       and not exists (select 1 from storage.objects o where o.id = a.speicher_id)
    returning a.pfad, a.frist)
  select array_agg(pfad), array_agg(pfad) filter (where frist) into fertig, abgelaufen from weg;
  delete from public.medien_objekte
   where pfad = any (fertig) and (konto_geloescht_am is not null or pfad = any (coalesce(abgelaufen, '{}')));
  return coalesce(cardinality(fertig), 0);
end $$;
revoke execute on function public.medien_loeschauftraege_erledigt(text[], integer[]) from public, anon, authenticated;
grant  execute on function public.medien_loeschauftraege_erledigt(text[], integer[]) to service_role;

notify pgrst, 'reload schema';
