/*
 * Anmeldung der Website.
 *
 * Warum es das braucht: Die Datenbank ist durch Regeln geschuetzt, die fuer
 * angemeldete Nutzer gelten. Ohne Anmeldung darf die Seite dort weder lesen
 * noch schreiben — sie zeigt dann Beispieldaten. Erst mit einer Anmeldung
 * sieht man auf der Website dieselben Daten wie in der App.
 *
 * Der Ablauf:
 *   1. Zugangsdaten vom eigenen Server holen (/api/konfiguration)
 *   2. Supabase-Client im Browser aufbauen, der die Sitzung selbst speichert
 *   3. Bei jedem Aufruf an /api das Zugangstoken mitschicken
 *
 * Punkt 3 loest ein globaler Aufsatz auf fetch. Sonst muesste man alle
 * neunundsiebzig Aufrufe in app.js einzeln anfassen.
 */

(function () {
  'use strict';

  /*
   * Die Supabase-Bibliothek liegt bei uns selbst unter public/lib/ und wird
   * von dort geladen — nicht mehr von einem fremden Auslieferdienst.
   *
   * Warum: Mit der Inhaltsrichtlinie (CSP) des Servers waere sonst eine
   * fremde Adresse fuer Skripte zu erlauben. Wer diese Adresse einmal unter
   * seine Kontrolle bringt, fuehrt Code auf jeder Seite aus, die angemeldet
   * ist — samt Zugriff auf die Sitzung. Lokal ausgeliefert entfaellt das
   * Zutrauen zu einem Dritten vollstaendig, und die Anmeldung funktioniert
   * auch dann, wenn der Dienst gerade nicht erreichbar ist.
   *
   * Fassung 2.47.10. Beim Aktualisieren die Datei neu holen:
   *   curl -o public/lib/supabase-<fassung>.js \
   *     https://cdn.jsdelivr.net/npm/@supabase/supabase-js@<fassung>/dist/umd/supabase.js
   * und den Pfad hier mitziehen.
   */
  const AUSGELIEFERT = '/lib/supabase-2.47.10.js';

  let client = null;
  let sitzung = null;
  const zuhoerer = new Set();

  /*
   * SHA-1 fuer die Leck-Pruefung des Passworts (gemeinsam/passwort.js).
   *
   * `crypto.subtle` gibt es nur auf https und auf localhost. Fehlt es, gibt
   * die Funktion einen leeren Wert zurueck und die Pruefung faellt aus —
   * dieselbe Haltung wie bei einem Netzfehler: im Zweifel durchlassen, statt
   * eine Registrierung an einer Nebensache scheitern zu lassen.
   */
  async function sha1Hex(wert) {
    if (!window.crypto?.subtle) return '';
    const bytes = new TextEncoder().encode(wert);
    const summe = await window.crypto.subtle.digest('SHA-1', bytes);
    return [...new Uint8Array(summe)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Passwort gegen beide Regeln: die eigene Form und die Leck-Datenbank.
   * Gibt null zurueck, wenn es passt, sonst den Grund auf Deutsch.
   */
  async function passwortPruefen(passwort) {
    if (!window.Passwort) return null;

    const regel = window.Passwort.pruefe(passwort);
    if (regel) return regel;

    const steht = await window.Passwort.geleakt(passwort, sha1Hex);
    return steht ? window.Passwort.GELEAKT_TEXT : null;
  }

  /*
   * Captcha-Token für genau einen Auth-Aufruf (Fahrplan C5, Entwurf).
   * `{ token }` — token ist undefined, solange kein Captcha eingerichtet ist;
   * `{ fehler }` — abgebrochen oder nicht geladen. Siehe public/captcha.js.
   */
  async function captcha() {
    if (!window.Captcha) return { token: undefined };
    try {
      return { token: await window.Captcha.holen() };
    } catch (e) {
      return { fehler: e?.message || 'Die Sicherheitsprüfung hat nicht geklappt.' };
    }
  }

  // ------------------------------------------------------------- Aufbau --

  function skriptLaden(pfad) {
    return new Promise((fertig, fehler) => {
      if (window.supabase?.createClient) return fertig();
      const el = document.createElement('script');
      el.src = pfad;
      el.onload = fertig;
      el.onerror = () => fehler(new Error('Supabase-Bibliothek nicht erreichbar'));
      document.head.appendChild(el);
    });
  }

  async function aufbauen() {
    if (client) return client;

    const antwort = await fetch('/api/konfiguration');
    const konfig = await antwort.json();
    if (!konfig.konfiguriert) return null;

    await skriptLaden(AUSGELIEFERT);

    client = window.supabase.createClient(konfig.supabaseUrl, konfig.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'all-media-sitzung' },
    });

    const { data } = await client.auth.getSession();
    sitzung = data?.session || null;

    client.auth.onAuthStateChange((ereignis, neue) => {
      // Private Abos gehören zum Konto, auch beim Wechsel ohne Seitenneuladen.
      if (sitzung?.user?.id !== neue?.user?.id) {
        Promise.resolve(client.removeAllChannels()).catch(() => {});
      }
      sitzung = neue;
      if (neue?.access_token) Promise.resolve(client.realtime.setAuth(neue.access_token)).catch(() => {});
      // Jede neue Sitzung sofort ins Kontenfach — das Erneuerungstoken wird
      // bei jedem Auffrischen ausgetauscht, das alte ist dann verbraucht.
      // E16-4: nach dem Zwei-Faktor-Code (aal2) ebenso — sonst fragt jeder Kontowechsel erneut.
      if (neue && (ereignis === 'SIGNED_IN' || ereignis === 'TOKEN_REFRESHED' || ereignis === 'USER_UPDATED' || ereignis === 'INITIAL_SESSION' || ereignis === 'MFA_CHALLENGE_VERIFIED')) {
        kontoSichern(neue);
      }
      melden();
    });
    if (sitzung) kontoSichern(sitzung);

    return client;
  }

  /*
   * MEHRERE KONTEN IN EINEM BROWSER (Feedback 21.09.2026, Kasten 13.1)
   *
   * Die App führt seit dem 07.09.2026 eine Kontenliste mit einer Sitzung je
   * Konto (app/lib/kontenspeicher.ts). Die Website hatte genau eine Sitzung:
   * „Konto wechseln" zeigte ein einziges, erfundenes Konto, und ein zweites
   * anzumelden überschrieb das erste. Jetzt dasselbe wie in der App:
   *
   *   - je Konto die beiden Token, dazu Name und E-Mail für die Zeile,
   *   - beim Wechsel `setSession` mit den Token des Ziels,
   *   - scheitert das (abgelaufen, Passwort anderswo geändert, anderswo
   *     abgemeldet), fliegt das Konto aus der Liste und muss sein Passwort
   *     wieder eingeben — ein Konto, das nie hier angemeldet war, steht gar
   *     nicht erst drin.
   *
   * WO: in localStorage, im selben Fach-Muster wie die laufende Sitzung von
   * supabase-js (`all-media-sitzung`). Einen sichereren Ort gibt es im
   * Browser ohne eigenen Server-Cookie nicht; ein Erneuerungstoken für Konto
   * B liegt damit genauso sicher wie das für Konto A, nicht schlechter.
   * Kein Passwort — nur die Token, die supabase-js ohnehin dort ablegt.
   */
  const KONTEN_FACH = 'all-media.web.konten.v1';

  function kontenLesen(streng = false) {
    try {
      const roh = JSON.parse(localStorage.getItem(KONTEN_FACH) || '{}');
      if (streng && (!roh || typeof roh !== 'object' || Array.isArray(roh) ||
          Object.entries(roh).some(([id, k]) => !k || k.id !== id ||
            !/^[A-Za-z0-9._-]+$/.test(id) || typeof k.refresh_token !== 'string' || !k.refresh_token))) {
        throw new Error('Gespeicherte Kontenliste ist ungültig');
      }
      return roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {};
    } catch (fehler) {
      // Für die Schlüsselmigration darf ein Lesefehler keine leere Liste sein.
      if (streng) throw fehler;
      return {};
    }
  }

  function kontenSchreiben(konten) {
    try {
      localStorage.setItem(KONTEN_FACH, JSON.stringify(konten));
    } catch {
      // Speicher voll oder gesperrt — dann gibt es eben keinen Schnellwechsel.
    }
  }

  function kontoSichern(s) {
    if (!s?.user?.id || !s.refresh_token) return;
    const u = s.user;
    const konten = kontenLesen();
    const bisher = konten[u.id] || {};
    konten[u.id] = {
      id: u.id,
      email: u.email || bisher.email || '',
      name: u.user_metadata?.name || bisher.name || (u.email || '').split('@')[0],
      handle: u.user_metadata?.handle || bisher.handle || '',
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      zuletzt: Date.now(),
    };
    kontenSchreiben(konten);
  }

  function kontoVergessen(id) {
    const konten = kontenLesen();
    delete konten[id];
    kontenSchreiben(konten);
  }

  /** Die Konten mit Sitzung in diesem Browser — ohne Token, jedes einmal. */
  function konten(optionen = {}) {
    const aktiv = sitzung?.user?.id || null;
    return Object.values(kontenLesen(optionen.streng === true))
      .filter((k) => k && k.id && k.refresh_token)
      .sort((a, b) => (b.zuletzt || 0) - (a.zuletzt || 0))
      .map((k) => ({ id: k.id, email: k.email, name: k.name, handle: k.handle, aktiv: k.id === aktiv }));
  }

  /**
   * Auf ein anderes Konto umschalten, ohne Passwort.
   * Gibt `{ ok, fehler, email }` zurück; bei `ok: false` ist das Konto
   * aus der Liste genommen, `email` dient zum Vorbelegen der Anmeldung.
   */
  async function wechseln(id) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };
    if (sitzung?.user?.id === id) return { ok: true };
    if (sitzung) kontoSichern(sitzung);

    const ziel = kontenLesen()[id];
    if (!ziel?.refresh_token) return { ok: false, fehler: 'Dieses Konto ist hier nicht angemeldet.' };

    const vorher = sitzung;
    await window.LiveStandort?.vorKontowechsel();
    const { data, error } = await c.auth.setSession({
      access_token: ziel.access_token,
      refresh_token: ziel.refresh_token,
    });
    if (error || !data?.session || data.session.user?.id !== id) {
      kontoVergessen(id);
      // Zurück auf das Konto, das vorher lief — sonst steht die Seite ohne
      // Sitzung da, nur weil ein ANDERES Konto abgelaufen war.
      if (vorher?.refresh_token) {
        const zurueck = kontenLesen()[vorher.user.id] || vorher;
        await c.auth.setSession({ access_token: zurueck.access_token, refresh_token: zurueck.refresh_token }).catch(() => null);
      }
      return {
        ok: false,
        email: ziel.email,
        fehler: `Die Anmeldung von ${ziel.name || ziel.email} ist abgelaufen. Bitte gib das Passwort erneut ein.`,
      };
    }
    sitzung = data.session;
    kontoSichern(sitzung);
    melden();
    return { ok: true, nutzer: nutzer() };
  }

  /**
   * Die Sitzung eines NICHT aktiven Kontos beim Server beenden und vergessen.
   * Der Client wird dafür nicht angefasst — in ihm steckt das aktive Konto.
   */
  async function widerrufen(eintrag) {
    try {
      const konfig = await (await fetch('/api/konfiguration')).json();
      const kopf = { apikey: konfig.supabaseKey, 'Content-Type': 'application/json' };
      const neu = await fetch(konfig.supabaseUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: kopf,
        body: JSON.stringify({ refresh_token: eintrag.refresh_token }),
      });
      const daten = neu.ok ? await neu.json() : null;
      if (!daten?.access_token) return false;
      const aus = await fetch(konfig.supabaseUrl + '/auth/v1/logout?scope=local', {
        method: 'POST',
        headers: { ...kopf, Authorization: 'Bearer ' + daten.access_token },
      });
      return aus.ok;
    } catch {
      return false;
    }
  }

  /**
   * Ein Konto aus diesem Browser abmelden. Ist es das laufende, übernimmt
   * das nächste mit gültiger Sitzung; gibt `{ ok, weiter }` zurück —
   * `weiter` ist das Konto, das jetzt läuft, oder null.
   */
  async function kontoAbmelden(id) {
    const c = await aufbauen();
    if (!c) return { ok: false, weiter: null };
    if (sitzung?.user?.id !== id) {
      const eintrag = kontenLesen()[id];
      if (eintrag?.refresh_token) await widerrufen(eintrag);
      kontoVergessen(id);
      return { ok: true, weiter: nutzer() };
    }

    // `local`: nur DIESE Sitzung. Ohne Angabe beendet supabase-js jede
    // Sitzung des Kontos auf jedem Gerät — auch die in der App.
    await window.LiveStandort?.vorKontowechsel();
    await c.auth.signOut({ scope: 'local' }).catch(() => null);
    kontoVergessen(id);
    sitzung = null;
    for (const naechstes of konten()) {
      const w = await wechseln(naechstes.id);
      if (w.ok) return { ok: true, weiter: nutzer() };
    }
    melden();
    return { ok: true, weiter: null };
  }

  function melden() {
    for (const fn of zuhoerer) {
      try {
        fn(nutzer());
      } catch (fehler) {
        console.error('Fehler beim Melden der Anmeldung:', fehler);
      }
    }
  }

  // ------------------------------------------- Token an jeden API-Aufruf --

  const echtesFetch = window.fetch.bind(window);

  window.fetch = function (ziel, einstellungen) {
    const adresse = typeof ziel === 'string' ? ziel : ziel instanceof URL ? ziel.href : ziel?.url || '';
    // Nur die eigene Herkunft bekommt das Token (Paket 8). `includes(host + '/api')`
    // traf auch https://fremd.example/?x=<host>/api.
    let eigeneApi = false;
    try {
      const u = new URL(adresse, location.href);
      eigeneApi = u.origin === location.origin && (u.pathname === '/api' || u.pathname.startsWith('/api/'));
    } catch {
      eigeneApi = false;
    }

    if (!eigeneApi || !sitzung?.access_token) {
      return echtesFetch(ziel, einstellungen);
    }

    const mit = { ...(einstellungen || {}) };
    const kopf = new Headers(mit.headers || (typeof ziel === 'object' ? ziel.headers : undefined));
    kopf.set('Authorization', 'Bearer ' + sitzung.access_token);
    // Welcher Geräteschlüssel dieser Browser ist — der Server gibt sonst ein
    // beliebiges Kuvert des Kontos heraus, oft das eines anderen Geräts.
    const schluessel = window.KryptoWeb?.meinSchluessel()?.id;
    if (schluessel) kopf.set('X-Krypto-Schluessel', schluessel);
    mit.headers = kopf;

    return echtesFetch(ziel, mit);
  };

  // ------------------------------------------------------------ Nach aussen --

  function nutzer() {
    if (!sitzung?.user) return null;
    const u = sitzung.user;
    return {
      id: u.id,
      email: u.email,
      name: u.user_metadata?.name || (u.email || '').split('@')[0],
      handle: u.user_metadata?.handle || '@' + (u.email || '').split('@')[0],
    };
  }

  /**
   * Ist dieser Benutzername noch frei? Beantwortet die Datenbank, ohne die
   * Profilliste preiszugeben — auch ohne Anmeldung, denn beim Registrieren
   * ist noch niemand angemeldet.
   */
  async function benutzernameFrei(name) {
    const c = await aufbauen();
    if (!c) return { frei: false, meldung: 'Anmeldung ist nicht eingerichtet.' };

    const { data, error } = await c.rpc('handle_frei', { eingabe: name });
    if (error) {
      console.error('Benutzername prüfen:', error.message);
      return { frei: false, meldung: 'Der Name lässt sich gerade nicht prüfen.' };
    }
    return data;
  }

  /**
   * Gehört diese Telefonnummer schon zu einem Konto? Dieselbe Bauart wie
   * `benutzernameFrei`: die Antwort ist ja/nein, wer dahintersteckt bleibt
   * drin. Nötig, weil `finde_per_nummer` eine Anmeldung verlangt und beim
   * Registrieren noch niemand angemeldet ist (Schema 34).
   */
  async function nummerFrei(nummer) {
    const c = await aufbauen();
    if (!c) return { frei: false, meldung: 'Anmeldung ist nicht eingerichtet.' };

    const { data, error } = await c.rpc('nummer_frei', { eingabe: nummer });
    if (error) {
      console.error('Telefonnummer prüfen:', error.message);
      return { frei: false, meldung: 'Die Nummer lässt sich gerade nicht prüfen.' };
    }
    return data;
  }

  /**
   * Anmelden. Der Prototyp lässt „Benutzername, E-Mail, Telefonnummer" zu.
   * Supabase kennt aber nur E-Mail und Telefonnummer — ein Benutzername wird
   * deshalb vorher in die hinterlegte E-Mail übersetzt.
   */
  async function anmelden(kennung, passwort) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };

    let email = (kennung || '').trim();

    /*
     * Sicherheitspruefung 03./04.09.2026 (Fund 2): Anmelden mit `@name` geht
     * derzeit nicht.
     *
     * Hier stand ein Aufruf von `email_zu_handle()`. Diese Funktion schlaegt
     * in `auth.users` nach und gab jedem, der fragte, die E-Mail-Adresse zu
     * einem Benutzernamen heraus — erst ohne jede Anmeldung, nach der ersten
     * Reparatur immer noch jedem angemeldeten Konto. Da alle Benutzernamen
     * frei lesbar sind, liess sich damit der gesamte Bestand in eine
     * E-Mail-Liste uebersetzen. Nachgewiesen, nicht vermutet.
     *
     * Das Ausfuehrungsrecht ist deshalb vollstaendig entzogen
     * (SUPABASE_SCHEMA_23_audit.sql). Ein Weg, der beides kann — Anmelden
     * ueber den Benutzernamen, ohne die Adresse herauszugeben —, braucht
     * einen eigenen Endpunkt hinter dem Server. Bis dahin ist die
     * E-Mail-Adresse der einzige Weg, und das steht hier so, statt den Nutzer
     * an einer unverstaendlichen Fehlermeldung raten zu lassen.
     */
    if (!email.includes('@') || email.startsWith('@')) {
      return {
        ok: false,
        fehler: 'Bitte mit der E-Mail-Adresse anmelden — der Benutzername wird gerade umgebaut.',
      };
    }

    const pruefung = await captcha();
    if (pruefung.fehler) return { ok: false, fehler: pruefung.fehler };
    await window.LiveStandort?.vorKontowechsel();
    const { data, error } = await c.auth.signInWithPassword({
      email,
      password: passwort,
      options: { captchaToken: pruefung.token },
    });
    if (error) return { ok: false, fehler: uebersetze(error.message) };

    sitzung = data.session;
    kontoSichern(sitzung);
    melden();
    return { ok: true, nutzer: nutzer() };
  }

  /**
   * Registrieren. Der Benutzername kommt vom Nutzer und wird unverändert
   * übernommen — der Trigger in der Datenbank erzeugt ihn nicht mehr selbst.
   */
  async function registrieren({ benutzername, passwort, email, name, telefon, geburtsdatum, eltern, zustimmung }) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };

    // Kurz vor dem Anlegen noch einmal prüfen: Zwischen Eingabe und Absenden
    // kann sich jemand anders denselben Namen genommen haben.
    const pruefung = await benutzernameFrei(benutzername);
    if (!pruefung.frei) return { ok: false, fehler: pruefung.meldung, feld: 'benutzername' };

    /*
     * Die Telefonnummer ist Pflicht (Henrik 07.09.2026).
     *
     * Nicht als Formsache: „Kontakt hinzufügen" läuft über die Nummer. Ein
     * Konto ohne sie ist für niemanden auffindbar. Die Form prüft
     * gemeinsam/telefon.js, die Doppelvergabe die Datenbank — hier, wo es sich
     * noch beheben lässt, und nicht erst am Eindeutigkeits-Index.
     *
     * Gleiche Regel in app/screens/LoginScreen.tsx (submit).
     */
    const grund = window.Telefon.pruefe(telefon);
    if (grund) return { ok: false, fehler: grund, feld: 'telefon' };

    const nummer = window.Telefon.speicherform(telefon);
    const nummerPruefung = await nummerFrei(nummer);
    if (!nummerPruefung.frei) return { ok: false, fehler: nummerPruefung.meldung, feld: 'telefon' };

    /*
     * Das Geburtsdatum ist Pflicht (Henrik 22.09.2026): jedes Land hat eine
     * eigene Altersgrenze, das Land kommt aus der Vorwahl. Darunter braucht
     * es einen Elternteil mit eigenem All-Media-Konto, der von dort zustimmt.
     * Die Datenbank entscheidet selbst (Schema 52); hier steht es nur vorher.
     * Gleiche Reihenfolge in app/lib/registrierung.ts (neuesKontoPruefen).
     */
    const datumGrund = window.Alter.pruefe(geburtsdatum);
    if (datumGrund) return { ok: false, fehler: datumGrund, feld: 'geburtsdatum' };

    const einordnung = window.Alter.einordnen(geburtsdatum, telefon);
    if (einordnung.stufe === 'verboten') {
      return { ok: false, fehler: window.Alter.hinweis(einordnung), feld: 'geburtsdatum' };
    }

    // Den Elternteil über seine Nummer, nie über den @-Namen (Henrik
    // 26.09.2026, Schema 58). Gleiche Reihenfolge in app/lib/registrierung.ts.
    const elternNummer = window.Telefon.speicherform(eltern || '');
    if (einordnung.stufe === 'eltern') {
      if (!elternNummer) return { ok: false, fehler: 'Bitte die Telefonnummer deines Elternteils eingeben', feld: 'eltern' };
      if (/[a-zA-Z@]/.test(elternNummer)) {
        return { ok: false, fehler: 'Bitte die Telefonnummer deines Elternteils eingeben, nicht den Benutzernamen', feld: 'eltern' };
      }
      const elternForm = window.Telefon.pruefe(elternNummer);
      if (elternForm) return { ok: false, fehler: `${elternForm} (Nummer deines Elternteils)`, feld: 'eltern' };
      if (window.Telefon.vergleichsform(elternNummer) === window.Telefon.vergleichsform(nummer)) {
        return { ok: false, fehler: 'Das ist deine eigene Nummer', feld: 'eltern' };
      }
      // Den Elternteil gibt es, wenn seine Nummer „vergeben" ist.
      const e = await nummerFrei(elternNummer);
      if (e.frei === true) return { ok: false, fehler: 'Zu dieser Nummer gibt es bei All Media kein Konto', feld: 'eltern' };
    }

    // Kasten RS 1: Zustimmung zu Nutzungsbedingungen und Community-Richtlinien,
    // nie vorbelegt. Gleiche Stelle in app/lib/registrierung.ts.
    if (!zustimmung) return { ok: false, fehler: window.Rechtstexte.ZUSTIMMUNG_FEHLT, feld: 'zustimmung' };

    /*
     * Erst hier, nicht weiter oben: die Leck-Pruefung fragt einen fremden
     * Dienst und kostet eine knappe Sekunde. Wer ohnehin an Benutzername oder
     * Nummer scheitert, soll darauf nicht warten.
     */
    const passwortGrund = await passwortPruefen(passwort);
    if (passwortGrund) return { ok: false, fehler: passwortGrund, feld: 'passwort' };

    const sicherheit = await captcha();
    if (sicherheit.fehler) return { ok: false, fehler: sicherheit.fehler };
    await window.LiveStandort?.vorKontowechsel();
    const { data, error } = await c.auth.signUp({
      email,
      password: passwort,
      options: {
        captchaToken: sicherheit.token,
        data: {
          handle: pruefung.handle,
          name: name || benutzername,
          // handle_new_user trägt sie in profiles.phone ein (Schema 34).
          phone: nummer,
          // alter_bei_anmeldung liest beides (Schema 52).
          geburtsdatum: einordnung.iso,
          ...(einordnung.stufe === 'eltern' ? { eltern: elternNummer } : {}),
          // Dokument und Fassung der Zustimmung (Rechtstexte.zustimmungsDaten).
          ...window.Rechtstexte.zustimmungsDaten(),
        },
      },
    });
    if (error) return { ok: false, fehler: uebersetze(error.message), feld: 'email' };

    // Ohne bestaetigte E-Mail gibt Supabase keine Sitzung heraus.
    if (!data.session) {
      return {
        ok: true,
        bestaetigen: true,
        fehler: null,
        hinweis: 'Wir haben dir eine E-Mail geschickt. Bestätige sie, dann kannst du dich anmelden.',
      };
    }

    sitzung = data.session;
    melden();
    return { ok: true, nutzer: nutzer() };
  }

  /**
   * Benutzernamen nachträglich ändern.
   */
  async function benutzernameAendern(name) {
    const c = await aufbauen();
    if (!c) return { ok: false, meldung: 'Anmeldung ist nicht eingerichtet.' };

    const { data, error } = await c.rpc('handle_aendern', { eingabe: name });
    if (error) {
      console.error('Benutzername ändern:', error.message);
      return { ok: false, meldung: 'Die Änderung ist gerade nicht möglich.' };
    }
    return data;
  }

  /*
   * Freigabe nach dem Anlegen (Schema 52). Dieselben Aufrufe wie in
   * app/lib/registrierung.ts.
   */
  async function rpc(name, argumente, rueckfall) {
    const c = await aufbauen();
    if (!c) return rueckfall;
    const { data, error } = await c.rpc(name, argumente);
    if (error) {
      console.error(name + ':', error.message);
      return rueckfall;
    }
    return data;
  }

  const kontostand = () => rpc('mein_kontostand', {}, null);
  const elternAnfragen = (eltern) =>
    rpc('eltern_anfragen', { p_eltern: window.Telefon.speicherform(eltern) },
      { ok: false, meldung: 'Die Anfrage ist gerade nicht möglich.' });
  const geburtsdatumNachtragen = (datum) =>
    rpc('geburtsdatum_nachtragen', { p_datum: window.Alter.lesen(datum), p_eltern: null },
      { ok: false, meldung: 'Das Speichern ist gerade nicht möglich.' });
  const einwilligungenOffen = () => rpc('einwilligungen_offen', {}, []);
  // Zustimmen/Ablehnen als Elternteil: window.Einwilligung.elternEntscheiden
  // (gemeinsam/einwilligung.js) — mit Fassung der gezeigten Texte (F12).

  /**
   * Das laufende Konto abmelden — das nächste Konto mit Sitzung übernimmt
   * (Kasten 13.1). Bis zum 29.09.2026 beendete das mit `signOut()` ohne
   * scope jede Sitzung des Kontos auf JEDEM Gerät, auch in der App.
   */
  async function abmelden() {
    const id = sitzung?.user?.id;
    if (id) return kontoAbmelden(id);
    const c = await aufbauen();
    if (c) await c.auth.signOut({ scope: 'local' }).catch(() => null);
    sitzung = null;
    melden();
    return { ok: true, weiter: null };
  }

  async function passwortVergessen(email) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };

    const pruefung = await captcha();
    if (pruefung.fehler) return { ok: false, fehler: pruefung.fehler };
    const { error } = await c.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + '/reset-password',
      captchaToken: pruefung.token,
    });
    if (error) return { ok: false, fehler: uebersetze(error.message) };
    return { ok: true };
  }

  /*
   * Supabase antwortet auf Englisch. Die Uebersetzung stand vorher hier und
   * seit dem 07.09.2026 in `gemeinsam/passwort.js` — damit die App dieselben
   * Saetze zeigt. Die Fassung hier ist nur noch der Rueckfall fuer den Fall,
   * dass das Skript nicht geladen ist.
   */
  function uebersetze(meldung) {
    if (window.Passwort) return window.Passwort.uebersetze(meldung);
    return meldung || 'Es hat nicht geklappt.';
  }

  /**
   * Das eigene Passwort aendern.
   *
   * Bis zum 07.09.2026 gab es das nur als Formular: die Einstellungen
   * meldeten „Passwort geändert" und schickten nichts los. Das bisherige
   * Passwort wird gebraucht, weil Supabase seit der Sicherheitspruefung vom
   * 04.09.2026 eine frische Anmeldung verlangt, bevor es ein neues annimmt.
   */
  /*
   * E16-4: Neu mit Passwort anmelden (Code vergessen, Passwort ändern). Mit
   * Zwei-Faktor ist die neue Sitzung erst aal1 und bekäme in der Datenbank
   * nichts (Schema 141) — deshalb gehört der Code aus der Authenticator-App
   * hier mit dazu. Gegenstück: passwortBestaetigen() in app/lib/sicherheit.ts.
   */
  async function passwortBestaetigen(passwort, code) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };
    const mail = sitzung?.user?.email;
    if (!mail) return { ok: false, fehler: 'Bitte melde dich neu an.' };
    if (!passwort) return { ok: false, grund: 'passwort', fehler: 'Bitte dein Passwort eingeben' };
    // Captcha (Fahrplan C5): undefined, solange keins eingerichtet ist.
    const pruefung = await captcha();
    if (pruefung.fehler) return { ok: false, grund: 'captcha', fehler: pruefung.fehler };
    const { error } = await c.auth.signInWithPassword({
      email: mail,
      password: passwort,
      options: { captchaToken: pruefung.token },
    });
    if (error) return { ok: false, grund: 'passwort', fehler: 'Das Passwort stimmt nicht.' };
    return zweiterFaktor(code);
  }

  /** Ist die Sitzung aal1, obwohl eine Authenticator-App bestätigt ist? Dann mit dem Code bestätigen. */
  async function zweiterFaktor(code) {
    const c = await aufbauen();
    const { data: stufe } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!stufe || stufe.nextLevel !== 'aal2' || stufe.currentLevel === 'aal2') return { ok: true, fehler: null };
    const S = window.Sicherheit;
    const falsch = S ? S.totpPruefe(code) : null;
    if (!code || falsch) return { ok: false, grund: 'zwei_faktor', fehler: falsch || 'Bitte den Code aus deiner Authenticator-App eingeben' };
    const { data } = await c.auth.mfa.listFactors();
    const faktoren = (data?.totp || []).filter((f) => f.status === 'verified');
    let letzter = null;
    for (const f of faktoren) {
      const { error } = await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: S ? S.totpNormal(code) : code });
      if (!error) {
        const { data: neu } = await c.auth.getSession();
        sitzung = neu?.session || sitzung;
        if (sitzung) kontoSichern(sitzung);
        return { ok: true, fehler: null };
      }
      letzter = error.message;
    }
    return { ok: false, grund: 'zwei_faktor', fehler: S ? S.mfaFehler(letzter) : letzter || 'Der Code stimmt nicht.' };
  }

  async function passwortAendern(bisher, neu, code) {
    const c = await aufbauen();
    if (!c) return { ok: false, fehler: 'Anmeldung ist nicht eingerichtet.' };

    const regel = await passwortPruefen(neu);
    if (regel) return { ok: false, fehler: regel };
    if (bisher === neu) return { ok: false, fehler: 'Das ist dein bisheriges Passwort.' };

    const bestaetigt = await passwortBestaetigen(bisher, code);
    if (!bestaetigt.ok) {
      return { ...bestaetigt, fehler: bestaetigt.grund === 'passwort' ? 'Das bisherige Passwort stimmt nicht.' : bestaetigt.fehler };
    }

    const { error } = await c.auth.updateUser({ password: neu });
    if (error) return { ok: false, fehler: uebersetze(error.message) };
    // Richtlinie 8.4: alle anderen Sitzungen dieses Kontos beenden, diese bleibt. Wie in der App.
    await c.auth.signOut({ scope: 'others' }).catch(() => null);
    return { ok: true, fehler: null };
  }

  window.Anmeldung = {
    aufbauen,
    anmelden,
    registrieren,
    abmelden,
    konten,
    wechseln,
    kontoAbmelden,
    passwortVergessen,
    passwortAendern,
    // Für Neuanmeldungen außerhalb dieser Datei (Spenden-PIN, Konto löschen).
    captcha,
    passwortBestaetigen,
    zweiterFaktor,
    benutzernameFrei,
    nummerFrei,
    benutzernameAendern,
    kontostand,
    elternAnfragen,
    geburtsdatumNachtragen,
    einwilligungenOffen,
    nutzer,
    // Kasten AF 1: der Client mit Sitzung, für die Chat-Klingel (Realtime,
    // Schema 100). null, solange er nicht aufgebaut ist.
    client: () => client,
    angemeldet: () => Boolean(sitzung?.access_token),
    beiAenderung: (fn) => {
      zuhoerer.add(fn);
      return () => zuhoerer.delete(fn);
    },
  };

  /*
   * `bereit` sagt app.js, ab wann feststeht, ob jemand angemeldet ist. Ohne
   * das wuerde die Seite Beispieldaten laden, obwohl eine Sitzung vorliegt.
   *
   * Wichtig ist aber, dass niemand darauf wartet, der es nicht muss: Der
   * Aufbau laedt die Supabase-Bibliothek von einem fremden Server. Wer nicht
   * angemeldet ist, soll dafuer keine Sekunde vor einer leeren Seite sitzen.
   * Ob eine Sitzung vorliegt, steht im localStorage und ist sofort da — also
   * wird nur in diesem Fall gewartet.
   */
  function sitzungGespeichert() {
    try {
      const roh = localStorage.getItem('all-media-sitzung');
      return Boolean(roh && JSON.parse(roh)?.access_token);
    } catch {
      return false;
    }
  }

  /*
   * Bestätigungs- und Anmeldelinks aus E-Mails (16.12.2026): Supabase leitet
   * nach dem Klick auf https://all-media.app/#access_token=…&type=signup um.
   * Im localStorage steht dann noch nichts — die Sitzung entsteht erst, wenn
   * aufbauen() den Token aus der Adresse einlöst. Ohne dieses Warten fragte
   * app.js /api/bootstrap ohne Token, bekam „nicht angemeldet“ und zeigte den
   * Gastbildschirm, obwohl die Sitzung Sekundenbruchteile später da war.
   * Erst ein Neuladen half. Gemessen mit generate_link am Prüfkonto.
   */
  const linkDaten = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  const linkAnmeldung = linkDaten.has('access_token') && linkDaten.has('refresh_token');
  // Abgelaufener oder schon benutzter Link: Supabase hängt error_code an.
  const linkFehler = linkDaten.get('error_code') || (linkDaten.has('error') ? linkDaten.get('error') : null);
  window.Anmeldung.linkFehler = linkFehler
    ? (linkFehler === 'otp_expired'
      ? 'Der Link aus deiner E-Mail ist abgelaufen oder wurde schon benutzt. Melde dich an oder fordere unter „Passwort vergessen“ einen neuen an.'
      : 'Der Link aus deiner E-Mail hat nicht funktioniert. Melde dich an oder fordere einen neuen an.')
    : null;

  /*
   * Passwort-Link, der auf der Startseite landet (z. B. Rückfall auf site_url):
   * Er gehört nach /reset-password. Hier eingelöst würde er nur still als
   * normales Konto angemeldet, ohne Passwortformular (Codex R1, 16.12.2026).
   * Vor aufbauen(), damit der Token nicht hier verbraucht wird.
   */
  if (linkDaten.get('type') === 'recovery' && linkAnmeldung && location.pathname !== '/reset-password') {
    location.replace('/reset-password' + location.hash);
    window.Anmeldung.bereit = new Promise(() => {});
    return;
  }

  const fertig = aufbauen()
    .then(() => {
      if (sitzung) melden();
      return nutzer();
    })
    .catch((fehler) => {
      console.warn('Anmeldung nicht verfügbar:', fehler.message);
      return null;
    });

  /*
   * Beim E-Mail-Link höchstens 12 s warten: hängt das Laden der Konfiguration
   * oder der Supabase-Bibliothek, soll die Seite trotzdem starten (Codex R1).
   * Löst aufbauen() den Token später noch ein, ist die Sitzung gespeichert;
   * angezeigt wird sie erst nach dem nächsten Laden (app.js hört nicht auf
   * beiAenderung). Lieber das als eine Seite, die nie startet.
   */
  const mitGrenze = (versprechen, ms) => Promise.race([
    versprechen, new Promise((fertigNach) => setTimeout(() => fertigNach(null), ms)),
  ]);

  window.Anmeldung.bereit = sitzungGespeichert() ? fertig
    : linkAnmeldung ? mitGrenze(fertig, 12000)
    : Promise.resolve(null);
})();
