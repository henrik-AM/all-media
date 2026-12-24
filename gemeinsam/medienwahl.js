/*
 * Einstellungsfeedback 16.11., Kasten 10 (E16-10): Speicher, automatische
 * Downloads und Medienqualität — eine Rechnung für App und Website.
 *
 * Bis hierher standen „Automatischer Download“ und „Medienqualität“ als
 * Auswahl in den Einstellungen, wurden gespeichert und von nichts gelesen.
 * Ab jetzt entscheidet dieser Baustein:
 *   - ob ein Foto oder Video in einem Chat von selbst lädt (entscheiden),
 *   - in welcher Größe eigene Fotos und Videos hochgehen (vorgabe),
 *   - wie Speicher- und Größenangaben lauten (groesse).
 *
 * Gegenstücke: app/lib/medienwahl.ts, web/public/app.js (Medienwahl.*).
 * Ehrliche Grenzen stehen in den Info-Texten, nicht nur hier:
 *   - Roaming meldet kein Telefon zuverlässig an eine App → keine eigene Wahl.
 *   - Browser melden das Netz meist gar nicht → dort gilt „unbekannt“ wie WLAN.
 *   - Es gibt je Datei genau eine Fassung; Qualität entscheidet sich beim Senden.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.Medienwahl = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NIE = 'Nie';
  const WLAN = 'Nur im WLAN';
  const IMMER = 'WLAN und Mobilfunk';
  const DOWNLOAD_WAHL = [NIE, WLAN, IMMER];
  const DOWNLOAD_HINWEIS = {
    [NIE]: 'Lädt nur, wenn du darauf tippst.',
    [WLAN]: 'Im Mobilfunk erst auf Tippen.',
    [IMMER]: 'Lädt immer von selbst (im Mobilfunk bis zur Größengrenze).',
  };

  /*
   * Fotos klein und meist gewollt, Videos groß: daher verschiedene
   * Voreinstellungen — wie bei den bekannten Messengern.
   */
  const ARTEN = {
    foto: { titel: 'Fotos', einzahl: 'Foto', schluessel: 'autoDownloadFotos', standard: IMMER },
    video: { titel: 'Videos', einzahl: 'Video', schluessel: 'autoDownloadVideos', standard: WLAN },
  };

  /* Vorher eine einzige Wahl für alles. Wer sie umgestellt hatte, behält sie. */
  const ALT_SCHLUESSEL = 'autoDownload';
  const ALT_KARTE = { Nie: NIE, 'Nur im WLAN': WLAN, Immer: IMMER };

  const MB = 1024 * 1024;
  const GRENZE_SCHLUESSEL = 'autoDownloadGrenze';
  const GRENZE_WAHL = ['Bis 5 MB', 'Bis 15 MB', 'Ohne Grenze'];
  const GRENZE_BYTES = { 'Bis 5 MB': 5 * MB, 'Bis 15 MB': 15 * MB, 'Ohne Grenze': Infinity };
  const GRENZE_STANDARD = 'Bis 15 MB';

  const AUTO_INFO =
    'Legt fest, welche Fotos und Videos in Messenger- und Community-Chats von selbst laden. ' +
    'Was nicht automatisch lädt, steht als Platzhalter mit seiner Größe da; ein Tippen lädt es. ' +
    'Die Wahl gilt für dein Konto auf allen Geräten. Eigene gesendete Medien laden immer. ' +
    'Roaming können Apps nicht zuverlässig erkennen — im Ausland gilt Mobilfunk. ' +
    'Wer Roamingkosten vermeiden will, wählt „Nur im WLAN“.';
  const NETZ_HINWEIS_WEB =
    'Die Website erfährt das Netz nur, wenn der Browser es meldet (meist Chrome auf Android). ' +
    'Sonst gilt hier WLAN — „Nur im WLAN“ schützt dann nicht. Wer im Browser unterwegs oder im Ausland ' +
    'Daten sparen will, wählt „Nie“: dann lädt nur, was du antippst.';

  const DATENSPAREN_INFO =
    'Spart mobile Daten auf diesem Konto: Videos im Feed starten erst, wenn du tippst, ' +
    'und im Mobilfunk lädt in Chats kein Foto oder Video von selbst — auch wenn ' +
    '„Automatischer Download“ es erlauben würde. Was du sendest, bleibt in der gewählten Medienqualität.';

  /*
   * Medienqualität = Qualität dessen, was ICH sende. Es gibt je Datei genau
   * eine gespeicherte Fassung (kein Umwandeln auf dem Server); eine
   * Wiedergabe in 1080p ist nur möglich, wenn so hochgeladen wurde.
   */
  const QUALI_SCHLUESSEL = 'medienqualitaet';
  const QUALI_WAHL = ['Datensparend', 'Standard', 'Hoch', 'Original'];
  const QUALI_STANDARD = 'Standard';
  const QUALI = {
    Datensparend: { bildKante: 1280, bildQualitaet: 0.6, videoQualitaet: '480p', aufloesung: '480p', text: 'Fotos bis 1280 px, Videoaufnahmen 480p. Am wenigsten Daten.' },
    Standard: { bildKante: 2048, bildQualitaet: 0.8, videoQualitaet: '720p', aufloesung: '720p', text: 'Fotos bis 2048 px, Videoaufnahmen 720p (HD).' },
    Hoch: { bildKante: 3072, bildQualitaet: 0.9, videoQualitaet: '1080p', aufloesung: '1080p', text: 'Fotos bis 3072 px, Videoaufnahmen 1080p (Full HD).' },
    Original: { bildKante: null, bildQualitaet: 1, videoQualitaet: '2160p', aufloesung: 'höchste', text: 'Fotos unverkleinert, Videoaufnahmen in der höchsten Stufe der Kamera (bis 4K). Größte Dateien.' },
  };
  const QUALI_INFO =
    'Gilt für Fotos und Videos, die du sendest oder veröffentlichst: Chat-Fotos, Storys, Beiträge, Insight Time. ' +
    'Höher heißt schärfer, aber größer — mehr Datenvolumen beim Senden und für alle, die es ansehen. ' +
    'Andere sehen genau die Fassung, die du hochlädst; schärfer als die Aufnahme selbst wird nichts. ' +
    'Grenzen: Fotos bis 10 MB, Videos bis 50 MB je Datei.';
  const QUALI_GRENZEN =
    'App: Fotos für Storys, Beiträge und Insight Time werden vor dem Hochladen auf die Stufe verkleinert; ' +
    'die Videostufe gilt für Story-Aufnahmen mit der Kamera der App. Videos aus der Mediathek gehen unverändert hoch. ' +
    'Fotos im Chat werden beim Senden auf die Stufe verkleinert; Aufnahmeort und Gerätedaten werden dabei entfernt. ' +
    'Website: die Stufe gilt für Fotos in Beiträgen; Story-Fotos bleiben dort bei 1200 px, Videos unverändert. ' +
    'Ist eine Aufnahme kleiner als die Stufe, bleibt sie, wie sie ist; kann die Kamera eine Stufe nicht, nimmt sie die nächstbeste.';

  const DOWNLOAD_ERLAUBNIS_INFO =
    'Wer deine Beiträge und Storys über „Herunterladen“ auf sein Gerät speichern darf. ' +
    'Das betrifft andere Personen — nicht, was dein eigenes Gerät lädt (dafür: Speicher → Automatischer Download). ' +
    'Ist es aus, zeigt All Media anderen keinen Knopf „Herunterladen“ bzw. „Sichern“. ' +
    'Ein vollständiger Kopierschutz ist das nicht: Was jemand ansehen kann, lässt sich mit Bildschirmfotos ' +
    'oder Bildschirmaufnahmen festhalten — das kann keine App verhindern.';

  function wahl(werte, art) {
    const a = ARTEN[art];
    if (!a) return IMMER;
    const v = werte && werte[a.schluessel];
    if (DOWNLOAD_WAHL.includes(v)) return v;
    const alt = werte && ALT_KARTE[werte[ALT_SCHLUESSEL]];
    return alt || a.standard;
  }

  function grenze(werte) {
    const v = werte && werte[GRENZE_SCHLUESSEL];
    return GRENZE_WAHL.includes(v) ? v : GRENZE_STANDARD;
  }

  function grenzeBytes(werte) {
    return GRENZE_BYTES[grenze(werte)];
  }

  /** Netztyp aus expo-network (WIFI, CELLULAR …) oder navigator.connection.type. */
  function netz(typ) {
    const t = String(typ == null ? '' : typ).toLowerCase();
    if (t === 'wifi' || t === 'ethernet' || t === 'wimax') return 'wlan';
    if (t === 'cellular' || t === 'bluetooth' || /^(slow-)?[2-5]g$/.test(t)) return 'mobil';
    if (t === 'none') return 'offline';
    return 'unbekannt';
  }

  /** Medienart einer Chat-Nachricht: 'foto' | 'video' | null (anderes lädt wie bisher). */
  function art(medienTyp, adresse) {
    const t = String(medienTyp || '').toLowerCase();
    if (t === 'image' || t === 'gif' || t.startsWith('image/')) return 'foto';
    if (t === 'video' || t.startsWith('video/')) return 'video';
    // Vor der Adresse: Dokumente liegen unter einer Endung auf .jpg (gemeinsam/krypto.js).
    if (t === 'file') return 'dokument';
    if (/\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(String(adresse || ''))) return 'video';
    if (adresse) return 'foto';
    return null;
  }

  /**
   * Darf ein Chat-Anhang von selbst laden?
   * @returns {{laden: boolean, grund: string}}
   */
  function entscheiden({ art: medienArt, netz: netzArt, bytes, werte, datensparen, eigen }) {
    const a = ARTEN[medienArt];
    if (!a || eigen) return { laden: true, grund: '' };
    const w = wahl(werte, medienArt);
    if (w === NIE) return { laden: false, grund: `Automatischer Download für ${a.titel}: Nie` };
    if (netzArt === 'offline') return { laden: false, grund: 'Keine Verbindung' };
    // Netz noch nicht erkannt (App-Start): erst warten, nicht vorsorglich laden (Gegenprüfung R1).
    if (netzArt === 'pruefen') return { laden: false, grund: 'Netz wird geprüft …' };
    if (netzArt !== 'mobil') return { laden: true, grund: '' };
    if (w === WLAN) return { laden: false, grund: `${a.titel} laden im Mobilfunk erst auf Tippen` };
    if (datensparen) return { laden: false, grund: 'Datensparmodus: im Mobilfunk erst auf Tippen' };
    const g = grenzeBytes(werte);
    // Bei einer Grenze lädt nur, was nachweislich darunter liegt. Unbekannte
    // Größe (alte Datei, Fehler) heißt: erst auf Tippen (Gegenprüfung R1).
    if (g !== Infinity && !(typeof bytes === 'number' && bytes >= 0)) return { laden: false, grund: 'Größe unbekannt — im Mobilfunk erst auf Tippen' };
    if (Number(bytes) > g) return { laden: false, grund: `Größer als ${groesse(g)} — im Mobilfunk erst auf Tippen` };
    return { laden: true, grund: '' };
  }

  function stufe(werte) {
    const v = werte && werte[QUALI_SCHLUESSEL];
    return QUALI_WAHL.includes(v) ? v : QUALI_STANDARD;
  }

  /** Vorgaben für das Senden in der gewählten Stufe. */
  function vorgabe(werte) {
    return { stufe: stufe(werte), ...QUALI[stufe(werte)] };
  }

  /** Zielmaße für ein Foto: nie vergrößern. null = so lassen. */
  function bildZiel(breite, hoehe, kante) {
    const b = Number(breite), h = Number(hoehe);
    if (!kante || !(b > 0) || !(h > 0) || Math.max(b, h) <= kante) return null;
    const f = kante / Math.max(b, h);
    return { breite: Math.round(b * f), hoehe: Math.round(h * f) };
  }

  /** 1536 → „1,5 KB“, 0 → „0 KB“. Gleiche Schreibweise auf beiden Seiten. */
  function groesse(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n)) return 'beliebig groß';
    if (!(n > 0)) return '0 KB';
    const zahl = (x, stellen) => x.toLocaleString('de-DE', { maximumFractionDigits: stellen, minimumFractionDigits: 0 });
    if (n < MB) return `${zahl(Math.max(1, Math.round(n / 1024)), 0)} KB`;
    if (n < 1024 * MB) return `${zahl(n / MB, n < 10 * MB ? 1 : 0)} MB`;
    return `${zahl(n / (1024 * MB), 2)} GB`;
  }

  /** Platzhaltertext für einen nicht geladenen Anhang. */
  function platzhalter(medienArt, bytes) {
    const a = medienArt === 'dokument' ? { einzahl: 'Dokument' } : ARTEN[medienArt] || ARTEN.foto;
    return Number(bytes) > 0 ? `${a.einzahl} · ${groesse(bytes)}` : a.einzahl;
  }

  /*
   * Speicher verwalten: die Bereiche der eigenen Uploads (Ordner im
   * Medienspeicher) mit verständlichen Namen.
   */
  const BEREICHE = {
    messages: 'Chats',
    stories: 'Storys',
    posts: 'Beiträge und Videos',
    avatars: 'Profilbilder',
    ptt: 'Push-to-Talk',
    insights: 'Insight Time',
  };
  const SPEICHER_INFO =
    'Zwei getrennte Dinge: Der Zwischenspeicher liegt nur auf diesem Gerät — Leeren löscht Kopien, ' +
    'deine Chats und Medien bleiben in All Media und laden bei Bedarf neu (kostet dann wieder Daten). ' +
    'Eigene Aufnahmen bleiben dabei auf dem Gerät. ' +
    'Endgültig löschen entfernt ein eigenes gesendetes Foto, Video oder Dokument für alle Chatmitglieder; das lässt sich nicht rückgängig machen.';
  const GROSS_AB = 5 * MB;

  function bereichName(ordner) {
    return BEREICHE[ordner] || 'Sonstiges';
  }

  return {
    NIE, WLAN, IMMER, DOWNLOAD_WAHL, DOWNLOAD_HINWEIS, ARTEN, ALT_SCHLUESSEL,
    GRENZE_SCHLUESSEL, GRENZE_WAHL, GRENZE_STANDARD,
    AUTO_INFO, NETZ_HINWEIS_WEB, DATENSPAREN_INFO,
    QUALI_SCHLUESSEL, QUALI_WAHL, QUALI_STANDARD, QUALI, QUALI_INFO, QUALI_GRENZEN,
    DOWNLOAD_ERLAUBNIS_INFO, BEREICHE, SPEICHER_INFO, GROSS_AB,
    wahl, grenze, grenzeBytes, netz, art, entscheiden, stufe, vorgabe, bildZiel, groesse, platzhalter, bereichName,
  };
});
