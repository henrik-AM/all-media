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

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');
const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');

export interface ChatOrt {
  chatId: string;
  kanal: boolean;
  /** Export: Kommen die Schlüssel nicht an, werfen statt „nicht lesbar“ anzunehmen. */
  streng?: boolean;
}
/** Notbremse bei 100.000 Nachrichten; davor wird immer der ganze Verlauf gelesen. */
export const SEITEN_GRENZE = 200;

export const seiteLaden = (client: SupabaseClient, ichId: string, ort: ChatOrt, vor?: Verlaufsstelle) =>
  ort.kanal
    ? ladeKanalNachrichten(client, ichId, ort.chatId, vor)
    : ladeNachrichten(client, ort.chatId, ichId, false, vor, ort.streng);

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

/** Wann steht die Nachricht im Verlauf? null: gelöscht oder nicht (mehr) lesbar. */
export async function stelleVon(client: SupabaseClient, ort: ChatOrt, id: string): Promise<Verlaufsstelle | null> {
  const { data, error } = ort.kanal
    ? await client.from('community_channel_messages').select('id, created_at').eq('id', id).eq('channel_id', ort.chatId).maybeSingle()
    : await client.from('messages').select('id, created_at').eq('id', id).eq('chat_id', ort.chatId).maybeSingle();
  if (error) throw error;
  return data ? { id: (data as any).id, zeitpunkt: (data as any).created_at } : null;
}

/** Je Nachricht, wann sie bearbeitet und zurückgenommen wurde und wann zuletzt jemand reagiert hat (nur Unterthema). */
export type Verlaufsstand = Map<string, { bearbeitet: string; zurueck: string; vomErsteller: boolean; reaktion: string }>;

/** Liegt davor (lt), dahinter (gt) oder ab hier (gte)? Bei gleicher Zeit entscheidet die Kennung, wie beim Laden. */
const grenzeBei = (s: Verlaufsstelle, art: 'lt' | 'gt' | 'gte') =>
  `created_at.${art === 'lt' ? 'lt' : 'gt'}."${s.zeitpunkt}",and(created_at.eq."${s.zeitpunkt}",id.${art}.${s.id})`;

/**
 * Was die Datenbank ab `von` und vor `vor` kennt, ohne Inhalte: Bearbeiten und
 * Löschen dort sieht der Takt des Chats nicht, er schaut nur auf die jüngsten Zeilen.
 */
export async function altbestandStand(client: SupabaseClient, ort: ChatOrt, von: Verlaufsstelle, vor?: Verlaufsstelle): Promise<Verlaufsstand> {
  const stand: Verlaufsstand = new Map();
  // Weiter hinter der letzten Zeile: Nach Anzahl geblättert, hielte ein Löschen davor eine Nachricht für verschwunden.
  for (let ab = grenzeBei(von, 'gte'); ; ) {
    let abfrage = client
      .from(ort.kanal ? 'community_channel_messages' : 'messages')
      .select(ort.kanal ? 'id, created_at, edited_at, deleted_at, vom_ersteller, reaktion_am' : 'id, created_at, edited_at, deleted_at')
      .eq(ort.kanal ? 'channel_id' : 'chat_id', ort.chatId)
      .or(ab);
    if (vor) abfrage = abfrage.or(grenzeBei(vor, 'lt'));
    const { data, error } = await abfrage.order('created_at').order('id').limit(1000);
    if (error) throw error;
    const zeilen = (data ?? []) as any[];
    for (const z of zeilen) stand.set(z.id, { bearbeitet: z.edited_at ?? '', zurueck: z.deleted_at ?? '', vomErsteller: !!z.vom_ersteller, reaktion: z.reaktion_am ?? '' });
    if (zeilen.length < 1000) return stand;
    const letzte = zeilen[zeilen.length - 1];
    ab = grenzeBei({ id: letzte.id, zeitpunkt: letzte.created_at }, 'gt');
  }
}

const ausDb = (m: Message) => !!m.zeitpunkt && !m.lokal;

