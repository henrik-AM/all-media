/**
 * G15-5 (Schema 171): Trägt ein Konto das Label „KI-Konto“?
 *
 * Die Regel (ab 3 KI-Beiträgen in 30 Tagen, Henrik 17.12.2026) steht nur in
 * der Datenbank (ki_konten). Gefragt wird beim Öffnen des Profils, nach
 * `stand` (z. B. die geladene Beitragsliste — neues Objekt bei jedem
 * Neuladen), bei Rückkehr in die App und jede Minute, solange das Profil
 * offen ist (Gegenprüfung R1/10): Berichtigung oder Ablauf der 30 Tage
 * ändern den Stand, ohne dass sich die Beitragszahl ändert.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useSupabase } from '../contexts/SupabaseContext';
import { kiKonten } from './aktionen';

const NACHFRAGEN_MS = 60_000;

export function useKiKonto(kontoId: string | null | undefined, stand?: unknown): boolean {
  const { supabase } = useSupabase();
  const [ja, setJa] = useState(false);

  // Anderes Konto: altes Label sofort weg, nicht erst nach der Antwort.
  useEffect(() => setJa(false), [kontoId]);

  useEffect(() => {
    if (!supabase || !kontoId) return;
    let aktiv = true;
    const fragen = () =>
      kiKonten(supabase, [kontoId])
        .then((menge) => aktiv && setJa(menge.has(kontoId)))
        .catch(() => aktiv && setJa(false));
    fragen();
    const uhr = setInterval(fragen, NACHFRAGEN_MS);
    const horcher = AppState.addEventListener('change', (z) => {
      if (z === 'active') fragen();
    });
    return () => {
      aktiv = false;
      clearInterval(uhr);
      horcher.remove();
    };
  }, [supabase, kontoId, stand]);
  return ja;
}
