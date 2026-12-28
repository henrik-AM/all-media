/**
 * Telefonnummern zu den Kontaktkarten des offenen Messenger-Chats
 * (Messenger-Feedback Dezember 2026, Kasten 5.6). Sie stehen nie in der
 * Nachricht: Die Datenbank gibt sie bei jedem Öffnen neu heraus, solange die
 * geteilte Person das erlaubt (kontaktkarten_nummern, Schema 191).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import { kartenNummern } from './aktionen';

const GILT_MS = 45_000;

export function useKartenNummern(client: SupabaseClient | null, messenger: boolean, messages: Message[]): Record<string, string> {
  const [nummern, setNummern] = useState<Record<string, string>>({});
  const schluessel = useMemo(
    () => (messenger ? messages.filter((m) => m.kontakt && !m.zurueckgenommen && /^[0-9a-f-]{36}$/i.test(m.id)).map((m) => m.id).join() : ''),
    [messenger, messages],
  );
  // Über einen Wechsel der Kartenliste hinweg: Kommt eine Karte dazu, läuft die Frist der gezeigten Nummern weiter.
  const frist = useRef<{ ablauf: number; ende?: ReturnType<typeof setTimeout> }>({ ablauf: 0 }).current;
  useEffect(() => () => clearTimeout(frist.ende), []);
  useEffect(() => {
    const weg = () => { clearTimeout(frist.ende); frist.ablauf = 0; setNummern({}); };
    if (!client || !schluessel) return weg();
    let gilt = true, lauf = 0;
    const holen = () => {
      const dieser = ++lauf, beginn = Date.now();
      const setzen = (n: Record<string, string>) => {
        if (!gilt || dieser !== lauf) return;
        // Eine Bestätigung gilt 45 s ab der Frage. Hängt die nächste, verschwindet die Nummer trotzdem.
        frist.ablauf = beginn + GILT_MS;
        clearTimeout(frist.ende);
        if (Date.now() >= frist.ablauf) return weg();
        setNummern(n);
        frist.ende = setTimeout(weg, frist.ablauf - Date.now());
      };
      kartenNummern(client, schluessel.split(','))
        .then(setzen)
        // Ohne Antwort keine Nummer: Die Karte bleibt ohne sie vollständig.
        .catch((e) => { console.warn('Kartennummern:', e?.message ?? e); setzen({}); });
    };
    holen();
    // Einen Widerruf meldet niemand: im offenen Chat jede halbe Minute und bei der Rückkehr in die App nachfragen.
    const uhr = setInterval(() => { if (AppState.currentState === 'active') holen(); }, 30_000);
    const wach = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      // Im Hintergrund stehen Zeitgeber still.
      if (frist.ablauf && Date.now() >= frist.ablauf) weg();
      holen();
    });
    return () => { gilt = false; clearInterval(uhr); wach.remove(); };
  }, [client, schluessel]);
  return nummern;
}
