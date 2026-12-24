/*
 * Was die Browserkamera kann, und wie man es einstellt (Kasten 9).
 *
 * expo-camera reicht im Web weder Zoom 0 noch den Blitz weiter. Hier geht
 * beides direkt an die laufende Videospur. Alles in EINEM Aufruf: jedes
 * applyConstraints ersetzt das vorige.
 */
export interface WebKamera {
  zoom?: { min: number; max: number };
  licht: boolean;
  /** Größte kurze Kante, die die Kamera nennt. */
  kurz: number;
  breite: number;
  hoehe: number;
}
export interface WebStellung { zoom?: number; licht?: boolean; kurz?: number }

/** Der Strom, den expo-camera gerade im <video> der Seite zeigt. */
export function kameraStrom(): MediaStream | null {
  for (const v of Array.from(document.querySelectorAll('video'))) {
    const s = v.srcObject;
    if (s instanceof MediaStream && s.getVideoTracks().some((t) => t.readyState === 'live')) return s;
  }
  return null;
}
const spur = () => kameraStrom()?.getVideoTracks()[0] ?? null;

export function webKameraLesen(): WebKamera | null {
  const t = spur();
  if (!t) return null;
  const k: any = typeof t.getCapabilities === 'function' ? t.getCapabilities() : {};
  const s = t.getSettings();
  const zoom = k.zoom && k.zoom.min > 0 && k.zoom.max > k.zoom.min ? { min: k.zoom.min, max: k.zoom.max } : undefined;
  return {
    zoom, licht: k.torch === true || (Array.isArray(k.torch) && k.torch.includes(true)),
    kurz: Math.min(k.width?.max ?? s.width ?? 0, k.height?.max ?? s.height ?? 0),
    breite: s.width ?? 0, hoehe: s.height ?? 0,
  };
}

/** Ist die Vorschau gespiegelt? Ohne Angabe (Webcam am Rechner) nimmt expo-camera „vorne“ an, useWebCameraStream.js. */
export const webVorne = () => (spur()?.getSettings().facingMode ?? 'user') === 'user';

export async function webKameraStellen({ zoom, licht, kurz }: WebStellung): Promise<void> {
  const t = spur();
  if (!t) return;
  const s = t.getSettings();
  const quer = (s.width ?? 0) >= (s.height ?? 0);
  const lang = kurz ? Math.round((kurz * 16) / 9) : 0;
  const mehr: any = { ...(zoom !== undefined ? { zoom } : {}), ...(licht !== undefined ? { torch: licht } : {}) };
  const auftrag: MediaTrackConstraints = {
    ...(kurz ? { width: { ideal: quer ? lang : kurz }, height: { ideal: quer ? kurz : lang } } : {}),
    ...(Object.keys(mehr).length ? { advanced: [mehr] } : {}),
  };
  try { await t.applyConstraints(auftrag); } catch (e: any) { console.warn('[kamera] Einstellung abgelehnt:', e?.message ?? e); }
}
