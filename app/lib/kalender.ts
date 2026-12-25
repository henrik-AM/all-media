/** Ein Ereignis aus dem Chat als Kalenderdatei weitergeben (Messenger-Feedback Dezember 2026, Kasten 6). */
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Ereignis } from '../../gemeinsam/chatkarten';
import { dateiWeitergeben } from './dateiWeitergeben';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

/** Gibt den Satz für die Meldung zurück, oder null, wenn das Teilen-Blatt schon alles sagt. */
export async function inKalender(e: Ereignis, nachrichtId: string, fassung?: string): Promise<string | null> {
  const inhalt = ChatKarten.alsIcs(e, nachrichtId, fassung);
  if (Platform.OS === 'web') {
    return (await dateiWeitergeben(inhalt, 'Ereignis.ics', 'text/calendar')) === 'geladen'
      ? 'Kalenderdatei geladen. Öffne sie, um den Termin einzutragen.' : null;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Dateien lassen sich hier gerade nicht teilen.');
  // Je Vorgang eine eigene Datei: Android liest sie noch, wenn schon die nächste geteilt wird.
  const datei = new File(Paths.cache, `Ereignis-${Date.now().toString(36)}.ics`);
  try {
    if (datei.exists) datei.delete();
    datei.create();
    datei.write(inhalt);
    await Sharing.shareAsync(datei.uri, { dialogTitle: 'In Kalender übernehmen', mimeType: 'text/calendar', UTI: 'com.apple.ical.ics' });
  } finally {
    // Android gibt die Datei erst nach dem Schließen des Blatts an die gewählte App.
    if (Platform.OS === 'ios' && datei.exists) datei.delete();
    else setTimeout(() => { try { if (datei.exists) datei.delete(); } catch { /* der Cache räumt sich selbst */ } }, 60_000);
  }
  return null;
}
