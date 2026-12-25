/**
 * Dokumente im Chat: hochladen, öffnen, weitergeben.
 *
 * Messenger-Feedback (Dezember 2026), Kasten 3: Bis dahin schrieb die App bei
 * einem Dokument nur Name und Größe in die Datenbank, die Datei blieb auf dem
 * Gerät des Absenders. Öffnen konnte sie niemand.
 *
 * Zweierchat: verschlossen mit dem Sitzungsschlüssel der Nachricht, derselbe
 * Weg wie bei Fotos (lib/chatfoto.ts). Gruppe und Unterthema: offen wie deren
 * Texte, im Behälter AMD1 (gemeinsam/krypto.js).
 *
 * WAS ANGEZEIGT WIRD, ENTSCHEIDET DER INHALT, nicht der Absender: Eine Datei
 * aus dem Chat ist fremder Code, bis das Gegenteil feststeht. Im Browser läge
 * sie als blob: auf unserer Herkunft, neben der Anmeldung. Deshalb bekommt nur
 * ein echtes PDF den Typ application/pdf, Text wird als Text gezeichnet, und
 * HTML, SVG und alles Unbekannte lässt sich nur speichern oder weitergeben.
 */
import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Verschluss } from './krypto';
import { chatfotoLoeschen } from './chatfoto';
import { ladeHoch } from './supabaseStorage';

const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');

export const DOKUMENT_BYTES = 10 * 1024 * 1024;
export const DOKUMENT_ZU_GROSS = 'Die Datei ist zu groß (höchstens 10 MB).';
/** Vor Kasten 3 gesendet: Es gibt nur Name und Größe. */
export const DOKUMENT_NIE_UEBERTRAGEN = 'Diese Datei wurde damals nicht übertragen. Bitte lass sie dir noch einmal schicken.';
/** So viel Text zeichnet die Ansicht; der Rest steht in der Datei. */
export const TEXT_ZEICHEN = 200_000;

export type DokumentArt = 'pdf' | 'text' | 'office' | 'bild' | 'andere';
export interface GeoeffnetesDokument {
  /** Adresse auf dem Gerät: file:// in der App, blob: im Browser. */
  uri: string;
  name: string;
  art: DokumentArt;
  /** Bei `text` der Inhalt. */
  text?: string;
  gekuerzt?: boolean;
}

const TEXT_ENDUNGEN = ['txt', 'csv', 'md', 'log', 'json', 'ics', 'vcf', 'srt', 'tsv', 'yml', 'yaml', 'ini'];
const OFFICE_ENDUNGEN = ['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'rtf', 'pages', 'numbers', 'key'];
const MIME: Record<string, string> = {
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', md: 'text/plain', log: 'text/plain', json: 'application/json',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', rtf: 'application/rtf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  zip: 'application/zip', epub: 'application/epub+zip', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime', ics: 'text/calendar', vcf: 'text/vcard',
};

export const endungAus = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name.trim())?.[1].toLowerCase() ?? '';
/** Für „Öffnen mit“ und Teilen — nie für die Anzeige im Browser. */
export const mimeAus = (name: string) => MIME[endungAus(name)] ?? 'application/octet-stream';

/** Der Name kommt vom Absender: keine Pfade, keine Steuer- und Richtungszeichen, nicht zu lang. */
export function sichererName(name: string | null | undefined): string {
  const roh = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\\/:*?"<>|%#]/g, '_')
    .trim()
    .replace(/^\.+/, '');
  if (!roh) return 'Datei';
  if (roh.length <= 100) return roh;
  const e = endungAus(roh);
  return e ? roh.slice(0, 99 - e.length) + '.' + e : roh.slice(0, 100);
}

const beginnt = (b: Uint8Array, zeichen: number[]) => zeichen.every((z, i) => b[i] === z);

/** „GIF8“ am Anfang: Der Inhalt zählt, nicht der Name. */
export const istGif = (b: Uint8Array) => beginnt(b, [0x47, 0x49, 0x46, 0x38]);