/** Zeigt `m` etwas anderes, als die Datenbank kennt? Was `vorher` schon genauso war, ist verarbeitet. */
const veraltet = (m: Message, neu: Verlaufsstand, vorher: Verlaufsstand | null) => {
  const z = neu.get(m.id);
  if (!z) return false;
  if (m.reaktionenOffen && z.reaktion) return true;
  const alt = vorher?.get(m.id);
  if (alt && alt.bearbeitet === z.bearbeitet && alt.zurueck === z.zurueck && alt.vomErsteller === z.vomErsteller && alt.reaktion === z.reaktion) return false;
  // Löschen Absender und Gründer zugleich, zählt, wer in der Datenbank gewonnen hat.
  if (z.zurueck && m.zurueckgenommen) return z.vomErsteller !== !!m.vomErsteller;
  return !!z.zurueck !== !!m.zurueckgenommen || (!z.zurueck && (z.bearbeitet !== (m.bearbeitetAm ?? '') || z.reaktion !== (m.reaktionAm ?? '')));
};

/** Zeigt `liste` dieselben Nachrichten, Bearbeitungen und Rücknahmen wie `stand`? */
export function standPasst(stand: Verlaufsstand, liste: Message[], vorher: Verlaufsstand | null = null): boolean {
  const da = liste.filter(ausDb);
  return stand.size === da.length && da.every((m) => stand.has(m.id) && !veraltet(m, stand, vorher));
}

/** Ab so vielen Nachrichten wird der alte Teil höchstens einmal je Minute verglichen. */
export const LANGER_VERLAUF = 2500;
export const ALTES_PAUSE_MS = 60000;

/**
 * Den Teil vor dem jüngsten Fenster nachsehen. `vorher` ist der Stand vom letzten
 * Mal; `neu` ändert die dann aktuelle Liste: Verschwundenes geht, Geändertes wird
 * an seinem Platz ersetzt. Hinzu kommt nichts, darum kann auch Geleertes nicht
 * zurückkehren. Geladen wird nur die Strecke, auf der sich etwas geändert hat.
 */
export async function altesAbgleichen(
  client: SupabaseClient, ichId: string, ort: ChatOrt, liste: Message[], vorher: Verlaufsstand | null, abbruch: () => boolean,
  /** Kuverte, die beim Laden fehlten und jetzt da sind. */
  kuverte: Set<string> = new Set()
): Promise<{ stand: Verlaufsstand | null; neu?: (alt: Message[]) => Message[]; offen?: boolean }> {
  const db = liste.filter(ausDb);
  const grenze = db.length - ChatAbgleich.VERLAUF_FENSTER;
  if (grenze <= 0) return { stand: null };
  const stelle = (m: Message): Verlaufsstelle => ({ id: m.id, zeitpunkt: m.zeitpunkt! });
  const stand = await altbestandStand(client, ort, stelle(db[0]), stelle(db[grenze]));
  const teil = db.slice(0, grenze);
  const weg = new Set(teil.filter((m) => !stand.has(m.id)).map((m) => m.id));
  const kuvertDa = (m: Message) => ([m, m.antwortAuf, m.zitat] as ({ id: string; kuvertFehlt?: boolean } | undefined)[]).some((z) => z?.kuvertFehlt && kuverte.has(z.id));
  const alt = teil.filter((m) => veraltet(m, stand, vorher) || kuvertDa(m));
  const frisch = new Map<string, Message>();
  if (alt.length) {
    const danach = db[db.indexOf(alt[alt.length - 1]) + 1];
    const r = await aeltereLaden(client, ichId, ort, stelle(danach), (seite) => !ChatAbgleich.istAelter(stelle(alt[0]), seite[0] as Verlaufsstelle), abbruch);
    for (const m of r.nachrichten) frisch.set(m.id, m);
  }
  if (!weg.size && !frisch.size) return { stand };
  const geaendert = new Set(alt.map((m) => m.id));
  const offen = alt.some((m) => { const f = frisch.get(m.id); return !!f && (!!f.reaktionenOffen || kuvertDa(f)); });
  return { stand, offen, neu: (jetzt) => jetzt.filter((m) => !weg.has(m.id)).map((m) => {
      const f = geaendert.has(m.id) ? frisch.get(m.id) : undefined;
      return f ? (f.reaktionenOffen ? { ...f, reaktionen: m.reaktionen } : f) : m;
    })
    // Unterthema: Mit dem Original löst die Datenbank den Bezug der Antwort.
    .map((m) => (ort.kanal && m.antwortAuf && weg.has(m.antwortAuf.id) ? { ...m, antwortAuf: undefined } : m)) };
}

