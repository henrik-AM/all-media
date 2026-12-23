-- Paket 3, Entwurf bis zur Vergabe der Schemanummer.
-- Sichtbare Live-Beiträge geben ausschließlich die vorgemerkte Summe zurück.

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
