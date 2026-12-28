/**
 * All Media — Lesezugriffe auf Supabase
 *
 * Das ist die einzige Stelle, an der die Website Inhalte herholt. Es gibt
 * keine Beispieldaten mehr, aus denen sie ersatzweise lesen könnte: was hier
 * nicht ankommt, steht auch nicht in der Datenbank.
 *
 * Die App hat ihre eigene Fassung in app/lib/daten.ts. Beide fragen dasselbe
 * ab und formen es gleich um — app/test/gleichstand.mjs vergleicht das
 * Ergebnis beider Seiten gegeneinander und schlägt an, wenn sie auseinander
 * laufen.
 *
 * Die Spaltennamen folgen SUPABASE_SCHEMA.sql bis SUPABASE_SCHEMA_6. Sie frei
 * zu erfinden führt dazu, dass jede Abfrage still fehlschlägt — genau das war
 * der Grund, warum die Anbindung monatelang nur so aussah, als liefe sie.
 */

// ============================================================================
// Umformung: Datenbankzeile → Form, die die Oberfläche erwartet
// ============================================================================

/*
 * Die Spaltenlisten stehen in ../../gemeinsam/spalten.js — einmal fuer
 * Website und App. Vorher standen sie hier und in app/lib/daten.ts doppelt;
 * genau dabei sind `is_locked` und `notifications_off` hier verloren
 * gegangen. Warum `phone` nicht dabei ist, steht in der gemeinsamen Datei.
 */
const {
  PROFIL_SPALTEN,
  BEITRAG_SPALTEN,
  CHATMITGLIED_SPALTEN,
  NACHRICHT_SPALTEN,
} = require('../../gemeinsam/spalten');
// Kasten 1.3 (Nachtrag 10.10.2026): Pronomen und Links — gemeinsam mit der App.
const Profilfelder = require('../../gemeinsam/profilfelder');
const Beitragschema = require('../../gemeinsam/beitragschema');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const FolgeRegel = require('../../gemeinsam/folgen');

/*
 * Die Reihenfolge des Feeds — ebenfalls einmal fuer Website und App. Die
 * Punkte rechnet `feed_rang()` (Schema 51), aus Punkten eine Reihenfolge zu
 * machen steht in ../../gemeinsam/rang.js.
 */
const { neulingsliste, ordnenJeArt, punktekarte } = require('../../gemeinsam/rang');
// Kasten 24 „Feed steuern": Faktor je Beitrag aus den eigenen Einträgen.
// Dieselbe Datei rechnet in app/lib/daten.ts.
const Lenkung = require('../../gemeinsam/lenkung');
const StoryRegeln = require('../../gemeinsam/story');
const ChatKarten = require('../../gemeinsam/chatkarten');
const ChatEinstellungen = require('../../gemeinsam/chateinstellungen');
// Kasten 27: Stand und Reihenfolge offener Chats — gemeinsam mit der App.
const { inTeilen } = require('../../gemeinsam/inteilen');
const ChatAbgleich = require('../../gemeinsam/chatabgleich');
// Kasten 4/7 (28.09.): Bezug im Unterthema und die Karte geteilter Beitraege.
const Chatblase = require('../../gemeinsam/chatblase');
// Nachtrag 4.3b: Antworten auf Kommentare (Schema 92) — fehlende Spalten erkennen.
const Kommentar = require('../../gemeinsam/kommentar');
const Kontaktbild = require('../../gemeinsam/kontaktbild');
// Kästen 28/9 und 15: Mitgliederzahl, Beitrittsanfragen, Suche (Schema 97).
const Beitritt = require('../../gemeinsam/beitritt');
// Kästen 28/10.2 und 16: Community und Unterthema erstellen (Schema 99).
const Erstellen = require('../../gemeinsam/erstellen');
// Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je Bereich.
const BlockRegel = require('../../gemeinsam/blockieren');

/*
 * "spende" und "live" stehen als JSON in einer Textspalte — so schreibt es
 * sync-handlers.js. Beim Lesen muss daraus wieder ein Objekt werden, sonst
 * greift die Oberflaeche auf spende.titel eines Strings zu und zeigt nichts.
 *
 * Ein kaputter Eintrag darf nicht die ganze Seite mitnehmen: dann lieber
 * nichts als ein Absturz beim Aufbau des Profils.
 */
function jsonOderNull(wert) {
  if (!wert) return null;
  if (typeof wert === 'object') return wert;
  try {
    return JSON.parse(wert);
  } catch {
    return null;
  }
}

function profilZuNutzer(zeile) {
  if (!zeile) return null;
  return {
    id: zeile.id,
    name: zeile.name,
    handle: zeile.handle,
    initials: zeile.initials || '',
    color: zeile.color || '',
    // phone wird nachtraeglich aus meine_kontaktnummern() ergaenzt (Fund 1).
    phone: zeile.phone || '',
    privat: Boolean(zeile.privat),
    about: zeile.about || '',
    bio: zeile.bio || '',
    link: zeile.link || '',
    // Kasten 1.3: kommen getrennt über profilZusatz() (Schema 88); bis dahin
    // nur der alte Einzellink als Liste.
    pronomen: zeile.pronomen || '',
    links: Profilfelder.linksAus(zeile),
    status: zeile.status || 'offline',
    highlights: zeile.highlights || [],
    playlists: zeile.playlists || [],
    spende: jsonOderNull(zeile.spende),
    live: jsonOderNull(zeile.live),
    // Profilbild (Kasten 12.5) — kommt getrennt über profilbilder(), siehe dort.
    avatar: zeile.avatar_url || null,
  };
}

/*
 * Die Profilbilder (Kasten 12.5) — getrennt und nachsichtig geladen.
 *
 * `avatar_url` kommt erst mit SUPABASE_SCHEMA_69_profilbild.sql. Stuende die
 * Spalte in PROFIL_SPALTEN, schluege bis zum Einspielen jede Profilabfrage
 * fehl (Schema 23: nicht freigegebene Spalten sind ein Fehler, kein null).
 * So fehlen hoechstens die Bilder. Unterschrieben wird die Adresse mit der
 * ganzen Antwort (res.json in app.js). Gegenstueck: ladeProfilbilder() in
 * app/lib/daten.ts.
 */
async function profilbilder(client, ids) {
  const karte = new Map();
  if (!client) return karte;
  const abfrage = () => client.from('profiles').select('id, avatar_url').not('avatar_url', 'is', null);
  const { data, error } = await (ids ? inTeilen(ids, (teil) => abfrage().in('id', teil)) : abfrage().limit(500));
  if (error) return karte;
  for (const z of data || []) if (z.avatar_url) karte.set(z.id, z.avatar_url);
  return karte;
}

/*
 * Pronomen und Links (Kasten 1.3, Nachtrag 10.10.2026) — getrennt und
 * nachsichtig wie die Profilbilder: beide Spalten kommen erst mit
 * SUPABASE_SCHEMA_88_profilseite.sql, und eine ungewaehrte Spalte liesse das
 * ganze select auf `profiles` scheitern (Schema 23_audit). Gegenstueck:
 * ladeProfilZusatz() in app/lib/daten.ts.
 */
async function profilZusatz(client, ids) {
  const karte = new Map();
  if (!client) return karte;
  try {
    const abfrage = () => client.from('profiles').select('id, pronomen, links');
    const { data, error } = await (ids ? inTeilen(ids, (teil) => abfrage().in('id', teil)) : abfrage().limit(500));
    if (error) return karte;
    for (const z of data || []) karte.set(z.id, { pronomen: z.pronomen || '', links: z.links });
  } catch {
    /* Netz weg — dann eben ohne */
  }
  return karte;
}

/** Pronomen und Links an einen Nutzer haengen; ohne Schema 88 bleibt der Einzellink. */
function zusatzAnhaengen(u, zeile, zusatz) {
  const z = zusatz.get(zeile.id);
  if (!z) return;
  u.pronomen = z.pronomen || '';
  u.links = Profilfelder.linksAus({ links: z.links, link: zeile.link });
}

/**
 * Aus "vor wie langer Zeit" wird der Text, den der Prototyp zeigt.
 * Gespeichert ist immer der Zeitpunkt — sonst stünde in einem halben Jahr
 * noch "vor 2 Tagen" an einem uralten Beitrag.
 */
function zeitText(zeitpunkt) {
  if (!zeitpunkt) return '';
  const minuten = Math.max(0, Math.floor((Date.now() - new Date(zeitpunkt).getTime()) / 60000));
  if (minuten < 1) return 'gerade eben';
  if (minuten < 60) return `vor ${minuten} min`;
  const stunden = Math.floor(minuten / 60);
  if (stunden < 24) return `vor ${stunden} h`;
  const tage = Math.floor(stunden / 24);
  if (tage === 1) return 'vor 1 Tag';
  if (tage < 7) return `vor ${tage} Tagen`;
  const wochen = Math.floor(tage / 7);
  if (wochen < 5) return `vor ${wochen} W`;
  return `vor ${Math.floor(tage / 30)} M`;
}

/** Uhrzeit für die Chatliste: heute "14:32", gestern "Gestern", davor "Mo". */
function chatZeit(zeitpunkt) {
  if (!zeitpunkt) return '';
  const d = new Date(zeitpunkt);
  const jetzt = new Date();
  const tageZurueck = Math.floor((jetzt - d) / 86400000);
  if (d.toDateString() === jetzt.toDateString()) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (tageZurueck < 2) return 'Gestern';
  if (tageZurueck < 7) return ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()];
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}

// ============================================================================
// Menschen
// ============================================================================

/**
 * E16-6 (Q25–Q27, Schema 150): Profiltexte und Profilbild-Freigabe je Bereich.
 * Gegenstück zu ladeProfilTexte() in app/lib/daten.ts. about/bio liest kein
 * Client mehr direkt; profil_texte() wendet „Info sichtbar für“ an und sagt,
 * ob das Profilbild im Messenger bzw. im Profil gezeigt werden darf.
 */
async function profilTexte(client, ids) {
  const raus = new Map();
  const ziele = [...new Set((ids || []).filter(Boolean))];
  for (let i = 0; i < ziele.length; i += 500) {
    const { data, error } = await client.rpc('profil_texte', { p_ids: ziele.slice(i, i + 500) });
    if (error) {
      console.error('Profiltexte laden fehlgeschlagen:', error.message);
      continue;
    }
    for (const z of data || []) {
      raus.set(z.id, { about: z.about || '', bio: z.bio || '', bildMessenger: z.bild_messenger !== false, bildProfil: z.bild_profil !== false });
    }
  }
  return raus;
}

function texteAnhaengen(u, id, texte) {
  const t = texte.get(id);
  u.about = t?.about || '';
  u.bio = t?.bio || '';
  u.bildMessenger = t ? t.bildMessenger : true;
  u.bildProfil = t ? t.bildProfil : true;
  return u;
}

async function ladeNutzer(client, nutzerId) {
  if (!client) return null;
  /*
   * Sicherheitspruefung 04.09.2026 (Fund 1): die Nummern kommen nicht mehr
   * aus der Profilliste, sondern aus zwei eigenen Aufrufen — die eigene aus
   * `mein_profil()`, die der Kontakte aus `meine_kontaktnummern()`. Letztere
   * gibt nur heraus, wo sich beide Seiten als Kontakt fuehren.
   */
  const [{ data, error }, { data: zahlen }, { data: ich }, { data: nummern }, bilder] = await Promise.all([
    client.from('profiles').select(PROFIL_SPALTEN).limit(500),
    client.from('profile_zahlen').select('id, followers, following, beitraege'),
    client.rpc('mein_profil'),
    client.rpc('meine_kontaktnummern'),
    profilbilder(client),
  ]);
  if (error) throw error;
  const [zusatz, texte] = await Promise.all([profilZusatz(client), profilTexte(client, (data || []).map((z) => z.id))]);

  const nummerVon = (id) =>
    (id === nutzerId ? ich?.phone : (nummern || {})[id]) || '';

  const zahlenNach = new Map((zahlen || []).map((z) => [z.id, z]));
  const nutzer = {};
  for (const zeile of data || []) {
    const u = profilZuNutzer(zeile);
    u.phone = nummerVon(zeile.id);
    u.avatar = bilder.get(zeile.id) || null;
    zusatzAnhaengen(u, zeile, zusatz);
    texteAnhaengen(u, zeile.id, texte);
    const z = zahlenNach.get(zeile.id);
    u.followers = Number(z?.followers ?? zeile.followers_basis ?? 0);
    u.following = Number(z?.following ?? zeile.following_basis ?? 0);
    u.posts = Number(z?.beitraege ?? zeile.beitraege_basis ?? 0);
    // "me" ist die Kennung, unter der die Oberfläche das eigene Profil sucht.
    nutzer[zeile.id === nutzerId ? 'me' : zeile.id] = { ...u, id: zeile.id === nutzerId ? 'me' : zeile.id };
  }
  return nutzer;
}

