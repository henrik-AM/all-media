/**
 * E16-4 / 4.7: Ist die Bildschirmsperre gerade zu? Ein kleiner Speicher statt
 * Kontext, damit auch Bausteine außerhalb des Baums (Modals) ihn lesen und
 * von dort aus entsperren können.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

let zu = false;
let entsperrer: (() => void) | null = null;
const hoerer = new Set<() => void>();

export function sperreSetzen(wert: boolean) {
  if (zu === wert) return;
  zu = wert;
  hoerer.forEach((h) => h());
}

/** Die Bildschirmsperre hinterlegt hier, wie man entsperrt (Face ID fragen). */
export function entsperrerSetzen(fn: (() => void) | null) {
  entsperrer = fn;
}

export function entsperrenAusloesen() {
  entsperrer?.();
}

export function useSperreZu(): boolean {
  return useSyncExternalStore(
    (h) => {
      hoerer.add(h);
      return () => hoerer.delete(h);
    },
    () => zu
  );
}

/*
 * E16-4, Gegenprüfung R2 (Befunde 2, 3): Die Bildschirmsperre gilt je GERÄT.
 * Das Konto darf sie einschalten (neues Gerät übernimmt „an“), aber nur dieses
 * Gerät darf sie ausschalten — nach Face ID/Gerätecode. Gespeichert wird nur
 * ein bestätigter Wert. 'unklar' = Speicher nicht lesbar.
 */

export type LokalWert = 'an' | 'aus' | 'unklar' | null;
let lokal: LokalWert = null;
let lokalKonto: string | null = null;
const lokalHoerer = new Set<() => void>();
const schluessel = (konto: string) => `all-media.bildschirmsperre.${konto}`;

function lokalMelden(w: LokalWert) {
  lokal = w;
  lokalHoerer.forEach((h) => h());
}

export async function sperreLokalLaden(konto: string | null) {
  lokalKonto = konto;
  if (!konto) return lokalMelden('aus');
  lokalMelden(null);
  try {
    const w = await AsyncStorage.getItem(schluessel(konto));
    if (lokalKonto === konto) lokalMelden(w === 'an' ? 'an' : 'aus');
  } catch {
    if (lokalKonto === konto) lokalMelden('unklar');
  }
}

/** Nur nach bestätigter Wirkung aufrufen (Gerätecode ok bzw. Konto meldet „an“). */
export async function sperreLokalSetzen(konto: string, an: boolean) {
  await AsyncStorage.setItem(schluessel(konto), an ? 'an' : 'aus');
  if (lokalKonto === konto) lokalMelden(an ? 'an' : 'aus');
}

export function useSperreLokal(): LokalWert {
  return useSyncExternalStore(
    (h) => {
      lokalHoerer.add(h);
      return () => lokalHoerer.delete(h);
    },
    () => lokal
  );
}
