export type PresenceStatus = 'online' | 'away' | 'offline';
export type ContactStatus = 'friend' | 'pending' | 'blocked';
/*
 * Was in einer Nachricht haengen kann.
 *
 * 'gif', 'sticker' und 'file' kamen am 01.09.2026 dazu — alle drei stehen im
 * Handbuch. Sie sind bewusst eigene Typen und keine Bilder: ein Gif darf
 * nicht mit einem Abspielknopf erscheinen, ein Sticker nicht in einer Blase,
 * und eine Datei braucht Name und Groesse statt einer Vorschau.
 */
export type MediaType = 'image' | 'video' | 'audio' | 'gif' | 'sticker' | 'file';

export interface User {
  id: string;
  name: string;
  handle: string;
  status: PresenceStatus;
  about?: string;
  /** Fuer das Finden ueber die Telefonnummer statt ueber den Benutzernamen. */
  phone?: string;
  /**
   * Die Avatarfarbe aus der Datenbank, als CSS-Verlauf
   * ("linear-gradient(135deg,#FCA2BC,#E04570)").
   *
   * Sie gehoert zur Person, nicht zur Plattform: die Website las sie schon
   * immer aus `profiles.color`, die App wuerfelte sie aus der Kennung. Anna
   * war deshalb im Browser rosa und in der App blau.
   */
  color?: string;
  /**
   * Das Profilbild (Kasten 12.5), unterschrieben — oder nichts, dann
   * zeichnet Avatar die Initialen. Kommt aus `profiles.avatar_url`.
   */
  avatar?: string;
  /** Privates Profil (`profiles.privat`) — Kasten 15.4: „Freundschaftsanfrage senden". */
  privat?: boolean;
  /*
   * E16-6 (Q25, Schema 150 profil_texte): darf ich das Profilbild dieser
   * Person im Messenger bzw. in Videos/Communitys sehen? false → Initialen.
   */
  bildMessenger?: boolean;
  bildProfil?: boolean;
}

export interface Message {
  selbstloeschungAm?: string;
  /** Gerät hat noch kein Kuvert; getrennt von kaputter Chiffre/Absenderwarnung. */
  kuvertFehlt?: boolean;
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  time: string;
  /**
   * Steht nur auf diesem Geraet, die Datenbank kennt die Nachricht (noch)
   * nicht unter dieser Kennung — die eben gesendete, waehrend eine Abfrage
   * laeuft, oder ein beigelegter Eintrag. Das Nachsehen im Takt laesst sie
   * stehen, bis die Datenbank sie liefert (Kasten 27,
   * gemeinsam/chatabgleich.js).
   */
  lokal?: boolean;
  media?: MediaType;
  read?: boolean;
  /** Weitergeleiteter Beitrag oder weitergeleitetes Video. */
  /*
   * Ein geteilter Beitrag (Kasten 7, 28.09.): Bild, Name (`titel` =
   * posts.title, kann leer sein), Beschreibung, Konto. `weg` heisst: die
   * Leseregel gibt ihn nicht (mehr) heraus — die Karte sagt das.
   */
  geteilt?: import('../../gemeinsam/chatblase').GeteilteKarte;
  /** Anhang aus dem Plus in der Nachrichtenzeile. */
  bildUri?: string;
  /**
   * Die Adresse des Anhangs auf dem Server (Henrik 7.9.).
   *
   * Bis dahin wurde `media_url` beim Laden weggeworfen; im Chat stand darum
   * nur „Foto" mit einem Symbol daneben. Wer ein Bild schickt, will das Bild
   * sehen. `bildUri` ist der frisch aufgenommene Anhang, der noch auf dem
   * Geraet liegt — beim naechsten Laden kommt derselbe Anhang hierueber.
   */
  mediaUrl?: string;
  /** Schlüssel des verschlossenen Fotos an `mediaUrl` (Zweierchat, lib/chatfoto.ts). Nur im Arbeitsspeicher. */
  mediaSitzung?: string;
  /** lat/lng nur bei frei gewählten Orten (Kasten 28/6.5, gemeinsam/ortsuche.js). */
  standort?: { name: string; adresse?: string; koordinaten?: string; x?: number; y?: number; lat?: number; lng?: number };
  kontakt?: { id: string; name: string; handle: string };
  /** Story-Anhang (fixiert - nur horizontal swipeable). */
  story?: { id: string; userId: string; mediaUri?: string; mediaType?: 'image' | 'video'; bis?: string };
  /**
   * Kasten 16 (Schema 75): gesetzt heisst, die Zeile ist keine geschriebene
   * Nachricht, sondern ein Hinweis der Datenbank, z. B. Story-Markierung
   * oder Story-Like (Schema 188). Der Chat zeigt dafuer eine Karte statt einer Blase.
   */
  hinweis?: 'story_markierung' | 'story_like' | 'datenschutz_an' | 'datenschutz_aus' | 'standortanfrage';