async function ladeProfil(client, profilId) {
  if (!client) return null;
  const { data, error } = await client
    .from('profiles')
    .select(PROFIL_SPALTEN)
    .eq('id', profilId)
    .maybeSingle();
  if (error) throw error;
  const u = profilZuNutzer(data);
  if (u) {
    const [bilder, zusatz, texte] = await Promise.all([profilbilder(client, [profilId]), profilZusatz(client, [profilId]), profilTexte(client, [profilId])]);
    u.avatar = bilder.get(profilId) || null;
    zusatzAnhaengen(u, data, zusatz);
    texteAnhaengen(u, profilId, texte);
  }
  return u;
}

async function ladeKontakte(client, nutzerId) {
  if (!client) return null;
  const { data, error } = await client
    .from('contacts')
    .select('contact_id, status, spitzname, notiz, profiles!contacts_contact_id_fkey(name)')
    .eq('user_id', nutzerId);
  if (error) throw error;
  // E16-6 (Q26/Q27): die Info nur, wenn die Einstellung der Person mich zulässt.
  const texte = await profilTexte(client, (data || []).map((k) => k.contact_id));

  // Henrik 7.9.: „Kontaktinfo-Änderungen (z.B. Name) speichern/synchronisieren nicht."
  // Der selbst vergebene Name liegt seit Schema 33 in contacts.spitzname und geht dem
  // Profilnamen vor. Gleiche Regel in app/lib/daten.ts (ladeKontakte).
  return (data || []).map((k) => ({
    id: k.contact_id,
    name: k.spitzname || k.profiles?.name || '',
    status: k.status,
    about: texte.get(k.contact_id)?.about || '',
    notiz: k.notiz || '',
  }));
}

/**
 * Wem folge ich? Ergibt die Karte, aus der die Oberfläche "Folge ich" liest.
 * Kasten 6.7 (E16-6): nur angenommene — eine offene Anfrage ist kein Folgen.
 */
async function ladeFolgen(client, nutzerId) {
  const stand = await ladeFolgeStand(client, nutzerId);
  return stand ? stand.gefolgt : null;
}

/**
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): meine Follows getrennt nach
 * angenommen (`gefolgt`) und offen (`angefragt`). Gegenstück:
 * ladeFolgeStand() in app/lib/daten.ts.
 */
async function ladeFolgeStand(client, nutzerId) {
  if (!client) return null;
  const { data, error } = await client
    .from('follows')
    .select('followee_id, angenommen')
    .eq('follower_id', nutzerId);
  if (error) throw error;
  const t = FolgeRegel.teilen(data || []);
  return { gefolgt: new Set(t.gefolgt), angefragt: new Set(t.angefragt) };
}

/**
 * Kasten 6.7 (E16-6): offene Folgeanfragen an mich (X → ich), neueste
 * zuerst. Gegenstück: ladeFolgeanfragen() in app/lib/daten.ts.
 */
async function ladeFolgeanfragen(client, nutzerId) {
  if (!client) return [];
  const { data, error } = await client
    .from('follows')
    .select('follower_id, created_at')
    .eq('followee_id', nutzerId)
    .eq('angenommen', false)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((f) => f.follower_id);
}

/**
 * Wer folgt dieser Person — und wem folgt sie?
 *
 * Gegenstueck zu ladeFolgeListe() in app/lib/daten.ts. Die Oberflaeche las
 * bis zum 02.09.2026 `state.users.followers` — eine Eigenschaft, die nie
 * jemand gesetzt hat. Die Liste war deshalb immer leer, waehrend die Zahl
 * darueber aus `profile_zahlen` kam und stimmte.
 */
async function ladeFolgeListe(client, nutzerId, userId, art) {
  if (!client) return [];
  const ziel = userId === 'me' ? nutzerId : userId;
  const [gesucht, gegeben] =
    art === 'follower' ? ['follower_id', 'followee_id'] : ['followee_id', 'follower_id'];

  // Kasten 6.7 (E16-6): offene Folgeanfragen gehören nicht in die Listen.
  const { data, error } = await client.from('follows').select(gesucht).eq(gegeben, ziel).eq('angenommen', true);
  if (error) throw error;
  return (data || []).map((f) => (f[gesucht] === nutzerId ? 'me' : f[gesucht]));
}

/**
 * Die Personen einer Folgeliste — Name, Kennung, Farbe, Bild.
 *
 * Codex-Fund Runde 2 (05.11.2026): die Oberfläche schlug die IDs nur in
 * `state.users` nach, und das sind die ersten 500 aus ladeNutzer. Wer
 * außerhalb stand, erschien als „?" ohne Kennung. Gegenstück zu
 * ladePersonen() in app/lib/daten.ts: dieselben Spalten (Schema 23),
 * dieselbe Zeilenregel, Blöcke zu 100 IDs.
 */
async function ladePersonenKurz(client, nutzerId, ids) {
  const personen = {};
  if (!client) return personen;
  const ziele = [...new Set((ids || []).map((id) => (id === 'me' ? nutzerId : id)).filter(Boolean))];
  for (let i = 0; i < ziele.length; i += 100) {
    const teil = ziele.slice(i, i + 100);
    const [{ data, error }, bilder, texte] = await Promise.all([
      client.from('profiles').select(PROFIL_SPALTEN).in('id', teil),
      profilbilder(client, teil),
      profilTexte(client, teil),
    ]);
    if (error) throw error;
    for (const zeile of data || []) {
      const u = texteAnhaengen(profilZuNutzer(zeile), zeile.id, texte);
      u.avatar = bilder.get(zeile.id) || null;
      u.phone = ''; // Nummern nur über meine_kontaktnummern (Fund 1) — hier nicht nötig.
      const schluessel = zeile.id === nutzerId ? 'me' : zeile.id;
      personen[schluessel] = { ...u, id: schluessel };
    }
  }
  return personen;
}

/**
 * Die „Insights" aus den Einstellungen — Statistik zum eigenen Content.
 *
 * Gegenstueck zu ladeStatistik() in app/lib/daten.ts. Bis zum 02.09.2026
 * standen die vier Zahlen auf beiden Seiten fest im Code (340 / 1.284 / 46)
 * und waren bei jedem Konto gleich.
 *
 * `posts.views` ist ein Zaehlerstand ohne Verlauf — deshalb „Aufrufe gesamt"
 * statt „Aufrufe (30 Tage)". Die neuen Follower dagegen lassen sich ueber
 * `follows.created_at` wirklich auf dreissig Tage eingrenzen.
 */
async function ladeStatistik(client, nutzerId) {
  if (!client) return null;
  const { data, error } = await client
    .from('profil_statistik')
    .select('*')
    .eq('id', nutzerId)
    .maybeSingle();
  if (error) throw error;

  const z = (wert) => Number(wert || 0);
  return {
    beitraege: z(data?.beitraege),
    follower: z(data?.follower),
    aufrufe: z(data?.aufrufe_beitraege),
    follower30: z(data?.follower_30),
    follower7: z(data?.follower_7),
    profilaufrufe: z(data?.profilaufrufe),
    profilaufrufe30: z(data?.profilaufrufe_30),
    profilaufrufe7: z(data?.profilaufrufe_7),
    besucher30: z(data?.besucher_30),
  };
}

/**
 * Schalter und Auswahlen aus den Einstellungen.
 *
 * Gegenstueck zu ladeEinstellungen() in app/lib/daten.ts. Bis zum 03.09.2026
 * lagen sie hier in einem Modul-Objekt (`const toggles = {…}`) und damit nur
 * bis zum naechsten Neuladen der Seite.
 */
async function ladeEinstellungen(client, nutzerId) {
  if (!client) return {};
  const { data, error } = await client
    .from('user_settings')
    .select('schluessel, wert')
    .eq('user_id', nutzerId);
  if (error) throw error;

  const raus = {};
  for (const zeile of data || []) raus[zeile.schluessel] = zeile.wert;
  return raus;
}

/*
 * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): mit Bereich (Schema 149).
 * Zurück kommt {id: [bereiche]}; `blockiert` (in irgendeinem Bereich) sind
 * die Schlüssel davon — wie app/lib/daten.ts ladeEigeneListen.
 */
async function ladeBlockiert(client, nutzerId) {
  if (!client) return {};
  const { data, error } = await client
    .from('blocks')
    .select('blocked_user_id, bereich')
    .eq('user_id', nutzerId);
  if (error) throw error;
  return BlockRegel.ausZeilen(data || []);
}

async function ladeStummgeschaltet(client, nutzerId) {
  if (!client) return [];
  const { data, error } = await client
    .from('mutes')
    .select('muted_user_id')
    .eq('user_id', nutzerId);
  if (error) throw error;
  return (data || []).map((m) => m.muted_user_id);
}

// ============================================================================
// Chats
// ============================================================================

/**
 * Chats des Nutzers samt seiner persönlichen Einstellungen (archiviert,
 * stumm, gelesen, Favorit) und der letzten Nachricht als Vorschau.
 *
 * `bereich` trennt Messenger von Community-Chat. Henriks Unterscheidung:
 * Messenger geht über Telefonnummer/Kontakt, der Community-Chat kommt ohne aus.
 */
/**
 * Der Anfragezustand aus der Sicht des Lesenden.
 *
 * Dieselbe Umrechnung steht in app/lib/daten.ts als `anfrageZustand`. Wer
 * eine ändert, ändert beide — sonst sperrt die eine Oberfläche das
 * Eingabefeld und die andere nicht.
 */
function anfrageZustand(chat, nutzerId) {
  const zustand = chat.anfrage_zustand || 'offen';
  if (zustand === 'wartet') return chat.anfrage_von === nutzerId ? 'pending' : 'incoming';
  if (zustand === 'abgelehnt' && chat.anfrage_von === nutzerId) return 'declined';
  return 'accepted';
}

/** Die Messenger-Anfrage aus Sicht des Lesenden (Schema 57) — wie app/lib/daten.ts. */
function messengerAnfrageZustand(chat, nutzerId) {
  const zustand = chat.messenger_anfrage || 'keine';
  const vonMir = chat.messenger_anfrage_von === nutzerId;
  if (zustand === 'wartet') return vonMir ? 'gesendet' : 'eingegangen';
  if (zustand === 'abgelehnt') return vonMir ? 'abgelehnt' : 'keine';
  if (zustand === 'angenommen') return 'angenommen';
  return 'keine';
}

