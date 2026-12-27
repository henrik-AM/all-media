/**
 * Übersetzten App-Code zu EINER Datei ohne Importe zusammenlegen.
 *
 * WARUM ES DAS GIBT
 *
 * Drei Prüfläufe (_aktionen, _handbuch, _gleichstand) führen echten App-Code
 * im Browser aus: `aktionen.ts` bzw. `daten.ts` werden mit tsc übersetzt und
 * als `blob:`-Modul in die Seite geladen. Das ging nur, solange diese Dateien
 * ausschließlich Typen importierten — Typen verschwinden beim Übersetzen, und
 * übrig blieb eine Datei ohne jeden Import. Genau so stand es auch als
 * Annahme in _gleichstand.js.
 *
 * Mit der Sicherheitsprüfung vom 04.09.2026 stimmt das nicht mehr: beide
 * Dateien importieren jetzt `signiereMedien` aus `./medien` — einen echten
 * Wert, keinen Typ. Ein `blob:`-Modul hat keine Herkunft, an der ein
 * relativer Pfad hängen könnte, und der Browser meldet
 * „Failed to resolve module specifier './medien'".
 *
 * Hier wird deshalb aus zwei übersetzten Dateien eine gemacht: die Exporte
 * des Hilfsmoduls werden zu gewöhnlichen Deklarationen, die Importzeile im
 * Hauptteil fällt weg. Kein Bündler nötig, und die Annahme „eine Datei ohne
 * Importe" gilt wieder.
 */

const fs = require('fs');
const path = require('path');

/** Eine bestimmte übersetzte Datei im Bauordner finden. */
function finde(ordner, name) {
  for (const eintrag of fs.readdirSync(ordner, { withFileTypes: true })) {
    const voll = path.join(ordner, eintrag.name);
    if (eintrag.isDirectory()) {
      const treffer = finde(voll, name);
      if (treffer) return treffer;
    } else if (eintrag.name === name) {
      return voll;
    }
  }
  return null;
}

/**
 * Die gemeinsamen Spaltenlisten als Deklarationen ohne `module.exports`.
 *
 * `gemeinsam/spalten.js` benutzen App und Website zusammen. Die Datei ist
 * CommonJS, damit der Node-Server sie ohne Uebersetzungsschritt laden kann —
 * im blob:-Modul des Browsers gibt es aber weder `module` noch einen Pfad,
 * an dem `../../gemeinsam/spalten` haengen koennte. Uebrig bleiben soll nur
 * das, was die Datei ohnehin ist: ein paar `const`-Zeilen.
 *
 * Ohne das schlagen _gleichstand und _aktionen mit
 * „Failed to resolve module specifier" fehl — und zwar mitten im Lauf, nach
 * ein paar bestandenen Pruefungen. Genau so ist es beim Zusammenlegen der
 * Spaltenlisten passiert.
 */
function gemeinsameSpalten() {
  const datei = path.join(__dirname, '..', '..', 'gemeinsam', 'spalten.js');
  if (!fs.existsSync(datei)) return '';
  return fs
    .readFileSync(datei, 'utf8')
    // Der Exportblock am Ende faellt weg, die Deklarationen bleiben stehen.
    .replace(/module\.exports\s*=\s*\{[\s\S]*?\};?\s*$/m, '');
}

/**
 * Die uebrigen gemeinsamen Bausteine aus `gemeinsam/` beilegen.
 *
 * `telefon.js` und `passwort.js` sind — wie `krypto.js` — UMD: unter Node
 * setzen sie `module.exports`, im Browser `globalThis.<Name>`. Im blob:-Modul
 * gibt es kein `module`, also greift von selbst der Browser-Zweig; nur der
 * `require(...)`-Aufruf im uebersetzten App-Code muss noch auf das Ergebnis
 * zeigen.
 *
 * Nachgetragen am 07.09.2026, nachdem `aktionen.ts` und `personSuche.ts` die
 * Telefonregel aus `gemeinsam/telefon.js` holten. Drei Laeufe (_aktionen,
 * _handbuch, _kanal) kippten daraufhin mit „require is not defined" — und
 * zwar mitten im Lauf, nach ein paar bestandenen Pruefungen. Wer hier einen
 * neuen gemeinsamen Baustein einfuehrt, muss ihn in diese Liste eintragen.
 */
