-- ===========================================================================
--  All Media — Schema 201: Codex-Befunde zum Messenger-Feedback (Dezember 2026) Kasten 5
--  Stand 27.12.2026
--
--  1. chat_leeren_geprueft(): „Vorjahre leeren“ nach dem Export. Kam seitdem eine
--     Nachricht dazu oder wurde eine bearbeitet, bricht es ab; Prüfen und Leeren sind
--     eine Transaktion.
--  2. nachricht_mit_kuverts(): verschlüsselte Nachricht und Schlüssel zusammen oder
--     gar nicht. Ein zweiter Versuch mit derselben Kennung legt nichts Zweites an.
--  3. kontaktbild_upload_abschliessen(): Ein hochgeladenes Kontaktbild ist sofort
--     zum Aufräumen vorgemerkt, nicht erst durch einen zweiten Aufruf der App.
--  4. Kontolöschung sperrt Kontakte beider Richtungen in fester Reihenfolge.
--
--  Nach 199 (und 200), VOR Server und App. Idempotent, ohne begin/commit.
--  Wird intern.medien_zum_loeschen_vormerken neu eingespielt → 191 und diese Datei erneut.
-- ===========================================================================

-- ------------------------------------------------ 1. Leeren nach dem Export --

/**
 * p_stand: { Nachrichten-ID: Zeitpunkt der letzten Bearbeitung oder null }, alles, was der Export
 * geladen hat, auch was er auslässt (selbstlöschend, zurückgenommen).
 */
create or replace function public.chat_leeren_geprueft(p_chat uuid, p_bis timestamptz, p_stand jsonb)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  ich uuid := auth.uid();
  strich timestamptz;
begin
  if ich is null or not public.konto_freigegeben()
     or not exists (select 1 from public.chat_members m where m.chat_id = p_chat and m.user_id = ich) then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if p_bis is null or p_stand is null or jsonb_typeof(p_stand) <> 'object' then
    raise exception 'Der Stand des Exports fehlt.' using errcode = '22023';
  end if;
  -- Wartet auf jede laufende Zustellung (FOR KEY SHARE des Fremdschlüssels); bis zum Ende dieser
  -- Transaktion kommt nichts dazu, und niemand ändert etwas.
  perform 1 from public.chats c where c.id = p_chat for update;
  perform 1 from public.messages m where m.chat_id = p_chat and m.created_at <= p_bis order by m.id for share;
  if exists (
    select 1 from jsonb_each_text(p_stand) as s(id, bearbeitet)
      join public.messages m on m.id = s.id::uuid and m.chat_id = p_chat
     where m.deleted_at is null and m.edited_at is distinct from nullif(s.bearbeitet, '')::timestamptz) then
    raise exception 'Im Chat hat sich seitdem etwas geändert.' using errcode = 'PT409';
  end if;
  -- Was dieses Konto sieht (wie chat_speicher, 187), aber nicht geladen hat.
  select m.geleert_bis into strich from public.chat_members m where m.chat_id = p_chat and m.user_id = ich;
  if exists (
    select 1 from public.messages m
     where m.chat_id = p_chat and m.created_at <= p_bis and (strich is null or m.created_at > strich)
       and m.deleted_at is null and (m.selbstloeschung_am is null or m.selbstloeschung_am > now())
       and not exists (select 1 from public.nachrichten_verborgen v where v.message_id = m.id and v.user_id = ich)
       and not p_stand ? m.id::text) then
    raise exception 'Im Chat hat sich seitdem etwas geändert.' using errcode = 'PT409';
  end if;
  return public.chat_leeren(p_chat, p_bis);
end $$;
revoke execute on function public.chat_leeren_geprueft(uuid, timestamptz, jsonb) from public, anon;
grant  execute on function public.chat_leeren_geprueft(uuid, timestamptz, jsonb) to authenticated;

-- ------------------------------------------ 2. Nachricht samt Schlüsseln --

/*
 * Mit den Rechten des Aufrufers: Es gelten dieselben Regeln und Auslöser wie beim
 * einzelnen Einfügen. Ohne Schlüssel kann niemand die Nachricht lesen; bisher
 * musste die App sie dann wieder löschen, und vor der Annahme einer Anfrage
 * zählte sie trotzdem (Schema 199).
 */
