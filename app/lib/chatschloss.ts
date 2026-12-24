/*
 * Welche gesperrten Chats gerade offen sind (Messenger-Feedback Dezember 2026,
 * Kasten 4). Nur im Speicher: Neustart, F5 und Kontowechsel schließen alles.
 * App.tsx schließt einen Chat wieder, sobald keine offene Ansicht ihn mehr zeigt.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { entsperrenFragen, sperreMoeglich } from '../components/Bildschirmsperre';

const offen = new Set<string>();
const hoerer = new Set<() => void>();
let stand = 0;
let fragt = false;
const GNADE_MS = 30_000;

const melden = () => { stand += 1; hoerer.forEach((h) => h()); };
const abonnieren = (h: () => void) => { hoerer.add(h); return () => { hoerer.delete(h); }; };

/** Zählt bei jeder Änderung hoch; wer ihn liest, zeichnet neu. */
export const useSchlossStand = () => useSyncExternalStore(abonnieren, () => stand, () => stand);
export const istOffen = (chatId: string) => offen.has(chatId);
export const offeneChats = () => [...offen];

export function oeffnen(chatId: string) {
  if (!offen.has(chatId)) { offen.add(chatId); melden(); }
}
export function schliessen(ids: string[] = [...offen]) {
  const weg = ids.filter((id) => offen.delete(id));
  if (weg.length) melden();
}

/** Schließt nach 30 s im Hintergrund und beim Kontowechsel. Einmal in App.tsx. */
export function useSchlossWaechter(konto: string | null | undefined) {
  useEffect(() => () => schliessen(), [konto]);
  useEffect(() => {
    let weg: number | null = null;
    const abo = AppState.addEventListener('change', (z) => {
      if (z !== 'active') { weg ??= Date.now(); return; }
      if (weg !== null && Date.now() - weg > GNADE_MS && !fragt) schliessen();
      weg = null;
    });
    return () => abo.remove();
  }, []);
}

/** Face ID oder Gerätecode. `code`: dieses Gerät kann nicht prüfen, der Entsperrcode muss her. */
export async function geraetFragen(grund: string): Promise<{ ergebnis: 'ok' | 'nein' | 'code'; fehler?: string }> {
  if (Platform.OS === 'web' || !(await sperreMoeglich())) return { ergebnis: 'code' };
  if (fragt) return { ergebnis: 'nein' };
  fragt = true;
  try {
    const r = await entsperrenFragen(grund);
    if (r.ok) return { ergebnis: 'ok' };
    return r.fehler === 'Auf diesem Gerät ist kein Gerätecode eingerichtet.' ? { ergebnis: 'code' } : { ergebnis: 'nein', fehler: r.fehler };
  } finally {
    fragt = false;
  }
}
