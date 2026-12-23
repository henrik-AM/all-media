/**
 * All Media — Schreibzugriffe auf Supabase
 *
 * Jeder Handler bekommt als erstes den Client des angemeldeten Nutzers und
 * dessen ID. Ohne Anmeldung gibt es keinen Client; dann liefert der Handler
 * null und der Aufrufer in app.js bleibt bei den Beispieldaten.
 *
 * Rückgabe:
 *   null                        — nicht angemeldet, nichts versucht
 *   { ok: true, ... }           — hat geklappt
 *   { ok: false, fehler: '…' }  — hat nicht geklappt, mit Grund
 *
 * Die Tabellen- und Spaltennamen folgen SUPABASE_SCHEMA.sql und
 * SUPABASE_SCHEMA_2.sql. Es gibt bewusst keine Tabellen „videos" und „likes":
 * Videos sind Beiträge mit kind = 'reel'/'clip', Likes stehen in post_likes.
 */

const { PROFIL_RUECKGABE_SPALTEN } = require('../../gemeinsam/spalten');
const Profilfelder = require('../../gemeinsam/profilfelder');
// Kästen 28/9 und 15: Beitrittsanfragen, Mitgliederliste, Suche (Schema 97).
const Beitritt = require('../../gemeinsam/beitritt');
const Beitragschema = require('../../gemeinsam/beitragschema');
// Kasten 28/15.4: Befreunden unter Communitys (Schema 98).
const Freundschaft = require('../../gemeinsam/freundschaft');
// Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je Bereich.
const BlockRegel = require('../../gemeinsam/blockieren');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const Folgen = require('../../gemeinsam/folgen');
// Kästen 28/10.2 und 16: Community und Unterthema erstellen, Einladung (Schema 99).
const Erstellen = require('../../gemeinsam/erstellen');
const Telefon = require('../../gemeinsam/telefon');
// Kasten 4 (28.09.): Antworten im Unterthema, solange Schema XX fehlt.
const Chatblase = require('../../gemeinsam/chatblase');
const Kommentar = require('../../gemeinsam/kommentar');
// Wer im Teilen-Blatt steht und warum an jemanden nichts geht — mit der App.
const Teilen = require('../../gemeinsam/teilen');
// Spendencode und Gründe (Kasten 13) — dieselbe Regel wie App und Datenbank.
const Zahlung = require('../../gemeinsam/zahlung');
// Kasten RS 3: Melden und Moderation (Schema 102) — dieselben Regeln wie die App.
const Meldung = require('../../gemeinsam/meldung');
// Die Senderegel der Verschluesselung (AR-05) — dieselbe wie in App und Browser.
const Krypto = require('../../gemeinsam/krypto');
const { schluesselHolen } = require('../../gemeinsam/kryptodaten');

// Ein Umschalter (Like, Gespeichert, Repost …): Zeile da → weg, sonst → hin.
async function umschalten(client, tabelle, schluessel, gesetzt) {
  let abfrage = client.from(tabelle).select('*', { count: 'exact', head: true });
  for (const [spalte, wert] of Object.entries(schluessel)) abfrage = abfrage.eq(spalte, wert);

  const { count, error: fehlerLesen } = await abfrage;
  if (fehlerLesen) throw fehlerLesen;

  const vorhanden = count > 0;
  if (gesetzt === vorhanden) return vorhanden;
  if (vorhanden) {
    /*
     * `count: 'exact'` ist hier keine Zierde.
     *
     * Verbietet eine Regel der Datenbank das Loeschen, kommt kein Fehler
     * zurueck — PostgREST loescht null Zeilen und meldet Erfolg. Ohne diese
     * Zahl gaebe `umschalten` dann `false` zurueck, das Herz wuerde grau, und
     * das Like bliebe stehen. Gleiches Vorgehen wie in app/lib/aktionen.ts.
     */
    let loeschen = client.from(tabelle).delete({ count: 'exact' });
    for (const [spalte, wert] of Object.entries(schluessel)) loeschen = loeschen.eq(spalte, wert);
    const { error, count: geloescht } = await loeschen;
    if (error) throw error;
    if (!geloescht && gesetzt === false) {
      const erneut = await abfrage;
      if (erneut.error) throw erneut.error;
      if (erneut.count === 0) return false;
    }
    if (!geloescht) {
      // Ohne Tabellennamen — der Satz geht an den Browser (Paket 8).
      console.error(`Zeile in ${tabelle} liess sich nicht entfernen`);
      throw new Error('Das ließ sich gerade nicht entfernen. Bitte versuch es noch einmal.');
    }
    return false;
  }

  const { error } = await client.from(tabelle).insert(schluessel);
  // 23505 = Zeile gab es schon (zwei Klicks gleichzeitig). Kein Fehlerfall.
  if (error && error.code !== '23505') throw error;
  return true;
}

// Nimmt jedem Handler das immer gleiche try/catch ab.
function handler(name, fn) {
  return async (client, ...rest) => {
    if (!client) return null;
    try {
      return await fn(client, ...rest);
    } catch (fehler) {
      console.error(`${name} fehlgeschlagen:`, fehler.message);
      return { ok: false, fehler: fuerMenschen(fehler) };
    }
  };
}

/*
 * Was von einem Datenbankfehler an den Browser geht (Paket 8, OWASP A10-001;
 * Sicherheitsprüfung 17.10.2026 Fund 14).
 *
 * Bis dahin ging jede Meldung von Postgres/PostgREST unverändert hinaus:
 * „new row violates row-level security policy for table …", „column … does
 * not exist", Namen von Regeln und Constraints — ein Lageplan der Datenbank
 * für jeden, der absichtlich falsche Eingaben schickt. Durch dürfen nur die
 * Sätze, die wir selbst für Menschen geschrieben haben: eigene
 * `throw new Error(…)` hier im Server und `raise exception '…'` aus unseren
 * Funktionen — die tragen teils eigene Codes (42501 in Schema 117, 54000 an
 * der Bremse). Darum entscheidet nicht der Code allein, sondern ob der Text
 * nach Postgres-Innenleben aussieht. Im Serverprotokoll steht er weiter.
 */
const INTERNER_TEXT =
  /["`]|\b(relation|column|constraint|violates|row-level security|policy|permission denied|syntax error|duplicate key|null value|invalid input|does not exist|schema cache|could not|operator|function|PGRST|JWT|timeout|canceling statement|deadlock|lock|serializ|transaction|statement|tuple|index|trigger|cache lookup|out of memory|connection|server closed|internal)\b/i;

function fuerMenschen(fehler) {
  const text = String((fehler && fehler.message) || '').trim();
  const code = fehler && fehler.code;
  if (text && !INTERNER_TEXT.test(text) && text.length <= 300) return text;
  if (code === '42501') return 'Das ist nicht erlaubt.';
  return 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
}

// ---------------------------------------------------------------- Profil --

const handleUpdateProfile = handler('Profil ändern', async (client, nutzerId, aenderungen) => {
  // Kasten 1.3 (Schema 88): pronomen und links dazu.
  const erlaubt = ['name', 'handle', 'bio', 'link', 'status', 'initials', 'color', 'phone', 'privat', 'pronomen', 'links'];
  const daten = {};
  for (const feld of erlaubt) {
    if (aenderungen[feld] !== undefined) daten[feld] = aenderungen[feld];
  }
  if (Object.keys(daten).length === 0) return { ok: false, fehler: 'Nichts zu ändern' };

  daten.updated_at = new Date().toISOString();

  // Warum hier keine blanke `.select()` steht, erklaert die gemeinsame Datei.
  const { data, error } = await client
    .from('profiles')
    .update(daten)
    .eq('id', nutzerId)
    .select(PROFIL_RUECKGABE_SPALTEN)
    .single();
  if (error) {
    // Spalte fehlt bzw. ist nicht freigegeben: Schema 88 noch nicht eingespielt.
    if (('pronomen' in daten || 'links' in daten) && ['42703', 'PGRST204', '42501'].includes(error.code)) {
      return { ok: false, fehler: Profilfelder.TEXTE.nochNichtDa };
    }
    throw error;
  }
  // E16-6 (Schema 151): about/bio kommen über profil_texte() (eigene sind immer lesbar).
  const { data: texte } = await client.rpc('profil_texte', { p_ids: [nutzerId] });
  const t = Array.isArray(texte) ? texte[0] : null;
  return { ok: true, profil: { ...data, about: t?.about ?? '', bio: t?.bio ?? '' } };
});

// -------------------------------------------------------------- Kontakte --

/**
 * Folgen ist nicht dasselbe wie ein Kontakt.
 *
 * Vorher schrieb dieser Handler in `contacts` — wer jemandem folgte, landete
 * dadurch in dessen Kontaktliste, und wer entfolgte, flog aus den Kontakten
 * heraus. Ein Kontakt ist aber jemand aus dem Telefonbuch; folgen kann man
 * auch einer Person, die man nie getroffen hat. Seit SUPABASE_SCHEMA_5.sql
 * gibt es dafür `follows`.
 */
/*
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): seit Schema 150 wird ein
 * INSERT auf ein privates Profil zur Anfrage (`angenommen = false`, Auslöser
 * folgen_vorgaben). Ob gefolgt oder angefragt, wird nach dem Schreiben aus der
 * Datenbank zurückgelesen. `zustand`: 'folgen' | 'angefragt' | 'gefolgt';
 * `folgt` nur bei angenommen. Gleicher Weg in app/lib/aktionen.ts (folgen).
 */
const handleFollowUser = handler('Folgen', async (client, nutzerId, zielId, nurEntfolgen = false) => {
  if (zielId === nutzerId) return { ok: false, fehler: 'Sich selbst folgen geht nicht' };
  const zeileLesen = () =>
    client.from('follows').select('angenommen').eq('follower_id', nutzerId).eq('followee_id', zielId).maybeSingle();

  const { data: vorhanden, error: fehlerLesen } = await zeileLesen();
  if (fehlerLesen) throw fehlerLesen;
  const vorher = Folgen.ausZeile(vorhanden);
  if (nurEntfolgen && !vorhanden?.angenommen) return { ok: true, folgt: false, zustand: vorher, vorher };

  if (vorhanden) {
    // Entfolgen oder Anfrage zurückziehen — mit Zählung, ein verbotenes
    // DELETE meldet unter RLS sonst Erfolg.
    const { error, count } = await client
      .from('follows')
      .delete({ count: 'exact' })
      .eq('follower_id', nutzerId)
      .eq('followee_id', zielId);
    if (error) throw error;
    if (!count) throw new Error('Das ließ sich gerade nicht entfernen. Bitte versuch es noch einmal.');
    return { ok: true, folgt: false, zustand: 'folgen', vorher };
  }

  const { data, error } = await client
    .from('follows')
    .insert({ follower_id: nutzerId, followee_id: zielId })
    .select('angenommen')
    .maybeSingle();
  // 23505 = Zeile gab es schon (zwei Klicks gleichzeitig). Kein Fehlerfall.
  if (error && error.code !== '23505') throw error;
  let zustand = data ? Folgen.ausZeile(data) : null;
  if (!zustand) {
    const { data: danach, error: fehlerDanach } = await zeileLesen();
    if (fehlerDanach) throw fehlerDanach;
    zustand = Folgen.ausZeile(danach);
  }
  return { ok: true, folgt: zustand === 'gefolgt', zustand, vorher };
});

/** Kasten 6.7 (E16-6): Folgeanfrage an mich annehmen (folgeanfrage_annehmen, Schema 150). */
const handleFolgeanfrageAnnehmen = handler('Folgeanfrage annehmen', async (client, nutzerId, vonId) => {
  const { data, error } = await client.rpc('folgeanfrage_annehmen', { p_von: vonId });
  if (error) {
    if (Folgen.fehltSchema(error)) return { ok: false, fehler: 'Folgeanfragen gehen erst nach dem Datenbank-Update.' };
    throw error;
  }
  if (data !== true) return { ok: false, fehler: 'Diese Folgeanfrage gibt es nicht mehr' };
  return { ok: true };
});

/**
 * Kasten 6.7 (E16-6): Folgeanfrage ablehnen — die gefolgte Person löscht die
 * Zeile (Regel „Follower entfernen", Schema 150). Null Zeilen = Fehler.
 */
const handleFolgeanfrageAblehnen = handler('Folgeanfrage ablehnen', async (client, nutzerId, vonId) => {
  const { error, count } = await client
    .from('follows')
    .delete({ count: 'exact' })
    .eq('follower_id', vonId)
    .eq('followee_id', nutzerId)
    .eq('angenommen', false);
  if (error) throw error;
  if (!count) return { ok: false, fehler: 'Diese Folgeanfrage gibt es nicht mehr' };
  return { ok: true };
});

const handleAcceptContactRequest = handler(
  'Kontaktanfrage annehmen',
  async (client, nutzerId, anfrageId) => {
    const { error } = await client
      .from('contacts')
      .update({ status: 'friend' })
      .eq('id', anfrageId)
      .eq('user_id', nutzerId);
    if (error) throw error;
    return { ok: true };
  }
);

// ----------------------------------------------------------------- Chats --

/**
 * Archiviert, stumm, gelesen und Favorit hängen an chat_members — also pro
 * Mitglied. Sonst würde Annas Archivieren auch Bobs Liste verändern.
 */
/*
 * Eine Einstellung am Chat setzen — oder umschalten, wenn kein Wert kommt.
 *
 * `wert` stand hier auf `true` als Vorgabe. Damit war jeder Umschalter eine
 * Einbahnstraße: sperren ging, entsperren nicht; stummschalten ging,
 * lautstellen nicht. Der Kommentar unten beschrieb das Umschalten seit jeher
 * richtig — die Vorgabe kam nie dort an.
 */
const handleChatAction = handler(
  'Chat-Einstellung',
  async (client, nutzerId, chatId, was, wert) => {
    const spalten = {
      archiv: 'is_archived',
      archived: 'is_archived',
      stumm: 'is_muted',
      muted: 'is_muted',
      gelesen: 'is_read',
      read: 'is_read',
      favorit: 'is_favorite',
      sperren: 'is_locked',
      mitteilungen: 'notifications_off',
    };
    const spalte = spalten[was];
    if (!spalte) return { ok: false, fehler: `Unbekannte Einstellung: ${was}` };

    // Ohne ausdrücklichen Wert wird umgeschaltet. Das ist der Normalfall: die
    // Oberfläche weiß den alten Zustand nicht sicher, wenn zwei Geräte
    // gleichzeitig offen sind.
    let neu = wert;
    if (wert === undefined || wert === null) {
      const { data } = await client
        .from('chat_members')
        .select(spalte)
        .eq('chat_id', chatId)
        .eq('user_id', nutzerId)
        .maybeSingle();
      neu = !data?.[spalte];
    }

    const daten = { [spalte]: neu };
    if (spalte === 'is_read' && neu) daten.last_read_at = new Date().toISOString();

    const { error } = await client
      .from('chat_members')
      .update(daten)
      .eq('chat_id', chatId)
      .eq('user_id', nutzerId);
    if (error) throw error;
    return { ok: true, [spalte]: neu, wert: neu };
  }
);

/**
 * Chat verlassen.
 *
 * Gelöscht wird die eigene Mitgliedschaft, nicht der Chat. Der Chat selbst
 * gehört auch der anderen Person — ihn zu entfernen würde ihr den Verlauf
 * unter den Füßen wegziehen. Bleibt niemand übrig, räumt die Datenbank ihn
 * über die Fremdschlüssel selbst ab.
 */
const handleLeaveChat = handler('Chat löschen', async (client, nutzerId, chatId) => {
  const { error } = await client
    .from('chat_members')
    .delete()
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId);
  if (error) throw error;

  const { count } = await client
    .from('chat_members')
    .select('*', { count: 'exact', head: true })
    .eq('chat_id', chatId);

  /*
   * Nachsehen, ob wirklich etwas weg ist.
   *
   * Ein DELETE, das die Regeln der Datenbank nicht zulassen, wird nicht
   * abgewiesen: es loescht null Zeilen und meldet Erfolg. Fuer chat_members
   * gab es bis zum 01.09.2026 gar keine Regel zum Loeschen — hier stand
   * seither { ok: true } fuer einen Chat, der geblieben ist. Behoben in
   * SUPABASE_SCHEMA_9_loeschen.sql; die Kontrolle bleibt.
   */
  const { count: meine } = await client
    .from('chat_members')
    .select('*', { count: 'exact', head: true })
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId);
  if (meine > 0) {
    return { ok: false, fehler: 'Der Chat liess sich nicht verlassen — die Datenbank hat es abgelehnt' };
  }

  if (!count) await client.from('chats').delete().eq('id', chatId);

  return { ok: true };
});

/**
 * Chat leeren: die Unterhaltung bleibt, der Verlauf ist für mich weg.
 *
 * Zwei Schritte, und beide sind nötig:
 *
 *   1. Die eigenen Nachrichten werden wirklich gelöscht. Sie gehören mir.
 *   2. Für alles andere wird ein Strich gezogen — `geleert_bis`. Was davor
 *      liegt, blende ich aus.
 *
 * Fremde Zeilen zu löschen steht niemandem zu, und die Regeln der Datenbank
 * lassen es auch nicht zu. Bis zum 01.09.2026 blieb es deshalb beim ersten
 * Schritt: der Chat war danach nicht leer, sondern einseitig ausgedünnt —
 * die Nachrichten des Gegenübers standen weiter da.
 */
const handleClearChat = handler('Chat leeren', async (client, nutzerId, chatId) => {
  const { error } = await client
    .from('messages')
    .delete()
    .eq('chat_id', chatId)
    .eq('sender_id', nutzerId);
  if (error) throw error;

  const { error: fehlerStrich } = await client
    .from('chat_members')
    .update({ geleert_bis: new Date().toISOString() })
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId);
  if (fehlerStrich) throw fehlerStrich;

  return { ok: true };
});

/** Eine Nachricht mit einem Stern markieren. Der Stern gehört nur mir. */
const handleStarMessage = handler('Nachricht markieren', async (client, nutzerId, nachrichtId) => {
  const gesetzt = await umschalten(client, 'message_stars', {
    message_id: nachrichtId,
    user_id: nutzerId,
  });
  return { ok: true, stern: gesetzt };
});

/** Gruppe anlegen und alle Mitglieder eintragen. */
const handleCreateGroup = handler(
  'Gruppe anlegen',
  async (client, nutzerId, name, mitglieder = [], bereich = 'messenger') => {
    const { data, error } = await client
      .from('chats')
      .insert({ name, is_group: true, bereich, created_by: nutzerId })
      .select()
      .single();
    if (error) throw error;

    const alle = [...new Set([nutzerId, ...mitglieder])];
    const { error: fehlerM } = await client
      .from('chat_members')
      .insert(alle.map((id) => ({ chat_id: data.id, user_id: id })));
    if (fehlerM) throw fehlerM;

    return { ok: true, chat: data, mitglieder: alle.length };
  }
);

/**
 * Den Chat mit einer Person finden — oder ihn anlegen.
 *
 * Zwei Personen sollen genau einen gemeinsamen Zweierchat haben. Ohne diese
 * Prüfung entstünde bei jedem Teilen ein neuer, und der Verlauf zerfiele in
 * Bruchstücke.
 */
