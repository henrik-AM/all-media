-- ===========================================================================
--  All Media — Schema 199: Chat-Anfrage ohne Schlupfloch, Zeitraum des Spendenziels
--  Paket OF Allein 22 · Stand 26.12.2026
--
--  1. Die eine Nachricht vor der Annahme gilt je Absender, Empfänger und Bereich,
--     nicht je Chat. Vorher gab es sie zurück, wenn man sie über die Schnittstelle
--     löschte oder den Chat verließ und die Person neu anschrieb, auch nach einer
--     Ablehnung. Löschen und „für alle löschen“ bleiben erlaubt.
--  2. zweierchat_fuer_anruf(): Ein Anruf legt keinen Chat an, der nur als leere
--     Anfrage beim Gegenüber stünde.
--  3. spendenstand(): Den Beginn des Zeitraums bestimmt die Datenbank, nicht der
--     Aufrufer und nicht das Gerät, das das Ziel anlegt.
--
--  4. Datenschutz Fassung 15 und Datenauskunft nennen den Vermerk aus 1 und den Verlauf der
--     Story-Markierungen aus 194.
--
--  1 schläft bis Datenschutz Fassung 15 gilt (intern.anfragevermerk_gilt()), dann übernimmt
--  intern.anfrage_bestand_uebernehmen() den Bestand, einmal.
--
--  Nach 198, VOR dem Code. Idempotent, ohne begin/commit.
--  21 neu eingespielt → Abschnitt 1 (chat_anfrage_setzen); 125 neu eingespielt → Abschnitt 1 (anfrage_erlaubt); 71/184 → Abschnitt 3 nachziehen;
--  zuruecksetzen oder intern.datenauskunft neu eingespielt → 199 erneut.
-- ===========================================================================

-- ------------------------------------------- 1. Die eine Nachricht vor Annahme --

/** Wer wem schon eine erste Nachricht geschickt hat (oder abgelehnt wurde). Weg bei Annahme. */
create table if not exists intern.anfrage_verbraucht (
  von uuid not null references public.profiles(id) on delete cascade,
  an uuid not null references public.profiles(id) on delete cascade,
  bereich text not null,
  chat_id uuid not null,
  nachricht_id uuid,
  -- Verschlüsselt gesendet, ohne lesbaren Bezug und seitdem unverändert.
  verschlossen boolean not null default false,
  -- Unlesbar gebliebene Nachricht (Schlüssel kamen nicht an): noch einmal frei, höchstens fünfmal.
  frei boolean not null default false,
  freigaben smallint not null default 0,
  primary key (von, an, bereich)
);
create index if not exists anfrage_verbraucht_an_idx on intern.anfrage_verbraucht (an);
create index if not exists anfrage_verbraucht_chat_idx on intern.anfrage_verbraucht (chat_id);
create index if not exists anfrage_verbraucht_nachricht_idx on intern.anfrage_verbraucht (nachricht_id);
alter table intern.anfrage_verbraucht enable row level security;
revoke all on intern.anfrage_verbraucht from public, anon, authenticated;

/**
 * Vermerkt wird erst, wenn die Datenschutzerklärung das sagt (Fassung 15). Bis dahin gilt
 * die Regel wie vor diesem Schema: eine Nachricht je Chat.
 */
create or replace function intern.anfragevermerk_gilt()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rechtstext_fassungen f
                  where f.dokument = 'datenschutz' and f.version >= 15 and f.gilt_ab <= now());
$$;

/** Eine Zeile, sobald der Bestand übernommen ist. Zweimal ginge nicht: Gelöschte Vermerke kämen zurück. */
create table if not exists intern.anfrage_bestand (eins boolean primary key default true check (eins), am timestamptz not null default now());
alter table intern.anfrage_bestand enable row level security;
revoke all on intern.anfrage_bestand from public, anon, authenticated;

/**
 * Laufende Anfragen mit Nachricht und abgelehnte eintragen, einmal, ab Fassung 15. Paare mit
 * angenommenem Chat bleiben draußen. Ruft das Umschalten auf, sonst der erste Auslöser unten,
 * der einen Vermerk braucht; ein zweiter wartet auf den ersten. `p_ohne`: die Nachricht, die ihn
 * gerade ausgelöst hat; über sie entscheidet der Auslöser selbst.
 */
