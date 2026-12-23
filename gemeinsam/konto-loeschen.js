/**
 * All Media — Konto löschen, wie App und Website es beide ablaufen lassen.
 *
 * WARUM ES DAS GIBT
 *
 * Bis zum 22.10.2026 zeigte „Konto löschen" in beiden Oberflächen nur
 * „Löschauftrag vorgemerkt". Gelöscht wurde nichts. Das verletzt DSGVO
 * Art. 17, und Apple (App Review 5.1.1 v) wie Google Play lassen eine App
 * mit Konten nur zu, wenn sich das Konto in der App selbst löschen lässt
 * (Auftrag Recht/Sicherheit 21.10., Kasten RS 2).
 *
 * DER ABLAUF (seit Schema 177, 23.12.2026)
 *
 *   1. Passwort erneut bestätigen (wer das Handy kurz unbeaufsichtigt
 *      liegen lässt, verliert nicht sein Konto). Mit Zwei-Faktor gehört der
 *      Code dazu: Die neue Passwort-Sitzung ist erst aal1 und bekäme in der
 *      Datenbank nichts (Schema 141). Darum wird VOR dem Anmelden danach
 *      gefragt — bis zum 23.12.2026 scheiterte das Löschen dort mit „Keine
 *      Verbindung".
 *   2. konto_loeschen_probe() — Trockenlauf des Datenbankteils, danach
 *      zurückgerollt. Fehlt die Funktion → abbrechen.
 *   3. konto_loeschen('LOESCHEN') — löscht auth.users, alles Weitere fällt
 *      per cascade. In derselben Transaktion merkt die Datenbank alle Dateien
 *      zum Löschen vor (medien_loeschauftraege, Schema 177).
 *   4. Den Server anstoßen, die Dateien jetzt zu entfernen. Bleibt das aus,
 *      holt er es beim Start und stündlich nach (web/server/loeschauftraege.js).
 *   5. Abmelden.
 *
 * Bis zum 23.12.2026 löschte der Client die Dateien selbst, vor dem Konto.
 * Das ging für Dateien bei Bunny und für Beitragsdateien nie (Fund A10).
 *
 * Die Schritte baut schritteFuer() aus einem supabase-js-Client — App und
 * Website benutzen denselben Weg (Website: Anmeldung.aufbauen()). Das
 * Passwort geht dabei nur an Supabase, nie an den eigenen Server. Abmelden
 * reicht die Oberfläche herein: Sie muss das Konto auch aus ihrer Kontoliste
 * nehmen. Reihenfolge und Texte stehen nur hier.
 *
 * WER DIESELBE REGEL KENNT
 *
 * `public.konto_loeschen` (SUPABASE_SCHEMA_177_konto_loeschen_medien.sql) und
 * `public.gesperrte_nummer_pruefen` (SUPABASE_SCHEMA_103_konto_loeschen_auskunft.sql). Wer hier einen Grund
 * ergänzt, ergänzt ihn dort mit.
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    // Node und Metro.
    module.exports = factory();
  } else {
    // Browser: als eigenes <script> eingebunden.
    global.KontoLoeschen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Das Wort, das konto_loeschen() als zweite Sicherung verlangt. */
  var WORT = 'LOESCHEN';

  var GRUENDE = {
    passwort: 'Das Passwort stimmt nicht',
    nicht_angemeldet: 'Bitte melde dich erneut an',
    bestaetigung: 'Bitte bestätige das Löschen',
    testkonto: 'Prüf- und Testkonten lassen sich nicht löschen',
    medien: 'Einige deiner Fotos und Videos ließen sich nicht entfernen. Bitte versuche es noch einmal',
    datenbank: 'Dein Konto lässt sich gerade nicht löschen. Es wurde nichts gelöscht. Schreib uns über „Problem melden"',
    noch_nicht: 'Konto löschen ist noch nicht freigeschaltet. Schreib uns über „Problem melden", dann löschen wir dein Konto von Hand',
    netz: 'Keine Verbindung — es wurde nichts gelöscht',
    unklar: 'Die Verbindung ist beim Löschen abgebrochen. Ob dein Konto gelöscht ist, steht noch nicht fest. Versuche es noch einmal, sobald du wieder Verbindung hast',
    zwei_faktor: 'Bitte gib den Code aus deiner Authenticator-App ein',
    zwei_faktor_falsch: 'Der Code stimmt nicht. Es wurde nichts gelöscht',
    captcha: 'Die Sicherheitsprüfung wurde nicht abgeschlossen — es wurde nichts gelöscht',
  };

  /** Hinweistext vor dem Löschen, für beide Oberflächen gleich. */
  var HINWEIS =
    'Dein Konto, dein Profil, deine Beiträge, Storys, Kommentare, Nachrichten, Fotos und ' +
    'Videos werden endgültig gelöscht. Das lässt sich nicht rückgängig machen. Die Dateien ' +
    'entfernen wir direkt danach aus dem Speicher, meist in wenigen Minuten. ' +
    'Meldungen, die du abgeschickt hast, bleiben ohne deinen Namen erhalten. Wurde ein Foto oder ' +
    'Video von dir gemeldet, bleibt es bis zur Entscheidung als Beleg gespeichert. Läuft gegen ' +
    'dein Konto eine Sperre, kann deine Telefonnummer bis zu ihrem Ende nicht für ein neues ' +
    'Konto genutzt werden. Wenn du vorher deine Daten haben möchtest: „Meine Daten herunterladen".';

  /** Fehlt die Funktion in der Datenbank (Schema noch nicht eingespielt)? */
  function fehltFunktion(fehler) {
    if (!fehler) return false;
    var code = fehler.code || '';
    return code === '42883' || code === 'PGRST202' || /could not find the function/i.test(fehler.message || '');
  }

  /** Text zu einem Grund aus konto_loeschen() oder aus dem Ablauf. */
  function grundText(grund) {
    return GRUENDE[grund] || 'Das Konto konnte nicht gelöscht werden. Bitte versuche es später noch einmal';
  }

  /**
   * Nur mit SQLSTATE oder PGRST-Code hat die Datenbank geantwortet. Alles
   * andere (Abbruch, Zeitgrenze, Fehlerseite eines Zwischenservers) lässt
   * offen, ob das Löschen durchging.
   */
  function ausNetz(fehler) {
    return !!fehler && !/^(PGRST\w+|[0-9A-Z]{5})$/.test(String(fehler.code || ''));
  }

  /**
   * Der ganze Ablauf. `schritte` liefert die Oberfläche:
   *   passwortPruefen(passwort, code) → Promise<true | false | Grund>
   *   probe()                   → Promise<{ data, error }>  (rpc konto_loeschen_probe)
   *   loeschen(wort)            → Promise<{ data, error }>  (rpc konto_loeschen)
   *   aufraeumen()              → stößt den Server an (optional, wird nicht abgewartet)
   *   abmelden()                → Promise<void>
   * `code`: Zwei-Faktor-Code, nötig nach grund 'zwei_faktor'.
   * Ergebnis: { ok: true } oder { ok: false, grund, text }.
   */
  async function ablauf(passwort, schritte, code) {
    var nein = function (grund) { return { ok: false, grund: grund, text: grundText(grund) }; };
    var abgeschickt = false;
    try {
      if (!passwort) return nein('passwort');
      var stimmt = await schritte.passwortPruefen(passwort, code);
      // Ein Text ist der Grund: 'captcha' (Fahrplan C5/C6), 'zwei_faktor', 'netz' …
      if (typeof stimmt === 'string') return nein(stimmt);
      if (!stimmt) return nein('passwort');

      var probe = await schritte.probe();
      if (fehltFunktion(probe.error)) return nein('noch_nicht');
      if (probe.error) return nein(/zwei_faktor_noetig/.test(probe.error.message || '') ? 'zwei_faktor' : 'netz');
      if (!(probe.data || {}).ok) return nein((probe.data || {}).grund || 'datenbank');

      abgeschickt = true;
      var antwort = await schritte.loeschen(WORT);
      if (fehltFunktion(antwort.error)) return nein('noch_nicht');
      // Mit Fehlercode hat die Datenbank alles zurückgerollt; ohne ist es offen.
      if (antwort.error) return nein(ausNetz(antwort.error) ? 'unklar' : 'datenbank');
      var daten = antwort.data || {};
      if (!daten.ok) return nein(daten.grund || 'unbekannt');

      // Das Konto ist weg. Ab hier ändert kein Fehler mehr das Ergebnis.
      if (schritte.aufraeumen) {
        try { Promise.resolve(schritte.aufraeumen()).catch(function () {}); } catch (e) { /* der Server holt es nach */ }
      }
      try { await schritte.abmelden(); } catch (e) { /* Konto ist weg, die Sitzung verfällt ohnehin */ }
      return { ok: true };
    } catch (e) {
      return nein(abgeschickt ? 'unklar' : 'netz');
    }
  }

  /** Bestätigte Authenticator-Apps des Kontos; null, wenn es sich nicht klären lässt. */
  async function faktorenVon(client) {
    var r = await client.auth.mfa.listFactors();
    if (r.error) return null;
    return ((r.data && r.data.totp) || []).filter(function (f) { return f.status === 'verified'; });
  }

  /**
   * Die Schritte für ablauf() mit einem supabase-js-Client. Die erneute
   * Anmeldung prüft nur das Passwort — sie bleibt dasselbe Konto.
   *
   * captchaHolen (optional, Fahrplan C5/C6): async () => Token | undefined,
   * wirft bei Abbruch. Ohne die Funktion geht kein Token mit — richtig,
   * solange das Captcha in Supabase aus ist.
   * aufraeumen (optional): stößt POST /api/medien/aufraeumen an.
   */
  function schritteFuer(client, email, abmelden, captchaHolen, aufraeumen) {
    return {
      passwortPruefen: async function (passwort, code) {
        if (!email) return false;
        // Vor dem Anmelden fragen: Danach wäre die laufende Sitzung schon aal1.
        var faktoren = await faktorenVon(client);
        if (!faktoren) return 'netz';
        var ziffern = String(code || '').replace(/\s/g, '');
        if (faktoren.length && !/^\d{6}$/.test(ziffern)) return 'zwei_faktor';
        var token;
        try {
          token = captchaHolen ? await captchaHolen() : undefined;
        } catch (e) {
          return 'captcha';
        }
        var r = await client.auth.signInWithPassword({
          email: email,
          password: passwort,
          options: { captchaToken: token },
        });
        if (r.error) return r.error.name === 'AuthRetryableFetchError' ? 'netz' : false;
        if (!faktoren.length) return true;
        // Mehrere Apps (Ersatzgerät): der Code passt zu einer davon.
        for (var i = 0; i < faktoren.length; i++) {
          var v = await client.auth.mfa.challengeAndVerify({ factorId: faktoren[i].id, code: ziffern });
          if (!v.error) return true;
        }
        return 'zwei_faktor_falsch';
      },
      probe: function () {
        return client.rpc('konto_loeschen_probe');
      },
      loeschen: function (wort) {
        return client.rpc('konto_loeschen', { p_bestaetigung: wort });
      },
      aufraeumen: aufraeumen,
      abmelden: abmelden,
    };
  }

  /** Braucht das Blatt nach diesem Grund das Feld für den Zwei-Faktor-Code? */
  function brauchtCode(grund) {
    return grund === 'zwei_faktor' || grund === 'zwei_faktor_falsch';
  }

  return {
    WORT: WORT,
    GRUENDE: GRUENDE,
    HINWEIS: HINWEIS,
    fehltFunktion: fehltFunktion,
    grundText: grundText,
    brauchtCode: brauchtCode,
    ablauf: ablauf,
    schritteFuer: schritteFuer,
  };
});
