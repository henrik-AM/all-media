/**
 * Geplante Nachrichten (Messenger-Feedback Dezember 2026, Kasten 14, Schema 192).
 *
 * Zugestellt wird in der Datenbank, die App muss dafür nicht laufen. Im
 * Zweierchat verschließt dieses Gerät den Text schon beim Planen, mit der
 * geplanten Uhrzeit als Sendezeit. Darum braucht auch eine reine
 * Zeitänderung ein neues Paket.
 *
 * Meldet jemand im Chat danach ein Gerät an, fehlt ihm ein Kuvert:
 *  - vor der Zustellung verschließt `geplanteLaden` den Plan neu,
 *  - danach legt `kuvertsNachlegen` das Kuvert nach.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fuerChatVerschliessen, kuvertNachlegen, meinSchluessel, planOeffnen } from './krypto';
import { markierteIds } from './aktionen';

export interface GeplanteNachricht {
  id: string;
  chatId: string;
  faellig: Date;
  /** null: auf diesem Gerät nicht lesbar. */
  text: string | null;
  version: number;
  /** Warum sie nicht hinausging; null, solange sie geplant ist. */
  grund: string | null;
}
type Antwort = { zustand: 'geplant' | 'zugestellt' | 'weg' | 'veraltet'; version?: number };

/** Ein Satz je Grund. „empfang“ verrät nicht, ob jemand blockiert oder gegangen ist. */
export const PLAN_GRUND: Record<string, string> = {
  empfang: 'Nicht gesendet. In diesem Chat ließ sie sich nicht zustellen.',
  schluessel: 'Nicht gesendet. Im Chat hat ein Gerät gewechselt. Plane sie bitte neu.',
  verspaetet: 'Nicht gesendet. Der Zeitpunkt war schon über eine Stunde vorbei.',
  fehler: 'Nicht gesendet. Plane sie bitte neu.',
};

// ------------------------------------------------------ Hinweis in der Chatliste --

let gescheitert: { konto: string; chats: ReadonlySet<string> } = { konto: '', chats: new Set() };
const hoerer = new Set<() => void>();
function gescheitertSetzen(konto: string, plaene: GeplanteNachricht[], chatId: string | null) {
  const chats = new Set(chatId && gescheitert.konto === konto ? gescheitert.chats : []);
  if (chatId) chats.delete(chatId);
  for (const p of plaene) if (p.grund) chats.add(p.chatId);
  if (gescheitert.konto === konto && chats.size === gescheitert.chats.size && [...chats].every((c) => gescheitert.chats.has(c))) return;
  gescheitert = { konto, chats };
  hoerer.forEach((f) => f());
}
const LEER: ReadonlySet<string> = new Set();
/** Chats, in denen eine geplante Nachricht nicht hinausging. */
export const useGescheiterteChats = (ichId: string | null) =>
  useSyncExternalStore(
    (f) => { hoerer.add(f); return () => { hoerer.delete(f); }; },
    () => (gescheitert.konto === ichId ? gescheitert.chats : LEER),
    () => LEER
  );

// ----------------------------------------------------------- Schreiben und Lesen --

/** `version` fehlt beim ersten Planen. Dieselbe `id` legt auch bei Wiederholung nichts doppelt an. */
export async function nachrichtPlanen(
  client: SupabaseClient, ichId: string, chatId: string, id: string, text: string, faellig: Date, version?: number
): Promise<Antwort> {
  const zu = await fuerChatVerschliessen(client, chatId, ichId, text, { kennung: id, zeit: faellig.toISOString() });
  const paket = zu.spalten.krypto
    ? {
        krypto: zu.spalten.krypto, chiffre: zu.spalten.chiffre, nonce: zu.spalten.krypto_nonce, absender: zu.spalten.absender_schluessel,
        kuverts: zu.kuverts.map((k) => ({ s: k.schluesselId, o: k.oeffentlich, n: k.nonce, c: k.chiffre })),
        markiert: await markierteIds(client, ichId, chatId, text),
      }
    : { krypto: 0, text };
  const { data, error } = await client.rpc('nachricht_planen', {
    p_konto: ichId, p_chat: chatId, p_id: id, p_faellig: faellig.toISOString(), p_paket: paket, p_version: version ?? null,
  });
  if (error) throw error;
  return data as Antwort;
}