async function ladeChats(client, nutzerId, bereich = 'messenger', schluesselId = null) {
  if (!client) return null;

  const { data, error } = await client
    .from('chat_members')
    .select(CHATMITGLIED_SPALTEN)
    .eq('user_id', nutzerId);
  if (error) throw error;

  const zeilen = (data || []).filter((z) => z.chats && (z.chats.bereich || 'messenger') === bereich);
  if (zeilen.length === 0) return [];

  const ids = zeilen.map((z) => z.chat_id);

  /*
   * Letzte Nachricht und Mitglieder je Chat — in zwei Abfragen statt in
   * zweien pro Chat. Bei zwölf Chats ist das der Unterschied zwischen zwei
   * und fünfundzwanzig Rundreisen zur Datenbank.
   *
   * Henrik, 07.09.2026: "Kontaktsortierung falsch (älterer Chat über
   * neuerem)" und "Chat-Vorschautext nicht synchron mit letzter echter
   * Nachricht."
   *
   * Hier stand eine Abfrage auf messages mit .limit(500) — über alle Chats
   * zusammen, nicht je Chat. Ein vielbeschriebener Chat füllte die Grenze
   * allein; jeder ältere bekam gar keine Zeile und fiel damit auf
   * chats.updated_at als Sortierschlüssel zurück, ohne Vorschautext. Genau
   * der ältere Chat über dem neueren. Ausführlich in
   * SUPABASE_SCHEMA_32_letzte_nachricht.sql.
   *
   * Gleiche Regel in app/lib/daten.ts (ladeChats).
   */
  const [{ data: nachrichten, error: fN }, { data: mitglieder, error: fM }, { data: kontakte, error: fK }] =
    await Promise.all([
      client.rpc('letzte_nachrichten', { chat_ids: ids }),
      inTeilen(ids, (teil) => client.from('chat_members').select('chat_id, user_id').in('chat_id', teil), ['chat_id', 'user_id']),
      client.from('contacts').select('contact_id, status, spitzname').eq('user_id', nutzerId),
    ]);
  if (fN) throw fN;
  if (fM) throw fM;
  if (fK) throw fK;

  // Der Anfragezustand steht seit dem 03.09.2026 am Chat. Aus den Kontakten
  // kommt nur noch der selbst vergebene Name (Schema 33, Henrik 7.9.).
  const spitznamen = new Map((kontakte || []).filter((k) => k.spitzname).map((k) => [k.contact_id, k.spitzname]));

  // Wer einen Chat geleert hat, sieht in der Liste auch keine Vorschau mehr
  // von vorher. Siehe handleClearChat().
  const strichNach = new Map(zeilen.map((z) => [z.chat_id, z.geleert_bis || null]));

  const letzte = new Map();
  for (const n of nachrichten || []) {
    const strich = strichNach.get(n.chat_id);
    if (strich && new Date(n.created_at) <= new Date(strich)) continue;
    if (!letzte.has(n.chat_id)) letzte.set(n.chat_id, n);
  }
  /*
   * Nachtrag 11.10. (7.5): geteilte Karte als letzte Nachricht, Beitrag
   * gelöscht (Merker, Schema 93) oder nicht sichtbar → „Beitrag nicht mehr
   * verfügbar". Gleiche Rechnung in app/lib/daten.ts (ladeChats).
   */
  const geteiltSichtbar = await Chatblase.geteiltSichtbar(client, [
    ...new Set([...letzte.values()].map((n) => n.shared_post_id).filter(Boolean)),
  ]);
  const mitgliederNach = new Map();
  for (const m of mitglieder || []) {
    if (!mitgliederNach.has(m.chat_id)) mitgliederNach.set(m.chat_id, []);
    mitgliederNach.get(m.chat_id).push(m.user_id);
  }

  /*
   * Ein Zweiergespräch heißt wie das Gegenüber — und zwar auf beiden Seiten.
   *
   * chats.name wird beim Anlegen einmal festgeschrieben (chatMit in
   * sync-handlers.js). Das geht nur für den auf, der den Chat angefangen hat:
   * der andere sähe seinen eigenen Namen. Älteren Chats fehlt der Name ganz.
   * Deshalb kommt er zur Anzeigezeit aus dem Profil.
   *
   * Gleiche Regel in app/lib/daten.ts (ladeChats). Wer eine ändert, ändert
   * beide — sonst heißt derselbe Chat in App und Website verschieden.
   */
  const gegenueberIds = [
    ...new Set(
      zeilen
        .filter((z) => !z.chats.is_group)
        .map((z) => (mitgliederNach.get(z.chat_id) || []).find((u) => u !== nutzerId))
        .filter(Boolean)
    ),
  ];
  const namen = new Map();
  if (gegenueberIds.length) {
    const { data: profile } = await inTeilen(gegenueberIds, (teil) => client.from('profiles').select('id, name').in('id', teil));
    for (const p of profile || []) namen.set(p.id, p.name);
  }

  /*
   * Die Kuverts zu den Vorschauen — eine Abfrage, nicht eine je Chat.
   *
   * Gefiltert wird nach dem Schluessel dieses Browsers: die Regel „Eigene
   * Kuverts lesen" aus Schema 31 gibt die Kuverts ALLER Geraete des Kontos
   * heraus, und pro Nachricht blieb dann irgendeines stehen — meist das
   * eines anderen Geraets: „Auf diesem Geraet nicht lesbar" (24.09.2026).
   */
  const vorschauKuverts = new Map();
  const vorschauIds = [...letzte.values()]
    .filter((n) => Number(n.krypto) > 0)
    .map((n) => n.id);
  if (vorschauIds.length) {
    const { data: kZeilen } = await inTeilen(vorschauIds, (teil) => {
      const abfrage = client
        .from('message_keys')
        .select('message_id, nonce, chiffre')
        .in('message_id', teil);
      return schluesselId ? abfrage.eq('schluessel_id', schluesselId) : abfrage;
    }, ['message_id', 'schluessel_id']); // ohne Gerätekennung je Gerät eins
    for (const k of kZeilen || []) {
      vorschauKuverts.set(k.message_id, { nonce: k.nonce, chiffre: k.chiffre });
    }
  }

  return zeilen
    .map((z) => {
      const vorschau = letzte.get(z.chat_id) || null;
      const alle = mitgliederNach.get(z.chat_id) || [];
      const andere = alle.filter((u) => u !== nutzerId);
      // Bei einem Zweiergespräch ist das Gegenüber die eine andere Person.
      const gegenueber = z.chats.is_group ? null : andere[0] || null;
      return {
        id: z.chats.id,
        name: z.chats.is_group
          ? z.chats.name || 'Gruppe'
          : (gegenueber && (spitznamen.get(gegenueber) || namen.get(gegenueber))) || z.chats.name || 'Chat',
        userId: gegenueber,
        requestState: anfrageZustand(z.chats, nutzerId),
        messengerAnfrage: messengerAnfrageZustand(z.chats, nutzerId),
        members: z.chats.is_group ? andere : undefined,
        isGroup: Boolean(z.chats.is_group),
        bereich: z.chats.bereich || 'messenger',
        archiviert: Boolean(z.is_archived),
        muted: ChatEinstellungen.stummAktiv(z.is_muted, z.stumm_bis),
        stummBis: z.stumm_bis ?? undefined,
        datenschutz: Boolean(z.chats.datenschutz),
        unread: z.is_read ? 0 : 1,
        favorit: Boolean(z.is_favorite),
        /*
         * is_locked und notifications_off wurden seit jeher geladen
         * (CHATMITGLIED_SPALTEN) und hier weggeworfen — genau das beschreibt
         * der Kommentar am Kopf dieser Datei. Der Browser bekam die Sperre
         * deshalb nie zu sehen, obwohl die App sie schreibt. Gleiche Regel in
         * app/lib/daten.ts (ladeChats).
         */
        gesperrt: Boolean(z.is_locked),
        mitteilungenAus: Boolean(z.notifications_off),
        // Ein Anruf steht als Eintrag im Chat (Henrik 7.9., Schema 35) und hat
        // keinen Text — die Vorschau benennt ihn. Gleiche Regel in
        // app/lib/daten.ts (ladeChats).
        preview: vorschau
          ? vorschau.anruf_art
            ? vorschau.anruf_art === 'video'
              ? 'Videoanruf'
              : 'Sprachanruf'
            : // Kasten 16: die Story-Markierung hat keinen Text (Schema 75)
              // — ohne diesen Zweig stuende in der Liste eine leere Zeile.
              // Gleiche Regel in app/lib/daten.ts (ladeChats).
              ChatKarten.istAnfrage(vorschau)
              ? ChatKarten.anfrageVorschau(vorschau.sender_id === nutzerId)
              : StoryRegeln.istStoryHinweis(vorschau)
              ? StoryRegeln.storyHinweisVorschau(vorschau, vorschau.sender_id === nutzerId)
              : Chatblase.geteiltVorschau(vorschau, geteiltSichtbar) ?? ChatKarten.vorschau(vorschau.text) ?? vorschau.text
          : '',
        /*
         * Die Vorschau einer verschluesselten Nachricht ist hier leer — der
         * Server kann sie nicht oeffnen. Er reicht das Noetige durch, und der
         * Browser setzt den Text ein (`vorschauenOeffnen` in public/app.js).
         *
         * Ohne das staende in der Chatliste bei jedem verschluesselten Chat
         * eine leere Zeile: der Chat selbst waere lesbar, die Uebersicht
         * darueber nicht. So zeigt sich eine Verschluesselung zuerst als
         * kaputte Oberflaeche.
         */
        previewKrypto: vorschau
          ? {
              gesendetAm: vorschau.krypto_gesendet_am, zeitpunkt: vorschau.created_at,
              id: vorschau.id, chatId: vorschau.chat_id, senderId: vorschau.sender_id,
              antwortAufId: vorschau.reply_to || null, zitatVonId: vorschau.quote_of || null,
              krypto: Number(vorschau.krypto || 0),
              chiffre: vorschau.chiffre || null,
              kryptoNonce: vorschau.krypto_nonce || null,
              absenderSchluessel: vorschau.absender_schluessel || null,
              kuvert: vorschauKuverts.get(vorschau.id) || null,
            }
          : undefined,
        letzteNachricht: vorschau ? { id: vorschau.id, absender: vorschau.sender_id, zeit: vorschau.created_at } : undefined,
        mediaPreview: vorschau?.media_type || undefined,
        time: chatZeit(vorschau ? vorschau.created_at : z.chats.updated_at),
        zeitpunkt: vorschau ? vorschau.created_at : z.chats.updated_at,
      };
    })
    .sort((a, b) => new Date(b.zeitpunkt || 0) - new Date(a.zeitpunkt || 0));
}

/**
 * Der „Stand" eines offenen Chats (Kasten 27) — gleiche Abfrage wie
 * ladeChatStand in app/lib/daten.ts. Der Browser fragt ihn im Takt und holt
 * den Verlauf nur, wenn er sich geaendert hat.
 */
async function ladeChatStand(client, chatId, istKanal = false, schluesselId = null, kuvertIds = []) {
  if (!client) return null;
  const { data, error } = istKanal
    ? await client
        .from('community_channel_messages')
        .select(ChatAbgleich.STAND_SPALTEN_KANAL)
        .eq('channel_id', chatId)
        .order('created_at', { ascending: false })
        .limit(ChatAbgleich.STAND_ZEILEN)
    : await client
        .from('messages')
        .select(ChatAbgleich.STAND_SPALTEN)
        .eq('chat_id', chatId)
        .order('created_at', { ascending: false })
        .limit(ChatAbgleich.STAND_ZEILEN);
  if (error) throw error;
  const zeilen = data || [];

  // Kasten AF 1: Reaktionen gehören zum Stand — gleiche Abfrage wie in der App.
  const { data: reaktionen, error: reaktionsFehler } = istKanal || !zeilen.length ? { data: [], error: null } : await inTeilen(zeilen.map((z) => z.id), (teil) => client
    .from('message_reactions')
    .select('message_id, user_id, emoji')
    .in('message_id', teil), ['message_id', 'user_id']);
  if (reaktionsFehler) throw reaktionsFehler;
  const { kuvertStandHolen } = require('../../gemeinsam/kryptodaten');
  return ChatAbgleich.stand(zeilen, reaktionen || []) +
    (istKanal ? '' : await kuvertStandHolen(client, schluesselId, kuvertIds));
}

/**
 * Der „Stand" der Chatliste (Kasten 27) — gleiche Abfrage wie
 * ladeChatlistenStand in app/lib/daten.ts.
 */
async function ladeChatlistenStand(client, nutzerId) {
  if (!client) return null;
  const { data: mitglieder, error } = await client
    .from('chat_members')
    .select('chat_id, is_read, is_archived, is_muted, notifications_off, is_locked, is_favorite, geleert_bis, stumm_bis')
    .eq('user_id', nutzerId);
  if (error) throw error;
  const ids = (mitglieder || []).map((m) => m.chat_id);
  if (!ids.length) return ChatAbgleich.listenStand([], []);
  const { data: letzte, error: fehlerL } = await client
    .rpc('letzte_nachrichten', { chat_ids: ids })
    .select('chat_id, id, edited_at, deleted_at');
  if (fehlerL) throw fehlerL;
  return ChatAbgleich.listenStand(mitglieder || [], letzte || []);
}