create or replace function intern.anfrage_bestand_uebernehmen(p_ohne uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from intern.anfrage_bestand) or not intern.anfragevermerk_gilt() then return; end if;
  insert into intern.anfrage_bestand (eins) values (true) on conflict do nothing;
  if not found then return; end if;
  insert into intern.anfrage_verbraucht (von, an, bereich, chat_id, nachricht_id)
  select distinct on (c.anfrage_von, m.user_id, coalesce(c.bereich, 'messenger'))
         c.anfrage_von, m.user_id, coalesce(c.bereich, 'messenger'), c.id, n.id
    from public.chats c
    join public.chat_members m on m.chat_id = c.id and m.user_id <> c.anfrage_von
    left join lateral (select x.id from public.messages x where x.chat_id = c.id and x.sender_id = c.anfrage_von and x.hinweis is null and x.id is distinct from p_ohne
                        order by x.created_at limit 1) n on true
   where not c.is_group and (c.anfrage_zustand = 'abgelehnt' or (c.anfrage_zustand = 'wartet' and n.id is not null))
     and not exists (select 1 from public.chats o join public.chat_members x on x.chat_id = o.id and x.user_id = c.anfrage_von
                       join public.chat_members y on y.chat_id = o.id and y.user_id = m.user_id
                      where not o.is_group and o.anfrage_zustand = 'angenommen' and coalesce(o.bereich, 'messenger') = coalesce(c.bereich, 'messenger'))
   order by c.anfrage_von, m.user_id, coalesce(c.bereich, 'messenger'), c.created_at
  on conflict do nothing;
end;
$$;

