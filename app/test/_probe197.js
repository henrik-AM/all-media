/**
 * Schema 197 (OF Allein 20): @-Markierung und Blockierung je Bereich, die eine
 * Nachricht vor der Annahme, Ereignis mit Fassungsvergleich. Eigene Testkonten,
 * alles in einer verworfenen Transaktion. Zwei Geräte gleichzeitig:
 * test/erste-nachricht-gleichzeitig.cjs.
 *
 * ALT=1 misst dieselben Prüfungen ohne das Schema und listet, was dort fehlt.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');

const ALT = process.env.ALT === '1';
const { partnerId: a, pruefId: b, pruefHandle: bName } = konten();
const schema = ALT ? '' : fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_197_sperren_und_rechte.sql'), 'utf8');
let anzahl = 0;
const merke = (name) => (ALT ? `raise notice 'ROT'; insert into rot values ($n$${name}$n$);` : `raise exception 'FEHLT: %', $n$${name}$n$;`);
const pruefe = (name, ausdruck) => { anzahl++; return `do $p$ begin if not coalesce((${ausdruck}), false) then ${merke(name)} end if; end $p$;\n`; };
/** Muss mit genau diesem Code und Satz scheitern. */
const verboten = (name, befehl, code, satz) => { anzahl++; return `do $p$ declare c text := 'kein Fehler'; s text := ''; begin
  begin ${befehl}; raise exception 'ging durch' using errcode = 'PX197'; exception when others then c := sqlstate; s := sqlerrm; end;
  if c <> '${code}' ${satz ? `or s <> $s$${satz}$s$` : ''} then ${merke(name)} end if; end $p$;\n`; };
const als = (konto) => `reset role; select set_config('request.jwt.claim.sub', '${konto}', true);
  select set_config('request.jwt.claims', json_build_object('sub', '${konto}', 'role', 'authenticated')::text, true); set local role authenticated;\n`;
const chef = `reset role; select set_config('request.jwt.claim.sub', '', true); select set_config('request.jwt.claims', '', true);\n`;
const u = (n) => `19700000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [GM, GC, ZW, COMM, KANAL, EREIGNIS] = [1, 2, 3, 4, 5, 6].map(u);
const WARTE = 'Warte, bis die Anfrage angenommen wurde.', NURTEXT = 'Vor der Annahme geht nur eine Textnachricht.';
const VERALTET = 'Das Ereignis wurde inzwischen geändert. Bitte öffne es noch einmal.';

let nr = 100;
/** Eine Nachricht mit @b an einem Ort; liefert die Kennung. */
const schreib = (ort, id) => (ort === KANAL
  ? `insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${id}','${KANAL}','${a}','Hallo ${bName}');`
  : `insert into public.messages (id, chat_id, sender_id, text) values ('${id}','${ort}','${a}','Hallo ${bName}');`);
const markiert = (id) => `exists (select 1 from public.markierungen where quelle_id = '${id}' and markiert_id = '${b}')`;
const glocken = `(select count(*) from public.notifications where user_id = '${b}' and actor_id = '${a}' and art = 'mention')`;
const vorschlag = (ort) => `exists (select 1 from public.markierung_vorschlaege('${bName}', ${ort === KANAL ? `null, '${KANAL}'` : ort ? `'${ort}', null` : 'null, null'}) where id = '${b}')`;
const ORTE = [[GM, 'Messenger-Gruppe', 'messenger', 0], [GC, 'Community-Chat', 'communitys', 1], [KANAL, 'Unterthema', 'communitys', 1]];

