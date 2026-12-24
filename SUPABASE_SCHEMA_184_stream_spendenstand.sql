-- Schema 184 — Spendensumme im Livestream für Zuschauer (Paket OF Allein 2, 24.12.2026)
--
-- Henrik, 27.10.2026: Zuschauer sehen die Summe, nicht die Spender.
-- `donations` lesen weiter nur Sender und Empfänger (Schema 11). Diese Funktion
-- gibt für einen lesbaren Livestream eine einzige Zahl zurück: die vorgemerkte
-- Summe in Cent. Es ist kein Zahlungsdienst angeschlossen, bezahlt ist nichts.
-- Kein Zugriff, kein Livestream, kein Beitrag: null, ohne Unterschied.
--
-- Vor App und Website ausliefern; ohne die Funktion bleibt deren Summe leer.

create index if not exists donations_stream_vorgemerkt_idx
  on public.donations (post_id, empfaenger_id)
  where post_id is not null and zahlungsstatus = 'vorgemerkt';

create or replace function public.stream_spendenstand(p_post uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (
    select coalesce(sum(d.betrag_cent), 0)
      from public.donations d
     where d.post_id = b.id
       and d.empfaenger_id = b.user_id
       and d.zahlungsstatus = 'vorgemerkt'
  )
    from public.posts b
   where b.id = p_post
     and b.kind = 'clip'
     and b.format = 'live'
     and (select auth.uid()) is not null
     and (select public.konto_freigegeben())
     and public.beitrag_lesbar(b.id);
$$;

revoke execute on function public.stream_spendenstand(uuid) from public, anon;
grant execute on function public.stream_spendenstand(uuid) to authenticated;

-- Kontrolle: anonym nein, angemeldet ja.
do $$
begin
  if has_function_privilege('anon', 'public.stream_spendenstand(uuid)', 'execute') then
    raise exception 'Schema 184: stream_spendenstand ist anonym aufrufbar';
  end if;
  if not has_function_privilege('authenticated', 'public.stream_spendenstand(uuid)', 'execute') then
    raise exception 'Schema 184: stream_spendenstand fehlt für angemeldete Konten';
  end if;
end $$;
