-- Lokaler Testbestand für die Pool-Konten (läuft nach live-angleich.sql, einspielen.js).
-- Nie gegen Live ausführen.
--
-- Benutzernamen wie live (@prueflauf statt des aus der Mail abgeleiteten @all.media.prueflauf).
-- Telefonnummern: test:minderjaehrig fragt den Elternteil (Pool-Partner) per Nummer an.
-- Live tragen die Pool-Konten am 10.12.2026 KEINE Nummer (Katalogabgleich) — dort ist der
-- Lauf damit vermutlich ebenfalls rot. Lokal erfundene, eindeutige Nummern (+49 151 0000000n).
update public.profiles p set handle = v.handle, phone = v.phone
  from (values
    ('62616c1d-82e2-4ee4-aab9-950e40e438a4'::uuid, '@prueflauf',  '+49 15100000001'),
    ('3baafacd-bbdb-40fb-8ef4-a4e365ae00c4'::uuid, '@test',       '+49 15100000002'),
    ('5102dc2b-760a-4eab-bfd6-52aad76a62e4'::uuid, '@prueflauf2', '+49 15100000003'),
    ('cf188d34-1c06-4032-baaa-fddc1962f1e5'::uuid, '@test2',      '+49 15100000004'),
    ('96b4bed8-ef40-4008-a234-9dd9980157cd'::uuid, '@prueflauf3', '+49 15100000005'),
    ('53f6c454-c64d-4c36-900f-199acf22cd71'::uuid, '@test3',      '+49 15100000006'),
    ('ccafa28b-a34c-458c-87e1-bc1867d15811'::uuid, '@prueflauf4', '+49 15100000007'),
    ('a97dd738-9f60-4a17-83ae-348d1d187858'::uuid, '@test4',      '+49 15100000008')
  ) as v(id, handle, phone)
 where p.id = v.id;

-- Öffentliche Community ohne Pool-Konten: test:angriffe („Öffentlicher Community beitreten geht“)
-- braucht eine, der das Prüfkonto nicht angehört. Live erfüllt das zufällig „Musikproduktion“
-- (am 10.12. ohne Pool-Konten), lokal tritt der Bestand allen vier bei.
insert into public.communities (id, name, topic, visibility, created_by, demo)
select 'b0ca1000-0000-4000-8000-000000000001', 'Laufen lokal', 'Sport', 'public', p.id, true
  from public.profiles p where p.handle = '@elif'
on conflict (id) do nothing;
insert into public.community_members (community_id, user_id)
select 'b0ca1000-0000-4000-8000-000000000001', p.id from public.profiles p where p.handle = '@elif'
on conflict do nothing;

-- Mitteilungen, die beim Einspielen (Beispielbestand der Schemadateien) für Pool-Konten entstehen.
-- test:alles bricht sonst ab („alte Testmitteilungen ohne Laufjournal“, _lauf_mitteilungen.js).
delete from public.notifications
 where actor_id in (select id from auth.users where email in ('all.media.prueflauf@web.de','test@all-media.app',
         'prueflauf2@all-media.app','test2@all-media.app','prueflauf3@all-media.app','test3@all-media.app',
         'prueflauf4@all-media.app','test4@all-media.app'))
    or user_id  in (select id from auth.users where email in ('all.media.prueflauf@web.de','test@all-media.app',
         'prueflauf2@all-media.app','test2@all-media.app','prueflauf3@all-media.app','test3@all-media.app',
         'prueflauf4@all-media.app','test4@all-media.app'));

-- Zustimmungen der Pool-Konten wie live (dort per Nachtrag, 4 Zeilen je Konto).
-- Ohne sie zeigt die Seite nach der Anmeldung nur „Unsere Bedingungen“, und
-- jeder Browser-Lauf findet keine Navigation (smoke, feedback, … rot).
insert into public.einwilligungen (user_id, dokument, version, pruefsumme, art, durch, quelle)
select u.id, f.dokument, f.version, f.pruefsumme, f.art, u.id, 'nachtrag'
  from auth.users u
 cross join public.rechtstext_fassungen f
 where u.email in ('all.media.prueflauf@web.de','test@all-media.app',
                   'prueflauf2@all-media.app','test2@all-media.app','prueflauf3@all-media.app','test3@all-media.app',
                   'prueflauf4@all-media.app','test4@all-media.app')
   and not exists (select 1 from public.einwilligungen e
                    where e.user_id = u.id and e.dokument = f.dokument and e.version = f.version);