/**
 * Darf ich dieser Person schreiben? — Sichtbarkeitsbereich `dm`.
 *
 * Gegenstück zu darfAngeschriebenWerden() in app/lib/aktionen.ts. Im Zweifel
 * nein: ein Eingabefeld, das bei einer Störung aufgeht, führt genau in die
 * Nachricht, die die Datenbank danach abweist.
 */
async function darfAngeschriebenWerden(client, zielId, nutzerId) {
  if (!zielId || zielId === nutzerId) return true;
  const { data, error } = await client.rpc('darf_angeschrieben_werden', {
    inhaber: zielId,
    wer: nutzerId,
  });
  if (error) return false;
  return data === true;
}

/** Darf es zwischen den beiden einen Messenger-Chat geben? (Schema 57) */
async function messengerErlaubt(client, nutzerId, zielId) {
  const { data, error } = await client.rpc('messenger_erlaubt', { ich: nutzerId, ziel: zielId });
  if (error) throw error;
  return data === true;
}

/*
 * Codex-Prüfung 10.11.2026: zweimal schnell „Chat mit …“ angetippt startete
 * zwei Anlagen, beide fanden noch keinen Chat — zwei Chats für dasselbe
 * Paar, getrennte Verläufe. Laufende Ermittlungen je Paar und Bereich werden
 * zusammengeführt: der zweite Aufruf bekommt dieselbe Antwort wie der erste.
 * Gleicher Schutz in app/lib/aktionen.ts (chatMit). Gleichzeitiges Anlegen
 * von zwei Geräten oder Servern fängt die Datenbank ab (Schema 126).
 */
const chatMitLaeuft = new Map();

function chatMit(client, nutzerId, zielId, bereich = 'messenger') {
  const schluessel = `${nutzerId}|${zielId}|${bereich}`;
  const laufend = chatMitLaeuft.get(schluessel);
  if (laufend) return laufend;
  const lauf = chatMitErmitteln(client, nutzerId, zielId, bereich).finally(() => chatMitLaeuft.delete(schluessel));
  chatMitLaeuft.set(schluessel, lauf);
  return lauf;
}

async function chatMitErmitteln(client, nutzerId, zielId, bereich) {
  /*
   * Fremde lernt man unter Communitys kennen (Feedback 21.09., Kasten 3).
   * Ein Teilen aus Videos an jemanden, der kein Kontakt ist, legte bis zum
   * 24.09.2026 einen Messenger-Chat an — und stand damit in einer fremden
   * Messenger-Liste. Schema 57 weist das jetzt ab; hier landet es gleich am
   * richtigen Ort. Gleiche Regel in app/lib/aktionen.ts (chatMit).
   */
  if (bereich === 'messenger' && !(await messengerErlaubt(client, nutzerId, zielId))) {
    bereich = 'community';
  }

  const { data: meine, error } = await client
    .from('chat_members')
    .select('chat_id, chats(id, is_group, bereich)')
    .eq('user_id', nutzerId);
  if (error) throw error;

  const zweier = (meine || []).filter((m) => m.chats && !m.chats.is_group && (m.chats.bereich || 'messenger') === bereich);
  if (zweier.length > 0) {
    const { data: andere } = await client
      .from('chat_members')
      .select('chat_id, user_id')
      .in('chat_id', zweier.map((z) => z.chat_id))
      .eq('user_id', zielId);
    if (andere && andere.length > 0) return andere[0].chat_id;
  }

  /*
   * "Nachrichten senden deaktivieren" — Sichtbarkeitsbereich `dm`.
   *
   * Vor dem Anlegen fragen, nicht danach: die Regel aus Schema 22 weist das
   * zweite Mitglied ohnehin ab, aber erst, wenn die Chatzeile schon steht.
   * Gleiche Stelle, gleicher Wortlaut in app/lib/aktionen.ts (chatMit).
   */
  if (!(await darfAngeschriebenWerden(client, zielId, nutzerId))) {
    throw new Error('Diese Person empfängt keine Nachrichten.');
  }

  const { data: person } = await client.from('profiles').select('name').eq('id', zielId).maybeSingle();
  /*
   * Schema 126: Suchen und Anlegen in EINER Transaktion mit Schloss je Paar
   * und Bereich. Tippen zwei Geräte gleichzeitig, wartet der zweite Aufruf
   * und bekommt den Chat des ersten. Scheitert das Eintragen der Mitglieder,
   * verschwindet auch die Chatzeile — kein halber Chat mehr zum Wegräumen.
   * Gleicher Aufruf in app/lib/aktionen.ts (chatMit).
   */
  const { data: chatId, error: fehlerNeu } = await client.rpc('zweierchat_anlegen', {
    p_ziel: zielId,
    p_bereich: bereich,
    p_name: person?.name || 'Chat',
  });
  if (fehlerNeu) throw fehlerNeu;
  return chatId;
}

const handleChatMit = handler('Chat finden', async (client, nutzerId, zielId, bereich) => {
  const id = await chatMit(client, nutzerId, zielId, bereich);
  return { ok: true, chatId: id };
});

/**
 * Person zu einem Benutzernamen oder einer Telefonnummer nachschlagen.
 *
 * Henrik wollte nicht mehr an den Benutzernamen gebunden sein — es geht auch
 * über die Nummer. Die Suche läuft in der Datenbank, damit sie in der App und
 * auf der Website dasselbe findet.
 */
// Die Rechnung stand am 07.09.2026 an drei Stellen und war an einer davon
// eine andere. Jetzt kommt sie aus gemeinsam/telefon.js — derselben Datei,
// nach der sich seit SUPABASE_SCHEMA_24_telefon.sql auch die Datenbank
// richtet.
function nurZiffern(eingabe) {
  return Telefon.vergleichsform(String(eingabe));
}

function istNummer(eingabe) {
  return /^[+\d][\d\s/()-]{4,}$/.test(String(eingabe).trim());
}

const handleFindPerson = handler('Person suchen', async (client, nutzerId, eingabe) => {
  const roh = String(eingabe || '').trim();
  if (!roh) return { ok: false, fehler: 'Nichts eingegeben' };

  // E16-6 (Schema 151): about nicht mehr direkt lesbar.
  const spalten = 'id, name, handle, initials, color, privat';

  /*
   * Sicherheitspruefung 04.09.2026 (Fund 1).
   *
   * Hier stand vorher: alle Profile mit Nummer laden und die passende im
   * Arbeitsspeicher heraussuchen. Ein Aufruf, der ganze Bestand — der
   * Massenabzug in Reinform, und er lief mit dem Recht des ganz normalen
   * angemeldeten Nutzers.
   *
   * Der Vergleich liegt jetzt in der Datenbank (`finde_per_nummer`). Wer die
   * Nummer kennt, findet die Person; wer sie nicht kennt, bekommt nichts.
   * Die Nummer steht nicht in der Antwort — der Suchende hat sie eingegeben.
   */
  if (istNummer(roh)) {
    const { data, error } = await client.rpc('finde_per_nummer', { nummer: roh });
    if (error) throw error;
    return { ok: true, person: data || null, warNummer: true };
  }

  const name = roh.replace(/^@/, '').toLowerCase();
  const { data, error } = await client
    .from('profiles')
    .select(spalten)
    .or(`handle.eq.@${name},name.ilike.${name}`)
    .neq('id', nutzerId)
    .limit(1);
  if (error) throw error;
  return { ok: true, person: (data || [])[0] || null, warNummer: false };
});

/** Nur die Kryptofelder eines Browserpakets, keine mitgeschickten Medienbezüge. */
function kryptoAngaben(p = {}) {
  return { nachrichtId: p.nachrichtId, gesendetAm: p.gesendetAm, krypto: p.krypto, chiffre: p.chiffre, kryptoNonce: p.kryptoNonce,
    absenderSchluessel: p.absenderSchluessel, kuverts: p.kuverts };
}

/**
 * Kontakt hinzufügen.
 *
 * Bei einem privaten Profil bleibt die Anfrage offen, bis die Person sie
 * annimmt. Ein öffentliches Profil nimmt sofort an — dort wäre ein Warten auf
 * eine Freigabe, die niemand geben muss, nur eine Hürde ohne Zweck.
 */
const handleAddContact = handler(
  'Kontakt hinzufügen',
  async (client, nutzerId, zielId, privat, nachricht = '', paket = {}) => {
    const { count } = await client
      .from('contacts')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', nutzerId)
      .eq('contact_id', zielId);
    if (count > 0) return { ok: false, fehler: 'schon-vorhanden' };

    const status = privat ? 'pending' : 'friend';
    const { error } = await client
      .from('contacts')
      .insert({ user_id: nutzerId, contact_id: zielId, status });
    if (error && error.code !== '23505') throw error;

    const chatId = await chatMit(client, nutzerId, zielId);
    if (nachricht.trim() || Number(paket.krypto) > 0) {
      if (Number(paket.krypto) > 0 && paket.chatId !== chatId) return { ok: false, fehler: Krypto.MELDUNG_NICHT_VERSCHLUESSELT };
      const e = await handleSendMessage(client, nutzerId, chatId, Number(paket.krypto) > 0 ? '' : nachricht.trim(), kryptoAngaben(paket));
      if (!e?.ok) return e;
    }

    return { ok: true, status, chatId };
  }
);

/** Anfrage annehmen — danach ist der Chat frei benutzbar. */
/*
 * Über eine Chat-Anfrage entscheiden.
 *
 * Hier stand bis zum 03.09.2026 ein Update auf `contacts` — in der EIGENEN
 * Zeile des Absenders. Damit nahm der Absender seine eigene Anfrage an, und
 * der Knopf dazu hieß in der Oberfläche „Annahme simulieren". Wer
 * angeschrieben wurde, kam in dem ganzen Vorgang nicht vor.
 *
 * Jetzt geht es an den Chat, den beide sehen. Wer nicht entscheiden darf,
 * scheitert am Auslöser aus Schema 21; dessen Meldung ist verständlich genug,
 * um sie durchzureichen.
 */
const handleAcceptRequest = handler('Anfrage', async (client, nutzerId, chatId, annehmen = true) => {
  const { error } = await client
    .from('chats')
    .update({ anfrage_zustand: annehmen ? 'angenommen' : 'abgelehnt' })
    .eq('id', chatId);
  if (error) return { ok: false, fehler: fuerMenschen(error) };

  /*
   * Wer im Messenger annimmt, hat die Person damit auch in den Kontakten.
   * Unter Communitys nicht: dort macht erst die Messenger-Anfrage aus einer
   * Bekanntschaft einen Kontakt (Schema 57). Gleiche Regel in
   * app/lib/aktionen.ts (anfrageEntscheiden).
   */
  const { data: derChat } = await client.from('chats').select('bereich').eq('id', chatId).maybeSingle();
  if (annehmen && (derChat?.bereich || 'messenger') === 'messenger') {
    const { data: andere } = await client
      .from('chat_members')
      .select('user_id')
      .eq('chat_id', chatId)
      .neq('user_id', nutzerId);
    const ziel = (andere || [])[0]?.user_id;
    if (ziel) {
      await client
        .from('contacts')
        .upsert(
          { user_id: nutzerId, contact_id: ziel, status: 'friend' },
          { onConflict: 'user_id,contact_id' }
        );
    }
  }

  return { ok: true, zustand: annehmen ? 'angenommen' : 'abgelehnt' };
});

/*
 * Aus einem Community-Chat fragen, ob man in den Messenger wechselt — und
 * darauf antworten. Die Bedingungen stehen in der Datenbank (Schema 57);
 * deren Meldungen sind für den Nutzer geschrieben und werden durchgereicht.
 * Gleiche Aufrufe in app/lib/aktionen.ts.
 */
const handleMessengerAnfragen = handler('Messenger-Anfrage', async (client, nutzerId, chatId) => {
  const { data, error } = await client.rpc('messenger_anfragen', { p_chat: chatId });
  if (error) return { ok: false, fehler: fuerMenschen(error) };
  return data;
});

const handleMessengerAnfrageBeantworten = handler(
  'Messenger-Anfrage beantworten',
  async (client, nutzerId, chatId, annehmen) => {
    const { data, error } = await client.rpc('messenger_anfrage_beantworten', {
      p_chat: chatId,
      p_annehmen: annehmen,
    });
    if (error) return { ok: false, fehler: fuerMenschen(error) };
    return data;
  }
);

/** Kontakt als Favorit merken. */
const handleContactFavorite = handler('Kontakt-Favorit', async (client, nutzerId, zielId) => {
  const { data } = await client
    .from('contacts')
    .select('is_favorite')
    .eq('user_id', nutzerId)
    .eq('contact_id', zielId)
    .maybeSingle();
  if (!data) return { ok: false, fehler: 'Diese Person steht nicht in deinen Kontakten' };

  const neu = !data.is_favorite;
  const { error } = await client
    .from('contacts')
    .update({ is_favorite: neu })
    .eq('user_id', nutzerId)
    .eq('contact_id', zielId);
  if (error) throw error;
  return { ok: true, favorit: neu };
});

/*
 * Einen Anruf im Chat vermerken.
 *
 * Henrik 7.9.: „Anrufe sollen als Chatnachricht protokolliert werden (wie
 * WhatsApp)." Der Eintrag ist eine gewöhnliche Nachricht mit leerem Text und
 * gesetztem `anruf_art` (SUPABASE_SCHEMA_35_anrufe.sql).
 *
 * Verschlüsselt wird er nicht: Er trägt keinen Text, und was er verrät — dass
 * angerufen wurde — weiß die Gegenseite ohnehin.
 *
 * Gleiche Regel in app/lib/aktionen.ts (anrufNotieren).
 */
const handleAnrufNotieren = handler('Anrufeintrag', async (client, nutzerId, zielId, werte) => {
  const art = werte.art === 'video' ? 'video' : 'audio';
  const status = ['beendet', 'verpasst', 'abgelehnt'].includes(werte.status) ? werte.status : 'beendet';
  const chatId = await chatMit(client, nutzerId, zielId);

  const { error } = await client.from('messages').insert({
    chat_id: chatId,
    sender_id: nutzerId,
    text: '',
    anruf_art: art,
    anruf_status: status,
    anruf_dauer: status === 'beendet' ? Math.max(0, Math.round(Number(werte.dauer) || 0)) : 0,
  });
  if (error) throw error;

  await client.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
  return { ok: true, chatId };
});

/*
 * Einen Anruf beim START im Chat vermerken — Kasten 5.2–5.4 (28.09.2026).
 *
 * Henrik: „Wenn ich eine Person oder eine Gruppe oder eine Community, egal
 * was, anrufe, soll das im Chat wie eine Nachricht angezeigt werden, dass ich
 * einen Anruf gestartet habe. Andersherum bei eingehenden Anrufen genauso."
 *
 * Zustand `gestartet`, Dauer 0 (Schema 89) — eine Übertragung gibt es nicht
 * (Kasten 5.1), also auch keine Dauer. Ort: der Chat, aus dem angerufen wurde
 * (`messages`), oder das Unterthema (`community_channel_messages`). Ohne
 * beides der Messenger-Zweierchat mit der Person.
 *
 * Gleiche Regel in app/lib/aktionen.ts (anrufStarten).
 */
const handleAnrufStarten = handler('Anrufeintrag', async (client, nutzerId, werte) => {
  const art = werte.art === 'video' ? 'video' : 'audio';
  const zeile = { sender_id: nutzerId, text: '', anruf_art: art, anruf_status: 'gestartet', anruf_dauer: 0 };

  if (werte.kanalId) {
    const { data, error } = await client
      .from('community_channel_messages')
      .insert({ ...zeile, channel_id: werte.kanalId })
      .select('id')
      .single();
    if (error) throw error;
    return { ok: true, id: data.id, kanalId: werte.kanalId };
  }

  const chatId = werte.chatId || (werte.zielId ? await chatMit(client, nutzerId, werte.zielId) : null);
  if (!chatId) return { ok: false, error: 'Kein Chat für diesen Anruf' };

  const { data, error } = await client
    .from('messages')
    .insert({ ...zeile, chat_id: chatId })
    .select('id')
    .single();
  if (error) throw error;
  await client.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
  return { ok: true, id: data.id, chatId };
});

/*
 * Kontaktinfo ändern — selbst vergebener Name und Notiz.
 *
 * Henrik 7.9.: „Kontaktinfo-Änderungen (z.B. Name) speichern/synchronisieren
 * nicht." Vorher lief das nur über state.users im Browser und war beim nächsten
 * Laden wieder weg. Jetzt steht es in contacts.spitzname/notiz (Schema 33).
 *
 * Gleiche Regel in app/lib/aktionen.ts (kontaktBearbeiten).
 */
const handleContactEdit = handler('Kontakt bearbeiten', async (client, nutzerId, zielId, werte) => {
  const feld = {};
  if (werte.spitzname !== undefined) feld.spitzname = werte.spitzname.trim() || null;
  if (werte.notiz !== undefined) feld.notiz = werte.notiz.trim() || null;
  if (!Object.keys(feld).length) return { ok: false, fehler: 'Nichts zu ändern' };

  // .select() dazu: Ein von RLS abgelehntes UPDATE meldet keinen Fehler,
  // sondern ändert null Zeilen. Ohne Gegenprobe hieße das fälschlich „gespeichert".
  const { data, error } = await client
    .from('contacts')
    .update(feld)
    .eq('user_id', nutzerId)
    .eq('contact_id', zielId)
    .select('contact_id');
  if (error) throw error;
  if (!data || data.length === 0) return { ok: false, fehler: 'Diese Person steht nicht in deinen Kontakten' };
  return { ok: true };
});

/** „Benachrichtige mich über neue Beiträge dieser Person." */
const Profilglocke = require('../../gemeinsam/profilglocke');
const handleNotifyPost = handler('Profilglocke', async (client, nutzerId, beitragId, an) => {
  const notify = await Profilglocke.vomBeitrag(client, nutzerId, beitragId, an);
  return { ok: true, notify };
});

/**
 * Einen Beitrag an mehrere Personen schicken: als Nachricht in ihren Chat.
 *
 * `bereich` ist ein Wert für alle oder ein Objekt { kennung: bereich } —
 * seit dem Senden-Knopf (Feedback 21.09., Kasten 4) gehen Kontakte und
 * Fremde in einem Zug raus, und die einen landen im Messenger, die anderen
 * unter Communitys.
 *
 * Scheitert eine Person, gehen die anderen trotzdem raus. Bis zum 26.09.2026
 * brach der erste Fehler die ganze Schleife ab: wer drei Leute auswählte und
 * beim ersten an die Anfrage-Grenze stiess, schickte an keinen. Jetzt steht
 * je gescheiterter Person der Grund in `fehlgeschlagen`.
 *
 * Gleiche Regel in app/lib/aktionen.ts (teilen).
 */
