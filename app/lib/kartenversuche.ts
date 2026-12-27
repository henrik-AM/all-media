import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import type { Kartenversuche } from './aktionen';

/** Danach ist erneutes Teilen eine neue Karte und nicht mehr die Wiederholung. */
const FRIST_MS = 10 * 60_000;

/**
 * Kennungen unbestätigter Kontaktkarten, je Chat ein Eintrag auf dem Gerät. Sie
 * überstehen das Schließen des Blatts, Neuladen und einen App-Neustart: Wer nach einer
 * verlorenen Antwort noch einmal teilt, schickt dieselbe Karte und keine zweite.
 * Der Eintrag enthält nur Kennungen und verschwindet, sobald die Karte bestätigt ist.
 */
export function kartenversuche(ichId: string, personId: string): Kartenversuche {
  const platz = (chatId: string) => `allmedia.kartenversuch.${ichId}.${personId}.${chatId}`;
  // Ohne Gerätespeicher (Browser im strengen Modus) gilt es wenigstens, solange das Blatt offen ist.
  const hier = new Map<string, string>();
  return {
    neu: randomUUID,
    offen: async (chatId) => {
      if (hier.has(chatId)) return hier.get(chatId)!;
      try {
        const e = JSON.parse((await AsyncStorage.getItem(platz(chatId))) ?? 'null') as { id: string; seit: number } | null;
        return e && Date.now() - e.seit < FRIST_MS ? e.id : null;
      } catch { return null; }
    },
    merken: async (chatId, id) => {
      hier.set(chatId, id);
      await AsyncStorage.setItem(platz(chatId), JSON.stringify({ id, seit: Date.now() })).catch(() => {});
    },
    fertig: async (chatId) => {
      hier.delete(chatId);
      await AsyncStorage.removeItem(platz(chatId)).catch(() => {});
    },
  };
}