const UMD_BAUSTEINE = [
  ['inteilen', 'InTeilen'],
  ['mitteilungseinstellungen', 'Mitteilungseinstellungen'],
  ['chat-hintergrund', 'ChatHintergrund'],
  ['nachrichtenfrist', 'Nachrichtenfrist'],
  ['chateinstellungen', 'ChatEinstellungen'],
  ['chat-sicherung', 'ChatSicherung'],
  ['beitragschema', 'Beitragschema'],
  ['einzelbeitrag', 'Einzelbeitrag'],
  ['telefon', 'Telefon'],
  ['passwort', 'Passwort'],
  // 21.09.2026: `kommentar.js` kam fuer „Meine Kommentare" dazu — und genau
  // dieselben drei Laeufe kippten wieder. Der Hinweis oben stand da, der
  // Eintrag fehlte trotzdem.
  ['kommentar', 'Kommentar'],
  // 21.09.2026: `rang.js` kam mit dem Feed-Algorithmus dazu (Schema 51).
  // Diesmal gleich mit dem Baustein eingetragen statt hinterher.
  ['rang', 'Rang'],
  // 22.09.2026: Benutzername und Geburtsdatum bei der Anmeldung (Schema 52).
  // `alter.js` liest global.Telefon — muss also nach `telefon` stehen.
  ['benutzername', 'Benutzername'],
  ['alter', 'Alter'],

  // 26.09.2026: `teilen.js` für das Teilen-Blatt (Feedback 21.09., Kasten 4).

  ['teilen', 'Teilen'],
  // 28.09.2026: `verlauf.js` für „Mein Verlauf" (Feedback 21.09., Kasten 10).
  ['verlauf', 'Verlauf'],
  ['profilglocke', 'Profilglocke'],
  ['inhalts-insights', 'InhaltsInsights'],
  // 29.09.2026: `story.js` — eine Story-Regel für Ring, Leiste und Bearbeitung
  // (Feedback 21.09., Kasten 11).
  ['story', 'StoryRegeln'],

  // 28.09.2026: `liedtext.js` fuer die gesungene Zeile auf der Sound-Seite
  // (Feedback 21.09., Kasten 7, Schema 63).
  ['liedtext', 'Liedtext'],
  // 28.09.2026: `naehe.js` fuer die Ortsliste in der Kartenansicht eines
  // Standorts (Feedback 21.09., Kasten 7.1).
  ['naehe', 'Naehe'],
  // 29.09.2026: `soundstellen.js` fuer Wellenform und meist verwendete
  // Stellen auf der Sound-Seite (Feedback 21.09., Kasten 7.5, Schema 67).
  ['soundstellen', 'SoundStellen'],
  // 29.09.2026: `sammlungen.js` fuer Ringfarben und Titelbild von Playlists
  // und Highlights (Feedback 21.09., Kasten 12.7-12.9).
  ['sammlungen', 'Sammlungen'],
  // 29.09.2026: `spende.js` fuer das Spendenziel im Profil (Kasten 12.3).
  ['spende', 'Spende'],
  // 29.09.2026: `zahlung.js` fuer Spendencode und Zahlungsmethoden
  // (Feedback 21.09., Kasten 13.2/13.3, Schema 72).
  ['zahlung', 'Zahlung'],
  // 01.10.2026: `sichtbarkeit.js` fuer Stufennamen und die Stufe
  // „Nur Follower" bei den Likes (Feedback, Kasten 19, Schema 76).
  ['sichtbarkeit', 'Sichtbarkeit'],
  // 06.10.2026: `chatabgleich.js` — Takt, Stand und Zusammenlegen offener
  // Chats und der Chatliste (Kasten 27, verfaelschte Chats).
  ['chatabgleich', 'ChatAbgleich'],
  // 06.10.2026: `lenkung.js` fuer „Feed steuern" (Kasten 24, Schema 82) —
  // daten.ts und lib/lenkung.ts holen ihn. Gleich mit dem Baustein eingetragen.
  ['lenkung', 'Lenkung'],
  // 06.10.2026: `farbfilter.js` fuer Einstellungen → Farbfilter (Kasten 21).
  // Heute nur von Komponenten gebraucht, nicht von aktionen.ts/daten.ts —
  // eingetragen, damit es nicht wieder erst beim ersten Kippen auffaellt.
  ['farbfilter', 'Farbfilter'],
  ['darstellung', 'Darstellung'],
  // 06.10.2026: `bildschirmzeit.js` fuer die eigene Bildschirmzeit —
  // Bereiche, Sperre, Restzeit, Uhr (Kasten 22).
  ['bildschirmzeit', 'Bildschirmzeit'],
  // 26.11.2026: `sicherheit.js` fuer Spenden-PIN, Entsperrcode, Passwort,
  // Zwei-Faktor und Geraete (Einstellungen 16.11., Kasten 4). Liest Zahlung,
  // Bildschirmzeit und Passwort — muss also danach stehen.
  ['sicherheit', 'Sicherheit'],
  // 08.10.2026: `markierung.js` fuer @-Markierungen (Kasten 25) — aktionen.ts,
  // MarkierungsEingabe und MarkierterText holen ihn. Gleich mit eingetragen.
  ['markierung', 'Markierung'],
  // 22.10.2026: `konto-loeschen.js` — echtes Konto löschen (Auftrag Recht/
  // Sicherheit, Kasten RS 2, Schema 103). Einstellungen in App und Website.
  ['konto-loeschen', 'KontoLoeschen'],
  ['datenexport', 'Datenexport'],
  // 22.10.2026: `rechtstexte.js` — Nutzungsbedingungen, Datenschutz, Impressum
  // (Kasten RS 1). Liest global.Alter — muss nach `alter` stehen.
  ['rechtstexte', 'Rechtstexte'],

  // 25.10.2026: `meldung.js` — Melden nach DSA Art. 16 (Kasten RS 3, Schema 102).
  // aktionen.ts, MeldenSheet und die Website holen ihn.
  ['meldung', 'Meldung'],

  // 31.10.2026: `einwilligung.js` — Zustimmung mit Fassung und Eltern-Widerruf
  // (Kasten RS 7/5, Schema 106). Liest global.Rechtstexte — muss danach stehen.
  ['einwilligung', 'Einwilligung'],

  // 05.11.2026: `medienadresse.js` — Medienadressen nur vom eigenen Host
  // (Codex-Review, Schema 118). medien.ts und damit jeder Lauf mit
  // signiereMedien holt ihn. Gleich mit dem Baustein eingetragen.
  ['medienadresse', 'MedienAdresse'],
  // 10.10.2026: `profilfelder.js` fuer die Seite „Profil bearbeiten“ (Kasten
  // 1.3, Nachtrag) — aktionen.ts und daten.ts holen ihn. Gleich mit eingetragen.
  ['profilfelder', 'Profilfelder'],
  // 10.10.2026: `chatblase.js` fuer Ziehen zum Antworten und die Karte eines
  // geteilten Beitrags (Feedback 28.09., Kasten 4 und 7) — daten.ts holt ihn.
  ['chatblase', 'Chatblase'],
  // 10.10.2026: `ortsuche.js` fuer „Standort senden" mit Suche und Karte
  // (Feedback 28.09., Kasten 6.5). AnhangSheet und ChatDetailScreen holen ihn.
  ['ortsuche', 'OrtSuche'],
  // 25.12.2026: Karten im Chat (Messenger-Feedback Dezember 2026, Kasten 6).
  ['chatkarten', 'ChatKarten'],
  // 10.10.2026: `anruf.js` fuer den Anrufeintrag im Chat (Feedback 28.09.,
  // Kasten 5, Schema 89) — ChatDetailScreen und CallScreen holen ihn.
  ['anruf', 'Anruf'],
  // 10.10.2026: `ptt.js` fuer die Zeile „Push to Talk" und den Verlauf
  // dahinter (Kasten 8.5/8.6, Schema 90).
  ['ptt', 'Ptt'],
  // 11.10.2026: `kontaktbild.js` — eigenes Kontaktbild und Anzeigename im
  // Messenger (Kasten 28/7.8, Schema 94). Avatar.tsx und daten.ts holen ihn.
  ['kontaktbild', 'Kontaktbild'],
  // 12.10.2026: `gruppe.js` — Gruppeninfo mit Mitgliederliste (Kasten 28/7.9,
  // 7.10). GroupSettingsScreen holt ihn.
  ['gruppe', 'Gruppe'],
  // 20.10.2026: `beitritt.js` — Mitgliederliste und Beitrittsanfragen
  // (Feedback 28.09., Kästen 9 und 15, Schema 97). daten.ts und aktionen.ts holen ihn.
  ['beitritt', 'Beitritt'],
  // 21.10.2026: `freundschaft.js` — Befreunden unter Communitys (Kasten 28/15.4,
  // Schema 98). aktionen.ts und CommunitySearchScreen holen ihn.
  ['freundschaft', 'Freundschaft'],
  // 03.12.2026: `blockieren.js` — Blockieren je Bereich (Einstellungsfeedback
  // 11.26, Kasten 6.4 (E16-6), Schema 149). aktionen.ts und BlockierenSheet holen ihn.
  ['blockieren', 'Blockieren'],
  // 03.12.2026: `folgen.js` — Folgen und Folgeanfragen (Einstellungsfeedback 11.26,
  // Kasten 6.7 (E16-6), Schema 150). aktionen.ts, daten.ts und ProfilContext holen ihn.
  ['folgen', 'Folgen'],
  // 17.12.2026: `kikennzeichnung.js` — KI-Label für Beiträge und Konten (G15-5, Schema 171).
  ['kikennzeichnung', 'KiKennzeichnung'],
  // 21.10.2026: `erstellen.js` — Community und Unterthema erstellen nach Figma
  // (Kästen 28/10.2 und 16, Schema 99). Erstellen-Seiten in App und Website.
  ['erstellen', 'Erstellen'],
  // 25.12.2026: `hilfe.js` — Hilfe in Krisen (OF Allein 17).
  ['hilfe', 'Hilfe'],
  // 26.12.2026: `lizenzen.js` — erzeugte Lizenzhinweise (OF Allein 24).
  ['lizenzen', 'Lizenzen'],
  ['teilen-links', 'TeilenLinks'],
  ['upload', 'MedienUpload'],
  ['karussell', 'Karussell'],
  ['reel', 'Reel'],
  ['analyse', 'Analyse'],
  ['instants', 'Instants'],
  ['instantsdaten', 'InstantsDaten'],
  // 12.12.2026: `medienwahl.js` — Auto-Download, Datensparen, Medienqualität (E16-10).
  ['medienwahl', 'Medienwahl'],
];

