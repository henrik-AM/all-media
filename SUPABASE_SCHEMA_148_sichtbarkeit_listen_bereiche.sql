-- =====================================================================
-- SUPABASE_SCHEMA_148_sichtbarkeit_listen_bereiche.sql — 03.12.2026
--
-- Einstellungsfeedback 11.26, Kasten 6 (E16-6): Privatsphäre.
--
-- 1. Zwei getrennte Ausnahmelisten (6.10)
--    visibility_exceptions kannte nur (user_id, bereich, target_id). Die
--    Liste für „Niemand bis auf …" (wer DARF) und die für „Alle bis auf …"
--    (wer darf NICHT) waren dieselbe Zeilenmenge. Wechselte man von
--    „Niemand bis auf Anna" auf „Alle bis auf …", war Anna plötzlich die
--    einzige Ausgesperrte und alle anderen sahen alles — ohne Hinweis.
--    Jetzt trägt jede Zeile ihre Liste (`liste` = 'erlaubt' | 'gesperrt').
--    Ein Stufenwechsel verliert keine Liste und kehrt keine um.
--    Bestand: Zeilen eines Bereichs, der gerade auf „Niemand bis auf"
--    steht, gehören zur Erlaubt-Liste; alle übrigen zur Gesperrt-Liste
--    (sicherer Fall: sie sperren höchstens jemanden aus).
--
-- 2. Profilbild und Info je Bereich (6.2)
--    Bisher zwei Wahlschalter in user_settings, die niemand las. Jetzt vier
--    Sichtbarkeitsbereiche im gemeinsamen Muster:
--      profilbild_messenger, info_messenger  (privates Messenger-Profil)
--      profilbild_profil,    info_profil     (gemeinsames Profil Videos/Communitys)
--    Zusatzstufe „Meine Kontakte" (nur_kontakte) im Messenger, „Nur Follower"
--    im Profil. Ohne Eintrag gilt: Info im Messenger nur für Kontakte (der
--    Standard, den die alte Einstellung anzeigte), sonst „Alle".
--    Durchgesetzt werden sie in Schema 150 (Spalte about, Bilddatei).
--
-- 3. „Hinzufügen in Gruppen" je Bereich (6.3)
--    Messenger-Gruppen: Schlüssel gruppenHinzufuegen (wie bisher).
--    Community-Gruppenchats (chats.bereich = 'community'): neuer Schlüssel
--    gruppenHinzufuegenCommunity. „Meine Kontakte" heißt dort: Messenger-
--    Kontakt oder angenommene Community-Freundschaft.
--    Videos hat keine Gruppen — dort wird nichts angeboten.
--
-- Idempotent, ohne begin/commit. Hängt ab von 11/18/20/76 (Sichtbarkeit),
-- 120 (darf_in_gruppe_holen), 125 (intern-Hüllen), 98 (freundschaften).
-- =====================================================================


-- ---------------------------------------------------------------- 1: Listen

alter table public.visibility_exceptions
  add column if not exists liste text not null default 'gesperrt';

alter table public.visibility_exceptions
  drop constraint if exists visibility_exceptions_liste_check;
alter table public.visibility_exceptions
  add constraint visibility_exceptions_liste_check check (liste in ('erlaubt', 'gesperrt'));

-- Bestand zuordnen, solange der alte Schlüssel noch gilt (nur einmal nötig:
-- danach gibt es keine Zeile mehr, die vor diesem Schema angelegt wurde).
update public.visibility_exceptions e
   set liste = 'erlaubt'
  from public.visibility_settings s
 where s.user_id = e.user_id and s.bereich = e.bereich
   and s.stufe = 'niemand_bis_auf'
   and e.liste = 'gesperrt'
   and not exists (select 1 from pg_constraint
                    where conrelid = 'public.visibility_exceptions'::regclass
                      and conname = 'visibility_exceptions_pkey'
                      and pg_get_constraintdef(oid) like '%liste%');

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.visibility_exceptions'::regclass
                    and conname = 'visibility_exceptions_pkey'
                    and pg_get_constraintdef(oid) like '%liste%') then
    alter table public.visibility_exceptions drop constraint visibility_exceptions_pkey;
    alter table public.visibility_exceptions
      add constraint visibility_exceptions_pkey primary key (user_id, bereich, liste, target_id);
  end if;