create or replace function public.nachricht_mit_kuverts(p_nachricht jsonb, p_kuverts jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  n public.messages := jsonb_populate_record(null::public.messages, p_nachricht);
  v_am timestamptz;
begin
  if auth.uid() is null or n.sender_id is distinct from auth.uid() then
    raise exception 'Nicht erlaubt' using errcode = '42501';
  end if;
  if coalesce(n.krypto, 0) = 0 or p_kuverts is null or jsonb_typeof(p_kuverts) <> 'array' or jsonb_array_length(p_kuverts) = 0 then
    raise exception 'Schlüssel fehlen' using errcode = '22023';
  end if;
  n.id := coalesce(n.id, gen_random_uuid());
  -- Der erste Versuch kam an, nur seine Antwort nicht.
  select m.created_at into v_am from public.messages m
   where m.id = n.id and m.sender_id = n.sender_id and m.chat_id = n.chat_id;
  if not found then
    insert into public.messages (id, chat_id, sender_id, text, chiffre, krypto, krypto_nonce, krypto_gesendet_am, absender_schluessel,
        media_url, media_type, place_id, contact_user_id, reply_to, quote_of, file_name, file_size, reply_to_story, shared_post_id, forwarded_from)
      values (n.id, n.chat_id, n.sender_id, n.text, n.chiffre, n.krypto, n.krypto_nonce, n.krypto_gesendet_am, n.absender_schluessel,
        n.media_url, n.media_type, n.place_id, n.contact_user_id, n.reply_to, n.quote_of, n.file_name, n.file_size, n.reply_to_story, n.shared_post_id, n.forwarded_from)
      returning created_at into v_am;
    insert into public.message_keys (message_id, schluessel_id, nonce, chiffre)
      select n.id, k.schluessel_id, k.nonce, k.chiffre
        from jsonb_to_recordset(p_kuverts) as k(schluessel_id uuid, nonce text, chiffre text);
  end if;
  return jsonb_build_object('id', n.id, 'created_at', v_am);
end $$;
revoke execute on function public.nachricht_mit_kuverts(jsonb, jsonb) from public, anon;
grant  execute on function public.nachricht_mit_kuverts(jsonb, jsonb) to authenticated;

-- ------------------------------------------------ 3. Kontaktbild hochladen --

/** Wie medien_upload_abschliessen (180). Zeigt nach einer Stunde nichts auf die Datei, räumt der Server sie weg. */
create or replace function public.kontaktbild_upload_abschliessen(
  p_pfad text, p_owner uuid, p_typ text, p_bytes bigint, p_sha256 text, p_sekunden double precision default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_pfad not like 'avatars/%' then raise exception 'Kein Kontaktbild' using errcode = '22023'; end if;
  if not public.medien_upload_abschliessen(p_pfad, p_owner, p_typ, p_bytes, p_sha256, p_sekunden) then return false; end if;
  insert into public.medien_loeschauftraege (pfad, bunny, frist, hochladen_bis)
    values (p_pfad, true, true, now() + interval '1 hour') on conflict (pfad) do nothing;
  return true;
end $$;
revoke execute on function public.kontaktbild_upload_abschliessen(text, uuid, text, bigint, text, double precision) from public, anon, authenticated;
grant  execute on function public.kontaktbild_upload_abschliessen(text, uuid, text, bigint, text, double precision) to service_role;

-- -------------------------------------- 4. Zwei Konten löschen sich zugleich --

-- Schema 191 sperrte nur die eigenen Zeilen. Beim Löschen gehen aber auch die Zeilen mit,
-- in denen andere dieses Konto führen: Zwei gegenseitige Kontakte warteten aufeinander (40P01).
do $$
declare
  d text := pg_get_functiondef('intern.medien_zum_loeschen_vormerken(uuid)'::regprocedure);
  alt text := 'where c.user_id = ich order by c.contact_id for update;';
  alt_b text := 'where b.owner_id = ich order by b.kontakt_id for update;';
begin
  if position('c.contact_id = ich' in d) = 0 then
    if position(alt in d) = 0 or position(alt_b in d) = 0 then raise exception 'medien_zum_loeschen_vormerken: Anker nicht gefunden (191 fehlt?)'; end if;
    d := replace(d, alt, 'where c.user_id = ich or c.contact_id = ich order by c.user_id, c.contact_id for update;');
    d := replace(d, alt_b, 'where b.owner_id = ich or b.kontakt_id = ich order by b.owner_id, b.kontakt_id for update;');
    execute d;
  end if;
end $$;

-- ---------------------------------------------------------------- Nachweis --
do $$
begin
  if has_function_privilege('anon', 'public.chat_leeren_geprueft(uuid,timestamptz,jsonb)', 'execute')
     or has_function_privilege('anon', 'public.nachricht_mit_kuverts(jsonb,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.kontaktbild_upload_abschliessen(text,uuid,text,bigint,text,double precision)', 'execute') then
    raise exception 'Schema 201: Rechte zu weit';
  end if;
end $$;

notify pgrst, 'reload schema';
