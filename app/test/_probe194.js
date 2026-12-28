/**
 * Schema 194 (OF Allein 15): Story bearbeiten, Live-Abstimmung, gemeinsame Freunde.
 * a, b, c, d sind eigene Testkonten. Alles läuft in einer verworfenen Transaktion;
 * gleichzeitige Aufrufe prüft story-gleichzeitig.cjs.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const { partnerId: a, pruefId: b } = konten();
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_194_videos_story_umfrage_freunde.sql'), 'utf8');
let anzahl = 0;
const pruefe = (name, ausdruck) => {
  anzahl++;
  return `do $p$ begin if not coalesce((${ausdruck}), false) then raise exception 'FEHLT: ${name}'; end if; end $p$;\n`;
};
/** Der Aufruf muss mit genau diesem Fehlercode scheitern. */
const scheitert = (name, code, befehl) => {
  anzahl++;
  return `do $p$ declare c text := 'kein Fehler'; begin begin ${befehl}; exception when others then c := sqlstate; end;
    if c <> '${code}' then raise exception 'FEHLT: ${name} (%)', c; end if; end $p$;\n`;
};
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;
const id = (n) => `19400000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const [s1, s2, sAlt, live] = [1, 2, 3, 4].map(id);
const ov = (...wer) => `jsonb_build_object('filter','warm','texte',jsonb_build_array(jsonb_build_object('text','  Neu  ','farbe','rot','groesse',999,'x',-3,'boese','x')),'markiert',jsonb_build_array(${wer.map((w) => `jsonb_build_object('userId','${w}','name','Gefälscht','x',0.4,'y',0.4)`).join(',')}))`;
const stand = (s) => `(select bearbeitet_am from public.stories where id='${s}')`;
const bearbeite = (s, o, st = stand(s)) => `public.story_bearbeiten('${s}', ${o}, ${st})`;
const chat = (s, wer) => `(select count(*) from public.messages m join public.chat_members c on c.chat_id=m.chat_id and c.user_id='${wer}' where m.reply_to_story='${s}' and m.hinweis='story_markierung')`;
const glocke = (s, wer) => `(select count(*) from public.notifications where user_id='${wer}' and target_type='story' and target_id='${s}' and art='mention')`;
const setz = (wer, k, wert) => `insert into public.user_settings (user_id,schluessel,wert) values ('${wer}','${k}','${wert}') on conflict (user_id,schluessel) do update set wert=excluded.wert;\n`;
const paar = (x, y) => `insert into public.follows (follower_id,followee_id,angenommen) values ('${x}','${y}',true),('${y}','${x}',true) on conflict (follower_id,followee_id) do update set angenommen=true;\n`;

async function main() {
  const rest = await frage(`select id from auth.users where public.ist_testkonto(id) and id not in ('${a}','${b}') and public.konto_stand(id)='frei' order by email limit 2`);
  const [c, d] = rest.map((z) => z.id);
  assert(c && d, 'Vier freie Testkonten nötig');
  const alle = `('${a}','${b}','${c}','${d}')`;
  const freunde = (ziel) => `(select coalesce(string_agg(id::text, ',' order by id), '') from public.gemeinsame_freunde('${ziel}'))`;
  const umf = `(select id from public.stream_umfragen where post_id='${live}' order by created_at desc, beendet_am nulls first limit 1)`;
  const marker = 'Probe 194 vollständig';
  // Eine Bedingung ändern, prüfen, zurückdrehen.
  const ohne = (name, setzen, wieder) => chef + setzen + als(a) + pruefe(`Freunde: ${name}`, `${freunde(b)} = ''`) + chef + wieder;

  const sql = `begin;
${schema}
${schema}
delete from public.blocks where user_id in ${alle} or blocked_user_id in ${alle};
delete from public.follows where follower_id in ${alle} or followee_id in ${alle};
delete from public.profile_bans where user_id in ${alle};
delete from public.user_settings where user_id in ${alle} and schluessel in ('gemeinsameFreunde');
delete from public.visibility_settings where user_id in ${alle};
delete from public.visibility_exceptions where user_id in ${alle};
update public.profiles set privat=false where id in ${alle};
insert into public.stories (id,user_id,caption,in_videos,in_messenger,created_at,expires_at) values
  ('${s1}','${a}','',true,true,now(),now()+interval '1 day'),('${s2}','${a}','',true,true,now()-interval '59 minutes',now()+interval '1 day'),
  ('${sAlt}','${a}','',true,true,now()-interval '61 minutes',now()+interval '1 day');

