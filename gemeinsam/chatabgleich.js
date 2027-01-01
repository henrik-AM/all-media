/**
 * All Media — Chats auf dem Laufenden halten, einmal für App und Website.
 *
 * WARUM ES DAS GIBT (Kasten 27, 06.10.2026)
 *
 * Henrik: „Nutzer A schreibt ‚cxv', bei Nutzer B kommt ‚cwkdew' an." In der
 * Datenbank stand die richtige Nachricht — verfälscht wurde nichts. Was B
 * sah, war eine ÄLTERE Nachricht: der Stand von dem Augenblick, in dem B
 * die Seite oder den Chat zuletzt geladen hatte. Belegt an vier Stellen:
 *
 *   1. Ein offener Chat lud seinen Verlauf genau einmal (ChatDetailScreen,
 *      Effekt auf [chat.id]; Website: openChat → nachrichtenHolen). Weder
 *      App noch Website hatten ein Abo, eine Abfrage im Takt oder ein
 *      Neuladen beim Zurückkehren in die App. Was A danach schrieb, kam bei
 *      B nie an, solange B den Chat offen hatte.
 *   2. Die Chatliste der App übernahm beim Neuladen nur NEUE Chats
 *      (App.tsx, Effekt auf [daten.chats]). Vorschau, Uhrzeit und
 *      Ungelesen-Zahl eines vorhandenen Chats blieben auf dem Stand des
 *      App-Starts — auch nach dem Herunterziehen. B sah dort A's vorletzte
 *      Nachricht, A selbst übrigens auch.
 *   3. Die Chatliste der Website wurde nur beim Start und nach einzelnen
 *      eigenen Handlungen neu geholt.
 *   4. Ungelesen hing an chat_members.is_read, und das setzte bei einer
 *      neuen Nachricht niemand auf false. Schema 81 (Kasten 27) macht das
 *      jetzt in der Datenbank.
 *
 * Hier steht, was beide Seiten dafür gleich rechnen müssen: wie oft gefragt
 * wird, woran man erkennt, dass sich etwas geändert hat, und wie ein frisch
 * geladener Stand mit dem zusammengeht, was schon auf dem Bildschirm steht.
 * Die Abfragen selbst macht jede Seite mit ihrem eigenen Client.
 *
 * WARUM KEIN REALTIME-ABO ALLEIN
 *
 * Ein Abo fällt still aus — Funkloch, App im Hintergrund, Expo Go nach dem
 * Neuladen — und dann ist B wieder genau da, wo Henrik ihn gefunden hat. Die
 * Abfrage im Takt kann nicht still ausfallen. Sie fragt erst einen kleinen
 * „Stand" (Kennungen und Zeitstempel, ein paar hundert Byte) und lädt den
 * Verlauf nur, wenn der sich geändert hat — das hält den Verbrauch klein
 * (Supabase-Egress, siehe Projektnotiz vom 13.09.2026).
 *
 * KLINGEL (Allgemeines Feedback 21.10.2026, Kasten AF 1, Schema 100)
 *
 * Henrik: „Chats werden zwischen echten Nutzern nicht richtig synchronisiert."
 * Vier Sekunden Takt fühlen sich zu zweit nicht wie „sofort" an, und eine
 * Reaktion änderte den Stand gar nicht — sie kam erst mit der nächsten
 * Nachricht an. Bis hierher stand an dieser Stelle auch, `messages` sei in
 * der Realtime-Veröffentlichung; seit Schema 95 (17.10.) ist die leer.
 *
 * Jetzt klingelt die Datenbank (Schema 100) auf privaten Realtime-Kanälen:
 * `chat:<id>`, `kanal:<id>`, `nutzer:<id>`. Die Klingel trägt keinen Inhalt;
 * wer sie hört, sieht sofort auf dem gewohnten Weg nach. Die Abfrage im Takt
 * bleibt darunter, solange die Klingel verbunden ist nur seltener
 * (`faellig`). Nach jedem (Wieder-)Verbinden wird einmal nachgesehen — was in
 * der Lücke geschah, kam ohne Klingel.
 *
 * UMD-HÜLLE
 *
 * Wie die anderen Bausteine: Node und Metro über module.exports, Browser über
 * window.ChatAbgleich. Eingetragen in UMD_BAUSTEINE (app/test/_modulquelle.js).
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.ChatAbgleich = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Wie oft ein OFFENER Chat nachsieht. Vier Sekunden fühlen sich wie „sofort" an. */
  var INTERVALL_CHAT_MS = 4000;

  /** Wie oft die Chatliste nachsieht. Sie zeigt nur Vorschau und Zähler. */
  var INTERVALL_LISTE_MS = 10000;

  /**
   * Wie viele der jüngsten Nachrichten der Stand umfasst. Eine neue Nachricht
   * ist immer die jüngste; Bearbeiten, Zurücknehmen und Lesebestätigung
   * betreffen fast immer eine der letzten. Dreißig Zeilen à vier kurze
   * Spalten sind ein paar hundert Byte.
   */
  var STAND_ZEILEN = 30;

  /**
   * Wie oft nachgesehen wird, solange die Klingel verbunden ist. Die Klingel
   * meldet jede Änderung sofort; der Takt fängt nur, was sie verpasst.
   */
  var INTERVALL_CHAT_MIT_KLINGEL_MS = 30000;
  var INTERVALL_LISTE_MIT_KLINGEL_MS = 60000;

  /**
   * Klingeln, die so kurz nacheinander kommen, werden zu einem Nachsehen
   * zusammengefasst — eine neue Nachricht klingelt beim Empfänger zweimal in
   * der Liste (Nachricht und Ungelesen, Schema 81), „gelesen" oft zugleich
   * mit einer Antwort.
   */
  var KLINGEL_BUENDELN_MS = 250;

  /** Die Spalten der Standabfrage auf `messages` (Kanäle: ohne Lesen). */
  var STAND_SPALTEN = 'id, created_at, edited_at, deleted_at, read_at';
  // reaktion_am (Schema 200): wann zuletzt jemand reagiert hat; die Reaktionen selbst braucht der Stand dort nicht.
  var STAND_SPALTEN_KANAL = 'id, created_at, edited_at, deleted_at, reaktion_am';

  function wert(x) {
    return x === null || x === undefined ? '' : String(x);
  }

  /**
   * Der Stand eines Verlaufs — ein Text, der sich genau dann ändert, wenn
   * eine Nachricht dazukommt, bearbeitet, zurückgenommen oder gelesen wird
   * oder (Kasten AF 1) eine Reaktion dazukommt, wechselt oder wegfällt.
   * `reaktionen`: Zeilen aus `message_reactions` zu den Standzeilen (Kanäle: `reaktion_am` an der Zeile)
   * (message_id, user_id, emoji); fehlt das Feld, zählen sie nicht mit.
   */
  function stand(zeilen, reaktionen) {
    var n = (zeilen || [])
      .map(function (z) {
        return [wert(z.id), wert(z.edited_at), wert(z.deleted_at), wert(z.read_at)]
          .concat(z.reaktion_am ? [wert(z.reaktion_am)] : []).join('|');
      })
      .join(';');
    if (!reaktionen) return n;
    var r = reaktionen
      .map(function (z) {
        return [wert(z.message_id), wert(z.user_id), wert(z.emoji)].join('|');
      })
      .sort()
      .join(';');
    return n + '#' + r;
  }

  /**
   * Ist eine Abfrage im Takt fällig? Ohne Klingel immer (der Takt selbst ist
   * INTERVALL_CHAT_MS bzw. INTERVALL_LISTE_MS); mit verbundener Klingel erst,
   * wenn die letzte Abfrage INTERVALL_…_MIT_KLINGEL_MS her ist.
   * `art`: 'chat' oder 'liste'.
   */
  function faellig(art, klingelVerbunden, letzteAbfrage, jetzt) {
    if (!klingelVerbunden || !letzteAbfrage) return true;
    var takt = art === 'liste' ? INTERVALL_LISTE_MIT_KLINGEL_MS : INTERVALL_CHAT_MIT_KLINGEL_MS;
    return jetzt - letzteAbfrage >= takt;
  }

  /** Thema des privaten Klingelkanals: 'chat', 'kanal' oder 'nutzer' + Kennung. */
  function klingelThema(art, kennung) {
    return art + ':' + kennung;
  }

  /**
   * Die Klingel eines Themas hören (Schema 100), für App und Website gleich —
   * beide haben einen supabase-js-Client mit Sitzung.
   *
   *   beiKlingel()           — etwas hat sich geändert: jetzt nachsehen.
   *                            Auch nach jedem (Wieder-)Verbinden.
   *   beiZustand(verbunden)  — für `faellig`: ist die Klingel gerade da?
   *
   * Gibt eine Abmeldefunktion zurück. Ohne Client oder ohne Realtime (alte
   * Bibliothek, Attrappe) bleibt es still bei der Abfrage im Takt.
   */
  function klingelHoeren(client, thema, beiKlingel, beiZustand) {
    var zustand = typeof beiZustand === 'function' ? beiZustand : function () {};
    if (!client || typeof client.channel !== 'function') {
      zustand(false);
      return function () {};
    }
    var aus = false;
    var uhr = null;
    var kuvert = false;
    var klingeln = function (ereignis) {
      if (ereignis && ereignis.payload && ereignis.payload.art === 'kuvert') kuvert = true;
      if (aus) return;
      if (uhr !== null) return;
      uhr = setTimeout(function () {
        uhr = null;
        var art = kuvert ? 'kuvert' : undefined;
        kuvert = false;
        if (!aus) beiKlingel(art);
      }, KLINGEL_BUENDELN_MS);
    };
    var kanal = null;
    var wiederholung = null;
    var wartezeit = 1000;

    function wiederVerbinden() {
      if (aus || wiederholung !== null) return;
      wiederholung = setTimeout(function () {
        wiederholung = null;
        verbinden();
      }, wartezeit);
      wartezeit = Math.min(60000, wartezeit * 2);
    }

    function entfernen() {
      var alt = kanal;
      kanal = null;
      if (!alt) return Promise.resolve();
      try {
        return Promise.resolve(client.removeChannel(alt)).catch(function () {});
      } catch (_) {
        return Promise.resolve();
      }
    }

    function abonnieren(aktuell) {
      if (aus || kanal !== aktuell) return;
      aktuell.subscribe(function (status) {
        if (aus || kanal !== aktuell) return;
        var verbunden = status === 'SUBSCRIBED';
        zustand(verbunden);
        if (verbunden) {
          wartezeit = 1000;
          klingeln();
        } else if (status === 'CLOSED') {
          // Einen endgültig geschlossenen Kanal hat das SDK entfernt.
          kanal = null;
          wiederVerbinden();
        } else if (status === 'CHANNEL_ERROR') {
          // Ältere SDKs wiederholen einen vom Server abgelehnten Join nicht.
          entfernen().then(wiederVerbinden);
        }
      });
    }

    function startFehlgeschlagen(aktuell) {
      if (aus || kanal !== aktuell) return;
      clearTimeout(uhr);
      uhr = null;
      kuvert = false;
      zustand(false);
      entfernen().then(wiederVerbinden);
    }

    function verbinden() {
      if (aus) return;
      try {
        var aktuell = client.channel(thema, { config: { private: true } });
        kanal = aktuell;
        aktuell.on('broadcast', { event: 'klingel' }, function (ereignis) {
          if (kanal === aktuell) klingeln(ereignis);
        });
        // Ältere Browser-SDKs brauchen das Sitzungstoken vor dem privaten Join.
        if (client.auth && client.realtime && typeof client.auth.getSession === 'function' &&
            typeof client.realtime.setAuth === 'function') {
          Promise.resolve().then(function () {
            if (aus || kanal !== aktuell) return;
            return client.auth.getSession();
          }).then(function (r) {
            if (aus || kanal !== aktuell) return;
            if (r.error || !r.data || !r.data.session || !r.data.session.access_token) throw Error('Keine Klingelsitzung');
            return client.realtime.setAuth(r.data.session.access_token);
          }).then(function () {
            abonnieren(aktuell);
          }).catch(function () {
            startFehlgeschlagen(aktuell);
          });
        } else abonnieren(aktuell);
      } catch (_) {
        startFehlgeschlagen(kanal);
      }
    }

    verbinden();
    return function () {
      aus = true;
      clearTimeout(uhr);
      clearTimeout(wiederholung);
      entfernen();
      zustand(false);
    };
  }

  /**
   * Der Stand einer Chatliste — Mitgliedschaften (gelesen, archiviert …) und
   * je Chat die jüngste Nachricht.
   */
  function listenStand(mitglieder, letzte) {
    var m = (mitglieder || [])
      .map(function (z) {
        return [
          wert(z.chat_id),
          z.is_read ? 1 : 0,
          z.is_archived ? 1 : 0,
          z.is_muted ? 1 : 0,
          // Ohne diese drei merkte die Liste nie, dass Mitteilungen, Sperre
          // oder Favorit umgeschaltet wurden (Chatoptionen, 10.11.2026).
          z.notifications_off ? 1 : 0,
          z.is_locked ? 1 : 0,
          z.is_favorite ? 1 : 0,
          wert(z.geleert_bis),
          wert(z.stumm_bis),
        ].join('|');
      })
      .sort()
      .join(';');
    var n = (letzte || [])
      .map(function (z) {
        return [wert(z.chat_id), wert(z.id), wert(z.edited_at), wert(z.deleted_at)].join('|');
      })
      .sort()
      .join(';');
    return m + '#' + n;
  }

  /**
   * Was an einer Nachricht sichtbar ist. Ändert sich davon etwas, muss neu
   * gezeichnet werden; sonst nicht (sonst springt die Liste alle vier
   * Sekunden und ein offenes Menü geht zu).
   */
  function fingerabdruck(m) {
    if (!m) return '';
    return JSON.stringify([
      m.id,
      m.text,
      Boolean(m.read),
      Boolean(m.bearbeitet),
      m.bearbeitetAm || null,
      Boolean(m.zurueckgenommen),
      Boolean(m.vomErsteller),
      // AR-04: wird die Kennzeichnung „Absender nicht prüfbar" erst beim
      // nächsten Nachsehen klar, muss die Blase neu gezeichnet werden.
      Boolean(m.nichtPruefbar),
      Boolean(m.kuvertFehlt),
      // Ein nachträglich geöffnetes Kuvert eines Antwort-/Zitatbezugs
      // muss auch bei unverändertem Haupttext neu gezeichnet werden.
      m.antwortAuf ? [m.antwortAuf.id, m.antwortAuf.text, m.antwortAuf.autor, Boolean(m.antwortAuf.kuvertFehlt), Boolean(m.antwortAuf.vomErsteller)] : null,
      m.zitat ? [m.zitat.id, m.zitat.text, m.zitat.autor, Boolean(m.zitat.kuvertFehlt)] : null,
      m.reaktionen || [],
      m.media || null,
      m.datei ? m.datei.name : null,
      m.anruf ? [m.anruf.status, m.anruf.dauer] : null,
    ]);
  }

  /** So viele Nachrichten holt ein Abruf (lib/daten.ts, ladeNachrichten). */
  var VERLAUF_FENSTER = 500;

  /** Liegt `a` im Verlauf vor `b`? `zeitpunkt` kommt immer im selben ISO-Format aus der Datenbank. */
  function istAelter(a, b) {
    return a.zeitpunkt < b.zeitpunkt || (a.zeitpunkt === b.zeitpunkt && a.id < b.id);
  }

  /**
   * Einen frisch geladenen Verlauf mit dem auf dem Bildschirm zusammenlegen.
   *
   * Die Datenbank ist die Wahrheit. Stehen bleibt nur, was die Datenbank
   * noch gar nicht kennen KANN: Nachrichten mit `lokal: true` — die eben
   * selbst gesendete, wenn die Abfrage schon vor dem Senden losging, und die
   * Einträge, die die App selbst beilegt (Teilen, Kameraaufnahme). Sie
   * bleiben in ihrer Reihenfolge hinten stehen, bis die Datenbank sie unter
   * derselben Kennung liefert.
   *
   * Gibt `lokal` UNVERÄNDERT zurück (dasselbe Objekt), wenn sich nichts
   * Sichtbares geändert hat — die Oberfläche kann daran erkennen, dass sie
   * nicht neu zeichnen muss.
   */
  function nachrichtenAbgleichen(lokal, frisch) {
    var alt = lokal || [];
    var vorher = {};
    alt.forEach(function (m) { if (m) vorher[m.id] = m; });
    // Reaktionen nicht vollständig geladen: Was schon dasteht, bleibt bis zum nächsten Versuch stehen.
    var neu = (frisch || []).map(function (m) {
      var v = m.reaktionenOffen && vorher[m.id];
      return v ? Object.assign({}, m, { reaktionen: v.reaktionen }) : m;
    });
    var bekannt = {};
    for (var i = 0; i < neu.length; i++) bekannt[neu[i].id] = true;
    /*
     * Kasten 3 (Dezember 2026): `frisch` ist höchstens das jüngste Fenster.
     * Ist es voll, bleibt stehen, was davor schon geladen war (Sprung zu einer
     * alten Nachricht, Suche) — sonst risse der nächste Takt sie wieder weg.
     * Ist es NICHT voll, zeigt es den ganzen Verlauf: Dann ist alles Ältere
     * geleert oder gelöscht. Ohne eine gemeinsame Nachricht läge eine Lücke
     * dazwischen; dann gilt nur das Frische.
     */
    if (neu.length >= VERLAUF_FENSTER && neu[0].zeitpunkt && alt.some(function (m) { return m && bekannt[m.id]; })) {
      var grenze = neu[0];
      neu = alt.filter(function (m) {
        return m && !bekannt[m.id] && m.zeitpunkt && istAelter(m, grenze);
      }).concat(neu);
    }
    for (var j = 0; j < alt.length; j++) {
      var m = alt[j];
      if (m && m.lokal && !bekannt[m.id]) neu.push(m);
    }
    if (neu.length !== alt.length) return neu;
    for (var k = 0; k < neu.length; k++) {
      if (fingerabdruck(neu[k]) !== fingerabdruck(alt[k])) return neu;
    }
    return alt;
  }

  /**
   * Unterthema: Der Bezug einer Antwort zeigt, was das Original jetzt sagt. Wird ein altes Original
   * bearbeitet oder zurückgenommen, lädt nur dessen Zeile nach; die Antworten darunter behielten
   * sonst den alten Wortlaut. War das Original beim Laden der Antwort noch nicht da (`fehlt`) und ist es
   * jetzt geladen, kommt auch sein Name dazu: `autorVon(original)`. Ohne Änderung kommt dieselbe Liste zurück.
   */
  function bezuegeNachziehen(liste, autorVon) {
    var nach = {};
    (liste || []).forEach(function (m) { nach[m.id] = m; });
    var anders = false;
    var neu = (liste || []).map(function (m) {
      var o = m.antwortAuf ? nach[m.antwortAuf.id] : null;
      if (!o) return m;
      var text = o.zurueckgenommen ? '' : o.text || (o.media ? 'Anhang' : '');
      if (!m.antwortAuf.fehlt && text === (m.antwortAuf.text || '') && Boolean(o.vomErsteller) === Boolean(m.antwortAuf.vomErsteller)) return m;
      anders = true;
      return Object.assign({}, m, { antwortAuf: Object.assign({}, m.antwortAuf, {
        text: text,
        vomErsteller: o.vomErsteller || undefined,
        autor: m.antwortAuf.fehlt ? (autorVon ? autorVon(o) : '') : m.antwortAuf.autor,
        fehlt: undefined,
      }) });
    });
    return anders ? neu : liste;
  }

  /**
   * Welche Kennungen in `neu` fremde Nachrichten sind, die in `alt` fehlten.
   * Danach richtet sich, ob der offene Chat als gelesen vermerkt wird und ob
   * er nach unten rollt.
   */
  function neueFremde(alt, neu, istEigene) {
    var vorher = {};
    (alt || []).forEach(function (m) {
      vorher[m.id] = true;
    });
    return (neu || []).filter(function (m) {
      return !vorher[m.id] && !istEigene(m);
    });
  }

  /**
   * Die Felder einer Chatzeile, bei denen die Datenbank gewinnt.
   *
   * Bis zum 06.10.2026 gewann bei vorhandenen Chats immer der lokale Stand
   * (App.tsx) — damit blieb die Vorschau auf dem Stand des App-Starts. Die
   * eigenen Schalter (archiviert, stumm, Favorit, gesperrt, Mitteilungen)
   * bleiben weiter lokal: sie werden sofort umgelegt und dann geschrieben,
   * und eine Abfrage, die in dieses Fenster fällt, würde sie sonst kurz
   * zurückspringen lassen.
   */
  var INHALT = [
    'name',
    'preview',
    'previewMedia',
    'time',
    // „In Fotos speichern“ erkennt daran neue Nachrichten.
    'letzteNachricht',
    'unreadCount',
    'requestState',
    'messengerAnfrage',
    'verschluesselt',
    'memberIds',
    'userId',
    // Kasten 4 (Dezember 2026): Diese Einstellungen kommen immer aus der
    // Datenbank, sonst zeigte die Liste nach dem Umschalten den alten Stand.
    'muted',
    'stummBis',
    'favorit',
    'gesperrt',
    'mitteilungenAus',
    'datenschutz',
  ];

  /**
   * Die Chatliste der App mit dem frisch geladenen Stand zusammenlegen.
   *
   * Reihenfolge: wie die Datenbank sie liefert (jüngste Nachricht oben).
   * Chats, die nur lokal stehen (vorweggenommen, noch ohne Datenbankzeile),
   * bleiben oben stehen — so wie bisher.
   */
  function chatlisteAbgleichen(lokal, frisch) {
    var alt = lokal || [];
    var nachId = {};
    alt.forEach(function (c) {
      nachId[c.id] = c;
    });
    var imFrischen = {};
    var zusammen = (frisch || []).map(function (f) {
      imFrischen[f.id] = true;
      var l = nachId[f.id];
      if (!l) return f;
      var ergebnis = {};
      var schluessel;
      for (schluessel in l) ergebnis[schluessel] = l[schluessel];
      for (var i = 0; i < INHALT.length; i++) {
        if (Object.prototype.hasOwnProperty.call(f, INHALT[i])) ergebnis[INHALT[i]] = f[INHALT[i]];
      }
      return ergebnis;
    });
    var nurLokal = alt.filter(function (c) {
      return !imFrischen[c.id];
    });
    var neu = nurLokal.concat(zusammen);

    // Unverändert: dasselbe Feld zurück, damit React nicht neu zeichnet.
    if (neu.length === alt.length) {
      var gleich = true;
      for (var k = 0; k < neu.length && gleich; k++) {
        if (neu[k].id !== alt[k].id) gleich = false;
        else {
          for (var j = 0; j < INHALT.length; j++) {
            if (JSON.stringify(neu[k][INHALT[j]]) !== JSON.stringify(alt[k][INHALT[j]])) {
              gleich = false;
              break;
            }
          }
        }
      }
      if (gleich) return alt;
    }
    return neu;
  }

  /**
   * Die jüngsten `grenze` Zeilen in zeitlicher Reihenfolge.
   *
   * Beide Seiten holten bis zum 06.10.2026 `order(created_at asc).limit(500)`
   * — also die ÄLTESTEN 500. Ab der 501. Nachricht kam in einem Chat nichts
   * Neues mehr an. Jetzt wird absteigend geholt und hier umgedreht.
   */
  function chronologisch(zeilenAbsteigend) {
    return (zeilenAbsteigend || []).slice().reverse();
  }