  /*
   * Die Nachrichten-Werkzeuge aus dem Handbuch, nachgetragen am 01.09.2026.
   *
   * `antwortAuf` und `zitat` sind absichtlich getrennt: eine Antwort zeigt
   * nur den Bezug an, ein Zitat nimmt den Text mit in die eigene Nachricht.
   * Auf einer gemeinsamen Spalte liessen sie sich in der Anzeige nicht mehr
   * auseinanderhalten.
   */
  antwortAuf?: { id: string; text: string; autor: string; fehlt?: boolean; vomErsteller?: boolean };
  zitat?: { id: string; text: string; autor: string };
  /** Name dessen, von dem sie urspruenglich stammt. */
  weitergeleitetVon?: string;
  /** Gesetzt, sobald der Text geaendert wurde — die Blase sagt "bearbeitet". */
  bearbeitet?: boolean;
  /** Wann zuletzt, wie die Datenbank es sagt — so fällt auch eine zweite Änderung auf. */
  bearbeitetAm?: string;
  /** Unterthema: wann zuletzt jemand reagiert hat (Schema 200). */
  reaktionAm?: string;
  /** Die Reaktionen ließen sich nicht vollständig laden: beim nächsten Nachsehen erneut holen. */
  reaktionenOffen?: boolean;
  /**
   * Verschluesselt, aber mit einem Schluessel, den der Absender nie
   * angemeldet hat (AR-04, 16.10.2026). Die Blase sagt „Absender nicht
   * prüfbar" — wer in die Datenbank schreiben kann, koennte sie gefaelscht
   * haben.
   */
  nichtPruefbar?: boolean;
  /** Zurueckgenommen. Die Zeile bleibt, damit Antworten ihren Bezug behalten. */
  zurueckgenommen?: boolean;
  /** Unterthema: Nicht der Absender, sondern der Ersteller der Community hat sie gelöscht (Schema 200). */
  vomErsteller?: boolean;
  /** Emoji je Person, die reagiert hat. */
  reaktionen?: { userId: string; emoji: string }[];
  /** Bei einer Datei: Name und Groesse, sonst steht dort ein graues Kaestchen. */
  datei?: { name: string; groesse: number };
  /**
   * Der Eintrag zu einem Anruf (Henrik 7.9., Schema 35). Gesetzt heisst: diese
   * Zeile ist keine Nachricht, sondern die Notiz „Videoanruf · 02:14". Der
   * Text bleibt leer; was dasteht, entscheidet die Anzeige.
   */
  /*
   * Kasten 5 (Schema 89): `gestartet` — beim Start vermerkt, Dauer 0. Seit
   * es den Zustand gibt, steht der Eintrag auch in Gruppen, Community-Chats
   * und Unterthemen.
   */
  anruf?: { art: 'audio' | 'video'; status: 'gestartet' | 'beendet' | 'verpasst' | 'abgelehnt'; dauer: number };
  /**
   * Kasten 8.5 (Schema 90): diese Zeile im Unterthema ist der Beginn einer
   * Push-to-Talk-Sitzung — „Push to Talk" mit Datum und Uhrzeit. Ihre id ist
   * die Sitzung; antippen zeigt den Verlauf (ptt_messages.sitzung_id).
   */
  pttSitzung?: boolean;
  /** Zeitpunkt der Zeile (ISO) — fuer „Datum und Uhrzeit" der Sitzung. */
  zeitpunkt?: string;
}

