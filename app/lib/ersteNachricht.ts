import { useEffect, useState } from 'react';
import { useSupabase } from '../contexts/SupabaseContext';

/**
 * Darf in einem Chat mit laufender eigener Anfrage noch die erste Nachricht raus?
 *
 * F-04 (24.12.2026): Nach „Kontakt hinzufügen“ öffnet sich der Chat, das Feld
 * war aber sofort gesperrt („Warten auf Annahme …“), obwohl noch nichts
 * geschrieben war. Die Datenbank erlaubt genau eine Nachricht vor der Annahme
 * (`anfrage_erlaubt`, Schema 21). Gefragt wird sie selbst: Ein geleerter
 * Verlauf sieht hier leer aus, dort zählt die alte Nachricht weiter.
 *
 * Solange die Antwort aussteht oder ausbleibt, bleibt das Feld gesperrt.
 */
export function useErsteNachrichtFrei(chatId: string, ichId: string | null | undefined, wartet: boolean): boolean {
  const { supabase } = useSupabase();
  const [frei, setFrei] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !ichId || !wartet) return;
    let gilt = true;
    supabase
      .rpc('anfrage_erlaubt', { ziel_chat: chatId, absender: ichId })
      .then(({ data, error }: any) => {
        if (error) console.error('Anfragestand prüfen fehlgeschlagen:', error.message);
        if (gilt) setFrei(data === true ? chatId : null);
      });
    return () => {
      gilt = false;
      setFrei(null);
    };
  }, [supabase, chatId, ichId, wartet]);

  return wartet && frei === chatId;
}