function offeneKuvertIds(nachrichten) {
  const ids = [];
  for (const n of nachrichten || []) {
    for (const z of [n, n?.antwortAuf, n?.zitat]) {
      if (z?.kuvertFehlt && z.id && !ids.includes(z.id)) ids.push(z.id);
    }
  }
  return ids;
}


  /** Offene Kuverte, die laut Stand inzwischen da sind (kuvertStandHolen): Diese Nachrichten neu laden. */
  function kuverteDa(staende) {
    var da = new Set();
    (staende || []).forEach(function (s) {
      var teil = String(s).split('|kuverts:')[1] || '';
      teil.split(',').forEach(function (k) { if (k.slice(-2) === ':1') da.add(k.slice(0, -2)); });
    });
    return da;
  }

  /** Pro Anfrage maximal 500 IDs; Bezugszeilen können den Verlauf verdoppeln. */
  function kuvertBloecke(ids) {
    var alle = Array.from(new Set(ids || [])).sort();
    var bloecke = [];
    for (var i = 0; i < alle.length; i += 500) bloecke.push(alle.slice(i, i + 500));
    return bloecke.length ? bloecke : [[]];
  }

  return {
    INTERVALL_CHAT_MS: INTERVALL_CHAT_MS,
    INTERVALL_LISTE_MS: INTERVALL_LISTE_MS,
    offeneKuvertIds: offeneKuvertIds,
    kuvertBloecke: kuvertBloecke,
    kuverteDa: kuverteDa,
    INTERVALL_CHAT_MIT_KLINGEL_MS: INTERVALL_CHAT_MIT_KLINGEL_MS,
    INTERVALL_LISTE_MIT_KLINGEL_MS: INTERVALL_LISTE_MIT_KLINGEL_MS,
    KLINGEL_BUENDELN_MS: KLINGEL_BUENDELN_MS,
    STAND_ZEILEN: STAND_ZEILEN,
    STAND_SPALTEN: STAND_SPALTEN,
    STAND_SPALTEN_KANAL: STAND_SPALTEN_KANAL,
    stand: stand,
    faellig: faellig,
    klingelThema: klingelThema,
    klingelHoeren: klingelHoeren,
    listenStand: listenStand,
    fingerabdruck: fingerabdruck,
    nachrichtenAbgleichen: nachrichtenAbgleichen,
    bezuegeNachziehen: bezuegeNachziehen,
    neueFremde: neueFremde,
    chatlisteAbgleichen: chatlisteAbgleichen,
    chronologisch: chronologisch,
    VERLAUF_FENSTER: VERLAUF_FENSTER,
    istAelter: istAelter,
  };
});
