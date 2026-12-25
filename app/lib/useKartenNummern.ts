/**
 * Telefonnummern zu den Kontaktkarten des offenen Messenger-Chats
 * (Messenger-Feedback Dezember 2026, Kasten 5.6). Sie stehen nie in der
 * Nachricht: Die Datenbank gibt sie bei jedem Öffnen neu heraus, solange die
 * geteilte Person das erlaubt (kontaktkarten_nummern, Schema 191).
 */
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import { kartenNummern } from './aktionen';

export function useKartenNummern(client: SupabaseClient | null, messenger: boolean, messages: Message[]): Record<string, string> {
  const [nummern, setNummern] = useState<Record<string, string>>({});
  const schluessel = useMemo(
    () => (messenger ? messages.filter((m) => m.kontakt && !m.zurueckgenommen && /^[0-9a-f-]{36}$/i.test(m.id)).map((m) => m.id).join() : ''),
    [messenger, messages],
  );
  useEffect(() => {
    if (!client || !schluessel) return setNummern({});
    let gilt = true, lauf = 0;
    const holen = () => {
      const dieser = ++lauf;
      const setzen = (n: Record<string, string>) => { if (gilt && dieser === lauf) setNummern(n); };
      kartenNummern(client, schluessel.split(','))
        .then(setzen)
        // Ohne Antwort keine Nummer: Die Karte bleibt ohne sie vollständig.
        .catch((e) => { console.warn('Kartennummern:', e?.message ?? e); setzen({}); });
    };
    holen();
    // Einen Widerruf meldet niemand: im offenen Chat jede halbe Minute und bei der Rückkehr in die App nachfragen.
    const uhr = setInterval(() => { if (AppState.currentState === 'active') holen(); }, 30_000);
    const wach = AppState.addEventListener('change', (s) => { if (s === 'active') holen(); });
    return () => { gilt = false; clearInterval(uhr); wach.remove(); };
  }, [client, schluessel]);
  return nummern;
}
