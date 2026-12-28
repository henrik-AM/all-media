-- ===========================================================================
--  SUPABASE_SCHEMA_193_jugendschutz_hilfe.sql — Paket OF Allein 17
--  25.12.2026 · Quelle: Kästen RS 4 und RS 5 (Auftrag 21.10.2026)
-- ===========================================================================
--
--  1. WORTFILTER. Bis hierher prüfte nur die Oberfläche, und nur Kommentare:
--     Ein direkter Aufruf ging vorbei, Beiträge und Namen wurden nie geprüft.
--     Jetzt gilt eine Regel in der Datenbank — intern.wortfilter() —, die
--     Auslöser setzen sie durch, wortfilter_pruefen() fragt sie vorab.
--       - Kommentare (auch im Livestream): jedes Wort der Liste, wie bisher.
--       - Beiträge und Namen: ab „mittel“. „Der Idiot“ ist auch ein Buchtitel.
--       - Geprüft wird nur Neues oder Geändertes. Alte Zeilen bleiben, wie
--         sie sind, und sperren keine anderen Änderungen.
--       - Es wird nichts gespeichert, gezählt oder gemeldet.
--     CHATS WERDEN NICHT GEPRÜFT — weder messages noch Unterthemen. Auf diese
--     Tabellen gehört dieser Auslöser nicht.
--     Suizid und Selbstverletzung stehen NICHT in der Liste: Dort gibt es
--     Hilfe statt einer Sperre, erkannt nur auf dem Gerät (gemeinsam/hilfe.js).
--     In der Liste steht nur die Aufforderung an andere („bring dich um“).
--
--  2. ALTERSGRENZE QUÉBEC: 14 statt 13. Eine Zeile je Ortsvorwahl, damit
--     altersgrenze_fuer() (längste Vorwahl gewinnt) unverändert bleibt.
--       - Loi P-39.1, Art. 4.1, laut Commission d'accès à l'information:
--         https://www.cai.gouv.qc.ca/protection-renseignements-personnels/information-entreprises-privees/consentement-personnes-entreprises
--       - Ortsvorwahlen: https://reports.nanpa.com/public/npa_report.csv
--         (Stand 25.12.2026; 273 ist zugeteilt, aber noch nicht in Betrieb)
--     Bestehende Konten mit Geburtsdatum behalten ihre gespeicherte Grenze (konto_alter).
--     Wer sein Datum erst jetzt nachträgt oder berichtigt, bekommt die heutige: Vorher
--     stand kein Alter fest, und eine alte Grenze hieße, ein Kind ohne Eltern freizugeben.
--     Gleiche Tabelle: gemeinsam/alter.js.
--
--  3. EINLADUNG ERST ANSEHEN: einladung_ansehen() zeigt, wohin ein Link führt,
--     ohne etwas einzutragen. Mitglied macht weiter nur einladung_annehmen(),
--     jetzt mit derselben Prüfung (intern.einladung_pruefen).
--
--  RECHTSTEXTE: Datenschutz Fassung 11, Nutzungsbedingungen Fassung 2 (beschreiben den
--  Wortfilter). Neue Nutzungsbedingungen heißt: jedes Konto stimmt neu zu.
--
--  ERSETZT: einladung_annehmen (99). AM ANKER ERGÄNZT: handle_frei,
--  handle_aendern, handle_new_user, intern.handle_ersatz (173).
--  52 neu eingespielt löscht die Québec-Zeilen → 193 nachziehen.
--  Keine neue Tabelle. Vor App und Server ausliefern.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1. Wortfilter
-- ---------------------------------------------------------------------------

alter table public.filter_words add column if not exists teilwort boolean not null default false;
comment on column public.filter_words.teilwort is
  'true: gilt auch mitten im Wort (mega-arschloch, deinhurensohn). Nur für Wörter, die in keinem harmlosen Wort stecken.';