const handleShareToChats = handler(
  'An Kontakte schicken',
  async (client, nutzerId, beitragId, empfaenger = [], vorschau = 'Beitrag geteilt', bereich = 'messenger', ziele = []) => {
    if (empfaenger.length === 0) return { ok: false, fehler: 'Bitte mindestens eine Person auswählen' };

    const gesendet = [];
    const fehlgeschlagen = [];
    for (const zielId of empfaenger) {
      try {
        /*
         * `bereich` entscheidet, in welcher der beiden Chatlisten die Nachricht
         * landet — Messenger oder Communitys. Hier stand bis zum 17.09.2026 ein
         * Aufruf ohne diesen Wert; zusammen mit den drei anderen Aufrufern hiess
         * das: kein Codepfad hat je einen Chat mit bereich='community' erzeugt.
         */
        const wo = typeof bereich === 'object' && bereich ? bereich[zielId] || 'messenger' : bereich;
        const chatId = await chatMit(client, nutzerId, zielId, wo);

        /*
         * Die Grenze „ein Beitrag bis zur Annahme" steht in der Datenbank
         * (Schema 21) und hält auch ohne diese Zeile. Gefragt wird vorher, damit
         * der Grund ein Satz ist und kein „violates row-level security policy".
         */
        const { data: darf, error: fehlerDarf } = await client.rpc('anfrage_erlaubt', {
          ziel_chat: chatId,
          absender: nutzerId,
        });
        if (fehlerDarf) throw fehlerDarf;
        if (darf === false) {
          const { data: chat } = await client.from('chats').select('anfrage_zustand').eq('id', chatId).maybeSingle();
          fehlgeschlagen.push({
            id: zielId,
            grund: Teilen.grund(null, chat?.anfrage_zustand === 'abgelehnt' ? 'declined' : 'pending'),
          });
          continue;
        }

        // Welcher Beitrag geteilt wurde, gehoert an die Nachricht. Sonst steht
        // im Chat nur der Satz "Beitrag geteilt" und niemand kommt von dort aus
        // zum Beitrag — im Prototyp ist das eine Karte, die ihn oeffnet.
        const paket = ziele.find((z) => z?.chatId === chatId) || {};
        const e = await handleSendMessage(client, nutzerId, chatId, Number(paket.krypto) > 0 ? '' : vorschau,
          { ...kryptoAngaben(paket), geteilterBeitragId: beitragId });
        if (!e?.ok) throw new Error(e?.fehler || Krypto.MELDUNG_NICHT_VERSCHLUESSELT);
        gesendet.push(zielId);
      } catch (fehler) {
        console.error('Teilen an', zielId, 'fehlgeschlagen:', fehler.message);
        fehlgeschlagen.push({ id: zielId, grund: Teilen.grund(fehler) });
      }
    }

    /*
     * Der Eintrag in shares ist die gezaehlte Weiterleitung. Ging er still
     * verloren, meldete die Oberflaeche "An Bob gesendet" und die Zahl unter
     * dem Beitrag blieb trotzdem stehen — ohne dass irgendwo etwas stand.
     */
    if (gesendet.length) {
      const { error: fehlerZaehler } = await client.from('shares').insert(
        gesendet.map((id) => ({ post_id: beitragId, shared_by: nutzerId, shared_to: id }))
      );
      if (fehlerZaehler) throw fehlerZaehler;
    }

    return { ok: true, gesendet, fehlgeschlagen };
  }
);

/**
 * Einen Beitrag in ganze Communitys teilen — als Karte in ein Unterthema,
 * wo alle Mitglieder ihn sehen (Henrik, 26.09.2026; Schema 59). `kanaele`
 * ordnet einer Community das gewählte Unterthema zu, ohne Wahl gilt das
 * erste (29.09.2026); eine Wahl muss zur Community gehören.
 *
 * Mitglied sein muss man; das prüft die Regel „Beitrag nur als Mitglied
 * teilen". Scheitert eine Community, gehen die anderen trotzdem raus.
 * Gleiche Rechnung in app/lib/aktionen.ts (teilenInCommunitys).
 */
