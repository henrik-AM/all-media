-- =====================================================================
-- SUPABASE_SCHEMA_151_profiltexte_entziehen.sql — 03.12.2026
--
-- Einstellungsfeedback 11.26, Kasten 6.2 (E16-6), zweiter Teil zu 150.
-- Profiltexte about (Messenger-Info) und bio (Profiltext Videos/Communitys)
-- sind für Clients nicht mehr direkt lesbar; sie kommen nur noch über
-- profil_texte() (Schema 150), das die Einstellung „Info sichtbar für"
-- je Bereich anwendet. Die Nummernsuche gibt about ebenso nur nach der
-- Einstellung heraus.
--
-- EINSPIELEN ERST MIT DER AUSLIEFERUNG: ältere Clients lesen about/bio in
-- PROFIL_SPALTEN und bekämen 42501 auf jede Profilabfrage.
--
-- Idempotent, ohne begin/commit. Hängt ab von 148, 150.
-- =====================================================================

-- Spalten entziehen.
revoke select (about, bio) on public.profiles from authenticated, anon;

-- Nummernsuche gibt die Messenger-Info nur nach der Einstellung heraus.
do $$
declare d text := pg_get_functiondef('public.finde_per_nummer(text)'::regprocedure);
begin
  if position('info_messenger' in d) = 0 then
    d := replace(d, 'p.privat, p.about',
                    'p.privat, case when public.sichtbar_fuer(p.id, ''info_messenger'', ich) then p.about end as about');
    if position('info_messenger' in d) = 0 then
      raise exception 'finde_per_nummer: Spaltenliste nicht gefunden';
    end if;
    execute d;
  end if;
end $$;


do $$
begin
  if has_column_privilege('authenticated', 'public.profiles', 'about', 'select')
     or has_column_privilege('authenticated', 'public.profiles', 'bio', 'select') then
    raise exception 'about/bio sind noch direkt lesbar';
  end if;
  if pg_get_functiondef('public.finde_per_nummer(text)'::regprocedure) not like '%info_messenger%' then
    raise exception 'finde_per_nummer gibt about ungeprüft heraus';
  end if;
end $$;
