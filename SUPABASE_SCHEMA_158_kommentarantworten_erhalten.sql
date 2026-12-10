-- 09.12.2026 · E16-6 Nachlauf · Eigene Kommentare löschen.
-- Antworten bleiben als eigenständige Kommentare bestehen, wenn ihre Wurzel wegfällt.

create or replace function public.kommentar_bezug_fest()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.reply_to is distinct from old.reply_to then
    -- Nur der Fremdschlüssel darf eine gelöschte Wurzel lösen.
    if new.reply_to is not null or pg_trigger_depth() < 2
        or exists (select 1 from public.comments c where c.id = old.reply_to) then
      raise exception 'Der Bezug einer Antwort laesst sich nicht aendern'
        using errcode = '42501';
    end if;
    new.antwort_an := null;
  end if;
  if new.antwort_an is distinct from old.antwort_an and new.antwort_an is not null then
    raise exception 'Der Bezug einer Antwort laesst sich nicht aendern'
      using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.kommentar_bezug_fest() from public, anon, authenticated;

alter table public.comments drop constraint comments_reply_to_fkey;
alter table public.comments add constraint comments_reply_to_fkey
  foreign key (reply_to) references public.comments(id) on delete set null;
