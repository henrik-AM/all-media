-- Schema 204 (31.12.2026, Paket OF Allein 26): Feed-Wertung mit denselben
-- Ergebnissen. Bewertungsbausteine sowie die Sichtbarkeit gelernter
-- Negativquellen je Aufruf einmal auswerten. Nach Schema 134 und 149.
do $$
declare
  d text := pg_get_functiondef('public.feed_rang(uuid[],text)'::regprocedure);
  anker constant text := '  negativ as (';
  neu constant text := $s$  negativ_quellen as materialized (
    select n.user_id, n.tags
      from public.post_dislikes d
      join public.posts n on n.id = d.post_id
     where d.user_id = ich and d.created_at >= lern_ab
       and public.beitrag_lesbar(n.id) and not intern.blockiert_videos(ich, n.user_id)
  ),
  negativ as materialized ($s$;
  nach_person constant text := 'from public.post_dislikes d join public.posts n on n.id=d.post_id where d.user_id=ich and d.created_at>=lern_ab and n.user_id=k.user_id and public.beitrag_lesbar(n.id) and not intern.blockiert_videos(ich,n.user_id)';
  nach_tags constant text := 'from public.post_dislikes d join public.posts n on n.id=d.post_id where d.user_id=ich and d.created_at>=lern_ab and n.tags && k.tags and public.beitrag_lesbar(n.id) and not intern.blockiert_videos(ich,n.user_id)';
begin
  if position('negativ_quellen as materialized' in d) = 0 then
    if position(anker in d) = 0 or position(nach_person in d) = 0 or position(nach_tags in d) = 0
       or position('  gerechnet as (' in d) = 0 then
      raise exception 'Schema 204: Feed-Rang aus Schema 134/149 nicht gefunden';
    end if;
    d := replace(d, anker, neu);
    d := replace(d, nach_person, 'from negativ_quellen n where n.user_id = k.user_id');
    d := replace(d, nach_tags, 'from negativ_quellen n where n.tags && k.tags');
    d := replace(d, '  gerechnet as (', '  gerechnet as materialized (');
    execute d;
  end if;
end $$;

revoke execute on function public.feed_rang(uuid[], text) from public, anon;
grant execute on function public.feed_rang(uuid[], text) to authenticated;
