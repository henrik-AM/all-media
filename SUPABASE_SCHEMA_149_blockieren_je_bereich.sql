-- =====================================================================
-- SUPABASE_SCHEMA_149_blockieren_je_bereich.sql — 03.12.2026
--
-- Einstellungsfeedback 11.26, Kasten 6.4 (Q27, Q32, Q39):
--   „Falls ein Kontakt aus Messenger blockiert werden soll und dieser auch
--    unter Videos/Communitys geaddet ist, soll die Option zusätzlich
--    auftauchen, ihn auch dort zu sperren."
--
-- Bisher gab es eine einzige Blockliste `blocks (user_id, blocked_user_id)`,
-- die überall galt — „zusätzlich dort blockieren" hatte nichts, worüber es
-- entscheiden konnte. Jetzt trägt jede Sperre ihren Bereich:
--   messenger · videos · communitys
-- Wer in allen drei Bereichen blockiert, hat drei Zeilen.
--
-- Durchsetzung:
--   * blockiert_zwischen(a, b) (zweistellig) bleibt und heißt jetzt „in
--     IRGENDEINEM Bereich blockiert". Jede Stelle, die nicht umgestellt ist,
--     sperrt also eher zu viel als zu wenig (Medien, Vorschläge, Instants).
--   * Neue Hüllen intern.blockiert_messenger/_videos/_communitys(a, b) und
--     drei Sichten intern.blocks_<bereich> (nur für Definer-Funktionen,
--     für Clients gesperrt).
--   * Die Funktionen und Regeln, die eindeutig zu einem Bereich gehören,
--     werden auf ihren Bereich umgestellt (Liste unten). Chat-Funktionen
--     nehmen den Bereich des Chats (messenger / community).
--
-- Live am 03.12.: 0 Zeilen in blocks — keine Bestandsübernahme nötig. Für
-- den Fall, dass bis zum Einspielen welche entstehen: jede alte Zeile wird
-- zu drei Zeilen (galt ja überall).
--
-- Idempotent, ohne begin/commit. Hängt ab von 95 (blockiert_zwischen),
-- 125 (intern-Hüllen), 148.
-- =====================================================================

-- ---------------------------------------------------------------- 1: Spalte

alter table public.blocks add column if not exists bereich text;


do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.blocks'::regclass and conname = 'blocks_pkey'
                    and pg_get_constraintdef(oid) like '%bereich%') then
    -- Erst Bestand verdreifachen (alte Zeilen gelten überall), dann Schlüssel.
    create temporary table blocks_alt on commit drop as
      select user_id, blocked_user_id from public.blocks where bereich is null;
    update public.blocks set bereich = 'messenger' where bereich is null;
    alter table public.blocks drop constraint blocks_pkey;
    alter table public.blocks add constraint blocks_pkey primary key (user_id, blocked_user_id, bereich);
    insert into public.blocks (user_id, blocked_user_id, bereich)
    select a.user_id, a.blocked_user_id, x.bereich
      from blocks_alt a cross join (values ('videos'), ('communitys')) as x(bereich)
    on conflict do nothing;
  end if;
end $$;

update public.blocks set bereich = 'messenger' where bereich is null;
alter table public.blocks alter column bereich set default 'messenger';
alter table public.blocks alter column bereich set not null;
alter table public.blocks drop constraint if exists blocks_bereich_check;
alter table public.blocks add constraint blocks_bereich_check
  check (bereich in ('messenger', 'videos', 'communitys'));


-- ---------------------------------------------------------------- 2: Helfer

