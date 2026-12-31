-- Schema 203 (31.12.2026, Paket OF Allein 26): Eine neue Reaktion kann
-- nicht zwischen die Reaktions- und Nachrichtensperren einer Kontolöschung fallen.
-- Nach Schema 200 und 201. App und Website nutzen weiterhin dieselben Abfragen.

-- Ein INSERT nimmt die gemeinsame Sperre vor allen Reaktionszeilen, auch bei
-- ON CONFLICT DO UPDATE. Gewöhnliche INSERTs können gleichzeitig weiterlaufen.
create or replace function intern.kanalreaktion_einfuegen_sperren()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(203, 1);
  return null;
end $$;

revoke execute on function intern.kanalreaktion_einfuegen_sperren() from public, anon, authenticated;
drop trigger if exists reaktion_einfuegen_sperren on public.kanalnachricht_reaktionen;
create trigger reaktion_einfuegen_sperren before insert on public.kanalnachricht_reaktionen
  for each statement execute function intern.kanalreaktion_einfuegen_sperren();

-- Die seltene Kontolöschung nimmt dieselbe Sperre exklusiv, bevor sie
-- Meldungen, Communitys oder Nachrichten sperrt. Die eine Sperre reicht
-- unabhängig von der Anzahl der Nachrichten oder gleichzeitig löschenden Konten.
do $$
declare
  f constant regprocedure := 'public.konto_loeschen_ausfuehren(uuid)'::regprocedure;
  d text := pg_get_functiondef(f);
  anker constant text := 'perform 1 from public.reports r where ich in (r.ziel_profil, r.reported_by, r.entschieden_von)';
begin
  if position('pg_advisory_xact_lock(203, 1)' in d) = 0 then
    if position(anker in d) = 0 then raise exception 'Schema 203: Kontolöschung aus Schema 200 fehlt'; end if;
    execute replace(d, anker, 'perform pg_catalog.pg_advisory_xact_lock(203, 1);' || chr(10) || '  ' || anker);
  end if;
end $$;

revoke execute on function public.konto_loeschen_ausfuehren(uuid) from public, anon, authenticated;