/**
 * Ein Insight — das Snapchat-Aequivalent aus dem Handbuch.
 *
 * Nicht zu verwechseln mit den "Insights" im Einstellungsmenue: das ist
 * Statistik zum eigenen Profil. Ein Insight hier ist eine Aufnahme, die an
 * ausgewaehlte Personen geht und fuer die Insight Time zaehlt.
 */
export interface Insight {
  id: string;
  senderId: string;
  mediaUrl: string;
  mediaTyp: 'image' | 'video';
  filter: string;
  /** Anzeigedauer in Sekunden; 0 heisst unbegrenzt ansehen. */
  dauer: number;
  einmal: boolean;
  gespeichert: boolean;
  zeit: string;
  ablauf?: string | null;
  /** Nur bei empfangenen: schon geoeffnet? */
  gesehen?: boolean;
}

export interface InsightStatus {
  id: string;
  kontaktId: string;
  medienart: Insight['mediaTyp'];
  erstellt: string;
  ablauf: string | null;
  richtung: 'empfangen' | 'gesendet';
  einmal: boolean;
  gesehen: boolean;
}

/** Die Insight Time zu einer Person: Tage in Folge. */
export interface InsightStreak {
  userId: string;
  tage: number;
  /** Habe ich heute schon einen geschickt? */
  heuteGesendet: boolean;
  /** Hat die Gegenseite heute schon? Erst wenn beides stimmt, zaehlt der Tag. */
  heuteEmpfangen: boolean;
}

/** Eine Umfrage an einem Beitrag, einer Story oder in einem Kanal. */
export interface Umfrage {
  id: string;
  frage: string;
  mehrfach: boolean;
  endeAt?: string | null;
  beendet: boolean;
  antworten: { id: string; text: string; stimmen: number; gewaehlt: boolean }[];
  gesamt: number;
}

/** Eine Sichtbarkeitsstufe mit ihrer Ausnahmeliste. */
export interface Sichtbarkeit {
  /** Kasten 19: „nur_follower“ gibt es nur beim Bereich likes (Schema 76). */
  stufe: import('../../gemeinsam/sichtbarkeit').SichtbarkeitStufe;
  /** Die Liste der gerade gewählten „bis auf“-Stufe (sonst leer). */
  ausnahmen: string[];
  /*
   * E16-6 (6.10, Schema 148): zwei getrennte Listen. „Niemand bis auf“ führt
   * `erlaubt`, „Alle bis auf“ `gesperrt`. Ein Stufenwechsel verliert keine.
   */
  erlaubt: string[];
  gesperrt: string[];
}

