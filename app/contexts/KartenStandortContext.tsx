/**
 * Hält den eigenen Standort auf der Friend-Map aktuell, solange die App offen
 * ist — auf jedem Bildschirm, nicht nur auf der Karte (Kasten 12, F1:
 * „Aktualisierung nur bei geöffneter App“).
 *
 * Jede Minute eine Messung, geschrieben wird nur nach merklicher Bewegung oder
 * nach fünf Minuten (gemeinsam/karten-standort.js, dieselbe Grenze in Schema
 * 186). Es ortet nur das Gerät, auf dem die Freigabe begonnen wurde: ein
 * zweites, daheim liegendes Gerät würde den Ort sonst hin und her schieben.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AuthContext } from './AuthContext';
import { useSupabase } from './SupabaseContext';
import * as K from '../lib/kartenStandort';

const KartenStandort = require('../../gemeinsam/karten-standort') as typeof import('../../gemeinsam/karten-standort');

export type Ortung = 'ruht' | 'sucht' | 'laeuft' | 'gesperrt' | 'kein_signal' | 'anderes_geraet' | 'netz';

interface Wert {
  /** `null`: noch nicht geladen. */
  stand: K.EigenerStand | null;
  /** Der eigene Stand ließ sich nicht laden. */
  fehlt: boolean;
  ortung: Ortung;
  /** Der gespeicherte Ort, also genau das, was andere sehen. */
  ort: { lat: number; lng: number; um: number } | null;
  neuLaden: () => Promise<void>;
  /** Fehlertext oder `null`, wenn es geklappt hat. */
  starten: (genau: boolean, minuten: number | null) => Promise<string | null>;
  beenden: () => Promise<boolean>;
}

const Kontext = createContext<Wert | null>(null);
export const useKartenStandort = () => {
  const wert = useContext(Kontext);
  if (!wert) throw new Error('KartenStandortProvider fehlt');
  return wert;
};

const TAKT_MS = 60 * 1000;

