/**
 * GIF-Suche über KLIPY (Messenger-Feedback Dezember 2026, Kasten 7).
 *
 * Nur ab 16, nur wenn der Server sie eingeschaltet hat, und erst nach der
 * Zustimmung auf diesem Gerät. Ohne alle drei geht kein einziger Aufruf an
 * KLIPY, auch nicht für ein empfangenes GIF (components/KlipyGif.tsx).
 *
 * Der Schlüssel kommt zur Laufzeit von /api/gif-zugang (web/server/gif.js),
 * bleibt im Speicher und steht im Pfad der Anfrage: nie loggen, auch nicht im
 * Fehlerfall. An KLIPY gehen nur Suchwort, Sprache, Filter und Seite.
 *
 * Bedingungen von KLIPY (gelesen 25.12.2026): Anfragen und Bilder direkt vom
 * Gerät, Reihenfolge und Adressen unverändert, nichts speichern.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GifVerweis } from '../../gemeinsam/chatkarten';
import { webApi } from './webApi';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

export type GifStand = 'laedt' | 'aus' | 'alter' | 'fehler' | 'bereit';
/** `prueft`: Die Freigabe ist abgelaufen und wird neu geholt. Schon Gezeigtes darf stehen bleiben, Neues lädt nicht. */
export interface GifZugang { stand: GifStand; zugestimmt: boolean; prueft?: boolean }
export interface GifTreffer extends GifVerweis { id: string; klein: string }

const API = 'https://api.klipy.com/api/v1/';
/** Danach von selbst neu fragen, auch im offenen Chat: Alter und Schalter können sich ändern. */
const GUELTIG_MS = 10 * 60 * 1000;
const LEER: GifZugang = { stand: 'laedt', zugestimmt: false };
const ort = (konto: string) => `all-media.gif-klipy:${konto}`;

let konto: string | null = null;
let schluessel: string | null = null;
let gefragt = 0;
let laufend: Promise<void> = Promise.resolve();
let runde = 0;
/** In dieser Sitzung getroffene Wahl. Sie geht vor: Eine ältere Antwort darf einen Widerruf nicht zurückdrehen. */
let gewaehlt: { konto: string; ja: boolean } | null = null;
let frager: SupabaseClient | null = null;
let uhr: ReturnType<typeof setTimeout> | undefined;
let wert: GifZugang = LEER;
const hoerer = new Set<() => void>();
const setzen = (neu: GifZugang) => { wert = neu; hoerer.forEach((f) => f()); };

/**
 * Ein anderes Konto fängt ohne Schlüssel und ohne Zustimmung an. Läuft schon
 * eine Anfrage, warten alle auf dieselbe: Bis zur Antwort gibt es keinen
 * Schlüssel, auch nicht den abgelaufenen.
 */
export function gifZugangLaden(client: SupabaseClient, ichId: string, erneut = false): Promise<void> {
  if (konto === ichId && !erneut && Date.now() - gefragt < GUELTIG_MS) return laufend;
  setzen(konto !== ichId || erneut ? LEER : { stand: 'laedt', zugestimmt: wert.zugestimmt, prueft: wert.stand === 'bereit' });
  konto = ichId;
  frager = client;
  gefragt = Date.now();
  schluessel = null;
  clearTimeout(uhr);
  laufend = fragen(client, ichId, ++runde);
  return laufend;
}

async function fragen(client: SupabaseClient, ichId: string, meine: number): Promise<void> {
  try {
    const [gemerkt, a] = await Promise.all([
      AsyncStorage.getItem(ort(ichId)).then((w) => w === '1', () => false),
      webApi<{ an: boolean; grund?: 'aus' | 'alter'; schluessel?: string }>(client, `/api/gif-zugang?geraet=${Platform.OS === 'web' ? 'web' : 'app'}`),
    ]);
    if (meine !== runde) return;
    schluessel = a.an && a.schluessel ? a.schluessel : null;
    const zugestimmt = gewaehlt?.konto === ichId ? gewaehlt.ja : gemerkt;
    setzen({ stand: schluessel ? 'bereit' : a.grund === 'alter' ? 'alter' : 'aus', zugestimmt });
    // Zeigt gerade niemand ein GIF, fragt erst der nächste Bedarf.
    uhr = setTimeout(() => { if (hoerer.size && konto === ichId) void gifZugangLaden(client, ichId); }, GUELTIG_MS);
  } catch {
    if (meine !== runde) return;
    schluessel = null;
    gefragt = 0;
    setzen({ stand: 'fehler', zugestimmt: false });
  }
}

