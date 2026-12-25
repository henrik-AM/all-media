/**
 * Chat-Fotos: vorbereiten, verschließen, hochladen, wieder öffnen.
 *
 * Henrik, 22.12.2026: Fotos in Zweierchats Ende-zu-Ende verschlüsselt, in
 * Gruppen und Unterthemen unverschlüsselt wie deren Texte. Bis dahin blieb
 * jedes Chat-Foto auf dem Gerät des Absenders; der Empfänger sah nur „Foto“.
 *
 * Gerechnet wird in gemeinsam/krypto.js (dateiVerschliessen/dateiOeffnen),
 * entschieden in lib/krypto.ts (sendewegPruefen), geschrieben in
 * lib/aktionen.ts (chatfotoSenden). Hier steht nur, was mit der Datei passiert.
 */
import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aktuelleVorgabe } from './medienwahl';
import { ladeHoch, loesche } from './supabaseStorage';
import type { Verschluss } from './krypto';

const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');
const Medienwahl = require('../../gemeinsam/medienwahl') as typeof import('../../gemeinsam/medienwahl');

const FOTO_BYTES = 10 * 1024 * 1024;
const DAUERFORM = '/storage/v1/object/public/media/';

/**
 * Ein Foto für den Chat neu als JPEG schreiben, höchstens so groß wie die
 * gewählte Medienqualität.
 *
 * IMMER neu schreiben, auch wenn es klein genug ist: Dabei fallen Aufnahmeort
 * und Gerätedaten (EXIF) weg, und der Empfänger bekommt ein Format, das jedes
 * Gerät zeigt (iPhones liefern HEIC). Bei verschlossenen Fotos kann der Server
 * beides nicht mehr prüfen. Klappt es nicht, wird nicht gesendet.
 */
export async function fotoVorbereiten(uri: string): Promise<string> {
  const v = aktuelleVorgabe();
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  try {
    const roh = await ImageManipulator.manipulate(uri).renderAsync();
    const ziel = v.bildKante ? Medienwahl.bildZiel(roh.width, roh.height, v.bildKante) : null;
    const bild = ziel
      ? await ImageManipulator.manipulate(uri).resize({ width: ziel.breite, height: ziel.hoehe }).renderAsync()
      : roh;
    const fertig = await bild.saveAsync({ compress: v.bildQualitaet, format: SaveFormat.JPEG });
    if (bild !== roh) bild.release?.();
    roh.release?.();
    return fertig.uri;
  } catch (e: any) {
    console.warn('[chatfoto] Foto nicht lesbar:', e?.message ?? e);
    throw new Error('Dieses Foto lässt sich nicht lesen. Bitte wähle ein anderes.');
  }
}

/** Hochladen; mit `verschluss` verlässt nur die verschlossene Fassung das Gerät. Gibt die Adresse für die Datenbank zurück. */
export async function chatfotoHochladen(
  client: SupabaseClient,
  uri: string,
  verschluss: Verschluss | null
): Promise<string> {
  const hoch = await ladeHoch(client, uri, 'messages', `${Date.now()}.jpg`, {
    bytes: FOTO_BYTES,
    zuGross: () => 'Das Foto ist zu groß (höchstens 10 MB). Wähle unter Medienqualität eine kleinere Stufe.',
  }, { fertig: true, verschluss });
  if (!hoch.success || !hoch.url) throw new Error(hoch.error || 'Das Foto ließ sich nicht hochladen');
  // Gegenprobe zur Endung: Ohne sie zeigte der Empfänger verschlossene Bytes als kaputtes Bild.
  if (verschluss && !Krypto.istVerschlosseneDatei(hoch.url)) {
    await chatfotoLoeschen(client, hoch.url);
    throw new Error('Der Medienserver nimmt verschlüsselte Fotos noch nicht an. Bitte später erneut versuchen.');
  }
  return hoch.url;
}