function umdTeile() {
  const gemeinsam = path.join(__dirname, '..', '..', 'gemeinsam');
  return UMD_BAUSTEINE.map(([datei]) => {
    const voll = path.join(gemeinsam, `${datei}.js`);
    return fs.existsSync(voll) ? fs.readFileSync(voll, 'utf8') : '';
  })
    .filter(Boolean)
    .join('\n');
}

/**
 * Aus `require('../../gemeinsam/telefon')` wird `globalThis.Telefon`.
 *
 * UND aus `import { a, b } from '../../gemeinsam/rang'` wird
 * `const { a, b } = globalThis.Rang;`.
 *
 * Der zweite Fall kam am 21.09.2026 dazu. `aktionen.ts` holt seine
 * Bausteine mit `require`, `daten.ts` dagegen mit einem ESM-`import` — und
 * den liess die Ersetzung stehen. Der Lauf kippte dann nicht mit „require
 * is not defined", sondern mit „Failed to resolve module specifier", also
 * mit einer anderen Meldung an derselben Stelle. Der Eintrag in
 * UMD_BAUSTEINE war da, er griff nur fuer die halbe Datei.
 *
 * Fuer `gemeinsam/spalten.js` gibt es weiter unten eine eigene Behandlung:
 * die Datei hat keine UMD-Huelle und wird als blanke Deklarationen
 * vorangestellt.
 */
