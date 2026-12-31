-- Schema 203 (31.12.2026, Paket OF Allein 26): Eine neue Reaktion kann
-- nicht mehr zwischen die Reaktions- und Nachrichtensperren einer Löschung fallen.
-- Nach Schema 200 und 201; keine Änderung am Clientvertrag.

-- Das INSERT nimmt die Sperre vor dem Einfügen und vor einem möglichen
-- ON CONFLICT DO UPDATE. Der Leser bleibt der Aufrufer (mit seiner RLS).
create or replace function intern.kanalreaktion_einfuegen_sperren()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(
      pg_catalog.hashtext('all-media:kanalreaktion'), pg_catalog.hashtext(m.id::text) & 63)
    from public.community_channel_messages m
    where m.id = new.message_id and m.deleted_at is null;
  return new;
end $$;

revoke execute on function intern.kanalreaktion_einfuegen_sperren() from public, anon, authenticated;
drop trigger if exists reaktion_einfuegen_sperren on public.kanalnachricht_reaktionen;
create trigger reaktion_einfuegen_sperren before insert on public.kanalnachricht_reaktionen
  for each row execute function intern.kanalreaktion_einfuegen_sperren();

-- Erst neue Reaktionen ausschließen, dann bestehende Reaktionen vor der
-- Nachricht sperren. Direkte UPDATEs und DELETEs behalten ihre Reihenfolge.
create or replace function intern.kanalnachrichten_sperren(p_nachrichten uuid[], p_konto uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  fach integer;
begin
  -- Ein Fach kann mehrere Nachrichten schützen. Damit bleiben auch große
  -- Löschungen auf höchstens 64 zusätzliche Sperren begrenzt.
  for fach in select distinct pg_catalog.hashtext(id::text) & 63 as nr
      from unnest(p_nachrichten) as n(id) where id is not null order by nr loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('all-media:kanalreaktion'), fach);
  end loop;

  perform 1 from public.kanalnachricht_reaktionen r
    where r.message_id = any (p_nachrichten) or r.user_id = p_konto
    order by r.message_id, r.user_id for update;

  -- Verhindert, dass eine spätere Kaskade die Nachrichtensperre hochstufen muss.
  perform 1 from public.community_channel_messages x where x.id = any (p_nachrichten) order by x.id for update;
end $$;

revoke execute on function intern.kanalnachrichten_sperren(uuid[], uuid) from public, anon, authenticated;

-- Auch die Rücknahme und Moderation löschen Reaktionen zwischen zwei
-- Zeilensperren. Bestehende Rechte und jüngere Änderungen bleiben erhalten.
do $$
declare
  f regprocedure;
  d text;
  anker text;
  sperre text;
begin
  f := 'public.kanal_nachricht_zuruecknehmen(uuid,uuid)'::regprocedure;
  anker := 'perform 1 from public.kanalnachricht_reaktionen r';
  sperre := $s$perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('all-media:kanalreaktion'), pg_catalog.hashtext(x.id::text) & 63)
    from public.community_channel_messages x where x.id = p_nachricht
      and (x.sender_id = ich or exists (select 1 from public.community_channels c join public.communities m on m.id = c.community_id
                                         where c.id = x.channel_id and m.created_by = ich));
  $s$;
  d := pg_get_functiondef(f);
  if position('all-media:kanalreaktion' in d) = 0 then
    if position(anker in d) = 0 then raise exception 'Schema 203: Anker fehlt in %', f; end if;
    execute replace(d, anker, sperre || anker);
  end if;

  f := 'public.meldung_entscheiden(uuid,text,text,text,integer,text,boolean)'::regprocedure;
  anker := 'perform 1 from public.kanalnachricht_reaktionen z where z.message_id = r.target_id';
  sperre := $s$perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('all-media:kanalreaktion'), pg_catalog.hashtext(r.target_id::text) & 63);
        $s$;
  d := pg_get_functiondef(f);
  if position('all-media:kanalreaktion' in d) = 0 then
    if position(anker in d) = 0 then raise exception 'Schema 203: Anker fehlt in %', f; end if;
    execute replace(d, anker, sperre || anker);
  end if;
end $$;