end $$;


-- ---------------------------------------------------------------- 2: Bereiche und Stufen

alter table public.visibility_settings drop constraint if exists visibility_settings_bereich_check;
alter table public.visibility_settings add constraint visibility_settings_bereich_check
  check (bereich in ('standort', 'story', 'repost', 'onlinestatus', 'ptt', 'likes', 'download', 'dm',
                     'kommentare', 'markierung',
                     'profilbild_messenger', 'info_messenger', 'profilbild_profil', 'info_profil'));

alter table public.visibility_exceptions drop constraint if exists visibility_exceptions_bereich_check;
alter table public.visibility_exceptions add constraint visibility_exceptions_bereich_check
  check (bereich in ('standort', 'story', 'repost', 'onlinestatus', 'ptt', 'likes', 'download', 'dm',
                     'kommentare', 'markierung',
                     'profilbild_messenger', 'info_messenger', 'profilbild_profil', 'info_profil'));

alter table public.visibility_settings drop constraint if exists visibility_settings_stufe_check;
alter table public.visibility_settings add constraint visibility_settings_stufe_check
  check (stufe in ('niemand', 'niemand_bis_auf', 'nur_kontakte', 'nur_follower', 'alle_bis_auf', 'alle'));

-- Zusatzstufen nur dort, wo sie fachlich etwas heißen (gemeinsam/sichtbarkeit.js
-- bietet sie genau dort an).
alter table public.visibility_settings drop constraint if exists visibility_settings_nur_follower_check;
alter table public.visibility_settings add constraint visibility_settings_nur_follower_check
  check (stufe <> 'nur_follower' or bereich in ('likes', 'profilbild_profil', 'info_profil'));

alter table public.visibility_settings drop constraint if exists visibility_settings_nur_kontakte_check;
alter table public.visibility_settings add constraint visibility_settings_nur_kontakte_check
  check (stufe <> 'nur_kontakte' or bereich in ('profilbild_messenger', 'info_messenger'));


