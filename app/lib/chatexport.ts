/**
 * Chat exportieren (Messenger-Feedback Dezember 2026, Kasten 5.7 bis 5.10).
 *
 * Alles geschieht auf diesem Gerät: Nachrichten und Dateien werden geladen,
 * hier entschlüsselt und in ein ZIP geschrieben. Hochgeladen wird nichts.
 *
 * Lieber kein Export als ein lückenhafter: Jeder Netzfehler bricht ab. Nur was
 * es auf dem Server nicht mehr gibt, wird in der Datei als fehlend vermerkt.
 */
import { AppState, Platform, Share } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Chat, Message } from '../types';
import { aeltereLaden, altbestandStand, type ChatOrt } from './chatverlauf';
import { istOffen } from './chatschloss';
import { ICH, ladeKartenStand } from './daten';
import { dokumentRunde, sichererName } from './dokument';
import { frischeAdresse } from './medien';

const Regeln = require('../../gemeinsam/chatexport') as typeof import('../../gemeinsam/chatexport');
const ChatRegeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');
const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');
const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');

export interface Chatexport {
  name: string;
  /** Ordner dieser Datei auf dem Gerät. */
  kennung: string;
  /** App: file://, Browser: der Blob selbst. */
  uri?: string;
  blob?: Blob;
  bytes: number;
  nachrichten: number;
  medien: number;
  hinweise: string[];
  /** Alles Vorgesehene steckt drin. Sonst darf aus diesem Export kein Leeren folgen. */
  vollstaendig: boolean;
  /** Steht noch alles so im Chat, wie es in der Datei steht? */
  aktuell: () => Promise<boolean>;
  /** Fassung jeder geladenen Nachricht, auch der ausgelassenen; das Leeren vergleicht sie in der Datenbank mit dem Chat. */
  stand: Record<string, string | null>;
}

export interface Exportwunsch {
  client: SupabaseClient;
  ichId: string;
  chat: Chat;
  medien: boolean;
  /** Nur bis zu diesem Augenblick (Vorjahre). */
  bis?: number;
  onStand?: (text: string) => void;
  abbruch: () => boolean;
}

const eigener = (text: string) => Object.assign(new Error(text), { eigener: true });
export const ABGEBROCHEN = 'abgebrochen';
/** Ein Satz für den Nutzer; Technik bleibt im Protokoll. */
export const exportFehler = (e: any): string => (e?.eigener ? e.message : 'Der Export hat nicht geklappt. Prüfe deine Verbindung und versuch es noch einmal.');

