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

-- Spendenziel im Profil: bisher bekam jedes angemeldete Konto Summe und Zahl der
-- Spender, auch bei privatem oder blockiertem Profil. Jetzt keine Zeile, wenn das
-- Profil für den Fragenden nicht sichtbar ist. Sonst wie Schema 71.
create or replace function public.spendenstand(p_empfaenger uuid, p_seit timestamptz default null)
returns table (summe_cent bigint, spender integer)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(d.betrag_cent), 0)::bigint,
         count(distinct d.sender_id)::integer
    from public.donations d
   where d.empfaenger_id = p_empfaenger
     and (p_seit is null or d.created_at >= p_seit)
     and exists (
       select 1 from public.profiles p
        where p.id = p_empfaenger
          and p.spende is not null
          and p.spende <> ''
     )
  having auth.uid() is not null
     and public.konto_freigegeben()
     and public.profil_inhalt_sichtbar(p_empfaenger)
     and not public.blockiert_in(auth.uid(), p_empfaenger, 'videos');
$$;

revoke execute on function public.spendenstand(uuid, timestamptz) from public, anon;
grant execute on function public.spendenstand(uuid, timestamptz) to authenticated;

-- Beitrag löschen, der ohne Text in einem Community-Kanal geteilt ist: Der
-- Fremdschlüssel leert shared_post_id, Schema 93 merkt sich shared_post_weg.
-- Der CHECK (zuletzt Schema 90) kannte shared_post_weg nicht und brach das
-- Löschen des Beitrags mit 23514 ab.
alter table public.community_channel_messages drop constraint if exists kanalnachricht_nicht_leer;
alter table public.community_channel_messages add constraint kanalnachricht_nicht_leer check (
  coalesce(text, '') <> '' or media_url is not null or media_type is not null
  or place_id is not null or contact_user_id is not null or shared_post_id is not null
  or anruf_art is not null or ptt_sitzung or shared_post_weg is not null
);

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