-- Die Auswertung. Fassung aus Schema 76 plus Listen, nur_kontakte und der
-- Standard für info_messenger.
create or replace function public.sichtbar_fuer(eigner uuid, feld text, betrachter uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when eigner = betrachter then true
    else coalesce((
      select case s.stufe
        when 'alle'    then true
        when 'niemand' then false
        when 'alle_bis_auf' then not exists (
          select 1 from public.visibility_exceptions e
           where e.user_id = eigner and e.bereich = feld and e.liste = 'gesperrt'
             and e.target_id = betrachter)
        when 'niemand_bis_auf' then exists (
          select 1 from public.visibility_exceptions e
           where e.user_id = eigner and e.bereich = feld and e.liste = 'erlaubt'
             and e.target_id = betrachter)
        when 'nur_follower' then exists (
          select 1 from public.follows f
           where f.follower_id = betrachter and f.followee_id = eigner)
        when 'nur_kontakte' then exists (
          select 1 from public.contacts c
           where c.status = 'friend'
             and ((c.user_id = betrachter and c.contact_id = eigner)
               or (c.user_id = eigner and c.contact_id = betrachter)))
        else true
      end
      from public.visibility_settings s
      where s.user_id = eigner and s.bereich = feld
    ),
    -- Ohne Eintrag: Info im Messenger nur für Kontakte, alles andere offen.
    case when feld = 'info_messenger' then exists (
          select 1 from public.contacts c
           where c.status = 'friend'
             and ((c.user_id = betrachter and c.contact_id = eigner)
               or (c.user_id = eigner and c.contact_id = betrachter)))
         else true end)
  end;
$$;

revoke execute on function public.sichtbar_fuer(uuid, text, uuid) from public, anon, authenticated;


-- Bestand der alten Wahlschalter übernehmen (nur wer etwas gewählt hatte).
insert into public.visibility_settings (user_id, bereich, stufe)
select s.user_id,
       case s.schluessel when 'profilbildSichtbar' then 'profilbild_messenger' else 'info_messenger' end,
       case s.wert when 'Alle' then 'alle' when 'Niemand' then 'niemand' else 'nur_kontakte' end
  from public.user_settings s
 where s.schluessel in ('profilbildSichtbar', 'infoSichtbar')
   and s.wert in ('Alle', 'Meine Kontakte', 'Niemand')
on conflict (user_id, bereich) do nothing;

-- „Niemand" galt auch für das öffentliche Profil.
insert into public.visibility_settings (user_id, bereich, stufe)
select s.user_id,
       case s.schluessel when 'profilbildSichtbar' then 'profilbild_profil' else 'info_profil' end,
       'niemand'
  from public.user_settings s
 where s.schluessel in ('profilbildSichtbar', 'infoSichtbar') and s.wert = 'Niemand'
on conflict (user_id, bereich) do nothing;


-- ---------------------------------------------------------------- 3: Gruppen je Bereich

create or replace function intern.darf_in_gruppe_holen(wer uuid, p_bereich text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  wahl text;
  v_schluessel text := case when p_bereich = 'community' then 'gruppenHinzufuegenCommunity'
                          else 'gruppenHinzufuegen' end;
begin
  if auth.uid() is null or wer is null then
    return false;
  end if;
  select s.wert into wahl from public.user_settings s
   where s.user_id = wer and s.schluessel = v_schluessel;
  wahl := coalesce(wahl, 'Meine Kontakte');
  if wahl = 'Alle' then return true; end if;
  if wahl = 'Niemand' then return false; end if;
  if public.ist_messenger_kontakt(wer, auth.uid()) then return true; end if;
  if p_bereich = 'community' then
    return exists (select 1 from public.freundschaften f
                    where f.angenommen
                      and ((f.von = wer and f.an = auth.uid()) or (f.von = auth.uid() and f.an = wer)));
  end if;
  return false;
end;
$$;

-- Alte einstellige Fassung bleibt als Messenger-Fall (falls noch jemand sie ruft).
create or replace function intern.darf_in_gruppe_holen(wer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select intern.darf_in_gruppe_holen(wer, 'messenger') $$;

revoke execute on function intern.darf_in_gruppe_holen(uuid, text) from public, anon;
grant execute on function intern.darf_in_gruppe_holen(uuid, text) to authenticated;
revoke execute on function intern.darf_in_gruppe_holen(uuid) from public, anon;
grant execute on function intern.darf_in_gruppe_holen(uuid) to authenticated;

-- darf_mitglied_werden: nur der Gruppenfall ändert sich (Bereich mitgeben).
do $$
declare d text := pg_get_functiondef('intern.darf_mitglied_werden(uuid,uuid)'::regprocedure);
begin
  if position('intern.darf_in_gruppe_holen(wer, bereich)' in d) = 0 then
    d := replace(d, 'return intern.darf_in_gruppe_holen(wer);',
                    'return intern.darf_in_gruppe_holen(wer, coalesce(bereich, ''messenger''));');
    if position('intern.darf_in_gruppe_holen(wer, coalesce(bereich' in d) = 0 then
      raise exception 'darf_mitglied_werden: Gruppenzeile nicht gefunden';
    end if;
    execute d;
  end if;
end $$;


-- ---------------------------------------------------------------- Nachweis

do $$
begin
  if pg_get_functiondef('public.sichtbar_fuer(uuid,text,uuid)'::regprocedure) not like '%liste = ''erlaubt''%' then
    raise exception 'sichtbar_fuer kennt die Listen nicht';
  end if;
  if pg_get_functiondef('intern.darf_mitglied_werden(uuid,uuid)'::regprocedure) not like '%darf_in_gruppe_holen(wer, coalesce(bereich%' then
    raise exception 'darf_mitglied_werden gibt den Bereich nicht weiter';
  end if;
end $$;