/** Nur für das eigene Konto; sonst verriete die Antwort fremde Anfragen. */
create or replace function intern.anfrage_ist_verbraucht(p_von uuid, p_an uuid, p_bereich text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return p_von is not distinct from auth.uid()
     and exists (select 1 from intern.anfrage_verbraucht v
                  where v.von = p_von and v.an = p_an and v.bereich = coalesce(p_bereich, 'messenger') and not v.frei);
end;
$$;

-- Wie Schema 125, dazu der Merker: Oberfläche und Datenbank sagen dasselbe.
create or replace function public.anfrage_erlaubt(ziel_chat uuid, absender uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  zustand text;
  von uuid;
  wo text;
begin
  if absender is distinct from auth.uid() or not public.is_chat_member(ziel_chat) then
    return false;
  end if;

  select anfrage_zustand, anfrage_von, bereich into zustand, von, wo
    from public.chats where id = ziel_chat;

  if zustand is null then
    return false;              -- Chat nicht gefunden: im Zweifel nein.
  end if;

  -- Die angeschriebene Person darf immer. Ihre Antwort IST die Annahme.
  if von is null or von <> absender then
    return true;
  end if;

  if zustand = 'wartet' then
    -- Genau eine. Die zweite erst nach der Annahme. Hat das Gegenüber den Chat verlassen: keine.
    return exists (
      select 1 from public.chat_members m where m.chat_id = ziel_chat and m.user_id <> absender
    ) and not exists (
      select 1 from public.messages
       where chat_id = ziel_chat and sender_id = absender
    ) and not exists (
      select 1 from public.chat_members m
       where m.chat_id = ziel_chat and m.user_id <> absender
         and intern.anfrage_ist_verbraucht(absender, m.user_id, wo)
    );
  end if;

  -- Abgelehnt heißt abgelehnt.
  if zustand = 'abgelehnt' then
    return false;
  end if;

  return true;
end;
$$;

/**
 * Nach dem Speichern der ersten Nachricht. Der Primärschlüssel lässt auch bei zwei
 * Chats mit derselben Person und zwei Geräten zugleich nur eine durch.
 */
create or replace function intern.erste_nachricht_merken()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.chats;
  gegenueber uuid;
  zu boolean := coalesce(new.krypto, 0) > 0 and coalesce(new.shared_post_id, new.contact_user_id, new.reply_to_story) is null
    and new.place_id is null and new.media_url is null and new.media_type is null and new.file_name is null;
begin
  if new.hinweis is not null or auth.uid() is distinct from new.sender_id then return null; end if;
  select * into c from public.chats x where x.id = new.chat_id;
  if c.anfrage_zustand = 'wartet' and c.anfrage_von = new.sender_id then
    -- Gegenstück: p3-umschalten.sql. Entweder sieht diese Nachricht schon Fassung 15, oder das Umschalten wartet
    -- auf sie und nimmt sie mit in den Bestand. Ohne das fiele eine gleichzeitige durch beides.
    perform pg_advisory_xact_lock_shared(hashtextextended('all-media-anfragevermerk', 0));
  end if;
  if c.anfrage_zustand is distinct from 'wartet' or c.anfrage_von is distinct from new.sender_id then return null; end if;
  select m.user_id into gegenueber from public.chat_members m where m.chat_id = new.chat_id and m.user_id <> new.sender_id limit 1;
  if gegenueber is null then
    raise exception 'Warte, bis die Anfrage angenommen wurde.' using errcode = '42501';
  end if;
  if not intern.anfragevermerk_gilt() then return null; end if;
  perform intern.anfrage_bestand_uebernehmen(new.id);
  insert into intern.anfrage_verbraucht as v (von, an, bereich, chat_id, nachricht_id, verschlossen)
  values (new.sender_id, gegenueber, coalesce(c.bereich, 'messenger'), new.chat_id, new.id, zu)
  on conflict (von, an, bereich) do update
    set frei = false, chat_id = excluded.chat_id, nachricht_id = excluded.nachricht_id, verschlossen = excluded.verschlossen
    where v.frei;
  if not found then
    raise exception 'Warte, bis die Anfrage angenommen wurde.' using errcode = '42501';
  end if;
  return null;
end;
$$;
drop trigger if exists erste_nachricht_merken on public.messages;
create trigger erste_nachricht_merken after insert on public.messages
  for each row execute function intern.erste_nachricht_merken();

/**
 * App und Website nehmen eine verschlüsselte Nachricht selbst zurück, wenn die
 * Schlüssel nicht ankamen. Die hat niemand gelesen, sie zählt nicht. Alles mit
 * lesbarem Inhalt (Beitrag, Kontakt, Ort, Story) zählt, ebenso alles, was
 * nachträglich geändert wurde: Dazwischen könnte es lesbar gewesen sein.
 */
create or replace function intern.erste_nachricht_unlesbar()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    update intern.anfrage_verbraucht v set verschlossen = false where v.nachricht_id = new.id and v.verschlossen;
    return new;
  end if;
  if auth.uid() = old.sender_id and not exists (select 1 from public.message_keys k where k.message_id = old.id) then
    -- Hat das Gegenüber den Chat verlassen, ist das wie eine Ablehnung: nichts mehr frei. Die
    -- Zeilensperre wartet auf ein gleichzeitiges Verlassen; kommt es danach, siehe anfrage_verlassen.
    perform 1 from public.chat_members m where m.chat_id = old.chat_id and m.user_id <> old.sender_id for key share;
    if found then
      update intern.anfrage_verbraucht v set frei = true, freigaben = v.freigaben + 1
       where v.nachricht_id = old.id and v.von = old.sender_id and v.verschlossen and not v.frei and v.freigaben < 5
         and exists (select 1 from public.chat_members m where m.chat_id = v.chat_id and m.user_id = v.an);
    end if;
  end if;
  return old;
end;
$$;

/** Verlässt das Gegenüber den wartenden Chat, gilt eine schon erteilte Freigabe nicht mehr. */
create or replace function intern.anfrage_verlassen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update intern.anfrage_verbraucht v set frei = false, verschlossen = false
   where v.chat_id = old.chat_id and v.an = old.user_id and (v.frei or v.verschlossen);
  return null;
end;
$$;
drop trigger if exists anfrage_verlassen on public.chat_members;
create trigger anfrage_verlassen after delete on public.chat_members
  for each row when (current_user = 'authenticated') execute function intern.anfrage_verlassen();
drop trigger if exists erste_nachricht_unlesbar on public.messages;
create trigger erste_nachricht_unlesbar before delete on public.messages
  for each row execute function intern.erste_nachricht_unlesbar();
drop trigger if exists erste_nachricht_geaendert on public.messages;
create trigger erste_nachricht_geaendert before update of text, krypto on public.messages
  for each row execute function intern.erste_nachricht_unlesbar();

/** Angenommen: für beide Richtungen wieder offen. Abgelehnt: auch über einen neuen Chat zu. */
create or replace function intern.anfrage_entschieden()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.anfrage_zustand = 'angenommen' then
    delete from intern.anfrage_verbraucht v
     using public.chat_members m
     where m.chat_id = new.id and m.user_id <> new.anfrage_von and v.bereich = coalesce(new.bereich, 'messenger')
       and ((v.von = new.anfrage_von and v.an = m.user_id) or (v.von = m.user_id and v.an = new.anfrage_von));
  elsif new.anfrage_zustand = 'abgelehnt' and new.anfrage_von is not null then
    -- Wie in erste_nachricht_merken(): nicht zwischen Umschalten und Bestand fallen.
    perform pg_advisory_xact_lock_shared(hashtextextended('all-media-anfragevermerk', 0));
    if not intern.anfragevermerk_gilt() then return null; end if;
    insert into intern.anfrage_verbraucht as v (von, an, bereich, chat_id)
    select new.anfrage_von, m.user_id, coalesce(new.bereich, 'messenger'), new.id
      from public.chat_members m where m.chat_id = new.id and m.user_id <> new.anfrage_von
    on conflict (von, an, bereich) do update set frei = false, verschlossen = false, nachricht_id = null;
  end if;
  return null;
end;
$$;
drop trigger if exists anfrage_entschieden on public.chats;
create trigger anfrage_entschieden after update of anfrage_zustand on public.chats
  for each row when (new.anfrage_zustand is distinct from old.anfrage_zustand)
  execute function intern.anfrage_entschieden();

/**
 * Verlassen und neu anschreiben: Es entsteht gar kein zweiter Chat, das Gegenüber
 * bekommt keine zweite Anfrage. Nur für Nutzer (WHEN am Auslöser): Legt die
 * Datenbank selbst eine Anfrage an (Story-Markierung), bleibt das erlaubt, die
 * nächste Nachricht darin hält erste_nachricht_merken auf.
 */
create or replace function intern.anfrage_nicht_doppelt()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform intern.anfrage_bestand_uebernehmen();
  if exists (
       select 1 from public.chat_members m
        where m.chat_id = new.id and m.user_id <> new.anfrage_von
          and intern.anfrage_ist_verbraucht(new.anfrage_von, m.user_id, new.bereich)) then
    raise exception 'Warte, bis die Anfrage angenommen wurde.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists anfrage_nicht_doppelt on public.chats;
create trigger anfrage_nicht_doppelt before update of anfrage_zustand on public.chats
  for each row when (old.anfrage_zustand = 'offen' and new.anfrage_zustand = 'wartet' and current_user = 'authenticated')
  execute function intern.anfrage_nicht_doppelt();

/**
 * Ein Einzelchat nimmt sein Gegenüber nur auf, solange er frisch und leer ist. Eine
 * Stelle für alle Umwege: allein vorschreiben (auch „bei mir gelöscht“ oder geleert) und
 * dann eintragen, nach dem Verlassen wieder eintragen, in einem angenommenen Chat das
 * Gegenüber austauschen (es entstünde keine Anfrage, und der alte Verlauf wäre lesbar).
 * Mit den Rechten des Eigentümers, sonst blendet die Leseregel Nachrichten aus. FOR
 * UPDATE wartet auf Nachrichten, die gerade gespeichert werden (deren Fremdschlüssel
 * hält die Chatzeile). Nur für Nutzer; App und Website tragen beide in einem Zug ein.
 */
create or replace function intern.einzelchat_frisch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.chats;
begin
  -- Wer mit dem Chat nichts zu tun hat, bekommt die Antwort der Zugriffsregel und erfährt hier nichts.
  if not exists (select 1 from public.chats x where x.id = new.chat_id and not x.is_group
                  and (x.created_by = auth.uid()
                       or exists (select 1 from public.chat_members m where m.chat_id = x.id and m.user_id = auth.uid()))) then
    return new;
  end if;
  select * into c from public.chats x where x.id = new.chat_id for update;
  if exists (select 1 from public.chat_members m where m.chat_id = new.chat_id and m.user_id <> new.user_id)
     or new.user_id is distinct from auth.uid() then
    if c.anfrage_zustand is distinct from 'offen' or exists (select 1 from public.messages n where n.chat_id = new.chat_id) then
      raise exception 'Warte, bis die Anfrage angenommen wurde.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists einzelchat_frisch on public.chat_members;
create trigger einzelchat_frisch before insert on public.chat_members
  for each row when (current_user = 'authenticated') execute function intern.einzelchat_frisch();

/**
 * Wie Schema 21, nur zählt jetzt das Gegenüber und nicht, wer zuletzt eingetragen
 * wurde: Trug man es zuerst und sich selbst danach ein, entstand keine Anfrage und
 * man konnte beliebig viel schreiben. Ohne security definer, siehe Schema 21:
 * Baut die Datenbank selbst Chats auf, entstehen keine Anfragen.
 */
create or replace function public.chat_anfrage_setzen()
returns trigger language plpgsql as $$
declare
  der_chat public.chats%rowtype;
  gegenueber uuid;
begin
  if current_user <> 'authenticated' then return new; end if;
  select * into der_chat from public.chats where id = new.chat_id;
  if der_chat.id is null or der_chat.is_group or der_chat.created_by is null then return new; end if;
  -- Erst wenn beide drin sind. Vorher ist noch niemand angeschrieben.
  if (select count(*) from public.chat_members where chat_id = new.chat_id) <> 2 then return new; end if;
  select user_id into gegenueber from public.chat_members where chat_id = new.chat_id and user_id <> der_chat.created_by limit 1;
  -- Führt die angeschriebene Person den Absender schon als Kontakt, ist das kein „neues Profil“ mehr.
  if gegenueber is null or public.fuehrt_als_kontakt(gegenueber, der_chat.created_by) then return new; end if;
  update public.chats
     set anfrage_zustand = 'wartet', anfrage_von = der_chat.created_by
   where id = new.chat_id and anfrage_zustand = 'offen';
  return new;
end;
$$;

/**
 * Räumt die Datenbank selbst auf (Zurücksetzen der Testkonten, Verwaltung), geht der
 * Merker mit. Verlässt oder löscht ein Nutzer den Chat, bleibt er. Beim Löschen des
 * Chats laufen die Mitgliedszeilen mit den Rechten des Eigentümers mit, darum zählt
 * dort nur, wenn es den Chat noch gibt.
 */
create or replace function intern.anfrage_merker_aufraeumen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'chats' then
    delete from intern.anfrage_verbraucht v where v.chat_id = old.id;
  elsif exists (select 1 from public.chats c where c.id = old.chat_id) then
    delete from intern.anfrage_verbraucht v where v.chat_id = old.chat_id and old.user_id in (v.von, v.an);
  end if;
  return null;
end;
$$;
drop trigger if exists anfrage_merker_aufraeumen on public.chats;
create trigger anfrage_merker_aufraeumen after delete on public.chats
  for each row when (current_user <> 'authenticated') execute function intern.anfrage_merker_aufraeumen();
drop trigger if exists anfrage_merker_aufraeumen on public.chat_members;
create trigger anfrage_merker_aufraeumen after delete on public.chat_members
  for each row when (current_user <> 'authenticated') execute function intern.anfrage_merker_aufraeumen();

-- Zurücksetzen der Testkonten: auch Merker, deren Chat es nicht mehr gibt.
do $$
declare
  d text := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
begin
  if position('anfrage_verbraucht' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.location_requests)', E'\n  delete from intern.anfrage_verbraucht where ziel in (von, an);\\1');
    if position('anfrage_verbraucht' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
  -- Datenauskunft: nur die eigenen Anfragen; wer mich angeschrieben hat, sind deren Daten.
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('anfrage_verbraucht' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'', (select count(*)',
      '''gesendete_chat_anfragen'', coalesce((select jsonb_agg(jsonb_build_object(''an'', v.an, ''bereich'', v.bereich, ''chat_id'', v.chat_id))'
      || chr(10) || '        from intern.anfrage_verbraucht v where v.von = ich), ''[]''::jsonb),' || chr(10)
      || '      ''telefonbuch_abgleich_anzahl'', (select count(*)');
    d := replace(d, 'return jsonb_build_object(''json_bytes'', bytes);',
      'bytes := bytes + 160 * (select count(*) from intern.anfrage_verbraucht v where v.von = ich);' || chr(10)
      || '    return jsonb_build_object(''json_bytes'', bytes);');
    if (length(d) - length(replace(d, 'intern.anfrage_verbraucht', ''))) / length('intern.anfrage_verbraucht') <> 2 then
      raise exception 'datenauskunft: Anker nicht gefunden';
    end if;
    execute d;
  end if;

  -- Ebenso der Verlauf der Story-Markierungen (Schema 194): nur, was mich betrifft.
  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('story_markierung_verlauf' in d) = 0 then
    d := replace(d, '''telefonbuch_abgleich_anzahl'', (select count(*)',
      -- Die Kennung einer fremden Story nur, solange ich sie auch sehen darf.
      '''story_markierungen_gemerkt'', coalesce((select jsonb_agg(jsonb_build_object(''story_id'', (select s.id from public.stories s'
      || chr(10) || '          where s.id = v.story_id and s.expires_at > now() and intern.ist_story_markiert(s.id, ich) and intern.sichtbar_fuer(s.user_id, ''story'', ich)),'
      || chr(10) || '          ''selbst_entfernt'', v.selbst_entfernt))'
      || chr(10) || '        from intern.story_markierung_verlauf v where v.user_id = ich), ''[]''::jsonb),' || chr(10)
      || '      ''telefonbuch_abgleich_anzahl'', (select count(*)');
    d := replace(d, 'return jsonb_build_object(''json_bytes'', bytes);',
      'bytes := bytes + 120 * (select count(*) from intern.story_markierung_verlauf v where v.user_id = ich);' || chr(10)
      || '    return jsonb_build_object(''json_bytes'', bytes);');
    if (length(d) - length(replace(d, 'intern.story_markierung_verlauf', ''))) / length('intern.story_markierung_verlauf') <> 2 then
      raise exception 'datenauskunft: Anker für Story-Markierungen nicht gefunden';
    end if;
    execute d;
  end if;
end $$;

-- ------------------------------------------------------ 2. Anruf ohne Chat --

/**
 * Der Chat für einen Anruf. Entstünde dabei eine Anfrage, bricht der Aufruf ab und
 * nimmt Chat, Anfrage und Mitteilung wieder mit. Mit den Rechten des Aufrufers:
 * es gelten dieselben Regeln wie bei zweierchat_anlegen().
 */
create or replace function public.zweierchat_fuer_anruf(p_ziel uuid, p_bereich text default 'messenger', p_name text default null)
returns uuid language plpgsql set search_path = public as $$
declare
  der_chat uuid := public.zweierchat_anlegen(p_ziel, p_bereich, p_name);
begin
  if exists (select 1 from public.chats c where c.id = der_chat
              and c.anfrage_von = auth.uid() and c.anfrage_zustand in ('wartet', 'abgelehnt')) then
    raise exception 'Schreib zuerst eine Nachricht' using errcode = '42501';
  end if;
  return der_chat;
end;
$$;

-- --------------------------------------------- 3. Zeitraum des Spendenziels --

/** Der Beginn des Ziels aus profiles.spende (JSON-Text); null, wenn dort keiner steht. */
create or replace function intern.spende_seit(p_spende text)
returns timestamptz language plpgsql stable set search_path = '' as $$
begin
  return nullif(p_spende::jsonb ->> 'seit', '')::timestamptz;
exception when others then
  return null;
end;
$$;

/**
 * Den Beginn setzt die Datenbank: bei jedem neuen oder geänderten Ziel jetzt.
 * Kommt das gespeicherte unverändert zurück, bleibt der alte. Ein mitgeschickter zählt nicht, sonst liefen alte Spenden in ein
 * neues Ziel. Mit den Rechten des Aufrufers, damit der Testbestand unberührt bleibt.
 */
create or replace function intern.spende_beginn_setzen()
returns trigger language plpgsql set search_path = '' as $$
declare
  neu jsonb;
  alt jsonb;
begin
  if current_user <> 'authenticated' or coalesce(new.spende, '') = '' then return new; end if;
  begin
    neu := new.spende::jsonb;
  exception when others then
    neu := null;
  end;
  if neu is null or jsonb_typeof(neu) <> 'object' then
    raise exception 'Das Spendenziel ist ungültig.' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    begin
      alt := old.spende::jsonb;
    exception when others then
      alt := null;
    end;
    if jsonb_typeof(alt) = 'object' and alt = neu then
      new.spende := old.spende;
      return new;
    end if;
  end if;
  new.spende := (neu || jsonb_build_object('seit', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))::text;
  return new;
end;
$$;
drop trigger if exists spende_beginn_setzen on public.profiles;
create trigger spende_beginn_setzen before insert or update of spende on public.profiles
  for each row execute function intern.spende_beginn_setzen();

-- Wie Schema 184. p_seit bleibt nur, weil ältere App-Fassungen es mitschicken; es wirkt nicht mehr.
create or replace function public.spendenstand(p_empfaenger uuid, p_seit timestamptz default null)
returns table (summe_cent bigint, spender integer)
language sql
stable
security definer
set search_path = public
as $$
  with ziel as (
    select intern.spende_seit(p.spende) as seit from public.profiles p
     where p.id = p_empfaenger and p.spende is not null and p.spende <> ''
  )
  select coalesce(sum(d.betrag_cent), 0)::bigint,
         count(distinct d.sender_id)::integer
    from public.donations d
    join ziel on ziel.seit is null or d.created_at >= ziel.seit
   where d.empfaenger_id = p_empfaenger
  having auth.uid() is not null
     and public.konto_freigegeben()
     and public.profil_inhalt_sichtbar(p_empfaenger)
     and not public.blockiert_in(auth.uid(), p_empfaenger, 'videos');
$$;

-- ------------------------------------------ 4. Rechtstexte: Datenschutz Fassung 15 --
-- gilt_ab vor dem Einspielen auf den Live-Tag setzen. Die Prüfsumme enthält den Text der
-- Fassungen davor (14 aus 198): Ändert sich dort etwas, hier neu berechnen (test:recht nennt sie).

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 15, 'cb3a5b80f7631ebe', 'kenntnis', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select distinct e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from (values ('datenschutz', 14, 15)) as v(dokument, alt, neu)
  join public.einwilligungen e on e.dokument = v.dokument and e.version = v.alt and e.art in ('zustimmung', 'kenntnis')
  join public.rechtstext_fassungen f on f.dokument = v.dokument and f.version = v.neu
 where public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = v.dokument and x.version = v.neu);

-- ----------------------------------------------------------------- Rechte --

revoke execute on function intern.anfragevermerk_gilt(), intern.einzelchat_frisch(), intern.anfrage_verlassen(), intern.erste_nachricht_merken(), intern.erste_nachricht_unlesbar(), intern.anfrage_entschieden(),
  intern.anfrage_nicht_doppelt(), intern.anfrage_merker_aufraeumen(), intern.spende_beginn_setzen(), intern.spende_seit(text)
  from public, anon, authenticated;
revoke execute on function intern.anfrage_ist_verbraucht(uuid, uuid, text), intern.anfrage_bestand_uebernehmen(uuid) from public, anon;
-- Der Auslöser anfrage_nicht_doppelt läuft mit den Rechten des Aufrufers.
grant execute on function intern.anfrage_bestand_uebernehmen(uuid) to authenticated;
grant execute on function intern.anfrage_ist_verbraucht(uuid, uuid, text) to authenticated;
revoke execute on function public.anfrage_erlaubt(uuid, uuid), public.zweierchat_fuer_anruf(uuid, text, text),
  public.spendenstand(uuid, timestamptz) from public, anon;
grant execute on function public.anfrage_erlaubt(uuid, uuid), public.zweierchat_fuer_anruf(uuid, text, text),
  public.spendenstand(uuid, timestamptz) to authenticated;

-- Gilt Fassung 15 schon (erneutes Einspielen, lokale Kopie), gleich übernehmen; sonst macht das hier nichts.
do $$ begin perform intern.anfrage_bestand_uebernehmen(); end $$;
