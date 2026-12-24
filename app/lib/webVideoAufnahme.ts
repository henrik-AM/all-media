/*
 * Videoaufnahme im Browser (Paket B Teil 2, 15.12.2026).
 *
 * expo-camera nimmt im Web kein Video auf („record is not supported on web").
 * Deshalb hier wie auf der alten Website (kameraLaufwerk in web/public/app.js):
 * MediaRecorder auf dem laufenden Kamerastrom, Ton per getUserMedia dazu.
 * MP4 zuerst — der Medienspeicher nimmt fuer Storys, Beitraege und Chats nur
 * video/mp4 an (web/server/bunny.js), und ein WebM spielt das iPhone nicht ab.
 * Nur von CameraScreen im Zweig `Platform.OS === 'web'` benutzt.
 */
import { kameraStrom } from './webKamera';

const StoryRegeln = require('../../gemeinsam/story') as { VIDEO_BITRATE_WEB?: number };

export interface WebAufnahme {
  stop: () => void;
  ergebnis: Promise<{ uri: string; bytes: number; sekunden: number; typ: string }>;
}

const MP4 = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
const kann = (typ: string) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(typ);
/** WebM ließe sich aufnehmen und ansehen, aber nicht hochladen: der Medienspeicher weist es ab. */
export const webVideoGeht = () => MP4.some(kann);

function aufnahmeOptionen(): MediaRecorderOptions {
  const mimeType = MP4.find(kann);
  return { ...(mimeType ? { mimeType } : {}), ...(StoryRegeln.VIDEO_BITRATE_WEB ? { videoBitsPerSecond: StoryRegeln.VIDEO_BITRATE_WEB } : {}) };
}

/** null: `abgebrochen` meldete schon vor dem Start ja (Stopp oder Verlassen während der Mikrofonfrage). */
export async function webVideoStarten(maxSekunden: number, maxBytes: number, abgebrochen: () => boolean): Promise<WebAufnahme | null> {
  const bild = kameraStrom();
  if (!bild) throw new Error('Kein Kamerastrom');
  // Ton getrennt holen: expo-camera oeffnet die Kamera im Web ohne Mikrofon.
  let ton: MediaStream | null = null;
  try {
    ton = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    ton = null; // ohne Mikrofon stumm, wie in der App
  }
  const tonAus = () => ton?.getTracks().forEach((t) => t.stop());
  if (abgebrochen()) { tonAus(); return null; }
  const spuren = new MediaStream([...bild.getVideoTracks(), ...(ton?.getAudioTracks() ?? [])]);
  let aufnehmer: MediaRecorder;
  try {
    aufnehmer = new MediaRecorder(spuren, aufnahmeOptionen());
  } catch (e) {
    tonAus();
    throw e;
  }
  const stuecke: Blob[] = [];
  let groesse = 0;
  const beginn = Date.now();
  const ergebnis = new Promise<{ uri: string; bytes: number; sekunden: number; typ: string }>((fertig, fehler) => {
    aufnehmer.ondataavailable = (e) => {
      if (!e.data.size) return;
      stuecke.push(e.data);
      groesse += e.data.size;
      if (groesse >= maxBytes && aufnehmer.state === 'recording') aufnehmer.stop();
    };
    aufnehmer.onerror = () => { tonAus(); fehler(new Error('Aufnahme fehlgeschlagen')); };
    aufnehmer.onstop = () => {
      clearTimeout(uhr);
      tonAus();
      const typ = (aufnehmer.mimeType || 'video/webm').split(';')[0];
      const blob = new Blob(stuecke, { type: typ });
      if (!blob.size) return fehler(new Error('Leere Aufnahme'));
      fertig({ uri: URL.createObjectURL(blob), bytes: blob.size, sekunden: (Date.now() - beginn) / 1000, typ });
    };
  });
  const uhr = setTimeout(() => aufnehmer.state === 'recording' && aufnehmer.stop(), maxSekunden * 1000);
  try {
    aufnehmer.start(1000);
  } catch (e) {
    clearTimeout(uhr);
    tonAus();
    throw e;
  }
  return { stop: () => aufnehmer.state === 'recording' && aufnehmer.stop(), ergebnis };
}
