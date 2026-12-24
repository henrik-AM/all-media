import { zielVerhaeltnis, zuschnitt } from './kameraRegeln';
import { Platform } from 'react-native';

/**
 * Ein Foto auf den Ausschnitt der Vorschau und die gewählte Kante bringen.
 *
 * Das iPhone schneidet selbst auf die Vorschau zu, Android und der Browser
 * liefern das ganze Sensorbild. Durch das neue JPEG fallen Aufnahmeort und
 * HEIC weg — auch bei Galeriefotos, die deshalb ebenfalls hier durchgehen.
 */
export async function fotoAufbereiten(
  uri: string,
  { vorschau, kante }: { vorschau?: number; kante?: number | null } = {}
): Promise<{ uri: string; breite: number; hoehe: number }> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const roh = await ImageManipulator.manipulate(uri).renderAsync();
  const auftrag = ImageManipulator.manipulate(uri);
  let { width, height } = roh;
  roh.release?.();
  const teil = vorschau ? zuschnitt(width, height, zielVerhaeltnis(width, height, vorschau, Platform.OS !== 'web')) : null;
  if (teil) { auftrag.crop(teil); width = teil.width; height = teil.height; }
  const f = kante ? kante / Math.max(width, height) : 1;
  if (f < 1) auftrag.resize({ width: Math.round(width * f), height: Math.round(height * f) });
  const bild = await auftrag.renderAsync();
  const fertig = await bild.saveAsync({ compress: 0.9, format: SaveFormat.JPEG });
  const ergebnis = { uri: fertig.uri, breite: bild.width, hoehe: bild.height };
  bild.release?.();
  return ergebnis;
}
