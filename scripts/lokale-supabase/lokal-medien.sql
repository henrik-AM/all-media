-- Medienadressen lokal (läuft nach testbestand-lokal.sql, einspielen.js). Nie gegen Live ausführen.
--
-- Schema 95 schreibt den Live-Host fest in medien_adresse() und medien_adresse_gueltig()
-- (CHECK *_eigener_eimer). Die Clients bauen Adressen aus SUPABASE_URL, lokal also
-- http://127.0.0.1:54321/… — ohne diese Datei scheitert jedes Hochladen (Story, Beitrag,
-- PTT, Insight) mit „violates check constraint …_eigener_eimer“.
-- Gültig bleibt auch der Live-Host (Zeilen werden spaltenweise umgeschrieben).
-- Bewusste Abweichung vom Live-Katalog (katalog-vergleich zeigt beide Funktionen).

create or replace function public.medien_adresse(pfad text)
returns text language sql immutable set search_path = public as $$
  select 'http://127.0.0.1:54321/storage/v1/object/public/media/' || pfad;
$$;

create or replace function public.medien_adresse_gueltig(adresse text)
returns boolean language sql immutable set search_path = public as $$
  select adresse is null
      or adresse ~ '^(http://127\.0\.0\.1:54321|https://ijztosbjfybdgotpdixw\.supabase\.co)/storage/v1/object/public/media/[a-z]+/[A-Za-z0-9._-]+$';
$$;
revoke execute on function public.medien_adresse_gueltig(text) from public, anon;
grant execute on function public.medien_adresse_gueltig(text) to authenticated;

-- Bestand aus den Schemadateien trägt den Live-Host: auf lokal umschreiben, damit
-- Vergleiche (medium_sichtbar u. a.) und CHECKs bei späteren UPDATEs passen.
-- Auslöser (spalten_fest, Bunny-Prüfung) dabei aus.
set local session_replication_role = replica;
do $$
declare c record; n bigint; summe bigint := 0;
begin
  for c in
    select table_schema s, table_name t, column_name k
      from information_schema.columns col
      join pg_class pc on pc.relname = col.table_name
      join pg_namespace pn on pn.oid = pc.relnamespace and pn.nspname = col.table_schema
     where col.table_schema = 'public' and col.data_type = 'text' and pc.relkind = 'r'
  loop
    execute format('update %I.%I set %I = replace(%I, %L, %L) where %I like %L',
      c.s, c.t, c.k, c.k,
      'https://ijztosbjfybdgotpdixw.supabase.co/storage/v1/object/public/media/',
      'http://127.0.0.1:54321/storage/v1/object/public/media/',
      c.k, 'https://ijztosbjfybdgotpdixw.supabase.co/storage/v1/object/public/media/%');
    get diagnostics n = row_count;
    summe := summe + n;
  end loop;
  raise notice 'lokal-medien: % Adressen umgeschrieben', summe;
end $$;
