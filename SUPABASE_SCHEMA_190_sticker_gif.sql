-- ===========================================================================
--  All Media — Schema 190: Eigene Sticker, Altersgrenze der GIF-Suche
--  Messenger-Feedback (Dezember 2026) Kasten 7 · Stand 25.12.2026
--
--  1. sticker_sammlung: die eigene Sammlung (Foto und Form). Nur die eigenen
--     Zeilen, höchstens 100 je Konto. Verschickt wird immer eine Kopie der
--     Datei, darum hängt keine Nachricht an der Sammlung.
--  2. gif_suche_erlaubt(): Ab 16 laut hinterlegtem Geburtsdatum. Ohne
--     Geburtsdatum, wartend oder abgelehnt: nein. Der Server gibt den
--     Schlüssel für KLIPY nur nach diesem Ja heraus (web/server/gif.js).
--  3. medium_sichtbar, bunny_medium_referenziert, Datenauskunft und
--     Zurücksetzen kennen die Sammlung. Kontolöschung: Zeilen über den
--     Fremdschlüssel, Dateien über Schema 177 (Eigentümer der Datei).
--  4. Datenschutz Fassung 8.
--
--  Nach 189, VOR Server und App. Idempotent, ohne begin/commit.
--  Wird eine Datei mit medium_sichtbar, bunny_medium_referenziert,
--  datenauskunft oder zuruecksetzen neu eingespielt → Abschnitt 3 nachziehen.
-- ===========================================================================

-- ------------------------------------------------------------ 1. Sammlung --

create table if not exists public.sticker_sammlung (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  media_url  text not null,
  form       text not null default 'rund' check (form in ('eckig', 'rund', 'kreis')),
  created_at timestamptz not null default now(),
  unique (user_id, media_url),
  constraint sticker_media_url_eigener_eimer check (public.medien_adresse_gueltig(media_url)),
  -- Offene Bilddatei: Eine verschlossene (.amk/.dok) ließe sich hier nie öffnen.
  constraint sticker_media_url_bild check (media_url ~ '/messages/[^/]+\.(jpg|png|webp)$' and media_url !~ '\.(amk|dok)\.')
);
create index if not exists sticker_sammlung_user on public.sticker_sammlung (user_id, created_at desc);

alter table public.sticker_sammlung enable row level security;
revoke all on public.sticker_sammlung from public, anon, authenticated;
grant select, insert, delete on public.sticker_sammlung to authenticated;

drop policy if exists nur_freigegebene on public.sticker_sammlung;
create policy nur_freigegebene on public.sticker_sammlung as restrictive for all to authenticated
  using ((select public.konto_freigegeben())) with check ((select public.konto_freigegeben()));
drop policy if exists "Eigene Sticker lesen" on public.sticker_sammlung;
create policy "Eigene Sticker lesen" on public.sticker_sammlung for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Eigene Sticker anlegen" on public.sticker_sammlung;
create policy "Eigene Sticker anlegen" on public.sticker_sammlung for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "Eigene Sticker loeschen" on public.sticker_sammlung;
create policy "Eigene Sticker loeschen" on public.sticker_sammlung for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function intern.sticker_grenze() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Zwei Geräte gleichzeitig: nacheinander zählen.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 190));
  if (select count(*) from public.sticker_sammlung where user_id = new.user_id) >= 100 then
    raise exception 'Deine Sammlung ist voll (100 Sticker). Lösche zuerst einen.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function intern.sticker_grenze() from public, anon, authenticated;
drop trigger if exists sticker_grenze on public.sticker_sammlung;
create trigger sticker_grenze before insert on public.sticker_sammlung
  for each row execute function intern.sticker_grenze();
drop trigger if exists medienreferenz_pruefen on public.sticker_sammlung;
create trigger medienreferenz_pruefen before insert or update of media_url on public.sticker_sammlung
  for each row execute function public.medienreferenz_pruefen('media_url');

-- ------------------------------------------- 2. Altersgrenze der GIF-Suche --