function umdAufloesen(quelltext) {
  return UMD_BAUSTEINE.reduce((text, [datei, name]) => {
    const mitRequire = text.replace(
      new RegExp(`require\\(['"][^'"]*gemeinsam/${datei}(?:\\.js)?['"]\\)`, 'g'),
      `globalThis.${name}`
    );
    return mitRequire.replace(
      new RegExp(
        `^\\s*import\\s*(\\{[^}]*\\})\\s*from\\s*['"][^'"]*gemeinsam/${datei}(?:\\.js)?['"];?\\s*$`,
        'gm'
      ),
      `const $1 = globalThis.${name};`
    );
  }, quelltext);
}

/**
 * Die Verschluesselung so einbauen, dass sie im Browser wirklich rechnet.
 *
 * WARUM NICHT EINFACH EINE ATTRAPPE
 *
 * Seit dem 07.09.2026 laufen `aktionen.ts` und `daten.ts` durch
 * `lib/krypto.ts`. Man koennte das hier durch eine Huelle ersetzen, die alles
 * im Klartext durchreicht — dann liefen die Pruefungen wieder, und geprueft
 * waere weniger als vorher. Genau die Sorte gruener Zahl, die nichts beweist.
 *
 * Stattdessen kommt die echte Rechnung mit: `gemeinsam/tweetnacl.js` und
 * `gemeinsam/krypto.js` sind reines JavaScript und laufen im Browser wie auf
 * dem Geraet. Ersetzt werden nur die drei Stellen, die es im Browser nicht
 * gibt:
 *
 *   - `expo-secure-store`  → `localStorage`. Im Browser gibt es keine
 *     Schluesselkette; der Pruefschluessel liegt unter einem eigenen Namen,
 *     damit er nicht mit dem der Website zusammenfaellt.
 *   - `expo-crypto`        → `crypto.getRandomValues`. Derselbe Zufall, nur
 *     ein anderer Name davor.
 *   - `require(...)`       → die globalen Namen, die die beiden UMD-Dateien
 *     oben ohnehin setzen. Ein blob:-Modul hat kein `require`.
 *
 * WAS DAMIT TROTZDEM NICHT GEPRUEFT IST
 *
 * Die Chats dieser Pruefläufe laufen gegen Demoprofile, und ein Demoprofil hat
 * kein Geraet und damit keinen Schluessel. `fuerChatVerschliessen` steigt
 * deshalb aus und schickt Klartext — richtig so, aber es heisst: geprueft ist
 * hier nur, dass der Krypto-Pfad *durchlaeuft*, nicht dass er verschliesst.
 * Wer sich auf eine gruene Zahl von hier beruft, beruft sich auf zu wenig.
 *
 * Dass wirklich verschlossen wird, weist `test/_krypto.js` nach — dort mit
 * zwei echten Konten, aber ohne App-Code. Der App-Code *mit* zwei echten
 * Konten im Browser fehlt noch.
 */