/** Je Export ein eigener Ordner: Aufräumen und Frist gelten nur für die eine Datei. */
function exportOrdner(kennung: string) {
  const { Directory, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  // Unter „dokumente“: dokumenteVergessen() leert ihn beim Start und beim Kontowechsel mit.
  return new Directory(Paths.cache, 'dokumente', 'export', kennung);
}

let exportNr = 0;
const fristen = new Map<string, { uhr: ReturnType<typeof setTimeout>; ablauf: number }>();

export function exportVergessen(kennung: string) {
  clearTimeout(fristen.get(kennung)?.uhr);
  fristen.delete(kennung);
  if (Platform.OS === 'web') return;
  try { const o = exportOrdner(kennung); if (o.exists) o.delete(); } catch (e: any) { console.warn('Export nicht gelöscht:', e?.message ?? e); }
}

/**
 * Android: Die gewählte App liest die Datei erst nach dem Teilen. Zehn Minuten ab
 * der Übergabe reichen dafür, danach geht der Klartext weg, auch bei offenem Blatt.
 */
function exportSpaeterVergessen(kennung: string) {
  clearTimeout(fristen.get(kennung)?.uhr);
  fristen.set(kennung, { ablauf: Date.now() + 10 * 60_000, uhr: setTimeout(() => exportVergessen(kennung), 10 * 60_000) });
}
// Im Hintergrund stehen Zeitgeber still: bei der Rückkehr nachsehen.
if (Platform.OS === 'android') AppState.addEventListener('change', (s) => {
  if (s === 'active') for (const [kennung, f] of [...fristen]) if (Date.now() >= f.ablauf) exportVergessen(kennung);
});

/** Darf dieser Chat jetzt exportiert werden? Frisch gefragt; ohne Antwort nicht. Gibt den Leer-Strich zurück. */
export async function exportErlaubt(client: SupabaseClient, ichId: string, chatId: string): Promise<string | null> {
  const [{ data: sitzung }, { data: chat, error: e1 }, { data: mitglied, error: e2 }] = await Promise.all([
    client.auth.getSession(),
    client.from('chats').select('datenschutz').eq('id', chatId).maybeSingle(),
    client.from('chat_members').select('is_locked, geleert_bis').eq('chat_id', chatId).eq('user_id', ichId).maybeSingle(),
  ]);
  if (e1 || e2) throw e1 ?? e2;
  if (sitzung.session?.user.id !== ichId) throw eigener('Das Konto wurde gewechselt.');
  if (!chat || !mitglied) throw eigener('Diesen Chat gibt es nicht mehr.');
  if ((chat as any).datenschutz) throw eigener(ChatRegeln.DATENSCHUTZ_EXPORT);
  if ((mitglied as any).is_locked && !istOffen(chatId)) throw eigener('Der Chat ist gesperrt. Öffne ihn zuerst.');
  return (mitglied as any).geleert_bis ?? null;
}

async function profilnamen(client: SupabaseClient, ichId: string, liste: Message[]): Promise<Record<string, string>> {
  // Der Name aus dem Profil, nicht der eigene für die Person: Die Datei geht vielleicht an andere.
  const ids = [...new Set(liste.map((m) => (m.senderId === ICH ? ichId : m.senderId)))];
  const namen: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await client.from('profiles').select('id, name').in('id', ids.slice(i, i + 100));
    if (error) throw error;
    for (const p of (data ?? []) as { id: string; name: string }[]) namen[p.id === ichId ? ICH : p.id] = p.name;
  }
  return namen;
}

/** Die Bytes einer Datei im Klartext; null, wenn es sie nicht mehr gibt. */
async function medium(client: SupabaseClient, m: Message): Promise<Uint8Array | null> {
  const adresse = await frischeAdresse(client, m.mediaUrl!);
  const halt = new AbortController();
  const uhr = setTimeout(() => halt.abort(), 120_000);
  let roh: Uint8Array;
  try {
    const antwort = await fetch(adresse, { signal: halt.signal });
    if (antwort.status === 404 || antwort.status === 410) return null;
    if (!antwort.ok) throw new Error(`Datei nicht abrufbar (${antwort.status})`);
    roh = new Uint8Array(await antwort.arrayBuffer());
  } finally {
    clearTimeout(uhr);
  }
  const klar = Krypto.istVerschlosseneDatei(m.mediaUrl)
    ? m.mediaSitzung ? Krypto.dateiOeffnen(roh, m.mediaSitzung, m.id) : null
    : Krypto.istDokumentDatei(m.mediaUrl) ? Krypto.dokumentAuspacken(roh) : roh;
  if (!klar) throw eigener('Eine Datei in diesem Chat ist beschädigt. Exportiere den Chat ohne Medien.');
  return klar;
}

/** Ein GIF aus der Suche liegt nicht bei uns. Lädt es nicht, fehlt es in der Datei; geleert wird dann nicht. */
async function gifHolen(url: string): Promise<Uint8Array | null> {
  const halt = new AbortController();
  const uhr = setTimeout(() => halt.abort(), 30_000);
  try {
    const antwort = await fetch(url, { signal: halt.signal });
    return antwort.ok ? new Uint8Array(await antwort.arrayBuffer()) : null;
  } catch (e: any) {
    console.warn('GIF für den Export:', e?.message ?? e);
    return null;
  } finally {
    clearTimeout(uhr);
  }
}

