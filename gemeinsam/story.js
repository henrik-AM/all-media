/**
 * Storys: Regeln für App und Website.
 *
 * WARUM ES DAS GIBT
 *
 * Henrik am 21.09.2026 (Kasten 11): „Unter Home wird kein Story-Ring
 * angezeigt, obwohl das Profil eine Story online hat. Henrik erwartet weitere
 * solche Fälle."
 *
 * Die Ursache war keine einzelne falsche Zeile. Jede Stelle entschied selbst,
 * ob eine Person „eine Story hat":
 *   - Home las die Videos-Leiste (nur Storys mit in_videos von Gefolgten),
 *   - das fremde Profil der Website las beide Leisten zusammen,
 *   - das eigene Profil der Website nur die Messenger-Leiste,
 *   - der Beitragskopf der Website zeichnete den Ring immer, auch ohne Story,
 *   - der Beitragskopf der App nie.
 * Fünf Stellen, fünf Regeln. Dieselbe Story hatte damit je nach Bildschirm
 * einen Ring oder keinen.
 *
 * DIE EINE REGEL (bereichstreu)
 *
 *   Videos-Bereich (Home, Kurzformat, Querformat, Profil, Suche, Kommentare):
 *     Ring, wenn die Person eine sichtbare Story mit `in_videos` hat.
 *   Messenger-Bereich (Chatliste, Kontaktprofil, Messenger-Profil):
 *     Ring, wenn die Person eine sichtbare Story mit `in_messenger` hat und
 *     Kontakt ist (oder man selbst ist).
 *
 * Die LEISTE ist enger als der Ring: dort stehen im Videos-Bereich nur
 * Gefolgte (Handbuch: „Storys der gefolgten Profile"), im Messenger nur
 * Kontakte. Der Ring steht dagegen an JEDEM Profilbild einer Person, deren
 * Story man sehen darf — so wie bei Instagram auch an Fremden.
 *
 * Ob man eine Story sehen DARF, entscheidet die Datenbank (Regel „Aktuelle
 * Storys lesen"). Hier wird nur noch sortiert und zugeordnet.
 *
 * WARUM DIE UMD-HÜLLE
 *
 * Wie bei verlauf.js: die Prüfläufe legen den App-Code als blob:-Modul in den
 * Browser, dort gibt es kein `require`. Eingetragen in UMD_BAUSTEINE
 * (app/test/_modulquelle.js).
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.StoryRegeln = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Wie lange eine Bild-Story im Betrachter steht (Millisekunden). */
  const DAUER_BILD = 6000;

  /*
   * Video-Storys (Kasten 15, Henrik am 01.10.2026: „Es sollen auch
   * Video-Stories möglich sein.")
   *
   * Bis dahin galten drei Zahlen, die nicht zusammenpassten: die Kamera der
   * App nahm bis 60 s auf (recordAsync maxDuration), der Betrachter beider
   * Seiten brach nach 30 s ab, und die Website kannte gar keine Länge — sie
   * konnte überhaupt kein Video als Story hochladen. Eine 45-s-Story lief
   * damit in der App bis zur Hälfte und sprang dann weiter.
   *
   * Jetzt eine Zahl für alles: Aufnahme, Auswahl aus der Galerie, Betrachter.
   * 60 s wie bei Instagram.
   *
   * Die Größe kommt aus dem Speicher: der Eimer `media` nimmt höchstens
   * 52428800 Bytes je Datei (SUPABASE_SCHEMA_23_audit.sql, file_size_limit).
   * Wer darüber liegt, bekommt hier einen verständlichen Satz statt eines
   * Speicherfehlers nach langem Hochladen.
   */
  const VIDEO_SEKUNDEN_HOECHSTENS = 60;
  const VIDEO_BYTES_HOECHSTENS = 52428800;
  /** Obergrenze im Betrachter — dieselbe Zahl, in Millisekunden. */
  const DAUER_VIDEO_HOECHSTENS = VIDEO_SEKUNDEN_HOECHSTENS * 1000;
  /**
   * Bitrate für die Aufnahme im Browser (MediaRecorder): 2,5 Mbit/s plus Ton
   * ergeben gut 19 MB in 60 s — sicher unter der Grenze des Eimers.
   */
  const VIDEO_BITRATE_WEB = 2500000;

  /*
   * Die Videoformate, die der Eimer annimmt (allowed_mime_types, Schema 23).
   * Ein MediaRecorder meldet seinen Typ mit Zusatz („video/webm;codecs=vp8,
   * opus") — der Speicher vergleicht aber den reinen Typ. Darum hier ohne
   * Zusatz.
   */
  const VIDEO_TYPEN = ['video/mp4', 'video/quicktime', 'video/webm'];

  /** Den reinen Videotyp aus einer MIME-Angabe, oder null, wenn er nicht erlaubt ist. */
  function videoTyp(mime) {
    const rein = String(mime || '').split(';')[0].trim().toLowerCase();
    return VIDEO_TYPEN.includes(rein) ? rein : null;
  }

  /** Die Dateiendung zum Videotyp — sie entscheidet in beiden Oberflächen, ob abgespielt wird. */
  function videoEndung(mime) {
    const typ = videoTyp(mime);
    return typ === 'video/webm' ? 'webm' : typ === 'video/quicktime' ? 'mov' : 'mp4';
  }

  /**
   * Darf dieses Video eine Story werden? Gibt den Grund zurück, wenn nicht,
   * sonst null. Unbekannte Werte (null/undefined) gelten als passend — dann
   * entscheidet die Aufnahme selbst (maxDuration) bzw. der Speicher.
   *
   * `sekunden` darf eine halbe Sekunde über der Grenze liegen: Kameras
   * schneiden nicht auf das Bild genau, eine 60-s-Aufnahme meldet oft 60,2 s.
   */
  function videoPruefen({ sekunden, bytes, mime } = {}) {
    if (mime !== undefined && mime !== null && mime !== '' && !videoTyp(mime)) {
      return 'Dieses Videoformat geht nicht. Erlaubt sind MP4, MOV und WebM.';
    }
    if (Number.isFinite(sekunden) && sekunden > VIDEO_SEKUNDEN_HOECHSTENS + 0.5) {
      return `Eine Video-Story darf höchstens ${VIDEO_SEKUNDEN_HOECHSTENS} Sekunden lang sein — dieses Video hat ${Math.round(sekunden)} s.`;
    }
    if (Number.isFinite(bytes) && bytes > VIDEO_BYTES_HOECHSTENS) {
      return `Das Video ist zu groß (${Math.ceil(bytes / 1048576)} MB, höchstens ${Math.round(VIDEO_BYTES_HOECHSTENS / 1048576)} MB).`;
    }
    return null;
  }

  /**
   * Wie lange eine Story im Betrachter läuft (Millisekunden).
   * Bild: DAUER_BILD. Video: seine Länge, höchstens DAUER_VIDEO_HOECHSTENS;
   * solange die Länge unbekannt ist, die Obergrenze.
   */
  function storyDauer(mediaType, videoSekunden) {
    if (mediaType !== 'video') return DAUER_BILD;
    const n = Number(videoSekunden);
    return Number.isFinite(n) && n > 0 ? Math.min(n * 1000, DAUER_VIDEO_HOECHSTENS) : DAUER_VIDEO_HOECHSTENS;
  }

  /*
   * Die Schriften der Story-Bearbeitung (Kasten 11.6). Vorbild Instagram:
   * wenige, klar unterscheidbare Stile. `web` ist die CSS-Schriftfamilie,
   * `ios`/`android` der Name, den React Native kennt. Nur Schriften, die auf
   * dem Gerät ohnehin da sind, sonst sähe die App anders aus als die Website.
   */
  const SCHRIFTEN = [
    { key: 'klassisch', label: 'Klassisch', web: 'system-ui, -apple-system, sans-serif', ios: 'System', android: 'sans-serif', gewicht: '600', kursiv: false },
    { key: 'kraeftig', label: 'Kräftig', web: 'system-ui, -apple-system, sans-serif', ios: 'System', android: 'sans-serif', gewicht: '900', kursiv: false },
    { key: 'serif', label: 'Serif', web: 'Georgia, "Times New Roman", serif', ios: 'Georgia', android: 'serif', gewicht: '400', kursiv: false },
    { key: 'schreibmaschine', label: 'Schreibmaschine', web: '"Courier New", Courier, monospace', ios: 'Courier New', android: 'monospace', gewicht: '600', kursiv: false },
    { key: 'hand', label: 'Hand', web: '"Snell Roundhand", "Segoe Script", cursive', ios: 'Snell Roundhand', android: 'cursive', gewicht: '400', kursiv: true },
  ];

  /** Die Textfarben — dieselbe Reihe auf beiden Seiten. */
  const FARBEN = ['#FFFFFF', '#000000', '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#0A84FF', '#AF52DE', '#FF2D55'];

  /** Die Filterschlüssel. Die Werte stehen in app/constants/filter.ts und FILTER in web/public/app.js. */
  const FILTER_SCHLUESSEL = ['keiner', 'warm', 'kalt', 'sw', 'sepia', 'kino', 'sonne', 'nacht'];

  /** Höchstens so viele Texte je Story, jeder höchstens so lang. */
  const TEXTE_HOECHSTENS = 10;
  const TEXT_LAENGE = 200;
  /** Höchstens so viele Markierungen je Story. */
  const MARKIERUNGEN_HOECHSTENS = 20;

  const schriftZu = (key) => SCHRIFTEN.find((s) => s.key === key) || SCHRIFTEN[0];

  const zahl = (wert, min, max, ersatz) => {
    const n = Number(wert);
    if (!Number.isFinite(n)) return ersatz;
    return Math.min(max, Math.max(min, n));
  };

  /**
   * Bearbeitungen einer Story in eine feste Form bringen.
   *
   * Gespeichert werden sie als Daten (stories.overlays, jsonb), nicht ins
   * Bild gebrannt: nur so sieht der Betrachter in App und Website dasselbe,
   * und der Text bleibt scharf. Alles, was hier nicht durchgeht, fällt weg —
   * die Spalte wird von beiden Seiten und direkt aus der App beschrieben.
   *
   * Positionen sind relativ (0 bis 1) zur Bildfläche, damit sie auf jedem
   * Bildschirm an derselben Stelle stehen.
   */
  function overlaysPruefen(roh) {
    const quelle = roh && typeof roh === 'object' ? roh : {};
    const texte = Array.isArray(quelle.texte) ? quelle.texte : [];
    const filter = FILTER_SCHLUESSEL.includes(quelle.filter) ? quelle.filter : 'keiner';
    const markiert = Array.isArray(quelle.markiert) ? quelle.markiert : [];
    return {
      filter,
      texte: texte
        .filter((t) => t && typeof t.text === 'string' && t.text.trim())
        .slice(0, TEXTE_HOECHSTENS)
        .map((t) => ({
          text: t.text.trim().slice(0, TEXT_LAENGE),
          schrift: schriftZu(t.schrift).key,
          farbe: FARBEN.includes(t.farbe) ? t.farbe : FARBEN[0],
          hintergrund: Boolean(t.hintergrund),
          groesse: zahl(t.groesse, 14, 64, 28),
          x: zahl(t.x, 0.05, 0.95, 0.5),
          y: zahl(t.y, 0.05, 0.95, 0.5),
        })),
      // Die Namensschilder der Markierten: wo sie auf dem Bild stehen.
      // WER markiert ist, steht in story_tags — das hier ist nur die Lage.
      markiert: markiert
        .filter((m) => m && typeof m.userId === 'string' && m.userId)
        .slice(0, MARKIERUNGEN_HOECHSTENS)
        .map((m) => ({
          userId: m.userId,
          name: typeof m.name === 'string' ? m.name.slice(0, 60) : '',
          x: zahl(m.x, 0.05, 0.95, 0.5),
          y: zahl(m.y, 0.05, 0.95, 0.75),
        })),
    };
  }

  /** Hat die Story überhaupt eine Bearbeitung? */
  function hatOverlays(o) {
    const g = overlaysPruefen(o);
    return g.filter !== 'keiner' || g.texte.length > 0 || g.markiert.length > 0;
  }

  /**
   * Das Ziel einer Story aus der Wahl beim Posten (Kasten 11.5).
   *
   * Aus Videos:    „Nur Videos"     oder „Messenger und Videos"
   * Aus Messenger: „Nur Messenger"  oder „Messenger und Videos"
   *
   * `darfVideos` ist false, wenn die Story-Sichtbarkeit nicht „Alle" ist —
   * dann gibt es den Videos-Bereich für Storys nicht (Schema 30/36).
   */
  function zielWahl(bereich, darfVideos) {
    if (!darfVideos) {
      return [{ key: 'messenger', label: 'Nur Messenger', inMessenger: true, inVideos: false }];
    }
    // E16-6 (6.6, Q66, Henrik 03.12.2026): Teilen in den anderen Bereich wird
    // bei jeder Story entschieden — „auch im Messenger/in Videos teilen“.
    return bereich === 'videos'
      ? [
          { key: 'videos', label: 'Nur Videos', inMessenger: false, inVideos: true },
          { key: 'beide', label: 'Auch im Messenger teilen', inMessenger: true, inVideos: true },
        ]
      : [
          { key: 'messenger', label: 'Nur Messenger', inMessenger: true, inVideos: false },
          { key: 'beide', label: 'Auch in Videos teilen', inMessenger: true, inVideos: true },
        ];
  }

  /**
   * Rohzeilen aus `stories` in die Listen beider Bereiche verteilen.
   *
   * roh:       Zeilen mit id, user_id, media_url, media_type, caption,
   *            created_at, in_videos, in_messenger, overlays, profiles{name}
   * ichId:     die eigene Kennung (in der Liste steht dafür `ichKennung`)
   * kontakte:  Set der Kontakte (Status friend)
   * gefolgte:  Set der gefolgten Konten
   * gesehen / gemocht: Sets von Story-Kennungen
   * markierte: Map story_id -> [{userId, name}]
   * ichKennung: wie die eigene Person in der Oberfläche heißt ('me' / ICH)
   *
   * Ergebnis:
   *   messenger     — Leiste Messenger: eigene (in_messenger) + Kontakte
   *   videos        — Leiste Videos: eigene (in_videos) + Gefolgte
   *   videosAlle    — alle sichtbaren Videos-Storys, auch von Nichtgefolgten.
   *                   Daraus kommt der Ring an Beitragsköpfen und Profilen.
   *
   * Innerhalb einer Person stehen die Storys in Aufnahmereihenfolge (älteste
   * zuerst) — so spielt sie der Betrachter nacheinander ab (Kasten 11.4).
   * Personen: eigene zuerst, dann die mit ungesehenen, dann die neueste
   * Story zuerst.
   */
  function listenBilden({ roh, ichId, kontakte, gefolgte, gesehen, gemocht, markierte, ichKennung }) {
    const kennungIch = ichKennung || 'me';
    const hat = (menge, wert) => Boolean(menge && menge.has && menge.has(wert));
    const alle = (roh || []).map((s) => {
      const eigen = s.user_id === ichId;
      const inVideos = Boolean(s.in_videos);
      // Alte Zeilen ohne die Spalte (vor dem Schema) gelten als Messenger.
      const inMessenger = s.in_messenger === undefined || s.in_messenger === null ? true : Boolean(s.in_messenger);
      const name = eigen ? 'Deine Story' : String((s.profiles && s.profiles.name) || '').split(' ')[0];
      return {
        id: s.id,
        userId: eigen ? kennungIch : s.user_id,
        name,
        own: eigen,
        viewed: eigen ? true : hat(gesehen, s.id),
        liked: hat(gemocht, s.id),
        caption: s.caption || '',
        mediaUri: s.media_url || undefined,
        mediaType: s.media_type === 'video' ? 'video' : 'image',
        aufgenommen: s.created_at || undefined,
        // Kasten 2.1: laufende() nimmt sie nach Ablauf aus den Leisten.
        bis: s.expires_at || undefined,
        // OF Allein 15 (Schema 194): letzte Bearbeitung, unverändert zurückzuschicken.
        bearbeitetAm: s.bearbeitet_am || undefined,
        inVideos,
        inMessenger,
        overlays: s.overlays ? overlaysPruefen(s.overlays) : null,
        // G15-5 (Schema 171): Story aus einem KI-gekennzeichneten Beitrag.
        kiGeneriert: s.ki_generiert === true,
        markiert: (markierte && markierte.get && markierte.get(s.id)) || [],
        _urheber: s.user_id,
      };
    });

    const ohneHilf = (s) => {
      const kopie = Object.assign({}, s);
      delete kopie._urheber;
      return kopie;
    };

    const eigene = alle.filter((s) => s.own);
    const fremde = alle.filter((s) => !s.own);
    /*
     * Wer markiert ist, sieht die Story auch ohne Kontakt oder Folgen — sonst
     * führte die Mitteilung „hat dich in einer Story markiert" ins Leere. Die
     * Datenbank lässt sie ihn lesen (ist_story_markiert, Schema 68).
     */
    const markiertMich = (s) =>
      Boolean(s.overlays && s.overlays.markiert.some((m) => m.userId === ichId));

    const messenger = ordnen(
      [
        ...eigene.filter((s) => s.inMessenger),
        ...fremde.filter((s) => s.inMessenger && (hat(kontakte, s._urheber) || markiertMich(s))),
      ].map(ohneHilf),
      kennungIch
    );
    const videos = ordnen(
      [
        ...eigene.filter((s) => s.inVideos),
        ...fremde.filter((s) => s.inVideos && (hat(gefolgte, s._urheber) || markiertMich(s))),
      ].map(ohneHilf),
      kennungIch
    );
    const videosAlle = ordnen(
      [...eigene.filter((s) => s.inVideos), ...fremde.filter((s) => s.inVideos)].map(ohneHilf),
      kennungIch
    );
    return { messenger, videos, videosAlle };
  }

  /** Die Platzhalterkachel „Deine Story" mit Plus — der Weg zur Kamera. */
  function platzhalter(kennungIch) {
    return {
      id: 'eigene',
      userId: kennungIch || 'me',
      name: 'Deine Story',
      own: true,
      viewed: true,
      liked: false,
      caption: '',
      mediaUri: undefined,
      mediaType: 'image',
      aufgenommen: undefined,
      inVideos: false,
      inMessenger: false,
      overlays: null,
      kiGeneriert: false,
      markiert: [],
    };
  }

  const zeitVon = (s) => (s.aufgenommen ? Date.parse(s.aufgenommen) || 0 : 0);

  /**
   * Nach Person gruppieren und in Leistenreihenfolge flach zurückgeben.
   * Links immer die eigene Kachel — ohne eigene Story als Platzhalter.
   */
  function ordnen(liste, kennungIch) {
    const gruppen = new Map();
    for (const s of liste) {
      if (!gruppen.has(s.userId)) gruppen.set(s.userId, []);
      gruppen.get(s.userId).push(s);
    }
    const reihen = [...gruppen.values()].map((g) => g.slice().sort((a, b) => zeitVon(a) - zeitVon(b)));
    const neueste = (g) => Math.max(...g.map(zeitVon));
    const ungesehen = (g) => g.some((s) => !s.viewed);
    const eigen = reihen.find((g) => g[0].own);
    const fremd = reihen
      .filter((g) => !g[0].own)
      .sort((a, b) => Number(ungesehen(b)) - Number(ungesehen(a)) || neueste(b) - neueste(a));
    return [...(eigen || [platzhalter(kennungIch)]), ...fremd.flat()];
  }

  /** Ist die Story abgelaufen? Ohne `bis` (Highlight, eigene frische Aufnahme) nie. */
  function abgelaufen(s, jetzt) {
    const bis = s && s.bis ? Date.parse(s.bis) : NaN;
    return Number.isFinite(bis) && bis <= (jetzt === undefined ? Date.now() : jetzt);
  }

  /** So lange lässt sich eine Story nach dem Posten ändern. Die Grenze zieht die Datenbank (Schema 194). */
  const BEARBEITEN_MS = 60 * 60 * 1000;

  /** Eigene, fertig gepostete Story in ihrer ersten Stunde? */
  function bearbeitbar(s, jetzt) {
    const t = jetzt === undefined ? Date.now() : jetzt;
    const seit = s && s.aufgenommen ? Date.parse(s.aufgenommen) : NaN;
    return Boolean(s && s.own && s.mediaUri && !/^(neu-|eigene$)/.test(s.id))
      && Number.isFinite(seit) && t < seit + BEARBEITEN_MS && !abgelaufen(s, t);
  }

  /**
   * Kasten 2.1: die Leiste ohne abgelaufene Storys. Bleibt alles, kommt
   * dieselbe Liste zurück, damit nichts neu zeichnet. Läuft die letzte eigene
   * ab, steht wieder der Platzhalter mit dem Plus.
   */
  function laufende(liste, kennungIch, jetzt) {
    const rest = (liste || []).filter((s) => !abgelaufen(s, jetzt));
    if (rest.length === (liste || []).length) return liste;
    return rest.some((s) => s.own) || !liste.some((s) => s.own) ? rest : [platzhalter(kennungIch), ...rest];
  }

  /**
   * Kasten 2.10: Storys stummgeschalteter Personen ans Ende, mit `stumm`.
   * Beim Zeichnen angewandt, damit Umschalten sofort wirkt.
   */
  function stummeAnsEnde(liste, istStumm) {
    const ist = (s) => !s.own && istStumm(s.userId);
    return [
      ...(liste || []).filter((s) => !ist(s)),
      ...(liste || []).filter(ist).map((s) => Object.assign({}, s, { stumm: true })),
    ];
  }

  /**
   * Durch welche Storys der Betrachter aus der Leiste blättert: Stumme laufen
   * nicht von selbst mit, angetippt nur die dieser Person.
   */
  function abspielliste(liste, start, istStumm) {
    return !start.own && istStumm(start.userId)
      ? vonPerson(liste, start.userId)
      : (liste || []).filter((s) => s.own || !istStumm(s.userId));
  }

  /** Die Storys einer Person, in Abspielreihenfolge. */
  function vonPerson(liste, userId) {
    return (liste || []).filter((s) => s.userId === userId && s.id !== 'eigene');
  }

  /**
   * Der Ring an einem Profilbild.
   *
   * 'neu'     — bunter Ring: mindestens eine Story ist ungesehen
   * 'gesehen' — grauer Ring: alle gesehen
   * 'keiner'  — kein Ring
   *
   * `start` ist die Story, mit der der Betrachter beginnt: die erste
   * ungesehene, sonst die erste.
   */
  function ringFuer(liste, userId) {
    const eigene = vonPerson(liste, userId);
    if (eigene.length === 0) return { status: 'keiner', start: null, anzahl: 0 };
    const offen = eigene.find((s) => !s.viewed);
    // Die eigene Story gilt nie als „ungesehen" — der Ring ist trotzdem bunt,
    // damit man sieht, dass sie online ist (wie bei Instagram).
    const bunt = Boolean(offen) || eigene[0].own;
    return { status: bunt ? 'neu' : 'gesehen', start: (offen || eigene[0]).id, anzahl: eigene.length };
  }

  /**
   * Welche Liste für den Ring in einem Bereich gilt.
   * Messenger: die Messenger-Liste. Videos: alle Videos-Storys.
   */
  function ringListe(listen, bereich) {
    if (!listen) return [];
    return bereich === 'messenger' ? listen.messenger || [] : listen.videosAlle || listen.videos || [];
  }

  /*
   * Kasten 16 (Henrik, 01.10.2026): Die Story-Markierung landet im Chat.
   *
   * „Wenn ich im Messenger bei den Stories markiere, soll die Person im Chat
   * zwischen den beiden Personen eine Benachrichtigung bekommen, dass sie
   * markiert wurde." Den Eintrag legt die Datenbank selbst an (Schema 75):
   * eine Zeile in `messages` mit `hinweis = 'story_markierung'`, leerem Text,
   * unverschlüsselt und mit `reply_to_story` auf die Story.
   *
   * Diese Zeile ist keine Sprechblase — niemand hat etwas geschrieben —,
   * sondern eine Hinweis-Karte. Die Sätze dazu stehen hier und nur hier, damit
   * App und Website denselben Wortlaut zeigen und die Chatliste nicht auf
   * einer Seite „Hat dich markiert" und auf der anderen eine leere Zeile.
   */
  const HINWEIS_STORY_MARKIERUNG = 'story_markierung';

  /** Ist diese Nachricht (Rohzeile oder aufbereitet) eine Markierungs-Karte? */
  function istMarkierungsHinweis(n) {
    return Boolean(n) && n.hinweis === HINWEIS_STORY_MARKIERUNG;
  }

  /**
   * Der Satz auf der Karte.
   *   eigene: true  → „Du hast Anna in einer Story markiert" (beim Absender)
   *   eigene: false → „Anna hat dich in einer Story markiert" (beim Empfänger)
   * `name` ist immer das Gegenüber.
   */
  function markierungSatz(eigene, name) {
    const n = String(name || '').trim();
    return eigene
      ? `Du hast ${n || 'jemanden'} in einer Story markiert`
      : `${n || 'Jemand'} hat dich in einer Story markiert`;
  }

  /**
   * Die Zeile in der Chatliste. Ohne sie stünde dort eine leere Vorschau,
   * denn der Text der Hinweis-Nachricht ist absichtlich leer.
   */
  function markierungVorschau(eigene) {
    return eigene ? 'In deiner Story markiert' : 'Hat dich in einer Story markiert';
  }

  /*
   * Kasten 2.5 (Schema 188): das Story-Like steht als eigener Hinweis im Chat,
   * nicht als Nachricht „❤️“. Ein getipptes Herz bleibt damit ein Herz.
   */
  const HINWEIS_STORY_LIKE = 'story_like';

  function istLikeHinweis(n) {
    return Boolean(n) && n.hinweis === HINWEIS_STORY_LIKE;
  }

  /** Markierung oder Like: beide zeigen dieselbe Karte mit Vorschaubild. */
  function istStoryHinweis(n) {
    return istMarkierungsHinweis(n) || istLikeHinweis(n);
  }

  /** Der Satz auf der Karte; `name` ist immer das Gegenüber. */
  function storyHinweisSatz(n, eigene, name) {
    if (!istLikeHinweis(n)) return markierungSatz(eigene, name);
    const wer = String(name || '').trim();
    return eigene ? `Dir gefällt die Story von ${wer || 'dieser Person'}` : `${wer || 'Jemandem'} gefällt deine Story`;
  }

  /** Die Zeile in der Chatliste. */
  function storyHinweisVorschau(n, eigene) {
    if (!istLikeHinweis(n)) return markierungVorschau(eigene);
    return eigene ? 'Story gefällt dir' : 'Gefällt deine Story';
  }

  /**
   * Kasten 2.12: wer die eigene Story gesehen hat, Likes zuerst. Ein Like ohne
   * Ansicht (Ansicht nicht übertragen) zählt mit, sonst fehlte die Person.
   */
  function ansichtenListe(ansichten, likes, ichId) {
    const mag = new Set((likes || []).map((l) => l.user_id));
    const gesehen = new Set((ansichten || []).map((a) => a.user_id));
    const zeile = (z) => ({
      id: z.user_id,
      name: (z.profiles && z.profiles.name) || 'Unbekannt',
      handle: (z.profiles && z.profiles.handle) || '',
      zeit: z.viewed_at || null,
      gefaellt: mag.has(z.user_id),
    });
    const alle = [...(likes || []).filter((l) => !gesehen.has(l.user_id)), ...(ansichten || [])]
      .filter((z) => z.user_id !== ichId)
      .map(zeile);
    return [...alle.filter((z) => z.gefaellt), ...alle.filter((z) => !z.gefaellt)];
  }

  /** Steht auf der Karte, wenn die Story abgelaufen oder gelöscht ist. */
  const STORY_NICHT_VERFUEGBAR = 'Story nicht mehr verfügbar';

  /**
   * Der Text über den Annehmen/Ablehnen-Knöpfen, wenn eine Chat-Anfrage aus
   * einer Story-Markierung entstanden ist. Die markierende Person hat nicht
   * „geschrieben" — die Anfrage hat die Datenbank angelegt (Schema 75).
   */
  function markierungAnfrageText(eigene, name) {
    return eigene
      ? `${name} sieht deine Markierung als Chat-Anfrage. Schreiben kannst du hier, sobald ${name} sie angenommen hat.`
      : `${name} hat dich in einer Story markiert. Nimmst du an, könnt ihr hier schreiben.`;
  }

  return {
    DAUER_BILD,
    DAUER_VIDEO_HOECHSTENS,
    VIDEO_SEKUNDEN_HOECHSTENS,
    VIDEO_BYTES_HOECHSTENS,
    VIDEO_BITRATE_WEB,
    VIDEO_TYPEN,
    videoTyp,
    videoEndung,
    videoPruefen,
    storyDauer,
    SCHRIFTEN,
    FARBEN,
    FILTER_SCHLUESSEL,
    TEXTE_HOECHSTENS,
    TEXT_LAENGE,
    MARKIERUNGEN_HOECHSTENS,
    schriftZu,
    overlaysPruefen,
    hatOverlays,
    zielWahl,
    listenBilden,
    ordnen,
    platzhalter,
    vonPerson,
    ringFuer,
    ringListe,
    HINWEIS_STORY_MARKIERUNG,
    STORY_NICHT_VERFUEGBAR,
    istMarkierungsHinweis,
    markierungSatz,
    markierungVorschau,
    markierungAnfrageText,
    HINWEIS_STORY_LIKE,
    istLikeHinweis,
    istStoryHinweis,
    storyHinweisSatz,
    storyHinweisVorschau,
    abgelaufen,
    BEARBEITEN_MS,
    bearbeitbar,
    laufende,
    stummeAnsEnde,
    abspielliste,
    ansichtenListe,
  };
});
