import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { AppState, Platform } from 'react-native';
import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { websiteAuthOptionen } from '../lib/websiteAuth';
import { sitzungsspeicher } from '../lib/sitzungsspeicher';
import { SUPABASE_CONFIG, isSupabaseConfigured } from '../constants/supabase';

interface SupabaseContextValue {
  supabase: SupabaseClient | null;
  isConfigured: boolean;
}

const SupabaseContext = createContext<SupabaseContextValue>({ supabase: null, isConfigured: false });

export function SupabaseProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<SupabaseContextValue>(() => {
    if (!isSupabaseConfigured()) {
      return { supabase: null, isConfigured: false };
    }
    return {
      /*
       * Die Anmeldung muss den App-Start ueberleben.
       *
       * Ohne diese Einstellungen legt supabase-js seine Sitzung dorthin, wo
       * ein Browser sie erwartet — localStorage. Das gibt es auf dem Handy
       * nicht, also lag sie nur im Arbeitsspeicher und war bei jedem Start
       * weg.
       *
       * Sichtbar wurde das als leere App: AuthContext merkt sich das Konto
       * selbst in AsyncStorage und meldete also "angemeldet", waehrend
       * supabase-js keine Sitzung mehr hatte. Jede Abfrage lief damit als
       * anonymer Zugriff — und den lassen die Regeln der Datenbank nicht zu.
       * Kein Fehler, keine Meldung, nur nichts.
       *
       * detectSessionInUrl gehoert zum Anmelden ueber eine Weiterleitung im
       * Browser; in einer App gibt es keine solche Adresse.
       *
       * Sicherheitspruefung 04.09.2026 (Fund 12): der Speicher ist nicht mehr
       * AsyncStorage, sondern der Schluesselbund des Geraets. Warum und mit
       * welcher Falle, steht in lib/sitzungsspeicher.ts.
       */
      supabase: createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
        auth: {
          storage: sitzungsspeicher,
          persistSession: true,
          autoRefreshToken: true,
          ...websiteAuthOptionen(),
        },
      }),
      isConfigured: true,
    };
  }, []);

  /*
   * Die Anmeldung nur erneuern, solange die App vorn ist (OF Allein 1). Im
   * Hintergrund lief der Takt weiter und griff bei gesperrtem iPhone in den
   * Schluesselbund. Beim Zurueckkehren prueft startAutoRefresh sofort. Der
   * Browser regelt das selbst (visibilitychange).
   */
  useEffect(() => {
    const auth = value.supabase?.auth;
    if (!auth || Platform.OS === 'web') return;
    const takt = (zustand: string) => void (zustand === 'active' ? auth.startAutoRefresh() : auth.stopAutoRefresh());
    // Startet die App im Hintergrund, kommt kein Wechsel. Den Takt setzt supabase-js erst nach initialize() auf.
    void auth.initialize().then(() => {
      if (AppState.currentState === 'background') takt('background');
    });
    const abo = AppState.addEventListener('change', takt);
    return () => abo.remove();
  }, [value]);

  return <SupabaseContext.Provider value={value}>{children}</SupabaseContext.Provider>;
}

export function useSupabase() {
  return useContext(SupabaseContext);
}
