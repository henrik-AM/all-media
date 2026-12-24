/**
 * Der ganze Verlauf eines Chats: ältere Nachrichten nachladen und durchsuchen.
 *
 * Messenger-Feedback (Dezember 2026), Kasten 3: Der Chat lädt die jüngsten 500
 * Nachrichten. Sterne, Medien und Suchtreffer können davor liegen. Gesucht wird
 * auf dem Gerät: Im Zweierchat kennt der Server den Text nicht.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import { ladeKanalNachrichten, ladeNachrichten, type Verlaufsstelle } from './daten';

const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');

export interface ChatOrt { chatId: string; kanal: boolean }
/** Mehr als 20.000 Nachrichten hält kein Telefon sinnvoll im Speicher. */
export const SEITEN_GRENZE = 40;

export const seiteLaden = (client: SupabaseClient, ichId: string, ort: ChatOrt, vor?: Verlaufsstelle) =>
  ort.kanal
    ? ladeKanalNachrichten(client, ichId, ort.chatId, vor)
    : ladeNachrichten(client, ort.chatId, ichId, false, vor);

/** Die älteste Nachricht, die aus der Datenbank kam. */
export const aeltesteStelle = (liste: Message[]): Verlaufsstelle | undefined => {
  const m = liste.find((x) => x.zeitpunkt && !x.lokal);
  return m ? { id: m.id, zeitpunkt: m.zeitpunkt! } : undefined;
};

/**
 * Seiten vor `vor` holen, bis `genug` zufrieden ist oder nichts mehr kommt.
 * `ende`: Davor gibt es nichts mehr.
 */
export async function aeltereLaden(
  client: SupabaseClient,
  ichId: string,
  ort: ChatOrt,
  vor: Verlaufsstelle | undefined,
  genug: (seite: Message[]) => boolean,
  abbruch: () => boolean = () => false
): Promise<{ nachrichten: Message[]; ende: boolean }> {
  let alle: Message[] = [];
  let stelle = vor;
  for (let i = 0; i < SEITEN_GRENZE && !abbruch(); i++) {
    const seite = await seiteLaden(client, ichId, ort, stelle);
    alle = [...seite, ...alle];
    if (seite.length < ChatAbgleich.VERLAUF_FENSTER) return { nachrichten: alle, ende: true };
    stelle = aeltesteStelle(seite);
    if (!stelle || genug(seite)) return { nachrichten: alle, ende: !stelle };
  }
  return { nachrichten: alle, ende: false };
}

/** Der ganze Verlauf, für die Listen der Infoseiten. */
export const verlaufLaden = (client: SupabaseClient, ichId: string, ort: ChatOrt, abbruch?: () => boolean) =>
  aeltereLaden(client, ichId, ort, undefined, () => false, abbruch);

/** Wann steht die Nachricht im Verlauf? null: gelöscht oder nicht (mehr) lesbar. */
export async function stelleVon(client: SupabaseClient, ort: ChatOrt, id: string): Promise<Verlaufsstelle | null> {
  const { data, error } = ort.kanal
    ? await client.from('community_channel_messages').select('id, created_at').eq('id', id).eq('channel_id', ort.chatId).maybeSingle()
    : await client.from('messages').select('id, created_at').eq('id', id).eq('chat_id', ort.chatId).maybeSingle();
  if (error) throw error;
  return data ? { id: (data as any).id, zeitpunkt: (data as any).created_at } : null;
}

/**
 * Fingerabdruck der schon geladenen älteren Nachrichten: Bearbeiten und Löschen
 * dort sieht der Takt des Chats nicht, er schaut nur auf die jüngsten Zeilen.
 */
export async function altbestandStand(client: SupabaseClient, ort: ChatOrt, von: Verlaufsstelle, vor: Verlaufsstelle): Promise<string> {
  const teile: string[] = [];
  for (let ab = 0; ; ab += 1000) {
    const { data, error } = await client
      .from(ort.kanal ? 'community_channel_messages' : 'messages')
      .select(ort.kanal ? 'id' : 'id, edited_at, deleted_at')
      .eq(ort.kanal ? 'channel_id' : 'chat_id', ort.chatId)
      .gte('created_at', von.zeitpunkt)
      .lt('created_at', vor.zeitpunkt)
      .order('created_at').order('id')
      .range(ab, ab + 999);
    if (error) throw error;
    for (const z of (data ?? []) as any[]) teile.push(`${z.id}${z.edited_at ?? ''}${z.deleted_at ?? ''}`);
    if ((data ?? []).length < 1000) return teile.join('|');
  }
}

/* ------------------------------------------------------------------ */
/* Suchen                                                               */
/* ------------------------------------------------------------------ */

/** Groß/klein, Akzente und mehrfache Leerzeichen zählen nicht; „ue“ und „ü“ bleiben verschieden. */
export const suchform = (text: string | null | undefined) =>
  String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();

/** Was in einer Nachricht durchsuchbar ist: ihr sichtbarer Inhalt. */
export const suchtextVon = (m: Message) =>
  m.zurueckgenommen || m.hinweis || m.anruf || m.kuvertFehlt ? '' : suchform([
    m.text, m.datei?.name, m.standort?.name, m.standort?.adresse, m.kontakt?.name, m.geteilt?.titel, m.geteilt?.beschreibung, m.geteilt?.autor,
  ].filter(Boolean).join(' '));

/** Die Treffer, jüngster zuerst — wie die Pfeile im Chat zählen. */
export function treffer(nachrichten: Message[], suche: string): Message[] {
  const wort = suchform(suche);
  if (!wort) return [];
  const gefunden: Message[] = [];
  for (let i = nachrichten.length - 1; i >= 0; i--) if (suchtextVon(nachrichten[i]).includes(wort)) gefunden.push(nachrichten[i]);
  return gefunden;
}

/** Wie viele Nachrichten aus der Datenbank stehen da? */
export const aelteresFenster = (liste: Message[]) => liste.reduce((n, m) => n + (m.zeitpunkt && !m.lokal ? 1 : 0), 0);
