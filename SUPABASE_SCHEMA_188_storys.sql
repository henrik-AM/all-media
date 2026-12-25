-- ===========================================================================
--  All Media — Schema 188: Storys (Messenger-Feedback Dezember 2026, Kasten 2)
--  Stand 24.12.2026
--
--  1. Ein Story-Like ist ein eigener Hinweis im Chat (hinweis = 'story_like',
--     Muster Schema 75), keine Nachricht „❤️“ mehr. Ohne Messenger-Kontakt
--     kommt stattdessen die Mitteilung. Zurücknehmen entfernt beides.
--  2. Ein Hinweis nimmt keine Chat-Anfrage an.
--  3. Wer eine Story geliked hat, sehen nur die Person selbst und der
--     Mensch, dem die Story gehört.
--  4. Beispielstorys sehen nur Testkonten. Es wird nichts gelöscht;
--     Highlights bleiben (Regel stories_im_highlight).
--
--  Idempotent. Satz und Vorschau zum Hinweis: gemeinsam/story.js.
-- ===========================================================================

-- --------------------------------------------------------------- 1. Hinweis --

alter table public.messages drop constraint if exists messages_hinweis_check;
alter table public.messages
  add constraint messages_hinweis_check
  check (hinweis is null or hinweis in ('story_markierung', 'story_like', 'datenschutz_an', 'datenschutz_aus'));

-- Ein Eintrag je Person und Story, auch bei zwei gleichzeitigen Tipps.
create unique index if not exists messages_story_like_einmal
  on public.messages (reply_to_story, sender_id) where hinweis = 'story_like';

create or replace function public.mitteilung_bei_storylike()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_story public.stories%rowtype;
  v_chat  uuid;
begin
  select * into v_story from public.stories where id = new.story_id;
  if v_story.id is null or v_story.user_id = new.user_id then
    return new;
  end if;

  /*
   * Der Chat darf das Like nie verhindern: scheitert er, bleibt die Mitteilung.
   * Der Auslöser schreibt mit Eigentümerrechten an RLS vorbei; was die Regeln
   * „Nachricht senden“ und „nicht_gesperrt“ verlangen, steht deshalb hier.
   */
  if auth.uid() = new.user_id
     and public.nicht_gesperrt()
     and not exists (
       select 1 from public.blocks b
        where b.bereich = 'messenger'
          and ((b.user_id = v_story.user_id and b.blocked_user_id = new.user_id)
            or (b.user_id = new.user_id and b.blocked_user_id = v_story.user_id)))
     and public.darf_angeschrieben_werden(v_story.user_id, new.user_id)
     and public.messenger_erlaubt(new.user_id, v_story.user_id) then
    begin
      v_chat := public.zweierchat(new.user_id, v_story.user_id, 'messenger');
      -- Einen neuen Chat gibt es nur, wenn der Besitzer die Person als Kontakt hat.
      if v_chat is null and exists (
        select 1 from public.contacts c
         where c.user_id = v_story.user_id and c.contact_id = new.user_id and c.status = 'friend'
      ) then
        v_chat := public.zweierchat_anlegen(v_story.user_id, 'messenger', null);
      end if;
      -- Offene oder abgelehnte Anfrage: kein Eintrag im Chat. Das Schloss hält
      -- den Zustand bis zum Eintrag fest.
      perform 1 from public.chats c where c.id = v_chat for no key update;
      if v_chat is not null and (
        exists (
          select 1 from public.chats c
           where c.id = v_chat and coalesce(c.anfrage_zustand, 'offen') in ('wartet', 'abgelehnt'))
        or not intern.darf_schreiben(v_chat, new.user_id)
        or not public.anfrage_erlaubt(v_chat, new.user_id)
      ) then
        v_chat := null;
      end if;
      if v_chat is not null then
        insert into public.messages (chat_id, sender_id, text, reply_to_story, hinweis, krypto)
        values (v_chat, new.user_id, '', new.story_id, 'story_like', 0)
        on conflict (reply_to_story, sender_id) where hinweis = 'story_like' do nothing;
        update public.chats set updated_at = now() where id = v_chat;
        return new;
      end if;
    exception when others then
      raise warning 'Story-Like ohne Chat-Hinweis: %', sqlerrm;
    end;
  end if;

  -- Als Markierter liest auch ein Blockierter die Story. Eine Mitteilung bekommt
  -- der Besitzer davon nicht: weder bei Blockierung in Videos (dort steht sie)
  -- noch bei Blockierung im Messenger, wenn die Story nur dort geteilt ist.
  if exists (
    select 1 from public.blocks b
     where (b.bereich = 'videos' or (b.bereich = 'messenger' and not v_story.in_videos))
       and ((b.user_id = v_story.user_id and b.blocked_user_id = new.user_id)
         or (b.user_id = new.user_id and b.blocked_user_id = v_story.user_id))
  ) then
    return new;
  end if;

  perform public.mitteilung_anlegen(
    -- Immer 'videos': für 'nachrichten' gibt es keine Glocke, die es anzeigt.
    v_story.user_id, new.user_id, 'like', 'videos', 'story', new.story_id
  );
  return new;