/** Wohin das ZIP geht: in der App Stück für Stück auf die Platte, im Browser in einen Blob. */
function ziel(name: string, kennung: string) {
  if (Platform.OS === 'web') {
    const teile: Uint8Array[] = [];
    return {
      schreiben: (b: Uint8Array) => { teile.push(b); },
      fertig: () => ({ blob: new Blob(teile as unknown as BlobPart[], { type: 'application/zip' }) }),
      weg: () => { teile.length = 0; },
    };
  }
  const { File, FileMode } = require('expo-file-system') as typeof import('expo-file-system');
  const ordner = exportOrdner(kennung);
  ordner.create({ intermediates: true, idempotent: true });
  const datei = new File(ordner, name);
  datei.create();
  const griff = datei.open(FileMode.WriteOnly);
  let zu = false;
  const schliessen = () => { if (!zu) { zu = true; griff.close(); } };
  return {
    schreiben: async (b: Uint8Array) => { if (b.length) await griff.writeBytes(b); },
    fertig: () => { schliessen(); return { uri: datei.uri }; },
    weg: () => { try { schliessen(); } catch { /* gleich gelöscht */ } exportVergessen(kennung); },
  };
}

export async function chatExportieren(w: Exportwunsch): Promise<Chatexport> {
  // Wird während des Schreibens etwas zurückgenommen, steht es schon im ZIP: noch einmal von vorn.
  for (let versuch = 0; versuch < 3; versuch++) {
    const fertig = await einmal(w);
    if (fertig) return fertig;
  }
  throw eigener('Im Chat ändert sich gerade viel. Versuch es gleich noch einmal.');
}

