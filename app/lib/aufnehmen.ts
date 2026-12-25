import * as ImagePicker from 'expo-image-picker';
import { erlaubnisSichern } from './kameraErlaubnis';
import { dateiKopf } from './dateiInhalt';
import { dokumentGroessePruefen } from './dokument';

/**
 * Kamera oeffnen und die Aufnahme zurueckgeben - oder null, wenn abgebrochen
 * wurde oder die Kamera nicht darf.
 *
 * `fehler` wird nur gerufen, wenn wirklich etwas schiefging. Ein Abbruch ist
 * kein Fehler und soll auch keine Meldung ausloesen.
 */
export async function aufnehmen(
  art: 'photo' | 'video',
  fehler?: (text: string) => void
): Promise<string | null> {
  try {
    // Kasten 11.7: abgelehnt heißt jetzt Hinweis mit Weg in die Einstellungen.
    const stand = await ImagePicker.getCameraPermissionsAsync();
    if (!(await erlaubnisSichern('kamera', stand, ImagePicker.requestCameraPermissionsAsync, 'für die Aufnahme'))) {
      fehler?.('Ohne Kamerazugriff geht das leider nicht');
      return null;
    }

    const ergebnis = await ImagePicker.launchCameraAsync({
      mediaTypes: art === 'photo' ? ['images'] : ['videos'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (ergebnis.canceled || !ergebnis.assets.length) return null;
    return ergebnis.assets[0].uri;
  } catch {
    fehler?.('Zugriff auf die Kamera nicht möglich');
    return null;
  }
}

/** Dasselbe aus der Galerie - fuer den Galerie-Knopf in der Kamera. */
export async function ausGalerie(
  art: 'photo' | 'video',
  fehler?: (text: string) => void,
  /** false: ohne den Zuschnitt des Systems (Sticker schneidet die App selbst zu). */
  zuschneiden = true
): Promise<string | null> {
  try {
    const stand = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!(await erlaubnisSichern('galerie', stand, () => ImagePicker.requestMediaLibraryPermissionsAsync(), 'für die Auswahl aus der Galerie'))) {
      fehler?.('Ohne Zugriff auf die Galerie geht das leider nicht');
      return null;
    }

    const ergebnis = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: art === 'photo' ? ['images'] : ['videos'],
      allowsEditing: zuschneiden,
      quality: 0.8,
    });

    if (ergebnis.canceled || !ergebnis.assets.length) return null;
    return ergebnis.assets[0].uri;
  } catch {
    fehler?.('Zugriff auf die Galerie nicht möglich');
    return null;
  }
}

/**
 * Ein GIF aus der Galerie, Byte für Byte (Kasten 7). Ohne Bearbeiten und mit
 * voller Qualität: Sonst schreibt die Auswahl das Bild neu, und es steht still.
 */
export async function gifAusGalerie(fehler: (text: string) => void): Promise<{ uri: string; groesse: number | null } | null> {
  try {
    const stand = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!(await erlaubnisSichern('galerie', stand, () => ImagePicker.requestMediaLibraryPermissionsAsync(), 'für die Auswahl aus der Galerie'))) {
      fehler('Ohne Zugriff auf die Galerie geht das leider nicht');
      return null;
    }
    const ergebnis = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
    if (ergebnis.canceled || !ergebnis.assets.length) return null;
    const a = ergebnis.assets[0];
    // Erst die Größe, dann nur der Kopf: Ein riesiges Bild kommt nie ganz in den Speicher.
    try { dokumentGroessePruefen(a.uri, a.fileSize); } catch { fehler('Das GIF ist zu groß (höchstens 10 MB).'); return null; }
    // Der Inhalt zählt, nicht der Name: Ein umbenanntes Foto bliebe sonst als „GIF“ stehen.
    const kopf = await dateiKopf(a.uri, 4);
    if (!(kopf[0] === 0x47 && kopf[1] === 0x49 && kopf[2] === 0x46 && kopf[3] === 0x38)) {
      fehler('Das ist kein GIF. Fotos sendest du über das Plus.');
      return null;
    }
    return { uri: a.uri, groesse: a.fileSize ?? null };
  } catch {
    fehler('Zugriff auf die Galerie nicht möglich');
    return null;
  }
}