async function ladeNachrichten(client, chatId, nutzerId, schluesselId = null, sicherung = false) {
  if (!client) return null;

  /*
   * Wer den Chat geleert hat, sieht nichts von vorher.
   *
   * Gelöscht wird dabei nur, was einem selbst gehört; für den Rest steht ein
   * Zeitstrich in chat_members.geleert_bis. Siehe handleClearChat().
   */
  const { data: mitgliedschaft } = await client
    .from('chat_members')
    .select('geleert_bis')
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId)
    .maybeSingle();
  const strich = mitgliedschaft?.geleert_bis || null;

  /*
   * Die JUENGSTEN 500, nicht die aeltesten (Kasten 27, 06.10.2026). Mit
   * `ascending: true` und `limit(500)` kam ab der 501. Nachricht nichts
   * Neues mehr an. Gleiche Regel in app/lib/daten.ts.
   */
  // Erweiterter Chat-Datenschutz: keine Sicherung, auch wenn die Oberfläche sie noch anbietet.
  if (sicherung) {
    const { data: chat, error: chatFehler } = await client.from('chats').select('datenschutz').eq('id', chatId).single();
    if (chatFehler) throw chatFehler;
    if (chat.datenschutz) throw Object.assign(new Error(ChatEinstellungen.DATENSCHUTZ_EXPORT), { status: 403 });
  }
  const laden = (mitFrist) => {
    let abfrage = client
      .from('messages')
      .select(mitFrist ? NACHRICHT_SPALTEN + ', selbstloeschung_am' : NACHRICHT_SPALTEN)
      .eq('chat_id', chatId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (strich) abfrage = abfrage.gt('created_at', strich);
    if (sicherung) abfrage = abfrage.is('selbstloeschung_am', null).is('deleted_at', null);

    return abfrage;
  };
  let { data, error } = await laden(true);
  if (!sicherung && Chatblase.fehltSpalte(error, 'selbstloeschung_am')) {
    ({ data, error } = await laden(false));
  }
  if (error) throw error;

  const zeilen = ChatAbgleich.chronologisch(data || []);

  /*
   * Bezug, Reaktionen und Namen in einem Zug nachladen — gleiche Regel wie in
   * app/lib/daten.ts. Je Nachricht eine eigene Abfrage waeren bei einem Chat
   * mit vielen Antworten hunderte, und das Oeffnen dauerte Sekunden.
   */
  const bezugIds = [...new Set(zeilen.flatMap((n) => [n.reply_to, n.quote_of]).filter(Boolean))];
  let bezugZeilen = [];
  if (bezugIds.length) {
    const { data: gefunden, error: bezugFehler } = await inTeilen(bezugIds, (teil) => client
      .from('messages')
      // Die vier Kryptospalten muessen mit: eine verschluesselte Nachricht,
      // auf die geantwortet wird, haette sonst einen leeren Text — und im
      // Antwortbezug staende eine leere Zeile statt des Zitierten.
      .select('id, chat_id, sender_id, reply_to, quote_of, created_at, krypto_gesendet_am, text, krypto, chiffre, krypto_nonce, absender_schluessel')
      .in('id', teil));
    if (bezugFehler) throw bezugFehler;
    bezugZeilen = gefunden;
  }

  // Nachtrag 11.10. (7.5–7.7): Merker „gelöscht" (Schema 93, nachsichtig)
  // und Name/Profilbild der Konten über den Karten — wie app/lib/daten.ts.
  const geteiltWeg = zeilen.length ? await Chatblase.geteiltWegLaden(client, 'messages', 'chat_id', chatId) : {};
  const geteiltKonten = await Chatblase.geteiltKonten(client, Chatblase.geteiltKontoIds(zeilen, geteiltWeg));

  const reaktionen = new Map();
  if (zeilen.length) {
    const { data: reakZeilen, error: reakFehler } = await inTeilen(zeilen.map((n) => n.id), (teil) => client
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', teil), ['message_id', 'user_id']);
    if (reakFehler) throw reakFehler;
    for (const r of reakZeilen) {
      const liste = reaktionen.get(r.message_id) || [];
      liste.push({ userId: r.user_id === nutzerId ? 'me' : r.user_id, emoji: r.emoji });
      reaktionen.set(r.message_id, liste);
    }
  }

  const weiterIds = zeilen.map((n) => n.forwarded_from).filter(Boolean);
  const namenIds = [...new Set([...weiterIds, ...bezugZeilen.map((b) => b.sender_id)])];
  const namen = new Map();
  if (namenIds.length) {
    const { data: profile } = await inTeilen(namenIds, (teil) => client.from('profiles').select('id, name').in('id', teil));
    for (const p of profile || []) namen.set(p.id, p.name);
  }

  /*
   * Die Kuverts fuer dieses Konto — in einer Abfrage, nicht je Nachricht.
   *
   * Gefiltert wird nach dem Schluessel dieses Browsers (Kopf
   * X-Krypto-Schluessel). Die Regel „Eigene Kuverts lesen" aus Schema 31
   * gibt die Kuverts ALLER Geraete des Kontos heraus; die Map unten behielt
   * davon pro Nachricht irgendeines, meist das eines anderen Geraets, und die
   * Nachricht war „Auf diesem Geraet nicht lesbar" (24.09.2026). Dieselbe
   * Einschraenkung macht app/lib/krypto.ts mit `schluessel_id`.
   *
   * Geoeffnet wird hier nichts. Dieser Server steht bei Render und hat den
   * geheimen Schluessel nicht; das Oeffnen macht der Browser in
   * public/krypto.js.
   */
  const kuverts = new Map();
  const verschlossenIds = [...zeilen, ...bezugZeilen]
    .filter((n) => Number(n.krypto) > 0)
    .map((n) => n.id);
  if (verschlossenIds.length) {
    const { data: kZeilen } = await inTeilen(verschlossenIds, (teil) => {
      const abfrage = client
        .from('message_keys')
        .select('message_id, nonce, chiffre')
        .in('message_id', teil);
      return schluesselId ? abfrage.eq('schluessel_id', schluesselId) : abfrage;
    }, ['message_id', 'schluessel_id']); // ohne Gerätekennung je Gerät eins
    for (const k of kZeilen || []) {
      kuverts.set(k.message_id, { nonce: k.nonce, chiffre: k.chiffre });
    }
  }

  const bezug = new Map();
  for (const b of bezugZeilen) {
    bezug.set(b.id, {
      id: b.id,
      text: b.text || '',
      autor: b.sender_id === nutzerId ? 'Du' : namen.get(b.sender_id) || '',
      gesendetAm: b.krypto_gesendet_am, zeitpunkt: b.created_at,
      chatId: b.chat_id, senderId: b.sender_id, antwortAufId: b.reply_to || null, zitatVonId: b.quote_of || null,
      krypto: Number(b.krypto || 0),
      chiffre: b.chiffre || null,
      kryptoNonce: b.krypto_nonce || null,
      absenderSchluessel: b.absender_schluessel || null,
      kuvert: kuverts.get(b.id) || null,
    });
  }

  return zeilen.map((n) => ({
    id: n.id,
    chatId: n.chat_id,
    // Die Oberfläche erkennt eigene Nachrichten an der Kennung "me".
    from: n.sender_id === nutzerId ? 'me' : n.sender_id,
    senderId: n.sender_id,
    text: n.text,
    media: n.media_type || undefined,
    mediaUrl: n.media_url,
    time: chatZeit(n.created_at),
    selbstloeschungAm: n.selbstloeschung_am ?? undefined,
    zeitpunkt: n.created_at,
    read: Boolean(n.read_at),
    /*
     * Die Karte im Chat: Vorschau, Autor, Titel — im Prototyp oeffnet sie den
     * geteilten Beitrag. Bis zum 01.09.2026 stand dort nur der Satz "Beitrag
     * geteilt": die Nachricht wusste gar nicht, was geteilt worden war.
     */
    // Kasten 7 (28.09.): Bild, Name, Beschreibung, `kind` zum Oeffnen —
    // gleiche Abbildung wie in app/lib/daten.ts (gemeinsam/chatblase.js).
    geteilt: Chatblase.geteiltAus(n.shared_post_id, n.posts, geteiltWeg[n.id], geteiltKonten),
    // Angehaengter Standort: Karte mit Nadel, Adresse und Koordinaten.
    standort: n.places
      ? {
          id: n.places.id,
          name: n.places.name,
          adresse: n.places.adresse || '',
          koordinaten: n.places.koordinaten || '',
          x: Number(n.places.x ?? 50),
          y: Number(n.places.y ?? 50),
        }
      : undefined,
    // Angehaengter Kontakt: Karte mit Avatar, die sein Profil oeffnet.
    kontakt: n.profiles
      ? { id: n.profiles.id, name: n.profiles.name, handle: n.profiles.handle }
      : undefined,
    /*
     * Die Story, auf die sich die Nachricht bezieht (Henrik 18.09., Schema
     * 41) — ein Herz oder eine Antwort darauf. `stories` ist null, sobald die
     * Story nach 24 Stunden weg ist; dann bleibt die Nachricht lesbar und die
     * Vorschau fehlt. Gleiche Regel in app/lib/daten.ts.
     */
    story: n.stories
      ? {
          id: n.stories.id,
          userId: n.stories.user_id === nutzerId ? 'me' : n.stories.user_id,
          mediaUri: n.stories.media_url || undefined,
          bis: n.stories.expires_at || undefined,
          // Kasten 16: Standbild bzw. Video im Betrachter.
          mediaType: n.stories.media_type === 'video' ? 'video' : 'image',
        }
      : undefined,
    /*
     * Kasten 16 (Schema 75): Hinweis statt Nachricht — bei
     * 'story_markierung' zeichnet der Browser eine Karte statt einer Blase.
     * Gleiche Regel in app/lib/daten.ts (ladeNachrichten).
     */
    hinweis: n.hinweis ?? undefined,
    /*
     * Die Nachrichten-Werkzeuge aus dem Handbuch (01.09.2026). Antwort und
     * Zitat sind getrennt: eine Antwort zeigt nur den Bezug, ein Zitat nimmt
     * den Text mit. Auf einer Spalte liessen sie sich nicht unterscheiden.
     */
    antwortAuf: n.reply_to ? bezug.get(n.reply_to) : undefined,
    zitat: n.quote_of ? bezug.get(n.quote_of) : undefined,
    weitergeleitetVon: n.forwarded_from ? namen.get(n.forwarded_from) : undefined,
    bearbeitet: Boolean(n.edited_at),
    zurueckgenommen: Boolean(n.deleted_at),
    reaktionen: reaktionen.get(n.id),
    datei: n.file_name ? { name: n.file_name, groesse: Number(n.file_size || 0) } : undefined,
    // Der Anrufeintrag (Henrik 7.9., Schema 35). Gleiche Regel in
    // app/lib/daten.ts (ladeNachrichten).
    anruf: n.anruf_art
      ? {
          art: n.anruf_art,
          status: n.anruf_status || 'beendet',
          dauer: Number(n.anruf_dauer || 0),
        }
      : undefined,
    /*
     * Verschluesselung (Schema 31). `text` ist bei krypto > 0 leer — den
     * Klartext setzt der Browser ein, nachdem er das Kuvert geoeffnet hat.
     * Alle vier Felder gehoeren zusammen; fehlt eins, geht nichts auf.
     */
    gesendetAm: n.krypto_gesendet_am,
    antwortAufId: n.reply_to || null, zitatVonId: n.quote_of || null,
    krypto: Number(n.krypto || 0),
    chiffre: n.chiffre || null,
    kryptoNonce: n.krypto_nonce || null,
    absenderSchluessel: n.absender_schluessel || null,
    kuvert: kuverts.get(n.id) || null,
  }));
}

// ============================================================================
// Storys
// ============================================================================

/**
 * Storys — getrennt nach den beiden Bereichen, in denen sie erscheinen.
 *
 * Gleichlautend mit app/lib/daten.ts, ladeStorys(). Das Handbuch trennt:
 * im Messenger stehen die Storys der Kontakte, im Videos-Bereich die der
 * gefolgten Profile — und dorthin kommt eine Story nur, wenn ihr Urheber
 * den Zusatz „Jeder -> Story auch in Videos teilen" angeschaltet hat
 * (Schema 30). Bis zum 07.09.2026 gab es hier eine einzige Liste, die
 * beide Bereiche zeigten.
 *
 * Der Filter ist eine Anzeigeregel, keine Zugriffsregel: wer die Stufe
 * „Alle" gewählt hat, gibt seine Story ohnehin frei. Entschieden wird
 * allein, ob sie zusätzlich ungefragt im Videos-Feed auftaucht.
 */
async function ladeStorys(client, nutzerId) {
  if (!client) return null;

  /*
   * Bis 29.09.2026: `.limit(50)` ueber ALLE lesbaren Storys, neueste zuerst.
   * Die Beispielstorys der Demoprofile fielen aus der Abfrage, sobald 50
   * neuere Zeilen (Pruefläufe, Testkonten) da waren — noch bevor der
   * Kontakt-Filter lief (Kasten 11.3). Jetzt 300 Zeilen, nur nicht
   * abgelaufene. Ohne das Story-Schema (in_messenger/overlays) faellt die
   * Abfrage auf die alten Spalten zurueck. Gleich in app/lib/daten.ts.
   */
  const abfrage = (spalten) =>
    client
      .from('stories')
      .select(spalten)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(300);
  const basis = 'id, user_id, media_url, media_type, caption, created_at, expires_at, in_videos';
  const name = 'profiles!stories_user_id_fkey(name)';
  // Schema 188: Beispielstorys aus Highlights sind lesbar, gehören aber nicht in die Leiste.
  let { data, error } = await abfrage(`${basis}, in_messenger, overlays, ${name}`).is('in_leiste', true);
  if (error && spalteFehlt(error)) ({ data, error } = await abfrage(`${basis}, in_messenger, overlays, ${name}`));
  if (error && spalteFehlt(error)) ({ data, error } = await abfrage(`${basis}, ${name}`));
  if (error) throw error;

  const [
    { data: gesehen, error: fG },
    { data: gemocht, error: fL },
    { data: kontakte, error: fK },
    { data: gefolgt, error: fF },
  ] = await Promise.all([
    client.from('story_views').select('story_id').eq('user_id', nutzerId),
    client.from('story_likes').select('story_id').eq('user_id', nutzerId),
    client.from('contacts').select('contact_id').eq('user_id', nutzerId).eq('status', 'friend'),
    // Kasten 6.7 (E16-6): nur angenommene zählen als gefolgt.
    client.from('follows').select('followee_id').eq('follower_id', nutzerId).eq('angenommen', true),
  ]);
  if (fG) throw fG;
  if (fL) throw fL;
  if (fK) throw fK;
  if (fF) throw fF;

  /*
   * Die eine Regel fuer Aufteilung, Reihenfolge und Ring (Kasten 11.1):
   * gemeinsam/story.js — dieselbe Datei nutzt die App. Innerhalb einer
   * Person stehen die Storys aelteste zuerst; der Betrachter spielt sie
   * nacheinander ab (11.4).
   */
  const listen = StoryRegeln.listenBilden({
    roh: data || [],
    ichId: nutzerId,
    ichKennung: 'me',
    gesehen: new Set((gesehen || []).map((g) => g.story_id)),
    gemocht: new Set((gemocht || []).map((g) => g.story_id)),
    kontakte: new Set((kontakte || []).map((k) => k.contact_id)),
    gefolgte: new Set((gefolgt || []).map((f) => f.followee_id)),
  });

  // Die Website kennt zusaetzlich `mediaUrl` und `zeit`.
  const fuerWeb = (liste) =>
    liste.map((s) => ({ ...s, mediaUrl: s.mediaUri || null, mediaUri: s.mediaUri || null, zeit: s.aufgenommen || null }));
  return {
    messenger: fuerWeb(listen.messenger),
    videos: fuerWeb(listen.videos),
    videosAlle: fuerWeb(listen.videosAlle),
  };
}

/** Fehlt eine Spalte, weil das Schema noch nicht eingespielt ist? */
function spalteFehlt(fehler) {
  return (
    Boolean(fehler) &&
    (fehler.code === '42703' ||
      fehler.code === 'PGRST204' ||
      /column .* does not exist|Could not find the '.*' column/i.test(String(fehler.message || '')))
  );
}

/*
 * Die Plus-Kachel „Deine Story" (Weg zur Kamera) haengt jetzt
 * StoryRegeln.ordnen an — gemeinsam/story.js, platzhalter().
 */

// ============================================================================
// Beiträge, Videos, Clips
// ============================================================================

/**
 * Ein Video ist kein eigener Tabelleneintrag, sondern ein Beitrag mit
 * kind = 'reel' (Hochformat) oder 'clip' (Querformat).
 *
 * Likes und Kommentare werden gezählt, nicht gespeichert — auf einem Sockel,
 * der die Zahl aus den Beispielinhalten trägt. Ein neu angelegter Beitrag hat
 * Sockel 0, dort ist jede Zahl vollständig echt.
 */
async function ladeBeitraege(client, nutzerId, { arten = null, limit = 200, nurIds = null } = {}) {
  if (!client) return null;

  const {data,error}=await Beitragschema.lesen((mitMedien)=>{
    let abfrage = client
    .from('posts')
    .select(Beitragschema.spalten(BEITRAG_SPALTEN,mitMedien))
    // Geplante Beiträge ("später posten") bleiben draußen, bis ihr Zeitpunkt
    // erreicht ist. Gleiche Regel wie in app/lib/daten.ts.
    .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (nurIds) {
    if (!nurIds.length) return [];
    abfrage = abfrage.in('id', nurIds);
  }
  if (arten && arten.length > 0) abfrage = abfrage.in('kind', arten);

    return abfrage;
  });
  if (error) throw error;

  const beitraege = data || [];
  const ids = beitraege.map((b) => b.id);

  const { data: negativ } = ids.length ? await inTeilen(ids, (teil) => client.from('post_dislikes').select('post_id').eq('user_id', nutzerId).in('post_id', teil)) : { data: [] };
  const abgelehnt = new Set((negativ || []).map((z) => z.post_id));

  const Profilglocke = require('../../gemeinsam/profilglocke');
  // Eigener Zustand je Beitrag: gefällt mir, gespeichert, geteilt, Glocke.
  const [{ data: likes }, { data: gespeichert }, { data: geteilt }, glocke, lenkung] =
    ids.length === 0
      ? [{ data: [] }, { data: [] }, { data: [] }, [], []]
      : await Promise.all([
          inTeilen(ids, (teil) => client.from('post_likes').select('post_id').eq('user_id', nutzerId).in('post_id', teil)),
          inTeilen(ids, (teil) => client.from('saves').select('post_id').eq('user_id', nutzerId).in('post_id', teil)),
          inTeilen(ids, (teil) => client.from('reposts').select('post_id').eq('user_id', nutzerId).in('post_id', teil)),
          Profilglocke.laden(client, nutzerId),
          // Kasten 24: die eigenen „Feed steuern"-Einträge (Schema 82).
          ladeLenkung(client, nutzerId),
        ]);

  const gemocht = new Set((likes || []).map((l) => l.post_id));
  const gemerkt = new Set((gespeichert || []).map((s) => s.post_id));
  const repostet = new Set((geteilt || []).map((r) => r.post_id));
  const gemeldet = new Set(glocke);

  /*
   * "Gefaellt Anna und 14 weiteren Personen" — der Name stand nie da. Die
   * Zeile fiel immer auf "15 Likes" zurueck, weil niemand den Namen
   * mitgeschickt hat.
   *
   * Er kommt aus einer Datenbankfunktion und nicht aus einer Abfrage auf
   * post_likes, weil er der Likes-Sichtbarkeit des Likenden unterliegt: wer
   * seine Likes verbirgt, taucht hier nicht auf. Die *Zahl* bleibt davon
   * unberuehrt — sie ist eine Tatsache ueber den Beitrag.
   */
  /*
   * Seit Schema 65 (Kasten 9, 28.09.2026): Name nur von Profilen, denen ich
   * folge, und nur, wenn deren Likes-Sichtbarkeit mich zulaesst. Die Zahl
   * kommt aus `like_zahlen()`, weil die Leseregel auf post_likes verborgene
   * Likes nicht mehr durchlaesst und `post_likes(count)` sie sonst unterschlüge.
   * Fehlt die Funktion noch, gilt die eingebettete Zahl. Gleiche Rechnung wie
   * in app/lib/daten.ts.
   */
  const likerNamen = new Map();
  const likeZahlen = new Map();
  if (ids.length > 0) {
    const [{ data: namen }, { data: zahlen, error: zahlFehler }] = await Promise.all([
      client.rpc('liker_namen', { beitraege: ids, wer: nutzerId }),
      client.rpc('like_zahlen', { beitraege: ids }),
    ]);
    for (const z of namen || []) if (z.name) likerNamen.set(z.post_id, z.name);
    if (!zahlFehler) {
      for (const z of zahlen || []) likeZahlen.set(z.post_id, Number(z.anzahl || 0));
    }
  }

  // "Folge ich der Person?" gehoert an den Beitrag. Vorher las die Oberflaeche
  // p.following und p.notify - beide Felder hat der Server nie geschickt. Der
  // Knopf stand darum immer auf "Folgen", auch bei laengst gefolgten Personen,
  // und ein Klick nahm das Folgen in Wahrheit zurueck.
  const folgen = (await ladeFolgen(client, nutzerId)) || new Set();

  /*
   * Und jetzt die Reihenfolge.
   *
   * Bis zum 21.09.2026 gab diese Funktion die Beiträge in zeitlicher
   * Reihenfolge zurück und jeder sah dasselbe. `feed_rang()` bewertet die
   * eben geholten Kandidaten (Schema 51), `ordnen()` macht daraus die
   * Liste — Wort für Wort dieselbe Rechnung wie in app/lib/daten.ts, weil
   * es dieselbe Datei ist.
   *
   * Geht das Ranking schief, bleibt es bei der zeitlichen Reihenfolge. Ein
   * Feed ohne Algorithmus ist genau das, was All Media bis gestern hatte —
   * kein Zustand, der jemandem einen Fehler anzeigen müsste.
   */
  let geordnet = beitraege;
  // Kasten 24: aus den rohen Zeilen (user_id, sound_id) — wie in app/lib/daten.ts.
  const gelenkt = Lenkung.faktoren(beitraege, lenkung);
  if (ids.length > 0) {
    try {
      const { data: rang, error: rangFehler } = await client.rpc('feed_rang', {
        beitraege: ids,
        herkunft: 'feed',
      });
      if (rangFehler) throw rangFehler;
      // Aufgefächert wird je Art: Fotos, Reels und Clips landen auf drei
      // Bildschirmen, ein Clip darf die Reihenfolge der Fotos nicht
      // verschieben. `ordnenJeArt` liest den Verfasser aus `userId` oder
      // `user_id` — hier sind es noch die rohen Zeilen, also `user_id`.
      geordnet = ordnenJeArt(beitraege, punktekarte(rang), (b) => b.kind, {
        // Jeder vierte Platz gehört einem Beitrag, der noch keine Chance
        // hatte — sonst kommt ein frisch gestellter Beitrag nie nach oben.
        neulinge: neulingsliste(rang),
        lenkung: gelenkt,
      });
    } catch (e) {
      console.warn('[supabase] Feed-Ranking nicht verfügbar, bleibe bei created_at:', e.message);
      // Ohne Punkte wirkt die Lenkung trotzdem (rang.js lenken) — wie in der App.
      if (gelenkt.size > 0) geordnet = ordnenJeArt(beitraege, null, (b) => b.kind, { lenkung: gelenkt });
    }
  }

  return geordnet.map((b) => ({
    id: b.id,
    userId: b.user_id === nutzerId ? 'me' : b.user_id,
    kind: b.kind,
    art: b.format || 'standard',
    title: b.title || '',
    description: b.description || '',
    location: b.location || '',
    music: b.music || '',
    medien: b.medien || [],
    mediaUrl: b.media_url,
    thumbnail: b.thumbnail_url,
    duration: b.duration || '',
    tags: b.tags || [],
    views: Number(b.views || 0),
    zuschauer: b.zuschauer ?? undefined,
    untertitel: Boolean(b.untertitel),
    kapitel: b.kapitel || [],
    age: zeitText(b.created_at),
    zeitpunkt: b.created_at,
    likes: Number(b.likes_basis || 0) + (likeZahlen.get(b.id) ?? b.post_likes?.[0]?.count ?? 0),
    comments: Number(b.comments_basis || 0) + (b.comments?.[0]?.count ?? 0),
    // Weiterleitungen werden gezaehlt wie Likes und Kommentare. Vorher stand
    // hier nur der Sockel — jedes Teilen verpuffte, die Zahl blieb stehen.
    shares: Number(b.shares_basis || 0) + (b.shares?.[0]?.count ?? 0),
    liked: gemocht.has(b.id),
    disliked: abgelehnt.has(b.id),
    likedBy: likerNamen.get(b.id) || '',
    saved: gemerkt.has(b.id),
    reposted: repostet.has(b.id),
    following: b.user_id !== nutzerId && folgen.has(b.user_id),
    notify: gemeldet.has(b.user_id),
  }));
}

/*
 * Nachtrag 4.3 (Henrik, 12.10.2026): eine Mitteilung zu einem Kommentar
 * (Antwort, Herz, @) kennt nur den Kommentar. Hier steht, unter welchem
 * Beitrag er hängt — damit der Tipp darauf den Beitrag öffnet und das
 * Kommentarblatt genau dort. Gleiche Abfrage in app/lib/daten.ts
 * (kommentarOrt). Unsichtbar oder gelöscht → null, die Leseregel entscheidet.
 */
async function kommentarOrt(client, kommentarId) {
  if (!client || !/^[0-9a-f-]{36}$/i.test(String(kommentarId || ''))) return null;
  const { data, error } = await client
    .from('comments')
    .select('id, post_id, posts!post_id(kind)')
    .eq('id', kommentarId)
    .maybeSingle();
  if (error || !data || !data.post_id) return null;
  return { beitragId: data.post_id, kind: data.posts?.kind || 'post' };
}

async function ladeKommentare(client, nutzerId, beitragId) {
  if (!client) return null;
  /*
   * Nachtrag 4.3b (11.10.2026): Antworten auf Kommentare (Schema 92,
   * reply_to + antwort_an). Fehlen die Spalten noch (42703), einmal ohne —
   * dann stehen alle Kommentare oben, statt dass die Liste leer bleibt.
   * Gleiche Weiche in app/lib/daten.ts.
   */
  const abfrage = (spalten) =>
    client
      .from('comments')
      .select(spalten)
      .eq('post_id', beitragId)
      .order('created_at', { ascending: true })
      .limit(200);
  let { data, error } = await abfrage(
    'id, post_id, user_id, text, created_at, reply_to, antwort_an, comment_likes(count)'
  );
  if (error && Kommentar.fehltSpalte(error)) {
    ({ data, error } = await abfrage('id, post_id, user_id, text, created_at, comment_likes(count)'));
  }
  if (error) throw error;

  const ids = (data || []).map((k) => k.id);
  const { data: eigene } =
    ids.length === 0
      ? { data: [] }
      : await client.from('comment_likes').select('comment_id').eq('user_id', nutzerId).in('comment_id', ids);
  const gemocht = new Set((eigene || []).map((l) => l.comment_id));

  // Schema 84 (Kasten 26): Zahl aus kommentar_like_zahlen(), nicht aus den
  // sichtbaren Zeilen. Fehlt die Funktion, gilt die eingebettete Zahl.
  const zahlen = new Map();
  if (ids.length > 0) {
    const { data: z, error: zFehler } = await client.rpc('kommentar_like_zahlen', { kommentare: ids });
    if (!zFehler) for (const r of z || []) zahlen.set(r.comment_id, Number(r.anzahl || 0));
  }

  return (data || []).map((k) => ({
    id: k.id,
    postId: k.post_id,
    userId: k.user_id === nutzerId ? 'me' : k.user_id,
    text: k.text,
    time: chatZeit(k.created_at),
    zeitpunkt: k.created_at,
    likes: zahlen.get(k.id) ?? k.comment_likes?.[0]?.count ?? 0,
    liked: gemocht.has(k.id),
    antwortAuf: k.reply_to || null,
    antwortAn: k.antwort_an || null,
  }));
}

// ============================================================================
// Communitys
// ============================================================================

/*
 * Kasten 28/9 (Schema 97): Die Zahl steht in `communities.mitglieder_anzahl`.
 * `community_members(count)` zählt nur, was man lesen darf — in einer
 * privaten Community seit Schema 97 nur die eigene Zeile. Ohne Schema 97
 * fehlt die Spalte; dann einmal mit der alten Zählung. Wie in app/lib/daten.ts.
 */
const COMMUNITY_SPALTEN =
  'id, name, topic, bio, link, visibility, created_by, mitglieder_basis, created_at,' +
  ' community_channels(id, slug, name, topics, position, created_at)';

/**
 * Communitys laden.
 *
 * `wahl.suche` (Kasten 28/15.5): nur passende, aus der ganzen Tabelle statt
 * aus den ersten 100. `wahl.id`: genau diese eine — auch wenn sie nicht unter
 * den ersten 100 steht (ein Suchtreffer, den man öffnet oder dem man beitritt).
 */
async function ladeCommunities(client, nutzerId, wahl = {}) {
  if (!client) return null;
  const abfrage = (zaehlung) => {
    let q = client.from('communities').select(COMMUNITY_SPALTEN + zaehlung);
    const filter = Beitritt.suchFilter(['name', 'topic'], wahl.suche);
    if (wahl.id) q = q.eq('id', wahl.id);
    else if (filter) q = q.or(filter);
    return q.order('created_at', { ascending: true }).limit(wahl.id ? 1 : filter ? 30 : 100);
  };
  let { data, error } = await abfrage(', mitglieder_anzahl');
  if (error && Beitritt.fehltSchema(error)) ({ data, error } = await abfrage(', community_members(count)'));
  if (error) throw error;

  // Kasten 8.4: der PTT-Schalter (Schema 90). Fehlt die Spalte noch (42703),
  // einmal ohne. Gleiche Regel in app/lib/daten.ts (ladeCommunities).
  const mitgliedschaft = (spalten) => client.from('community_members').select(spalten).eq('user_id', nutzerId);
  let { data: meine, error: fehlerMeine } = await mitgliedschaft('community_id, is_muted, stumm_bis, ptt_benachrichtigung');
  if (fehlerMeine && fehlerMeine.code === '42703') ({ data: meine } = await mitgliedschaft('community_id, is_muted'));
  const pttAn = new Set((meine || []).filter((m) => m.ptt_benachrichtigung).map((m) => m.community_id));
  /*
   * Kasten 28/15: offene Beitrittsanfragen. Die Regel aus Schema 97 gibt
   * genau zwei Sorten heraus: meine eigenen und die an meine Communitys.
   * Ohne Schema 97 keine.
   */
  const { data: anfragen } = await client.from('community_beitrittsanfragen').select('community_id, user_id');
  const angefragt = new Set();
  const offeneAnfragen = new Map();
  for (const a of anfragen || []) {
    if (a.user_id === nutzerId) angefragt.add(a.community_id);
    else offeneAnfragen.set(a.community_id, (offeneAnfragen.get(a.community_id) || 0) + 1);
  }

  const beigetreten = new Set((meine || []).map((m) => m.community_id));
  // Stumm ist eine Eigenschaft der Mitgliedschaft, nicht der Community.
  const stumme = new Set((meine || []).filter((m) => ChatEinstellungen.stummAktiv(m.is_muted, m.stumm_bis)).map((m) => m.community_id));

  // Kasten 28/10.2 und 16 (Schema 99): Bild, Biografie/Link/privat der
  // Unterthemen. Fehlt 99, bleibt es leer (gemeinsam/erstellen.js).
  const zusatz = await Erstellen.zusatzLaden(client, (data || []).map((c) => c.id));

  return (data || []).map((c) => ({
    id: c.id,
    name: c.name,
    topic: c.topic || '',
    bio: c.bio || '',
    link: c.link || '',
    bild: zusatz.bild[c.id] || null,
    visibility: c.visibility,
    members: Number(c.mitglieder_basis || 0) + Number(c.mitglieder_anzahl ?? c.community_members?.[0]?.count ?? 0),
    // Eine selbst angelegte Community kann man nicht verlassen — sie stünde
    // sonst ohne Besitzer da.
    eigen: c.created_by === nutzerId,
    joined: beigetreten.has(c.id),
    angefragt: angefragt.has(c.id),
    offeneAnfragen: c.created_by === nutzerId ? offeneAnfragen.get(c.id) || 0 : 0,
    erstellerId: c.created_by === nutzerId ? 'me' : c.created_by || null,
    stumm: stumme.has(c.id),
    pttBenachrichtigung: pttAn.has(c.id),
    unread: 0,
    // Bei gleicher Position das ältere zuerst — dieselbe Reihenfolge, nach
    // der handleShareToCommunities „das erste“ Unterthema sucht (29.09.2026).
    channels: (c.community_channels || [])
      .sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.created_at).localeCompare(String(b.created_at)))
      .map((k) => ({ id: k.id, slug: k.slug, name: k.name, topics: k.topics || [], ...Erstellen.kanalFelder(zusatz, k.id, nutzerId) })),
  }));
}