const handleShareToCommunities = handler(
  'In Communitys teilen',
  async (client, nutzerId, beitragId, communityIds = [], vorschau = 'Beitrag geteilt', kanaele = {}) => {
    const gesendet = [];
    const fehlgeschlagen = [];
    for (const communityId of communityIds) {
      try {
        let abfrage = client.from('community_channels').select('id').eq('community_id', communityId);
        if (kanaele[communityId]) abfrage = abfrage.eq('id', kanaele[communityId]);
        const { data: kanal, error: fehlerKanal } = await abfrage
          .order('position', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (fehlerKanal) throw fehlerKanal;
        if (!kanal) {
          fehlgeschlagen.push({
            id: communityId,
            grund: kanaele[communityId] ? 'Dieses Unterthema gibt es nicht mehr' : 'Diese Community hat noch kein Unterthema',
          });
          continue;
        }
        const { error } = await client
          .from('community_channel_messages')
          .insert({ channel_id: kanal.id, sender_id: nutzerId, text: vorschau, shared_post_id: beitragId });
        if (error) throw error;
        gesendet.push(communityId);
      } catch (fehler) {
        console.error('Teilen in Community', communityId, 'fehlgeschlagen:', fehler.message);
        fehlgeschlagen.push({
          id: communityId,
          grund: /row-level security/i.test(fehler.message || '') ? 'Nur Mitglieder können hier teilen' : Teilen.grund(fehler),
        });
      }
    }
    return { ok: true, gesendet, fehlgeschlagen };
  }
);

/**
 * Ein Profil über den genauen Nutzernamen — für Fremde im Teilen-Blatt.
 *
 * Absichtlich kein Teilwort und kein Name: Fremde soll nur finden, wer den
 * Nutzernamen kennt (Henrik, 21.09.2026). Gleiche Abfrage in
 * app/lib/aktionen.ts (personPerNutzername).
 */
const handlePersonPerNutzername = handler('Nutzername suchen', async (client, nutzerId, eingabe) => {
  const handle = Teilen.nutzername(eingabe);
  if (!handle) return { ok: true, person: null };
  const { data, error } = await client
    .from('profiles')
    .select('id, name, handle, initials, color')
    .eq('handle', handle)
    .neq('id', nutzerId)
    .maybeSingle();
  if (error) throw error;
  return { ok: true, person: data || null };
});

/*
 * Der Chat zu einer Story — vor dem Antworten (16.10.2026, AR-05).
 *
 * Der Browser muss wissen, in welchen Chat die Antwort geht, BEVOR er sie
 * schreibt: nur dann kann er sie fuer die Geraete dieses Chats verschliessen.
 * `chatMit` legt ihn an, wenn es ihn noch nicht gibt — dasselbe, was die
 * Antwort selbst ohnehin taete.
 */
const handleStoryChat = handler('Story-Chat', async (client, nutzerId, storyId) => {
  const { data: story, error } = await client
    .from('stories')
    .select('id, user_id')
    .eq('id', storyId)
    .maybeSingle();
  if (error) throw error;
  if (!story) return { ok: false, fehler: 'Diese Story gibt es nicht mehr' };
  if (story.user_id === nutzerId) return { ok: false, fehler: 'Das ist deine eigene Story' };
  return { ok: true, chatId: await chatMit(client, nutzerId, story.user_id) };
});

/**
 * Antwort auf eine Story landet im normalen Chat mit dieser Person.
 *
 * Bis zum 16.10.2026 schrieb das hier `text` direkt nach `messages` — immer
 * im Klartext, auch in einem verschluesselten Chat, und ohne dass jemand es
 * merkte (AR-05). Die App verschluesselte dieselbe Antwort laengst
 * (aktionen.ts, storyAntwort → nachrichtSenden). Jetzt bringt der Browser
 * mit, was er verschlossen hat (`krypto`), und der Weg ist derselbe wie beim
 * gewoehnlichen Senden: handleSendMessage mit Kuverts, Klartext-Waechter und
 * der Sperre fuer Zweierchats mit drittem Mitglied.
 */
const handleStoryReply = handler(
  'Story beantworten',
  async (client, nutzerId, storyId, text, krypto = {}) => {
    const { data: story, error } = await client
      .from('stories')
      .select('id, user_id')
      .eq('id', storyId)
      .maybeSingle();
    if (error) throw error;
    if (!story) return { ok: false, fehler: 'Diese Story gibt es nicht mehr' };

    const chatId = await chatMit(client, nutzerId, story.user_id);
    /*
     * Verschlossen wurde fuer die Geraete eines bestimmten Chats. Ist das
     * nicht der, in den die Antwort geht, passten die Kuverts auf niemanden
     * — dann lieber gar nicht senden.
     */
    if (Number(krypto.krypto || 0) > 0 && krypto.chatId !== chatId) {
      return { ok: false, fehler: Krypto.MELDUNG_NICHT_VERSCHLUESSELT };
    }

    // Mit Bezug auf die Story (Schema 41). Ohne ihn stand im Chat ein Satz
    // wie „schoenes Bild!", und niemand wusste zwei Tage spaeter noch, worauf
    // er sich bezog. Gleiche Regel in app/lib/aktionen.ts (storyAntwort).
    const e = await handleSendMessage(client, nutzerId, chatId, Number(krypto.krypto || 0) > 0 ? '' : text, {
      storyId,
      klartextPruefen: true,
      nachrichtId: krypto.nachrichtId, gesendetAm: krypto.gesendetAm,
      krypto: Number(krypto.krypto || 0),
      chiffre: krypto.chiffre || null,
      kryptoNonce: krypto.kryptoNonce || null,
      absenderSchluessel: krypto.absenderSchluessel || null,
      kuverts: Array.isArray(krypto.kuverts) ? krypto.kuverts : [],
    });
    if (!e || e.ok === false) return e;

    return { ok: true, chatId, nachricht: e.nachricht };
  }
);

/** Neues Unterthema in einer Community. */
const handleCreateChannel = handler(
  'Unterthema anlegen',
  async (client, nutzerId, communityId, name, zusatz = {}) => {
    const slug =
      'ch-' + name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '');

    const { count } = await client
      .from('community_channels')
      .select('*', { count: 'exact', head: true })
      .eq('community_id', communityId)
      .ilike('name', name);
    if (count > 0) return { ok: false, fehler: 'Dieses Unterthema gibt es schon' };

    // Ans Ende, nicht auf 0: sonst stand jedes neue Unterthema gleichauf mit
    // „Allgemein", und welches „das erste" war, entschied der Zufall
    // (29.09.2026). Gleiche Rechnung in app/lib/aktionen.ts (kanalAnlegen).
    const { data: letztes } = await client
      .from('community_channels')
      .select('position')
      .eq('community_id', communityId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();

    const zeile = { community_id: communityId, slug, name, position: letztes ? (letztes.position || 0) + 1 : 0 };
    // Kasten 28/10.2 (Schema 99): Biografie, Link, privat. Ein privates
    // Unterthema ohne 99 nicht öffentlich anlegen — lieber gar nicht.
    // Gleiche Weiche in app/lib/aktionen.ts (kanalAnlegen).
    const brauchtZusatz = !!(zusatz.bio || zusatz.link || zusatz.privat);
    let { data, error } = await client
      .from('community_channels')
      .insert({ ...zeile, bio: zusatz.bio || '', link: zusatz.link || '', privat: !!zusatz.privat })
      .select()
      .single();
    if (error && Erstellen.fehltSchema(error)) {
      if (brauchtZusatz) return { ok: false, fehler: Erstellen.FEHLT_SCHEMA };
      ({ data, error } = await client.from('community_channels').insert(zeile).select().single());
    }
    if (error) throw error;
    return { ok: true, kanal: data };
  }
);

/**
 * Kästen 28/10.2 und 16 (Schema 99): den Einladungscode einer Community oder
 * eines Unterthemas speichern. Der Code stand schon auf der Erstellen-Seite;
 * gültig wird er hier. Gegenstück: einladungSpeichern() in app/lib/aktionen.ts.
 */
const handleEinladungSpeichern = handler(
  'Einladung speichern',
  async (client, nutzerId, code, communityId, kanalId = null) => {
    if (!Erstellen.istCode(code)) return { ok: false, fehler: 'Der Einladungscode ist ungültig' };
    const { error } = await client
      .from('einladungen')
      .insert({ code, community_id: communityId, channel_id: kanalId, erstellt_von: nutzerId });
    if (error && Erstellen.fehltSchema(error)) return { ok: false, fehler: Erstellen.FEHLT_SCHEMA };
    if (error) throw error;
    return { ok: true };
  }
);

/** Eine Einladung annehmen — die Datenbank entscheidet (einladung_annehmen). */
const handleEinladungAnnehmen = handler('Einladung annehmen', async (client, _nutzerId, code) => {
  const { data, error } = await client.rpc('einladung_annehmen', { p_code: code });
  if (error && Erstellen.fehltSchema(error)) return { ok: false, fehler: Erstellen.FEHLT_SCHEMA };
  if (error) throw error;
  return { ok: true, communityId: data && data.community_id, kanalId: (data && data.channel_id) || null };
});

/**
 * Im Unterthema schreiben — mit oder ohne Anhang.
 *
 * Der Anhang kam am 04.09.2026 dazu (Schema 25). Die Spaltennamen sind
 * absichtlich dieselben wie in `messages`: beide Tabellen zeigen dieselbe
 * Blase, und beide Oberflaechen bauen sie aus denselben Feldern.
 */
const handleSendChannelMessage = handler(
  'Im Kanal schreiben',
  async (client, nutzerId, kanalId, text, medien = {}, antwortAuf = null) => {
    const zeile = {
      channel_id: kanalId,
      sender_id: nutzerId,
      text,
      media_url: medien.url || null,
      media_type: medien.typ || null,
      place_id: medien.standortId || null,
      contact_user_id: medien.kontaktId || null,
      file_name: medien.dateiName || null,
      file_size: medien.dateiGroesse || null,
    };
    /*
     * Kasten 4.2 (Feedback 28.09.): die Antwort im Unterthema (`reply_to`,
     * Schema XX). Fehlt die Spalte noch, geht die Nachricht ohne Bezug raus,
     * und `ohneBezug` sagt das der Oberflaeche. Gleiche Weiche in
     * app/lib/aktionen.ts (kanalNachricht).
     */
    if (antwortAuf) zeile.reply_to = antwortAuf;
    let { data, error } = await client.from('community_channel_messages').insert(zeile).select().single();
    let ohneBezug = false;
    if (error && antwortAuf && Chatblase.fehltSpalte(error, 'reply_to')) {
      delete zeile.reply_to;
      ohneBezug = true;
      ({ data, error } = await client.from('community_channel_messages').insert(zeile).select().single());
    }
    if (error) throw error;
    return { ok: true, nachricht: data, ohneBezug };
  }
);

/**
 * Highlights, Playlists, Spendenziel und Livestream.
 *
 * Alle vier hängen am eigenen Profil. Sie lagen bisher ausschließlich im
 * Arbeitsspeicher des Servers und waren nach jedem Neustart weg.
 */
const handleProfilListe = handler(
  'Sammlung anlegen',
  async (client, nutzerId, spalte, name) => {
    if (!['highlights', 'playlists'].includes(spalte)) {
      return { ok: false, fehler: 'Unbekannte Sammlung' };
    }
    const { data } = await client.from('profiles').select(spalte).eq('id', nutzerId).maybeSingle();
    const bestand = data?.[spalte] || [];
    if (bestand.includes(name)) {
      return { ok: false, fehler: spalte === 'highlights' ? 'Dieses Highlight gibt es schon' : 'Diese Playlist gibt es schon' };
    }
    const neu = [...bestand, name];
    const { error } = await client.from('profiles').update({ [spalte]: neu }).eq('id', nutzerId);
    if (error) throw error;

    /*
     * Seit Schema 46 (20.09.2026) ist die Sammlung selbst eine Zeile und
     * nicht mehr nur ein Name in einer Textliste — nur so kann etwas darin
     * liegen. Beides wird geschrieben, solange die Namenslisten noch
     * gelesen werden; die App tut in ProfilContext.tsx dasselbe.
     *
     * Schlaegt die zweite Schreibung fehl, bleibt die erste stehen: der
     * Name ist dann angelegt, die Sammlung noch nicht. Das ist der
     * harmlosere der beiden Halbzustaende — sichtbar, aber leer — und er
     * heilt, sobald derselbe Name noch einmal angelegt wird.
     */
    const { error: sammelFehler } = await client
      .from('sammlungen')
      .insert({
        user_id: nutzerId,
        art: spalte === 'highlights' ? 'highlight' : 'playlist',
        name,
      });
    // 23505 heisst: gibt es schon. Das ist kein Fehler, sondern der
    // Normalfall bei einem Namen, der aus der alten Liste herueberwandert.
    if (sammelFehler && sammelFehler.code !== '23505') throw sammelFehler;

    return { ok: true, [spalte]: neu };
  }
);

/**
 * Eine Sammlung wieder loeschen.
 *
 * Bis zum 20.09.2026 gab es diesen Weg auf keiner der beiden Seiten: anlegen
 * ging, loeschen nicht. Wer sich vertippt hatte, behielt den Kreis.
 *
 * Der Inhalt (`sammlung_inhalte`) faellt per `on delete cascade` mit — die
 * BEITRAEGE und STORYS bleiben unberuehrt, es verschwindet nur die
 * Zuordnung. Das ist der Unterschied, den die Rueckfrage in der Oberflaeche
 * benennen muss.
 */
const handleSammlungLoeschen = handler(
  'Sammlung löschen',
  async (client, nutzerId, art, name) => {
    if (!['highlight', 'playlist'].includes(art)) {
      return { ok: false, fehler: 'Unbekannte Sammlung' };
    }

    /*
     * `.select('id')` ist hier kein Luxus. Bei Row Level Security loescht ein
     * abgelehntes DELETE null Zeilen und meldet KEINEN Fehler — die Antwort
     * saehe genauso aus wie ein Erfolg. Gezaehlt wird deshalb, was wirklich
     * weg ist.
     */
    const { data: weg, error } = await client
      .from('sammlungen')
      .delete()
      .eq('user_id', nutzerId)
      .eq('art', art)
      .eq('name', name)
      .select('id');
    if (error) throw error;
    if (!weg?.length) {
      return { ok: false, fehler: `„${name}" gibt es nicht mehr` };
    }

    /*
     * Den Namen auch aus der alten Textliste nehmen. Solange `profiles`
     * dieselben Namen noch fuehrt und beide Seiten sie lesen, stuende der
     * Kreis sonst weiter da — nur ohne Inhalt und ohne id. Gegenstueck zu
     * handleProfilListe weiter oben.
     */
    const spalte = art === 'highlight' ? 'highlights' : 'playlists';
    const { data } = await client.from('profiles').select(spalte).eq('id', nutzerId).maybeSingle();
    const rest = (data?.[spalte] || []).filter((n) => n !== name);
    const { error: listenFehler } = await client
      .from('profiles')
      .update({ [spalte]: rest })
      .eq('id', nutzerId);
    if (listenFehler) throw listenFehler;

    return { ok: true, [spalte]: rest };
  }
);

const handleSpende = handler('Spendenziel', async (client, nutzerId, spende) => {
  const { error } = await client
    .from('profiles')
    .update({ spende: spende ? JSON.stringify(spende) : null })
    .eq('id', nutzerId);
  if (error) throw error;
  return { ok: true, spende };
});

const handleLivestream = handler('Livestream', async (client, nutzerId, live) => {
  const { error } = await client.from('profiles').update({ live: live || null }).eq('id', nutzerId);
  if (error) throw error;
  return { ok: true, live: Boolean(live) };
});

/*
 * Einen Livestream beenden: aus dem Profil nehmen und mit dem Stream-Beitrag
 * tun, was der Host gewaehlt hat — veroeffentlichen macht aus demselben
 * Beitrag ein Standard-Video, sonst wird er geloescht (Spenden bleiben, ON
 * DELETE SET NULL). Henrik am 28.09.2026. Gegenstueck: liveBeenden in
 * app/lib/aktionen.ts.
 */
const handleStreamEnde = handler('Livestream beenden', async (client, nutzerId, postId, ende = {}) => {
  await client.from('profiles').update({ live: null }).eq('id', nutzerId);
  if (!ende.veroeffentlichen) {
    const { data, error } = await client.from('posts').delete().eq('id', postId).eq('user_id', nutzerId).select('id');
    if (error) throw error;
    // Ein abgelehntes Loeschen meldet keinen Fehler, nur null Zeilen.
    if (!data?.length) return { ok: false, error: 'Die Aufzeichnung ließ sich nicht löschen' };
    return { ok: true, veroeffentlicht: false };
  }
  const s = Math.max(1, Math.round(Number(ende.sekunden) || 0));
  const { data, error } = await client
    .from('posts')
    .update({
      format: 'standard',
      title: 'Livestream-Aufzeichnung',
      description: '',
      duration: `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
      zuschauer: Math.max(0, Math.round(Number(ende.zuschauer) || 0)),
    })
    .eq('id', postId)
    .eq('user_id', nutzerId)
    .select('id');
  if (error) throw error;
  if (!data?.length) return { ok: false, error: 'Die Aufzeichnung ließ sich nicht veröffentlichen' };
  return { ok: true, veroeffentlicht: true };
});

/*
 * Die Fakten, nach denen `Krypto.sendeweg` (gemeinsam/krypto.js) entscheidet,
 * ob eine Nachricht verschlossen, offen oder gar nicht hinausgeht — dieselben,
 * die app/lib/krypto.ts (sendefakten) direkt bei Supabase holt.
 *
 * Wirft, wenn eine Abfrage scheitert. Bis zum 16.10.2026 hiess ein Fehler
 * hier „verschluesselbar: false", und der Browser schickte still Klartext
 * (AR-05). Ohne Fakten laesst sich aber nicht sagen, ob Klartext erlaubt
 * waere — dann ist er es nicht.
 *
 * `knapp` holt vom Gegenueber nur EINEN Schluessel: der Waechter beim
 * Klartext-Senden will nur wissen, ob es ueberhaupt einen gibt, und soll
 * nicht bei jeder Gruppennachricht bis zu 1000 Zeilen ziehen (Egress, 10.10.).
 */
async function kryptoFakten(db, chatId, nutzerId, { knapp = false } = {}) {
  const { data: chat, error: fehlerC } = await db
    .from('chats')
    .select('is_group')
    .eq('id', chatId)
    .maybeSingle();
  if (fehlerC) throw fehlerC;
  if (!chat) throw new Error('Chat nicht ladbar');
  if (chat?.is_group) {
    return { istGruppe: true, mitglieder: [], ichId: nutzerId, schluessel: [], schonVerschluesselt: false };
  }

  const [mitgliedAntwort, verlaufAntwort] = await Promise.all([
    db.from('chat_members').select('user_id').eq('chat_id', chatId),
    // Wurde hier schon einmal verschluesselt geschrieben? Eine Zeile reicht.
    db.from('messages').select('id').eq('chat_id', chatId).gt('krypto', 0).limit(1),
  ]);
  if (mitgliedAntwort.error) throw mitgliedAntwort.error;
  if (verlaufAntwort.error) throw verlaufAntwort.error;
  const ids = (mitgliedAntwort.data || []).map((m) => m.user_id);

  let schluessel = [];
  if (ids.length) {
    if (knapp) {
      const { data, error } = await db.from('krypto_schluessel').select('id, user_id, oeffentlich')
        .in('user_id', ids.filter((id) => id !== nutzerId)).limit(1);
      if (error) throw error;
      schluessel = data || [];
    } else {
      schluessel = await schluesselHolen(db, ids);
    }
  }

  return {
    istGruppe: false,
    mitglieder: ids,
    ichId: nutzerId,
    schluessel,
    schonVerschluesselt: (verlaufAntwort.data || []).length > 0,
  };
}

const handleSendMessage = handler(
  'Nachricht senden',
  async (client, nutzerId, chatId, text, medien = {}) => {
    /*
     * Zwei Waechter vor dem Schreiben (Sicherheitsprüfung 16.10.2026).
     *
     * 1. Ein Chat, der keine Gruppe ist, aber mehr als zwei Mitglieder hat,
     *    nimmt nichts an — weder verschlossen (der Dritte bekaeme ein
     *    Kuvert) noch offen (er laese mit). Gilt fuer jeden Weg hierher,
     *    auch fuer Anhaenge. Gleiche Regel in der App (fuerChatVerschliessen).
     *
     * 2. Alle Textwege (auch Kontakt, Teilen und Anhang-Beschriftungen): der Browser entscheidet
     *    selbst und schickt nur dort Klartext, wo `Krypto.sendeweg` es
     *    erlaubt. Kommt trotzdem Klartext an — eine alte app.js aus dem
     *    Zwischenspeicher, krypto.js nicht geladen —, prueft dieser Server
     *    dieselbe Regel und lehnt ab, statt den Text offen in einen
     *    verschluesselten Chat zu schreiben (AR-05). `meiner: null`, weil der
     *    Server keinen Schluessel hat: ist Verschluesselung vorgesehen, heisst
     *    das hier immer „ablehnen". Die Dateien selbst
     *    bleiben unverschlüsselt; ihr Nachrichtentext folgt derselben Regel.
     */
    const fakten = await kryptoFakten(client, chatId, nutzerId, { knapp: true });
    if (Krypto.zuVieleMitglieder(fakten)) return { ok: false, fehler: Krypto.MELDUNG_NUR_ZU_ZWEIT };
    if (!Number(medien.krypto || 0) && text) {
      const weg = Krypto.sendeweg({ ...fakten, meiner: null });
      if (weg.art !== 'offen') return { ok: false, fehler: weg.meldung };
    }

    if (Number(medien.krypto || 0) > 0 &&
        (![1, 2].includes(Number(medien.krypto)) || text || !medien.chiffre || !medien.kryptoNonce ||
         !medien.absenderSchluessel || !Array.isArray(medien.kuverts) || !medien.kuverts.length)) {
      return { ok: false, fehler: Krypto.MELDUNG_NICHT_VERSCHLUESSELT };
    }

    if (Number(medien.krypto) === 2 && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(medien.nachrichtId || '')) {
      return { ok: false, fehler: 'Nachrichtenkennung fehlt' };
    }

    if (Number(medien.krypto) === 2 && (!Number.isFinite(Date.parse(medien.gesendetAm)) || Math.abs(Date.now() - Date.parse(medien.gesendetAm)) > 300000)) {
      return { ok: false, fehler: Krypto.MELDUNG_SENDEZEIT };
    }

    const { data, error } = await client
      .from('messages')
      .insert({
        ...(Number(medien.krypto) === 2 ? { id: medien.nachrichtId, krypto_gesendet_am: medien.gesendetAm } : {}),
        chat_id: chatId,
        sender_id: nutzerId,
        text: text,
        media_url: medien.url || null,
        media_type: medien.typ || null,
        // Ein angehaengter Standort oder Kontakt ist ein Bezug, kein Satz:
        // die Oberflaeche baut daraus die Karte mit Nadel beziehungsweise
        // mit Avatar. Ohne ihn stand im Chat nur "Standort: Zugspitze".
        place_id: medien.standortId || null,
        contact_user_id: medien.kontaktId || null,
        // Bezug und Dateiangaben — Handbuch-Abgleich 01.09.2026. Eine Antwort
        // zeigt den Bezug nur an, ein Zitat nimmt den Text mit; deshalb zwei
        // Spalten und nicht eine.
        reply_to: medien.antwortAuf || null,
        quote_of: medien.zitatVon || null,
        file_name: medien.dateiName || null,
        file_size: medien.dateiGroesse || null,
        // Antwort oder Herz zu einer Story (Schema 41) — seit dem 16.10.2026
        // auch ueber diesen Weg, damit sie verschluesselt hinausgehen kann.
        reply_to_story: medien.storyId || null,
        shared_post_id: medien.geteilterBeitragId || null,
        /*
         * Verschluesselung (Schema 31). Verschlossen hat der Browser, nicht
         * dieser Server — er bekommt Chiffre und Nonce fertig und legt sie
         * ab. `text` ist dann leer, und die Datenbank besteht darauf
         * (`messages_krypto_stimmig`).
         */
        krypto: Number(medien.krypto || 0),
        chiffre: medien.chiffre || null,
        krypto_nonce: medien.kryptoNonce || null,
        absender_schluessel: medien.absenderSchluessel || null,
      })
      .select()
      .single();
    if (error) {
      if (Number(medien.krypto) === 2 && Krypto.sendezeitFehler(error)) return { ok: false, fehler: Krypto.MELDUNG_SENDEZEIT };
      throw error;
    }

    /*
     * Die Kuverts, einer je mitlesendem Geraet.
     *
     * Sie kommen nach der Nachricht, weil sie auf deren Kennung zeigen. Und
     * sie muessen ankommen: ohne Kuvert ist die Nachricht fuer niemanden zu
     * oeffnen, auch nicht fuer den Absender. Deshalb wird die halbe
     * Nachricht wieder weggeraeumt, statt als unlesbare Zeile stehen zu
     * bleiben. Gleiche Regel wie in app/lib/aktionen.ts.
     */
    const kuverts = Array.isArray(medien.kuverts) ? medien.kuverts : [];
    if (kuverts.length) {
      const { error: fehlerK } = await client.from('message_keys').insert(
        kuverts.map((k) => ({
          message_id: data.id,
          schluessel_id: k.schluesselId,
          nonce: k.nonce,
          chiffre: k.chiffre,
        }))
      );
      if (fehlerK) {
        await client.from('messages').delete().eq('id', data.id);
        throw fehlerK;
      }
    }

    // Damit der Chat in der Liste nach oben rutscht. Klappt das nicht, ist
    // die Nachricht trotzdem angekommen — die Liste steht nur in der alten
    // Reihenfolge. Das ist kein Grund, das Senden scheitern zu lassen, aber
    // auch keins, es zu verschweigen.
    const { error: fehlerReihenfolge } = await client
      .from('chats')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', chatId);
    if (fehlerReihenfolge) {
      console.warn('Chat konnte nicht nach oben sortiert werden:', fehlerReihenfolge.message);
    }

    return { ok: true, nachricht: data };
  }
);

/**
 * Alle fremden Nachrichten eines Chats als gelesen vermerken.
 *
 * Entschieden wird das in der Datenbank (Schema 40, `chat_gelesen`): sie
 * prueft die Mitgliedschaft und den Schalter `lesebestaetigung` des Lesers.
 * Frueher stand hier ein direktes UPDATE auf `messages` — das konnte gar
 * nicht wirken, weil die Regel „Eigene Nachricht aendern" nur den ABSENDER
 * schreiben laesst; das verbotene UPDATE traf still null Zeilen und meldete
 * Erfolg. Die App ruft dieselbe Funktion auf, damit beide Seiten nicht
 * auseinanderlaufen koennen.
 */
const handleMarkChatAsRead = handler('Chat gelesen', async (client, nutzerId, chatId) => {
  const { data, error } = await client.rpc('chat_gelesen', { p_chat: chatId });
  if (error) throw error;
  return { ok: true, bestaetigt: Number(data) || 0 };
});

// --------------------------------------------------------------- Beiträge --

const handleCreatePost = handler('Beitrag anlegen', async (client, nutzerId, felder = {}) => {
  if(felder.medien!==undefined){const fehler=require('../../gemeinsam/karussell').pruefen(felder.medien);if(fehler)throw new Error(fehler);}
  if (felder.art === 'reel' || (felder.art === 'clip' && felder.sekunden !== undefined)) {
    const fehler = require('../../gemeinsam/reel').pruefen(felder.sekunden);
    if (fehler) throw new Error(fehler);
  }
  const { data, error } = await Beitragschema.schreiben(client,{
      user_id: nutzerId,
      kind: felder.art || 'post',
      title: felder.titel || '',
      description: felder.beschreibung || '',
      location: felder.ort || '',
      music: felder.musik || '',
      // Schema 67: welche Stelle des Sounds (sound_id setzt die Datenbank aus music).
      sound_ab: felder.soundAb || 0,
      media_url: felder.mediaUrl || felder.medien?.[0]?.url || null,
      ...(felder.medien?.length?{medien:felder.medien.map(({url,typ})=>({url,typ}))}:{}),
      thumbnail_url: felder.thumbnail || null,
      duration: felder.dauer || null,
      // „Später posten": ein Zeitpunkt in der Zukunft hält den Beitrag
      // zurück, bis er erreicht ist (ladeBeitraege filtert danach).
      publish_at: felder.geplantAb || null,
      // 'live' nur fuer den laufenden Stream, siehe /api/stream/start.
      format: felder.format || 'standard',
    });
  if (error) throw error;

  /*
   * @-Namen aus der Beschreibung markiert seit Kasten 25 die Datenbank selbst
   * (Auslöser markierung_text, Schema 86) — beim Anlegen und Bearbeiten, mit
   * allen Regeln, für App und Website gleich.
   */

  return { ok: true, beitrag: data };
});

// Ein Video ist ein Beitrag mit kind = 'reel'.
const handleCreateVideo = (client, nutzerId, felder = {}) =>
  handleCreatePost(client, nutzerId, { ...felder, art: felder.art || 'reel' });

const handleDeleteContent = handler('Inhalt löschen', async (client, nutzerId, id, art = 'post') => {
  const tabelle = art === 'comment' ? 'comments' : art === 'story' ? 'stories' : 'posts';
  const Medien = require('./medien');
  let medien = null;
  if (art === 'post') {
    // Gegenprüfung R1: auch das zweite bis n-te Medium eines Karussells.
    const {data, error} = await client.from('posts').select('media_url, thumbnail_url, medien').eq('id', id).eq('user_id', nutzerId).maybeSingle();
    if (error) throw error;
    medien = data ? [data.media_url, data.thumbnail_url, ...(Array.isArray(data.medien) ? data.medien.map((m) => m?.url) : [])] : null;
  }
  const { data: weg, error } = await client.from(tabelle).delete().eq('id', id).eq('user_id', nutzerId).select('id');
  if (error) throw error;
  if (!weg?.length) return {ok:false, error:'Dieser Inhalt ließ sich nicht löschen'};
  let liegen = 0;
  for (const adresse of new Set(medien || [])) {
    if (!Medien.istMedienAdresse(adresse)) continue;
    const pfad = Medien.pfadAus(adresse);
    try {
      // Geteilte Dateien bleiben erhalten. Die Freigabe gilt für beide Anbieter.
      const { data: anbieter, error: recht } = await client.rpc('medium_loeschrecht', { p_pfad: pfad });
      if (recht) throw recht;
      if (!anbieter) continue;
      const geloescht = await Medien.loeschen(client, nutzerId, pfad);
      if (!geloescht.ok) throw new Error(geloescht.error);
    } catch {
      liegen++;
      console.error('Beitragsmedium blieb liegen:', pfad.split('/')[0]);
    }
  }
  return { ok: true, ...(liegen ? { medienLiegen: liegen } : {}) };
});

const handleLikeContent = handler('Like', async (client, nutzerId, beitragId) => {
  const { data: gesetzt, error } = await client.rpc('beitrag_reaktion', { p_post: beitragId, p_art: 'like' });
  if (error) throw error;
  return { ok: true, geliked: gesetzt };
});

const handleSaveContent = handler('Speichern', async (client, nutzerId, beitragId) => {
  const gesetzt = await umschalten(client, 'saves', { post_id: beitragId, user_id: nutzerId });
  return { ok: true, gespeichert: gesetzt };
});

const handleRepostContent = handler('Repost', async (client, nutzerId, beitragId) => {
  const gesetzt = await umschalten(client, 'reposts', { post_id: beitragId, user_id: nutzerId });
  return { ok: true, geteilt: gesetzt };
});

const handleShareContent = handler(
  'Teilen',
  async (client, nutzerId, beitragId, empfaenger = []) => {
    if (empfaenger.length === 0) return { ok: false, fehler: 'Keine Empfänger' };

    const zeilen = empfaenger.map((id) => ({
      post_id: beitragId,
      shared_by: nutzerId,
      shared_to: id,
    }));
    const { error } = await client.from('shares').insert(zeilen);
    if (error) throw error;
    return { ok: true, anzahl: empfaenger.length };
  }
);

// ------------------------------------------------------------ Kommentare --

const handleCreateComment = handler(
  'Kommentar anlegen',
  /*
   * Nachtrag 4.3b (11.10.2026): `bezug` = { antwortAuf (Wurzel, reply_to),
   * antwortAn (angesprochener Kommentar, antwort_an) }. Kennt die Datenbank
   * die Spalten noch nicht (Schema 92), geht der Kommentar ohne Faden raus
   * und `ohneFaden` sagt das. Gleiche Weiche in app/lib/aktionen.ts
   * (kommentarAnlegen).
   */
  async (client, nutzerId, beitragId, text, bezug = null) => {
    const zeile = { post_id: beitragId, user_id: nutzerId, text };
    if (bezug && bezug.antwortAuf) {
      zeile.reply_to = bezug.antwortAuf;
      zeile.antwort_an = bezug.antwortAn || bezug.antwortAuf;
    }
    const anlegen = () => client.from('comments').insert(zeile).select().single();
    let { data, error } = await anlegen();
    let ohneFaden = false;
    if (error && zeile.reply_to && Kommentar.fehltSpalte(error)) {
      delete zeile.reply_to;
      delete zeile.antwort_an;
      ohneFaden = true;
      ({ data, error } = await anlegen());
    }
    if (error) throw error;
    return { ok: true, kommentar: data, ohneFaden };
  }
);

const handleLikeComment = handler('Kommentar-Like', async (client, nutzerId, kommentarId) => {
  const gesetzt = await umschalten(client, 'comment_likes', {
    comment_id: kommentarId,
    user_id: nutzerId,
  });
  return { ok: true, geliked: gesetzt };
});

const handleDeleteComment = handler('Kommentar löschen', async (client, nutzerId, kommentarId) => {
  const { data, error } = await client
    .from('comments')
    .delete()
    .eq('id', kommentarId)
    .eq('user_id', nutzerId)
    .select('id');
  if (error) throw error;
  // Abgelehntes DELETE trifft still null Zeilen — nicht als Erfolg melden.
  if (!data?.length) return { ok: false, error: 'Der Kommentar wurde nicht gelöscht.' };
  return { ok: true };
});

// ---------------------------------------------------------------- Storys --

const handleCreateStory = handler('Story anlegen', async (client, nutzerId, felder = {}) => {
  const { data, error } = await client
    .from('stories')
    .insert({
      user_id: nutzerId,
      media_url: felder.mediaUrl || null,
      media_type: felder.mediaTyp || 'image',
      caption: felder.text || '',
      /*
       * Henrik am 07.09.2026: „beim Posten fragen ob uebergreifend teilen."
       * Die Antwort gilt fuer diese eine Story (Schema 36). Ohne Angabe:
       * nein — eine Story ist eine Messenger-Sache, und was nicht
       * ausdruecklich in einen oeffentlichen Bereich gehoert, gehoert nicht
       * dorthin. Gleiche Regel in app/lib/aktionen.ts.
       */
      in_videos: Boolean(felder.inVideos),
    })
    .select()
    .single();
  if (error) throw error;
  return { ok: true, story: data };
});

/*
 * Kasten 11.5/11.6: Story mit Ziel, Bearbeitung und Markierungen.
 *
 * Eigene Funktion statt handleCreateStory umzubauen: die alte wird auch von
 * „Zu Story hinzufuegen" (Beitrag als Story) gerufen. Dieselbe Regel wie
 * storyAnlegen() in app/lib/aktionen.ts:
 *   - mindestens ein Ziel (die Datenbank prueft dasselbe, stories_ziel_check)
 *   - die Bearbeitung als Daten, vorher durch overlaysPruefen()
 *   - Markierungen einzeln, damit eine abgelehnte nicht alle mitnimmt
 *   - ohne Story-Schema: die Story selbst, ohne Ziel/Bearbeitung
 */
const handleCreateStoryBearbeitet = handler('Story anlegen', async (client, nutzerId, felder = {}) => {
  const StoryRegeln = require('../../gemeinsam/story');
  const inVideos = Boolean(felder.inVideos);
  const inMessenger = felder.inMessenger === undefined ? true : Boolean(felder.inMessenger) || !inVideos;
  const overlays = felder.overlays ? StoryRegeln.overlaysPruefen(felder.overlays) : null;
  const zeile = {
    user_id: nutzerId,
    media_url: felder.mediaUrl || null,
    media_type: felder.mediaTyp === 'video' ? 'video' : 'image',
    caption: felder.text || '',
    in_videos: inVideos,
    in_messenger: inMessenger,
    overlays: overlays && StoryRegeln.hatOverlays(overlays) ? overlays : null,
  };
  let { data, error } = await client.from('stories').insert(zeile).select().single();
  if (error && (error.code === '42703' || error.code === 'PGRST204' || /column|could not find/i.test(error.message || ''))) {
    console.warn('[story] Story-Schema fehlt, lege Story ohne Ziel/Bearbeitung an:', error.message);
    const { in_messenger, overlays: _o, ...alt } = zeile;
    ({ data, error } = await client.from('stories').insert(alt).select().single());
  }
  if (error) throw error;

  const markiert = [...new Set((Array.isArray(felder.markiert) ? felder.markiert : [])
    .filter((k) => typeof k === 'string' && k && k !== nutzerId && k !== 'me'))];
  const nichtMarkiert = [];
  for (const user_id of markiert) {
    const { error: fTag } = await client.from('story_tags').insert({ story_id: data.id, user_id });
    if (fTag) nichtMarkiert.push(user_id);
  }
  return { ok: true, story: data, nichtMarkiert };
});

/*
 * Herz an einer Story — und die Nachricht darueber an die Person.
 *
 * Henrik am 18.09.2026: „Story-Like wird nicht im Chat angezeigt." Bis dahin
 * schrieb dieser Handler eine Zeile nach `story_likes` und sonst nirgendwohin.
 * Die Person, deren Story geliked wurde, erfuhr davon nichts.
 *
 * Die Nachricht traegt `reply_to_story`, zeigt im Chat also die Vorschau der
 * Story statt eines Satzes ohne Bezug.
 *
 * Beim Zuruecknehmen des Herzens bleibt die Nachricht stehen: sie war heraus.
 * An der eigenen Story entsteht keine — es gaebe keinen Chat dafuer.
 *
 * Gleiche Regel in app/lib/aktionen.ts (storyLike).
 */
const handleLikeStory = handler('Story-Like', async (client, nutzerId, storyId) => {
  const gesetzt = await umschalten(client, 'story_likes', {
    story_id: storyId,
    user_id: nutzerId,
  });
  if (!gesetzt) return { ok: true, geliked: gesetzt };

  const { data: story } = await client
    .from('stories')
    .select('id, user_id')
    .eq('id', storyId)
    .maybeSingle();
  if (!story || story.user_id === nutzerId) return { ok: true, geliked: gesetzt };

  /*
   * Das Herz darf am Chat scheitern, ohne das Like mitzunehmen: die
   * Gegenseite kann Nachrichten abgestellt haben (Schema 22). Das Like
   * gehoert der Story, nicht dem Chat.
   */
  try {
    const chatId = await chatMit(client, nutzerId, story.user_id);
    /*
     * Das Herz ist eine Nachricht wie jede andere (AR-05, 16.10.2026). In
     * einem Chat, in dem verschluesselt werden muss, schreibt dieser Server
     * es nicht offen hinein — er hat keinen Schluessel. Er gibt den Chat
     * zurueck, und der Browser schickt das Herz verschlossen ueber den
     * Antwortweg nach (public/app.js, storyHerzNachsenden). Die App
     * verschluesselt es ohnehin (aktionen.ts, storyLike → nachrichtSenden).
     */
    const fakten = await kryptoFakten(client, chatId, nutzerId, { knapp: true });
    const weg = Krypto.sendeweg({ ...fakten, meiner: null });
    if (weg.art !== 'offen') {
      // Zweierchat mit drittem Mitglied: gar kein Herz (siehe handleSendMessage).
      if (Krypto.zuVieleMitglieder(fakten)) return { ok: true, geliked: gesetzt };
      return { ok: true, geliked: gesetzt, herzChatId: chatId };
    }
    const { error } = await client
      .from('messages')
      .insert({ chat_id: chatId, sender_id: nutzerId, text: '\u2764\ufe0f', reply_to_story: storyId });
    if (error) throw error;
  } catch (fehler) {
    console.warn('Herz an der Story kam nicht in den Chat:', fehler?.message || fehler);
  }

  return { ok: true, geliked: gesetzt };
});

const handleViewStory = handler('Story gesehen', async (client, nutzerId, storyId) => {
  /*
   * ignoreDuplicates ist hier kein Feinschliff, sondern notwendig.
   *
   * Ein upsert wird bei einer schon vorhandenen Zeile zu einem UPDATE — und
   * für UPDATE gibt es auf story_views gar keine Regel (SUPABASE_SCHEMA_2.sql
   * kennt nur SELECT und INSERT). Die Datenbank wies das ab:
   *
   *   new row violates row-level security policy (USING expression)
   *   for table "story_views"
   *
   * Sichtbar wurde das erst im iOS-Simulator: jede zweite Betrachtung
   * derselben Story lief in diesen Fehler, und der Ring blieb bunt. Kein
   * Prüflauf gegen die Website hat es gezeigt.
   *
   * Mit ignoreDuplicates wird daraus ein ON CONFLICT DO NOTHING. Richtig so:
   * „gesehen" ist ein Fakt, der sich nicht ändert — der Zeitpunkt der ersten
   * Betrachtung ist der interessante, nicht der der letzten.
   */
  const { error } = await client
    .from('story_views')
    .upsert(
      { story_id: storyId, user_id: nutzerId },
      { onConflict: 'story_id,user_id', ignoreDuplicates: true }
    );
  if (error) throw error;
  return { ok: true };
});

// ----------------------------------------------------------- Communities --

const handleCreateCommunity = handler(
  'Community anlegen',
  async (client, nutzerId, name, thema = '', privat = false, zusatz = {}) => {
    const zeile = {
      name,
      topic: thema,
      visibility: privat ? 'private' : 'public',
      created_by: nutzerId,
    };
    if (zusatz.bio) zeile.bio = zusatz.bio;
    if (zusatz.link) zeile.link = zusatz.link;
    // Kasten 28/16 (Schema 99): das Bild. Fehlt die Spalte, ohne Bild anlegen;
    // `ohneBild` sagt das der Oberfläche. Gleiche Weiche in app/lib/aktionen.ts.
    let { data, error } = await client
      .from('communities')
      .insert(zusatz.bildUrl ? { ...zeile, bild_url: zusatz.bildUrl } : zeile)
      .select()
      .single();
    let ohneBild = false;
    if (error && zusatz.bildUrl && Erstellen.fehltSchema(error)) {
      ({ data, error } = await client.from('communities').insert(zeile).select().single());
      ohneBild = true;
    }
    if (error) throw error;

    /*
     * Wer eine Community anlegt, ist ihr erstes Mitglied. Ohne diese Zeile
     * legt man eine Community an, in der man selbst nicht drin ist — sie
     * steht dann unter "Erstellt", aber nicht unter "Meine".
     */
    const { error: fehlerMitglied } = await client
      .from('community_members')
      .insert({ community_id: data.id, user_id: nutzerId });
    if (fehlerMitglied) {
      await client.from('communities').delete().eq('id', data.id);
      throw fehlerMitglied;
    }

    return { ok: true, community: data, ohneBild };
  }
);

const handleJoinCommunity = handler('Community beitreten', async (client, nutzerId, communityId) => {
  const gesetzt = await umschalten(client, 'community_members', {
    community_id: communityId,
    user_id: nutzerId,
  });
  return { ok: true, mitglied: gesetzt };
});

/*
 * Kasten 28/15.1–15.3 (Schema 97): private Communitys nur mit Freigabe.
 * Welche Anfrage gestellt werden darf, entscheidet die Regel „Beitrittsanfrage
 * stellen" — nicht dieser Code. Gegenstücke in app/lib/aktionen.ts
 * (beitrittAnfragen, beitrittsanfrageZurueckziehen, beitrittsanfrageEntscheiden).
 */
const handleBeitrittAnfrage = handler('Beitrittsanfrage', async (client, nutzerId, communityId, stellen) => {
  if (stellen) {
    const { error } = await client
      .from('community_beitrittsanfragen')
      .insert({ community_id: communityId, user_id: nutzerId });
    if (error && error.code === '23505') return { ok: true, angefragt: true };
    if (error && Beitritt.fehltSchema(error)) return { ok: false, fehler: Beitritt.FEHLT_SCHEMA };
    if (error && error.code === '42501') {
      return { ok: false, fehler: 'Diese Community nimmt gerade keine Anfrage von dir an' };
    }
    if (error) throw error;
    return { ok: true, angefragt: true };
  }
  // Zurückziehen. Mit Zählung — ein verbotenes DELETE meldet sonst Erfolg.
  const { error, count } = await client
    .from('community_beitrittsanfragen')
    .delete({ count: 'exact' })
    .eq('community_id', communityId)
    .eq('user_id', nutzerId);
  if (error && Beitritt.fehltSchema(error)) return { ok: false, fehler: Beitritt.FEHLT_SCHEMA };
  if (error) throw error;
  if (!count) return { ok: false, fehler: 'Diese Anfrage gibt es nicht mehr' };
  return { ok: true, angefragt: false };
});

/** Als Ersteller annehmen (über beitrittsanfrage_annehmen) oder ablehnen (DELETE). */
const handleBeitrittsanfrageEntscheiden = handler(
  'Beitrittsanfrage entscheiden',
  async (client, nutzerId, communityId, userId, annehmen) => {
    if (annehmen) {
      const { error } = await client.rpc('beitrittsanfrage_annehmen', { p_community: communityId, p_user: userId });
      if (error && Beitritt.fehltSchema(error)) return { ok: false, fehler: Beitritt.FEHLT_SCHEMA };
      if (error) throw error;
      return { ok: true };
    }
    const { error, count } = await client
      .from('community_beitrittsanfragen')
      .delete({ count: 'exact' })
      .eq('community_id', communityId)
      .eq('user_id', userId);
    if (error && Beitritt.fehltSchema(error)) return { ok: false, fehler: Beitritt.FEHLT_SCHEMA };
    if (error) throw error;
    if (!count) return { ok: false, fehler: 'Diese Anfrage gibt es nicht mehr' };
    return { ok: true };
  }
);

/**
 * Kasten 28/9: Mitglieder und — für den Ersteller — offene Anfragen.
 * Was ankommt, entscheidet die Regel „Mitglieder lesen" (Schema 97).
 * Gegenstück: mitgliederLaden in app/lib/aktionen.ts.
 */
const handleMitglieder = handler('Mitglieder laden', async (client, nutzerId, communityId) => {
  const [{ data: zeilen, error }, { data: offene, error: fehlerAnfragen }] = await Promise.all([
    client.from('community_members').select('user_id, joined_at').eq('community_id', communityId).limit(500),
    client
      .from('community_beitrittsanfragen')
      .select('user_id, created_at')
      .eq('community_id', communityId)
      .order('created_at', { ascending: true }),
  ]);
  if (error) throw error;
  if (fehlerAnfragen && !Beitritt.fehltSchema(fehlerAnfragen)) throw fehlerAnfragen;

  const mitgliedIds = (zeilen || []).map((z) => z.user_id);
  const anfrageIds = (offene || []).map((z) => z.user_id).filter((id) => id !== nutzerId);
  const alle = [...new Set([...mitgliedIds, ...anfrageIds])];
  const profile = new Map();
  if (alle.length) {
    const { data, error: fehlerProfile } = await client.from('profiles').select('id, name, handle').in('id', alle);
    if (fehlerProfile) throw fehlerProfile;
    for (const p of data || []) profile.set(p.id, p);
  }
  const zeile = (id) => ({
    id: id === nutzerId ? 'me' : id,
    name: profile.get(id)?.name || 'Unbekannt',
    handle: profile.get(id)?.handle || '',
  });
  return { ok: true, mitglieder: mitgliedIds.map(zeile), anfragen: anfrageIds.map(zeile) };
});

/**
 * Kasten 28/15.5: Personen in der ganzen Datenbank suchen, nicht nur unter
 * den 500 geladenen. Wen man sehen darf, entscheidet die Regel auf
 * `profiles` (nur_freigegebene). Gegenstück: personenSuchen in aktionen.ts.
 */
const handlePersonenSuchen = handler('Personen suchen', async (client, nutzerId, eingabe) => {
  const filter = Beitritt.suchFilter(['name', 'handle'], eingabe);
  if (!filter) return { ok: true, personen: [] };
  const { data, error } = await client
    .from('profiles')
    .select('id, name, handle, privat')
    .or(filter)
    .neq('id', nutzerId)
    .order('name', { ascending: true })
    .limit(30);
  if (error) throw error;
  return { ok: true, personen: (data || []).map((p) => ({
      id: p.id,
      name: p.name || '',
      handle: p.handle || '',
      privat: Boolean(p.privat),
    })),
  };
});

/*
 * Kasten 28/15.4 (Schema 98): Befreunden unter Communitys. Ob eine neue
 * Freundschaft sofort gilt (öffentliches Profil) oder eine Anfrage ist
 * (privat), entscheidet der Auslöser freundschaft_vorgaben — zurück kommt
 * der Zustand, den die Datenbank daraus gemacht hat. Gegenstücke in
 * app/lib/aktionen.ts (freundschaftenLaden, freundschaftSchritt,
 * freundschaftAblehnen).
 */
async function freundschaftenLaden(client, nutzerId) {
  const { data, error } = await client.from('freundschaften').select('von, an, angenommen');
  if (error && Freundschaft.fehltSchema(error)) return {};
  if (error) throw error;
  return Freundschaft.ausZeilen(data || [], nutzerId);
}

const handleFreundschaftSchritt = handler('Befreunden', async (client, nutzerId, userId, vorher) => {
  const schritt = Freundschaft.schritt(vorher);
  if (schritt === 'anfragen') {
    const { data, error } = await client
      .from('freundschaften')
      .insert({ von: nutzerId, an: userId })
      .select('angenommen')
      .single();
    if (error && Freundschaft.fehltSchema(error)) return { ok: false, fehler: Freundschaft.FEHLT_SCHEMA };
    // Das Paar gibt es schon (die andere Person hat gerade gefragt): neu lesen.
    if (error && error.code === '23505') {
      return { ok: true, zustand: Freundschaft.zustand(await freundschaftenLaden(client, nutzerId), userId) };
    }
    if (error && error.code === '42501') {
      return { ok: false, fehler: 'Diese Person nimmt gerade keine Anfrage von dir an' };
    }
    if (error) throw error;
    return { ok: true, zustand: data && data.angenommen ? 'befreundet' : 'angefragt' };
  }
  if (schritt === 'zurueckziehen') {
    // Mit Zählung — ein verbotenes DELETE meldet sonst Erfolg.
    const { error, count } = await client
      .from('freundschaften')
      .delete({ count: 'exact' })
      .eq('von', nutzerId)
      .eq('an', userId);
    if (error && Freundschaft.fehltSchema(error)) return { ok: false, fehler: Freundschaft.FEHLT_SCHEMA };
    if (error) throw error;
    if (!count) return { ok: true, zustand: Freundschaft.zustand(await freundschaftenLaden(client, nutzerId), userId) };
    return { ok: true, zustand: 'keine' };
  }
  if (schritt === 'annehmen') {
    const { error } = await client.rpc('freundschaft_annehmen', { p_von: userId });
    if (error && Freundschaft.fehltSchema(error)) return { ok: false, fehler: Freundschaft.FEHLT_SCHEMA };
    if (error) throw error;
    return { ok: true, zustand: 'befreundet' };
  }
  return { ok: true, zustand: vorher };
});

/** Eine eingegangene Anfrage ablehnen (aus der Mitteilung). */
const handleFreundschaftAblehnen = handler('Freundschaft ablehnen', async (client, nutzerId, vonId) => {
  const { error, count } = await client
    .from('freundschaften')
    .delete({ count: 'exact' })
    .eq('von', vonId)
    .eq('an', nutzerId)
    .eq('angenommen', false);
  if (error && Freundschaft.fehltSchema(error)) return { ok: false, fehler: Freundschaft.FEHLT_SCHEMA };
  if (error) throw error;
  if (!count) return { ok: false, fehler: 'Diese Anfrage gibt es nicht mehr' };
  return { ok: true };
});

/**
 * Eine Community stummschalten oder wieder hoerbar machen.
 *
 * Gegenstueck zu communityStumm() in app/lib/aktionen.ts. Kein umschalten():
 * stumm ist eine Spalte der Mitgliedschaft, keine eigene Zeile.
 */
const handleCommunityStumm = handler(
  'Community stummschalten',
  async (client, nutzerId, communityId, stumm) => {
    const { data: zeile, error: fehlerLesen } = await client
      .from('community_members')
      .select('is_muted')
      .eq('community_id', communityId)
      .eq('user_id', nutzerId)
      .maybeSingle();
    if (fehlerLesen) throw fehlerLesen;
    if (!zeile) return { ok: false, error: 'Du bist in dieser Community nicht Mitglied.' };

    const neu = typeof stumm === 'boolean' ? stumm : !zeile.is_muted;
    const { data: gespeichert, error } = await client
      .from('community_members')
      .update({ is_muted: neu })
      .eq('community_id', communityId)
      .eq('user_id', nutzerId)
      .select('is_muted')
      .single();
    if (error) throw error;
    return { ok: true, stumm: Boolean(gespeichert.is_muted) };
  }
);

/**
 * Kasten 8.4: „Push-to-Talk-Benachrichtigung" je Community setzen
 * (community_members.ptt_benachrichtigung, Schema 90). Mit `.select()`, weil
 * ein ins Leere gehendes UPDATE sonst Erfolg meldet. Gegenstueck zu
 * pttBenachrichtigungSetzen() in app/lib/aktionen.ts.
 */
const handlePttBenachrichtigung = handler(
  'Push-to-Talk-Benachrichtigung',
  async (client, nutzerId, communityId, an) => {
    const { data, error } = await client
      .from('community_members')
      .update({ ptt_benachrichtigung: Boolean(an) })
      .eq('community_id', communityId)
      .eq('user_id', nutzerId)
      .select('ptt_benachrichtigung');
    if (error) throw error;
    if (!data || data.length === 0) return { ok: false, error: 'Du bist in dieser Community nicht Mitglied.' };
    return { ok: true, an: Boolean(data[0].ptt_benachrichtigung) };
  }
);

/**
 * Eine Einstellung setzen.
 *
 * Gegenstueck zu einstellungSetzen() in app/lib/aktionen.ts — inklusive der
 * beiden Sonderfaelle, die ueber die Liste hinaus Bedeutung haben.
 */
const handleEinstellung = handler(
  'Einstellung',
  async (client, nutzerId, schluessel, wert) => {
    const name = String(schluessel || '').trim();
    if (!name || name.length > 60) return { ok: false, error: 'Unbekannte Einstellung' };
    const inhalt = String(wert ?? '');

    const { error } = await client
      .from('user_settings')
      .upsert(
        { user_id: nutzerId, schluessel: name, wert: inhalt, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,schluessel' }
      );
    if (error) throw error;

    if (name === 'videoPrivate' || name === 'commPrivate') {
      const { error: fehler } = await client
        .from('profiles')
        .update({ privat: inhalt === 'an' })
        .eq('id', nutzerId);
      if (fehler) throw fehler;

      /*
       * "Privates Profil" steht zweimal in den Einstellungen — unter Videos
       * und unter Communitys — und beide schalten dieselbe Spalte
       * profiles.privat. In user_settings liefen die zwei Schluessel
       * auseinander: wer den einen umlegte, sah den anderen unveraendert
       * stehen, obwohl er sich mitgeaendert hatte. Gleiche Regel in
       * app/lib/aktionen.ts (einstellungSetzen).
       */
      const anderer = name === 'videoPrivate' ? 'commPrivate' : 'videoPrivate';
      const { error: zwilling } = await client
        .from('user_settings')
        .upsert(
          { user_id: nutzerId, schluessel: anderer, wert: inhalt, updated_at: new Date().toISOString() },
          { onConflict: 'user_id,schluessel' }
        );
      if (zwilling) throw zwilling;
    }

    return { ok: true, schluessel: name, wert: inhalt };
  }
);

/**
 * Einen fremden Profilaufruf vermerken.
 *
 * Gegenstueck zu profilAufrufVermerken() in app/lib/aktionen.ts. Das eigene
 * Profil zaehlt nicht — die Datenbank lehnt es ueber eine Pruefregel ab.
 */
const handleProfilAufruf = handler(
  'Profilaufruf',
  async (client, nutzerId, profilId) => {
    if (!profilId || profilId === nutzerId || profilId === 'me') return { ok: true, gezaehlt: false };
    const { error } = await client
      .from('profile_views')
      .insert({ profile_id: profilId, viewer_id: nutzerId });
    if (error) {
      // Ein nicht gezaehlter Aufruf ist aergerlich, aber kein Grund, dem
      // Nutzer das Profil nicht zu zeigen.
      console.error('Profilaufruf nicht vermerkt:', error.message);
      return { ok: true, gezaehlt: false };
    }
    return { ok: true, gezaehlt: true };
  }
);

// ------------------------------------------------- Melden, Blocken, Stumm --

const handleReportContent = handler(
  'Melden',
  async (client, nutzerId, zielId, grund, zielTyp = 'post') => {
    const { error } = await client
      .from('reports')
      .insert({ reported_by: nutzerId, target_type: zielTyp, target_id: zielId, reason: grund || '' });
    if (error) throw error;
    return { ok: true };
  }
);

// ------------------------------------------------ Melden und Moderation --
/*
 * Kasten RS 3 (DSA Art. 16, 17, 20; Schema 102). Gleicher Ablauf wie in der
 * App (app/lib/aktionen.ts, inhaltMelden):
 *
 *   1. Eingabe prüfen wie inhalt_melden() (gemeinsam/meldung.js)
 *   2. inhalt_melden() rufen
 *   3. NUR wenn die Funktion fehlt (Schema 102 nicht eingespielt): alter
 *      direkter Eintrag in `reports` für die fünf alten Arten; alles andere
 *      `grund: 'update'` — nie eine vorgetäuschte Bestätigung.
 *
 * Rückgabe immer `{ ok, id?, grund?, alterWeg? }` — `grund` ist ein Schlüssel
 * aus Meldung.GRUND, den Satz bildet die Oberfläche.
 */
const handleInhaltMelden = handler('Melden', async (client, nutzerId, eingabe) => {
  const e = {
    art: String(eingabe?.art || ''),
    ziel: eingabe?.ziel ? String(eingabe.ziel) : null,
    kategorie: eingabe?.art === 'problem' ? 'problem' : eingabe?.kategorie ? String(eingabe.kategorie) : null,
    begruendung: String(eingabe?.begruendung || '').slice(0, Meldung.MAX_BEGRUENDUNG),
    gutglaeubig: eingabe?.gutglaeubig === true,
    beleg:
      eingabe?.beleg && typeof eingabe.beleg === 'object'
        ? {
            text: String(eingabe.beleg.text || '').slice(0, 5000),
            ...(eingabe.beleg.sitzung ? { sitzung: String(eingabe.beleg.sitzung).slice(0, 64) } : {}),
          }
        : null,
  };
  if (e.ziel && !/^[0-9a-f-]{36}$/i.test(e.ziel)) return { ok: true, gemeldet: false, grund: 'ziel' };
  const grund = Meldung.pruefen(e);
  if (grund) return { ok: true, gemeldet: false, grund };

  const { data, error } = await client.rpc('inhalt_melden', {
    p_art: e.art,
    p_ziel: e.art === 'problem' ? null : e.ziel,
    p_kategorie: e.kategorie,
    p_begruendung: e.begruendung,
    p_gutglaeubig: e.gutglaeubig,
    p_beleg: e.beleg,
  });
  if (!error) {
    return data && data.ok
      ? { ok: true, gemeldet: true, id: data.id || null }
      : { ok: true, gemeldet: false, grund: (data && data.grund) || 'ziel' };
  }
  if (!Meldung.fehltFunktion(error, 'inhalt_melden')) throw error;
  if (!Meldung.alterWegMoeglich(e.art)) return { ok: true, gemeldet: false, grund: 'update' };
  const { error: alt } = await client
    .from('reports')
    .insert({ reported_by: nutzerId, target_type: e.art, target_id: e.ziel, reason: Meldung.alterGrund(e) });
  if (alt) throw alt;
  return { ok: true, gemeldet: true, id: null, alterWeg: true };
});

/*
 * Eine Liste aus einer Funktion von Schema 102. `fehlt: true`, wenn es die
 * Funktion noch nicht gibt — die Oberfläche zeigt dann einen ehrlichen
 * Hinweis statt einer leeren Liste. 42501 (kein Moderator) → `erlaubt: false`.
 */
async function meldeListe(client, funktion, argumente) {
  const { data, error } = argumente ? await client.rpc(funktion, argumente) : await client.rpc(funktion);
  if (error) {
    if (Meldung.fehltFunktion(error, funktion)) return { ok: true, fehlt: true, zeilen: [] };
    if (error.code === '42501') return { ok: true, erlaubt: false, zeilen: [] };
    throw error;
  }
  return { ok: true, fehlt: false, zeilen: data || [] };
}

const handleMeineMeldungen = handler('Meine Meldungen', (client) => meldeListe(client, 'meine_meldungen'));
const handleKontostatus = handler('Kontostatus', (client) => meldeListe(client, 'mich_betreffende_entscheidungen'));

/** Ein JSON-Ergebnis `{ ok, grund }` einer Funktion von Schema 102 — gleich verpackt. */
async function meldeAufruf(client, funktion, argumente) {
  const { data, error } = await client.rpc(funktion, argumente);
  if (error) {
    if (Meldung.fehltFunktion(error, funktion)) return { ok: true, erledigt: false, grund: 'update' };
    if (error.code === '42501') return { ok: true, erledigt: false, grund: 'nicht_erlaubt' };
    throw error;
  }
  return data && data.ok ? { ok: true, erledigt: true, id: data.id || null } : { ok: true, erledigt: false, grund: (data && data.grund) || 'meldung' };
}

const handleWidersprechen = handler('Widerspruch', (client, nutzerId, meldungId, text) =>
  meldeAufruf(client, 'entscheidung_widersprechen', {
    p_meldung: meldungId,
    p_text: String(text || '').slice(0, Meldung.MAX_BEGRUENDUNG),
  })
);

/* Moderation — die Datenbank prüft selbst, ob ein Moderator fragt (ist_moderator). */
const MELDE_STATUS = ['eingegangen', 'entschieden', 'erledigt', 'alle'];
const BESCHWERDE_STATUS = ['offen', 'bestaetigt', 'aufgehoben', 'alle'];

/*
 * Gate 2, Fund 7: Die Medienadresse im Beleg geht NICHT mit der Liste hinaus.
 * Sonst unterschriebe route() in app.js jedes gemeldete Bild und Video für
 * vier Stunden, ohne dass jemand es angeklickt hat. Die Liste sagt nur, DASS
 * es ein Medium gibt (`medium: true`, Dateiname); angesehen wird es über
 * /api/moderation/meldungen/:id/medium — einzeln, fünf Minuten lang.
 */
function belegOhneMedien(zeilen) {
  return (zeilen || []).map((z) => {
    if (!z || !z.beleg || typeof z.beleg !== 'object') return z;
    const { medien, medien_alle: _alle, ...rest } = z.beleg;
    const dateien = belegDateien(z.beleg);
    if (!dateien.length) return { ...z, beleg: rest };
    const datei = dateien[0].split(/[?#]/)[0].split('/').pop() || '';
    return { ...z, beleg: { ...rest, medium: true, medium_datei: datei, medium_anzahl: dateien.length } };
  });
}

/** Alle Dateien eines Belegs, die gemeldete zuerst. `medien_alle` hält das ganze Karussell fest, auch was der Autor danach herausnimmt. */
function belegDateien(beleg) {
  const alle = beleg && Array.isArray(beleg.medien_alle) ? beleg.medien_alle : [];
  return [...new Set([beleg && beleg.medien, ...alle])].filter((a) => typeof a === 'string' && a);
}

const handleModerationMeldungen = handler('Moderation: Meldungen', async (client, nutzerId, status) => {
  const r = await meldeListe(client, 'meldungen_liste', { p_status: MELDE_STATUS.includes(status) ? status : 'eingegangen' });
  return { ...r, zeilen: belegOhneMedien(r.zeilen) };
});

/*
 * Die Adresse des gemeldeten Mediums einer OFFENEN Meldung — nie bei
 * Kindesmissbrauch. Unterschrieben wird in app.js (kurzlebig); die
 * Speicherregel „Gemeldete Medien prüfen" (gemeldetes_medium, Schema 102)
 * entscheidet dort noch einmal, ob die Moderator-Sitzung die Datei lesen darf.
 */
const handleModerationMedium = handler('Moderation: Medium', async (client, nutzerId, id, nr = 0) => {
  const r = await meldeListe(client, 'meldungen_liste', { p_status: 'eingegangen' });
  if (r.fehlt) return { ok: true, grund: 'update' };
  if (r.erlaubt === false) return { ok: true, grund: 'nicht_erlaubt' };
  const m = (r.zeilen || []).find((z) => z && z.id === id);
  if (!m) return { ok: true, grund: 'medium' };
  if (m.beleg_verborgen || m.kategorie === 'kindesmissbrauch') return { ok: true, grund: 'verborgen' };
  const adresse = belegDateien(m.beleg)[nr];
  if (!adresse) return { ok: true, grund: 'medium' };
  const typ = /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(adresse) ? 'video' : 'bild';
  // Verschlossenes Foto (Zweierchat): der Browser des Moderators öffnet es mit
  // dem Schlüssel aus der Meldung; dazu braucht er die Kennung der Nachricht.
  return { ok: true, adresse, typ, nachricht: Krypto.istVerschlosseneDatei(adresse) ? m.ziel : undefined };
});

const handleMeldungEntscheiden = handler('Moderation: Entscheiden', (client, nutzerId, id, e) => {
  const tage = e && e.sperreTage != null && e.sperreTage !== '' ? Math.max(1, Math.min(3650, parseInt(e.sperreTage, 10) || 0)) : null;
  const bestaetigt = String((e && e.bestaetigt) || '').trim().slice(0, 500);
  return meldeAufruf(client, 'meldung_entscheiden', {
    p_id: id,
    p_massnahme: String((e && e.massnahme) || ''),
    p_begruendung: String((e && e.begruendung) || '').slice(0, Meldung.MAX_BEGRUENDUNG),
    p_grundlage: e && (e.grundlage === 'gesetz' || e.grundlage === 'regeln') ? e.grundlage : null,
    p_sperre_tage: tage,
    // Kindesmissbrauch: wer den Verdacht bestätigt hat (Fund 5) — sonst null.
    p_bestaetigt: bestaetigt || null,
    // Begründung an den Betroffenen zurückstellen (Ermittlungen, Fund 17).
    p_zurueckstellen: Boolean(e && e.zurueckstellen === true),
  });
});

/* Zurückgestellte Begründung nachsenden (Fund 17). */
const handleBegruendungNachsenden = handler('Moderation: Begründung nachsenden', (client, nutzerId, id) =>
  meldeAufruf(client, 'begruendung_nachsenden', { p_id: id })
);

/* Kindesmissbrauch, zweite Stufe: Sperre nach Bestätigung (Fund 5). */
const handleSperreNachtragen = handler('Moderation: Sperre nachtragen', (client, nutzerId, id, e) => {
  const tage = e && e.sperreTage != null && e.sperreTage !== '' ? Math.max(1, Math.min(3650, parseInt(e.sperreTage, 10) || 0)) : null;
  return meldeAufruf(client, 'sperre_nachtragen', {
    p_id: id,
    p_sperre_tage: tage,
    p_bestaetigt: String((e && e.bestaetigt) || '').trim().slice(0, 500),
    p_begruendung: String((e && e.begruendung) || '').slice(0, Meldung.MAX_BEGRUENDUNG),
  });
});

/* Fund 7: wer ein gemeldetes Medium ansieht, steht im Protokoll — vor dem Unterschreiben. */
const handleMediumVermerken = handler('Moderation: Medium vermerken', (client, nutzerId, id) =>
  meldeAufruf(client, 'medium_abruf_vermerken', { p_meldung: id })
);

/* Art. 18 DSA: BKA informiert — Aktenzeichen/Datum ins Protokoll (Fund 6). */
const handleArt18Vermerken = handler('Moderation: Art. 18', (client, nutzerId, meldungId, vermerk) =>
  meldeAufruf(client, 'art18_vermerken', {
    p_meldung: meldungId,
    p_vermerk: String(vermerk || '').slice(0, 500),
  })
);

const handleModerationBeschwerden = handler('Moderation: Widersprüche', async (client, nutzerId, status) => {
  const r = await meldeListe(client, 'beschwerden_liste', { p_status: BESCHWERDE_STATUS.includes(status) ? status : 'offen' });
  return { ...r, zeilen: belegOhneMedien(r.zeilen) };
});

const handleBeschwerdeEntscheiden = handler('Moderation: Widerspruch entscheiden', (client, nutzerId, id, e) =>
  meldeAufruf(client, 'beschwerde_entscheiden', {
    p_id: id,
    p_ergebnis: e && (e.ergebnis === 'aufgehoben' || e.ergebnis === 'bestaetigt') ? e.ergebnis : '',
    p_begruendung: String((e && e.begruendung) || '').slice(0, Meldung.MAX_BEGRUENDUNG),
  })
);

const handleModerationZahlen = handler('Moderation: Zahlen', async (client, nutzerId, von, bis) => {
  const { data, error } = await client.rpc('moderation_zahlen', { p_von: von, p_bis: bis });
  if (error) {
    if (Meldung.fehltFunktion(error, 'moderation_zahlen')) return { ok: true, fehlt: true };
    if (error.code === '42501') return { ok: true, erlaubt: false };
    throw error;
  }
  return { ok: true, zahlen: data || {} };
});

/*
 * Blockieren je Bereich — Einstellungsfeedback 11.26, Kasten 6.4 (E16-6),
 * Schema 149. Kein Umschalter mehr: gesetzt werden genau die gewählten
 * Bereiche (fehlende einfügen, übrige löschen, leer = überall entsperren).
 * Gleicher Ablauf wie blockierenSetzen in app/lib/aktionen.ts — auch die
 * Folgen: neu im Messenger → raus aus den eigenen Kontakten; neu unter
 * Videos → ich folge nicht mehr.
 */
const handleBlockSetzen = handler('Blockieren', async (client, nutzerId, zielId, bereiche) => {
  if (!zielId || zielId === nutzerId) throw new Error('Sich selbst blockieren geht nicht');
  if (!Array.isArray(bereiche) || bereiche.some((b) => !BlockRegel.istBereich(b))) {
    throw new Error('Unbekannter Bereich');
  }
  const soll = BlockRegel.bereinigen(bereiche);

  const { data: vorher, error: fehlerLesen } = await client
    .from('blocks')
    .select('bereich')
    .eq('user_id', nutzerId)
    .eq('blocked_user_id', zielId);
  if (fehlerLesen) throw fehlerLesen;
  const ist = BlockRegel.bereinigen((vorher || []).map((z) => z.bereich || 'messenger'));
  const neu = soll.filter((b) => !ist.includes(b));
  const weg = ist.filter((b) => !soll.includes(b));

  if (neu.length) {
    const { error } = await client
      .from('blocks')
      .upsert(
        neu.map((bereich) => ({ user_id: nutzerId, blocked_user_id: zielId, bereich })),
        { onConflict: 'user_id,blocked_user_id,bereich', ignoreDuplicates: true }
      );
    if (error) throw error;
  }
  if (weg.length) {
    // count: 'exact' — ein verbotenes DELETE meldet sonst still Erfolg.
    const { error, count } = await client
      .from('blocks')
      .delete({ count: 'exact' })
      .eq('user_id', nutzerId)
      .eq('blocked_user_id', zielId)
      .in('bereich', weg);
    if (error) throw error;
    if ((count || 0) < weg.length) throw new Error('Die Blockierung ließ sich nicht aufheben');
  }
  if (neu.includes('messenger')) {
    const { error } = await client.from('contacts').delete().eq('user_id', nutzerId).eq('contact_id', zielId);
    if (error) throw error;
  }
  if (neu.includes('videos')) {
    const { error } = await client.from('follows').delete().eq('follower_id', nutzerId).eq('followee_id', zielId);
    if (error) throw error;
  }
  return { ok: true, bereiche: soll, vorher: ist };
});

/*
 * Was das Blatt „<Name> blockieren" anbietet — gleiche Abfragen wie
 * blockBeziehungen in app/lib/aktionen.ts. Fehler werden geworfen: ein
 * leerer Befund sähe sonst aus wie „keine Beziehung".
 */
const handleBlockBeziehungen = handler('Blockieren laden', async (client, nutzerId, zielId) => {
  const [blocks, kontakt, ichFolge, folgtMir, freund, meine] = await Promise.all([
    client.from('blocks').select('bereich').eq('user_id', nutzerId).eq('blocked_user_id', zielId),
    client.from('contacts').select('contact_id').eq('user_id', nutzerId).eq('contact_id', zielId).limit(1),
    client.from('follows').select('followee_id').eq('follower_id', nutzerId).eq('followee_id', zielId).limit(1),
    client.from('follows').select('follower_id').eq('follower_id', zielId).eq('followee_id', nutzerId).limit(1),
    client
      .from('freundschaften')
      .select('von')
      .eq('angenommen', true)
      .or(`and(von.eq.${nutzerId},an.eq.${zielId}),and(von.eq.${zielId},an.eq.${nutzerId})`)
      .limit(1),
    client.from('community_members').select('community_id').eq('user_id', nutzerId),
  ]);
  for (const r of [blocks, kontakt, ichFolge, folgtMir, freund, meine]) if (r.error) throw r.error;

  const meineIds = (meine.data || []).map((z) => z.community_id);
  let gemeinsameCommunity = false;
  for (let i = 0; i < meineIds.length && !gemeinsameCommunity; i += 150) {
    const { data, error } = await client
      .from('community_members')
      .select('community_id')
      .eq('user_id', zielId)
      .in('community_id', meineIds.slice(i, i + 150))
      .limit(1);
    if (error) throw error;
    gemeinsameCommunity = (data || []).length > 0;
  }
  return {
    ok: true,
    aktuell: BlockRegel.bereinigen((blocks.data || []).map((z) => z.bereich || 'messenger')),
    fakten: {
      kontakt: (kontakt.data || []).length > 0,
      ichFolge: (ichFolge.data || []).length > 0,
      folgtMir: (folgtMir.data || []).length > 0,
      befreundet: (freund.data || []).length > 0,
      gemeinsameCommunity,
    },
  };
});

const handleMuteUser = handler('Stummschalten', async (client, nutzerId, zielId, stumm) => {
  const gewollt = typeof stumm === 'boolean' ? stumm : undefined;
  const gesetzt = await umschalten(client, 'mutes', { user_id: nutzerId, muted_user_id: zielId }, gewollt);
  return { ok: true, stumm: gesetzt };
});

// -------------------------------------------------------- Benachrichtigungen --

const handleMarkNotificationRead = handler(
  'Benachrichtigung gelesen',
  async (client, nutzerId, id) => {
    const { error } = await client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', nutzerId);
    if (error) throw error;
    return { ok: true };
  }
);

const handleMarkAllNotificationsRead = handler(
  'Alle Benachrichtigungen gelesen',
  async (client, nutzerId, bereich = null) => {
    let abfrage = client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', nutzerId)
      .is('read_at', null);
    // Kasten RS 3: Rechtsmitteilungen (bereich 'system') stehen in beiden Glocken.
    if (bereich) abfrage = abfrage.in('bereich', [bereich, 'system']);

    const { error } = await abfrage;
    if (error) throw error;
    return { ok: true };
  }
);

const handleMarkChatFavorite = handler('Chat-Favorit', async (client, nutzerId, chatId) => {
  const { data, error: fehlerLesen } = await client
    .from('chat_members')
    .select('is_favorite')
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId)
    .maybeSingle();
  if (fehlerLesen) throw fehlerLesen;

  const neu = !data?.is_favorite;
  const { error } = await client
    .from('chat_members')
    .update({ is_favorite: neu })
    .eq('chat_id', chatId)
    .eq('user_id', nutzerId);
  if (error) throw error;
  return { ok: true, favorit: neu };
});


// ===========================================================================
//  Was das Handbuch verlangt — nachgetragen am 01.09.2026
//
//  Die Gegenstücke in der App stehen in app/lib/aktionen.ts unter derselben
//  Überschrift. Gleiche Tabellen, gleiche Spalten, gleiche Regeln — wer hier
//  etwas ändert, muss dort nachsehen.
// ===========================================================================

// ------------------------------------------------------------- Insights --
//
//  Zur Begriffsklärung: ein *Insight* ist ein Foto oder Video, das an
//  ausgewählte Personen geht — das Snapchat-Äquivalent. Die *Insight Time*
//  zählt die Tage in Folge, an denen sich beide Seiten gegenseitig einen
//  geschickt haben. Die „Insights" im Einstellungsmenü sind etwas anderes:
//  Statistik zum eigenen Profil.

const handleInsightSenden = handler(
  'Insight senden',
  async (client, nutzerId, empfaenger, felder = {}) => {
    if (!Array.isArray(empfaenger) || !empfaenger.length) {
      return { ok: false, fehler: 'Ohne Empfänger geht kein Insight raus' };
    }

    const ablauf = felder.loeschtNachStunden
      ? new Date(Date.now() + felder.loeschtNachStunden * 3600000).toISOString()
      : null;

    const { data, error } = await client
      .from('insights')
      .insert({
        sender_id: nutzerId,
        media_url: felder.mediaUrl,
        media_type: felder.mediaTyp || 'image',
        filter: felder.filter || '',
        dauer: felder.dauer || 0,
        einmal: felder.einmal !== false,
        ablauf_at: ablauf,
        gespeichert: Boolean(felder.gespeichert),
      })
      .select('id')
      .single();
    if (error) throw error;

    const { error: fehlerEmpfaenger } = await client
      .from('insight_recipients')
      .insert(empfaenger.map((user_id) => ({ insight_id: data.id, user_id })));
    if (fehlerEmpfaenger) throw fehlerEmpfaenger;

    // Die Kette rechnet die Datenbank aus, damit die Regel nicht zweimal
    // dasteht. Scheitert sie, ist der Insight trotzdem angekommen.
    const streaks = {};
    for (const partner of empfaenger) {
      const { data: tage, error: fehlerStreak } = await client.rpc(
        'insight_streak_fortschreiben',
        { partner }
      );
      if (fehlerStreak) {
        console.warn('Insight Time nicht fortgeschrieben:', fehlerStreak.message);
        continue;
      }
      streaks[partner] = tage || 0;
    }

    return { ok: true, id: data.id, streaks };
  }
);

const handleInsightGesehen = handler('Insight ansehen', async (client, nutzerId, insightId) => {
  const { error } = await client
    .from('insight_recipients')
    .update({ gesehen_at: new Date().toISOString() })
    .eq('insight_id', insightId)
    .eq('user_id', nutzerId);
  if (error) throw error;
  return { ok: true };
});

const handleInsightSpeichern = handler(
  'Insight behalten',
  async (client, nutzerId, insightId, behalten) => {
    const { error } = await client
      .from('insights')
      .update({ gespeichert: Boolean(behalten) })
      .eq('id', insightId)
      .eq('sender_id', nutzerId);
    if (error) throw error;
    return { ok: true, gespeichert: Boolean(behalten) };
  }
);

/*
 * „Insights wiederholen" aus dem Handbuch. Es wird bewusst ein neuer Insight
 * angelegt und nicht die Empfängerliste des alten erweitert — sonst bekäme
 * jemand eine Aufnahme, deren Einmalansicht ein anderer schon verbraucht hat.
 */
const handleInsightWiederholen = handler(
  'Insight wiederholen',
  async (client, nutzerId, insightId, empfaenger) => {
    const { data, error } = await client
      .from('insights')
      .select('media_url, media_type, filter, dauer, einmal')
      .eq('id', insightId)
      .eq('sender_id', nutzerId)
      .single();
    if (error) throw error;

    return handleInsightSenden(client, nutzerId, empfaenger, {
      mediaUrl: data.media_url,
      mediaTyp: data.media_type,
      filter: data.filter,
      dauer: data.dauer,
      einmal: data.einmal,
    });
  }
);

const handleInsightZiel = handler('Empfängerliste', async (client, nutzerId, zielId) => {
  const drin = await umschalten(client, 'insight_targets', {
    user_id: nutzerId,
    target_id: zielId,
  });
  return { ok: true, drin };
});

// ------------------------------------------------ Nachrichten-Werkzeuge --

/*
 * Kasten 27 (06.10.2026): eine verschluesselte Nachricht kommt hier als neue
 * Chiffre an, nicht als Text. Der Browser hat sie mit dem alten
 * Sitzungsschluessel neu verschlossen (KryptoWeb.umschliessen), die Kuverts
 * bleiben deshalb stehen. Bis hierher schickte der Browser immer Klartext —
 * die Datenbank wies das bei einer verschluesselten Nachricht ab
 * (`messages_krypto_stimmig`), und Bearbeiten ging dort nie. Gleicher Weg in
 * app/lib/aktionen.ts (nachrichtBearbeiten).
 *
 * Gezaehlt wird, ob eine Zeile getroffen wurde: ein verbotenes UPDATE meldet
 * unter RLS Erfolg mit null Zeilen.
 */
const handleNachrichtBearbeiten = handler(
  'Nachricht bearbeiten',
  async (client, nutzerId, nachrichtId, text, krypto = {}) => {
    const verschluesselt = Number(krypto.krypto || 0) > 0;
    if (verschluesselt && (!krypto.chiffre || !krypto.kryptoNonce)) {
      return { ok: false, fehler: 'Chiffre erforderlich' };
    }
    if (!verschluesselt && !String(text || '').trim()) {
      return { ok: false, fehler: 'Text erforderlich' };
    }
    const { data: alt, error: fehlerAlt } = await client.from('messages')
      .select('chat_id, krypto').eq('id', nachrichtId).eq('sender_id', nutzerId).maybeSingle();
    if (fehlerAlt) throw fehlerAlt;
    if (!alt || (Number(alt.krypto) > 0) !== verschluesselt) return { ok: false, fehler: 'Nachrichtenformat stimmt nicht' };
    if (!verschluesselt) {
      const fakten = await kryptoFakten(client, alt.chat_id, nutzerId, { knapp: true });
      if (Krypto.sendeweg({ ...fakten, meiner: null }).art !== 'offen') {
        return { ok: false, fehler: 'Diese alte Klartextnachricht kann hier nicht mehr bearbeitet werden. Bitte sende den Text als neue verschlüsselte Nachricht.' };
      }
    }
    const felder = verschluesselt
      ? { chiffre: krypto.chiffre, krypto_nonce: krypto.kryptoNonce }
      : { text };
    const { data, error } = await client
      .from('messages')
      .update({ ...felder, edited_at: new Date().toISOString() })
      .eq('id', nachrichtId)
      .eq('sender_id', nutzerId)
      .select('id');
    if (error) throw error;
    if (!data || !data.length) return { ok: false, fehler: 'Die Nachricht wurde nicht geändert' };
    return { ok: true };
  }
);

/*
 * Zurücknehmen heißt: die Zeile bleibt stehen und bekommt deleted_at. Würde
 * sie gelöscht, verlören Antworten und Zitate ihren Bezug.
 */
const handleNachrichtZuruecknehmen = handler(
  'Nachricht zurücknehmen',
  async (client, nutzerId, nachrichtId) => {
    const { error } = await client
      .from('messages')
      .update({
        deleted_at: new Date().toISOString(),
        text: '',
        // Wie nachrichtZuruecknehmen() in app/lib/aktionen.ts: Chiffre und
        // Anhang mit weg (Codex-Fund F9, 31.10.2026). Bis dahin blieb bei
        // einer verschlüsselten Nachricht die Chiffre stehen, und eine
        // Foto-/Dateinachricht konnte ein gesperrtes Konto nicht zurücknehmen.
        krypto: 0,
        chiffre: null,
        krypto_nonce: null,
        absender_schluessel: null,
        media_url: null,
        media_type: null,
        file_name: null,
        file_size: null,
      })
      .eq('id', nachrichtId)
      .eq('sender_id', nutzerId);
    if (error) throw error;
    return { ok: true };
  }
);

/*
 * Eine Nachricht in andere Chats weiterleiten.
 *
 * Bis zum 16.10.2026 kopierte das `text` in einem Insert ueber alle Ziele.
 * Zwei Fehler steckten darin (AR-05): eine verschluesselte Quelle hat
 * leeren `text` und kam als leere Blase an, und in einen verschluesselten
 * Chat ging der Text still im Klartext. Die App macht es seit Schema 31
 * richtig (aktionen.ts, nachrichtWeiterleiten): oeffnen, je Ziel neu
 * verschliessen.
 *
 * Hier geht das nur mit dem Browser, denn dieser Server hat keinen
 * Schluessel. `ziele` traegt deshalb je Ziel, was der Browser mit
 * `Krypto.sendeweg` entschieden hat: verschlossen (krypto, chiffre,
 * kryptoNonce, absenderSchluessel, kuverts) oder offen (text). Fuer jedes
 * offene Ziel prueft dieser Server dieselbe Regel noch einmal — ALLE vor dem
 * ersten Schreiben, damit nicht die Haelfte hinausgeht und der Rest scheitert.
 */
const handleNachrichtWeiterleiten = handler(
  'Weiterleiten',
  async (client, nutzerId, nachrichtId, chatIds, ziele = []) => {
    if (!Array.isArray(chatIds) || !chatIds.length) {
      return { ok: false, fehler: 'Kein Ziel gewählt' };
    }

    const { data, error } = await client
      .from('messages')
      .select('text, media_url, media_type, file_name, file_size, sender_id, krypto')
      .eq('id', nachrichtId)
      .single();
    if (error) throw error;
    const quelleVerschluesselt = Number(data.krypto || 0) > 0;

    const plan = [];
    for (const chatId of chatIds) {
      const fakten = await kryptoFakten(client, chatId, nutzerId, { knapp: true });
      // Kein Zweierchat mit drei Mitgliedern — siehe handleSendMessage.
      if (Krypto.zuVieleMitglieder(fakten)) return { ok: false, fehler: Krypto.MELDUNG_NUR_ZU_ZWEIT };
      const ziel = ziele.find((z) => z && z.chatId === chatId) || {};
      const krypto = Number(ziel.krypto || 0);
      if (krypto > 0) {
        if (![1, 2].includes(krypto) || (krypto === 2 && !/^[0-9a-f-]{36}$/i.test(ziel.nachrichtId || '')) || !ziel.chiffre || !ziel.kryptoNonce || !Array.isArray(ziel.kuverts) || !ziel.kuverts.length) {
          return { ok: false, fehler: Krypto.MELDUNG_NICHT_VERSCHLUESSELT };
        }
        if (krypto === 2 && (!Number.isFinite(Date.parse(ziel.gesendetAm)) || Math.abs(Date.now() - Date.parse(ziel.gesendetAm)) > 300000)) return { ok: false, fehler: Krypto.MELDUNG_SENDEZEIT };
        plan.push({ chatId, krypto, ziel });
        continue;
      }
      /*
       * Offen. Den Text einer offenen Quelle nimmt der Server aus der
       * Datenbank, nicht aus dem Browser — dann kann niemand unter
       * „weitergeleitet von X" etwas einstellen, das X nie geschrieben hat.
       * Eine verschluesselte Quelle kann nur der Browser oeffnen; ohne
       * seinen Text gaebe es die leere Blase von frueher.
       */
      const text = quelleVerschluesselt ? String(ziel.text || '') : data.text || '';
      if (quelleVerschluesselt && !text) {
        return { ok: false, fehler: 'Diese Nachricht lässt sich hier nicht weiterleiten' };
      }
      if (text) {
        const weg = Krypto.sendeweg({ ...fakten, meiner: null });
        if (weg.art !== 'offen') return { ok: false, fehler: weg.meldung };
      }
      plan.push({ chatId, krypto: 0, text });
    }

    for (const schritt of plan) {
      const { data: neu, error: fehler } = await client
        .from('messages')
        .insert({
          ...(schritt.krypto === 2 ? { id: schritt.ziel.nachrichtId, krypto_gesendet_am: schritt.ziel.gesendetAm } : {}),
          chat_id: schritt.chatId,
          sender_id: nutzerId,
          text: schritt.krypto ? '' : schritt.text,
          krypto: schritt.krypto,
          chiffre: schritt.krypto ? schritt.ziel.chiffre : null,
          krypto_nonce: schritt.krypto ? schritt.ziel.kryptoNonce : null,
          absender_schluessel: schritt.krypto ? schritt.ziel.absenderSchluessel || null : null,
          media_url: data.media_url,
          media_type: data.media_type,
          file_name: data.file_name,
          file_size: data.file_size,
          forwarded_from: data.sender_id,
        })
        .select('id')
        .single();
      if (fehler) {
        if (schritt.krypto === 2 && Krypto.sendezeitFehler(fehler)) return { ok: false, fehler: Krypto.MELDUNG_SENDEZEIT };
        throw fehler;
      }

      // Die Kuverts — gleiche Regel wie in handleSendMessage: ohne sie ist
      // die Nachricht fuer niemanden lesbar, also wieder weg damit.
      if (schritt.krypto) {
        const { error: fehlerK } = await client.from('message_keys').insert(
          schritt.ziel.kuverts.map((k) => ({
            message_id: neu.id,
            schluessel_id: k.schluesselId,
            nonce: k.nonce,
            chiffre: k.chiffre,
          }))
        );
        if (fehlerK) {
          await client.from('messages').delete().eq('id', neu.id);
          throw fehlerK;
        }
      }
    }

    await client
      .from('chats')
      .update({ updated_at: new Date().toISOString() })
      .in('id', chatIds);

    return { ok: true, anzahl: chatIds.length };
  }
);

/*
 * Eine Person hat je Nachricht genau eine Reaktion. Dasselbe Emoji noch
 * einmal nimmt es weg, ein anderes ersetzt das alte.
 */
const handleNachrichtReaktion = handler(
  'Reaktion',
  async (client, nutzerId, nachrichtId, emoji) => {
    const { data, error } = await client
      .from('message_reactions')
      .select('emoji')
      .eq('message_id', nachrichtId)
      .eq('user_id', nutzerId)
      .maybeSingle();
    if (error) throw error;

    if (data && data.emoji === emoji) {
      const { error: fehler } = await client
        .from('message_reactions')
        .delete()
        .eq('message_id', nachrichtId)
        .eq('user_id', nutzerId);
      if (fehler) throw fehler;
      return { ok: true, emoji: null };
    }

    const { error: fehler } = await client
      .from('message_reactions')
      .upsert({ message_id: nachrichtId, user_id: nutzerId, emoji });
    if (fehler) throw fehler;
    return { ok: true, emoji };
  }
);

// -------------------------------------------------------------- Umfragen --

const handleUmfrageAnlegen = handler(
  'Umfrage anlegen',
  async (client, nutzerId, traegerArt, traegerId, felder = {}) => {
    const antworten = (felder.antworten || []).map((t) => String(t).trim()).filter(Boolean);
    if (!felder.frage || !String(felder.frage).trim()) {
      return { ok: false, fehler: 'Die Frage fehlt' };
    }
    if (antworten.length < 2) {
      return { ok: false, fehler: 'Eine Umfrage braucht mindestens zwei Antworten' };
    }

    const { data, error } = await client
      .from('polls')
      .insert({
        user_id: nutzerId,
        traeger_art: traegerArt,
        traeger_id: traegerId,
        frage: String(felder.frage).trim(),
        mehrfach: Boolean(felder.mehrfach),
        ende_at: felder.endetNachStunden
          ? new Date(Date.now() + felder.endetNachStunden * 3600000).toISOString()
          : null,
      })
      .select('id')
      .single();
    if (error) throw error;

    const { error: fehler } = await client
      .from('poll_options')
      .insert(antworten.map((text, position) => ({ poll_id: data.id, text, position })));
    if (fehler) throw fehler;

    return { ok: true, id: data.id };
  }
);

const handleUmfrageStimmen = handler(
  'Abstimmen',
  async (client, nutzerId, pollId, optionId) => {
    const { data, error } = await client
      .from('polls')
      .select('mehrfach, ende_at')
      .eq('id', pollId)
      .single();
    if (error) throw error;

    if (data.ende_at && new Date(data.ende_at) < new Date()) {
      return { ok: false, fehler: 'Diese Umfrage ist beendet' };
    }

    // Bei einfacher Wahl ersetzt die neue Stimme die alte — sonst wäre die
    // Summe größer als die Zahl der Teilnehmer.
    if (!data.mehrfach) {
      const { error: fehlerAlt } = await client
        .from('poll_votes')
        .delete()
        .eq('poll_id', pollId)
        .eq('user_id', nutzerId)
        .neq('option_id', optionId);
      if (fehlerAlt) throw fehlerAlt;
    }

    const gewaehlt = await umschalten(client, 'poll_votes', {
      poll_id: pollId,
      option_id: optionId,
      user_id: nutzerId,
    });
    return { ok: true, gewaehlt };
  }
);

// ---------------------------------------------------- Sichtbarkeit (4x) --
//
//  Vier Stufen, nicht drei: Niemand · Niemand bis auf … · Alle bis auf … ·
//  Alle. Die beiden mittleren brauchen je eine Ausnahmeliste. Bis zum
//  01.09.2026 stand hier überall nur „Alle / Meine Kontakte / Niemand", und
//  „Alle bis auf meinen Chef" ließ sich nicht ausdrücken.

//
//  Seit Kasten 19 (01.10.2026, Schema 76) kommt bei den Likes „Nur Follower"
//  dazu — nur dort. Welche Stufe in welchem Bereich erlaubt ist, steht in
//  gemeinsam/sichtbarkeit.js; das Blatt in App und Website liest dieselbe
//  Liste. Ein Server, der eine angebotene Stufe abweist, waere der Fehler,
//  den diese Datei verhindern soll.
const Sichtbarkeit = require('../../gemeinsam/sichtbarkeit');
const BEREICHE = [
  'standort',
  'story',
  'repost',
  'onlinestatus',
  'nutzerstatus',
  'ptt',
  'likes',
  'download',
  'dm',
  // Fehlten bis 01.10.2026: beide Einstellungen gibt es auf der Website seit
  // Schema 20/50, gespeichert wurden sie nie („Unbekannter Bereich“). Die App
  // schreibt direkt nach Supabase und war nicht betroffen.
  'kommentare',
  'markierung',
  // E16-6 (6.2, Schema 148): Profilbild und Info je Bereich.
  'profilbild_messenger',
  'info_messenger',
  'profilbild_profil',
  'info_profil',
];

const handleSichtbarkeit = handler(
  'Sichtbarkeit setzen',
  async (client, nutzerId, bereich, stufe) => {
    if (!BEREICHE.includes(bereich)) return { ok: false, fehler: 'Unbekannter Bereich' };
    if (!Sichtbarkeit.stufeErlaubt(bereich, stufe)) return { ok: false, fehler: 'Unbekannte Stufe' };

    const { error } = await client
      .from('visibility_settings')
      .upsert(
        { user_id: nutzerId, bereich, stufe, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,bereich' }
      );
    if (error) throw error;
    return { ok: true, stufe };
  }
);

/**
 * „Story auch in Videos teilen" — der Zusatz zur Stufe „Alle".
 *
 * Gleichlautend mit app/lib/aktionen.ts, storyInVideosSetzen(). Der Wert
 * steht auf `profiles` und nicht in `user_settings`, weil fremde Geräte ihn
 * lesen müssen: deren Videos-Bereich entscheidet damit, ob die Story dort
 * erscheint (Schema 30).
 *
 * Dass er nur bei Stufe „Alle" gilt, setzt die Datenbank durch. Hier wird es
 * nicht noch einmal geprüft — dieselbe Regel an zwei Orten geht irgendwann
 * auseinander.
 */
const handleStoryInVideos = handler(
  'Story in Videos',
  async (client, nutzerId, an) => {
    const { error } = await client
      .from('profiles')
      .update({ story_in_videos: Boolean(an) })
      .eq('id', nutzerId);
    if (error) throw error;
    return { ok: true, an: Boolean(an) };
  }
);

const handleSichtbarkeitAusnahme = handler(
  'Ausnahme',
  async (client, nutzerId, bereich, zielId, liste) => {
    if (!BEREICHE.includes(bereich)) return { ok: false, fehler: 'Unbekannter Bereich' };
    // E16-6 (6.10, Schema 148): getrennte Listen für „Niemand bis auf“ / „Alle bis auf“.
    if (liste !== 'erlaubt' && liste !== 'gesperrt') return { ok: false, fehler: 'Unbekannte Liste' };
    const drin = await umschalten(client, 'visibility_exceptions', {
      user_id: nutzerId,
      bereich,
      liste,
      target_id: zielId,
    });
    return { ok: true, drin };
  }
);

// ------------------------------------------------------- Altersschutz --
//
//  Unter 16 nur mit Zustimmung eines Erziehungsberechtigten, und der muss
//  selbst einen All-Media-Account besitzen. Deshalb ein vorhandenes Konto und
//  keine E-Mail-Adresse — eine Adresse kann jeder erfinden. Gefunden wird es
//  über die Telefonnummer, nie über den @-Namen (Henrik 26.09.2026). Gleiche
//  Stelle: altersangabe() in app/lib/aktionen.ts.

const handleAltersangabe = handler(
  'Altersangabe',
  async (client, nutzerId, geburtsdatum, guardianNummer) => {
    const geboren = new Date(geburtsdatum);
    if (Number.isNaN(geboren.getTime())) {
      return { ok: false, fehler: 'Das Geburtsdatum ist ungültig' };
    }

    const jetzt = new Date();
    let alter = jetzt.getFullYear() - geboren.getFullYear();
    const monat = jetzt.getMonth() - geboren.getMonth();
    if (monat < 0 || (monat === 0 && jetzt.getDate() < geboren.getDate())) alter--;

    if (alter < 0 || alter > 120) {
      return { ok: false, fehler: 'Das Geburtsdatum ist unglaubwürdig' };
    }

    const brauchtFreigabe = alter < 16;
    let guardianId = null;

    if (brauchtFreigabe) {
      if (!guardianNummer) {
        return {
          ok: false,
          fehler: 'Unter 16 braucht es einen Erziehungsberechtigten mit eigenem All-Media-Konto',
        };
      }
      if (/[a-zA-Z@]/.test(String(guardianNummer))) {
        return { ok: false, fehler: 'Bitte die Telefonnummer eingeben, nicht den Benutzernamen' };
      }
      // finde_per_nummer lässt das eigene Konto aus und ist gebremst (Schema 38).
      const { data, error } = await client.rpc('finde_per_nummer', { nummer: String(guardianNummer) });
      if (error) throw error;
      if (!data) return { ok: false, fehler: 'Zu dieser Nummer gibt es kein anderes All-Media-Konto' };
      if (data.id === nutzerId) return { ok: false, fehler: 'Das eigene Konto geht nicht' };
      guardianId = data.id;
    }

    const { error } = await client
      .from('profiles')
      .update({
        geburtsdatum,
        guardian_id: guardianId,
        guardian_status: brauchtFreigabe ? 'angefragt' : 'keiner',
      })
      .eq('id', nutzerId);
    if (error) throw error;

    return { ok: true, alter, brauchtFreigabe, guardian: guardianId };
  }
);

const handleFreigabe = handler(
  'Freigabe',
  async (client, nutzerId, kindId, zustimmen) => {
    const { error } = await client
      .from('profiles')
      .update({ guardian_status: zustimmen ? 'bestaetigt' : 'abgelehnt' })
      .eq('id', kindId)
      .eq('guardian_id', nutzerId);
    if (error) throw error;
    return { ok: true, zustimmen: Boolean(zustimmen) };
  }
);

// --------------------------------------------------------- Wortfilter --
//
//  Die Liste steht in der Datenbank, damit sie sich ändern lässt, ohne App
//  und Website neu auszurollen. Die Prüfung läuft auf Wortgrenzen: sonst
//  gälte „Spastik" als Verstoß und ein medizinischer Beitrag ließe sich
//  nicht schreiben.

const handleWortfilter = handler('Wortfilter', async (client, _nutzerId, text) => {
  if (!text || !String(text).trim()) return { ok: true, treffer: null };

  const { data, error } = await client.from('filter_words').select('wort, schwere');
  if (error) throw error;

  const klein = String(text).toLowerCase();
  for (const eintrag of data || []) {
    const muster = new RegExp(
      `(^|[^a-zäöüß])${eintrag.wort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zäöüß]|$)`,
      'i'
    );
    if (muster.test(klein)) return { ok: true, treffer: eintrag };
  }
  return { ok: true, treffer: null };
});

// ------------------------------------------------------- Push-to-Talk --
//
//  Bis zum 01.09.2026 war das ein Ein/Aus-Schalter in den Einstellungen —
//  geschickt wurde damit nie etwas. Im Handbuch ist es eine Funktion: eine
//  Sprachnachricht an alle Mitglieder einer Community.

const handlePtt = handler(
  'Push-to-Talk',
  async (client, nutzerId, communityId, audioUrl, dauer, channelId) => {
    const { data, error } = await client
      .from('ptt_messages')
      .insert({
        community_id: communityId,
        channel_id: channelId || null,
        sender_id: nutzerId,
        audio_url: audioUrl,
        dauer: Math.max(0, Math.round(Number(dauer) || 0)),
      })
      .select('id, created_at')
      .single();
    if (error) throw error;
    return { ok: true, id: data.id, zeit: data.created_at };
  }
);

// ------------------------------------------- Livestream: Kommentare, Spenden

const handleStreamKommentar = handler(
  'Streamkommentar',
  /*
   * Nachtrag 4.3c (11.10.2026): `antwortAuf` = Live-Kommentar, auf den
   * geantwortet wird (stream_comments.reply_to, Schema 92). Fehlt die Spalte
   * noch, ohne Bezug und `ohneBezug`. Gleich in app/lib/aktionen.ts.
   */
  async (client, nutzerId, postId, text, antwortAuf = null) => {
    if (!text || !String(text).trim()) return { ok: false, fehler: 'Leerer Kommentar' };
    const zeile = { post_id: postId, user_id: nutzerId, text: String(text).trim() };
    if (antwortAuf) zeile.reply_to = antwortAuf;
    const anlegen = () => client.from('stream_comments').insert(zeile).select('id, created_at').single();
    let { data, error } = await anlegen();
    let ohneBezug = false;
    if (error && antwortAuf && Kommentar.fehltSpalte(error)) {
      delete zeile.reply_to;
      ohneBezug = true;
      ({ data, error } = await anlegen());
    }
    if (error) throw error;
    return { ok: true, id: data.id, zeit: data.created_at, ohneBezug };
  }
);

/*
 * Eine Spende absenden — seit Kasten 13 nur noch über `spende_senden`.
 *
 * Die Datenbankfunktion prüft Betrag, Empfänger, Zahlungsmethode und den
 * persönlichen Spendencode (fünf Fehlversuche → 15 Minuten Sperre) und trägt
 * erst dann ein. Der direkte INSERT in `donations` ist zu (Schema
 * 72_zahlung_spendencode). Die Antwort trägt `grund` weiter, damit das
 * Spendenblatt weiß, ob es nach Code oder Methode fragen muss.
 *
 * Eine echte Zahlung läuft noch nicht: die Spende steht als „vorgemerkt" in
 * der Datenbank, bis ein Zahlungsdienst angeschlossen ist.
 */
const handleSpende2 = handler(
  'Spende',
  async (client, nutzerId, empfaengerId, betragCent, postId, nachricht, code, methodeId) => {
    const betrag = Math.round(Number(betragCent));
    if (Zahlung.betragPruefe(betrag)) return { ok: false, grund: 'betrag', fehler: Zahlung.grundText('betrag') };
    if (empfaengerId === nutzerId) return { ok: false, grund: 'selbst', fehler: Zahlung.grundText('selbst') };
    if (!code) return { ok: false, grund: 'kein_code', fehler: Zahlung.grundText('kein_code') };

    const { data, error } = await client.rpc('spende_senden', {
      p_empfaenger: empfaengerId,
      p_betrag_cent: betrag,
      p_code: String(code),
      p_methode: methodeId || null,
      p_post: postId || null,
      p_nachricht: nachricht || '',
    });
    if (error) throw error;
    if (!data?.ok) {
      return { ok: false, grund: data?.grund, verbleibend: data?.verbleibend, fehler: Zahlung.grundText(data?.grund, data?.verbleibend) };
    }
    return { ok: true, id: data.id, zahlungsstatus: data.zahlungsstatus };
  }
);

// ------------------------------------------------------ Standortanfrage --

const handleStandortAnfrage = handler(
  'Standortanfrage',
  async (client, nutzerId, chatId, zielId) => {
    const { data, error } = await client
      .from('location_requests')
      .insert({ chat_id: chatId, sender_id: nutzerId, ziel_id: zielId })
      .select('id, created_at')
      .single();
    if (error) throw error;
    return { ok: true, id: data.id };
  }
);

/*
 * `stunden` begrenzt die Freigabe. Ohne Angabe gilt sie ohne Frist — beides
 * steht so im Handbuch.
 */
const handleStandortAntwort = handler(
  'Standortantwort',
  async (client, nutzerId, anfrageId, annehmen, stunden) => {
    const { error } = await client
      .from('location_requests')
      .update({
        zustand: annehmen ? 'angenommen' : 'abgelehnt',
        bis_at:
          annehmen && stunden
            ? new Date(Date.now() + Number(stunden) * 3600000).toISOString()
            : null,
      })
      .eq('id', anfrageId)
      .eq('ziel_id', nutzerId);
    if (error) throw error;
    return { ok: true, angenommen: Boolean(annehmen) };
  }
);


/**
 * Gesehene Beitraege vermerken — die Grundlage des spaeteren Feed-Rankings.
 *
 * Das Gegenstueck in der App ist `impressionenVermerken()` in
 * `app/lib/aktionen.ts`; gemessen wird auf beiden Seiten mit denselben
 * Zahlen (60 Prozent Flaeche, mindestens eine Sekunde), damit eine Sichtung
 * im Browser dasselbe bedeutet wie eine in der App.
 *
 * Der Betrachter wird nicht mitgeschickt: die Datenbankfunktion nimmt ihn
 * aus `auth.uid()`. Wer ihn setzen duerfte, koennte sich Sichtungen unter
 * fremdem Namen ausdenken und damit spaeter das Ranking faerben — die Lehre
 * aus Fund 11 der Sicherheitspruefung.
 */
const handleImpressionen = handler('Sichtungen', async (client, nutzerId, eintraege) => {
  const liste = Array.isArray(eintraege) ? eintraege : [];
  const sauber = liste
    .filter((e) => e && typeof e.beitrag === 'string')
    .slice(0, 100)
    .map((e) => ({
      beitrag: e.beitrag,
      dauer: Math.round(Number(e.dauer) || 0),
      herkunft: typeof e.herkunft === 'string' ? e.herkunft : 'feed',
    }));

  if (sauber.length === 0) return { ok: true, vermerkt: 0 };

  const { data, error } = await client.rpc('impressionen_vermerken', { eintraege: sauber });
  if (error) throw error;
  return { ok: true, vermerkt: Number(data ?? 0) };
});

module.exports = {
  fuerMenschen,
  handleEinladungSpeichern,
  handleEinladungAnnehmen,
  handleUpdateProfile,
  handleFollowUser,
  handleFolgeanfrageAnnehmen,
  handleFolgeanfrageAblehnen,
  handleAcceptContactRequest,
  handleChatAction,
  handleLeaveChat,
  handleClearChat,
  handleStarMessage,
  handleCreateGroup,
  handleChatMit,
  handleFindPerson,
  handlePersonPerNutzername,
  handleAddContact,
  handleBeitrittAnfrage,
  handleBeitrittsanfrageEntscheiden,
  handleMitglieder,
  handlePersonenSuchen,
  freundschaftenLaden,
  handleFreundschaftSchritt,
  handleFreundschaftAblehnen,
  handleAcceptRequest,
  handleMessengerAnfragen,
  handleMessengerAnfrageBeantworten,
  handleContactFavorite,
  handleContactEdit,
  handleAnrufNotieren,
  handleAnrufStarten,
  handleNotifyPost,
  handleShareToChats,
  handleShareToCommunities,
  handleStoryReply,
  handleStoryChat,
  handleCreateChannel,
  handleSendChannelMessage,
  handleProfilListe,
  handleSammlungLoeschen,
  handleSpende,
  handleLivestream,
  handleStreamEnde,
  istNummer,
  handleSendMessage,
  kryptoFakten,
  handleMarkChatAsRead,
  handleCreatePost,
  handleCreateVideo,
  handleDeleteContent,
  handleLikeContent,
  handleSaveContent,
  handleRepostContent,
  handleShareContent,
  handleCreateComment,
  handleLikeComment,
  handleDeleteComment,
  handleCreateStory,
  handleCreateStoryBearbeitet,
  handleLikeStory,
  handleViewStory,
  handleCreateCommunity,
  handleJoinCommunity,
  handleCommunityStumm,
  handlePttBenachrichtigung,
  handleEinstellung,
  handleProfilAufruf,
  handleReportContent,
  handleInhaltMelden,
  handleMeineMeldungen,
  handleKontostatus,
  handleWidersprechen,
  handleModerationMeldungen,
  handleMeldungEntscheiden,
  handleModerationBeschwerden,
  handleBeschwerdeEntscheiden,
  handleModerationZahlen,
  handleModerationMedium,
  handleArt18Vermerken,
  handleBegruendungNachsenden,
  handleSperreNachtragen,
  handleMediumVermerken,
  belegOhneMedien,
  handleBlockSetzen,
  handleBlockBeziehungen,
  handleMuteUser,
  handleMarkNotificationRead,
  handleMarkAllNotificationsRead,
  handleMarkChatFavorite,

  // Handbuch-Abgleich 01.09.2026
  handleInsightSenden,
  handleInsightGesehen,
  handleInsightSpeichern,
  handleInsightWiederholen,
  handleInsightZiel,
  handleNachrichtBearbeiten,
  handleNachrichtZuruecknehmen,
  handleNachrichtWeiterleiten,
  handleNachrichtReaktion,
  handleUmfrageAnlegen,
  handleUmfrageStimmen,
  handleSichtbarkeit,
  handleSichtbarkeitAusnahme,
  handleStoryInVideos,
  handleAltersangabe,
  handleFreigabe,
  handleWortfilter,
  handlePtt,
  handleStreamKommentar,
  handleSpende2,
  handleStandortAnfrage,
  handleStandortAntwort,
  handleImpressionen,
};
