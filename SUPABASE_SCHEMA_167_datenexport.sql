-- Schema 167 · E16-13. Nach Schema 166 einspielen.
-- Dieselbe Eigentümer- und Spaltenliste für Auskunft und Größenprognose.
-- Der Export liefert alle passenden Zeilen dieser Liste, ohne die frühere
-- stille Grenze von 50.000 Zeilen je Tabelle. Die Schätzung liefert nur Bytes.

create or replace function intern.datenauskunft(p_schaetzung boolean)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog
as $$
declare
  ich      uuid := auth.uid();
  ergebnis jsonb;
  eintrag  record;
  teil     jsonb;
  anzahl   bigint;
  mittel   numeric;
  bytes    bigint := 4096;
begin
  if ich is null then
    raise exception 'Nicht angemeldet';
  end if;

  if not p_schaetzung then
    ergebnis := jsonb_build_object(
      'erstellt_am', now(),
      'hinweis',
        'Auskunft nach Artikel 15 und 20 DSGVO. Enthalten ist, was zu diesem Konto gespeichert ist. '
        'Nachrichten anderer Menschen sind deren Daten und stehen deshalb nicht darin — auch nicht aus '
        'gemeinsamen Chats. Verschlüsselte Nachrichten stehen hier nur als Chiffre; lesbar sind sie '
        'nur auf deinen Geräten.',
      'konto', (select jsonb_build_object('email', u.email, 'angelegt', u.created_at,
                                          'letzte_anmeldung', u.last_sign_in_at)
                  from auth.users u where u.id = ich),
      'profil', (select to_jsonb(p) - 'demo' from public.profiles p where p.id = ich),
      'alter_und_eltern', (select to_jsonb(k) from public.konto_alter k where k.user_id = ich),
      'meine_kinder', coalesce((select jsonb_agg(jsonb_build_object('konto', k.user_id, 'status', k.status))
                                  from public.konto_alter k where k.eltern_id = ich), '[]'::jsonb),
      'telefonbuch_abgleich_anzahl', (select count(*) from public.telefonbuch t where t.user_id = ich),
      'profilaufrufe_gesamt', (select count(*) from public.profile_views pv where pv.profile_id = ich),
      'einstellungen', coalesce((select jsonb_object_agg(s.schluessel, s.wert)
                                   from public.user_settings s where s.user_id = ich), '{}'::jsonb)
    );
  end if;

  for eintrag in
    select * from (values
      ('beitraege',            'posts',                   'user_id',     '{demo}'::text[]),
      ('storys',               'stories',                 'user_id',     '{demo}'),
      ('kommentare',           'comments',                'user_id',     '{}'),
      ('eigene_nachrichten',   'messages',                'sender_id',   '{demo}'),
      ('community_nachrichten','community_channel_messages','sender_id', '{}'),
      ('push_to_talk',         'ptt_messages',            'sender_id',   '{}'),
      ('chats',                'chat_members',            'user_id',     '{}'),
      ('kontakte',             'contacts',                'user_id',     '{}'),
      ('folge_ich',            'follows',                 'follower_id', '{}'),
      ('communitys',           'community_members',       'user_id',     '{}'),
      ('communitys_erstellt',  'communities',             'created_by',  '{demo}'),
      ('likes',                'post_likes',              'user_id',     '{}'),
      ('kommentar_likes',      'comment_likes',           'user_id',     '{}'),
      ('story_likes',          'story_likes',             'user_id',     '{}'),
      ('story_aufrufe',        'story_views',             'user_id',     '{}'),
      ('reposts',              'reposts',                 'user_id',     '{}'),
      ('gespeichert',          'saves',                   'user_id',     '{}'),
      ('sammlungen',           'sammlungen',              'user_id',     '{}'),
      ('sammlung_beitraege',   'sammlung_beitraege',      'user_id',     '{}'),
      ('geteilt',              'shares',                  'shared_by',   '{}'),
      ('an_mich_geteilt',      'shares',                  'shared_to',   '{}'),
      ('reaktionen',           'message_reactions',       'user_id',     '{}'),
      ('markierte_nachrichten','message_stars',           'user_id',     '{}'),
      ('umfragen',             'polls',                   'user_id',     '{}'),
      ('umfrage_stimmen',      'poll_votes',              'user_id',     '{}'),
      ('markierungen_von_mir', 'markierungen',            'von_id',      '{}'),
      ('markierungen_von_mir_in_beitraegen','post_tags',  'user_id',     '{}'),
      ('markierungen_in_storys','story_tags',             'user_id',     '{}'),
      ('blockiert',            'blocks',                  'user_id',     '{}'),
      ('stummgeschaltet',      'mutes',                   'user_id',     '{}'),
      ('kein_interesse',       'kein_interesse',          'user_id',     '{}'),
      ('vorschlag_entfernt',   'vorschlag_entfernt',      'user_id',     '{}'),
      ('feed_lenkung',         'feed_lenkung',            'user_id',     '{}'),
      ('feed_neustart',        'feed_neustart',           'user_id',     '{}'),
      ('impressionen',         'post_impressions',        'user_id',     '{}'),
      ('profile_angesehen',    'profile_views',           'viewer_id',   '{}'),
      ('sichtbarkeit',         'visibility_settings',     'user_id',     '{}'),
      ('sichtbarkeit_ausnahmen','visibility_exceptions',  'user_id',     '{}'),
      ('benachrichtigungen_profile','post_notify',        'user_id',     '{}'),
      ('mitteilungen',         'notifications',           'user_id',     '{}'),
      ('online_zuletzt',       'presence',                'user_id',     '{}'),
      ('geraeteschluessel',    'krypto_schluessel',       'user_id',     '{}'),
      ('bildschirmzeit_regeln','bildschirmzeit_regeln',   'user_id',     '{}'),
      ('bildschirmzeit_nutzung','bildschirmzeit_nutzung', 'user_id',     '{}'),
      ('bildschirmzeit_freigaben','bildschirmzeit_freigaben','user_id',  '{}'),
      ('zahlungsmethoden',     'zahlungsmethoden',        'user_id',     '{anbieter_token}'),
      ('spenden_gesendet',     'donations',               'sender_id',   '{}'),
      ('spenden_erhalten',     'donations',               'empfaenger_id','{}'),
      ('spendencode_protokoll','spendencode_protokoll',   'user_id',     '{}'),
      ('insights_gesendet',    'insights',                'sender_id',   '{}'),
      ('insights_erhalten',    'insight_recipients',      'user_id',     '{}'),
      ('insight_ziele',        'insight_targets',         'user_id',     '{}'),
      ('insight_serien_a',     'insight_streaks',         'user_a',      '{}'),
      ('insight_serien_b',     'insight_streaks',         'user_b',      '{}'),
      ('standortanfragen',     'location_requests',       'sender_id',   '{}'),
      ('standortanfragen_an_mich','location_requests',    'ziel_id',     '{}'),
      ('telefonbuch_abgleiche','telefonbuch_abgleiche',   'user_id',     '{}'),
      ('nummer_suchen',        'nummer_treffer',          'nutzer',      '{}'),
      ('angeheftete_freunde',  'friend_pins',             'user_id',     '{}'),
      ('stream_kommentare',    'stream_comments',         'user_id',     '{}'),
      ('meldungen_von_mir',    'reports',                 'reported_by', '{beleg,entfernte_zeile,entschieden_von,mitteilung_zurueck}'),
      ('sperren_gegen_mich',   'profile_bans',            'user_id',     '{}'),
      ('beschwerden',          'beschwerden',             'von',         '{entschieden_von}'),
      ('freundschaften',       'freundschaften',          'von',         '{}'),
      ('unterthema_mitgliedschaften', 'unterthema_mitglieder', 'user_id', '{}'),
      ('enge_freunde',         'enge_freunde',           'user_id',     '{}'),
      ('video_gefaellt_nicht', 'post_dislikes',          'user_id',     '{}'),
      ('instants_gesendet',    'instants',               'absender',    '{bild_pfad}'),
      ('instant_oeffnungen',   'instant_empfaenger',     'empfaenger',  '{}'),
      ('einladungen',          'einladungen',             'erstellt_von','{}'),
      -- Schema 106: welcher Fassung zugestimmt (auch durch die Eltern).
      ('einwilligungen',       'einwilligungen',          'user_id',     '{}')
    ) as t(schluessel, tabelle, spalte, ohne)
  loop
    if to_regclass('public.' || eintrag.tabelle) is null
       or not exists (select 1 from information_schema.columns c
                       where c.table_schema = 'public' and c.table_name = eintrag.tabelle
                         and c.column_name = eintrag.spalte) then
      continue;
    end if;
    if p_schaetzung then
      -- Nur eine Stichprobe in Bytes und eine Anzahl; keine Auskunft erzeugen.
      execute format('select count(*) from public.%I where %I = $1', eintrag.tabelle, eintrag.spalte)
        into anzahl using ich;
      if anzahl > 0 then
        execute format(
          'select avg(octet_length((to_jsonb(t) - $2)::text)) from (select * from public.%I where %I = $1 limit 32) t',
          eintrag.tabelle, eintrag.spalte)
          into mittel using ich, eintrag.ohne;
        bytes := bytes + ceil(anzahl * (coalesce(mittel, 256) + 32));
      end if;
    else
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t) - $2), ''[]''::jsonb) from public.%I t where %I = $1',
        eintrag.tabelle, eintrag.spalte)
        into teil using ich, eintrag.ohne;
      ergebnis := ergebnis || jsonb_build_object(eintrag.schluessel, teil);
    end if;
  end loop;

  if p_schaetzung then
    return jsonb_build_object('json_bytes', bytes);
  end if;

  -- Entscheidungen über mich (Art. 17 DSA), ohne Beleg und ohne Moderator.
  -- Ohne zurückgestellte (Codex-Fund F3, 31.10.2026): Solange die Begründung
  -- wegen Ermittlungen wartet (reports.mitteilung_zurueck, Schema 102),
  -- steht die Entscheidung hier so wenig wie in
  -- mich_betreffende_entscheidungen() — sonst ließe sich die Zurückstellung
  -- (Art. 15 Abs. 4 DSGVO i. V. m. § 34 BDSG, Art. 18 DSA) per Auskunft umgehen.
  if to_regclass('public.reports') is not null
     and exists (select 1 from information_schema.columns where table_name = 'reports' and column_name = 'ziel_profil') then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''art'', target_type, ''massnahme'', massnahme,
               ''begruendung'', begruendung, ''grundlage'', grundlage, ''am'', entschieden_am)), ''[]''::jsonb)
               from public.reports where ziel_profil = $1 and massnahme is not null
                and (to_jsonb(reports) ->> ''mitteilung_zurueck'') is null'
      into teil using ich;
    ergebnis := ergebnis || jsonb_build_object('entscheidungen_ueber_mich', teil);
  end if;

  return ergebnis;
end $$;
revoke execute on function intern.datenauskunft(boolean) from public, anon, authenticated;

create or replace function public.meine_daten()
returns jsonb language sql stable security definer set search_path = ''
as $$ select intern.datenauskunft(false) $$;
revoke execute on function public.meine_daten() from public, anon;
grant execute on function public.meine_daten() to authenticated;

create or replace function public.meine_daten_groesse()
returns jsonb language sql stable security definer set search_path = ''
as $$ select intern.datenauskunft(true) $$;
revoke execute on function public.meine_daten_groesse() from public, anon;
grant execute on function public.meine_daten_groesse() to authenticated;
