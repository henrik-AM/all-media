-- =====================================================================
-- SUPABASE_SCHEMA_181_altkonten_geburtsdatum.sql — 23.12.2026
--
-- Kasten G15-2, A4: Konten von vor Schema 52 haben nie ein Geburtsdatum
-- angegeben und galten als frei. Sie werden einmal gefragt (Sperrbildschirm
-- „Geburtsdatum fehlt“, geburtsdatum_nachtragen) und ruhen bis dahin.
--
-- ⚠️ WIRKT SOFORT AUF ECHTE KONTEN (live 23.12.2026: 6 Personen ohne Datum). Bis
-- zur Eingabe sehen sie nichts und sind für andere nicht auffindbar.
-- Die Beispielprofile (@anna, @bob …, ohne Anmeldung) gehören niemandem und
-- bleiben frei, sonst wären Beispielchats und -beiträge für alle leer.
-- Henriks Ja: 23.12.2026. Nach 178 und nach der App einspielen.
-- Prüfkonten haben seit 178 ein Datum. Probe: app/test/_probe181.js
-- =====================================================================
insert into public.konto_alter (user_id, land, mindestalter, status)
select p.id, g.land, g.mindestalter,
       case when u.email like '%@beispiel.all-media.app' then 'frei' else 'ohne_datum' end
  from public.profiles p
  join auth.users u on u.id = p.id
 cross join lateral public.altersgrenze_fuer(p.phone) g
 where not public.ist_testkonto(p.id)
-- Auch eine schon vorhandene freie Zeile ohne Datum (abgeschlossene Altersprüfung) wird gefragt.
on conflict (user_id) do update set status = 'ohne_datum'
 where konto_alter.geburtsdatum is null and konto_alter.status = 'frei' and excluded.status = 'ohne_datum';

-- Läuft gerade eine Prüfung, führt auch ihr Ende zur Datumsfrage statt zu „frei“.
update public.alter_pruefungen a set vorher = 'ohne_datum'
  from public.konto_alter k join auth.users u on u.id = k.user_id
 where a.user_id = k.user_id and a.ergebnis is null and a.vorher = 'frei' and k.geburtsdatum is null
   and u.email not like '%@beispiel.all-media.app' and not public.ist_testkonto(k.user_id);

-- Eine fehlende Zeile heißt ab jetzt „nicht gefragt“, nicht mehr „frei“.
CREATE OR REPLACE FUNCTION public.konto_stand(p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case
             when k.status = 'alter_pruefen' then 'alter_pruefen'
             when k.status = 'frei' then 'frei'
             when k.geburtsdatum is not null
                  and public.alter_in_jahren(k.geburtsdatum) >= k.mindestalter then 'frei'
             else k.status
           end
      from public.konto_alter k
     where k.user_id = p_user
  ), 'ohne_datum');
$function$;

CREATE OR REPLACE FUNCTION public.mein_kontostand()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when auth.uid() is null then jsonb_build_object('stand', 'abgemeldet')
    else coalesce((
      select jsonb_build_object(
               'stand', public.konto_stand(k.user_id),
               'land', g.name,
               'mindestalter', k.mindestalter,
               'eltern', (select handle from public.profiles where id = k.eltern_id),
               'angefragt_am', k.angefragt_am,
               'geburtsdatum', k.geburtsdatum,
               'pruefung', case when k.status = 'alter_pruefen' then (
                 select jsonb_build_object('seit', a.seit, 'begruendung', a.begruendung,
                                           'antwort', a.antwort, 'antwort_am', a.antwort_am,
                                           'geprueft', a.geprueft_text, 'geprueft_am', a.geprueft_am)
                   from public.alter_pruefungen a
                  where a.user_id = k.user_id and a.ergebnis is null) end
             )
        from public.konto_alter k
        left join public.altersgrenzen g on g.land = k.land
       where k.user_id = auth.uid()
    ), jsonb_build_object('stand', 'ohne_datum'))
  end;
$function$;