end $function$;
revoke all on function public.mitteilung_bei_storylike() from public, anon, authenticated;

create or replace function public.mitteilung_weg_bei_storylike()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  delete from public.messages
   where hinweis = 'story_like' and reply_to_story = old.story_id and sender_id = old.user_id;
  delete from public.notifications
   where actor_id = old.user_id and art = 'like' and target_type = 'story' and target_id = old.story_id;
  return old;
end $function$;
revoke all on function public.mitteilung_weg_bei_storylike() from public, anon, authenticated;

-- BEFORE: Wird die Story gelöscht, steht der Bezug im Hinweis noch.
drop trigger if exists mitteilung_weg_storylike on public.story_likes;
create trigger mitteilung_weg_storylike
  before delete on public.story_likes
  for each row execute function public.mitteilung_weg_bei_storylike();

-- ---------------------------------------------- 2. Hinweis ist keine Antwort --

create or replace function public.chat_antwort_nimmt_an()
returns trigger
language plpgsql
as $function$
begin
  -- Ein Hinweis (Like, Markierung) ist keine Antwort auf die Anfrage.
  if new.hinweis is not null then
    return new;
  end if;
  update public.chats
     set anfrage_zustand = 'angenommen'
   where id = new.chat_id
     and anfrage_zustand = 'wartet'
     and anfrage_von is distinct from new.sender_id;
  return new;
end;
$function$;

-- ------------------------------------------------- 3. Wer hat geliked (2.12) --

create or replace function public.story_like_sichtbar(liker uuid, story uuid, betrachter uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select betrachter is not null
     and betrachter = auth.uid()
     and (liker = betrachter
       or exists (select 1 from public.stories s where s.id = story and s.user_id = betrachter));
$function$;

-- --------------------------------------------------------- 4. Beispielstorys --

/*
 * Nicht stories.demo allein: Sechs der acht Beispielstorys tragen demo = false,
 * gehören aber Beispielprofilen. Beides zählt.
 */
create or replace function intern.story_kein_beispiel(p_eigner uuid, p_demo boolean)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if p_eigner = auth.uid() then return true; end if;
  if not coalesce(p_demo, false)
     and not exists (select 1 from public.profiles p where p.id = p_eigner and p.demo) then
    return true;
  end if;
  return public.ist_testkonto(auth.uid());
end $function$;
revoke all on function intern.story_kein_beispiel(uuid, boolean) from public, anon;
grant execute on function intern.story_kein_beispiel(uuid, boolean) to authenticated;

drop policy if exists "Aktuelle Storys lesen" on public.stories;
create policy "Aktuelle Storys lesen" on public.stories for select
  using (
    expires_at > now()
    and (user_id = auth.uid()
      or (intern.sichtbar_fuer(user_id, 'story', auth.uid())
          and (in_videos
            or (in_messenger and intern.ist_messenger_kontakt(user_id, auth.uid()))
            or intern.ist_story_markiert(id, auth.uid()))))
    and intern.story_kein_beispiel(user_id, demo)
  );

/*
 * Berechnete Spalte für die Leisten: stories_im_highlight macht Beispielstorys
 * in Highlights weiter lesbar, in die Leiste gehören sie dort trotzdem nicht.
 */
create or replace function public.in_leiste(s public.stories)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select s.expires_at > now() and intern.story_kein_beispiel(s.user_id, s.demo);
$function$;
revoke all on function public.in_leiste(public.stories) from public, anon;
grant execute on function public.in_leiste(public.stories) to authenticated;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'mitteilung_weg_storylike') then
    raise exception 'Auslöser beim Zurücknehmen fehlt';
  end if;
  if pg_get_functiondef('public.story_like_sichtbar'::regproc) like '%sichtbar_fuer%' then
    raise exception 'story_like_sichtbar ist die alte Fassung';
  end if;
  if (select qual from pg_policies where tablename = 'stories' and policyname = 'Aktuelle Storys lesen')
     not like '%story_kein_beispiel%' then
    raise exception 'Leseregel der Storys ist die alte Fassung';
  end if;
end $$;