async function einmal({ client, ichId, chat, medien, bis, onStand, abbruch }: Exportwunsch): Promise<Chatexport | null> {
  const runde = dokumentRunde();
  const weiter = () => {
    if (runde !== dokumentRunde()) throw eigener('Das Konto wurde gewechselt.');
    if (abbruch()) throw eigener(ABGEBROCHEN);
  };
  onStand?.('Nachrichten werden geladen …');
  const strich = await exportErlaubt(client, ichId, chat.id);
  const ort: ChatOrt = { chatId: chat.id, kanal: false, streng: true };
  const vor = bis === undefined ? undefined : { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff', zeitpunkt: new Date(bis).toISOString() };
  const verlauf = await aeltereLaden(client, ichId, ort, vor, () => false, abbruch);
  weiter();
  if (!verlauf.ende) throw eigener('Dieser Chat ist zu lang für einen Export.');
  const { liste, selbstloeschend } = Regeln.auswahl(verlauf.nachrichten);
  if (!liste.length) throw eigener('Hier gibt es keine Nachrichten zum Exportieren.');

  const [namen, stand] = await Promise.all([
    profilnamen(client, ichId, liste),
    ladeKartenStand(client, ichId, false,
      liste.filter((m) => !m.media && ChatKarten.ausText(m.text)).map((m) => m.id), liste.filter((m) => ChatKarten.istAnfrage(m)).map((m) => m.id)),
  ]);
  const name = (id: string) => namen[id] || 'Mitglied';
  const chatname = chat.isGroup ? chat.name : name(chat.userId ?? '') === 'Mitglied' ? chat.name : name(chat.userId!);

  const zipname = Regeln.dateiname(chatname, sichererName);
  const kennung = `${Date.now()}-${++exportNr}`;
  const raus = ziel(zipname, kennung);
  try {
    const zip = Regeln.zip(raus.schreiben);
    const mitDatei = liste.filter((m) => !Regeln.unlesbar(m) && (m.mediaUrl || Regeln.suchGif(m)));
    const dateien: Record<string, string> = {};
    let fehlend = 0, anzahl = 0;
    if (medien) {
      for (let i = 0; i < mitDatei.length; i++) {
        weiter();
        onStand?.(`Datei ${i + 1} von ${mitDatei.length} …`);
        const m = mitDatei[i];
        const gif = Regeln.suchGif(m);
        const bytes = gif ? await gifHolen(gif.url) : await medium(client, m);
        weiter();
        if (!bytes) { dateien[m.id] = 'fehlt'; fehlend++; continue; }
        const nr = String(i + 1).padStart(4, '0');
        const pfad = 'Medien/' + (m.media === 'file'
          ? `${nr} ${sichererName(m.datei?.name || m.text)}`
          : `${nr}.${Regeln.endung(bytes, m.media)}`);
        await zip.datei(pfad, bytes, m.zeitpunkt!);
        dateien[m.id] = pfad;
        anzahl++;
      }
    }
    onStand?.('Export wird geprüft …');
    const aktuell = async () => {
      const [strichJetzt, jetzt] = await Promise.all([
        exportErlaubt(client, ichId, chat.id),
        altbestandStand(client, ort, { id: liste[0].id, zeitpunkt: liste[0].zeitpunkt! }),
      ]);
      return strichJetzt === strich && liste.every((m) => {
        const z = jetzt.get(m.id);
        return !!z && !z.zurueck && z.bearbeitet === (m.bearbeitetAm ?? '');
      });
    };
    const passt = await aktuell();
    weiter();
    if (!passt) { raus.weg(); return null; }

    const unlesbar = liste.filter(Regeln.unlesbar).length;
    const hinweise = Regeln.hinweise({
      selbstloeschend, fehlend, unlesbar, ohneMedien: medien ? 0 : mitDatei.length,
    });
    await zip.datei('Chat.txt', Regeln.utf8(Regeln.text(liste, { chatname, gruppe: chat.isGroup, gegenueber: chatname, name, stand, dateien, hinweise })), Date.now());
    await zip.ende();
    weiter();
    return { name: zipname, kennung, ...raus.fertig(), bytes: zip.groesse(), nachrichten: liste.length, medien: anzahl, hinweise, vollstaendig: !fehlend && !unlesbar, aktuell,
      stand: Object.fromEntries(verlauf.nachrichten.filter((m) => m.zeitpunkt && !m.lokal).map((m) => [m.id, m.bearbeitetAm ?? null])) };
  } catch (e) {
    raus.weg();
    throw e;
  }
}

/**
 * Die fertige Datei weitergeben. 'abgebrochen' heißt: sicher nirgends gelandet.
 * Android sagt nicht, ob etwas gewählt wurde; darum darf aus der Antwort nie
 * „ist gesichert“ folgen. `vorDemTeilen` läuft erst, wenn alle Prüfungen durch sind.
 */
export async function exportWeitergeben(client: SupabaseClient, ichId: string, chatId: string, d: Chatexport, vorDemTeilen: () => void): Promise<'weitergegeben' | 'abgebrochen'> {
  // Zwischen Erstellen und Sichern kann jemand den Datenschutz eingeschaltet oder eine Nachricht zurückgenommen haben.
  await exportErlaubt(client, ichId, chatId);
  if (!(await d.aktuell())) {
    exportVergessen(d.kennung);
    throw Object.assign(eigener('Im Chat hat sich seitdem etwas geändert. Erstelle die Datei noch einmal.'), { veraltet: true });
  }
  if (Platform.OS === 'web') {
    vorDemTeilen();
    const { dateiWeitergeben } = require('./dateiWeitergeben') as typeof import('./dateiWeitergeben');
    return (await dateiWeitergeben(d.blob!, d.name, 'application/zip')) === 'abgebrochen' ? 'abgebrochen' : 'weitergegeben';
  }
  if (Platform.OS === 'ios') {
    vorDemTeilen();
    const r = await Share.share({ url: d.uri! });
    return r.action === Share.dismissedAction ? 'abgebrochen' : 'weitergegeben';
  }
  const Sharing = require('expo-sharing') as typeof import('expo-sharing');
  if (!(await Sharing.isAvailableAsync())) throw eigener('Teilen geht auf diesem Gerät nicht.');
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  if (!new File(d.uri!).exists) throw Object.assign(eigener('Die Datei ist abgelaufen. Erstelle sie noch einmal.'), { veraltet: true });
  vorDemTeilen();
  exportSpaeterVergessen(d.kennung);
  await Sharing.shareAsync(d.uri!, { mimeType: 'application/zip', dialogTitle: d.name });
  return 'weitergegeben';
}