const markierungen = () => ORTE.map(([ort, name, bereich, glocke]) => {
  const teil = [[null, null], [a, b], [b, a]].map(([wer, wen]) => ['messenger', 'communitys', 'videos'].filter((x) => wer || x === 'videos').map((sperre) => {
    const id = u(++nr), soll = !wer || (sperre !== bereich && sperre !== 'videos');
    const wie = wer ? `${wer === a ? 'ich blockiere' : 'blockiert mich'} in ${sperre}` : 'keine Blockierung';
    return chef + (wer ? `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${wer}','${wen}','${sperre}');\n` : '')
      + `delete from public.notifications where user_id = '${b}' and actor_id = '${a}' and art = 'mention';\n` + als(a) + schreib(ort, id) + '\n'
      + pruefe(`${name}, ${wie}: ${soll ? 'vorgeschlagen' : 'nicht vorgeschlagen'}`, `${soll ? '' : 'not '}${vorschlag(ort)}`)
      + chef + pruefe(`${name}, ${wie}: ${soll ? 'markiert' : 'nicht markiert, keine Mitteilung'}`, soll ? `${markiert(id)} and ${glocken} = ${glocke}` : `not ${markiert(id)} and ${glocken} = 0`)
      + `delete from public.blocks where user_id in ('${a}','${b}');\n`;
  }).join('')).join('');
  return teil;
}).join('');

const nachricht = (id, spalten = '', werte = '', wer = a) => `insert into public.messages (id, chat_id, sender_id, text${spalten}) values ('${u(id)}','${ZW}','${wer}','Probe'${werte})`;
const zustand = (z) => `delete from public.messages where chat_id = '${ZW}'; update public.chats set anfrage_zustand = 'offen', anfrage_von = null where id = '${ZW}';
  update public.chats set anfrage_zustand = '${z}', anfrage_von = '${a}' where id = '${ZW}';\n`;
const ereignis = (wer, text, stand) => `public.kanal_ereignis_aendern('${wer}', '${EREIGNIS}', '${text}'${stand === undefined ? '' : `, ${stand}`})`;
const stand = `(select edited_at from public.community_channel_messages where id = '${EREIGNIS}')`;
const inhalt = `(select text from public.community_channel_messages where id = '${EREIGNIS}')`;

const merkerWeg = `do $p$ begin if to_regclass('intern.anfrage_verbraucht') is not null then delete from intern.anfrage_verbraucht where von = '${a}' and an = '${b}'; end if; end $p$;\n`;