/** Die Datei zu einer Adresse aus `messages.media_url` löschen. Was noch verwendet oder gemeldet ist, behält die Datenbank. */
export async function chatfotoLoeschen(client: SupabaseClient, url: string | null | undefined): Promise<boolean> {
  const pfad = url?.split(DAUERFORM)[1]?.split(/[?#]/)[0];
  if (!pfad || !pfad.startsWith('messages/')) return false;
  return (await loesche(client, pfad)).success;
}

/* ------------------------------------------------------------------ */
/* Öffnen                                                               */
/* ------------------------------------------------------------------ */

/*
 * Geöffnete Fotos je Nachricht. In der App liegt das Klarbild im
 * Zwischenspeicher (Paths.cache/chatfotos), im Browser als Blob im Speicher.
 * `chatfotosVergessen` leert beides — beim Start und bei jedem Kontowechsel,
 * damit das nächste Konto auf dem Gerät nichts davon findet.
 */
const geoeffnet = new Map<string, string>();
const laeuft = new Map<string, Promise<string>>();
let runde = 0;
/** Nacheinander öffnen: das Rechnen belegt den JS-Faden, zehn Fotos auf einmal ließen den Chat stocken. */
let schlange: Promise<unknown> = Promise.resolve();

function cacheOrdner() {
  const { Directory, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  return new Directory(Paths.cache, 'chatfotos');
}

function endungVon(b: Uint8Array): { endung: string; typ: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { endung: 'jpg', typ: 'image/jpeg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { endung: 'png', typ: 'image/png' };
  // Weitergeleitet aus einer Gruppe kann es auch WebP sein.
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57) return { endung: 'webp', typ: 'image/webp' };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { endung: 'gif', typ: 'image/gif' };
  return null;
}

/** Das eigene, eben gesendete Foto gleich weiterzeigen statt es neu zu laden. */
export function chatfotoMerken(nachrichtId: string, uri: string) {
  geoeffnet.set(nachrichtId, uri);
}

export function chatfotosVergessen() {
  runde++;
  if (Platform.OS === 'web') {
    for (const uri of geoeffnet.values()) if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  } else {
    try {
      const ordner = cacheOrdner();
      if (ordner.exists) ordner.delete();
      // Auch die verkleinerten eigenen Fassungen (chatfotoMerken).
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      for (const uri of geoeffnet.values()) {
        const datei = uri.startsWith('file:') ? new File(uri) : null;
        if (datei?.exists) datei.delete();
      }
    } catch (e: any) {
      console.warn('[chatfoto] Zwischenspeicher nicht geleert:', e?.message ?? e);
    }
  }
  geoeffnet.clear();
  laeuft.clear();
}

function nochDa(uri: string): boolean {
  if (Platform.OS === 'web' || !uri.startsWith('file:')) return true;
  try {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    return new File(uri).exists; // „Zwischenspeicher leeren“ kann sie entfernt haben.
  } catch {
    return false;
  }
}

/**
 * Ein verschlossenes Foto laden und öffnen; gibt eine Adresse zurück, die
 * <Image> zeigen kann. Wirft, wenn Netz, Schlüssel oder Datei nicht passen.
 */
export function chatfotoOeffnen(nachrichtId: string, adresse: string, sitzung: string): Promise<string> {
  const da = geoeffnet.get(nachrichtId);
  if (da && nochDa(da)) return Promise.resolve(da);
  const schon = laeuft.get(nachrichtId);
  if (schon) return schon;

  const meineRunde = runde;
  const auftrag = (async () => {
    const antwort = await fetch(adresse);
    if (!antwort.ok) throw new Error(`Foto nicht abrufbar (${antwort.status})`);
    const zu = new Uint8Array(await antwort.arrayBuffer());
    const rechnen = schlange.then(async () => {
      await new Promise((r) => setTimeout(r, 0));
      return Krypto.dateiOeffnen(zu, sitzung, nachrichtId);
    });
    schlange = rechnen.catch(() => undefined);
    const klar = await rechnen;
    if (!klar) throw new Error('Foto lässt sich nicht öffnen');
    const art = endungVon(klar);
    if (!art) throw new Error('Kein Bild');
    if (meineRunde !== runde) throw new Error('Konto gewechselt');
    let uri: string;
    if (Platform.OS === 'web') {
      uri = URL.createObjectURL(new Blob([klar as unknown as BlobPart], { type: art.typ }));
    } else {
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      const ordner = cacheOrdner();
      if (!ordner.exists) ordner.create({ intermediates: true, idempotent: true });
      const datei = new File(ordner, `${nachrichtId}.${art.endung}`);
      if (datei.exists) datei.delete();
      datei.create();
      datei.write(klar);
      uri = datei.uri;
    }
    geoeffnet.set(nachrichtId, uri);
    return uri;
  })();
  laeuft.set(nachrichtId, auftrag);
  const fertig = () => { if (laeuft.get(nachrichtId) === auftrag) laeuft.delete(nachrichtId); };
  auftrag.then(fertig, fertig);
  return auftrag;
}
