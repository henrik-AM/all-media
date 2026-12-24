/**
 * Wo die Anmeldung der App liegt.
 *
 * Sicherheitspruefung 04.09.2026 (Fund 12).
 *
 * Bis heute lag das Sitzungstoken in `AsyncStorage`. Das ist auf dem Geraet
 * eine gewoehnliche, unverschluesselte Datei im App-Verzeichnis: auf einem
 * Geraet mit Root oder Jailbreak und in einem unverschluesselten Backup steht
 * sie offen. Wer sie liest, ist angemeldet — und konnte, solange
 * `security_update_password_require_reauthentication` aus war, damit auch
 * gleich das Passwort neu setzen. Beides ist jetzt zu.
 *
 * Richtig ist `expo-secure-store`: iOS legt den Wert in den Schluesselbund,
 * Android in den Keystore.
 *
 * DIE ZWEITAUSEND-ZEICHEN-FALLE
 *
 * SecureStore nimmt je Schluessel hoechstens 2048 Byte. Eine Supabase-Sitzung
 * ist mit Zugangs- und Erneuerungstoken regelmaessig groesser. Ein naiver
 * Umstieg schreibt die Sitzung also scheinbar weg, bekommt eine Warnung, die
 * niemand liest, und der Nutzer ist beim naechsten Start abgemeldet.
 *
 * Deshalb wird der Wert in Stuecke zerlegt. Unter dem eigentlichen Schluessel
 * steht nur, aus wie vielen Stuecken er besteht; die Stuecke selbst liegen
 * daneben unter `<schluessel>.a.0`, `.a.1` und so fort. Jedes Schreiben wechselt
 * zwischen den Reihen a und b und stellt den Kopf erst am Ende um. Bricht es
 * dazwischen ab, gilt die alte Sitzung unversehrt weiter (OF Allein 1).
 * Aeltere Fassungen schrieben ohne Reihe (`<schluessel>.0`, Kopf nur Zahl).
 *
 * GESPERRTES IPHONE (Henrik, 18.11.2026; OF Allein 1)
 *
 * Ohne Angabe sind Eintraege im Schluesselbund nur bei entsperrtem Geraet
 * lesbar. Lief die App gesperrt weiter und erneuerte dabei die Anmeldung,
 * scheiterte das Lesen mit „User interaction is not allowed" — und galt als
 * „nicht angemeldet". Darum zweierlei: Neue Eintraege sind ab der ersten
 * Entsperrung nach dem Neustart lesbar (AFTER_FIRST_UNLOCK). Und ist der
 * Schluesselbund trotzdem zu, wird gewartet, bis die App wieder vorn ist,
 * statt „nichts da" zu melden. Alte Eintraege wechseln beim naechsten
 * Schreiben, bei der Sitzung also mit der naechsten Erneuerung.
 *
 * IM BROWSER
 *
 * Die Expo-Fassung laeuft auch im Web, und dort gibt es keinen Schluesselbund.
 * `SecureStore.isAvailableAsync()` sagt das, und dann uebernimmt localStorage
 * — dasselbe, was supabase-js im Browser von sich aus benutzt.
 */

import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Groesse eines Stuecks. Unter der Grenze von 2048 Byte, mit Luft nach oben. */
const STUECK = 1800;

const LESBAR: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

/** Ist der Schluesselbund nur gerade zu (Geraet gesperrt), und nicht kaputt? */
function istGesperrt(fehler: any): boolean {
  return /interaction is not allowed/i.test(String(fehler?.message ?? fehler));
}

/** Warten, bis die App vorn ist. Vorn heisst entsperrt. */
function bisVorn(): Promise<void> {
  if (AppState.currentState === 'active') return new Promise((r) => setTimeout(r, 300));
  return new Promise((r) => {
    const abo = AppState.addEventListener('change', (zustand) => {
      if (zustand !== 'active') return;
      abo.remove();
      r();
    });
  });
}

/** Bei gesperrtem Geraet spaeter noch einmal; jeder andere Fehler geht sofort weiter. */
async function mitSchluesselbund<T>(tun: () => Promise<T>): Promise<T> {
  for (let versuch = 1; ; versuch += 1) {
    try {
      return await tun();
    } catch (fehler) {
      if (!istGesperrt(fehler) || versuch >= 10) throw fehler;
      await bisVorn();
    }
  }
}

let sicherVerfuegbar: boolean | null = null;

async function verfuegbar(): Promise<boolean> {
  if (sicherVerfuegbar === null) {
    try {
      sicherVerfuegbar = await SecureStore.isAvailableAsync();
    } catch {
      sicherVerfuegbar = false;
    }
  }
  return sicherVerfuegbar;
}

/*
 * SecureStore erlaubt in Schluesselnamen nur Buchstaben, Ziffern, Punkt,
 * Bindestrich und Unterstrich. Die Schluessel von supabase-js enthalten
 * andere Zeichen (etwa `sb-<projekt>-auth-token`), deshalb werden sie
 * vereinheitlicht.
 */
function saeubere(schluessel: string): string {
  return schluessel.replace(/[^A-Za-z0-9._-]/g, '_');
}

/** Kopf „a:3" oder aelter „3": wo die Stuecke liegen und wie viele. */
function kopfLesen(basis: string, kopf: string | null): { reihe: string; ort: string; anzahl: number } | null {
  const m = /^(?:([ab]):)?([1-9]\d*)$/.exec(kopf ?? '');
  if (!m) return null;
  return { reihe: m[1] ?? '', ort: m[1] ? `${basis}.${m[1]}` : basis, anzahl: Number(m[2]) };
}