/** Pläne eines Chats (`chatId` null: aller Chats). Veraltete Kuverts werden dabei erneuert. */
export async function geplanteLaden(client: SupabaseClient, ichId: string, chatId: string | null): Promise<GeplanteNachricht[]> {
  const meiner = await meinSchluessel(client, ichId);
  const holen = async () => {
    const { data, error } = await client.rpc('geplante_nachrichten', { p_konto: ichId, p_schluessel: meiner?.id ?? null, p_chat: chatId });
    if (error) throw error;
    return ((data ?? []) as any[]).map((z) => ({
      neu: Boolean(z.neu_verschliessen),
      plan: {
        id: z.id, chatId: z.chat_id, faellig: new Date(z.faellig), version: z.version,
        grund: z.zustand === 'gescheitert' ? String(z.grund) : null,
        text: !Number(z.krypto) ? String(z.text)
          : meiner && z.kuvert ? planOeffnen({ ...z, krypto_gesendet_am: z.faellig }, meiner) : null,
      } as GeplanteNachricht,
    }));
  };
  let zeilen = await holen();
  let erneuert = false;
  for (const { neu, plan } of zeilen) {
    if (!neu || plan.text === null || plan.faellig.getTime() <= Date.now()) continue;
    try {
      await nachrichtPlanen(client, ichId, plan.chatId, plan.id, plan.text, plan.faellig, plan.version);
      erneuert = true;
    } catch (e: any) {
      // Bleibt wie sie ist; die Zustellung prüft selbst, wer sie öffnen kann.
      console.warn('Geplante Nachricht nicht erneuert:', e?.message ?? e);
    }
  }
  if (erneuert) zeilen = await holen();
  const plaene = zeilen.map((z) => z.plan);
  gescheitertSetzen(ichId, plaene, chatId);
  return plaene;
}

export async function planAbbrechen(client: SupabaseClient, ichId: string, id: string): Promise<'abgebrochen' | 'zugestellt' | 'weg'> {
  const { data, error } = await client.rpc('geplante_abbrechen', { p_konto: ichId, p_id: id });
  if (error) throw error;
  return data as 'abgebrochen' | 'zugestellt' | 'weg';
}

/** Zugestellten Nachrichten die Kuverts für später angemeldete Geräte nachreichen. */
export async function kuvertsNachlegen(client: SupabaseClient, ichId: string): Promise<void> {
  const meiner = await meinSchluessel(client, ichId);
  if (!meiner) return;
  const { data, error } = await client.rpc('geplante_nachtraege', { p_konto: ichId, p_schluessel: meiner.id });
  if (error) throw error;
  for (const n of (data ?? []) as { id: string; absender: string; kuvert: { nonce: string; chiffre: string }; geraete: { id: string; oeffentlich: string }[] }[]) {
    for (const g of n.geraete) {
      const k = kuvertNachlegen(n.kuvert, n.absender, meiner, g.oeffentlich);
      if (!k) continue;
      const { error: fehler } = await client.from('message_keys').insert({ message_id: n.id, schluessel_id: g.id, ...k });
      // 23505: Ein zweiter Lauf war schneller.
      if (fehler && fehler.code !== '23505') console.warn('Kuvert nicht nachgelegt:', fehler.message);
    }
  }
}

// ------------------------------------------------------------------------ Hooks --

const ALLE_MS = 10 * 60000;

/** Beim Start, beim Zurückkehren und alle zehn Minuten: Kuverts auf Stand bringen. */
export function useGeplantAuffrischen(client: SupabaseClient | null, ichId: string | null) {
  useEffect(() => {
    if (!client || !ichId) return;
    let laeuft = false;
    const lauf = async () => {
      if (laeuft || AppState.currentState !== 'active') return;
      laeuft = true;
      try {
        await geplanteLaden(client, ichId, null);
        await kuvertsNachlegen(client, ichId);
      } catch (e: any) {
        console.warn('Geplante Nachrichten nicht aufgefrischt:', e?.message ?? e);
      } finally {
        laeuft = false;
      }
    };
    void lauf();
    const uhr = setInterval(lauf, ALLE_MS);
    const horcher = AppState.addEventListener('change', (z) => { if (z === 'active') void lauf(); });
    return () => { clearInterval(uhr); horcher.remove(); };
  }, [client, ichId]);
}

/** Die Pläne dieses Chats. `nachrichten` sagt, wann einer davon angekommen ist. */
export function useGeplante(client: SupabaseClient | null, ichId: string | null, chatId: string | null, nachrichten: { id: string }[]) {
  const [plaene, setPlaene] = useState<GeplanteNachricht[]>([]);
  const lauf = useRef(0);
  const laden = useRef(async () => [] as GeplanteNachricht[]);
  laden.current = async () => {
    if (!client || !ichId || !chatId) return [];
    const nr = ++lauf.current;
    const neu = await geplanteLaden(client, ichId, chatId);
    if (nr === lauf.current) setPlaene(neu);
    return neu;
  };
  const still = () => { laden.current().catch((e: any) => console.warn('Geplante Nachrichten nicht ladbar:', e?.message ?? e)); };

  useEffect(() => {
    setPlaene([]);
    still();
    const horcher = AppState.addEventListener('change', (z) => { if (z === 'active') still(); });
    return () => { lauf.current++; horcher.remove(); };
  }, [client, ichId, chatId]);

  // Kurz nach dem nächsten Zeitpunkt nachsehen, danach jede Minute, bis er durch ist.
  useEffect(() => {
    const naechster = Math.min(...plaene.filter((p) => !p.grund).map((p) => p.faellig.getTime()));
    if (!Number.isFinite(naechster)) return;
    const rest = naechster + 4000 - Date.now();
    const uhr = setTimeout(still, rest > 0 ? Math.min(rest, 2 ** 31 - 1) : 60000);
    return () => clearTimeout(uhr);
  }, [plaene]);

  const da = plaene.some((p) => nachrichten.some((n) => n.id === p.id));
  useEffect(() => { if (da) still(); }, [da]);

  return { plaene, laden: () => laden.current() };
}