async function ladeKanalNachrichten(client, nutzerId, kanalId) {
  if (!client) return null;
  /*
   * Die Anhang-Spalten kamen am 04.09.2026 dazu (Schema 25). Standort und
   * Kontakt werden ueber die SPALTE eingebettet (`places!place_id`), nicht
   * ueber den Namen des Fremdschluessels: `profiles` haengt an dieser Tabelle
   * zweimal (sender_id und contact_user_id), und ohne die Angabe kann
   * PostgREST den Weg nicht waehlen — die Abfrage schluege mit „more than one
   * relationship was found" fehl, und der Kanal saehe leer aus.
   */
  const spalten =
    'id, channel_id, sender_id, text, created_at,' +
    ' media_url, media_type, file_name, file_size,' +
    ' place_id, places!place_id(id, name, adresse, koordinaten, x, y),' +
    ' contact_user_id, profiles!contact_user_id(id, name, handle),' +
    // Der geteilte Beitrag (Schema 59) — dieselbe Einbettung wie NACHRICHT_SPALTEN.
    ' shared_post_id, posts!shared_post_id(id, user_id, kind, title, description, media_url, thumbnail_url,' +
    ' profiles!posts_user_id_fkey(name, handle))';
  // Spalten aus spaeteren Schemas: Bezug (91), Anrufeintrag (89), PTT-Sitzung
  // (90). Fehlt eine noch (42703), ohne genau diese Gruppe nochmal — sonst
  // saehe das Unterthema leer aus. Gleiche Regel in app/lib/daten.ts.
  let zusatz = ['reply_to', 'anruf_art, anruf_status, anruf_dauer', 'ptt_sitzung', 'selbstloeschung_am', 'edited_at', 'deleted_at', 'vom_ersteller'];
  const holen = () =>
    client
      .from('community_channel_messages')
      .select([spalten, ...zusatz].join(', '))
      .eq('channel_id', kanalId)
      // Die juengsten 500 (Kasten 27) — siehe ladeNachrichten.
      .order('created_at', { ascending: false })
      .limit(500);
  let { data, error } = await holen();
  while (error && Chatblase.fehltSpalte(error) && zusatz.length) {
    const fehlt = zusatz.filter((g) => !g.split(', ').some((sp) => Chatblase.fehltSpalte(error, sp)));
    // Nennt die Meldung keine bekannte Spalte, alle Zusaetze weglassen.
    zusatz = fehlt.length < zusatz.length ? fehlt : [];
    ({ data, error } = await holen());
  }
  if (error) throw error;

  // Kasten 4.2: Namen der Originalabsender fuer den Bezugskopf — gleiche
  // Rechnung wie in app/lib/daten.ts (gemeinsam/chatblase.js, kanalBezug).
  const alleZeilen = data || [];
  const bezugAbsender = [
    ...new Set(
      alleZeilen
        .filter((z) => z.reply_to)
        .map((z) => (alleZeilen.find((o) => o.id === z.reply_to) || {}).sender_id)
        .filter((id) => id && id !== nutzerId)
    ),
  ];
  const namen = {};
  if (bezugAbsender.length) {
    const { data: profile } = await inTeilen(bezugAbsender, (teil) => client.from('profiles').select('id, name').in('id', teil));
    for (const p of profile || []) namen[p.id] = p.name;
  }

  // Nachtrag 11.10. (7.5–7.7): wie in ladeNachrichten — Merker und Konten.
  const geteiltWeg = alleZeilen.length
    ? await Chatblase.geteiltWegLaden(client, 'community_channel_messages', 'channel_id', kanalId)
    : {};
  const geteiltKonten = await Chatblase.geteiltKonten(client, Chatblase.geteiltKontoIds(alleZeilen, geteiltWeg));

  // Dieselben Feldnamen wie in ladeNachrichten — die Blase im Kanal wird aus
  // denselben Bausteinen gebaut wie die im Chat.
  return ChatAbgleich.chronologisch(data || []).map((m) => ({
    id: m.id,
    from: m.sender_id === nutzerId ? 'me' : m.sender_id,
    text: m.text || '',
    media: m.media_type || undefined,
    mediaUrl: m.media_url || undefined,
    time: chatZeit(m.created_at),
    selbstloeschungAm: m.selbstloeschung_am ?? undefined,
    zeitpunkt: m.created_at,
    standort: m.places
      ? {
          id: m.places.id,
          name: m.places.name,
          adresse: m.places.adresse || '',
          koordinaten: m.places.koordinaten || '',
          x: Number(m.places.x ?? 50),
          y: Number(m.places.y ?? 50),
        }
      : undefined,
    kontakt: m.profiles
      ? { id: m.profiles.id, name: m.profiles.name, handle: m.profiles.handle }
      : undefined,
    // Die Karte eines in die Community geteilten Beitrags (Schema 59) —
    // gleiche Abbildung wie in ladeNachrichten.
    geteilt: m.deleted_at ? undefined : Chatblase.geteiltAus(m.shared_post_id, m.posts, geteiltWeg[m.id], geteiltKonten),
    datei: m.file_name ? { name: m.file_name, groesse: Number(m.file_size || 0) } : undefined,
    antwortAuf: Chatblase.kanalBezug(m, alleZeilen, nutzerId, namen),
    // Kasten 5: Anrufeintrag im Unterthema (Schema 89).
    anruf: m.anruf_art
      ? { art: m.anruf_art, status: m.anruf_status || 'gestartet', dauer: Number(m.anruf_dauer || 0) }
      : undefined,
    // Kasten 8.5: die eine Zeile „Push to Talk" je Sitzung (Schema 90).
    pttSitzung: m.ptt_sitzung ? true : undefined,
    // Schema 200: bearbeitet und zurückgenommen wie im Chat.
    bearbeitet: Boolean(m.edited_at),
    zurueckgenommen: Boolean(m.deleted_at),
    vomErsteller: m.vom_ersteller ? true : undefined,
  }));
}

