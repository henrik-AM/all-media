/*
 * „In Fotos speichern“ je Chat (Messenger-Feedback Dezember 2026, Kasten 4).
 * Gilt je Gerät und Konto, deshalb AsyncStorage statt Datenbank. Der Browser
 * hat keine Galerie, dort gibt es weder Schalter noch Lauf.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import type { Chat, Message } from '../types';
import type { FotoStand } from '../../gemeinsam/chateinstellungen';
import { chatfotoOeffnen } from './chatfoto';
import { aeltereLaden, aeltesteStelle } from './chatverlauf';
import { frischeAdresse } from './medien';

const Regeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');
const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');

type Staende = Record<string, FotoStand>;
const LEER: Staende = {};
let konto: string | null = null;
let staende: Staende = LEER;
let kette: Promise<unknown> = Promise.resolve();
const hoerer = new Set<() => void>();
const abonnieren = (h: () => void) => { hoerer.add(h); return () => { hoerer.delete(h); }; };
const ort = (k: string) => `fotosSichern:${k}`;

const setzen = (neu: Staende) => { staende = neu; hoerer.forEach((h) => h()); };
async function speichern(k: string, neu: Staende) {
  await AsyncStorage.setItem(ort(k), JSON.stringify(neu));
  if (konto === k) setzen(neu);
}

export const useFotosAn = (chatId?: string) =>
  useSyncExternalStore(abonnieren, () => Boolean(chatId && staende[chatId]), () => false);

const bibliothek = () => require('expo-media-library') as typeof import('expo-media-library');

const VERWEIGERT = 'All Media darf nicht in deine Fotos schreiben. Erlaube es in den Einstellungen deines Geräts unter All Media → Fotos.';
async function zugriffErfragen() {
  try { return (await bibliothek().requestPermissionsAsync(true)).granted; } catch (e: any) { console.warn('Fotos-Zugriff:', e?.message ?? e); return false; }
}

/**
 * Ein Foto oder Video in die Galerie legen („Auf dem Gerät sichern“, Kasten 2.9).
 * Bis zum 24.12.2026 öffnete sich nur das Teilen-Blatt, gesichert war nichts.
 * Wirft mit einem Satz für den Nutzer.
 */