` + als(a)
  + pruefe('Bearbeiten speichert geprüfte Werte', `(select r->'overlays'->'texte'->0 = '{"text":"Neu","schrift":"klassisch","farbe":"#FFFFFF","hintergrund":false,"groesse":64,"x":0.05,"y":0.5}'::jsonb and r->'overlays'->>'filter'='warm' and r->'overlays'->'markiert'->0->>'name' <> 'Gefälscht' and (r->>'abgelehnt')::int=0 from (select ${bearbeite(s1, ov(b))} r) q)`)
  + chef
  + pruefe('Ablauf, Medium, Bereich unverändert', `(select expires_at=now()+interval '1 day' and created_at=now() and in_videos and in_messenger and media_url is null and bearbeitet_am is not null from public.stories where id='${s1}')`)
  + pruefe('Neu Markierte: eine Glocke, ein Chat-Hinweis', `${glocke(s1, b)}=1 and ${chat(s1, b)}=1`)
  + als(a) + `select ${bearbeite(s1, `jsonb_build_object('filter','kalt','markiert',(${ov(b)})->'markiert')`)};\n` + chef
  + pruefe('Weiter Markierte: keine zweite Meldung', `${glocke(s1, b)}=1 and ${chat(s1, b)}=1`)
  + als(a) + `select ${bearbeite(s1, `'{"filter":"kalt"}'::jsonb`)};\n` + chef
  + pruefe('Entfernte: Markierung und Hinweise weg', `${glocke(s1, b)}=0 and ${chat(s1, b)}=0 and not exists (select 1 from public.story_tags where story_id='${s1}')`)
  + als(a) + `select ${bearbeite(s1, ov(b))};\n` + chef
  + pruefe('Wieder markiert: nicht noch einmal gemeldet', `${glocke(s1, b)}=0 and ${chat(s1, b)}=0 and exists (select 1 from public.story_tags where story_id='${s1}' and user_id='${b}')`)
  + als(b) + pruefe('Selbst austragen', `public.story_austragen('${s1}') and not public.story_austragen('${s1}') and not public.story_austragen('${id(99)}')`) + als(a)
  + pruefe('Selbst entfernt: lässt sich nicht neu markieren, Schild fällt weg', `(select (r->>'abgelehnt')::int=1 and r->'overlays'->'markiert'='[]'::jsonb from (select ${bearbeite(s1, ov(b))} r) q)`)
  + pruefe('Leere Bearbeitung wird null', `(select r->'overlays'='null'::jsonb from (select ${bearbeite(s1, `'{}'::jsonb`)} r) q)`)
  + pruefe('Nichts geändert: Stand bleibt', `(select (r->>'bearbeitet_am')::timestamptz = v from (select ${stand(s1)} v, ${bearbeite(s1, `'{}'::jsonb`)} r) q)`)
  + ['messenger', 'communitys', 'videos'].map((ber) => chef + `insert into public.blocks (user_id,blocked_user_id,bereich) values ('${c}','${a}','${ber}');\n` + als(a)
    + pruefe(`Blockiert (${ber}): keine Markierung`, `(select (r->>'abgelehnt')::int=1 from (select ${bearbeite(s1, ov(c))} r) q)`)
    + scheitert(`Blockiert (${ber}): auch nicht direkt`, '42501', `insert into public.story_tags (story_id,user_id) values ('${s1}','${c}')`)
    + chef + pruefe(`Blockiert (${ber}): keine Meldung`, `${glocke(s1, c)}=0 and ${chat(s1, c)}=0`) + `delete from public.blocks where user_id='${c}';\n`).join('')
  + als(a)
  + scheitert('Veralteter Stand', '55000', `perform ${bearbeite(s1, ov(), 'null')}`)
  + `select ${bearbeite(s2, `'{"filter":"sw"}'::jsonb`)};\n`
  + pruefe('59 Minuten: geht', `(select overlays->>'filter'='sw' from public.stories where id='${s2}')`)
  + scheitert('61 Minuten: zu spät', '55000', `perform ${bearbeite(sAlt, ov())}`)
  + scheitert('61 Minuten: auch keine direkte Markierung', '42501', `insert into public.story_tags (story_id,user_id) values ('${sAlt}','${b}')`)
  // Codex-Runde 1: Die Stunde gilt auch beim direkten Löschen, und das Namensschild geht mit.
  + chef + `insert into public.story_tags (story_id,user_id) values ('${sAlt}','${b}'),('${sAlt}','${c}') on conflict do nothing; update public.stories set overlays=jsonb_build_object('filter','warm','markiert',jsonb_build_array(jsonb_build_object('userId','${b}','name','B'),jsonb_build_object('userId','${c}','name','C'))) where id='${sAlt}';\n`
  + als(a) + scheitert('Markierung nicht direkt löschen, nur mit Sperre auf der Story', '42501', `delete from public.story_tags where story_id='${sAlt}' and user_id='${b}'`)
  + als(b) + `select public.story_austragen('${sAlt}');\n` + chef
  + pruefe('Selbst ausgetragen, auch später: Namensschild weg, das andere bleibt', `(select jsonb_array_length(overlays->'markiert')=1 and overlays->'markiert'->0->>'userId'='${c}' and overlays->>'filter'='warm' from public.stories where id='${sAlt}') and not exists (select 1 from public.story_tags where story_id='${sAlt}' and user_id='${b}')`)
  + als(b) + scheitert('Fremde Story', '42501', `perform ${bearbeite(s1, ov(), stand(s1))}`)
  + als(a) + `update public.stories set overlays='{"filter":"nacht"}', bearbeitet_am=null, expires_at=now()+interval '9 days' where id='${s1}';\n` + chef
  + pruefe('Direktes UPDATE bleibt wirkungslos', `(select overlays->>'filter'='warm' and bearbeitet_am is not null and expires_at=now()+interval '1 day' from public.stories where id='${s1}')`)
  + als(a) + `insert into public.stories (id,user_id,bearbeitet_am) values ('${id(5)}','${a}',now());\n` + pruefe('Anlegen: bearbeitet_am bleibt leer', `(select bearbeitet_am is null from public.stories where id='${id(5)}')`)
  + `insert into public.stories (id,user_id,created_at) values ('${id(6)}','${a}',now()+interval '10 days');\n` + pruefe('Anlegen: Zeitpunkt lässt sich nicht vordatieren, sonst gälte die Stunde nicht', `(select created_at<=clock_timestamp() from public.stories where id='${id(6)}')`)
  // Codex Runde 2: Beim Posten entstehen Markierung und Namensschild in einem Schritt, blockierte Personen bekommen beides nicht.
  + chef + `insert into public.blocks (user_id,blocked_user_id,bereich) values ('${c}','${a}','videos');\n` + als(a)
  + `insert into public.stories (id,user_id,in_videos,in_messenger,overlays) values ('${id(7)}','${a}',true,true,jsonb_build_object('filter','warm','texte','[]'::jsonb,'markiert',jsonb_build_array(jsonb_build_object('userId','${b}','name','Gefälscht','x',0.4,'y',0.4),jsonb_build_object('userId','${c}','name','C','x',0.5,'y',0.5)))), ('${id(8)}','${a}',true,true,jsonb_build_object('filter','keiner','markiert',jsonb_build_array(jsonb_build_object('userId','${c}','name','C')))), ('${id(9)}','${a}',true,true,'{"filter":"sw"}');\n` + chef
  + pruefe('Posten: nur die erlaubte Person hat Schild und Markierung', `(select jsonb_array_length(overlays->'markiert')=1 and overlays->'markiert'->0->>'userId'='${b}' and overlays->'markiert'->0->>'name'<>'Gefälscht' and overlays->>'filter'='warm' and bearbeitet_am is null from public.stories where id='${id(7)}') and (select array_agg(user_id)=array['${b}'::uuid] from public.story_tags where story_id='${id(7)}')`)
  + pruefe('Posten: ein Hinweis', `${glocke(id(7), b)}=1 and ${chat(id(7), b)}=1 and ${glocke(id(7), c)}=0`)
  + pruefe('Posten: nur Blockierte markiert, kein Schild bleibt; ohne Schilder unverändert', `(select overlays is null from public.stories where id='${id(8)}') and (select overlays='{"filter":"sw"}'::jsonb from public.stories where id='${id(9)}')`)
  + `delete from public.blocks where user_id='${c}';\n` + als(b) + `select public.story_austragen('${id(7)}');\n` + chef
  + pruefe('Danach ausgetragen: Schild weg', `(select overlays->'markiert'='[]'::jsonb from public.stories where id='${id(7)}')`)
  + chef + `insert into public.profile_bans (user_id,bereich,grund) values ('${a}','alles','Probe');\n` + als(a) + scheitert('Gesperrt: nicht bearbeiten', '42501', `perform ${bearbeite(s1, ov())}`) + chef + `delete from public.profile_bans where user_id='${a}';\n`
  + als(a) + `select ${bearbeite(s1, `'{"texte":[{"text":"Belegtext"}]}'::jsonb`)};\n` + als(b) + `select public.inhalt_melden('story','${s1}','hass','Probe: das ist ein Beleg',true);\n` + chef
  + pruefe('Meldung sichert den Text der Story', `(select beleg->'bearbeitung'->'texte'->0->>'text'='Belegtext' from public.reports where target_id='${s1}' and reported_by='${b}')`)

  // ---------------------------------------------------------------- Live
  + `insert into public.posts (id,user_id,kind,format,description) values ('${live}','${a}','clip','live','Probe 194');\n`
  // Alte App als Gastgeber: Sie schickt nie ein Lebenszeichen. Die Sendung läuft dann weiter, auch nach Stunden.
  + `update public.posts set created_at=now()-interval '2 hours' where id='${live}';\n` + als(b)
  + pruefe('Gastgeber mit alter App: läuft', `public.stream_zustand('${live}')='laeuft'`)
  + `insert into public.stream_comments (post_id,user_id,text) values ('${live}','${b}','Alte App');\n` + pruefe('… Kommentare gehen durch', `(select count(*)=1 from public.stream_comments where post_id='${live}' and text='Alte App')`)
  + als(b) + scheitert('Fremder startet nicht', '42501', `perform public.stream_umfrage_starten('${live}','F?',array['A','B'])`)
  + als(a) + scheitert('Eine Antwort reicht nicht', '22023', `perform public.stream_umfrage_starten('${live}','F?',array['A',' '])`)
  + scheitert('Gleiche Antworten', '22023', `perform public.stream_umfrage_starten('${live}','F?',array['A',' a '])`)
  + pruefe('Streamer startet und sieht Zahlen', `(select r->>'frage'='Welche Farbe?' and r->'stimmen'='[0,0,0]'::jsonb and not (r->>'beendet')::boolean from (select public.stream_umfrage_starten('${live}','  Welche   Farbe? ',array['Rot','Blau','','Grün']) r) q)`)
  + scheitert('Zweite gleichzeitig', '55000', `perform public.stream_umfrage_starten('${live}','F?',array['A','B'])`)
  + scheitert('Tabellen sind zu', '42501', `perform 1 from public.stream_umfrage_stimmen`)
  + chef + `create temp table u194 as select ${umf} as id; grant select on u194 to authenticated;\n` + als(a)
  + scheitert('Streamer stimmt nicht ab', '42501', `perform public.stream_umfrage_stimmen((select id from u194),0)`)
  + als(b) + pruefe('Vor der Stimme keine Zahlen', `(select r->'stimmen'='null'::jsonb and r->'eigene'='null'::jsonb from (select public.stream_umfrage('${live}') r) q)`)
  + scheitert('Antwort gibt es nicht', '22023', `perform public.stream_umfrage_stimmen((select id from u194),3)`)
  + pruefe('Stimme zählt', `(select r->'stimmen'='[0,1,0]'::jsonb and (r->>'eigene')::int=1 from (select public.stream_umfrage_stimmen((select id from u194),1) r) q)`)
  + pruefe('Geändert statt doppelt', `(select r->'stimmen'='[1,0,0]'::jsonb and (r->>'gesamt')::int=1 from (select public.stream_umfrage_stimmen((select id from u194),0) r) q)`)
  + scheitert('Zuschauer beendet nicht', '42501', `perform public.stream_umfrage_beenden((select id from u194))`)
  + chef + `insert into public.blocks (user_id,blocked_user_id,bereich) values ('${a}','${c}','videos');\n` + als(c)
  + scheitert('Blockierte stimmen nicht ab', '42501', `perform public.stream_umfrage_stimmen((select id from u194),0)`) + pruefe('Blockierte sehen nichts', `public.stream_umfrage('${live}') is null`)
  + chef + `delete from public.blocks where user_id='${a}'; update public.profiles set privat=true where id='${a}';\n` + als(c)
  + scheitert('Privat: Fremde stimmen nicht ab', '42501', `perform public.stream_umfrage_stimmen((select id from u194),0)`)
  + chef + `update public.profiles set privat=false where id='${a}';\n` + als(b)
  + pruefe('Auskunft enthält die eigene Stimme', `jsonb_array_length(public.meine_daten()->'live_abstimmungen_stimmen')=1`)
  // Codex-Runde 1: Ist die Sendung vorbei oder die sendende App weg, zählt keine Stimme mehr.
  + chef + `update intern.stream_stand set gesehen_am=now()-interval '61 seconds' where post_id='${live}';\n` + als(b)
  + pruefe('Eine Minute ohne Lebenszeichen: unterbrochen, die Abstimmung bleibt offen', `public.stream_zustand('${live}')='unterbrochen' and not (public.stream_umfrage('${live}')->>'beendet')::boolean`)
  + `insert into public.stream_comments (post_id,user_id,text) values ('${live}','${b}','Noch da?');\n`
  + scheitert('Sendende App seit einer Minute weg: keine Stimme', '55000', `perform public.stream_umfrage_stimmen((select id from u194),1)`)
  + chef + `update intern.stream_stand set gesehen_am=now(), beendet_am=now() where post_id='${live}';\n` + als(b)
  + scheitert('Sendung beendet, Aufzeichnung noch offen: keine Stimme', '55000', `perform public.stream_umfrage_stimmen((select id from u194),1)`)
  + scheitert('Sendung beendet: kein Live-Kommentar', '55000', `insert into public.stream_comments (post_id,user_id,text) values ('${live}','${b}','Zu spät')`) + pruefe('Anzeige: beendet', `public.stream_zustand('${live}')='beendet'`)
  + als(a) + pruefe('Auskunft nennt Lebenszeichen und Ende eigener Sendungen', `(select x->>'post_id'='${live}' and x->>'gesehen_am' is not null and x->>'beendet_am' is not null from jsonb_array_elements(public.meine_daten()->'live_sendungen') x)`) + als(b) + pruefe('… fremde nicht', `public.meine_daten()->'live_sendungen'='[]'::jsonb`)
  + als(a) + scheitert('Sendung beendet: keine neue Abstimmung', '42501', `perform public.stream_umfrage_starten('${live}','F?',array['A','B'])`)
  + chef + `update intern.stream_stand set beendet_am=null, gesehen_am=now()-interval '301 seconds' where post_id='${live}';\n` + als(b) + pruefe('Fünf Minuten weg: beendet', `public.stream_zustand('${live}')='beendet'`) + scheitert('… und kein Kommentar', '55000', `insert into public.stream_comments (post_id,user_id,text) values ('${live}','${b}','x')`)
  + chef + `update intern.stream_stand set gesehen_am=now() where post_id='${live}';\n` + als(b) + pruefe('Meldet sich wieder: läuft', `public.stream_zustand('${live}')='laeuft'`)
  + als(a) + pruefe('Streamer beendet', `(public.stream_umfrage_beenden((select id from u194))->>'beendet')::boolean`)
  + als(c) + scheitert('Nach dem Ende keine Stimme', '55000', `perform public.stream_umfrage_stimmen((select id from u194),0)`)
  + pruefe('Nach dem Ende Zahlen für alle', `public.stream_umfrage('${live}')->'stimmen'='[1,0,0]'::jsonb`)
  + als(a) + `select public.stream_umfrage_starten('${live}','Zweite?',array['A','B']);\n`
  + pruefe('Neue Abstimmung löst die alte ab', `public.stream_umfrage('${live}')->>'frage'='Zweite?'`)
  + `update public.posts set format='standard' where id='${live}';\n` + pruefe('Veröffentlicht: Anzeige beendet, Unbekanntes ohne Stand', `public.stream_zustand('${live}')='beendet' and public.stream_zustand('${id(98)}') is null`) + pruefe('Streamende: nichts mehr da', `public.stream_umfrage('${live}') is null`)
  + als(b) + scheitert('Veröffentlicht: Ein noch offener Player kommentiert nicht mehr', '55000', `insert into public.stream_comments (post_id,user_id,text) values ('${live}','${b}','Zu spät')`) + pruefe('… vorhandene Kommentare bleiben', `exists (select 1 from public.stream_comments where post_id='${live}' and text='Alte App')`) + als(a)
  + scheitert('Nach Streamende kein Start', '42501', `perform public.stream_umfrage_starten('${live}','F?',array['A','B'])`)
  + chef + pruefe('Streamende räumt Stimmen auf', `not exists (select 1 from public.stream_umfragen where post_id='${live}')`)

  // ------------------------------------------------------------- Freunde
  + paar(a, c) + paar(b, c) + als(a)
  + pruefe('Freunde: c ist gemeinsam', `${freunde(b)} = '${c}'`) + als(b) + pruefe('Freunde: gilt auch andersherum', `${freunde(a)} = '${c}'`)
  + pruefe('Freunde: eigenes Profil leer', `${freunde(b)} = ''`)
  + ohne('einseitig reicht nicht', `delete from public.follows where follower_id='${c}' and followee_id='${b}';`, paar(b, c))
  + ohne('Anfrage offen reicht nicht', `update public.follows set angenommen=false where follower_id='${a}' and followee_id='${c}';`, paar(a, c))
  + [[a, 'ich'], [b, 'Ziel'], [c, 'Freund']].map(([k, n]) => ohne(`${n} hat es abgeschaltet`, setz(k, 'gemeinsameFreunde', 'aus'), setz(k, 'gemeinsameFreunde', 'an'))).join('')
  + [[a, b, 'ich und Ziel'], [c, a, 'Freund und ich'], [b, c, 'Ziel und Freund']].map(([x, y, n]) => ['videos', 'messenger'].map((ber) => ohne(`blockiert ${n} (${ber})`, `insert into public.blocks (user_id,blocked_user_id,bereich) values ('${x}','${y}','${ber}');`, `delete from public.blocks where user_id='${x}';`) + chef + paar(a, c) + paar(b, c)).join('')).join('')
  + ohne('Ziel privat und ich folge nicht', `update public.profiles set privat=true where id='${b}';`, `update public.profiles set privat=false where id='${b}';`)
  + ohne('Freund gesperrt', `insert into public.profile_bans (user_id,bereich,grund) values ('${c}','videos','Probe');`, `delete from public.profile_bans where user_id='${c}';`)
  + [[a, 'ich'], [b, 'Ziel'], [c, 'Freund']].map(([k, n]) => ohne(`${n} ohne Geburtsdatum`, `create temp table alter194 as select * from public.konto_alter where user_id='${k}'; delete from public.konto_alter where user_id='${k}';`, `insert into public.konto_alter select * from alter194; drop table alter194;`)).join('')
  // Altkonto: freigegeben, aber nie nach dem Geburtsdatum gefragt. konto_stand nennt es „frei“.
  + [[a, 'ich'], [b, 'Ziel'], [c, 'Freund']].map(([k, n]) => ohne(`${n} Altkonto ohne Angabe`, `create temp table alter194 as select * from public.konto_alter where user_id='${k}'; update public.konto_alter set status='frei', geburtsdatum=null where user_id='${k}';`, `delete from public.konto_alter where user_id='${k}'; insert into public.konto_alter select * from alter194; drop table alter194;`)).join('')
  + ohne('Freund wartet auf die Eltern', `update public.konto_alter set status='wartet', geburtsdatum=current_date-interval '12 years' where user_id='${c}';`, '')
  + chef + `update public.konto_alter set status='frei', geburtsdatum=current_date-interval '16 years' where user_id='${c}';\n` + als(a) + pruefe('Freunde: freigegeben unter 18 wie andere', `${freunde(b)} = '${c}'`)
  + chef + `insert into public.visibility_settings (user_id,bereich,stufe) values ('${c}','profilbild_profil','niemand');\n` + als(a) + pruefe('Freunde: verborgenes Profilbild bleibt weg', `(select avatar_url is null from public.gemeinsame_freunde('${b}'))`)
  + `reset role; set local role anon;\n` + ['story_bearbeiten(null,null)', 'story_austragen(null)', 'stream_zustand(null)', 'stream_umfrage(null)', 'stream_umfrage_stimmen(null,0)', 'stream_umfrage_starten(null,null,null)', 'stream_umfrage_beenden(null)', 'gemeinsame_freunde(null)'].map((f) => scheitert(`Anonym: ${f.split('(')[0]}`, '42501', `perform public.${f}`)).join('')
  + `reset role; do $$ begin raise exception '${marker}'; end $$; rollback;`;

  if (process.env.NUR_SQL) { fs.writeFileSync(process.env.NUR_SQL, sql); return; }
  const antwort = await frage(sql, { erwarteterFehler: new RegExp(marker) });
  assert.match(antwort?.message || '', new RegExp(marker));
  const [{ n }] = await frage(`select count(*)::int as n from public.stories where id::text like '19400000-%'`);
  assert.equal(n, 0, 'Reste geblieben');
  console.log(`Probe 194: ${anzahl}/${anzahl}, Transaktion verworfen`);
}
main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