// ============================================================================
// Suche: Hashtags, Sounds, Standorte
// ============================================================================

async function ladeHashtags(client) {
  if (!client) return [];
  const { data, error } = await client
    .from('hashtags_mit_anzahl')
    .select('tag, beitraege')
    .order('beitraege', { ascending: false });
  if (error) throw error;
  return (data || []).map((h) => ({ tag: h.tag, posts: Number(h.beitraege) }));
}

const SOUND_SPALTEN = 'id, title, artist, uses, dauer, lyrics, songwriter, cover_url, audio_url';
// Schema 63 (lyrics_zeiten) und 67 (Wellenform, Länge der Hörprobe, Herkunft des Covers).
const SOUND_SPALTEN_NEU = 'lyrics_zeiten, wellenform, hoerprobe_sek, cover_quelle, cover_link';

async function ladeSounds(client) {
  if (!client) return [];
  /*
   * Schema 63 bringt `lyrics_zeiten`, Schema 67 die Wellenform und die
   * Herkunft des Covers. Fehlt eine Spalte noch (42703), ohne sie
   * weiter - sonst waere die ganze Sound-Liste leer. Dieselbe Weiche in
   * app/lib/daten.ts.
   */
  let { data, error } = await client
    .from('sounds')
    .select(`${SOUND_SPALTEN}, ${SOUND_SPALTEN_NEU}`)
    .order('uses', { ascending: false });
  if (error && error.code === '42703') {
    ({ data, error } = await client.from('sounds').select(SOUND_SPALTEN).order('uses', { ascending: false }));
  }
  if (error) throw error;
  return (data || []).map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    uses: Number(s.uses || 0),
    dauer: s.dauer || '',
    // null heißt: instrumental. Die Seite sagt das dann auch, statt
    // "Instrumental" als Liedzeile auszugeben.
    lyrics: s.lyrics,
    // Schema 54: Songwriter, Songbild und Hoerprobe (Pfade auf dieser Website).
    songwriter: s.songwriter || '',
    cover: s.cover_url || '',
    audio: s.audio_url || '',
    // Schema 63: Sekunden je gesungener Zeile, sonst null.
    lyricsZeiten: Array.isArray(s.lyrics_zeiten) ? s.lyrics_zeiten.map(Number) : null,
    // Schema 67: Wellenform aus der Tondatei (web/tools/wellenform.py) und ihre Länge.
    wellenform: Array.isArray(s.wellenform) ? s.wellenform.map(Number) : null,
    hoerprobeSek: s.hoerprobe_sek ? Number(s.hoerprobe_sek) : null,
    // 'apple' = offizielles Songbild aus der iTunes-Suche (web/tools/cover-holen.mjs).
    coverQuelle: s.cover_quelle || '',
    coverLink: s.cover_link || '',
  }));
}