/** Nach „Chat leeren“ zählt nur, was danach kam. `seit` fehlt: nicht geleert. */
export const nachLeeren = (liste: Message[], seit: number | undefined) =>
  seit === undefined ? liste : liste.filter((m) => !!m.zeitpunkt && Date.parse(m.zeitpunkt) > seit);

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

/* ------------------------------------------------------------------ */
/* Medien, Links, Doks                                                  */
/* ------------------------------------------------------------------ */

export type Reiter = 'medien' | 'links' | 'doks';

const ADRESSE = /(?:https?:\/\/|www\.)[^\s<>"„“”]+|[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:de|com|net|org|app|io|eu|tv|info|at|ch)(?![a-z0-9-])(?:\/[^\s<>"„“”]*)?/gi;

/** Die Webadressen in einem Text, ohne Satzzeichen am Ende und ohne E-Mail-Adressen. */
export function linksAus(text: string | null | undefined): string[] {
  const t = String(text ?? '');
  const gefunden: string[] = [];
  for (const m of t.matchAll(ADRESSE)) {
    if (/[@\w.-]/.test(t[m.index! - 1] ?? '')) continue;
    if (t[m.index! + m[0].length] === '@') continue;
    let a = m[0].replace(/[.,;:!?'’*]+$/, '');
    if (a.endsWith(')') && !a.includes('(')) a = a.slice(0, -1);
    if (!gefunden.includes(a)) gefunden.push(a);
  }
  return gefunden;
}

/** In welchen Reiter gehört die Nachricht? Sticker und Anrufe in keinen. Text mit Bild kann in zweien stehen. */
export function reiterVon(m: Message): Reiter[] {
  if (m.zurueckgenommen || m.hinweis || m.anruf || m.pttSitzung || m.kuvertFehlt) return [];
  if (m.media === 'file') return ['doks'];
  const r: Reiter[] = [];
  if ((m.media && m.media !== 'sticker') || m.geteilt) r.push('medien');
  // Orte und Kontakte standen schon immer in dieser Liste; sie verweisen auf etwas, wie ein Link.
  if (m.standort || m.kontakt || (!m.geteilt && m.media !== 'gif' && linksAus(m.text).length)) r.push('links');
  return r;
}

/** Eine Zeile, die sagt, was in der Nachricht steht. */
export function kurztext(m: Message): string {
  if (m.geteilt) return m.geteilt.weg ? 'Beitrag nicht mehr verfügbar' : [m.geteilt.autor, m.geteilt.titel || m.geteilt.beschreibung].filter(Boolean).join(': ') || 'Beitrag';
  if (m.zurueckgenommen) return m.vomErsteller ? 'Nachricht gelöscht' : 'Nachricht zurückgenommen';
  if (ChatKarten.istAnfrage(m)) return 'Standortanfrage';
  if (m.standort) return m.standort.name;
  if (m.kontakt) return m.kontakt.name;
  if (m.media === 'file') return m.datei?.name ?? m.text ?? 'Datei';
  return ChatKarten.vorschau(m.text) || m.text || (m.media === 'video' ? 'Video' : m.media === 'sticker' ? 'Sticker' : m.media === 'gif' ? 'GIF' : m.media === 'audio' ? 'Sprachnachricht' : m.media ? 'Foto' : 'Nachricht');
}

export const monatVon = (m: Message) =>
  m.zeitpunkt ? new Date(m.zeitpunkt).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : 'Heute';

/** Trifft die Suche eines Reiters? Jedes Wort muss in Name, Text, Absender oder Datum vorkommen. */
export function reiterTrifft(m: Message, absender: string, suche: string): boolean {
  const worte = suchform(suche).split(' ').filter(Boolean);
  if (!worte.length) return true;
  const d = m.zeitpunkt ? new Date(m.zeitpunkt) : new Date();
  const zwei = (n: number) => String(n).padStart(2, '0');
  const heu = suchform([
    suchtextVon(m), kurztext(m), absender, d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }),
    `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()}`,
    m.media === 'video' || m.geteilt?.kind === 'clip' || m.geteilt?.kind === 'reel' ? 'Video' : m.media === 'image' ? 'Foto' : '',
  ].join(' '));
  return worte.every((w) => heu.includes(w));
}
