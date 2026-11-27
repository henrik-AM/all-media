-- 27.11.2026, Einstellungsfeedback 11.26, Kasten 3, Gegenprüfung Runde 1.
-- Eine neue Suchnummer gehört erst nach Besitznachweis zum Profil.
-- Das Umformatieren einer bereits hinterlegten Nummer ändert den Suchschlüssel nicht.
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
  bisher text;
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

  select phone into bisher from public.profiles where id = ich for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Dein Profil konnte nicht gefunden werden.');
  end if;

  if public.nummer_vergleichsform(bisher) <> public.nummer_vergleichsform(sauber)
     and not exists (
       select 1 from auth.users u
        where u.id = ich and u.phone_confirmed_at is not null
          and public.nummer_vergleichsform(u.phone) = public.nummer_vergleichsform(sauber)
     ) then
    return jsonb_build_object('ok', false, 'error', 'Bestätige die neue Telefonnummer zuerst per SMS.');
  end if;

  -- Der Eindeutigkeitsindex behandelt alle Konten gleich und schützt auch
  -- beim gleichzeitigen Speichern. Eine Nummernsuche ist hier überflüssig.
  begin
    update public.profiles
       set phone = sauber, updated_at = now()
     where id = ich
     returning phone into stand;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'Diese Nummer steht nicht zur Verfügung.');
    when raise_exception then
      if sqlerrm ~ '^Diese Telefonnummer ist (bis [0-9]{2}\.[0-9]{2}\.[0-9]{4} )?gesperrt[.]$' then
        return jsonb_build_object('ok', false, 'error', sqlerrm);
      end if;
      raise;
  end;

  if stand is null then
    return jsonb_build_object('ok', false, 'error', 'Dein Profil konnte nicht gefunden werden.');
  end if;
  return jsonb_build_object('ok', true, 'nummer', stand);
end;
$$;

revoke execute on function public.kontaktnummer_setzen(text) from public, anon, authenticated;
grant execute on function public.kontaktnummer_setzen(text) to authenticated;
