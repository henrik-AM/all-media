/**
 * Die Orte der Kontakte, solange die Friend-Map offen ist (Kasten 12). Nur im
 * Arbeitsspeicher; wer darin steht, entscheidet die Datenbank bei jedem Abruf.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSupabase } from '../contexts/SupabaseContext';
import { kontaktorteLaden, type Kontaktort } from './kartenStandort';

const KartenStandort = require('../../gemeinsam/karten-standort') as typeof import('../../gemeinsam/karten-standort');
const TAKT_MS = 30 * 1000;
/** Ohne Bestätigung durch die Datenbank höchstens so lange zeigen: die Freigabe kann beendet sein. */
const UNBESTAETIGT_MS = 2 * 60 * 1000;

export interface OrtJetzt extends Kontaktort { alter: number }

export function useKontaktorte(konto: string) {
  const { supabase } = useSupabase();
  const [geladen, setGeladen] = useState<{ konto: string; um: number; orte: Kontaktort[] } | null>(null);
  const [fehler, setFehler] = useState(false);
  const [jetzt, setJetzt] = useState(Date.now());
  const nummer = useRef(0);

  const laden = useCallback(async () => {
    if (!supabase || !konto || AppState.currentState !== 'active') return;
    const nr = ++nummer.current;
    const um = Date.now();
    try {
      const orte = await kontaktorteLaden(supabase, konto);
      if (nr !== nummer.current) return;
      setGeladen({ konto, um, orte: orte ?? [] });
      setFehler(false);
    } catch {
      if (nr === nummer.current) setFehler(true);
    }
    setJetzt(Date.now());
  }, [supabase, konto]);

  useEffect(() => {
    void laden();
    const takt = setInterval(() => { setJetzt(Date.now()); void laden(); }, TAKT_MS);
    const abo = AppState.addEventListener('change', (z) => { if (z === 'active') { setJetzt(Date.now()); void laden(); } });
    return () => { nummer.current++; clearInterval(takt); abo.remove(); };
  }, [laden]);

  // Endet eine Freigabe gleich oder fehlt die Bestätigung, verschwindet die Nadel pünktlich, auch ohne Netz.
  useEffect(() => {
    if (!geladen) return;
    const enden = [geladen.um + UNBESTAETIGT_MS, ...geladen.orte.flatMap((o) => (o.rest_sekunden == null ? [] : [geladen.um + o.rest_sekunden * 1000]))]
      .filter((um) => um > Date.now());
    if (!enden.length) return;
    const uhr = setTimeout(() => setJetzt(Date.now()), Math.min(...enden) - Date.now() + 50);
    return () => clearTimeout(uhr);
  }, [geladen, jetzt]);

  const gilt = geladen && geladen.konto === konto && jetzt - geladen.um < UNBESTAETIGT_MS ? geladen : null;
  const orte: OrtJetzt[] = (gilt?.orte ?? [])
    .map((o) => ({ ...o, alter: o.vor_sekunden + Math.max(0, jetzt - gilt!.um) / 1000 }))
    .filter((o) => o.alter < KartenStandort.HOECHSTALTER && (o.rest_sekunden == null || jetzt < gilt!.um + o.rest_sekunden * 1000));
  return { orte, geladen: !!gilt, fehler, jetzt };
}
