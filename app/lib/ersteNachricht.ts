import { useEffect, useState } from 'react';
import { useSupabase } from '../contexts/SupabaseContext';

const NOCHMAL_MS = 5000;

/**
 * Chats, deren erste Nachricht gerade gesendet wird. Außerhalb des Bildschirms:
 * Wer den Chat verlässt und zurückkommt, könnte sonst eine zweite losschicken,
 * bevor die erste gespeichert ist.
 */
const unterwegs = new Set<string>();
const lauscher = new Set<() => void>();

/** Beginn und Ende des Sendens melden. Danach fragt jeder offene Chat die Datenbank neu. */
export function ersteUnterwegsSetzen(chatId: string, an: boolean) {
  if (an) unterwegs.add(chatId);
  else if (!unterwegs.delete(chatId)) return;
  lauscher.forEach((f) => f());
}

export const ersteIstUnterwegs = (chatId: string) => unterwegs.has(chatId);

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
    let uhr: ReturnType<typeof setTimeout> | undefined;
    let lauf = 0;
    const fragen = async () => {
      const nr = ++lauf;
      clearTimeout(uhr);
      setFrei(null);
      if (unterwegs.has(chatId)) return; // gefragt wird, sobald das Senden zu Ende ist
      const { data, error } = await supabase.rpc('anfrage_erlaubt', { ziel_chat: chatId, absender: ichId });
      if (!gilt || nr !== lauf) return;
      if (error) {
        // Ein Aussetzer darf die erlaubte Nachricht nicht bis zum nächsten Öffnen sperren.
        console.warn('Anfragestand prüfen fehlgeschlagen:', error.message);
        uhr = setTimeout(fragen, NOCHMAL_MS);
        return;
      }
      setFrei(data === true ? chatId : null);
    };
    lauscher.add(fragen);
    void fragen();
    return () => {
      gilt = false;
      lauscher.delete(fragen);
      clearTimeout(uhr);
      setFrei(null);
    };
  }, [supabase, chatId, ichId, wartet]);

  return wartet && frei === chatId;
}
