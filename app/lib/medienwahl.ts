/*
 * E16-10 (Kasten 10): App-Seite von gemeinsam/medienwahl.js.
 *
 * - Netz: expo-network (WLAN/Mobilfunk/offline). Roaming meldet iOS keiner App.
 * - Größen angezeigter Medien: /api/medien/groessen (web/server/speicher.js),
 *   gebündelt und je Sitzung gemerkt.
 * - Senden: Foto auf die Kante der gewählten Medienqualität verkleinern
 *   (expo-image-manipulator), Aufnahmestufe der Kamera (expo-camera).
 *   Mediathek-Videos bleiben unverändert. QuickTime vom iPhone packt der
 *   Server in MP4 um (web/server/mov.js).
 *
 * `lib/` kann keinen Kontext lesen; die Qualitätsstufe hinterlegt deshalb
 * EinstellungenContext hier (wie toeneSetzen/vibrationSetzen).
 */
import { useEffect, useState } from 'react';
import { useNetworkState } from 'expo-network';
import type { SupabaseClient } from '@supabase/supabase-js';
import * as Medienwahl from '../../gemeinsam/medienwahl';
import { medienAnfrage } from './medien';

type Werte = Record<string, string> | null | undefined;

let qualitaetsWerte: Werte = null;
export function medienqualitaetSetzen(werte: Werte) {
  qualitaetsWerte = werte;
}
export function aktuelleVorgabe() {
  return Medienwahl.vorgabe(qualitaetsWerte);
}

/** Aufnahmequalität für die Kamera in der App (expo-camera `videoQuality`). */
export function videoQualitaet(): '480p' | '720p' | '1080p' | '2160p' {
  return aktuelleVorgabe().videoQualitaet;
}

/**
 * OF Allein 1: Ohne Vorgabe nimmt das iPhone in HEVC auf; das spielt nicht jeder
 * Browser ab. Bis 1080p deshalb H.264. Die Bitrate hält 60 Sekunden unter der
 * Grenze von 50 MB (StoryRegeln.VIDEO_BYTES_HOECHSTENS); H.264 ohne Vorgabe
 * wäre nach rund 25 Sekunden voll. In 4K bleibt es bei der Wahl des Geräts.
 */
export function iosAufnahme(): { codec: 'avc1'; bitrate: number } | null {
  const stufe = videoQualitaet();
  if (stufe === '2160p') return null;
  return { codec: 'avc1', bitrate: stufe === '480p' ? 2_500_000 : stufe === '720p' ? 4_000_000 : 6_000_000 };
}

/**
 * Ein Foto vor dem Senden auf die Stufe bringen. Nie vergrößern; bei Fehlern
 * die Aufnahme unverändert lassen (lieber senden als scheitern).
 */
export async function bildVorbereiten(uri: string): Promise<string> {
  const v = aktuelleVorgabe();
  if (!v.bildKante) return uri;
  try {
    const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const roh = await ImageManipulator.manipulate(uri).renderAsync();
    const ziel = Medienwahl.bildZiel(roh.width, roh.height, v.bildKante);
    if (!ziel) {
      roh.release?.();
      return uri;
    }
    const klein = await ImageManipulator.manipulate(uri).resize({ width: ziel.breite, height: ziel.hoehe }).renderAsync();
    const fertig = await klein.saveAsync({ compress: v.bildQualitaet, format: SaveFormat.JPEG });
    roh.release?.();
    klein.release?.();
    return fertig.uri;
  } catch (e: any) {
    console.warn('[medienwahl] Foto nicht verkleinert:', e?.message ?? e);
    return uri;
  }
}

/**
 * Netz des Geräts als 'wlan' | 'mobil' | 'offline' | 'unbekannt' — und
 * 'pruefen', solange expo-network noch nichts gemeldet hat. Vorher lud ein
 * Anhang beim Öffnen sofort „wie im WLAN“ (Gegenprüfung R1).
 */
export function useNetz(): Medienwahl.NetzArt {
  const stand = useNetworkState();
  if (stand.type === undefined && stand.isConnected === undefined) return 'pruefen';
  if (stand.isConnected === false && stand.type === 'NONE') return 'offline';
  return Medienwahl.netz(stand.type);
}

/* Größen je angezeigter Adresse: undefined = noch nicht gefragt, null = unbekannt. */
const groessen = new Map<string, number | null>();
const offen = new Set<string>();
const versuche = new Map<string, number>();
const hoerer = new Set<() => void>();
let zeitgeber: ReturnType<typeof setTimeout> | null = null;

function abholen(client: SupabaseClient) {
  if (zeitgeber) return;
  zeitgeber = setTimeout(async () => {
    zeitgeber = null;
    const liste = [...offen].slice(0, 300);
    liste.forEach((a) => offen.delete(a));
    if (!liste.length) return;
    try {
      const r = await medienAnfrage(client, '/api/medien/groessen', { adressen: liste });
      for (const a of liste) groessen.set(a, typeof r.groessen?.[a] === 'number' ? r.groessen[a] : null);
    } catch {
      // Vorübergehender Fehler: bis zu zwei weitere Versuche, danach „unbekannt“
      // (im Mobilfunk mit Grenze heißt das: erst auf Tippen).
      for (const a of liste) {
        const n = (versuche.get(a) ?? 0) + 1;
        versuche.set(a, n);
        if (n >= 3) groessen.set(a, null);
        else setTimeout(() => { if (!groessen.has(a)) { offen.add(a); abholen(client); } }, 10000 * n);
      }
    }
    hoerer.forEach((h) => h());
    if (offen.size) abholen(client);
  }, 60);
}

/** Bytes zu den Adressen; fragt fehlende gebündelt nach. */
export function useGroessen(client: SupabaseClient | null, adressen: string[]): Map<string, number | null> {
  const [, setTakt] = useState(0);
  useEffect(() => {
    const h = () => setTakt((t) => t + 1);
    hoerer.add(h);
    return () => { hoerer.delete(h); };
  }, []);
  const schluessel = adressen.join('|');
  useEffect(() => {
    if (!client) return;
    let neu = false;
    for (const a of adressen) if (a && /^https?:/.test(a) && !groessen.has(a) && !offen.has(a)) { offen.add(a); neu = true; }
    if (neu) abholen(client);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, schluessel]);
  return new Map(adressen.map((a) => [a, groessen.has(a) ? (groessen.get(a) as number | null) : (undefined as any)]));
}