function kryptoteil(bauOrdner) {
  const datei = finde(bauOrdner, 'krypto.js');
  if (!datei) return '';

  const gemeinsam = path.join(__dirname, '..', '..', 'gemeinsam');
  const nacl = fs.readFileSync(path.join(gemeinsam, 'tweetnacl.js'), 'utf8');
  const rechnung = fs.readFileSync(path.join(gemeinsam, 'krypto.js'), 'utf8');

  const kryptodaten = fs.readFileSync(path.join(gemeinsam, 'kryptodaten.js'), 'utf8').replace(/module\.exports\s*=.*;/, '');
  const attrappen = `${kryptodaten}

const SecureStore = {
  getItemAsync: async (k) => localStorage.getItem('prueflauf.' + k),
  setItemAsync: async (k, v) => localStorage.setItem('prueflauf.' + k, v),
  // Seit dem 16.10.2026 (AR-08) übernimmt lib/krypto.ts das alte Fach ohne
  // Kontokennung und löscht es danach.
  deleteItemAsync: async (k) => localStorage.removeItem('prueflauf.' + k),
};
// lib/kryptofach.ts (seit 15.12.2026): krypto.ts liest nur noch darüber.
const fachLesen = (k) => SecureStore.getItemAsync(k);
const fachSchreiben = (k, v) => SecureStore.setItemAsync(k, v);
const GERAETEART = 'app';
const ExpoCrypto = {
  getRandomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
  randomUUID: () => crypto.randomUUID(),
};
`;

  const app = fs
    .readFileSync(datei, 'utf8')
    .replace(/^\s*import\s+\*\s+as\s+\w+\s+from\s+['"]expo-[\w-]+['"];?\s*$/gm, '')
    .replace(/^\s*import\s+\{[^}]*\}\s+from\s+['"]\.\/kryptofach['"];?\s*$/gm, '')
    .replace(/require\(['"][^'"]*gemeinsam\/tweetnacl['"]\)/g, 'globalThis.nacl')
    .replace(/require\(['"][^'"]*gemeinsam\/krypto['"]\)/g, 'globalThis.Krypto')
    .replace(/const \{ schluesselHolen \} = require\([^;]+;/, '')
    // Dasselbe Wort holen sich daten.ts und aktionen.ts; zweimal im Modul wäre ein Syntaxfehler.
    .replace(/^const \{ inTeilen \} = require\([^;]+;/m, '')
    // Im Prüfbrowser gibt es keine weiteren gespeicherten Konten. Ohne Ersatz warf
    // `require` hier, und das Prüfkonto bekam still gar keinen Schlüssel.
    .replace(/require\(['"]\.\/kontenspeicher['"]\)/g, '{ gespeicherteKonten: async () => [] }')
    // Im Blob gibt es nur ein Modul — aus `export const x` wird `const x`.
    .replace(/^export\s+/gm, '');

  return `${nacl}\n${rechnung}\n${attrappen}\n${app}\n`;
}

/**
 * Den Quelltext einer übersetzten Datei holen, mit `medien.js` und den
 * gemeinsamen Spaltenlisten verschmolzen.
 *
 * @param {string} bauOrdner  Ausgabeordner von tsc
 * @param {string} name       etwa 'aktionen.js' oder 'daten.js'
 * @returns {string|null}
 */
function zusammengelegt(bauOrdner, name) {
  const haupt = finde(bauOrdner, name);
  if (!haupt) return null;

  let quelltext = umdAufloesen(fs.readFileSync(haupt, 'utf8'));

  // Der Import der gemeinsamen Spaltenlisten faellt weg; ihr Inhalt kommt
  // stattdessen vorne dazu.
  quelltext = quelltext.replace(
    /^\s*import\s*\{[^}]*\}\s*from\s*['"][./]*gemeinsam\/spalten(?:\.js)?['"];?\s*$/gm,
    ''
  );
  const spaltenteil = gemeinsameSpalten();

  // Der Import der Verschluesselung faellt ebenso weg; sie kommt vorne dazu.
  quelltext = quelltext.replace(
    /^\s*import\s*\{[^}]*\}\s*from\s*['"]\.\/krypto(?:\.js)?['"];?\s*$/gm,
    ''
  );
  const kryptoQuelle = kryptoteil(bauOrdner);
  // Die Rechnung liegt als UMD, die Kuvertabfrage als blanke Funktion vorne im Blob.
  quelltext = quelltext
    .replace(/require\(['"][^'"]*gemeinsam\/krypto['"]\)/g, 'globalThis.Krypto')
    .replace(/^\s*const \{ kuvertStandHolen \} = require\(['"][^'"]*gemeinsam\/kryptodaten['"]\);\s*$/gm, '');

  /*
   * Die Zugangsdaten (constants/supabase) lesen `process.env` - das gibt es
   * im Browser nicht. daten.ts braucht daraus nur die Website-Adresse fuer
   * Songbild und Hoerprobe (Schema 54, 23.09.2026); im Pruefbrowser ist das
   * die Seite selbst.
   */
  quelltext = quelltext.replace(
    /^\s*import\s*\{[^}]*\}\s*from\s*['"][./]*constants\/supabase(?:\.js)?['"];?\s*$/gm,
    'const SUPABASE_CONFIG = { redirectUrl: location.origin };'
  );

  /*
   * 26.11.2026 (Captcha C6): aktionen.ts holt vor der Passwort-Anmeldung ein
   * Turnstile-Token aus `./captcha`. Das Modul braucht die WebView der App
   * (CaptchaHost) und gibt es im Prüfbrowser nicht. Prüfserver laufen ohne
   * TURNSTILE_SITE_KEY; captchaHolen() liefert dort auch in der App
   * `undefined`. Die Attrappe verhält sich also genau wie das Original.
   */
  quelltext = quelltext.replace(
    /^\s*import\s*\{[^}]*\}\s*from\s*['"]\.\/captcha(?:\.js)?['"];?\s*$/gm,
    'async function captchaHolen() { return undefined; }'
  );

  /*
   * 23.12.2026: `./chatfoto` braucht expo-image-manipulator, expo-file-system und
   * react-native und geht im Prüfbrowser nicht. Kein Lauf hier sendet Fotos; wer
   * es doch tut, soll laut scheitern statt still nichts zu prüfen. Nur Löschen
   * antwortet: Es läuft auch bei Nachrichten ohne Foto mit und meldet dort false.
   */
  quelltext = quelltext.replace(
    /^\s*import\s*\{([^}]*)\}\s*from\s*['"]\.\/chatfoto(?:\.js)?['"];?\s*$/gm,
    (_, namen) => namen.split(',').map((n) => n.trim()).filter(Boolean).map((n) =>
      n === 'chatfotoLoeschen'
        ? `async function ${n}(client, url) { if (url && url.includes('/media/messages/')) throw new Error('${n}: im Prüfbrowser nicht nachgebaut'); return false; }`
        : `function ${n}() { throw new Error('${n}: im Prüfbrowser nicht nachgebaut'); }`
    ).join('\n')
  );

  // 24.12.2026: `./dokument` (Kasten 3) braucht dieselben Module; laut scheitern wie oben.
  quelltext = quelltext.replace(
    /^\s*import\s*\{([^}]*)\}\s*from\s*['"]\.\/dokument(?:\.js)?['"];?\s*$/gm,
    (_, namen) => namen.split(',').map((n) => n.trim()).filter(Boolean).map((n) =>
      n === 'DOKUMENT_NIE_UEBERTRAGEN' ? `const ${n} = 'Diese Datei wurde damals nicht übertragen.';`
        : n === 'dokumentRunde' ? `const ${n} = () => 0;` // liest nur mit, bei jedem Weiterleiten
        : `function ${n}() { throw new Error('${n}: im Prüfbrowser nicht nachgebaut'); }`
    ).join('\n')
  );

  const bausteine = umdTeile();

  const medien = finde(bauOrdner, 'medien.js');
  if (!medien) return `${spaltenteil}\n${bausteine}\n${kryptoQuelle}\n${quelltext}`; // Ohne medien.js.

  // Aus `export function x` wird `function x` — im Blob gibt es nur ein Modul.
  let serverErsetzungen = 0;
  let expoSchalter = 0;
  const hilfsteil = umdAufloesen(fs.readFileSync(medien, 'utf8')).replace(/^export\s+/gm, '')
    // Der Schalter der ausgelieferten Web-App liest process.env beim Laden. Diese
    // Läufe prüfen den App-Zweig, im Prüfbrowser gibt es kein `process`.
    .replace(/^const WEBSITE_EXPO\s*=\s*[^;\n]+;/gm, () => {
      expoSchalter++;
      return 'const WEBSITE_EXPO = false;';
    })
    // Die Serverdeklaration (seit Paket E nur noch in medienServerBasis()) ersetzen,
    // unabhängig vom Domainliteral oder WEBSITE-Wert. Auch eine gesetzte Produkt-Env
    // darf den Prüfserver nicht verlassen. Bei geändertem Quellformat vor dem
    // Browserstart abbrechen.
    .replace(/\bconst server\s*=\s*[^;\n]+;/g, (deklaration) => {
      // Wer die gemeinsame Funktion ruft, bekommt den ersetzten Wert von dort.
      if (/=\s*medienServerBasis\(\);$/.test(deklaration)) return deklaration;
      if (!deklaration.includes('EXPO_PUBLIC_WEB_URL') || !deklaration.includes('WEBSITE')) {
        throw new Error('medien.js: unbekannte Serverdeklaration im Prüfzusammenleger');
      }
      serverErsetzungen++;
      return "const server = location.origin.replace(/\\/$/, '');";
    });
  if (serverErsetzungen !== 1) {
    throw new Error(`medien.js: erwartet 1 lokale Serverersetzung, gefunden ${serverErsetzungen}`);
  }
  if (expoSchalter !== 1) {
    throw new Error(`medien.js: erwartet 1 WEBSITE_EXPO-Schalter, gefunden ${expoSchalter}`);
  }

  // Die Importzeile fliegt raus, egal ob mit oder ohne Strichpunkt.
  quelltext = quelltext.replace(
    /^\s*import\s*\{[^}]*\}\s*from\s*['"]\.\/medien(?:\.js)?['"];?\s*$/gm,
    ''
  );

  const fertig = `${spaltenteil}\n${bausteine}\n${kryptoQuelle}\n${hilfsteil}\n${quelltext}`;
  const offen = fertig.match(/^\s*import\s[^;]*?from\s*['"]\.[^'"]*['"]/gm);
  // Auch ein spätes `require` scheitert im Browser, oft erst mitten im Lauf und in einem catch.
  const spaet = `${quelltext}\n${hilfsteil}\n${kryptoQuelle.slice(kryptoQuelle.indexOf('const SecureStore ='))}`
    .replace(/^\s*(\*|\/\/).*$/gm, '').match(/\brequire\(['"][^'"]*['"]\)/g);
  const luecken = [...(offen || []), ...(spaet || [])];
  if (luecken.length) throw new Error(`${name}: nicht aufgelöste Importe im Prüfzusammenleger: ${luecken.map((z) => z.trim()).join(' | ')}`);
  return fertig;
}

module.exports = { zusammengelegt, finde };