export interface Chat {
  id: string;
  name: string;
  /** Undefined for group chats. */
  userId?: string;
  isGroup: boolean;
  memberIds?: string[];
  preview: string;
  letzteNachricht?: { id: string; absender: string; zeit: string };
  previewMedia?: MediaType;
  time: string;
  unreadCount: number;
  muted?: boolean;
  /** Ende der Stummschaltung (ISO); fehlt es, gilt sie ohne Ende. */
  stummBis?: string;
  /** Erweiterter Chat-Datenschutz (chats.datenschutz, Schema 187), gilt für alle im Chat. */
  datenschutz?: boolean;
  /*
   * Archiviert und Favorit stehen in chat_members — pro Mitglied, nicht pro
   * Chat. lib/daten.ts liest beides seit jeher; benutzt wurde es in der App
   * bis zum 01.09.2026 nicht, weil es hier fehlte.
   */
  archiviert?: boolean;
  favorit?: boolean;
  /*
   * Die Chatsperre (chat_members.is_locked) und "keine Mitteilungen aus
   * diesem Chat" (notifications_off). Beide standen bis zum 17.09.2026 nur in
   * der Datenbank: geladen wurden sie, in den Chat uebernommen nicht. Nach
   * dem Neuladen war die Einstellung deshalb jedes Mal weg.
   */
  gesperrt?: boolean;
  mitteilungenAus?: boolean;
  /**
   * Der Zustand der Chat-Anfrage — aus `chats.anfrage_zustand`.
   *
   * 'pending'  = ich habe angeschrieben und warte. Genau eine Nachricht ist
   *              raus, das Eingabefeld bleibt bis zur Antwort zu.
   * 'incoming' = jemand hat MICH angeschrieben. Ich entscheide: annehmen
   *              oder ablehnen. (Zurueckschreiben nimmt sie ebenfalls an.)
   * 'declined' = ich habe angeschrieben und wurde abgelehnt. Endgueltig.
   * 'accepted' = alles offen.
   *
   * Bis zum 03.09.2026 kam der Zustand aus `contacts.status` des Absenders —
   * also aus einer Zeile, die dem Absender gehoert. Er konnte sie selbst auf
   * 'friend' setzen ("Annahme simulieren"), und damit war die Anfrage eine
   * Zusage an sich selbst. Jetzt steht sie am Chat, wo beide sie sehen.
   */
  requestState?: 'pending' | 'accepted' | 'incoming' | 'declined';
  /** Messenger-Anfrage aus einem Community-Chat (Schema 57). */
  messengerAnfrage?: 'keine' | 'gesendet' | 'eingegangen' | 'abgelehnt' | 'angenommen';
}

export interface Contact {
  id: string;
  /**
   * Wie die Person hier heisst — der Spitzname aus `contacts`, wenn einer
   * gesetzt ist, sonst der Name aus ihrem Profil (Schema 33).
   */
  name: string;
  status: ContactStatus;
  about: string;
  phone?: string;
  /** Freie Notiz zum Kontakt. Nur fuer mich, die andere Seite sieht sie nie. */
  notiz?: string;
  /** Mein eigener Name für die Person, leer ohne. `name` ist die aufgelöste Anzeige. */
  spitzname?: string;
  /** Wie die Person sich selbst nennt. */
  profilname?: string;
  /** Kontakt seit (contacts.created_at). */
  seit?: string;
  /* Schema 191: eigene Angaben, sieht nur das eigene Konto. */
  geburtstag?: string;
  email?: string;
  adresse?: string;
  firma?: string;
}

export interface Profile {
  userId: string;
  bio: string;
  link: string;
  /** Kasten 1.3 (Schema 88): klein neben dem Namen. Leer, solange Schema 88 fehlt. */
  pronomen?: string;
  /** Kasten 1.3 (Schema 88): bis zu fünf Links; ohne Schema 88 nur der alte Einzellink. */
  links?: { url: string; titel: string }[];
  posts: number;
  followers: number;
  following: number;
  isFollowing: boolean;
  /** Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): meine Folgeanfrage ist offen (Schema 150). */
  angefragt?: boolean;
  highlights: string[];
  /** Nur beim eigenen Profil gefüllt (Prototyp „VP + Playlists"). */
  playlists?: string[];
  /** Laufende Spendenaktion — nur beim eigenen Profil gefüllt. */
  spende?: Spende | null;
}

export interface Comment {
  id: string;
  userId: string;
  text: string;
  time: string;
  likes: number;
  liked: boolean;
  disliked?: boolean;
  /**
   * Nachtrag 4.3b (11.10.2026): die Wurzel, an der diese Antwort hängt
   * (`comments.reply_to`, Schema 92). Leer = Kommentar oben.
   */
  antwortAuf?: string | null;
  /** Der Kommentar, an den sich die Antwort richtet (`antwort_an`). */
  antwortAn?: string | null;
}