export async function mediumSichern(client: SupabaseClient | null, url: string, name: string): Promise<void> {
  if (!(await zugriffErfragen())) throw new Error(VERWEIGERT);
  // Eben selbst aufgenommen: liegt schon auf dem Gerät.
  if (/^file:/i.test(url)) { await bibliothek().Asset.create(url); return; }
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  // Die Galerie erkennt den Typ an der Endung; die der Adresse stimmt eher als die angenommene.
  const endung = /\.(jpe?g|png|webp|heic|gif|mp4|mov|m4v|webm)(?:\?|#|$)/i.exec(url)?.[1];
  const ziel = new File(Paths.cache, endung ? name.replace(/\.\w+$/, `.${endung.toLowerCase()}`) : name);
  const datei = await File.downloadFileAsync(client ? await frischeAdresse(client, url) : url, ziel, { idempotent: true });
  try { await bibliothek().Asset.create(datei.uri); } finally { try { datei.delete(); } catch { /* Der Zwischenspeicher räumt sich selbst. */ } }
}

/** Wirft mit einem Satz für den Nutzer, wenn das Gerät den Zugriff verweigert. */
export async function fotosSchalten(chatId: string, an: boolean): Promise<void> {
  const k = konto;
  if (!k) throw new Error('Dafür musst du angemeldet sein');
  if (an) {
    if (!(await zugriffErfragen())) {
      if (staende[chatId]) await speichern(k, LEER);
      throw new Error(VERWEIGERT);
    }
  }
  const neu = { ...staende };
  if (an) neu[chatId] = neu[chatId] ?? { seit: new Date().toISOString(), fertig: [] };
  else delete neu[chatId];
  await speichern(k, neu);
}

async function sichern(client: SupabaseClient, m: Message, erlaubt: () => Promise<boolean>) {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const adresse = await frischeAdresse(client, m.mediaUrl!);
  if (Krypto.istVerschlosseneDatei(m.mediaUrl)) {
    if (!m.mediaSitzung) throw new Error('Schlüssel fehlt noch');
    const offen = await chatfotoOeffnen(m.id, adresse, m.mediaSitzung);
    if (!(await erlaubt())) return false;
    await bibliothek().Asset.create(offen);
    return true;
  }
  const endung = /\.(jpe?g|png|webp|heic|gif)(?:\?|$)/i.exec(m.mediaUrl!)?.[1] ?? 'jpg';
  const datei = await File.downloadFileAsync(adresse, new File(Paths.cache, `foto-${m.id}.${endung}`), { idempotent: true });
  try {
    if (!(await erlaubt())) return false;
    await bibliothek().Asset.create(datei.uri);
    return true;
  } finally { try { datei.delete(); } catch { /* Der Zwischenspeicher räumt sich selbst. */ } }
}

/**
 * Läuft in App.tsx: Kommt in einem eingeschalteten Chat etwas an, landen die
 * neuen Fotos in der Galerie. Jedes wird sofort vermerkt, damit es genau einmal
 * dort liegt. Gesperrte Chats und solche mit Chat-Datenschutz bleiben draußen.
 */
export function useFotosSichern(client: SupabaseClient | null, ichId: string | null | undefined, chats: Chat[]) {
  const da = useSyncExternalStore(abonnieren, () => staende, () => staende);
  const gesehen = useRef(new Map<string, string>());
  const fehlschlaege = useRef(new Map<string, number>());

  useEffect(() => {
    if (Platform.OS === 'web') return;
    konto = ichId ?? null;
    setzen(LEER);
    gesehen.current.clear();
    if (!ichId) return;
    AsyncStorage.getItem(ort(ichId))
      .then(async (roh) => {
        const gelesen: Staende = roh ? JSON.parse(roh) : LEER;
        if (!Object.keys(gelesen).length) return;
        // In den Geräteeinstellungen entzogen: Dann steht der Schalter ehrlich auf „Aus“.
        const darf = (await bibliothek().getPermissionsAsync(true)).granted;
        if (konto !== ichId) return;
        if (darf) setzen(gelesen); else await speichern(ichId, LEER);
      })
      .catch((e) => console.warn('Fotos-Einstellung lesen:', e?.message ?? e));
  }, [ichId]);

  useEffect(() => {
    if (Platform.OS === 'web' || !client || !ichId) return;
    // Direkt vor dem Schreiben gefragt: Datenschutz oder Sperre können seit dem Einreihen dazugekommen sein.
    // `seit`: Wurde zwischendurch aus- und wieder eingeschaltet, gehört dieses Foto zu einem Beginn, der nicht mehr gilt.
    const darfNoch = async (id: string, seit: string) => {
      const { data, error } = await client.from('chat_members').select('is_locked, chats!inner(datenschutz)').eq('chat_id', id).eq('user_id', ichId).single();
      if (error) throw error;
      return konto === ichId && staende[id]?.seit === seit && !data.is_locked && !(data.chats as any).datenschutz;
    };
    const laufen = () => {
      if (AppState.currentState !== 'active') return;
      for (const chat of chats) {
        if (!da[chat.id] || chat.gesperrt || chat.datenschutz) continue;
        const marke = `${chat.letzteNachricht?.id}|${da[chat.id].seit}`;
        if (gesehen.current.get(chat.id) === marke) continue;
        gesehen.current.set(chat.id, marke);
        kette = kette.then(async () => {
          const vorher = staende[chat.id];
          if (konto !== ichId || !vorher) return;
          // OF Allein 22: rückwärts bis zum Beginn, nicht nur die jüngsten 500. Nach dem Entsperren kann viel dazwischenliegen.
          const seit = Date.parse(vorher.seit);
          let bisSeit = false;
          const { nachrichten: alle, ende } = await aeltereLaden(client, ichId, { chatId: chat.id, kanal: false }, vorher.lauf?.vor,
            (seite) => (bisSeit = seite.some((m) => Date.parse(m.zeitpunkt || '') <= seit)), () => konto !== ichId || !staende[chat.id]);
          const stand = staende[chat.id];
          if (konto !== ichId || !stand) return;
          // Zwischendurch aus- und wieder eingeschaltet: Der Beginn ist ein anderer, der nächste Takt lädt neu.
          if (stand.seit !== vorher.seit) { gesehen.current.delete(chat.id); return; }
          for (const m of Regeln.fotosZuSichern(alle, stand, 'me')) {
            if (konto !== ichId || staende[chat.id]?.seit !== stand.seit) { gesehen.current.delete(chat.id); return; }
            if ((fehlschlaege.current.get(m.id) ?? 0) >= 3) continue;
            try {
              if (!(await sichern(client, m, () => darfNoch(chat.id, stand.seit)))) { gesehen.current.delete(chat.id); return; }
            } catch (e: any) {
              fehlschlaege.current.set(m.id, (fehlschlaege.current.get(m.id) ?? 0) + 1);
              gesehen.current.delete(chat.id);
              console.warn('Foto sichern:', e?.message ?? e);
              continue;
            }
            const jetzt = staende[chat.id];
            if (konto === ichId && jetzt?.seit === stand.seit) await speichern(ichId, { ...staende, [chat.id]: Regeln.fotoGesichert(jetzt, m.id) });
          }
          const jetzt = staende[chat.id];
          if (konto !== ichId || jetzt?.seit !== stand.seit) { gesehen.current.delete(chat.id); return; }
          if (!(ende || bisSeit)) {
            // 100.000 Nachrichten gelesen und noch nicht am Beginn: Stelle merken, der nächste Takt macht dort weiter.
            const vor = aeltesteStelle(alle);
            gesehen.current.delete(chat.id);
            if (vor) await speichern(ichId, { ...staende, [chat.id]: Regeln.fotosAbschnitt(alle, jetzt, 'me', vor) });
            return;
          }
          const geprueft = Regeln.fotosGeprueft(alle, jetzt, 'me');
          if (geprueft === jetzt) return;
          // Der neue Beginn soll keinen weiteren Durchgang auslösen, ein fehlgeschlagenes Foto schon.
          const marke2 = `${chat.letzteNachricht?.id}|${geprueft.seit}`;
          // Der letzte von mehreren Abschnitten las nur Älteres. Kam seit dem ersten etwas dazu, noch einmal ab der neuesten Nachricht;
          // sonst nicht, ein Foto, das nie gelingt, läse den ganzen Verlauf immer wieder.
          if (vorher.lauf && Date.parse(chat.letzteNachricht?.zeit || '') > Date.parse(vorher.lauf.oben)) gesehen.current.delete(chat.id);
          else if (gesehen.current.get(chat.id) === marke) gesehen.current.set(chat.id, marke2);
          await speichern(ichId, { ...staende, [chat.id]: geprueft });
        }).catch((e: any) => { gesehen.current.delete(chat.id); console.warn('Fotos sichern:', e?.message ?? e); });
      }
    };
    laufen();
    // Nach einem Fehler oder aus dem Hintergrund zurück: noch einmal.
    const uhr = setInterval(laufen, 20_000);
    return () => clearInterval(uhr);
  }, [client, ichId, chats, da]);
}