/** Zustimmen oder widerrufen, je Konto auf diesem Gerät. */
export async function gifZustimmen(ja: boolean): Promise<void> {
  const k = konto;
  if (!k) return;
  gewaehlt = { konto: k, ja };
  setzen({ ...wert, zugestimmt: ja });
  try { await (ja ? AsyncStorage.setItem(ort(k), '1') : AsyncStorage.removeItem(ort(k))); } catch { /* Gilt dann nur bis zum Neustart. */ }
}

export function useGifZugang(client: SupabaseClient | null, ichId: string | null | undefined, gebraucht = true): GifZugang {
  const stand = useSyncExternalStore((f) => { hoerer.add(f); return () => { hoerer.delete(f); }; }, () => wert, () => wert);
  useEffect(() => {
    if (gebraucht && client && ichId) void gifZugangLaden(client, ichId);
  }, [client, ichId, gebraucht]);
  // Bis die Antwort für genau dieses Konto da ist, gilt: nichts laden.
  if (!ichId || konto !== ichId) return LEER;
  // Abgelaufen, aber noch nicht neu gefragt (Gerät schlief, niemand sah zu): genauso gesperrt.
  return stand.stand === 'bereit' && Date.now() - gefragt >= GUELTIG_MS ? { stand: 'laedt', zugestimmt: stand.zugestimmt, prueft: true } : stand;
}

/** Vorschläge (leeres Wort) oder Treffer. Wirft mit einem Satz für den Nutzer. */
export async function gifsSuchen(wort: string, seite: number, signal?: AbortSignal): Promise<{ treffer: GifTreffer[]; mehr: boolean }> {
  // Das Gerät kann geschlafen haben: vor dem Aufruf nachsehen, ob die Freigabe noch gilt.
  if (frager && konto) await gifZugangLaden(frager, konto);
  const key = schluessel;
  const meine = runde;
  if (!key || wert.stand !== 'bereit' || !wert.zugestimmt) throw new Error('Die GIF-Suche ist nicht freigegeben.');
  const q = wort.trim().slice(0, 100);
  const werte = new URLSearchParams({ page: String(seite), per_page: '24', locale: 'de', content_filter: 'high', format_filter: 'gif' });
  if (q) werte.set('q', q);
  let antwort: Response;
  try {
    antwort = await fetch(`${API}${key}/gifs/${q ? 'search' : 'trending'}?${werte.toString()}`, { signal, credentials: 'omit' });
  } catch {
    // Der Fehlertext des Geräts kann die Adresse samt Schlüssel enthalten: nicht weiterreichen.
    throw new Error('KLIPY ist nicht erreichbar. Bitte erneut versuchen.');
  }
  if (antwort.status === 429) throw new Error('Gerade suchen zu viele. Bitte später erneut versuchen.');
  if (!antwort.ok) throw new Error('KLIPY antwortet gerade nicht. Bitte erneut versuchen.');
  let daten: any;
  try { daten = (await antwort.json())?.data; } catch { throw new Error('KLIPY antwortet gerade nicht. Bitte erneut versuchen.'); }
  if (meine !== runde) throw new Error('Das Konto wurde gewechselt.');
  const treffer: GifTreffer[] = [];
  for (const g of Array.isArray(daten?.data) ? daten.data : []) {
    const bild = g?.file?.sm?.gif ?? g?.file?.md?.gif;
    const klein = g?.file?.xs?.gif ?? bild;
    const verweis = { titel: String(g?.title ?? ''), url: String(bild?.url ?? ''), breite: Number(bild?.width), hoehe: Number(bild?.height) };
    // Werbung und Unbekanntes haben diese Form nicht; fremde Adressen lädt die App nie.
    if (!ChatKarten.gifAlsText(verweis) || !ChatKarten.gifAdresseGut(klein?.url)) continue;
    treffer.push({ ...verweis, id: String(g.id), klein: klein.url });
  }
  return { treffer, mehr: daten?.has_next === true };
}