export interface Post {
  /** G15-5 (Schema 171): Beitrag ist als KI-generiert gekennzeichnet; kiVon = wer es gesetzt hat. */
  kiGeneriert?: boolean;
  kiVon?: 'autor' | 'moderation' | null;
  /** Nur bei gezielter Profilöffnung anzeigen, nicht im normalen Feed. */
  nurEinzeln?: boolean;
  medien?: import('../../gemeinsam/karussell').Medium[];
  id: string;
  userId: string;
  location: string;
  music: string;
  description: string;
  likedBy: string;
  likes: number;
  comments: number;
  liked: boolean;
  disliked?: boolean;
  saved: boolean;
  following: boolean;
  notify: boolean;
  /** Wie oft der Beitrag geteilt wurde, und ob man selbst dabei ist. */
  reposts: number;
  reposted: boolean;
  /** Selbst aufgenommen: die Datei, die statt des Platzhalters gezeigt wird. */
  mediaUri?: string;
  /**
   * Standbild zum Video. Solange `mediaUri` ein Bild war, gab es dafuer
   * keinen Grund; jetzt liegt dort eine .mp4, und das Raster braucht etwas
   * zum Anzeigen, bevor der Abspieler das erste Bild hat.
   */
  standbild?: string;
  /** Fuer die Hashtag-Seite. */
  tags?: string[];
}

export interface Video {
  /** G15-5 (Schema 171): Beitrag ist als KI-generiert gekennzeichnet; kiVon = wer es gesetzt hat. */
  kiGeneriert?: boolean;
  kiVon?: 'autor' | 'moderation' | null;
  /** Nur bei gezielter Profilöffnung anzeigen, nicht im normalen Feed. */
  nurEinzeln?: boolean;
  id: string;
  userId: string;
  description: string;
  location: string;
  music: string;
  likes: number;
  /**
   * „Gefällt Anna …“ unter dem Video: nur jemand, dem ich folge und dessen
   * Likes-Sichtbarkeit mich zulässt (Schema 65). Leer = keine Zeile.
   */
  likedBy?: string;
  comments: number;
  shares: number;
  liked: boolean;
  disliked?: boolean;
  saved: boolean;
  reposted: boolean;
  notify: boolean;
  /** Selbst aufgenommen: Standbild oder Datei fuer die Vorschau. */
  mediaUri?: string;
  /**
   * Standbild zum Video. Solange `mediaUri` ein Bild war, gab es dafuer
   * keinen Grund; jetzt liegt dort eine .mp4, und das Raster braucht etwas
   * zum Anzeigen, bevor der Abspieler das erste Bild hat.
   */
  standbild?: string;
  /** Fuer die Hashtag-Seite. */
  tags?: string[];
}

/** Ein Unterthema (Kanal) innerhalb einer Community. */
export interface Unterthema {
  id: string;
  name: string;
  /** Worueber dort gesprochen wird - steht als zweite Zeile in der Liste. */
  themen: string[];
  /** Kasten 28/10.2 (Schema 99): Biografie und Link aus „Unterthema erstellen“. */
  bio?: string;
  link?: string;
  /** Privates Unterthema — Beitritt nur mit Einladung. */
  privat?: boolean;
  /** Selbst angelegt: ich darf dazu einladen. */
  eigen?: boolean;
}