async function main() {
  const marker = 'Probe 197 vollständig';
  const sql = `begin;
create temp table rot (name text) on commit drop; grant all on rot to authenticated, anon;
${schema}
${schema}
do $$ begin if not (public.ist_testkonto('${a}') and public.ist_testkonto('${b}')) then raise exception 'Keine Testkonten'; end if; end $$;
delete from public.blocks where user_id in ('${a}','${b}');
delete from public.profile_bans where user_id in ('${a}','${b}');
delete from public.visibility_settings where user_id in ('${a}','${b}');
delete from public.visibility_exceptions where user_id in ('${a}','${b}');
insert into public.chats (id, name, is_group, bereich, created_by) values ('${GM}','P197 M',true,'messenger','${a}'), ('${GC}','P197 C',true,'community','${a}'), ('${ZW}','P197 Z',false,'messenger','${a}');
insert into public.chat_members (chat_id, user_id) select x, y from unnest(array['${GM}','${GC}','${ZW}']::uuid[]) x, unnest(array['${a}','${b}']::uuid[]) y;
insert into public.communities (id, name, visibility, created_by) values ('${COMM}','Probe 197','public','${a}');
insert into public.community_members (community_id, user_id) values ('${COMM}','${a}'), ('${COMM}','${b}') on conflict do nothing;
insert into public.community_channels (id, community_id, slug, name, erstellt_von) values ('${KANAL}','${COMM}','p197','p197','${a}');
` + markierungen()
  // Blockiert nach der Markierung: Beim nächsten Ändern geht sie samt Mitteilung.
  + als(a) + schreib(GC, u(50)) + chef + pruefe('Vor der Blockierung markiert', markiert(u(50)))
  + `insert into public.blocks (user_id, blocked_user_id, bereich) values ('${b}','${a}','communitys');\n` + als(a) + `update public.messages set text = 'Neu ${bName}' where id = '${u(50)}';\n` + chef
  + pruefe('Nach Blockierung und Ändern: Markierung weg', `not ${markiert(u(50))}`) + `delete from public.blocks where user_id = '${b}';\n`

  // ------------------------------------------------------------- Anfrage
  + zustand('wartet') + als(a)
  + pruefe('Vor der ersten Nachricht frei', `public.anfrage_erlaubt('${ZW}','${a}')`)
  + verboten('Foto vor der Annahme', nachricht(10, ', media_type', `, 'image'`), '42501', NURTEXT)
  + verboten('GIF ohne eigene Datei vor der Annahme', nachricht(10, ', media_type', `, 'gif'`), '42501', NURTEXT)
  + verboten('Anruf vor der Annahme', nachricht(10, ', anruf_art, anruf_status, anruf_dauer', `, 'audio', 'gestartet', 0`), '42501', NURTEXT)
  + verboten('Mitgeschickter Hinweis umgeht nichts', nachricht(10, ', media_type, hinweis', `, 'image', 'story_like'`), '42501', NURTEXT)
  + pruefe('Danach ist die eine Nachricht noch frei', `public.anfrage_erlaubt('${ZW}','${a}')`)
  + `${nachricht(11)};\n` + pruefe('Erste Textnachricht geht', `exists (select 1 from public.messages where id = '${u(11)}')`)
  + verboten('Zweite Nachricht nicht', nachricht(12), '42501')
  // Seit Schema 199 gibt Löschen die freie Nachricht nicht zurück; hier räumt der Prüflauf den Merker selbst weg.
  + `delete from public.messages where chat_id = '${ZW}';\n` + chef + merkerWeg + als(a)
  + verboten('Zwei in einer Anweisung nicht', `insert into public.messages (chat_id, sender_id, text) values ('${ZW}','${a}','1'), ('${ZW}','${a}','2')`, '42501')
  + `${nachricht(18)};\n`
  + [['Foto', `media_type = 'image'`], ['Anruf', `anruf_art = 'audio', anruf_status = 'gestartet', anruf_dauer = 0`]].map(([n, setz]) => verboten(`Gesendeter Text wird kein ${n}`, `update public.messages set ${setz} where id = '${u(18)}'`, '42501', NURTEXT)).join('')
  + `update public.messages set text = 'Bearbeitet', edited_at = now() where id = '${u(18)}';\n` + pruefe('Bearbeiten geht', `(select text = 'Bearbeitet' from public.messages where id = '${u(18)}')`)
  + `update public.messages set deleted_at = now(), text = '', media_url = null, media_type = null where id = '${u(18)}';\n` + pruefe('Zurücknehmen geht', `(select deleted_at is not null from public.messages where id = '${u(18)}')`)
  + pruefe('Zurückgenommen zählt weiter als die eine', `not public.anfrage_erlaubt('${ZW}','${a}')`)
  + als(b) + `insert into public.messages (id, chat_id, sender_id, text, media_type) values ('${u(13)}','${ZW}','${b}','','image');\n`
  + chef + pruefe('Antwort des Gegenübers nimmt an, auch mit Foto', `(select anfrage_zustand = 'angenommen' from public.chats where id = '${ZW}')`)
  + als(a) + `${nachricht(14)}; ${nachricht(15, ', media_type', `, 'image'`)}; ${nachricht(16, ', anruf_art, anruf_status, anruf_dauer', `, 'audio', 'gestartet', 0`)};\n`
  + pruefe('Nach der Annahme gehen Text, Foto und Anruf', `(select count(*) = 3 from public.messages where id in ('${u(14)}','${u(15)}','${u(16)}'))`)
  + chef + zustand('abgelehnt') + als(a) + verboten('Abgelehnt: nichts geht', nachricht(17), '42501')
  + chef + zustand('wartet') + `insert into public.messages (chat_id, sender_id, text, hinweis) values ('${ZW}','${a}','','story_markierung');\n`
  + pruefe('Hinweis der Datenbank geht weiter hinein', `exists (select 1 from public.messages where chat_id = '${ZW}' and hinweis = 'story_markierung')`)

  // ------------------------------------------------------------ Ereignis
  + als(a) + `insert into public.community_channel_messages (id, channel_id, sender_id, text) values ('${EREIGNIS}','${KANAL}','${a}','📅 Ereignis: Alt');\n`
  + (ALT ? '' : pruefe('Unbearbeitet: ändern ohne Stand', `${ereignis(a, '📅 Ereignis: Eins')} is not null`)
    + pruefe('Zurück kommt der neue Stand', `${stand} is not null and ${inhalt} = '📅 Ereignis: Eins'`)
    + verboten('Veraltet (nie bearbeitet gekannt)', `perform ${ereignis(a, '📅 Ereignis: Zwei', 'null')}`, '55000', VERALTET)
    + verboten('Ältere App ohne Stand überschreibt nichts', `perform ${ereignis(a, '📅 Ereignis: Zwei')}`, '55000', VERALTET)
    + verboten('Falscher Stand', `perform ${ereignis(a, '📅 Ereignis: Zwei', `${stand} - interval '1 microsecond'`)}`, '55000', VERALTET)
    + verboten('Veraltete Absage auch nicht', `perform ${ereignis(a, '📅 Abgesagt: Eins', 'null')}`, '55000', VERALTET)
    + pruefe('Text ist unverändert', `${inhalt} = '📅 Ereignis: Eins'`)
    + als(b) + verboten('Fremdes Ereignis: gleicher Satz mit und ohne richtigen Stand', `perform ${ereignis(b, '📅 Ereignis: X', stand)}`, '42501', 'Dieses Ereignis lässt sich nicht ändern.')
    + verboten('… und mit falschem', `perform ${ereignis(b, '📅 Ereignis: X', 'null')}`, '42501', 'Dieses Ereignis lässt sich nicht ändern.')
    + als(a) + pruefe('Richtiger Stand wird angenommen', `${ereignis(a, '📅 Abgesagt: Eins', stand)} is not null`) + pruefe('… und ändert den Text', `${inhalt} = '📅 Abgesagt: Eins'`)
    + verboten('Abgesagt bleibt abgesagt', `perform ${ereignis(a, '📅 Ereignis: X', stand)}`, '42501')
    + chef + `set local role anon;\n` + verboten('Anonym', `perform ${ereignis(a, '📅 Ereignis: X', 'null')}`, '42501') + chef
    + pruefe('Nur eine Fassung der Funktion', `(select count(*) = 1 from pg_proc where proname = 'kanal_ereignis_aendern')`)
    + als(a) + verboten('Helfer nicht abfragbar', `perform intern.markierung_blockiert('${a}','${b}','messenger')`, '42501')
    + verboten('Abgleich nicht direkt aufrufbar', `perform public.markierungen_abgleichen('message','${u(50)}','${a}','{}')`, '42501') + chef)
  + (ALT ? pruefe('Alte Fassung: zweites Gerät überschreibt', 'true') + als(a) + `select ${ereignis(a, '📅 Ereignis: Neu')}; select ${ereignis(a, '📅 Ereignis: Veraltet')};\n` + pruefe('Veraltetes Gerät überschreibt nichts', `${inhalt} = '📅 Ereignis: Neu'`) + chef : '')
  + `do $$ begin raise exception '${marker} %', (select coalesce(string_agg(name, ' | '), '') from rot); end $$;`;
  const e = await frage(sql, { erwarteterFehler: /./ });
  const text = String(e?.message ?? JSON.stringify(e));
  assert.ok(text.includes(marker), text);
  if (ALT) {
    const rot = text.slice(text.indexOf(marker) + marker.length).split('CONTEXT')[0].split(' | ');
    console.log(`Ohne Schema 197 rot: ${rot.length}\n  ${rot.join('\n  ')}`);
  } else console.log(`${anzahl} von ${anzahl} Prüfungen bestanden (Schema 197, verworfen)`);
}
main().catch((e) => { console.error(e.message.slice(0, 1500)); process.exitCode = 1; });