create or replace function public.blockiert_in(a uuid, b uuid, p_bereich text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (auth.uid() is null or auth.uid() in (a, b))
     and exists (
       select 1 from public.blocks
        where bereich = p_bereich
          and ((user_id = a and blocked_user_id = b) or (user_id = b and blocked_user_id = a))
     );
$$;
revoke execute on function public.blockiert_in(uuid, uuid, text) from public, anon, authenticated;

create or replace function intern.blockiert_messenger(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.blockiert_in(a, b, 'messenger') $$;
create or replace function intern.blockiert_videos(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.blockiert_in(a, b, 'videos') $$;
create or replace function intern.blockiert_communitys(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.blockiert_in(a, b, 'communitys') $$;

do $$
declare f text;
begin
  foreach f in array array['blockiert_messenger', 'blockiert_videos', 'blockiert_communitys'] loop
    execute format('revoke execute on function intern.%s(uuid,uuid) from public, anon', f);
    execute format('grant execute on function intern.%s(uuid,uuid) to authenticated', f);
  end loop;
end $$;

-- Sichten für Definer-Funktionen, die blocks direkt lesen. Für Clients zu.
create or replace view intern.blocks_messenger as select * from public.blocks where bereich = 'messenger';
create or replace view intern.blocks_videos    as select * from public.blocks where bereich = 'videos';
create or replace view intern.blocks_communitys as select * from public.blocks where bereich = 'communitys';
revoke all on intern.blocks_messenger, intern.blocks_videos, intern.blocks_communitys
  from public, anon, authenticated;


-- ---------------------------------------------------------------- 3: Umstellen

-- Funktion → Bereich. Ersetzt wird der Aufruf blockiert_zwischen( und der
-- direkte Zugriff public.blocks — in den Live-Definitionen, damit nichts
-- an älteren Fassungen hängen bleibt.
do $$
declare
  r record;
  d text;
  neu text;
begin
  for r in
    select * from (values
      ('public.beitrag_reaktion(uuid,text)',                  'videos'),
      ('public.feed_rang(uuid[],text)',                       'videos'),
      ('public.darf_markieren_person(uuid,uuid)',             'videos'),
      ('intern.kommentar_antwort_erlaubt(uuid,uuid,uuid)',    'videos'),
      ('intern.live_antwort_erlaubt(uuid,uuid)',              'videos'),
      ('public.mitteilung_bei_kommentar_antwort()',           'videos'),
      ('public.beitrittsanfrage_annehmen(uuid,uuid)',         'communitys'),
      ('public.einladung_annehmen(text)',                     'communitys'),
      ('public.freundschaft_annehmen(uuid)',                  'communitys'),
      ('public.ptt_mitteilen(uuid,uuid,uuid)',                'communitys')
    ) as t(f, bereich)
  loop
    d := pg_get_functiondef(r.f::regprocedure);
    neu := regexp_replace(d, '(public\.|intern\.)?blockiert_zwischen\(', 'intern.blockiert_' || r.bereich || '(', 'g');
    neu := regexp_replace(neu, 'public\.blocks(\s)', 'intern.blocks_' || r.bereich || '\1', 'g');
    if neu <> d then
      execute neu;
    end if;
  end loop;
end $$;

-- Regeln: Insights gehören zu Videos, Freundschaft und Beitritt zu Communitys.
do $$
declare
  r record;
  q text; w text; befehl text;
begin
  for r in
    select c.relname, p.polname, t.bereich,
           pg_get_expr(p.polqual, p.polrelid) as q, pg_get_expr(p.polwithcheck, p.polrelid) as w
      from pg_policy p
      join pg_class c on c.oid = p.polrelid
      join (values ('insight_recipients', 'videos'),
                   ('freundschaften', 'communitys'),
                   ('community_beitrittsanfragen', 'communitys')) as t(tab, bereich)
        on t.tab = c.relname
     where c.relnamespace = 'public'::regnamespace
       and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
           ~ 'blockiert_zwischen\('
  loop
    q := regexp_replace(r.q, '(public\.|intern\.)?blockiert_zwischen\(', 'intern.blockiert_' || r.bereich || '(', 'g');
    w := regexp_replace(r.w, '(public\.|intern\.)?blockiert_zwischen\(', 'intern.blockiert_' || r.bereich || '(', 'g');
    befehl := format('alter policy %I on public.%I', r.polname, r.relname);
    if q is not null then befehl := befehl || ' using (' || q || ')'; end if;
    if w is not null then befehl := befehl || ' with check (' || w || ')'; end if;
    execute befehl;
  end loop;
end $$;

-- Chats: der Bereich des Chats entscheidet.
create or replace function intern.darf_schreiben(ziel_chat uuid, absender uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when (select coalesce(c.is_group, false) from public.chats c where c.id = ziel_chat)
      then true
    else coalesce((
      select bool_and(
               public.sichtbar_fuer(m.user_id, 'dm', absender)
               and not exists (
                 select 1 from public.blocks b
                  where b.bereich = (select case when c.bereich = 'community' then 'communitys' else 'messenger' end
                                       from public.chats c where c.id = ziel_chat)
                    and ((b.user_id = m.user_id and b.blocked_user_id = absender)
                      or (b.user_id = absender and b.blocked_user_id = m.user_id))
               )
             )
        from public.chat_members m
       where m.chat_id = ziel_chat and m.user_id <> absender
    ), true)
  end;
$$;
revoke execute on function intern.darf_schreiben(uuid, uuid) from public, anon;
grant execute on function intern.darf_schreiben(uuid, uuid) to authenticated;

do $$
declare d text := pg_get_functiondef('intern.darf_mitglied_werden(uuid,uuid)'::regprocedure);
begin
  if position('intern.blockiert_zwischen(auth.uid(), wer)' in d) > 0 then
    -- darf_mitglied_werden läuft als Aufrufer: darum die intern-Hüllen.
    d := replace(d, 'intern.blockiert_zwischen(auth.uid(), wer)',
      '(case when coalesce(bereich, ''messenger'') = ''community'' then intern.blockiert_communitys(auth.uid(), wer) else intern.blockiert_messenger(auth.uid(), wer) end)');
    execute d;
  end if;
end $$;


-- ---------------------------------------------------------------- Nachweis

do $$
declare
  f text;
begin
  foreach f in array array['public.beitrag_reaktion(uuid,text)', 'public.feed_rang(uuid[],text)',
    'public.darf_markieren_person(uuid,uuid)', 'intern.kommentar_antwort_erlaubt(uuid,uuid,uuid)',
    'intern.live_antwort_erlaubt(uuid,uuid)', 'public.mitteilung_bei_kommentar_antwort()',
    'public.beitrittsanfrage_annehmen(uuid,uuid)', 'public.einladung_annehmen(text)',
    'public.freundschaft_annehmen(uuid)', 'public.ptt_mitteilen(uuid,uuid,uuid)',
    'intern.darf_mitglied_werden(uuid,uuid)'] loop
    if pg_get_functiondef(f::regprocedure) ~ '(blockiert_zwischen\(|public\.blocks\s)' then
      raise exception '% ist noch nicht auf einen Bereich umgestellt', f;
    end if;
  end loop;
  if exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
              where c.relname in ('insight_recipients', 'freundschaften', 'community_beitrittsanfragen')
                and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
                    ~ 'blockiert_zwischen\(') then
    raise exception 'Regel noch mit blockiert_zwischen';
  end if;
end $$;