export interface Community {
  id: string;
  name: string;
  topic: string;
  members: number;
  visibility: 'public' | 'private';
  joined: boolean;
  unreadCount: number;
  /*
   * Ab hier: was der Prototyp-Frame "CH + Kanal" auf der Community-Seite
   * verlangt. Bis zum 26.08.2026 gab es diese Seite in der App gar nicht -
   * eine Community oeffnete direkt einen Chat.
   */
  bio?: string;
  link?: string;
  /** Kasten 28/16 (Schema 99): das Community-Bild, unterschrieben. */
  bild?: string | null;
  /** Selbst angelegt. Eine eigene Community laesst sich nicht verlassen. */
  eigen?: boolean;
  /**
   * Diese Community schickt mir keine Mitteilungen.
   *
   * Bis zum 02.09.2026 gab es das Feld nicht, obwohl in den Einstellungen
   * „Gestummte Communitys" stand. Die Liste dort behalf sich mit
   * `visibility === 'private'` und zeigte damit etwas voellig anderes an.
   */
  stumm?: boolean;
  /** Ende der Stummschaltung (ISO); fehlt es, gilt sie ohne Ende. */
  stummBis?: string;
  /**
   * Kasten 8.4 (Schema 90): „Push to Talk beitreten?" fuer diese Community
   * bekommen — community_members.ptt_benachrichtigung, Vorgabe aus.
   */
  pttBenachrichtigung?: boolean;
  /**
   * Kasten 28/15 (Schema 97): Meine Beitrittsanfrage an diese private
   * Community läuft — community_beitrittsanfragen.
   */
  angefragt?: boolean;
  /** Nur bei eigenen Communitys: so viele Anfragen warten auf mich (Kasten 28/15.2). */
  offeneAnfragen?: number;
  /** Kasten 28/9: wer sie angelegt hat ('me' für mich) — steht in der Mitgliederliste oben. */
  erstellerId?: string;
  unterthemen?: Unterthema[];
}

export interface Story {
  id: string;
  userId: string;
  name: string;
  viewed: boolean;
  own?: boolean;
  liked?: boolean;
  disliked?: boolean;
  caption?: string;
  /**
   * Bei der eigenen Story: die aufgenommene Datei. Solange leer, fuehrt ein
   * Tippen zur Kamera; sobald gefuellt, oeffnet sich der Betrachter.
   */
  mediaUri?: string;
  /**
   * Wann sie aufgenommen wurde - fuer "vor 3 Min." im Betrachter. ISO-Text
   * aus `created_at`; bis 29.09.2026 kam es nie aus der Datenbank, und der
   * Betrachter zeigte fuer jede Story „vor 2 Std.".
   */
  aufgenommen?: string;
  /** Kasten 2.1: Ablauf (ISO). Fehlt bei Highlights, die laufen nicht ab. */
  bis?: string;
  /** Letzte Bearbeitung nach dem Posten (Schema 194). */
  bearbeitetAm?: string;
  /** Kasten 11.4: Videos spielen im Betrachter ab, statt als Standbild. */
  mediaType?: 'image' | 'video';
  /** Kasten 11.5: das Ziel der Story. */
  inVideos?: boolean;
  inMessenger?: boolean;
  /** Kasten 11.6: Bearbeitung als Daten (Text, Schrift, Farbe, Filter). */
  overlays?: StoryOverlays | null;
  /** Kasten 11.6: markierte Personen. */
  markiert?: { userId: string; name: string }[];
  /** G15-5: Story aus einem KI-gekennzeichneten Beitrag. */
  kiGeneriert?: boolean;
}

export type StoryOverlays = import('../../gemeinsam/story').StoryOverlays;
export type StoryText = import('../../gemeinsam/story').StoryText;

/** Querformat-Video aus dem Prototyp-Frame "Videos - Querformat". */
/**
 * Art eines Querformat-Videos. Sie traegt die Filterleiste im Querformat
 * ("Alle | Standard | 360° | Live"): ohne dieses Feld zeigten alle vier
 * Knoepfe dieselbe Liste, weil es nichts zu unterscheiden gab.
 */
export type ClipArt = 'standard' | '360' | 'live';

