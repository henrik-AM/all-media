import React, { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import * as Location from 'expo-location';
import type { SupabaseClient } from '@supabase/supabase-js';
import { freigeben, laufzeiten, type Standort } from '../../gemeinsam/live-standort';
import { useSupabase } from '../contexts/SupabaseContext';
import { themenStyles, spacing, typography, useFarbthema } from '../constants/design';
import { Text } from './AppText';
import { Druck } from './Druck';
import { EinstellungSheet } from './EinstellungSheet';

interface Props {
  chatId: string;
  empfaenger: string;
  name: string;
  auswahlOffen: boolean;
  onAuswahlZu: () => void;
  /** Die Auswahl beantwortet eine Anfrage: `annehmen` startet die Freigabe in der Datenbank und gibt ihre Kennung zurück. */
  annehmen?: ((minuten: number) => Promise<string>) | null;
  onNotice?: (text: string) => void;
}

async function rpc<T>(client: SupabaseClient, funktion: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(funktion, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export function LiveStandortChat({ chatId, empfaenger, name, auswahlOffen, onAuswahlZu, annehmen, onNotice }: Props) {
  useFarbthema();
  const { supabase } = useSupabase();
  const [standort, setStandort] = useState<Standort | null>(null);
  const [status, setStatus] = useState<'aus' | 'startet' | 'aktiv' | 'stoppt' | 'stoppFehler'>('aus');
  const stopp = useRef<(() => Promise<void>) | null>(null);
  const montiert = useRef(false);
  /** Nummer der geltenden und der noch startenden Freigabe; 0 = keine. */
  const zaehler = useRef(0);
  const gilt = useRef(0);
  const wartend = useRef(0);
  /** Wie es um die geltende steht, solange die Leiste die startende zeigt. */
  const standGilt = useRef<typeof status>('aus');

  useEffect(() => {
    if (!supabase) return;
    montiert.current = true;
    let offen = true;
    let laeuft = false;
    const lesen = async () => {
      if (!offen || laeuft || AppState.currentState !== 'active') return;
      laeuft = true;
      try {
        const werte = await rpc<Standort[]>(supabase, 'live_standort_lesen', { p_chat: chatId });
        if (offen && AppState.currentState === 'active') setStandort(werte[0] ?? null);
      } catch {
        if (offen) setStandort(null);
      } finally {
        laeuft = false;
      }
    };
    void lesen();
    const takt = setInterval(lesen, 4000);
    const abo = AppState.addEventListener('change', (zustand) => {
      if (zustand === 'background') {
        setStandort(null);
        void stopp.current?.();
      }
      if (zustand === 'active') void lesen();
    });
    return () => {
      montiert.current = false;
      offen = false;
      clearInterval(takt);
      abo.remove();
      void stopp.current?.();
    };
  }, [chatId, supabase]);

  async function start(minuten: number) {
    onAuswahlZu();
    if (!supabase) return;
    if (wartend.current || (stopp.current && !annehmen)) return void (annehmen && onNotice?.('Beende erst deine laufende Freigabe.'));
    // Wer schon teilt und dann annimmt: Die laufende Freigabe endet erst, wenn die neue steht.
    const alt = stopp.current;
    const lauf = ++zaehler.current;
    const antreten = () => { gilt.current = lauf; wartend.current = 0; stopp.current = neu; };
    setStatus('startet');
    const neu: () => Promise<void> = freigeben({
      minuten,
      start: annehmen ? async (dauer) => {
        const id = await annehmen(dauer);
        antreten();
        void alt?.();
        return id;
      } : ((dauer) => rpc(supabase, 'live_standort_start', {
        p_chat: chatId, p_empfaenger: empfaenger, p_minuten: dauer,
      })),
      schreiben: (id, p) => rpc(supabase, 'live_standort_schreiben', {
        p_id: id, p_lat: p.lat, p_lng: p.lng,
      }),
      beenden: (id) => rpc(supabase, 'live_standort_beenden', { p_id: id }),
      beobachten: async (position, fehler) => {
        if (!(await Location.requestForegroundPermissionsAsync()).granted) {
          throw new Error('Standortzugriff wurde nicht erlaubt.');
        }
        const abo = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 5000 },
          ({ coords }) => position({ lat: coords.latitude, lng: coords.longitude }),
          fehler
        );
        return () => abo.remove();
      },
      melden: (zustand, fehler) => {
        if (!montiert.current) return;
        const zuEnde = zustand === 'aus' || zustand === 'fehler';
        if (lauf === wartend.current && zuEnde) {
          // Die neue kam nicht zustande: Die bisherige läuft weiter, falls es sie noch gibt.
          wartend.current = 0;
          stopp.current = gilt.current ? alt : null;
          setStatus(gilt.current ? standGilt.current : 'aus');
        } else if (lauf === gilt.current) {
          standGilt.current = zustand === 'fehler' ? 'aus' : zustand;
          if (zuEnde) { gilt.current = 0; stopp.current = wartend.current ? stopp.current : null; }
          if (!wartend.current) setStatus(zustand === 'fehler' ? 'aus' : zustand);
        } else return;
        if (fehler) onNotice?.(fehler);
      },
    });
    if (alt) {
      wartend.current = lauf;
      stopp.current = async () => { await Promise.all([alt(), neu()]); };
    } else antreten();
  }

  return (
    <>
      {status !== 'aus' && (
        <View style={styles.leiste}>
          <Text style={styles.text}>
            {status === 'startet' ? 'Ortung startet …' :
              status === 'stoppFehler' ? 'Freigabe konnte nicht bestätigt beendet werden' :
              'Du teilst deinen Live-Standort'}
          </Text>
          <Druck accessibilityRole="button" disabled={status === 'stoppt'} onPress={() => {
            setStatus('stoppt');
            void stopp.current?.();
          }}>
            <Text style={styles.aktion}>{status === 'stoppt' ? 'Wird beendet …' : 'Teilen beenden'}</Text>
          </Druck>
        </View>
      )}
      {standort && (
        <View style={styles.leiste} accessibilityLiveRegion="polite">
          <Text style={styles.text}>{name} teilt den Live-Standort</Text>
          <Text style={styles.koordinaten}>{standort.lat.toFixed(5)}, {standort.lng.toFixed(5)}</Text>
        </View>
      )}
      {auswahlOffen && (
        <EinstellungSheet
          titel="Live-Standort teilen"
          info={`Mit ${name} teilen, solange dieser Chat im Vordergrund offen ist.`}
          wahl={laufzeiten.map((dauer) => dauer.label)}
          onWahl={(label) => {
            const dauer = laufzeiten.find((wahl) => wahl.label === label);
            if (dauer) void start(dauer.minuten);
          }}
          onClose={onAuswahlZu}
        />
      )}
    </>
  );
}

const styles = themenStyles((farben) => ({
  leiste: {
    backgroundColor: farben.surface2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  text: { ...typography.name, color: farben.text },
  koordinaten: { ...typography.small, color: farben.text2 },
  aktion: { ...typography.name, color: farben.danger, paddingVertical: spacing.sm },
}));
