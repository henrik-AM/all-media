/**
 * Stummschalter und stummgeschaltete Konten (Kasten 20, 01.10.2026).
 *
 * Henrik: „Wenn das iPhone stumm geschaltet ist, sollst du auch keine lauten
 * Benachrichtigungen bekommen." und „Stummgeschaltete Konten lösen keine
 * Nachrichten aus."
 *
 * WAS GEPRÜFT WIRD (nur Quelltext, ohne Netz und ohne Gerät)
 *
 *   1. App: Grundzustand lässt den Stummschalter gelten (playsInSilentMode
 *      false), der Nachrichtenton stellt ihn vor jedem Ton neu her und
 *      schweigt, solange ein Video mit Ton oder die Hörprobe läuft; die
 *      Hörprobe setzt den Wiedergabemodus selbst.
 *   2. Website: Sendeton und Hinweistöne lesen die Bereichseinstellung.
 *   3. Neue Chatnachrichten geben nur bei aktivem, freigegebenem Eingang
 *      einen Hinweis. Die gemeinsame Entscheidung wird mit Chatdaten geprüft.
 *   4. Schema-Entwurf: mitteilung_anlegen und benachrichtige fragen Konto-,
 *      Community- und Chat-Stummschaltung ab; kein EXECUTE für PUBLIC/anon.
 *
 * WAS SICH SO NICHT PRÜFEN LÄSST
 *
 * Ob der Ton bei eingeschaltetem Stummschalter wirklich schweigt: der
 * Simulator hat keinen Stummschalter. Das geht nur auf einem echten iPhone.
 * Ob die Glocke von stummen Konten leer bleibt: erst nach dem Einspielen des
 * Entwurfs, mit zwei Testkonten (_mitteilungen.js wäre der Ort dafür).
 *
 * Start: node test/_stumm.js
 */

const fs = require('fs');
const path = require('path');

const WURZEL = path.join(__dirname, '..', '..');
const lies = (rel) => fs.readFileSync(path.join(WURZEL, rel), 'utf8');
const ohneKommentar = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