export const KartenStandortProvider = ({ children }: { children: React.ReactNode }) => {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const konto = user?.id ?? null;
  const [stand, setStand] = useState<K.EigenerStand | null>(null);
  const [fehlt, setFehlt] = useState(false);
  const [ortung, setOrtung] = useState<Ortung>('ruht');
  const [ort, setOrt] = useState<Wert['ort']>(null);
  /** Zählt jede Änderung der Freigabe und jeden Kontowechsel: späte Antworten gelten dann nicht mehr. */
  const lauf = useRef(0);
  const ortRef = useRef<Wert['ort']>(null);
  const misst = useRef<string | null>(null);
  /** Zählt jedes Verlassen des Vordergrunds: eine Messung von davor zählt danach nicht mehr. */
  const pause = useRef(0);

  const ortSetzen = useCallback((neu: Wert['ort']) => { ortRef.current = neu; setOrt(neu); }, []);
  const uebernehmen = useCallback((s: K.EigenerStand) => {
    setStand(s);
    setFehlt(false);
    if (!s.aktiv) setOrtung('ruht');
    ortSetzen(s.aktiv && s.lat != null && s.lng != null && s.vor_sekunden != null
      ? { lat: s.lat, lng: s.lng, um: Date.now() - s.vor_sekunden * 1000 } : null);
  }, [ortSetzen]);

  const neuLaden = useCallback(async () => {
    if (!supabase || !konto) return;
    const nr = lauf.current;
    try {
      const s = await K.standLaden(supabase, konto);
      if (nr === lauf.current) uebernehmen(s);
    } catch {
      if (nr === lauf.current) setFehlt(true);
    }
  }, [supabase, konto, uebernehmen]);

  // Konto gewechselt: nichts vom vorigen stehen lassen.
  useEffect(() => {
    lauf.current++;
    setStand(null);
    setFehlt(false);
    setOrtung('ruht');
    ortSetzen(null);
    void neuLaden();
    return () => { lauf.current++; };
  }, [konto, neuLaden, ortSetzen]);

  const id = stand?.aktiv ? stand.id ?? null : null;
  const genau = !!stand?.genau;

  /** Einmal messen und, wenn es sich lohnt, schreiben. */
  const runde = useCallback(async () => {
    if (!supabase || !konto || !id || AppState.currentState !== 'active') return;
    const nr = lauf.current;
    const p = pause.current;
    const marke = `${nr}:${p}`;
    if (misst.current === marke) return;
    misst.current = marke;
    const gilt = () => nr === lauf.current && p === pause.current && AppState.currentState === 'active';
    try {
      if ((await K.geraetLesen(konto)) !== id) { if (gilt()) setOrtung('anderes_geraet'); return; }
      const erlaubt = await K.darfOrten(false).catch(() => false);
      if (!gilt()) return;
      if (!erlaubt) { setOrtung('gesperrt'); return; }
      const roh = await K.messen(genau);
      if (!gilt()) return;
      if (!roh) { setOrtung('kein_signal'); return; }
      const neu = KartenStandort.runden(roh, genau);
      if (!KartenStandort.sollSchreiben(ortRef.current, neu, Date.now())) { setOrtung('laeuft'); return; }
      const antwort = await K.ortSchreiben(supabase, id, neu);
      if (nr !== lauf.current) return;
      if (antwort === 'aus') { await neuLaden(); return; }
      if (antwort === 'geschrieben') ortSetzen({ ...neu, um: Date.now() });
      setOrtung('laeuft');
    } catch {
      if (gilt()) setOrtung('netz');
    } finally {
      if (misst.current === marke) misst.current = null;
    }
  }, [supabase, konto, id, genau, neuLaden, ortSetzen]);

  useEffect(() => {
    if (!id) return;
    setOrtung('sucht');
    void runde();
    const takt = setInterval(() => void runde(), TAKT_MS);
    const abo = AppState.addEventListener('change', (zustand) => {
      if (zustand !== 'active') { pause.current++; return; }
      // Inzwischen kann sie abgelaufen oder woanders beendet sein.
      void neuLaden().then(runde);
    });
    return () => { clearInterval(takt); abo.remove(); };
  }, [id, runde, neuLaden]);

  // Auch ohne Freigabe hier: ein anderes Gerät kann inzwischen begonnen haben.
  useEffect(() => {
    if (id) return;
    const abo = AppState.addEventListener('change', (zustand) => { if (zustand === 'active') void neuLaden(); });
    return () => abo.remove();
  }, [id, neuLaden]);

  // Abgelaufen heißt aus, auch ohne Netz; danach mit der Datenbank abgleichen.
  useEffect(() => {
    if (!stand?.aktiv || stand.rest_sekunden == null) return;
    const uhr = setTimeout(() => {
      uebernehmen({ aktiv: false, unter_18: stand.unter_18 });
      void neuLaden();
    }, Math.max(0, stand.rest_sekunden) * 1000 + 1000);
    return () => clearTimeout(uhr);
  }, [stand, uebernehmen, neuLaden]);

  const starten = useCallback(async (wieGenau: boolean, minuten: number | null) => {
    if (!supabase || !konto) return 'Du bist nicht angemeldet.';
    const nr = ++lauf.current;
    try {
      if (!(await K.darfOrten(true).catch(() => false))) {
        return 'All Media darf deinen Standort nicht verwenden. Erlaube es in den Einstellungen deines Geräts oder Browsers.';
      }
      if (nr !== lauf.current) return null;
      const s = await K.freigabeStarten(supabase, konto, id, wieGenau, minuten);
      if (s.id) await K.geraetMerken(konto, s.id);
      // Weiterzählen: ein vorher begonnener Abruf darf das Ergebnis nicht überschreiben.
      if (nr === lauf.current) { lauf.current++; uebernehmen(s); }
      return null;
    } catch (e) {
      const code = (e as { code?: string })?.code;
      void neuLaden();
      return code === '42501' || code === '22023' || code === '55000'
        ? (e as Error).message
        : 'Das Teilen ließ sich nicht starten. Prüfe deine Verbindung und versuche es noch einmal.';
    }
  }, [supabase, konto, id, uebernehmen, neuLaden]);

  const beenden = useCallback(async () => {
    if (!supabase || !konto) return false;
    const nr = ++lauf.current;
    try {
      // Hat ein anderes Gerät inzwischen neu begonnen, ist trotzdem „aus“ gemeint.
      // Als Erfolg gilt nur, was die Datenbank bestätigt.
      let weg = !!id && (await K.freigabeBeenden(supabase, id));
      for (let i = 0; i < 3 && !weg; i++) {
        const jetzt = await K.standLaden(supabase, konto);
        weg = !jetzt.aktiv || !jetzt.id || (await K.freigabeBeenden(supabase, jetzt.id));
      }
      if (!weg) throw new Error('nicht beendet');
      void K.geraetVergessen(konto).catch(() => undefined);
      if (nr === lauf.current) { lauf.current++; uebernehmen({ aktiv: false, unter_18: !!stand?.unter_18 }); }
      return true;
    } catch {
      void neuLaden();
      return false;
    }
  }, [supabase, konto, id, stand, uebernehmen, neuLaden]);

  const wert = useMemo(() => ({ stand, fehlt, ortung, ort, neuLaden, starten, beenden }), [stand, fehlt, ortung, ort, neuLaden, starten, beenden]);
  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
};