export interface Clip {
  /** G15-5 (Schema 171): Beitrag ist als KI-generiert gekennzeichnet; kiVon = wer es gesetzt hat. */
  kiGeneriert?: boolean;
  kiVon?: 'autor' | 'moderation' | null;
  /** Nur bei gezielter Profilöffnung anzeigen, nicht im normalen Feed. */
  nurEinzeln?: boolean;
  id: string;
  userId: string;
  title: string;
  duration: string;
  views: number;
  age: string;
  /** Fehlt sie, gilt das Video als 'standard'. */
  art?: ClipArt;
  /** Nur bei art === 'live': wie viele gerade zusehen. */
  /** Sendebeginn bzw. Veroeffentlichung (ISO). Bei Live zaehlt die Kante daraus. */
  seit?: string;
  /*
   * Kapitel eines langen Videos (Prototyp: "Wenn Video in Kapitel aufgeteilt,
   * anzeigen und direkt dort springen"). `bei` ist die Sekunde, an der das
   * Kapitel anfaengt.
   */
  kapitel?: { bei: number; titel: string }[];
  /** Ob es Untertitel gibt - steht in den Video-Einstellungen zur Wahl. */
  untertitel?: boolean;
  /** Vorschaubild aus der Datenbank. Fehlt es, zeichnet Motiv eine Fläche. */
  mediaUri?: string;
  /**
   * Standbild zum Video. Solange `mediaUri` ein Bild war, gab es dafuer
   * keinen Grund; jetzt liegt dort eine .mp4, und das Raster braucht etwas
   * zum Anzeigen, bevor der Abspieler das erste Bild hat.
   */
  standbild?: string;
  /** Damit Querformat-Videos auf den Explorer-Seiten auftauchen koennen. */
  location?: string;
  music?: string;
  tags?: string[];
  /** Fuer den Querformat-Player (Prototyp-Frame "VQ + Video"). */
  description?: string;
  likes?: number;
  /** Wie bei Video: Name fuer „Gefällt …“, nur von Gefolgten (Schema 65). */
  likedBy?: string;
  comments?: number;
  liked?: boolean;
  disliked?: boolean;
  saved?: boolean;
  reposted?: boolean;
}

export interface Hashtag {
  tag: string;
  posts: number;
}

export interface Sound {
  id: string;
  title: string;
  artist: string;
  uses: number;
  /** Fuer die Sound-Seite: Laufzeit und der Liedtext. */
  dauer?: string;
  /*
   * Der Liedtext, Zeile fuer Zeile. Leere Eintraege sind Strophenabstaende.
   * null bei Instrumentalstuecken - die Seite sagt das dann auch, statt
   * "Instrumental" als Liedzeile auszugeben.
   *
   * Prototyp-Frame "VSSo + Sound + Lyrics", Henriks Punkt 11.
   */
  lyrics?: string[] | null;
  /** Schema 54: wer den Song geschrieben hat, Songbild und Hoerprobe (volle Adressen). */
  songwriter?: string;
  cover?: string;
  audio?: string;
  /**
   * Schema 63: ab welcher Sekunde der Hoerprobe jede gesungene Zeile gilt
   * (eine Zahl je nicht-leerer Zeile). null = unbekannt, dann gleichmaessig.
   * Ausgewertet in gemeinsam/liedtext.js.
   */
  lyricsZeiten?: number[] | null;
  /**
   * Schema 67: Lautstärke der Hörprobe in Abschnitten (0..1, aus der
   * Tondatei, web/tools/wellenform.py) und ihre Länge in Sekunden. null =
   * unbekannt, dann gleich hohe Balken.
   */
  wellenform?: number[] | null;
  hoerprobeSek?: number | null;
  /** 'apple' = offizielles Songbild aus der iTunes-Suche; dann Hinweis mit Link. */
  coverQuelle?: string;
  coverLink?: string;
}

export interface Place {
  id: string;
  name: string;
  posts: number;
  /** Verbindet den Standort mit dem location-Feld der Beitraege. */
  ort?: string;
  adresse?: string;
  koordinaten?: string;
  /** Frei eingegebener Ort ohne Eintrag im Verzeichnis (lib/ziele.ts). */
  frei?: boolean;
  /** Lage der Nadel auf der kleinen Karte, in Prozent. */
  x?: number;
  y?: number;
}

export interface AuthUser {
  id: string;
  email: string;
  profile: User;
}

/**
 * Mitteilung im eigenen Profil - Prototyp-Frames "VP + Mitteilung" und
 * "CP + Mitteilungen". Gespeichert wird nur, was passiert ist; der Satz
 * entsteht erst beim Anzeigen.
 */
