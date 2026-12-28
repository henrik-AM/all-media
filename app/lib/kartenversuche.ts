import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import type { Kartenversuche } from './aktionen';

/**
 * Kennungen unbestätigter Kontaktkarten, je Chat ein Eintrag auf dem Gerät. Sie
 * überstehen das Schließen des Blatts, Neuladen und einen App-Neustart: Wer nach einer
 * verlorenen Antwort noch einmal teilt, schickt dieselbe Karte und keine zweite, auch Tage
 * später: Erst wenn feststeht, was aus ihr wurde, gibt es eine neue Kennung.
 * Der Eintrag enthält nur Kennungen und verschwindet, sobald die Karte bestätigt ist.
 */
export function kartenversuche(ichId: string, personId: string): Kartenversuche {
  const platz = (chatId: string) => `allmedia.kartenversuch.${ichId}.${personId}.${chatId}`;
  // Ohne Gerätespeicher (Browser im strengen Modus) gilt es wenigstens, solange das Blatt offen ist.
  const hier = new Map<string, string>();
  return {
    schonDa: 0,
    neu: randomUUID,
    offen: async (chatId) => {
      if (hier.has(chatId)) return hier.get(chatId)!;
      try {
        const e = JSON.parse((await AsyncStorage.getItem(platz(chatId))) ?? 'null') as { id: string } | null;
        return e?.id ?? null;
      } catch { return null; }
    },
    merken: async (chatId, id) => {
      hier.set(chatId, id);
      await AsyncStorage.setItem(platz(chatId), JSON.stringify({ id })).catch(() => {});
    },
    fertig: async (chatId) => {
      hier.delete(chatId);
      await AsyncStorage.removeItem(platz(chatId)).catch(() => {});
    },
  };
}
