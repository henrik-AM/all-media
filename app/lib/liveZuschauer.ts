/**
 * Wie viele sehen gerade zu? (OF Allein 21, Schema 198)
 *
 * Die Datenbank zählt Lebenszeichen der letzten 20 Sekunden; wer sendet, zählt
 * nicht mit. Wer zusieht, sagt sie niemandem. `null` heißt „unbekannt“ (lädt,
 * Netz weg, Schema fehlt): Dann steht keine Zahl da, auch keine 0 und keine alte.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'expo-crypto';

const TAKT_MS = 4000;
const GILT_MS = 12000;

export function useLiveZuschauer(client: SupabaseClient | null, postId: string | null): number | null {
  const [stand, setStand] = useState<{ postId: string; zahl: number } | null>(null);

  useEffect(() => {
    if (!client || !postId) return;
    let da = true;
    // Je offenem Player eine eigene Kennung: Schließt man einen von zweien, zählt der andere weiter.
    const player = randomUUID();
    let aktiv = AppState.currentState !== 'background';
    let frisch = 0;
    // Der Reihe nach: Eine Meldung, die noch unterwegs ist, darf die Abmeldung nicht überholen.
    let kette: Promise<unknown> = Promise.resolve();
    let wartet = false;
    const rufen = (weg: boolean) =>
      (kette = kette.then(async () => {
        if (!weg) wartet = false;
        if (!weg && (!da || !aktiv)) return;
        const { data, error } = await client.rpc('stream_zuschauen', { p_post: postId, p_weg: weg, p_player: player });
        if (weg || !da || !aktiv) return;
        if (!error && typeof data === 'number') {
          frisch = Date.now();
          setStand({ postId, zahl: data });
        } else if (!error || Date.now() - frisch > GILT_MS) setStand(null);
      }).catch(() => undefined));
    const melden = () => {
      if (!aktiv) return;
      if (frisch && Date.now() - frisch > GILT_MS) setStand(null);
      if (wartet) return;
      wartet = true;
      void rufen(false);
    };
    melden();
    const uhr = setInterval(melden, TAKT_MS);
    // Im Hintergrund sieht niemand zu.
    const horcher = AppState.addEventListener('change', (z) => {
      const jetzt = z !== 'background';
      if (jetzt === aktiv) return;
      aktiv = jetzt;
      if (jetzt) return melden();
      setStand(null);
      void rufen(true);
    });
    return () => {
      da = false;
      clearInterval(uhr);
      horcher.remove();
      void rufen(true);
    };
  }, [client, postId]);

  return stand && stand.postId === postId ? stand.zahl : null;
}