/**
 * Schema 67: wie oft jede Stelle eines Sounds in echten Beiträgen genutzt
 * wird ([{ ab, anzahl }], 5-Sekunden-Abschnitte). Leer, solange niemand den
 * Sound benutzt - oder das Schema fehlt; dann bleibt nur die Markierung weg.
 */
async function ladeSoundStellen(client, soundId) {
  if (!client || !soundId) return [];
  const { data, error } = await client.rpc('sound_stellen', { p_sound: soundId });
  if (error) return [];
  return (data || []).map((x) => ({ ab: Number(x.ab), anzahl: Number(x.anzahl) }));
}

async function ladeStandorte(client) {
  if (!client) return [];
  const { data, error } = await client
    .from('places')
    .select('id, name, ort, adresse, koordinaten, x, y, beitraege_basis');
  if (error) throw error;
  return (data || []).map((p) => ({
    id: p.id,
    name: p.name,
    ort: p.ort || '',
    adresse: p.adresse || '',
    koordinaten: p.koordinaten || '',
    x: Number(p.x),
    y: Number(p.y),
    posts: Number(p.beitraege_basis || 0),
  }));
}

// ============================================================================
// Mitteilungen
// ============================================================================

async function ladeBenachrichtigungen(client, nutzerId, bereich = null) {
  if (!client) return null;
  let abfrage = client
    .from('notifications')
    .select('id, actor_id, art, bereich, target_type, target_id, text, read_at, created_at')
    .eq('user_id', nutzerId)
    .order('created_at', { ascending: false })
    .limit(100);
  // Kasten RS 3: Rechtsmitteilungen (bereich 'system', Schema 102) stehen in
  // beiden Glocken — Eingangsbestätigung, Entscheidung, Begründung. Gleich in
  // der App (ProfilContext, mitteilungen).
  if (bereich) abfrage = abfrage.in('bereich', [bereich, 'system']);

  const { data, error } = await abfrage;
  if (error) throw error;

  return (data || []).map((b) => ({
    id: b.id,
    userId: b.actor_id,
    art: b.art,
    bereich: b.bereich,
    ziel: { art: b.target_type, id: b.target_id },
    text: b.text || '',
    zeit: zeitText(b.created_at),
    gelesen: Boolean(b.read_at),
  }));
}

// ============================================================================
// Startdaten
// ============================================================================

/**
 * Lädt alles, was die Oberfläche beim Start braucht.
 *
 * Gibt null zurück, wenn niemand angemeldet ist. Das ist kein Fehler, sondern
 * die Regel der Datenbank: ohne Anmeldung ist dort nichts sichtbar. Die
 * Oberfläche zeigt in dem Fall die Anmeldung, nicht etwa Beispieldaten.
 */
/**
 * "Kein Interesse" aus dem Drei-Punkte-Menue (Schema 55). Nur fuer den Feed:
 * Profil und Suche zeigen den Beitrag weiter. Gleiche Abfrage wie
 * ladeKeinInteresse in app/lib/daten.ts. Scheitert sie, bleibt der Feed
 * vollstaendig - ein Beitrag zu viel ist besser als kein Feed.
 */
async function ladeKeinInteresse(client, nutzerId) {
  const { data, error } = await client.from('kein_interesse').select('post_id').eq('user_id', nutzerId);
  if (error) {
    console.warn('[supabase] Kein-Interesse-Liste nicht verfuegbar:', error.message);
    return [];
  }
  return (data || []).map((z) => z.post_id);
}

/**
 * „Feed steuern" (Kasten 24, Schema 82): die eigenen Einträge für den Rang.
 * Gleiche Abfrage wie ladeLenkung in app/lib/lenkung.ts. Scheitert sie
 * (Schema fehlt, Netz weg), bleibt der Feed ungelenkt — der Stand davor.
 */
async function ladeLenkung(client, nutzerId) {
  const { data, error } = await client
    .from('feed_lenkung')
    .select('art, wert, anzeige, richtung')
    .eq('user_id', nutzerId);
  if (error) {
    console.warn('[supabase] Feed-Lenkung nicht verfuegbar:', error.message);
    return [];
  }
  return data || [];
}

function kurz(text, laenge = 60) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > laenge ? t.slice(0, laenge - 1) + '…' : t;
}

/**
 * Alles für die Seite „Feed steuern": Einträge und „Kein Interesse" samt
 * Beitragstext. Gegenstück: lenkungStand in app/lib/lenkung.ts.
 */
async function lenkungStand(client, nutzerId) {
  const [eintraege, kein] = await Promise.all([
    client
      .from('feed_lenkung')
      .select('id, art, wert, anzeige, richtung, created_at')
      .eq('user_id', nutzerId)
      .order('created_at', { ascending: false }),
    client
      .from('kein_interesse')
      .select('post_id, created_at, posts!post_id(id, kind, title, description, user_id)')
      .eq('user_id', nutzerId)
      .order('created_at', { ascending: false }),
  ]);
  if (eintraege.error) throw eintraege.error;
  if (kein.error) throw kein.error;
  return {
    eintraege: Lenkung.sortiert(eintraege.data || []),
    keinInteresse: (kein.data || []).map((z) => {
      const p = Array.isArray(z.posts) ? z.posts[0] : z.posts;
      return {
        postId: z.post_id,
        kind: (p && p.kind) || 'post',
        titel: kurz((p && (p.description || p.title)) || '') || 'Beitrag nicht mehr sichtbar',
        verfasser: p && p.user_id === nutzerId ? 'me' : (p && p.user_id) || '',
        wann: z.created_at,
      };
    }),
  };
}

/*
 * Kasten 28/7.8: meine eigenen Kontaktbilder (Schema 94) — nachsichtig.
 * Fehlt die Tabelle, gibt es keine, und überall bleibt das Profilbild.
 * Unterschrieben wird mit der ganzen Antwort (res.json in app.js).
 * Gegenstück: ladeKontaktBilder() in app/lib/daten.ts.
 */
async function ladeKontaktBilder(client, nutzerId) {
  try {
    const { data, error } = await client
      .from('kontakt_bilder')
      .select('kontakt_id, media_url')
      .eq('owner_id', nutzerId);
    if (error) return {};
    return Kontaktbild.ausZeilen(data || []);
  } catch {
    return {};
  }
}

async function bootstrapData(client, nutzerId, schluesselId = null) {
  if (!client || !nutzerId) return null;

  const [
    nutzer,
    kontakte,
    chats,
    communityChats,
    storys,
    beitraege,
    communities,
    benachrichtigungen,
    hashtags,
    sounds,
    standorte,
    folgen,
    blockiert,
    stumm,
    insights,
    insightStreaks,
    insightZiele,
    sichtbarkeit,
    keinInteresse,
    kontaktBilder,
  ] = await Promise.all([
    ladeNutzer(client, nutzerId),
    ladeKontakte(client, nutzerId),
    ladeChats(client, nutzerId, 'messenger', schluesselId),
    ladeChats(client, nutzerId, 'community', schluesselId),
    ladeStorys(client, nutzerId),
    ladeBeitraege(client, nutzerId, { limit: 200 }),
    ladeCommunities(client, nutzerId),
    ladeBenachrichtigungen(client, nutzerId),
    ladeHashtags(client),
    ladeSounds(client),
    ladeStandorte(client),
    ladeFolgeStand(client, nutzerId),
    ladeBlockiert(client, nutzerId),
    ladeStummgeschaltet(client, nutzerId),
    ladeInsights(client, nutzerId),
    ladeInsightStreaks(client, nutzerId),
    ladeInsightZiele(client, nutzerId),
    ladeSichtbarkeit(client, nutzerId),
    ladeKeinInteresse(client, nutzerId),
    ladeKontaktBilder(client, nutzerId),
  ]);

  /*
   * Kasten RS 3: Moderator? Entscheidet die Datenbank (ist_moderator, Schema
   * 102) — hier nur, ob die Website den Bereich „Moderation" zeigt. Fehlt die
   * Funktion noch, ist niemand Moderator. Ein Aufruf, kein Lesezugriff auf
   * die Tabelle `moderatoren`.
   */
  const istModerator = await client
    .rpc('ist_moderator')
    .then(({ data, error }) => !error && data === true)
    .catch(() => false);

  // Der selbst vergebene Kontaktname gilt überall, wo diese Person auftaucht —
  // Chatkopf, Listen, Profil. Gleiche Regel in app/lib/daten.ts (alleDaten).
  for (const k of kontakte || []) {
    const eintrag = nutzer[k.id];
    if (eintrag && k.name && eintrag.name !== k.name) eintrag.name = k.name;
  }

  // "Folge ich dieser Person?" für jede bekannte Person.
  const gefolgt = {};
  // Kasten 6.7 (E16-6): offene eigene Anfragen getrennt — Knopf „Angefragt".
  const angefragt = {};
  for (const id of Object.keys(nutzer)) {
    gefolgt[id] = id === 'me' ? false : Boolean(folgen?.gefolgt.has(id));
  }
  for (const id of folgen?.angefragt || []) angefragt[id] = true;
  // Offene Anfragen an mich — nachsichtig, das Laden fällt daran nicht um.
  const folgeanfragen = await ladeFolgeanfragen(client, nutzerId).catch((e) => {
    console.warn('Folgeanfragen nicht geladen:', e?.message || e);
    return [];
  });

  const eigenes = nutzer.me || {};

  return {
    users: nutzer,
    contacts: kontakte,
    chats: chats.filter((c) => !c.archiviert),
    archiviert: chats.filter((c) => c.archiviert),
    communityChats,
    stories: storys.messenger,
    storiesVideos: storys.videos,
    storiesVideosAlle: storys.videosAlle,
    posts: beitraege.filter((b) => b.kind === 'post'),
    videos: beitraege.filter((b) => b.kind === 'reel'),
    clips: beitraege.filter((b) => b.kind === 'clip'),
    communities,
    hashtags,
    sounds,
    places: standorte,
    gefolgt,
    angefragt,
    folgeanfragen,
    blockiert: Object.keys(blockiert || {}),
    // Kasten 6.4 (E16-6): je Person die Bereiche.
    blockiertIn: blockiert || {},
    stummgeschaltet: stumm,
    // "Kein Interesse" aus dem Drei-Punkte-Menue - fallen aus beiden Feeds.
    keinInteresse,
    // Kasten 28/7.8: nur meine, nur im Messenger gezeigt (gemeinsam/kontaktbild.js).
    kontaktBilder,
    /*
     * Insight Time und was dazugehört (Handbuch-Abgleich 01.09.2026).
     * Nicht zu verwechseln mit den „Insights" im Einstellungsmenü — das ist
     * Statistik zum eigenen Profil.
     */
    insights,
    insightStreaks,
    insightZiele,
    sichtbarkeit,
    privateProfile: Object.values(nutzer).filter((u) => u.privat).map((u) => u.id),
    ungelesen: {
      videos: benachrichtigungen.filter((b) => (b.bereich === 'videos' || b.bereich === 'system') && !b.gelesen).length,
      communities: benachrichtigungen.filter((b) => (b.bereich === 'communities' || b.bereich === 'system') && !b.gelesen).length,
    },
    istModerator,
    eigenesProfil: {
      bio: eigenes.bio || '',
      link: eigenes.link || '',
      // Kasten 1.3 (Schema 88).
      pronomen: eigenes.pronomen || '',
      links: eigenes.links || [],
      highlights: eigenes.highlights || [],
      playlists: eigenes.playlists || [],
      // Spendenaktion und laufender Livestream gehoeren dazu — ohne sie
      // zeigte das eigene Profil beides nie an, obwohl es in der Datenbank
      // stand.
      spende: eigenes.spende || null,
      live: eigenes.live || null,
    },
    currentUserId: nutzerId,
    quelle: 'supabase',
    timestamp: new Date().toISOString(),
  };
}