insert into public.filter_words (wort, schwere, teilwort) values
  ('hurensohn',    'schwer', true),
  ('hurensöhne',   'schwer', true),
  ('hurensoehne',  'schwer', true),
  ('arschloch',    'mittel', true),
  ('arschlöcher',  'mittel', true),
  ('arschloecher', 'mittel', true),
  ('vollidiot',    'mittel', true),
  ('missgeburt',   'schwer', true),
  ('schwuchtel',   'schwer', true),
  ('idioten',      'mild',   false),
  ('wichser',      'schwer', false),
  ('wichsern',     'schwer', false),
  ('spast',        'schwer', false),
  ('spasten',      'schwer', false),
  ('spasti',       'schwer', false),
  ('spastis',      'schwer', false),
  ('fotze',        'schwer', false),
  ('fotzen',       'schwer', false),
  ('nigger',       'schwer', false),
  ('schlampe',     'mittel', false),
  ('schlampen',    'mittel', false),
  ('nutte',        'mittel', false),
  ('nutten',       'mittel', false),
  ('fick dich',    'mittel', false),
  ('bring dich um','schwer', false),
  ('töte dich',    'schwer', false),
  ('kys',          'schwer', false)
on conflict (wort) do update set schwere = excluded.schwere, teilwort = excluded.teilwort;

-- Das gefundene Wort oder null. Buchstaben nur a–z, ß und à–ÿ: Ziffern, Punkt
-- und Unterstrich trennen Wörter („wichser_99“), „Spastik“ bleibt frei.
-- Über 20.000 Zeichen wird nicht gesucht (10 Mio. brauchten 8,6 s), sondern
-- „zu langer Text“ geantwortet: abgelehnt statt abgeschnitten.
-- Bis Fassung 2 der Nutzungsbedingungen gilt, findet er nichts: Fassung 1 schließt den Filter aus.
-- Das trifft Auslöser und direkte Aufrufe (Registrierung, Namenswechsel) zugleich.
create or replace function intern.wortfilter_gilt() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rechtstext_fassungen f
                  where f.dokument = 'nutzungsbedingungen' and f.version >= 2 and f.gilt_ab <= now());
$$;
revoke execute on function intern.wortfilter_gilt() from public, anon, authenticated;

