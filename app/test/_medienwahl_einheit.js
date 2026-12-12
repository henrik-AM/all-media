/**
 * E16-10 (Q50–Q53, Q65): Rechnung aus gemeinsam/medienwahl.js — Auto-Download
 * je Netz und Medienart, Datensparmodus, Größengrenze im Mobilfunk,
 * Medienqualität und Größenangaben. Dieselbe Rechnung nutzen App
 * (app/lib/medienwahl.ts, ChatDetailScreen) und Website (anhangInhalt).
 *
 * Der Mobilfunk-Zweig lässt sich im Simulator nicht herstellen; er ist hier
 * belegt, die Oberfläche mit „Nie“ im Simulator und im Browser.
 *
 * Start: node test/_medienwahl_einheit.js
 */
const M = require('../../gemeinsam/medienwahl');

let geprueft = 0;
let fehler = 0;
const pruefe = (name, ok, info) => {
  geprueft++;
  if (!ok) fehler++;
  console.log(`  ${ok ? 'OK  ' : 'FEHL'} ${name}${info ? `  — ${info}` : ''}`);
};
const MB = 1024 * 1024;
const e = (o) => M.entscheiden({ werte: {}, netz: 'wlan', ...o });

console.log('1. Netz erkennen');
pruefe('WIFI → wlan', M.netz('WIFI') === 'wlan' && M.netz('wifi') === 'wlan' && M.netz('ETHERNET') === 'wlan');
pruefe('CELLULAR → mobil', M.netz('CELLULAR') === 'mobil' && M.netz('cellular') === 'mobil' && M.netz('4g') === 'mobil');
pruefe('NONE → offline', M.netz('NONE') === 'offline');
pruefe('unbekannt/leer → unbekannt', M.netz('UNKNOWN') === 'unbekannt' && M.netz(undefined) === 'unbekannt' && M.netz('') === 'unbekannt');

console.log('2. Voreinstellung und alte Wahl');
pruefe('Fotos standardmäßig WLAN und Mobilfunk', M.wahl({}, 'foto') === M.IMMER);
pruefe('Videos standardmäßig nur im WLAN', M.wahl({}, 'video') === M.WLAN);
pruefe('alte Wahl „Nie“ gilt für beide', M.wahl({ autoDownload: 'Nie' }, 'foto') === M.NIE && M.wahl({ autoDownload: 'Nie' }, 'video') === M.NIE);
pruefe('alte Wahl „Immer“ → WLAN und Mobilfunk', M.wahl({ autoDownload: 'Immer' }, 'video') === M.IMMER);
pruefe('neue Wahl sticht alte', M.wahl({ autoDownload: 'Nie', autoDownloadFotos: M.IMMER }, 'foto') === M.IMMER);
pruefe('unbekannter Wert → Voreinstellung', M.wahl({ autoDownloadVideos: 'Quatsch' }, 'video') === M.WLAN);

console.log('3. Entscheiden');
pruefe('Foto im WLAN lädt', e({ art: 'foto' }).laden);
pruefe('Video im WLAN lädt (Voreinstellung)', e({ art: 'video' }).laden);
pruefe('Video im Mobilfunk lädt nicht (Voreinstellung)', !e({ art: 'video', netz: 'mobil' }).laden);
pruefe('Foto im Mobilfunk lädt (Voreinstellung, klein)', e({ art: 'foto', netz: 'mobil', bytes: 2 * MB }).laden);
pruefe('Nie: auch im WLAN nicht', !e({ art: 'foto', werte: { autoDownloadFotos: M.NIE } }).laden);
pruefe('Nie: Grund nennt die Wahl', /Nie/.test(e({ art: 'video', werte: { autoDownloadVideos: M.NIE } }).grund));
pruefe('eigene Medien laden immer', e({ art: 'foto', eigen: true, werte: { autoDownloadFotos: M.NIE } }).laden);
pruefe('unbekanntes Netz zählt als WLAN', e({ art: 'video', netz: 'unbekannt' }).laden);
pruefe('offline lädt nicht', !e({ art: 'foto', netz: 'offline' }).laden);
pruefe('Datensparmodus sperrt Mobilfunk', !e({ art: 'foto', netz: 'mobil', datensparen: true }).laden);
pruefe('Datensparmodus lässt WLAN', e({ art: 'foto', netz: 'wlan', datensparen: true }).laden);
pruefe('Grenze 15 MB im Mobilfunk', !e({ art: 'foto', netz: 'mobil', bytes: 16 * MB }).laden && e({ art: 'foto', netz: 'mobil', bytes: 14 * MB }).laden);
pruefe('Grenze 5 MB wählbar', !e({ art: 'video', netz: 'mobil', bytes: 6 * MB, werte: { autoDownloadVideos: M.IMMER, autoDownloadGrenze: 'Bis 5 MB' } }).laden);
pruefe('Ohne Grenze', e({ art: 'video', netz: 'mobil', bytes: 49 * MB, werte: { autoDownloadVideos: M.IMMER, autoDownloadGrenze: 'Ohne Grenze' } }).laden);
pruefe('Grenze gilt im WLAN nicht', e({ art: 'video', netz: 'wlan', bytes: 49 * MB }).laden);
pruefe('unbekannte Größe im Mobilfunk mit Grenze: erst auf Tippen (R1)', !e({ art: 'foto', netz: 'mobil' }).laden && /unbekannt/.test(e({ art: 'foto', netz: 'mobil', bytes: null }).grund));
pruefe('unbekannte Größe, „Ohne Grenze“: lädt', e({ art: 'foto', netz: 'mobil', werte: { autoDownloadGrenze: 'Ohne Grenze' } }).laden);
pruefe('bekannte Größe unter Grenze: lädt', e({ art: 'foto', netz: 'mobil', bytes: 3 * MB }).laden);
pruefe('Netz wird noch geprüft: nicht laden (R1)', !e({ art: 'foto', netz: 'pruefen' }).laden);
pruefe('Netz geprüft, eigene Medien laden trotzdem', e({ art: 'foto', netz: 'pruefen', eigen: true }).laden);
pruefe('andere Anhänge laden wie bisher', e({ art: null, netz: 'mobil', werte: { autoDownloadFotos: M.NIE } }).laden);

