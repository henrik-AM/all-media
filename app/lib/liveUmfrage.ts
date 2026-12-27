/**
 * Abstimmungen im Livestream (OF Allein 15, Schema 194). Wer starten, beenden
 * und abstimmen darf, entscheidet die Datenbank; Zahlen je Antwort liefert sie
 * erst nach der eigenen Stimme, nach dem Ende oder an die Person, die sendet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { SupabaseClient } from '@supabase/supabase-js';
import { Umfrage } from '../types';

interface Roh {
  id: string; frage: string; antworten: string[]; beendet: boolean;
  eigene: number | null; gesamt: number; stimmen: number[] | null;
}

const lesen = (r: Roh | null): Umfrage | null => r && {
  id: r.id, frage: r.frage, mehrfach: false, beendet: r.beendet, gesamt: r.gesamt,
  antworten: r.antworten.map((text, i) => ({ id: String(i), text, stimmen: r.stimmen?.[i] ?? 0, gewaehlt: r.eigene === i })),
};

/** Lädt im selben Takt wie die Live-Kommentare, getrennt von ihnen: Ein Fehler hier hält die Spalte nicht an. */
export function useLiveUmfrage(client: SupabaseClient | null, postId: string | null) {
  const [stand, setStand] = useState<{ postId: string; umfrage: Umfrage | null } | null>(null);
  const post = useRef(postId);
  post.current = postId;
  // Eine überholte Antwort darf eine neuere nicht zurückdrehen.
  const abruf = useRef({ nummer: 0, gezeigt: 0 });

  const holen = useCallback(async () => {
    if (!client || !postId) return;
    const nummer = ++abruf.current.nummer;
    const { data, error } = await client.rpc('stream_umfrage', { p_post: postId });
    if (error || post.current !== postId || nummer < abruf.current.gezeigt) return;
    abruf.current.gezeigt = nummer;
    setStand({ postId, umfrage: lesen(data) });
  }, [client, postId]);

  useEffect(() => {
    if (!postId) return;
    void holen();
    const uhr = setInterval(holen, 4000);
    return () => clearInterval(uhr);
  }, [postId, holen]);

  /** Gibt den Fehlersatz zurück oder null. Die Antwort enthält den neuen Stand. */
  const rufen = async (name: string, werte: object): Promise<string | null> => {
    if (!client || !postId) return 'Dafür musst du angemeldet sein.';
    const nummer = ++abruf.current.nummer;
    const { data, error } = await client.rpc(name, werte);
    if (error) {
      void holen();
      return error.code === 'PGRST202' ? 'Abstimmungen gehen gerade noch nicht.' : error.message || 'Das hat nicht geklappt.';
    }
    if (post.current === postId) {
      // Ein später gestarteter Abruf ist schon da: Diese Antwort ist älter (die Abstimmung kann
      // inzwischen beendet sein). Dann neu nachsehen, statt sie wieder zu öffnen.
      if (nummer < abruf.current.gezeigt) { void holen(); return null; }
      // Was vor dieser Antwort losging, ist älter.
      abruf.current.gezeigt = ++abruf.current.nummer;
      setStand({ postId, umfrage: lesen(data) });
    }
    return null;
  };

  const umfrage = stand && stand.postId === postId ? stand.umfrage : null;
  const kette = useRef<Promise<unknown>>(Promise.resolve());
  return {
    umfrage,
    starten: (frage: string, antworten: string[]) => rufen('stream_umfrage_starten', { p_post: postId, p_frage: frage, p_antworten: antworten }),
    beenden: (id: string) => rufen('stream_umfrage_beenden', { p_umfrage: id }),
    /** Schnelles Umentscheiden der Reihe nach, sonst gewinnt die langsamere Anfrage. */
    stimmen: (id: string, antwort: string) => {
      const lauf = kette.current.then(() => rufen('stream_umfrage_stimmen', { p_umfrage: id, p_antwort: Number(antwort) }));
      kette.current = lauf.catch(() => undefined);
      return lauf;
    },
  };
}