create or replace function intern.wortfilter(p_text text, p_wo text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when not intern.wortfilter_gilt() then null when length(p_text) > 20000 then 'zu langer Text' else (
  with t as (
    -- Unsichtbare Zeichen vorher weg, lose Striche und Akzente nach dem Zusammensetzen („h̶u̶r̶…“).
    select lower(regexp_replace(normalize(regexp_replace(coalesce(p_text, ''),
             U&'[\00AD\034F\061C\180B-\180F\200B-\200F\202A-\202E\2060-\206F\FE00-\FE0F\FEFF]', '', 'g'), NFKC),
             U&'[\0300-\036F]', '', 'g')) as klein
  ), w as (
    select f.wort, f.teilwort,
           replace(regexp_replace(lower(f.wort), '([]*+?^${}()|\\.[])', '\\\1', 'g'), ' ', '[^a-zßà-öø-ÿ]+')
             -- „Ich bring dich um 8 Uhr nach Hause“ ist keine Drohung.
             || case when f.wort = 'bring dich um'
                     then '(?!\s+((punkt|halb|viertel|dreiviertel|viertel (vor|nach)|kurz (vor|nach))\s+)?([0-9]{1,2}([:.][0-9]{2})?|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|mitternacht)(?![a-zà-öø-ÿ0-9]))'
                     else '' end as muster
      from public.filter_words f
     where p_wo = 'kommentar' or f.schwere <> 'mild'
  )
  select w.wort
    from w, t
   where t.klein <> ''
     and t.klein ~ (case when w.teilwort then w.muster
                         else '(^|[^a-zßà-öø-ÿ])' || w.muster || '([^a-zßà-öø-ÿ]|$)' end)
   order by length(w.wort) desc
   limit 1) end;
$$;

revoke execute on function intern.wortfilter(text, text) from public, anon, authenticated;

-- Vorabfrage für die Oberfläche: bevor eine Datei hochgeladen wird.
-- Nur für Kommentare, Beiträge und Namen — nie mit Chattext aufrufen.
create or replace function public.wortfilter_pruefen(p_text text, p_wo text)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Dafür musst du angemeldet sein' using errcode = '42501';
  end if;
  if p_wo is null or p_wo not in ('kommentar', 'beitrag', 'name') then
    raise exception 'Unbekannte Stelle' using errcode = '22023';
  end if;
  if length(p_text) > 20000 then
    raise exception 'Der Text ist zu lang (höchstens 20.000 Zeichen).' using errcode = '22001', hint = 'textlaenge';
  end if;
  return intern.wortfilter(p_text, p_wo);
end $$;

revoke execute on function public.wortfilter_pruefen(text, text) from public, anon;
grant execute on function public.wortfilter_pruefen(text, text) to authenticated;

-- Auslöser: tg_argv[0] = Stelle, danach die geprüften Spalten.
create or replace function intern.wortfilter_ausloeser()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  spalte text;
  neu    jsonb := to_jsonb(new);
  alt    jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  wort   text;
begin
  -- Ohne Anmeldung schreiben nur Registrierung (handle_new_user prüft selbst)
  -- und Wartung.
  -- Aufgehobene Moderation stellt den alten Text wieder her (beschwerde_entscheiden setzt den Schalter).
  if auth.uid() is null or coalesce(current_setting('allmedia.wiederherstellen', true), '') = 'an' then
    return new;
  end if;
  foreach spalte in array tg_argv[1:] loop
    if (neu ->> spalte) is distinct from (alt ->> spalte) then
      wort := intern.wortfilter(neu ->> spalte, tg_argv[0]);
      if wort = 'zu langer Text' then
        raise exception 'Der Text ist zu lang (höchstens 20.000 Zeichen).' using errcode = '22001', hint = 'textlaenge';
      elsif wort is not null then
        raise exception '„%“ geht hier nicht. Formuliere es bitte anders.', wort
          using errcode = 'P0001', hint = 'wortfilter';
      end if;
    end if;
  end loop;
  return new;
end $$;

revoke execute on function intern.wortfilter_ausloeser() from public, anon, authenticated;

drop trigger if exists wortfilter on public.comments;
create trigger wortfilter before insert or update of text on public.comments
  for each row execute function intern.wortfilter_ausloeser('kommentar', 'text');

drop trigger if exists wortfilter on public.stream_comments;
create trigger wortfilter before insert or update of text on public.stream_comments
  for each row execute function intern.wortfilter_ausloeser('kommentar', 'text');

drop trigger if exists wortfilter on public.posts;
create trigger wortfilter before insert or update of title, description, tags on public.posts
  for each row execute function intern.wortfilter_ausloeser('beitrag', 'title', 'description', 'tags');

drop trigger if exists wortfilter on public.profiles;
create trigger wortfilter before insert or update of handle, name on public.profiles
  for each row execute function intern.wortfilter_ausloeser('name', 'handle', 'name');

-- Namen: dieselbe Regel dort, wo ein Name geprüft oder erzeugt wird. Am Anker
-- in der geltenden Fassung, damit keine spätere Änderung verloren geht.
do $namen$
declare
  def text;
  f   record;
begin
  for f in select * from (values
    ('public.handle_frei(text)',
     $a$  if exists (select 1 from public.profiles where handle = '@' || v_name) then$a$,
     $b$  if intern.wortfilter(v_name, 'name') is not null then
    return jsonb_build_object(
      'frei', false,
      'grund', 'wortfilter',
      'meldung', 'Dieser Benutzername geht hier nicht. Bitte wähle einen anderen.'
    );
  end if;

$b$),
    ('public.handle_aendern(text)',
     $a$  -- R1/2: Sperrreihenfolge$a$,
     $b$  if intern.wortfilter(v_name, 'name') is not null then
    return jsonb_build_object('ok', false, 'grund', 'wortfilter', 'meldung', 'Dieser Benutzername geht hier nicht. Bitte wähle einen anderen.');
  end if;

$b$),
    -- Registrierung: nie abbrechen, sondern einen anderen Namen nehmen.
    ('public.handle_new_user()',
     $a$  anzeige := coalesce($a$,
     $b$  if intern.wortfilter(wunsch, 'name') is not null then
    wunsch := null;
  end if;
$b$),
    ('public.handle_new_user()',
     $a$  if public.handle_gueltig(wunsch) then$a$,
     $b$  if intern.wortfilter(anzeige, 'name') is not null then
    anzeige := 'Neues Konto';
  end if;

$b$),
    ('intern.handle_ersatz(text,text,integer)',
     $a$  if char_length(basis) < 3 then$a$,
     $b$  if intern.wortfilter(basis, 'name') is not null then
    basis := '';
  end if;
$b$)
  ) as v(name, anker, neu) loop
    def := pg_get_functiondef(f.name::regprocedure);
    continue when position(f.neu in def) > 0;
    if (length(def) - length(replace(def, f.anker, ''))) <> length(f.anker) then
      raise exception 'Wortfilter: Anker in % nicht genau einmal gefunden', f.name;
    end if;
    execute replace(def, f.anker, f.neu || f.anker);
  end loop;
end $namen$;


-- ---------------------------------------------------------------------------
-- 2. Altersgrenze Québec
-- ---------------------------------------------------------------------------

insert into public.altersgrenzen (land, vorwahl, mindestalter, untergrenze, name)
select 'CA-QC-' || v, '1' || v, 14, null, 'Québec (Kanada)'
  from unnest(array['263','273','354','367','418','438','450','468','514','579','581','819','873']) v
on conflict (land) do update
   set vorwahl = excluded.vorwahl, mindestalter = excluded.mindestalter,
       untergrenze = excluded.untergrenze, name = excluded.name;


-- ---------------------------------------------------------------------------
-- 3. Einladung ansehen, dann annehmen
-- ---------------------------------------------------------------------------

-- Gilt die Einladung für mich? Bricht sonst mit dem Satz für die Oberfläche ab.
-- Regeln unverändert aus Schema 99.
create or replace function intern.einladung_pruefen(p_code text)
returns public.einladungen
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_ich       uuid := auth.uid();
  v_e         public.einladungen%rowtype;
  v_c         public.communities%rowtype;
  v_kanal_von uuid;
begin
  if v_ich is null then
    raise exception 'Dafür musst du angemeldet sein' using errcode = '42501';
  end if;
  if not public.konto_freigegeben() then
    raise exception 'Dein Konto ist noch nicht freigegeben' using errcode = '42501';
  end if;

  select * into v_e from public.einladungen where code = lower(trim(p_code));
  if not found then
    raise exception 'Diese Einladung gibt es nicht mehr';
  end if;
  select * into v_c from public.communities where id = v_e.community_id;
  if not found or v_c.moderiert_am is not null then
    raise exception 'Diese Einladung gibt es nicht mehr';
  end if;

  if v_e.channel_id is null then
    if v_e.erstellt_von is distinct from v_c.created_by then
      raise exception 'Diese Einladung gibt es nicht mehr';
    end if;
  else
    select k.erstellt_von into v_kanal_von
      from public.community_channels k
     where k.id = v_e.channel_id and k.community_id = v_e.community_id;
    if not found then
      raise exception 'Diese Einladung gibt es nicht mehr';
    end if;
    if v_e.erstellt_von is distinct from v_c.created_by
       and not (v_e.erstellt_von = v_kanal_von
                and exists (select 1 from public.community_members m
                             where m.community_id = v_c.id and m.user_id = v_e.erstellt_von)) then
      raise exception 'Diese Einladung gibt es nicht mehr';
    end if;
  end if;

  -- Nur Blockierungen im Bereich Communitys (Schema 149).
  if intern.blockiert_communitys(v_ich, v_e.erstellt_von)
     or (v_c.created_by is not null and intern.blockiert_communitys(v_ich, v_c.created_by)) then
    raise exception 'Diese Einladung kannst du nicht annehmen';
  end if;

  if v_e.channel_id is not null
     and v_c.visibility <> 'public'
     and v_c.created_by is distinct from v_ich
     and not exists (select 1 from public.community_members m
                      where m.community_id = v_c.id and m.user_id = v_ich) then
    raise exception 'Diese Einladung gilt nur für Mitglieder der Community – tritt ihr zuerst bei';
  end if;
  return v_e;
end $$;

revoke execute on function intern.einladung_pruefen(text) from public, anon, authenticated;

create or replace function public.einladung_ansehen(p_code text)
returns json
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_e public.einladungen := intern.einladung_pruefen(p_code);
begin
  return (
    select json_build_object(
             'community_id', c.id,
             'channel_id',   v_e.channel_id,
             'name',         c.name,
             'unterthema',   (select k.name from public.community_channels k where k.id = v_e.channel_id),
             'privat',       c.visibility <> 'public',
             'mitglieder',   c.mitglieder_anzahl,
             -- true: Annehmen ändert nichts mehr, die Rückfrage kann entfallen.
             'mitglied',     exists (select 1 from public.community_members m
                                      where m.community_id = c.id and m.user_id = auth.uid())
                             and (v_e.channel_id is null
                                  or exists (select 1 from public.unterthema_mitglieder u
                                              where u.channel_id = v_e.channel_id and u.user_id = auth.uid())))
      from public.communities c where c.id = v_e.community_id);
end $$;

revoke execute on function public.einladung_ansehen(text) from public, anon;
grant execute on function public.einladung_ansehen(text) to authenticated;

create or replace function public.einladung_annehmen(p_code text)
returns json
language plpgsql
security definer set search_path = public
as $$
declare
  v_ich uuid := auth.uid();
  v_e   public.einladungen := intern.einladung_pruefen(p_code);
begin
  insert into public.community_members (community_id, user_id)
  values (v_e.community_id, v_ich)
  on conflict do nothing;

  if v_e.channel_id is not null then
    insert into public.unterthema_mitglieder (channel_id, user_id)
    values (v_e.channel_id, v_ich)
    on conflict do nothing;
  end if;

  return json_build_object('community_id', v_e.community_id, 'channel_id', v_e.channel_id);
end $$;

revoke execute on function public.einladung_annehmen(text) from public, anon;
grant execute on function public.einladung_annehmen(text) to authenticated;


-- ---------------------------------------------------------------------------
-- Rechtstexte: Datenschutz Fassung 11 und Nutzungsbedingungen Fassung 2
-- gilt_ab vor dem Einspielen auf den Live-Tag setzen. Die Prüfsumme enthält den Text
-- der Fassungen davor: Ändert sich dort etwas, hier neu berechnen (test:recht nennt sie).
-- ---------------------------------------------------------------------------

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 11, '300f799855567d45', 'kenntnis', '2027-01-02 04:00+01'),
  ('nutzungsbedingungen', 2, '6f99ea16d649181b', 'zustimmung', '2027-01-02 04:00+01')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select distinct e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from (values ('datenschutz', 10, 11), ('nutzungsbedingungen', 1, 2)) as v(dokument, alt, neu)
  join public.einwilligungen e on e.dokument = v.dokument and e.version = v.alt and e.art in ('zustimmung', 'kenntnis')
  join public.rechtstext_fassungen f on f.dokument = v.dokument and f.version = v.neu
 where public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = v.dokument and x.version = v.neu);


-- ---------------------------------------------------------------------------
-- 4. Selbstprüfung
-- ---------------------------------------------------------------------------

do $$
begin
  if (select count(*) from pg_trigger where tgname = 'wortfilter' and not tgisinternal) <> 4 then
    raise exception 'Schema 193: Wortfilter-Auslöser unvollständig';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'wortfilter'
              and tgrelid in ('public.messages'::regclass, 'public.community_channel_messages'::regclass)) then
    raise exception 'Schema 193: Chats dürfen nicht geprüft werden';
  end if;
  if (select land from public.altersgrenze_fuer('+1 514 1234567')) <> 'CA-QC-514'
     or (select land from public.altersgrenze_fuer('+1 212 1234567')) <> 'US' then
    raise exception 'Schema 193: Québec wird nicht erkannt';
  end if;
  if has_function_privilege('anon', 'public.einladung_ansehen(text)', 'execute')
     or has_function_privilege('anon', 'public.wortfilter_pruefen(text,text)', 'execute')
     or has_function_privilege('authenticated', 'intern.einladung_pruefen(text)', 'execute')
     or has_function_privilege('authenticated', 'intern.wortfilter(text,text)', 'execute') then
    raise exception 'Schema 193: Rechte zu weit';
  end if;
end $$;
