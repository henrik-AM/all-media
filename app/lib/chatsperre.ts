import { useCallback, useEffect, useState } from 'react';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from './aktionen';

/** Je Konto und Chat: der zuletzt gewählte Stand, solange und nachdem er gespeichert wird. */
interface Vormerkung { wert: boolean; nr: number; laeuft: number; kette: Promise<unknown> }
const vorgemerkt = new Map<string, Vormerkung>();
const hoerer = new Set<() => void>();
const melden = () => hoerer.forEach((h) => h());

/**
 * Der Schalter „Chat sperren“ in Kontaktinfo und Gruppeninfo (chat_members.is_locked).
 *
 * Kasten M23-1: Wer umlegt, kurz weitergeht und zurückkommt, sah sonst den alten
 * Stand, wenn das Lesen schneller war als das Speichern. Darum zählt eine
 * Bedienung mehr als jede Antwort, die vor ihrem Ende losgeschickt wurde.
 */
export function useChatsperre(chatId: string | undefined, ichId: string | null | undefined, anfang: boolean, onNotice: (text: string) => void) {
  const { supabase } = useSupabase();
  const schluessel = `${ichId}|${chatId}`;
  const [gesperrt, setGesperrt] = useState(() => vorgemerkt.get(schluessel)?.wert ?? anfang);

  useEffect(() => {
    if (!supabase || !ichId || !chatId) return;
    let gilt = true;
    const zeigen = () => { const v = vorgemerkt.get(schluessel); if (gilt && v) setGesperrt(v.wert); };
    hoerer.add(zeigen);
    const vorher = vorgemerkt.get(schluessel);
    const nr = vorher?.laeuft ? -1 : vorher?.nr ?? 0;
    supabase.from('chat_members').select('is_locked').eq('chat_id', chatId).eq('user_id', ichId).maybeSingle()
      .then(({ data, error }: any) => {
        if (!gilt || error || !data) return;
        if ((vorgemerkt.get(schluessel)?.nr ?? 0) !== nr) return zeigen();
        vorgemerkt.delete(schluessel);
        setGesperrt(Boolean(data.is_locked));
      });
    return () => { gilt = false; hoerer.delete(zeigen); };
  }, [supabase, ichId, chatId, schluessel]);

  const umlegen = useCallback(() => {
    if (!chatId) return onNotice('Noch kein Chat mit dieser Person');
    if (!supabase || !ichId) return onNotice('Dafür musst du angemeldet sein');
    const jetzt = !gesperrt;
    const v = vorgemerkt.get(schluessel) ?? { wert: gesperrt, nr: 0, laeuft: 0, kette: Promise.resolve() };
    v.wert = jetzt; v.nr += 1; v.laeuft += 1;
    const nr = v.nr;
    vorgemerkt.set(schluessel, v);
    setGesperrt(jetzt);
    onNotice(jetzt ? 'Chat gesperrt' : 'Chatsperre aufgehoben');
    // Nacheinander: zweimal schnell getippt darf nicht in falscher Reihenfolge ankommen.
    v.kette = v.kette
      .then(() => Aktion.chatEinstellung(supabase, ichId, chatId, 'sperren', jetzt))
      .catch((e: any) => {
        console.error('Die Chatsperre fehlgeschlagen:', e?.message ?? e);
        if (v.nr === nr) v.wert = !jetzt;
        onNotice('Die Chatsperre hat nicht geklappt');
      })
      .then(() => { v.laeuft -= 1; melden(); });
  }, [supabase, ichId, chatId, schluessel, gesperrt, onNotice]);

  return [gesperrt, umlegen] as const;
}