export function dokumentArt(name: string, b: Uint8Array): DokumentArt {
  if (beginnt(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (beginnt(b, [0xff, 0xd8, 0xff]) || beginnt(b, [0x89, 0x50, 0x4e, 0x47]) || istGif(b)
    || (beginnt(b, [0x52, 0x49, 0x46, 0x46]) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42)) return 'bild';
  const e = endungAus(name);
  if (OFFICE_ENDUNGEN.includes(e)) {
    const zip = beginnt(b, [0x50, 0x4b, 0x03, 0x04]), alt = beginnt(b, [0xd0, 0xcf, 0x11, 0xe0]), rtf = beginnt(b, [0x7b, 0x5c, 0x72, 0x74, 0x66]);
    return zip || alt || rtf ? 'office' : 'andere';
  }
  if (TEXT_ENDUNGEN.includes(e) && !b.subarray(0, 4096).includes(0)) return 'text';
  return 'andere';
}

/** UTF-8, sonst Latin-1 (alte Windows-Dateien) — ohne TextDecoder, den Hermes nur teilweise kennt. */
export function textAus(b: Uint8Array): { text: string; gekuerzt: boolean } {
  const ab = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  const teile: string[] = [];
  let puffer: number[] = [], zeichen = 0, i = ab, latin = false;
  const leeren = () => { teile.push(String.fromCharCode(...puffer)); puffer = []; };
  while (i < b.length && zeichen < TEXT_ZEICHEN) {
    const c = b[i];
    let punkt = c, weite = 1;
    if (!latin && c >= 0x80) {
      weite = c >= 0xf0 && c < 0xf5 ? 4 : c >= 0xe0 ? 3 : c >= 0xc2 ? 2 : 0;
      punkt = weite === 4 ? c & 7 : weite === 3 ? c & 15 : c & 31;
      for (let k = 1; k < weite; k++) {
        if ((b[i + k] & 0xc0) !== 0x80) { weite = 0; break; }
        punkt = (punkt << 6) | (b[i + k] & 0x3f);
      }
      if (!weite || c >= 0xf5) {
        // Kein gültiges UTF-8: noch einmal von vorn, Byte für Byte.
        latin = true; teile.length = 0; puffer = []; zeichen = 0; i = ab;
        continue;
      }
    }
    if (punkt > 0xffff) { punkt -= 0x10000; puffer.push(0xd800 + (punkt >> 10), 0xdc00 + (punkt & 0x3ff)); } else puffer.push(punkt);
    zeichen++; i += weite;
    if (puffer.length > 4000) leeren();
  }
  leeren();
  return { text: teile.join(''), gekuerzt: i < b.length };
}

/** Passt die gewählte Datei? Vor dem Lesen, damit niemand 200 MB in den Speicher holt. */
export function dokumentGroessePruefen(uri: string, angabe?: number | null) {
  let bytes = Number(angabe) || 0;
  if (!bytes && Platform.OS !== 'web') {
    try {
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      bytes = Number(new File(uri).size) || 0;
    } catch { /* ladeHoch prüft nach dem Lesen noch einmal. */ }
  }
  if (bytes > DOKUMENT_BYTES) throw new Error(DOKUMENT_ZU_GROSS);
}

/** Hochladen; mit `verschluss` verlässt nur die verschlossene Fassung das Gerät. */
export async function dokumentHochladen(client: SupabaseClient, uri: string, verschluss: Verschluss | null): Promise<string> {
  const hoch = await ladeHoch(client, uri, 'messages', `${Date.now()}.bin`,
    { bytes: DOKUMENT_BYTES, zuGross: () => DOKUMENT_ZU_GROSS }, { fertig: true, verschluss, dokument: true });
  if (!hoch.success || !hoch.url) throw new Error(hoch.error || 'Die Datei ließ sich nicht hochladen');
  // Gegenprobe: Ein alter Server legte ein offenes Dokument unter der Endung der verschlossenen ab.
  if (!(verschluss ? Krypto.istVerschlosseneDatei(hoch.url) : Krypto.istDokumentDatei(hoch.url))) {
    await chatfotoLoeschen(client, hoch.url);
    throw new Error('Der Medienserver nimmt Dokumente noch nicht an. Bitte später erneut versuchen.');
  }
  return hoch.url;
}

/* ------------------------------------------------------------------ */
/* Öffnen                                                               */
/* ------------------------------------------------------------------ */

const geoeffnet = new Map<string, GeoeffnetesDokument>();
let runde = 0;

function ordner() {
  const { Directory, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  return new Directory(Paths.cache, 'dokumente');
}

/** Wechselt mit jedem Konto. Wer vor dem Öffnen noch wartet, merkt sich den Wert und reicht ihn mit. */
export const dokumentRunde = () => runde;

/** Beim Start und bei jedem Kontowechsel: das nächste Konto findet nichts davon. */
export function dokumenteVergessen() {
  runde++;
  if (Platform.OS === 'web') {
    for (const d of geoeffnet.values()) URL.revokeObjectURL(d.uri);
  } else {
    try { const o = ordner(); if (o.exists) o.delete(); } catch (e: any) {
      console.warn('[dokument] Zwischenspeicher nicht geleert:', e?.message ?? e);
    }
  }
  geoeffnet.clear();
}

const oeffnetGerade = new Map<string, Promise<GeoeffnetesDokument>>();

/** Laden, aufschließen bzw. auspacken und auf dem Gerät ablegen. Wirft mit einem Satz für den Nutzer. */
export function dokumentOeffnen(...wunsch: Parameters<typeof dokumentHolen>): Promise<GeoeffnetesDokument> {
  // Schnell zu und wieder auf: derselbe Vorgang, sonst bliebe eine Klartext-Adresse ohne Eintrag übrig.
  const key = [runde, wunsch[0], wunsch[3] ?? '', !!wunsch[4]].join('|');
  const da = oeffnetGerade.get(key);
  if (da) return da;
  const neu = dokumentHolen(...wunsch).finally(() => oeffnetGerade.delete(key));
  oeffnetGerade.set(key, neu);
  return neu;
}

async function dokumentHolen(
  nachrichtId: string,
  adresse: string,
  sitzung: string | null | undefined,
  dateiname: string | null | undefined,
  /** `adresse` ist die eigene, eben gesendete Datei auf diesem Gerät: weder verschlossen noch eingepackt. */
  eigene = false,
  meineRunde = runde
): Promise<GeoeffnetesDokument> {
  if (meineRunde !== runde) throw new Error('Das Konto wurde gewechselt.');
  const name = sichererName(dateiname);
  const da = geoeffnet.get(nachrichtId);
  if (da && da.name === name) {
    if (Platform.OS === 'web') return da;
    try {
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      if (new File(da.uri).exists) return da; // „Zwischenspeicher leeren“ kann sie entfernt haben.
    } catch { /* neu laden */ }
  }
  const zu = !eigene && Krypto.istVerschlosseneDatei(adresse);
  if (zu && !sitzung) throw new Error('Auf diesem Gerät nicht lesbar');
  let roh: Uint8Array;
  if (eigene && Platform.OS !== 'web') {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    roh = await new File(adresse).bytes();
  } else {
    let antwort: Response;
    try { antwort = await fetch(adresse); } catch { throw new Error('Keine Verbindung. Bitte erneut versuchen.'); }
    if (!antwort.ok) throw new Error(antwort.status === 404 ? 'Die Datei gibt es nicht mehr.' : 'Die Datei ließ sich nicht laden. Bitte erneut versuchen.');
    roh = new Uint8Array(await antwort.arrayBuffer());
  }
  // Einmal zeichnen lassen: das Rechnen belegt den JS-Faden.
  await new Promise((r) => setTimeout(r, 30));
  const klar = eigene ? roh : zu ? Krypto.dateiOeffnen(roh, sitzung!, nachrichtId) : Krypto.dokumentAuspacken(roh);
  if (!klar) throw new Error('Die Datei ist beschädigt und lässt sich nicht öffnen.');
  if (meineRunde !== runde) throw new Error('Das Konto wurde gewechselt.');

  const art = dokumentArt(name, klar);
  let uri: string;
  if (Platform.OS === 'web') {
    const typ = art === 'pdf' ? 'application/pdf'
      : art === 'bild' ? (klar[0] === 0xff ? 'image/jpeg' : klar[0] === 0x89 ? 'image/png' : istGif(klar) ? 'image/gif' : 'image/webp')
      : 'application/octet-stream';
    uri = URL.createObjectURL(new Blob([klar as unknown as BlobPart], { type: typ }));
  } else {
    const { Directory, File } = require('expo-file-system') as typeof import('expo-file-system');
    const eigener = new Directory(ordner(), nachrichtId.replace(/[^A-Za-z0-9-]/g, ''));
    if (eigener.exists) eigener.delete();
    eigener.create({ intermediates: true, idempotent: true });
    const datei = new File(eigener, name);
    datei.create();
    datei.write(klar);
    uri = datei.uri;
  }
  const fertig: GeoeffnetesDokument = { uri, name, art, ...(art === 'text' ? textAus(klar) : {}) };
  geoeffnet.set(nachrichtId, fertig);
  return fertig;
}

/** Teilen oder Speichern: Teilen-Blatt der App, im Browser Teilen bzw. Download. */
export async function dokumentWeitergeben(d: GeoeffnetesDokument): Promise<void> {
  if (Platform.OS === 'web') {
    const { dateiWeitergeben } = require('./dateiWeitergeben') as typeof import('./dateiWeitergeben');
    const inhalt = await (await fetch(d.uri)).blob();
    await dateiWeitergeben(inhalt, d.name, 'application/octet-stream');
    return;
  }
  const Sharing = require('expo-sharing') as typeof import('expo-sharing');
  if (!(await Sharing.isAvailableAsync())) throw new Error('Teilen geht auf diesem Gerät nicht.');
  await Sharing.shareAsync(d.uri, { mimeType: mimeAus(d.name), dialogTitle: d.name });
}

/** Android: an eine App geben, die das Format anzeigen kann. false, wenn es keine gibt. */
export async function oeffnenMit(d: GeoeffnetesDokument): Promise<boolean> {
  try {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const { startActivityAsync } = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
    await startActivityAsync('android.intent.action.VIEW', {
      data: new File(d.uri).contentUri,
      type: mimeAus(d.name),
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION: nur lesen, nur diese Datei
    });
    return true;
  } catch (e: any) {
    console.warn('[dokument] Öffnen mit:', e?.message ?? e);
    return false;
  }
}
