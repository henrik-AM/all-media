/**
 * G15-5 (Schema 171): Trägt ein Konto das Label „KI-Konto“?
 *
 * Die Regel (ab 3 KI-Beiträgen in 30 Tagen, Henrik 17.12.2026) steht nur in
 * der Datenbank (ki_konten). Hier wird beim Öffnen des Profils gefragt und
 * nach `stand` (z. B. Anzahl eigener Beiträge) erneut — so fällt das Label
 * auch ohne Neustart weg oder kommt hinzu.
 */
import { useEffect, useState } from 'react';
import { useSupabase } from '../contexts/SupabaseContext';
import { kiKonten } from './aktionen';

export function useKiKonto(kontoId: string | null | undefined, stand?: unknown): boolean {
  const { supabase } = useSupabase();
  const [ja, setJa] = useState(false);
  useEffect(() => {
    setJa(false);
    if (!supabase || !kontoId) return;
    let aktiv = true;
    kiKonten(supabase, [kontoId])
      .then((menge) => aktiv && setJa(menge.has(kontoId)))
      .catch(() => aktiv && setJa(false));
    return () => {
      aktiv = false;
    };
  }, [supabase, kontoId, stand]);
  return ja;
}
