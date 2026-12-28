/**
 * OF Allein 16: Video kürzen und Ton entfernen, ohne neu zu kodieren.
 *
 * Mediabunny (MPL-2.0, reines JavaScript, läuft in Expo Go) kopiert die fertig
 * kodierten Bilder in eine neue MP4 (aus einem WebM wieder ein WebM). Weggeschnittenes und die Tonspur stehen
 * danach nicht mehr in der Datei, ebenso wenig der Aufnahmeort. Alles bleibt auf
 * dem Gerät; kein Server rechnet mit.
 */
import { Platform } from 'react-native';
import type { Input } from 'mediabunny';
import type { Schnitt } from './medienBearbeitung';

export interface VideoAngaben { sekunden: number; ton: boolean; marken: number[]; bytes: number; breite: number; hoehe: number }

// Erst beim Öffnen des Editors laden: die Website holt sich das als eigenes Stück.
const laden = () => import('mediabunny');

async function oeffnen(uri: string): Promise<{ M: typeof import('mediabunny'); input: Input; bytes: number; zu: () => void }> {
  const M = await laden();
  const formats = [M.MP4, M.QTFF, M.WEBM];
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const input = new M.Input({ formats, source: new M.BlobSource(blob) });
    return { M, input, bytes: blob.size, zu: () => input.dispose() };
  }
  // Häppchenweise aus der Datei: ein langes Video passt nicht am Stück in den Speicher.
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const datei = new File(uri);
  const bytes = Number(datei.size);
  const griff = datei.open();
  let kette: Promise<unknown> = Promise.resolve();
  const input = new M.Input({
    formats,
    source: new M.CustomSource({
      getSize: () => bytes,
      // Stelle und Lesen gehören zusammen, deshalb nacheinander.
      read: (von, bis) => {
        const teil = kette.then(async () => { griff.offset = von; return griff.readBytes(bis - von); });
        kette = teil.catch(() => {});
        return teil;
      },
      maxCacheSize: 4 * 1024 * 1024,
    }),
  });
  return { M, input, bytes, zu: () => { input.dispose(); void kette.then(() => griff.close()); } };
}

/** Länge, Ton und mögliche Anfänge. Wirft bei Dateien, die sich hier nicht schneiden lassen. */
export async function videoLesen(uri: string): Promise<VideoAngaben> {
  const { M, input, bytes, zu } = await oeffnen(uri);
  try {
    const spur = await input.getPrimaryVideoTrack();
    if (!spur) throw new Error('Keine Bildspur');
    const senke = new M.EncodedPacketSink(spur);
    const marken: number[] = [];
    for (let p = await senke.getFirstPacket({ metadataOnly: true }); p; p = await senke.getNextKeyPacket(p, { metadataOnly: true })) marken.push(Math.max(0, p.timestamp));
    if (!marken.length) throw new Error('Keine Bilder');
    return {
      sekunden: await input.computeDuration(), ton: !!(await input.getPrimaryAudioTrack()), marken, bytes,
      breite: await spur.getDisplayWidth(), hoehe: await spur.getDisplayHeight(),
    };
  } finally { zu(); }
}

/** Der Ausschnitt ist zu groß; `bytes` ist die gezählte Größe. Es wurde nichts geschrieben. */
export class ZuGross extends Error { constructor(public bytes: number) { super('Ausschnitt zu groß'); } }

/**
 * Was der Schnitt wirklich enthält, gezählt an den Paketen, bevor etwas entsteht:
 * Aus Länge und Dateigröße geschätzt, lag das bei schwankender Bitrate oder ohne Ton
 * daneben, in beide Richtungen.
 *
 * `bis`: B-Bilder stehen hinter dem Bild, auf das sie sich beziehen. Mediabunny nähme
 * deshalb ein Bild von hinter dem gewählten Ende mit. Darum endet der Schnitt vor der
 * ersten Bildgruppe, die über das Ende hinausreicht, höchstens wenige Bilder früher. Gelesen wird bis
 * zum nächsten Schlüsselbild: Bei schwankender Bildrate sagt der Zeitabstand nichts über die Gruppe.
 */
