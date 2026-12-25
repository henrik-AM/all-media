/**
 * Den Inhalt einer gewählten oder erzeugten Datei lesen.
 *
 * Auf Android nicht per fetch: Expo Go legt Dateien in einem Ordner mit
 * Prozentzeichen ab (%40…%2F…), und Expos fetch sucht dort den kodierten
 * statt des echten Pfads — jede Datei endet mit 404.
 */
import { Platform } from 'react-native';

export async function dateiInhalt(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'android' && /^(file|content):/i.test(uri)) {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const b = await new File(uri).bytes();
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const antwort = await fetch(uri);
  if (!antwort.ok) throw new Error(`Die Aufnahme ließ sich nicht lesen (${antwort.status})`);
  return antwort.arrayBuffer();
}