// ============================================================================
// Was das Handbuch verlangt — nachgetragen am 01.09.2026
//
// Die Gegenstücke in der App stehen in app/lib/daten.ts.
// ============================================================================

/**
 * Die eigenen Insight Times: Tage in Folge, je Person.
 *
 * `heuteGesendet` und `heuteEmpfangen` kommen mit, damit die Chatliste die
 * Zahl grau zeigen kann, solange der Tag noch nicht vollständig ist — sonst
 * sähe eine Kette, die gleich reißt, aus wie eine sichere.
 */
async function ladeInsightStreaks(client, nutzerId) {
  const { data, error } = await client
    .from('insight_streaks')
    .select('user_a, user_b, tage, letzter_tag, a_gesendet, b_gesendet')
    .or(`user_a.eq.${nutzerId},user_b.eq.${nutzerId}`);
  if (error) throw error;

  const heute = new Date().toISOString().slice(0, 10);
  const gestern = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const raus = {};

  for (const z of data || []) {
    const ichBinA = z.user_a === nutzerId;
    const partner = ichBinA ? z.user_b : z.user_a;
    const meins = ichBinA ? z.a_gesendet : z.b_gesendet;
    const seins = ichBinA ? z.b_gesendet : z.a_gesendet;

    // Liegt der letzte vollständige Tag vor gestern, ist die Kette gerissen —
    // auch wenn in der Zeile noch eine Zahl steht. Zurückgesetzt wird sie
    // erst beim nächsten Senden.
    const lebt = z.letzter_tag === heute || z.letzter_tag === gestern;

    raus[partner] = {
      userId: partner,
      tage: lebt ? z.tage || 0 : 0,
      heuteGesendet: meins === heute,
      heuteEmpfangen: seins === heute,
    };
  }
  return raus;
}

/** Die feste Empfängerliste für Insights. */
async function ladeInsightZiele(client, nutzerId) {
  const { data, error } = await client
    .from('insight_targets')
    .select('target_id')
    .eq('user_id', nutzerId);
  if (error) throw error;
  return (data || []).map((z) => z.target_id);
}

/**
 * Empfangene Insights, die noch offen sind.
 *
 * Abgelaufene und bei Einmalansicht schon geöffnete bleiben draußen — sie
 * wären nur eine Zeile, die beim Antippen nichts zeigt.
 */
async function ladeInsights(client, nutzerId) {
  const { data, error } = await client
    .from('insight_recipients')
    .select(
      'insight_id, gesehen_at,' +
      ' insights(id, sender_id, media_url, media_type, filter, dauer, einmal, gespeichert, ablauf_at, created_at)'
    )
    .eq('user_id', nutzerId)
    .limit(200);
  if (error) throw error;

  const jetzt = Date.now();
  return (data || [])
    .filter((z) => z.insights)
    .filter((z) => !z.insights.ablauf_at || new Date(z.insights.ablauf_at).getTime() > jetzt)
    .filter((z) => !(z.insights.einmal && z.gesehen_at))
    .map((z) => ({
      id: z.insights.id,
      senderId: z.insights.sender_id === nutzerId ? 'me' : z.insights.sender_id,
      mediaUrl: z.insights.media_url,
      mediaTyp: z.insights.media_type,
      filter: z.insights.filter || '',
      dauer: z.insights.dauer || 0,
      einmal: z.insights.einmal,
      gespeichert: z.insights.gespeichert,
      zeit: zeitText(z.insights.created_at),
      gesehen: Boolean(z.gesehen_at),
    }));
}

/** Umfragen zu Beiträgen, Storys oder Kanälen — mit Stimmen und eigener Wahl. */
async function ladeUmfragen(client, nutzerId, art, traegerIds) {
  // Lokale Entwürfe haben noch keine Datenbankkennung. Eine solche ID
  // würde die UUID-Abfrage auch für alle bereits gespeicherten Beiträge abbrechen.
  const datenbankIds = [...new Set((traegerIds || []).filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ))];
  if (!datenbankIds.length) return {};

  const { data, error } = await inTeilen(datenbankIds, (teil) => client
    .from('polls')
    /*
     * "!poll_id" ist noetig, nicht Zierde. poll_votes zeigt auf polls UND auf
     * poll_options; PostgREST liest daraus einen zweiten, indirekten Weg
     * zwischen den beiden Tabellen und weigert sich dann mit "more than one
     * relationship was found". Der Hinweis nennt die Spalte, ueber die
     * verbunden werden soll — die Spalte und nicht den Namen des Fremd-
     * schluessels, denn ein umbenannter Constraint waere hier ein stiller
     * Ausfall aller Umfragen.
     */
    .select('id, traeger_id, frage, mehrfach, ende_at, poll_options!poll_id(id, text, position)')
    .eq('traeger_art', art)
    .in('traeger_id', teil));
  if (error) throw error;

  const umfragen = data || [];
  if (!umfragen.length) return {};

  const { data: stimmen } = await inTeilen(umfragen.map((u) => u.id), (teil) => client
    .from('poll_votes')
    .select('poll_id, option_id, user_id')
    .in('poll_id', teil), ['poll_id', 'option_id', 'user_id']);

  const proOption = new Map();
  const eigene = new Set();
  for (const st of stimmen || []) {
    proOption.set(st.option_id, (proOption.get(st.option_id) || 0) + 1);
    if (st.user_id === nutzerId) eigene.add(st.option_id);
  }

  const raus = {};
  for (const u of umfragen) {
    const antworten = (u.poll_options || [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((o) => ({
        id: o.id,
        text: o.text,
        stimmen: proOption.get(o.id) || 0,
        gewaehlt: eigene.has(o.id),
      }));

    raus[u.traeger_id] = {
      id: u.id,
      frage: u.frage,
      mehrfach: u.mehrfach,
      endeAt: u.ende_at,
      beendet: Boolean(u.ende_at && new Date(u.ende_at) < new Date()),
      antworten,
      gesamt: antworten.reduce((sum, a) => sum + a.stimmen, 0),
    };
  }
  return raus;
}

/**
 * Die eigenen Sichtbarkeitsstufen samt Ausnahmelisten.
 *
 * Fehlt ein Bereich, gilt „alle" — so verhalten sich Bestandskonten wie
 * vorher, statt nach dem Einspielen plötzlich alles zu verbergen.
 */
async function ladeSichtbarkeit(client, nutzerId) {
  const SichtbarkeitRegeln = require('../../gemeinsam/sichtbarkeit');
  const [{ data: stufen }, { data: ausnahmen }] = await Promise.all([
    client.from('visibility_settings').select('bereich, stufe').eq('user_id', nutzerId),
    // E16-6 (Schema 148): jede Ausnahme gehört zu einer Liste.
    client.from('visibility_exceptions').select('bereich, liste, target_id').eq('user_id', nutzerId),
  ]);

  const raus = {};
  const leer = (bereich) => ({ stufe: SichtbarkeitRegeln.standardStufe(bereich), ausnahmen: [], erlaubt: [], gesperrt: [] });
  for (const st of stufen || []) raus[st.bereich] = { ...leer(st.bereich), stufe: st.stufe };
  for (const a of ausnahmen || []) {
    if (!raus[a.bereich]) raus[a.bereich] = leer(a.bereich);
    (a.liste === 'erlaubt' ? raus[a.bereich].erlaubt : raus[a.bereich].gesperrt).push(a.target_id);
  }
  for (const b of Object.keys(raus)) {
    const liste = SichtbarkeitRegeln.listeFuer(raus[b].stufe);
    raus[b].ausnahmen = liste === 'erlaubt' ? raus[b].erlaubt : liste === 'gesperrt' ? raus[b].gesperrt : [];
  }
  for (const b of ['story', 'profilbild_messenger', 'info_messenger', 'profilbild_profil', 'info_profil', 'nutzerstatus']) {
    if (!raus[b]) raus[b] = leer(b);
  }
  return raus;
}

/** Der eigene Bann-Verlauf — mit Grund, wie das Handbuch es verlangt. */
async function ladeBanne(client, nutzerId) {
  const { data, error } = await client
    .from('profile_bans')
    .select('id, bereich, grund, ausloeser, von_at, bis_at, aufgehoben')
    .eq('user_id', nutzerId)
    .order('von_at', { ascending: false });
  if (error) throw error;

  const jetzt = Date.now();
  return (data || []).map((b) => ({
    id: b.id,
    bereich: b.bereich,
    grund: b.grund,
    ausloeser: b.ausloeser || '',
    von: zeitText(b.von_at),
    bis: b.bis_at ? zeitText(b.bis_at) : null,
    laeuft: !b.aufgehoben && (!b.bis_at || new Date(b.bis_at).getTime() > jetzt),
  }));
}

/** Die Live-Kommentarspalte zu einem Stream. */
async function ladeStreamKommentare(client, postId) {
  /*
   * Nachtrag 4.3c (11.10.2026): `reply_to` (Schema 92) — Antwort mit Zitat.
   * Fehlt die Spalte noch, einmal ohne. Gleich in app/lib/daten.ts.
   */
  const abfrage = (spalten) =>
    client
      .from('stream_comments')
      .select(spalten)
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(200);
  let { data, error } = await abfrage('id, user_id, text, created_at, reply_to, profiles!user_id(id, name)');
  if (error && Kommentar.fehltSpalte(error)) {
    ({ data, error } = await abfrage('id, user_id, text, created_at, profiles!user_id(id, name)'));
  }
  if (error) throw error;

  return Kommentar.liveBezuege(
    (data || []).map((k) => ({
      id: k.id,
      userId: k.user_id,
      name: k.profiles?.name || '',
      text: k.text,
      zeit: chatZeit(k.created_at),
      antwortAufId: k.reply_to || null,
    }))
  );
}

/**
 * Kasten 8.6: die Wortmeldungen EINER Sitzung (Schema 90, sitzung_id), in
 * Sprechreihenfolge — wer, wann, was. Gleiche Abfrage in app/lib/daten.ts
 * (ladePttSitzung). Leseregel: Mitglied + sichtbar_fuer('ptt').
 */
async function ladePttSitzung(client, sitzungId) {
  const { data, error } = await client
    .from('ptt_messages')
    .select('id, sender_id, audio_url, dauer, created_at, profiles(id, name)')
    .eq('sitzung_id', sitzungId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data || []).map((p) => ({
    id: p.id,
    userId: p.sender_id,
    name: p.profiles?.name || '',
    audioUrl: p.audio_url,
    dauer: Number(p.dauer || 0),
    zeitpunkt: p.created_at,
  }));
}

/** Push-to-Talk-Nachrichten einer Community, neueste zuerst. */
async function ladePtt(client, communityId) {
  const { data, error } = await client
    .from('ptt_messages')
    .select('id, sender_id, audio_url, dauer, created_at, channel_id, profiles(id, name)')
    .eq('community_id', communityId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;

  return (data || []).map((p) => ({
    id: p.id,
    userId: p.sender_id,
    name: p.profiles?.name || '',
    audioUrl: p.audio_url,
    dauer: p.dauer || 0,
    kanalId: p.channel_id,
    zeit: chatZeit(p.created_at),
  }));
}

/** Standortanfragen in einem Chat. */
async function ladeStandortanfragen(client, chatId) {
  const { data, error } = await client
    .from('location_requests')
    .select('id, sender_id, ziel_id, zustand, bis_at, created_at')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;

  return (data || []).map((a) => ({
    id: a.id,
    senderId: a.sender_id,
    zielId: a.ziel_id,
    zustand: a.zustand,
    bis: a.bis_at,
    zeit: chatZeit(a.created_at),
  }));
}

module.exports = {
  profilZuNutzer,
  zeitText,
  chatZeit,
  ladeNutzer,
  ladeProfil,
  ladeKontakte,
  ladeFolgen,
  ladeFolgeStand,
  ladeFolgeanfragen,
  ladeFolgeListe,
  ladePersonenKurz,
  ladeStatistik,
  ladeEinstellungen,
  ladeBlockiert,
  ladeStummgeschaltet,
  anfrageZustand,
  messengerAnfrageZustand,
  ladeChats,
  ladeNachrichten,
  // Kasten 27
  ladeChatStand,
  ladeChatlistenStand,
  ladeStorys,
  ladeBeitraege,
  ladeKommentare,
  kommentarOrt,
  ladeCommunities,
  ladeKanalNachrichten,
  ladeHashtags,
  ladeSounds,
  ladeSoundStellen,
  ladeStandorte,
  ladeBenachrichtigungen,
  bootstrapData,
  // Kasten 24 „Feed steuern"
  ladeLenkung,
  lenkungStand,

  // Handbuch-Abgleich 01.09.2026
  ladeInsights,
  ladeInsightStreaks,
  ladeInsightZiele,
  ladeUmfragen,
  ladeSichtbarkeit,
  ladeBanne,
  ladeStreamKommentare,
  ladePtt,
  ladePttSitzung,
  ladeStandortanfragen,
};