console.log('4. Medienart');
pruefe('image/gif → foto', M.art('image') === 'foto' && M.art('gif') === 'foto' && M.art('image/jpeg') === 'foto');
pruefe('video → video', M.art('video') === 'video' && M.art('', 'https://x/a.mp4?token=1') === 'video');
pruefe('ohne Typ und Adresse → null', M.art('', '') === null);

console.log('5. Medienqualität');
pruefe('Standard ist Voreinstellung', M.stufe({}) === 'Standard' && M.vorgabe({}).videoQualitaet === '720p');
pruefe('Hoch = 1080p', M.vorgabe({ medienqualitaet: 'Hoch' }).videoQualitaet === '1080p');
pruefe('Original = unverändert', M.vorgabe({ medienqualitaet: 'Original' }).videoQualitaet === '2160p' && M.vorgabe({ medienqualitaet: 'Original' }).bildKante === null);
pruefe('Datensparend = 480p', M.vorgabe({ medienqualitaet: 'Datensparend' }).videoQualitaet === '480p');
pruefe('vier Stufen', M.QUALI_WAHL.length === 4);
pruefe('Foto 4032×3024 bei 2048 → 2048×1536', JSON.stringify(M.bildZiel(4032, 3024, 2048)) === JSON.stringify({ breite: 2048, hoehe: 1536 }));
pruefe('Hochformat skaliert die lange Kante', JSON.stringify(M.bildZiel(1000, 3000, 1500)) === JSON.stringify({ breite: 500, hoehe: 1500 }));
pruefe('kleiner als Stufe: nicht vergrößern', M.bildZiel(800, 600, 2048) === null);
pruefe('Original: nicht verkleinern', M.bildZiel(4032, 3024, null) === null);

console.log('6. Größen');
pruefe('0 → 0 KB', M.groesse(0) === '0 KB');
pruefe('1536 → 2 KB', M.groesse(1536) === '2 KB', M.groesse(1536));
pruefe('1,5 MB', M.groesse(1.5 * MB) === '1,5 MB', M.groesse(1.5 * MB));
pruefe('23 MB ohne Nachkomma', M.groesse(23.4 * MB) === '23 MB', M.groesse(23.4 * MB));
pruefe('GB', M.groesse(2.5 * 1024 * MB) === '2,5 GB', M.groesse(2.5 * 1024 * MB));
pruefe('Platzhalter mit Größe', M.platzhalter('video', 12.4 * MB) === 'Video · 12 MB', M.platzhalter('video', 12.4 * MB));
pruefe('Platzhalter ohne Größe', M.platzhalter('foto', 0) === 'Foto');
pruefe('Bereichsnamen', M.bereichName('messages') === 'Chats' && M.bereichName('posts') === 'Beiträge und Videos' && M.bereichName('xyz') === 'Sonstiges');

console.log('7. Texte ehrlich');
pruefe('Auto-Download nennt Roaming-Grenze', /Roaming/.test(M.AUTO_INFO));
pruefe('Datensparen nennt beide Wirkungen', /Feed/.test(M.DATENSPAREN_INFO) && /Chats/.test(M.DATENSPAREN_INFO));
pruefe('Qualität nennt Plattformgrenze Video', /Website/.test(M.QUALI_GRENZEN) && /Mediathek/.test(M.QUALI_GRENZEN));
pruefe('Download-Erlaubnis trennt von eigenem Download', /Automatischer Download/.test(M.DOWNLOAD_ERLAUBNIS_INFO) && /Bildschirmfotos/.test(M.DOWNLOAD_ERLAUBNIS_INFO));
pruefe('Speicher trennt Zwischenspeicher und endgültig', /Zwischenspeicher/.test(M.SPEICHER_INFO) && /Endgültig/.test(M.SPEICHER_INFO));

console.log(`\n${geprueft - fehler}/${geprueft} bestanden`);
process.exit(fehler ? 1 : 0);
