interface Artikel {
  titel: string;
  erklaerung: string;
  loesung: string;
  suchwoerter?: string;
}

interface Kapitel {
  titel: string;
  artikel: Artikel[];
}

export const KAPITEL: Kapitel[] = [
  {
    titel: 'Konto und Zugang',
    artikel: [
      {
        titel: 'Anmeldung und Passwort',
        erklaerung: 'Deine bestätigte E-Mail-Adresse gehört zu deinem Konto. Eine Profil-Telefonnummer ersetzt die E-Mail-Anmeldung derzeit nicht.',
        loesung: 'Wähle auf der Anmeldeseite „Passwort vergessen?“. Prüfe auch den Spamordner und verwende den neuesten Link.',
        suchwoerter: 'Login Registrierung Bestätigungsmail Telefonnummer SMS',
      },
      {
        titel: 'Konten wechseln oder abmelden',
        erklaerung: 'Auf einem Gerät können mehrere All-Media-Konten angemeldet sein.',
        loesung: 'Tippe in den Einstellungen auf „Konto wechseln oder hinzufügen“. „Abmelden“ steht unten unter „Konto auf diesem Gerät“ und beendet die Sitzung des gerade aktiven Kontos. Weitere Konten bleiben angemeldet.',
        suchwoerter: 'Logout Konto hinzufügen Account',
      },
      {
        titel: 'Zwei-Faktor-Anmeldung und Geräte',
        erklaerung: 'Die Zwei-Faktor-Anmeldung verlangt nach dem Passwort zusätzlich den Code deiner Authenticator-App.',
        loesung: 'Prüfe bei ungültigen Codes die automatische Uhrzeit. Unter „Geräteverknüpfung“ kannst du Sitzungen abmelden. Wenn dir kein eingerichteter Authenticator mehr zur Verfügung steht, nutze eine vorhandene Sitzung, um „Problem melden“ zu öffnen.',
        suchwoerter: '2FA TOTP Sicherheitscode verlorenes Handy Gerät',
      },
      {
        titel: 'Profil, Name, Bild und Nutzerstatus',
        erklaerung: 'Im Messenger gibt es ein persönliches Profil. Videos und Communitys verwenden dasselbe öffentliche Profil.',
        loesung: 'Wechsle vor dem Bearbeiten in den passenden Bereich. Prüfe bei einem fehlenden Status die Ausnahmen und den gewählten Bereich unter „Nutzerstatus“.',
        suchwoerter: 'Avatar Bio Banner beschäftigt unsichtbar zuletzt online',
      },
    ],
  },
  {
    titel: 'Messenger',
    artikel: [
      {
        titel: 'Kontakte, Chats und Anfragen',
        erklaerung: 'Kontakte erreichst du im Messenger. Chats mit anderen Profilen beginnen unter Communitys als Anfrage.',
        loesung: 'Suche den Namen im passenden Bereich. Eine erste Chatanfrage muss angenommen werden, bevor der Austausch weitergeht. Prüfe bei fehlenden Telefonbuchkontakten zusätzlich die Berechtigung in den Geräteeinstellungen.',
        suchwoerter: 'Nachricht Gruppe DMs Chat Einladung Kontakte abgleichen',
      },
      {
        titel: 'Nachrichten und Anhänge',
        erklaerung: 'Neben Text kannst du im Chat auch Sprachnachrichten und Dateien senden.',
        loesung: 'Prüfe bei fehlgeschlagenen Uploads die Verbindung und den Zugriff auf Fotos oder Mikrofon. Halte eine Nachricht gedrückt, um ihre verfügbaren Aktionen zu sehen.',
        suchwoerter: 'Datei Foto Video Dokument GIF Sticker Antwort Weiterleiten Voicenote',
      },
      {
        titel: 'Insight Time und Instants',
        erklaerung: 'Die Insight Time zählt im Einzelchat die Tage in Folge, an denen sich beide Seiten etwas aus der Messenger-Kamera geschickt haben.',
        loesung: 'Prüfe in der Chatliste die Zahl am Kamerasymbol. Damit die Serie weiterläuft, müssen sich beide Seiten an diesem Tag einen Instant schicken.',
        suchwoerter: 'Insight Streak Snapchat Kamera Serie Tage',
      },
      {
        titel: 'Archiv, Verlaufskopie und Nachrichtenfristen',
        erklaerung: 'Archivieren räumt die Chatliste auf. Die verschlüsselte Verlaufskopie enthält bis zu 500 lesbare Textnachrichten.',
        loesung: 'Öffne „Archivierte Chats“, um einen archivierten Chat wiederzufinden. Anhänge, befristete und zurückgenommene Nachrichten fehlen in der Verlaufskopie. Prüfe die Nachrichtenfrist auch in der Kontaktinfo des betreffenden Chats.',
        suchwoerter: 'Backup Wiederherstellen Chatverlauf selbstlöschende Nachrichten',
      },
      {
        titel: 'Live-Standort',
        erklaerung: 'Eine befristete Live-Freigabe teilt deinen Standort im geöffneten Messenger-Einzelchat.',
        loesung: 'Prüfe die Standortberechtigung und halte den Chat geöffnet. Du kannst die Freigabe dort vorzeitig beenden.',
        suchwoerter: 'GPS Ortung Standort teilen Chat',
      },
      {
        titel: 'Standort auf der Friend-Map',
        erklaerung: 'Deine Kontakte sehen dich nur, wenn du das Teilen einschaltest. Der Ort wird bei geöffneter App aktualisiert und verschwindet spätestens nach 24 Stunden.',
        loesung: 'Messenger → Friend-Map → „Deinen Standort teilen“. Prüfe die Standortberechtigung und unter „Sichtbar für“, wer dich sehen darf.',
        suchwoerter: 'Karte Freundeskarte Standort ungefähr genau Dauer Kontakte',
      },
      {
        titel: 'Sprach- und Videoanrufe',
        erklaerung: 'Ein Anruf braucht eine Verbindung und Zugriff auf dein Mikrofon. Beim Videoanruf kommt die Kamera dazu.',
        loesung: 'Prüfe im Anruf die Stummschaltung und in den Geräteeinstellungen den Zugriff auf Kamera und Mikrofon. Öffne den Chat erneut und versuche es mit einer stabilen Verbindung.',
        suchwoerter: 'Telefonieren Gruppenanruf kein Ton Kamera geht nicht',
      },
    ],
  },
  {
    titel: 'Videos und Storys',
    artikel: [
      {
        titel: 'Beiträge, Reels und Storys erstellen',
        erklaerung: 'Das Erstellen-Menü führt zu Beiträgen, Videos und Storys. Storys haben eigene Sichtbarkeitseinstellungen.',
        loesung: 'Wähle den richtigen Inhaltstyp und prüfe vor dem Veröffentlichen die Vorschau. Wenn eine Story im falschen Bereich erscheint, prüfe die Option zum Teilen im anderen Bereich.',
        suchwoerter: 'Upload Hochformat Querformat Story Ring Highlights Playlist Livestream',
      },
      {
        titel: 'Suche, Folgen und Profilglocke',
        erklaerung: 'Die Videosuche hat Filter für unterschiedliche Treffer. Die Profilglocke steuert Mitteilungen zu ausgewählten Profilen.',
        loesung: 'Wechsle auf „Profile“, wenn du einen Namen suchst. Prüfe unter „Wem ich folge“ offene Folgeanfragen und unter „Mit Glocke markierte Profile“ deine Auswahl.',
        suchwoerter: 'Follower Feed Konto suchen Abonnieren',
      },
      {
        titel: 'Feed, Verlauf, Likes und Kommentare',
        erklaerung: 'Der Feed zeigt Empfehlungen. Verlauf, Likes und Kommentare haben eigene Listen in den Videoeinstellungen.',
        loesung: 'Nutze „Feed steuern“, wenn Vorschläge schlecht passen. Wenn ein früherer Beitrag fehlt, kann er entfernt oder für dich nicht mehr sichtbar sein.',
        suchwoerter: 'Algorithmus For You FYP Markierungen Reposts Suche Gelikte Beiträge',
      },
      {
        titel: 'Insights und Konto-Analysen',
        erklaerung: 'Insights zeigen Kennzahlen zu deinen eigenen Beiträgen. Die Konto-Analysen fassen Kennzahlen für dein Profil zusammen.',
        loesung: 'Prüfe bei fehlenden Kennzahlen, ob du im richtigen Konto bist. Wähle in den Videoeinstellungen „Insights“ für einzelne Beiträge und „Konto-Analysen“ für die Profilübersicht.',
        suchwoerter: 'Analyse Statistik Aufrufe Reichweite Follower',
      },
    ],
  },
  {
    titel: 'Communitys',
    artikel: [
      {
        titel: 'Community finden, beitreten und einladen',
        erklaerung: 'In Communitys gibt es öffentliche und private Gruppen. Bei privaten Gruppen hängt der Zugang von einer Einladung oder Freigabe ab.',
        loesung: 'Suche in Communitys nach dem Namen und prüfe den Filter „Öffentlich“ oder „Privat“. Bitte bei fehlendem Zugang die Gruppenleitung um eine Einladung.',
        suchwoerter: 'Community erstellen Gruppeneinladung Beitrittsanfrage',
      },
      {
        titel: 'Unterthemen, Rollen und Push-to-Talk',
        erklaerung: 'Unterthemen bündeln Nachrichten. Die Gruppenrolle legt fest, welche Aktionen verfügbar sind. Wer die Community angelegt hat, kann in ihren Unterthemen auch Nachrichten anderer für alle löschen.',
        loesung: 'Fehlt die Schaltfläche für ein Unterthema, frage bei der Gruppenleitung nach deiner Rolle. Bei ausbleibenden Push-to-Talk-Hinweisen prüfe die Stummschaltung der Community und die Mitteilungseinstellungen.',
        suchwoerter: 'Kanal Moderator Admin PTT Nachricht Umfrage Reaktion löschen Ersteller',
      },
    ],
  },
  {
    titel: 'Datenschutz und Geräteeinstellungen',
    artikel: [
      {
        titel: 'Sichtbarkeit, Blockieren und Stummschalten',
        erklaerung: 'Sichtbarkeit regelt, wer etwas sehen darf. Stummschalten reduziert Mitteilungen oder Vorschläge. Eine Blockierung beschränkt die Interaktion.',
        loesung: 'Wähle in den Einstellungen den betreffenden Bereich. Prüfe bei einer Sichtbarkeitsregel auch ihre Ausnahmeliste und bei einer Blockierung, in welchen Bereichen sie gilt.',
        suchwoerter: 'privates Profil Lesebestätigung wer darf Story Like Info Nutzerstatus',
      },
      {
        titel: 'Mitteilungen, Töne und Ruhezeiten',
        erklaerung: 'Mitteilungen hängen vom Bereich, von Stummschaltungen und von der Erlaubnis des Geräts ab.',
        loesung: 'Prüfe zuerst den betroffenen Chat oder die Community, dann die Einstellungen für Mitteilungen und Bildschirmzeit. Bei geschlossener App kann der Ton ausbleiben.',
        suchwoerter: 'Benachrichtigung Vorschau Vibration Fokus nicht stören Glocke',
      },
      {
        titel: 'Bildschirmzeit, Limits und Auszeit',
        erklaerung: 'Die Bildschirmzeit zeigt deine Nutzungszeit. Limits können für die gesamte App und für einzelne Bereiche gelten.',
        loesung: 'Prüfe bei einem gesperrten Bereich das Tageslimit und die eingestellte Auszeit. Eine Elternvorgabe kannst du selbst strenger einstellen. Lockern kann sie nur der verknüpfte Elternteil.',
        suchwoerter: 'Statistik Tageslimit Begrenzung Pause Eltern Kontrolle',
      },
      {
        titel: 'Speicher, Datenverbrauch und Medienqualität',
        erklaerung: 'Automatische Downloads und Datensparmodus beeinflussen das Laden von Medien. Zwischenspeicher und eigene Uploads sind getrennt.',
        loesung: 'Öffne „Speicher verwalten“, um Speicherverbrauch zu prüfen. Leere den Zwischenspeicher, wenn du Platz brauchst. Die Einstellungen für automatische Downloads und Medienqualität stehen ebenfalls unter „Speicher“.',
        suchwoerter: 'WLAN Cache Daten sparen Download Upload Auflösung',
      },
      {
        titel: 'Darstellung und Schriftgröße',
        erklaerung: 'Dunkles Design, Farbfilter und Schriftgröße ändern die Darstellung in der App.',
        loesung: 'Öffne „Darstellung“. Wenn Text zu klein ist, wähle eine größere Schrift und prüfe zusätzlich die Bedienungshilfen deines Geräts.',
        suchwoerter: 'hell dunkel Farben Barrierefreiheit Lesen',
      },
      {
        titel: 'Bildschirmsperre und Spenden-PIN',
        erklaerung: 'Die Bildschirmsperre schützt die App auf dem Gerät. Die Spenden-PIN gehört zu den Spendeneinstellungen.',
        loesung: 'Prüfe bei Problemen mit der Bildschirmsperre, ob auf dem Gerät Face ID oder ein Gerätecode eingerichtet ist. Spendenwege sind derzeit nicht für echte Zahlungen freigeschaltet.',
        suchwoerter: 'Entsperrcode FaceID Geld PayPal Zahlungsmethode',
      },
      {
        titel: 'Daten herunterladen oder Konto löschen',
        erklaerung: 'Der Download enthält eine lesbare Datenübersicht und maschinenlesbare Daten. Verschlüsselte Inhalte können fehlen.',
        loesung: 'Öffne „Meine Daten herunterladen“ und prüfe den Umfang vor der Bestätigung. Speichere den Export vor einer Kontolöschung, wenn du eine Kopie behalten möchtest.',
        suchwoerter: 'DSGVO Auskunft Export JSON HTML Löschung Konto entfernen',
      },
    ],
  },
  {
    titel: 'Hilfe, Sicherheit und Rechtliches',
    artikel: [
      {
        titel: 'Technische Probleme melden',
        erklaerung: 'Über „Problem melden“ landet deine Meldung in der Warteschlange von All Media.',
        loesung: 'Beschreibe, was passiert ist und wie es sich wiederholen lässt. Unter „Meine Meldungen“ findest du den Stand. Wenn eine Antwort vorliegt, erscheint sie als Mitteilung in All Media. Lass Passwörter und Bestätigungscodes weg.',
        suchwoerter: 'Support Kontakt E-Mail Bug Fehler Absturz Antwort',
      },
      {
        titel: 'Inhalte melden und Entscheidungen prüfen',
        erklaerung: 'Beiträge, Profile und Nachrichten lassen sich direkt am Inhalt melden.',
        loesung: 'Öffne das Menü des Inhalts und wähle „Melden“. Prüfe unter „Meine Meldungen“ den Stand. Entscheidungen zu deinem Konto und verfügbare Widerspruchsmöglichkeiten findest du unter „Kontostatus“.',
        suchwoerter: 'Moderation DSA Beschwerde Regel Verstoß Belästigung',
      },
      {
        titel: 'Regeln, Datenschutz und Elternfreigabe',
        erklaerung: 'Unter „Hilfe“ stehen Nutzungsbedingungen, Community-Richtlinien, Datenschutzerklärung, Impressum und Informationen für Eltern.',
        loesung: 'Nutze „Die Regeln kurz erklärt“ für einen Einstieg. Wenn das Konto auf eine Elternfreigabe wartet, folge den angezeigten Schritten und lies bei Bedarf „Für Eltern“.',
        suchwoerter: 'Rechtstexte Kinderschutz Jugendschutz Einwilligung Anbieter',
      },
      {
        titel: 'Freunde einladen',
        erklaerung: 'Eine Einladung teilt die öffentliche All-Media-Adresse über das Teilen-Menü des Geräts.',
        loesung: 'Öffne „Freunde einladen“ unter „Hilfe“ und wähle eine verfügbare App. Welche Dienste angezeigt werden, hängt vom jeweiligen Gerät ab.',
        suchwoerter: 'AirDrop Nachrichten Link teilen WhatsApp',
      },
    ],
  },
];

function suchtext(text: string) {
  return text.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
}

export function hilfeSuchen(eingabe: string): Kapitel[] {
  const suchbegriffe = suchtext(eingabe).match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!suchbegriffe.length) return KAPITEL;
  return KAPITEL.map(({ titel, artikel }) => ({
    titel,
    artikel: artikel.filter((eintrag) => {
      const inhalt = suchtext([titel, eintrag.titel, eintrag.suchwoerter, eintrag.erklaerung, eintrag.loesung].join(' '));
      return suchbegriffe.every((wort) => inhalt.includes(wort));
    }),
  })).filter((kapitel) => kapitel.artikel.length > 0);
}
