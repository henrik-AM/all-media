/**
 * Eigener Standort auf der Friend-Map: Aufrufe an Schema 186 und das Gerät
 * (Messenger-Feedback Dezember 2026, Kasten 12). Orte landen nie in einem
 * Protokoll und nie im Gerätespeicher; dort steht nur die Kennung der
 * Freigabe, die auf DIESEM Gerät begonnen wurde.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as Location from 'expo-location';
import { SUPABASE_CONFIG } from '../constants/supabase';

const KartenStandort = require('../../gemeinsam/karten-standort') as typeof import('../../gemeinsam/karten-standort');

export interface EigenerStand {
  aktiv: boolean;
  unter_18: boolean;
  id?: string;
  genau?: boolean;
  bis?: string | null;
  /** Unabhängig von der Uhr des Geräts. */
  rest_sekunden?: number | null;
  lat?: number | null;
  lng?: number | null;
  vor_sekunden?: number | null;
}

export interface Kontaktort { user_id: string; lat: number; lng: number; genau: boolean; vor_sekunden: number;
  /** Nur, wenn die Freigabe in den nächsten zwei Minuten endet. */
  rest_sekunden: number | null }

type Rufer = Pick<SupabaseClient, 'rpc'>;
async function rpc<T>(client: Rufer, name: string, werte?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name, werte);
  if (error) throw error;
  return data as T;
}

/** `konto`: Beim Kontowechsel trägt der Client schon die neue Sitzung; die Datenbank lehnt dann ab. */
export const standLaden = (client: Rufer, konto: string) => rpc<EigenerStand>(client, 'karte_standort_stand', { p_konto: konto });
export const freigabeStarten = (client: SupabaseClient, konto: string, vorher: string | null, genau: boolean, minuten: number | null) =>
  rpc<EigenerStand>(client, 'karte_standort_start', { p_konto: konto, p_vorher: vorher, p_genau: genau, p_minuten: minuten });
export const freigabeBeenden = (client: Rufer, id: string) => rpc<boolean>(client, 'karte_standort_beenden', { p_id: id });
export const ortSchreiben = (client: SupabaseClient, id: string, ort: { lat: number; lng: number }) =>
  rpc<'geschrieben' | 'unveraendert' | 'aus'>(client, 'karte_standort_schreiben', { p_id: id, p_lat: ort.lat, p_lng: ort.lng });
export const kontaktorteLaden = (client: SupabaseClient, konto: string) =>
  rpc<Kontaktort[]>(client, 'karte_standorte_lesen', { p_konto: konto });

/* ------------------------------------------------------------ Dieses Gerät */

const schluessel = (konto: string) => `karte-standort-geraet:${konto}`;
export const geraetMerken = (konto: string, id: string) => AsyncStorage.setItem(schluessel(konto), id);
export const geraetVergessen = (konto: string) => AsyncStorage.removeItem(schluessel(konto));
export const geraetLesen = (konto: string) => AsyncStorage.getItem(schluessel(konto)).catch(() => null);

/**
 * Beim Abmelden endet, was auf diesem Gerät begonnen wurde: danach könnte es
 * hier niemand mehr beenden. Ohne Netz höchstens 2,5 Sekunden warten; der Ort
 * verfällt dann mit der Dauer, spätestens nach 24 Stunden.
 */
export async function vorAbmelden(client: Rufer, konto: string) {
  const id = await geraetLesen(konto);
  if (!id) return;
  let uhr: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    freigabeBeenden(client, id).catch(() => undefined),
    new Promise<void>((fertig) => { uhr = setTimeout(fertig, 2500); }),
  ]);
  clearTimeout(uhr);
  await geraetVergessen(konto).catch(() => undefined);
}

/** Dasselbe für ein Konto, das gerade nicht läuft: der Client gehört dem aktiven. */
export const vorAbmeldenMitZugang = (zugang: string, konto: string) =>
  vorAbmelden({
    rpc: async (name: string, werte: Record<string, unknown>) => {
      const r = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_CONFIG.anonKey, Authorization: `Bearer ${zugang}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(werte),
      });
      return r.ok ? { data: await r.json(), error: null } : { data: null, error: new Error(String(r.status)) };
    },
  } as unknown as Rufer, konto);

/* ---------------------------------------------------------------- Ortung */

export async function darfOrten(fragen: boolean): Promise<boolean> {
  if (fragen) return (await Location.requestForegroundPermissionsAsync()).granted;
  return (await Location.getForegroundPermissionsAsync()).granted;
}

/**
 * Eine Messung, nicht älter als zwei Minuten. `timeout` und `maximumAge` kennt
 * nur der Browser (dort gälte sonst ein beliebig alter Ort); in der App
 * begrenzt die eigene Uhr.
 */
export async function messen(genau: boolean): Promise<{ lat: number; lng: number } | null> {
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const optionen = {
    accuracy: genau ? Location.Accuracy.High : Location.Accuracy.Low,
    maximumAge: 30000,
    timeout: 20000,
  } as Location.LocationOptions;
  try {
    const ergebnis = await Promise.race([
      Location.getCurrentPositionAsync(optionen),
      new Promise<null>((fertig) => { uhr = setTimeout(() => fertig(null), 25000); }),
    ]);
    if (!ergebnis || Date.now() - ergebnis.timestamp > KartenStandort.MESSUNG_MAX_MS) return null;
    return { lat: ergebnis.coords.latitude, lng: ergebnis.coords.longitude };
  } catch {
    return null;
  } finally {
    clearTimeout(uhr);
  }
}