let fehler = 0;
let geprueft = 0;
const pruefe = (name, wahr, zusatz = '') => {
  geprueft++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

console.log('\n1. App: Stummschalter');
const modus = ohneKommentar(lies('app/lib/tonModus.ts'));
const grund = modus.slice(modus.indexOf('export const tonModusSetzen'), modus.indexOf('export const wiedergabeModusSetzen'));
pruefe('Grundzustand: playsInSilentMode false', /playsInSilentMode:\s*false/.test(grund) && !/playsInSilentMode:\s*true/.test(grund));
const wiedergabe = modus.slice(modus.indexOf('export const wiedergabeModusSetzen'), modus.indexOf('const laufend'));
pruefe('Wiedergabemodus: playsInSilentMode true, keine Aufnahme',
  /playsInSilentMode:\s*true/.test(wiedergabe) && /allowsRecording:\s*false/.test(wiedergabe));
pruefe('Hinweiston schweigt, solange etwas mit Ton läuft', /if \(wiedergabeLaeuft\(\)\) return false;/.test(modus));
const toene = ohneKommentar(lies('app/lib/toene.ts'));
pruefe('Nachrichtenton stellt vor dem Abspielen den Grundzustand her',
  /await hinweistonModus\(\)/.test(toene) && toene.indexOf('hinweistonModus()') < toene.indexOf('.play()'));
const explorer = ohneKommentar(lies('app/screens/videos/ExplorerScreen.tsx'));
pruefe('Hörprobe setzt den Wiedergabemodus selbst', explorer.includes('await wiedergabeModusSetzen()'));
pruefe('Hörprobe meldet sich als laufend an', /aktiveWiedergabe\(schluessel, laeuft\)/.test(explorer));
pruefe('Kein anderer Bildschirm setzt playsInSilentMode: true',
  !/setAudioModeAsync\(\{\s*playsInSilentMode:\s*true/.test(explorer));
const video = ohneKommentar(lies('app/components/Videoflaeche.tsx'));
pruefe('Video mit Ton meldet sich als laufend an', /aktiveWiedergabe\(kennung, hoerbar\)/.test(video) && /laeuft && !stumm/.test(video));
pruefe('App-Start setzt den Grundzustand', lies('app/App.tsx').includes('tonModusSetzen();'));

console.log('\n2. Website: Ton nach Bereich');
const web = lies('web/public/app.js');
const webTon = web.slice(web.indexOf('function nachrichtTon(bereich)'), web.indexOf('function nachrichtTon(bereich)') + 400);
pruefe('Website spielt den Ton abhängig von der Bereichseinstellung',
  webTon.includes("aktiv(einstellungenLaden(), 'toene', bereich)") && webTon.includes("new Audio('/nachricht.wav')"));

console.log('\n3. Eingehende Nachrichten');
const M = require('../../gemeinsam/mitteilungseinstellungen');
const zeit = '2026-12-11T10:00:00.000Z';
const n = { id: 'm1', absender: 'B', zeit };
const chat = { id: 'chat', isGroup: true, unreadCount: 1, letzteNachricht: n };
const neu = (aenderung = {}, werte = {}, stumm = [], vorher = [], bereich = 'messenger') =>
  M.neueChatnachrichten(vorher, [{ ...chat, ...aenderung }], 'A', werte, bereich, stumm).length > 0;
pruefe('Eingehende ungelesene Nachricht gibt einen Hinweis', neu());
pruefe('Eigene Nachricht bleibt still', !neu({ letzteNachricht: { ...n, absender: 'A' } }));
pruefe('Gelesene, alte oder schon gesehene Nachricht bleibt still',
  !neu({ unreadCount: 0 }) && !neu({}, {}, [], [{ ...chat, letzteNachricht: { ...n, id: 'm2', zeit: '2026-12-11T10:01:00Z' } }])
  && !neu({}, {}, [], [chat]));
pruefe('Stummer Chat und ausgeschaltete Chatmitteilungen bleiben still',
  !neu({ muted: true }) && !neu({ mitteilungenAus: true }));
pruefe('Global stumme Profile bleiben still', !neu({}, {}, ['B']));
const bereichsstumm = { [M.stummSchluessel('messenger', 'p', 'B')]: 'an' };
pruefe('Bereichsstummschaltung greift für Profile und Gruppen',
  !neu({}, bereichsstumm) && !neu({}, { [M.stummSchluessel('messenger', 'g', chat.id)]: 'an' }));
pruefe('Stummschaltung lässt den anderen Bereich unverändert',
  neu({}, bereichsstumm, [], [], 'communities'));
pruefe('Lokaler Ton und Vibration erben den globalen Schalter oder überschreiben ihn',
  !M.aktiv({ toene: 'aus', 'toene:videos': 'Wie global' }, 'toene', 'videos')
  && M.aktiv({ vibration: 'aus', 'vibration:communities': 'An' }, 'vibration', 'communities')
  && !M.aktiv({ vorschau: 'an', 'vorschau:messenger': 'Aus' }, 'vorschau', 'messenger'));

const signal = { chatId: chat.id, absender: n.absender, zeit: n.zeit };
const erstChat = M.chatHinweisfilter();
const erstGlocke = M.chatHinweisfilter();
pruefe('Chat und Glocke melden dasselbe Ereignis unabhängig von der Reihenfolge genau einmal',
  erstChat('chat', signal) && !erstChat('glocke', signal)
  && erstGlocke('glocke', signal) && !erstGlocke('chat', signal));
pruefe('Zwei gleichzeitige Chatnachrichten bleiben eigenständig',
  erstChat('chat', signal) && erstChat('chat', signal)
  && erstChat('glocke', { ...signal, chatId: 'anderer-chat' }));
pruefe('Erste Nachricht eines bekannten leeren Chats bleibt nach späterem Zeitstempel im anderen Chat hörbar',
  neu({}, {}, [], [{...chat, letzteNachricht: undefined}, { ...chat, id: 'anderer-chat', letzteNachricht: { ...n, zeit: '2026-12-11T10:01:00Z' } }]));

console.log('\n4. Schema-Entwurf: stumm → keine Mitteilung');
const datei = fs.readdirSync(WURZEL).find((d) => /^SUPABASE_SCHEMA_\w+_stumm_mitteilungen\.sql$/.test(d));
pruefe('Entwurf vorhanden', !!datei, datei || '');
if (datei) {
  const sql = lies(datei);
  pruefe('Konto stumm (mutes)', /from public\.mutes m\s+where m\.user_id = p_an and m\.muted_user_id = p_von/.test(sql));
  pruefe('Community stumm (community_members.is_muted)', /community_members cm[\s\S]{0,120}cm\.is_muted/.test(sql));
  pruefe('Chat stumm (chat_members.is_muted)', /chat_members ch[\s\S]{0,120}ch\.is_muted/.test(sql));
  pruefe('mitteilung_anlegen fragt die Regel ab', /function public\.mitteilung_anlegen[\s\S]*?mitteilung_stumm\(p_an, p_von, p_zielart, p_ziel\)[\s\S]*?insert into public\.notifications/.test(sql));
  pruefe('benachrichtige fragt die Regel ab', /function public\.benachrichtige[\s\S]*?mitteilung_stumm\(empfaenger, ausloeser, ziel_typ, ziel_id\)[\s\S]*?insert into public\.notifications/.test(sql));
  const funktionen = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  const ohneRevoke = funktionen.filter((f) => !new RegExp(`revoke execute on function public\\.${f}\\([^)]*\\)\\s+from public, anon, authenticated`).test(sql));
  pruefe(`Jede der ${funktionen.length} Funktionen verliert EXECUTE für PUBLIC/anon/authenticated`, ohneRevoke.length === 0, ohneRevoke.join(', '));
}

console.log(`\n${geprueft - fehler}/${geprueft} Prüfungen bestanden.`);
process.exit(fehler === 0 ? 0 : 1);