async function stueckeLoeschen(ort: string, anzahl: number) {
  for (let i = 0; i < anzahl; i += 1) {
    // Ein fehlendes Stueck ist kein Fehler — es soll ja weg.
    await SecureStore.deleteItemAsync(`${ort}.${i}`).catch(() => {});
  }
}

async function ablegen(basis: string, wert: string) {
  const vorher = kopfLesen(basis, await SecureStore.getItemAsync(basis));
  const reihe = vorher?.reihe === 'a' ? 'b' : 'a';
  const anzahl = Math.max(1, Math.ceil(wert.length / STUECK));
  for (let i = 0; i < anzahl; i += 1) {
    await SecureStore.setItemAsync(`${basis}.${reihe}.${i}`, wert.slice(i * STUECK, (i + 1) * STUECK), LESBAR);
  }
  await SecureStore.setItemAsync(basis, `${reihe}:${anzahl}`, LESBAR);
  if (vorher) await stueckeLoeschen(vorher.ort, vorher.anzahl);
}

/** Alles nacheinander: Was gewartet hat, darf nichts Neueres ersetzen, und Lesen trifft nie auf halb Geschriebenes. */
let schlange: Promise<unknown> = Promise.resolve();
function nacheinander<T>(tun: () => Promise<T>): Promise<T> {
  const lauf = schlange.then(tun);
  schlange = lauf.catch(() => {});
  return lauf;
}

/**
 * Was vor dem Umzug schon dalag, uebernehmen.
 *
 * Nachgetragen am 04.09.2026. Der Umzug in den Schluesselbund hatte eine
 * Folge, die niemand wollte: die Sitzung JEDER bestehenden Installation liegt
 * in AsyncStorage, und der Schluesselbund ist beim ersten Start danach leer.
 * Ohne diesen Schritt haette das Update alle Nutzer abgemeldet — und weil
 * "nicht angemeldet" wie ein normaler erster Start aussieht, waere es nur an
 * den Beschwerden aufgefallen.
 *
 * Der alte Wert wird nach dem Uebernehmen geloescht: er ist genau die
 * unverschluesselte Datei, wegen der der Umzug stattgefunden hat. Ihn stehen
 * zu lassen hiesse, die Luecke fuer alle Bestandsgeraete offen zu halten.
 *
 * Nebenbei arbeitet damit auch `tools/app-anmelden.js` wieder: es schreibt
 * die Sitzung von aussen in AsyncStorage, weil sich der Schluesselbund des
 * Simulators nicht von aussen beschreiben laesst.
 */
async function ausAltemSpeicher(schluessel: string, basis: string): Promise<string | null> {
  let alt: string | null = null;
  try {
    alt = await AsyncStorage.getItem(schluessel);
  } catch {
    return null;
  }
  if (alt === null) return null;

  // Erst sicher ablegen, dann die alte Fassung entfernen — in dieser
  // Reihenfolge. Scheitert das Schreiben, ist die Sitzung wenigstens nicht
  // verloren.
  try {
    await ablegen(basis, alt);
    await AsyncStorage.removeItem(schluessel);
  } catch (fehler: any) {
    console.error('Sitzung uebernehmen fehlgeschlagen:', fehler?.message ?? fehler);
  }
  return alt;
}

export const sitzungsspeicher = {
  async getItem(schluessel: string): Promise<string | null> {
    if (!(await verfuegbar())) return AsyncStorage.getItem(schluessel);

    const basis = saeubere(schluessel);
    try {
      return await nacheinander(() => mitSchluesselbund(async () => {
        const kopf = await SecureStore.getItemAsync(basis);
        if (kopf === null) return ausAltemSpeicher(schluessel, basis);

        const stand = kopfLesen(basis, kopf);
        // Alte Eintraege ohne Stueckelung: der Wert steht direkt drin.
        if (!stand) return kopf;

        const teile: string[] = [];
        for (let i = 0; i < stand.anzahl; i += 1) {
          const teil = await SecureStore.getItemAsync(`${stand.ort}.${i}`);
          // Ein fehlendes Stueck macht den ganzen Wert unbrauchbar. Dann lieber
          // "nicht angemeldet" melden als eine halbe Sitzung zurueckgeben.
          if (teil === null) return null;
          teile.push(teil);
        }
        return teile.join('');
      }));
    } catch (fehler: any) {
      console.error('Sitzung lesen fehlgeschlagen:', fehler?.message ?? fehler);
      return null;
    }
  },

  async setItem(schluessel: string, wert: string): Promise<void> {
    if (!(await verfuegbar())) return AsyncStorage.setItem(schluessel, wert);

    const basis = saeubere(schluessel);
    try {
      await nacheinander(() => mitSchluesselbund(() => ablegen(basis, wert)));
    } catch (fehler: any) {
      // Sichtbar machen, nicht verschlucken: eine nicht gespeicherte Sitzung
      // heisst, dass der naechste Start wieder bei der Anmeldung steht.
      console.error('Sitzung speichern fehlgeschlagen:', fehler?.message ?? fehler);
    }
  },

  async removeItem(schluessel: string): Promise<void> {
    if (!(await verfuegbar())) return AsyncStorage.removeItem(schluessel);

    const basis = saeubere(schluessel);
    try {
      await nacheinander(() => mitSchluesselbund(async () => {
        const stand = kopfLesen(basis, await SecureStore.getItemAsync(basis));
        // Erst der Kopf: ohne ihn gilt die Anmeldung als weg, auch wenn danach etwas abbricht.
        await SecureStore.deleteItemAsync(basis);
        if (stand) await stueckeLoeschen(stand.ort, stand.anzahl);
      }));
    } catch (fehler: any) {
      console.error('Sitzung loeschen fehlgeschlagen:', fehler?.message ?? fehler);
    }
  },
};
