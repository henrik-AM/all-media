-- 09.12.2026 · E16-6 Nachlauf · Mitteilungen auch für abgelöste Antworten aufräumen.
-- Nach Schema 158 kann eine Antwort ihre Wurzel verlieren. Wird der Kommentar
-- später gelöscht, identifiziert die Kommentar-ID weiterhin seine Mitteilung.

create or replace function public.mitteilung_weg_bei_kommentar_antwort()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.notifications
   where actor_id = old.user_id
     and art = 'comment'
     and target_type = 'comment'
     and target_id = old.id;
  return old;
end $$;

revoke all on function public.mitteilung_weg_bei_kommentar_antwort() from public, anon, authenticated;
