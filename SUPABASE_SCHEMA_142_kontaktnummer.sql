-- 27.11.2026, Einstellungsfeedback 11.26, Kasten 3: eigene Kontaktnummer speichern.
-- Der Ausdrucksindex für den Kontaktabgleich ruft telefonbuch_schluessel()
-- auf. Angemeldete Rollen erhalten dafür weiterhin kein EXECUTE. Die RPC
-- ändert ausschließlich die Zeile der eigenen freigegebenen Sitzung.
create or replace function public.kontaktnummer_setzen(p_nummer text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ich uuid := auth.uid();
  sauber text := regexp_replace(btrim(coalesce(p_nummer, '')), '[[:space:]]+', ' ', 'g');
  ziffern text := regexp_replace(sauber, '[^0-9]', '', 'g');
  stand text;
begin
  if ich is null or not coalesce(public.konto_freigegeben(), false) then
    return jsonb_build_object('ok', false, 'error', 'Für diese Änderung brauchst du ein freigegebenes Konto.');
  end if;

  if sauber ~ '[a-zA-Z]' or position('+' in sauber) > 1
     or length(ziffern) not between 6 and 18
     or length(public.nummer_vergleichsform(sauber)) < 6 then
    return jsonb_build_object('ok', false, 'error', 'Bitte gib eine gültige Telefonnummer ein.');
  end if;

  -- Dieselbe Suchbremse wie bei der bisherigen Nummernänderung. Der
  -- Eindeutigkeitsindex schützt auch bei gleichzeitigen Schreibvorgängen.
  if public.finde_per_nummer(sauber) is not null then
    return jsonb_build_object('ok', false, 'error', 'Diese Nummer gehört schon zu einem anderen Konto');
  end if;

  begin
    update public.profiles
       set phone = sauber, updated_at = now()
     where id = ich
     returning phone into stand;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'Diese Nummer steht nicht zur Verfügung.');
  end;

  if stand is null then
    return jsonb_build_object('ok', false, 'error', 'Dein Profil konnte nicht gefunden werden.');
  end if;
  return jsonb_build_object('ok', true, 'nummer', stand);
end;
$$;

revoke execute on function public.kontaktnummer_setzen(text) from public, anon, authenticated;
grant execute on function public.kontaktnummer_setzen(text) to authenticated;