create or replace function public.gif_suche_erlaubt() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.konto_freigegeben() and coalesce((
    select k.status = 'frei' and k.geburtsdatum is not null and public.alter_in_jahren(k.geburtsdatum) >= 16
      from public.konto_alter k where k.user_id = auth.uid()), false);
$$;
revoke execute on function public.gif_suche_erlaubt() from public, anon;
grant  execute on function public.gif_suche_erlaubt() to authenticated;

-- --------------------- 3. Sichtbarkeit, Verweise, Auskunft, Zurücksetzen --

do $$
declare d text;
begin
  d := pg_get_functiondef('public.medium_sichtbar(text)'::regprocedure);
  if position('sticker_sammlung' in d) = 0 then
    d := replace(d, 'or exists (select 1 from public.sammlungen where titelbild_url = adresse)',
      'or exists (select 1 from public.sticker_sammlung where media_url = adresse)' || chr(10) ||
      '    or exists (select 1 from public.sammlungen where titelbild_url = adresse)');
    if position('sticker_sammlung' in d) = 0 then raise exception 'medium_sichtbar: Anker nicht gefunden'; end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.bunny_medium_referenziert(text)'::regprocedure);
  if position('sticker_sammlung' in d) = 0 then
    d := replace(d, 'or exists(select 1 from public.sammlungen where',
      'or exists(select 1 from public.sticker_sammlung where media_url=public.medien_adresse(p_pfad))' || chr(10) ||
      '    or exists(select 1 from public.sammlungen where');
    if position('sticker_sammlung' in d) = 0 then raise exception 'bunny_medium_referenziert: Anker nicht gefunden'; end if;
    execute d;
  end if;

  d := pg_get_functiondef('intern.datenauskunft(boolean)'::regprocedure);
  if position('sticker_sammlung' in d) = 0 then
    d := replace(d, '(''standortanfragen_an_mich'',',
      '(''sticker'', ''sticker_sammlung'', ''user_id'', ''{}''),' || chr(10) || '      (''standortanfragen_an_mich'',');
    if position('sticker_sammlung' in d) = 0 then raise exception 'datenauskunft: Anker nicht gefunden'; end if;
    execute d;
  end if;

  d := pg_get_functiondef('public.zuruecksetzen(uuid)'::regprocedure);
  if position('sticker_sammlung' in d) = 0 then
    d := regexp_replace(d, '(\n\s*delete from public\.location_requests)', E'\n  delete from public.sticker_sammlung where user_id = ziel;\\1');
    if position('sticker_sammlung' in d) = 0 then raise exception 'zuruecksetzen: Anker nicht gefunden'; end if;
    execute d;
  end if;
end $$;

-- ------------------------------------------------ 4. Datenschutz Fassung 8 --

insert into public.rechtstext_fassungen (dokument, version, pruefsumme, art, gilt_ab) values
  ('datenschutz', 8, '8afa3ed9b707d6a6', 'kenntnis', '2026-12-25')
on conflict (dokument, version) do nothing;

-- Nur Prüfkonten; echte Konten bestätigen selbst.
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select e.user_id, f.dokument, f.version, f.pruefsumme, f.art, e.user_id, 'altbestand'
  from public.einwilligungen e
  join public.rechtstext_fassungen f on f.dokument = 'datenschutz' and f.version = 8
 where e.dokument = 'datenschutz' and e.version = 7 and e.art = 'kenntnis'
   and public.ist_testkonto(e.user_id)
   and not exists (select 1 from public.einwilligungen x
                    where x.user_id = e.user_id and x.dokument = 'datenschutz' and x.version = 8)
 group by e.user_id, f.dokument, f.version, f.pruefsumme, f.art;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_table_privilege('anon', 'public.sticker_sammlung', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.sticker_sammlung', 'update')
     or has_function_privilege('anon', 'public.gif_suche_erlaubt()', 'execute') then
    raise exception 'Schema 190: Rechte zu weit';
  end if;
end $$;