async function ausmessen(M: typeof import('mediabunny'), input: Input, s: Schnitt, pruefe: () => void): Promise<{ bis: number; bytes: number }> {
  let bytes = 0, bis = s.bis;
  const bild = await input.getPrimaryVideoTrack();
  if (!bild) throw new Error('Keine Bildspur');
  const senke = new M.EncodedPacketSink(bild);
  let drueber = false;
  for (let p = await senke.getKeyPacket(s.von + 0.001, { metadataOnly: true }); p; p = await senke.getNextPacket(p, { metadataOnly: true })) {
    if (!drueber && p.timestamp >= s.bis) drueber = true;
    else if (drueber && p.type === 'key') break;
    if (drueber) bis = Math.min(bis, p.timestamp);
    else bytes += p.byteLength;
    pruefe();
  }
  const ton = s.ohneTon ? null : await input.getPrimaryAudioTrack();
  if (ton) {
    const klang = new M.EncodedPacketSink(ton);
    const erstes = (await klang.getPacket(s.von, { metadataOnly: true })) ?? (await klang.getFirstPacket({ metadataOnly: true }));
    for (let p = erstes; p && p.timestamp < bis; p = await klang.getNextPacket(p, { metadataOnly: true })) { bytes += p.byteLength; pruefe(); }
  }
  return { bis, bytes };
}

/** Eine Zwischendatei, die niemand mehr braucht: im Browser die blob:-Adresse, in der App nur Dateien im eigenen Cache. */
export function wegwerfen(uri: string | undefined) {
  if (!uri) return;
  try {
    if (Platform.OS === 'web') { if (uri.startsWith('blob:')) URL.revokeObjectURL(uri); return; }
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    if (!uri.startsWith(Paths.cache.uri)) return;
    const datei = new File(uri);
    if (datei.exists) datei.delete();
  } catch (e: any) { console.warn('[editor] Zwischendatei:', e?.message ?? e); }
}

/**
 * Das Ergebnis als neue Datei, MP4 oder WebM wie das Original. `abbruch` beendet die Arbeit und hinterlässt keine Datei.
 * Über `hoechstens` Bytes wirft es ZuGross, bevor das Video im Speicher entsteht.
 */
export async function videoSchneiden(uri: string, s: Schnitt, hoechstens: number, abbruch?: AbortSignal): Promise<{ uri: string; mime: string; sekunden: number; bytes: number }> {
  const { M, input, zu } = await oeffnen(uri);
  const pruefe = () => { if (abbruch?.aborted) throw new Error('abgebrochen'); };
  try {
    const { bis, bytes } = await ausmessen(M, input, s, pruefe);
    if (bytes > hoechstens) throw new ZuGross(bytes);
    const webm = (await input.getFormat()) === M.WEBM;
    const mime = webm ? 'video/webm' : 'video/mp4';
    const ziel = new M.BufferTarget();
    const lauf = await M.Conversion.init({
      input,
      output: new M.Output({ format: webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: ziel }),
      // Nur die Spuren, die oben gezählt wurden: Weitere gingen an der Größengrenze vorbei.
      tracks: 'primary',
      // WebM kennt keine Zeiten vor null: Der Ton beginnt mit dem ersten Paket im Ausschnitt statt kurz davor.
      ...(webm ? { copy: { boundaryPolicy: 'shrink' as const } } : {}),
      trim: { start: s.von, end: bis },
      audio: { discard: s.ohneTon },
      // Keine Angaben aus dem Original, vor allem keinen Ort.
      tags: () => ({}),
      showWarnings: false,
    });
    // Fiele eine Spur still weg, wäre das Ergebnis stumm oder schwarz, ohne dass es jemand gesagt hätte.
    if (!lauf.isValid || lauf.discardedTracks.some((t) => t.reason !== 'discarded_by_user')) throw new Error('Spur nicht übertragbar');
    pruefe();
    const stopp = () => { void lauf.cancel(); };
    abbruch?.addEventListener('abort', stopp);
    try { await lauf.execute(); } finally { abbruch?.removeEventListener('abort', stopp); }
    pruefe();
    const daten = ziel.buffer!;
    // Die Hülle kommt zu den gezählten Paketen dazu: Knapp unter der Grenze gemessen kann knapp darüber sein.
    if (daten.byteLength > hoechstens) throw new ZuGross(daten.byteLength);
    const probe = new M.Input({ formats: [M.MP4, M.WEBM], source: new M.BufferSource(daten) });
    const sekunden = await probe.computeDuration();
    probe.dispose();
    if (Platform.OS === 'web') return { uri: URL.createObjectURL(new Blob([daten], { type: mime })), mime, sekunden, bytes: daten.byteLength };
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const datei = new File(Paths.cache, `schnitt-${Date.now()}.${webm ? 'webm' : 'mp4'}`);
    await datei.write(new Uint8Array(daten));
    // Erst beim Schreiben abgebrochen: Niemand bekommt die Adresse mehr, also weg damit.
    if (abbruch?.aborted) datei.delete();
    pruefe();
    return { uri: datei.uri, mime, sekunden, bytes: daten.byteLength };
  } finally { zu(); }
}