export type MitteilungArt =
  | 'like'
  | 'follow'
  | 'comment'
  | 'repost'
  | 'mention'
  | 'story'
  | 'kanal'
  | 'beitritt'
  | 'nachricht'
  | 'einladung'
  /** Chat-Anfrage gestellt beziehungsweise angenommen — Schema 49. */
  | 'anfrage'
  | 'anfrage_ok'
  /** Messenger-Anfrage aus einem Community-Chat — Schema 57. */
  | 'messenger_anfrage'
  | 'messenger_ok'
  /*
   * Kasten RS 3 (Schema 102): Rechtsmitteilung ohne Absender —
   * Eingangsbestätigung, Entscheidung, Begründung, Widerspruch. Der Satz
   * steht fertig in `notifications.text`.
   */
  | 'system'
  /** Kasten 8.3: „Push to Talk beitreten?" — Schema 90. */
  | 'ptt'
  /** Kasten 28/15.2: Beitrittsanfrage an meine Community bzw. angenommen — Schema 97. */
  | 'beitritt_anfrage'
  | 'beitritt_ok'
  // Kasten 28/15.4 (Schema 98): Befreunden unter Communitys.
  | 'freund_anfrage'
  | 'freund_ok'
  // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgeanfrage an ein privates Profil (Schema 150).
  | 'folge_anfrage'
  | 'folge_ok'
  | 'profil_beitrag'
  | 'instant';

export type MitteilungsBereich = 'videos' | 'communities';

export interface MitteilungsZiel {
  /** 'story' seit Kasten 11.6: Markierung in einer Story. */
  /** 'comment': Herz an einem Kommentar (Schema 49), @ im Kommentar (Kasten 25). */
  /** 'meldung': eine Rechtsmitteilung zu einer Meldung (Kasten RS 3, Schema 102). */
  /** 'channel': ein Unterthema (Kasten 8.3, Schema 90). */
  art: 'instant' | 'post' | 'video' | 'clip' | 'profile' | 'user' | 'community' | 'chat' | 'story' | 'comment' | 'meldung' | 'channel';
  id: string;
}

export interface Mitteilung {
  id: string;
  /** 'system' = Rechtsmitteilung (Schema 102); sie steht in beiden Glocken. */
  bereich: MitteilungsBereich | 'system';
  art: MitteilungArt;
  userId: string;
  /** Fertiger Satz — bei Rechtsmitteilungen (art 'system') gesetzt. */
  text?: string;
  ziel: MitteilungsZiel;
  /** Wie lange her, in Minuten. Daraus wird "vor 10 min", "vor 3 W" ... */
  minuten: number;
  zeitpunkt?: string;
  gelesen: boolean;
}

/** Fertig fuer die Anzeige aufbereitete Mitteilung. */
export interface MitteilungAnzeige {
  id: string;
  text: string;
  zeit: string;
  gelesen: boolean;
  ziel: MitteilungsZiel;
  /** Kasten 28/15.4: bei 'freund_anfrage' stehen Annehmen/Ablehnen in der Zeile. */
  art: MitteilungArt;
  /** Wer sie ausgelöst hat. */
  userId: string;
}

/** Spendenaktion aus dem Erstellen-Blatt. */
export interface Spende {
  titel: string;
  ziel: number;
  text: string;
  /** Frist als JJJJ-MM-TT, freiwillig (Kasten 12.3). */
  frist?: string | null;
  /** Wann das Ziel angelegt wurde — ab da zaehlen die Spenden. */
  seit?: string | null;
}

/** Ein Eintrag im eigenen Beitragsraster. */
export interface RasterEintrag {
  art?:'post'|'reel'|'clip';
  medienAnzahl?:number;
  id: string;
  kind: 'image' | 'video';
  /** Selbst aufgenommen - dann steht in mediaUri das Bild. */
  eigen?: boolean;
  mediaUri?: string;
  /** Bei einem Video: das Standbild, denn mediaUri ist dann eine .mp4. */
  standbild?: string;
  /** G15-5: KI-Label in der Rasterkachel. */
  kiGeneriert?: boolean;
}
