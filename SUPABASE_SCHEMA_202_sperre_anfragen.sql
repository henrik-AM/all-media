-- ===========================================================================
--  SUPABASE_SCHEMA_202_sperre_anfragen.sql — OF Gemeinsam 6
--  29.12.2026
-- ===========================================================================
--
--  Henrik am 29.12.2026 auf „Sollen gesperrte Konten auch keine Beitritts-
--  und Freundschaftsanfragen mehr senden dürfen?": „Ja."
--
--  Bis hierher galt nicht_gesperrt (102) auf beiden Tabellen nicht (so stand
--  es im Kopf von 98). Jetzt dieselbe einschränkende INSERT-Regel wie auf
--  posts, comments, messages …: Wer eine laufende Sperre „alles" hat, kann
--    - keiner privaten Community eine Beitrittsanfrage stellen,
--    - niemanden befreunden, weder als Anfrage (privates Profil) noch sofort
--      (öffentliches Profil): Beides ist dasselbe INSERT.
--
--  Bleibt wie bisher: lesen, eigene Anfragen zurückziehen, eingegangene
--  annehmen oder ablehnen, Freundschaften beenden. Offene Anfragen aus der
--  Zeit vor der Sperre bleiben stehen.
--
--  Keine neue Tabelle, Funktion oder Rechte. Nach 97, 98 und 102. Verträgt
--  den alten Code: Der meldet nur einen ungenauen Satz.
--  102 neu eingespielt ändert hier nichts (seine Schleife kennt die beiden
--  Tabellen nicht).
-- ===========================================================================

drop policy if exists nicht_gesperrt on public.community_beitrittsanfragen;
create policy nicht_gesperrt on public.community_beitrittsanfragen
  as restrictive for insert to authenticated
  with check ((select public.nicht_gesperrt()));

drop policy if exists nicht_gesperrt on public.freundschaften;
create policy nicht_gesperrt on public.freundschaften
  as restrictive for insert to authenticated
  with check ((select public.nicht_gesperrt()));

do $$
begin
  if (select count(*) from pg_policies
       where schemaname = 'public' and policyname = 'nicht_gesperrt'
         and tablename in ('community_beitrittsanfragen', 'freundschaften')
         and permissive = 'RESTRICTIVE' and cmd = 'INSERT') <> 2 then
    raise exception 'Schema 202: Regel nicht_gesperrt fehlt';
  end if;
end $$;
