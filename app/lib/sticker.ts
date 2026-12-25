/**
 * Die eigene Stickersammlung (Messenger-Feedback Dezember 2026, Kasten 7).
 *
 * Ein Sticker ist ein quadratisches JPEG samt Form; rund oder abgerundet wird
 * er erst beim Zeichnen. Die Sammlung liegt in `sticker_sammlung` (Schema 190),
 * verschickt wird immer eine eigene Kopie (Aktion.chatfotoSenden mit
 * typ 'sticker'), im Zweierchat verschlossen wie ein Foto.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StickerForm } from '../../gemeinsam/chatkarten';
import { chatfotoHochladen, chatfotoLoeschen, chatfotoOeffnen } from './chatfoto';
import { frischeAdresse, signiereMedien } from './medien';

const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');
const ChatRegeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');

export interface EigenerSticker { id: string; form: StickerForm; adresse: string; bild: string }
export interface Ausschnitt { originX: number; originY: number; width: number; height: number }
export const STICKER_KANTE = 512;

const satz = (e: any, sonst: string) => new Error(e?.code === '23514' && /voll/.test(e.message ?? '') ? e.message : sonst);

export async function stickerLaden(client: SupabaseClient): Promise<EigenerSticker[]> {
  const { data, error } = await client.from('sticker_sammlung').select('id, form, media_url').order('created_at', { ascending: false }).order('id');
  if (error) throw new Error('Deine Sticker ließen sich nicht laden');
  const bilder = await signiereMedien(client, (data ?? []).map((z: any) => ({ mediaUrl: z.media_url as string })));
  return (data ?? []).map((z: any, i) => ({ id: z.id, form: z.form, adresse: z.media_url, bild: bilder[i].mediaUrl }));
}

/** Größe des Bilds, wie der Zuschnitt sie sieht (Drehung eingerechnet), und eine Fassung zum Anzeigen. */
export async function stickerVorbild(uri: string): Promise<{ uri: string; breite: number; hoehe: number }> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  try {
    const roh = await ImageManipulator.manipulate(uri).renderAsync();
    const lang = Math.max(roh.width, roh.height);
    const bild = lang > 1600
      ? await ImageManipulator.manipulate(uri).resize(roh.width >= roh.height ? { width: 1600 } : { height: 1600 }).renderAsync()
      : roh;
    const fertig = await bild.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
    if (bild !== roh) bild.release?.();
    roh.release?.();
    return { uri: fertig.uri, breite: fertig.width, hoehe: fertig.height };
  } catch {
    throw new Error('Dieses Foto lässt sich nicht lesen. Bitte wähle ein anderes.');
  }
}

async function schneiden(uri: string, teil: Ausschnitt): Promise<string> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const bild = await ImageManipulator.manipulate(uri).crop(teil).resize({ width: STICKER_KANTE, height: STICKER_KANTE }).renderAsync();
  try { return (await bild.saveAsync({ compress: 0.85, format: SaveFormat.JPEG })).uri; } finally { bild.release?.(); }
}

async function ablegen(client: SupabaseClient, ichId: string, uri: string, form: StickerForm): Promise<void> {
  const adresse = await chatfotoHochladen(client, uri, null);
  const { error } = await client.from('sticker_sammlung').insert({ user_id: ichId, media_url: adresse, form });
  if (error) {
    await chatfotoLoeschen(client, adresse);
    throw satz(error, 'Der Sticker ließ sich nicht speichern. Bitte erneut versuchen.');
  }
}

export async function stickerErstellen(client: SupabaseClient, ichId: string, uri: string, teil: Ausschnitt, form: StickerForm): Promise<void> {
  let klein: string;
  try { klein = await schneiden(uri, teil); } catch { throw new Error('Der Zuschnitt hat nicht geklappt. Bitte erneut versuchen.'); }
  await ablegen(client, ichId, klein, form);
}

/** Einen Sticker aus dem Chat in die eigene Sammlung legen: als eigene Kopie, unabhängig von der Nachricht. */
export async function stickerSichern(
  client: SupabaseClient, ichId: string,
  m: { id: string; chatId: string; mediaUrl?: string; mediaSitzung?: string; bildUri?: string }, form: StickerForm, istKanal: boolean
): Promise<void> {
  if (!istKanal) {
    // Frisch gefragt wie beim Weiterleiten: Das Gegenüber kann den Schutz eben eingeschaltet haben.
    const { data, error } = await client.from('chats').select('datenschutz').eq('id', m.chatId).single();
    if (error) throw new Error('Das ging gerade nicht. Bitte erneut versuchen.');
    if ((data as any).datenschutz) throw new Error(ChatRegeln.DATENSCHUTZ_WEITERLEITEN);
  }
  let quelle = m.bildUri;
  if (!quelle) {
    if (!m.mediaUrl) throw new Error('Dieser Sticker ist nicht mehr verfügbar');
    quelle = await frischeAdresse(client, m.mediaUrl);
    if (Krypto.istVerschlosseneDatei(m.mediaUrl)) {
      if (!m.mediaSitzung) throw new Error('Auf diesem Gerät nicht lesbar');
      quelle = await chatfotoOeffnen(m.id, quelle, m.mediaSitzung);
    }
  }
  const vorbild = await stickerVorbild(quelle);
  // Fremde Datei: neu schreiben, quadratisch aus der Mitte. Ein übergroßes Bild bläht so die Sammlung nicht auf.
  const kante = Math.min(vorbild.breite, vorbild.hoehe);
  await stickerErstellen(client, ichId, vorbild.uri, {
    originX: Math.floor((vorbild.breite - kante) / 2), originY: Math.floor((vorbild.hoehe - kante) / 2), width: kante, height: kante,
  }, form);
}

export async function stickerLoeschen(client: SupabaseClient, s: EigenerSticker): Promise<void> {
  const { data, error } = await client.from('sticker_sammlung').delete().eq('id', s.id).select('id');
  if (error || !data?.length) throw new Error('Der Sticker ließ sich nicht löschen. Bitte erneut versuchen.');
  // Erst die Zeile, dann die Datei: Solange die Zeile steht, gibt die Datenbank die Datei nicht frei.
  await chatfotoLoeschen(client, s.adresse);
}
