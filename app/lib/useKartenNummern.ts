/**
 * Telefonnummern zu den Kontaktkarten des offenen Messenger-Chats
 * (Messenger-Feedback Dezember 2026, Kasten 5.6). Sie stehen nie in der
 * Nachricht: Die Datenbank gibt sie bei jedem Öffnen neu heraus, solange die
 * geteilte Person das erlaubt (kontaktkarten_nummern, Schema 191).
 */
import { useEffect, useMemo, useState } from 'react';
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
    let gilt = true;
    kartenNummern(client, schluessel.split(','))
      .then((n) => { if (gilt) setNummern(n); })
      // Ohne Antwort keine Nummer: Die Karte bleibt ohne sie vollständig.
      .catch((e) => { console.warn('Kartennummern:', e?.message ?? e); if (gilt) setNummern({}); });
    return () => { gilt = false; };
  }, [client, schluessel]);
  return nummern;
}
