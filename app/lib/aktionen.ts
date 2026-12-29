/**
 * All Media — was die App in die Datenbank schreibt.
 *
 * WARUM ES DAS GIBT
 *
 * `lib/daten.ts` holt Inhalte; hier stehen die Gegenstücke, die etwas
 * verändern. Bis zum 01.09.2026 gab es die in der App gar nicht: Like,
 * Speichern, Folgen, Repost und der Beitragshinweis änderten nur den Zustand
 * im Bildschirm. Das Herz wurde rot, die Zahl ging hoch — und beim nächsten
 * Start der App war alles wieder wie vorher. Auf der Website erschien es nie.
 *
 * Nach außen sah das aus wie ein Fehler in der Datenbank. Es war keiner. Es
 * wurde schlicht nie etwas hingeschickt.
 *
 * Die Website macht dasselbe in web/server/sync-handlers.js. Beide schreiben
 * in dieselben Tabellen mit denselben Spalten; wer hier etwas ändert, muss
 * dort nachsehen, sonst laufen die beiden Fassungen wieder auseinander.
 *
 * WIE ES SICH ANFÜHLT
 *
 * Die Bildschirme schalten sofort um und rufen das hier nebenbei auf. Geht
 * es schief, wird zurückgeschaltet und der Grund gemeldet — nicht still
 * geschluckt. Ein Herz, das rot bleibt, obwohl nichts gespeichert wurde,
 * ist schlimmer als eines, das wieder grau wird.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { signiereMedien, medienAnfrage, medienAufraeumen, eigeneMedienadresse } from './medien';
import { captchaHolen } from './captcha';
import { DOKUMENT_NIE_UEBERTRAGEN, dokumentGroessePruefen, dokumentHochladen, dokumentOeffnen, dokumentRunde } from './dokument';
import { chatfotoHochladen, chatfotoLoeschen, chatfotoMerken, chatfotoOeffnen, fotoVorbereiten } from './chatfoto';
// Kasten 1.3 (Nachtrag 10.10.2026): Texte der Seite „Profil bearbeiten“.
const { DATENSCHUTZ_WEITERLEITEN } = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');
import type { StummDauer } from '../../gemeinsam/chateinstellungen';
const { inTeilen } = require('../../gemeinsam/inteilen') as typeof import('../../gemeinsam/inteilen');
const Profilfelder = require('../../gemeinsam/profilfelder') as typeof import('../../gemeinsam/profilfelder');
const Sichtbarkeit = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');
const Kontaktbild = require('../../gemeinsam/kontaktbild') as typeof import('../../gemeinsam/kontaktbild');
// Kästen 28/9 und 15: Beitrittsanfragen, Mitgliederliste, Suche (Schema 97).
const Beitritt = require('../../gemeinsam/beitritt') as typeof import('../../gemeinsam/beitritt');
const Beitragschema = require('../../gemeinsam/beitragschema') as typeof import('../../gemeinsam/beitragschema');
// Kasten 28/15.4: Befreunden — Zustände und Sätze gleich mit der Website.
const Freundschaft = require('../../gemeinsam/freundschaft') as typeof import('../../gemeinsam/freundschaft');
import type { FreundZustand } from '../../gemeinsam/freundschaft';
// Kästen 28/10.2 und 16: Community und Unterthema erstellen (Schema 99).
const Erstellen = require('../../gemeinsam/erstellen') as typeof import('../../gemeinsam/erstellen');
import { SUPABASE_CONFIG } from '../constants/supabase';
import type { Impression } from './impressionen';
import type { Story } from '../types';
import {
  aufschliessen,
  fuerBearbeitenUmschliessen,
  fuerChatVerschliessen,
  meinSchluessel,
  neueKennung,
  NICHT_LESBAR,
  offen,
  fotoVerschluss,
  VerschluesselnFehler,
  type Verschluss,
} from './krypto';

const KryptoRegeln = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');
// Dieselbe Regel wie auf der Website — siehe gemeinsam/telefon.js.
const Telefon = require('../../gemeinsam/telefon') as typeof import('../../gemeinsam/telefon');
// Kasten 4 (28.09.): Antworten im Unterthema, solange Schema XX fehlt.
const Chatblase = require('../../gemeinsam/chatblase') as typeof import('../../gemeinsam/chatblase');

// Wie ein eigener Kommentar in der Liste steht — gemeinsam mit der Website.
const Kommentar = require('../../gemeinsam/kommentar') as typeof import('../../gemeinsam/kommentar');
// „Mein Verlauf" — Abfragen, Zusammenführung und Zeile gemeinsam mit der Website.
const Verlauf = require('../../gemeinsam/verlauf') as typeof import('../../gemeinsam/verlauf');
export type VerlaufEintrag = import('../../gemeinsam/verlauf').VerlaufEintrag;
// Wer im Teilen-Blatt steht und warum an jemanden nichts geht — mit der Website.
const StoryRegeln = require('../../gemeinsam/story') as typeof import('../../gemeinsam/story');
const Teilen = require('../../gemeinsam/teilen') as typeof import('../../gemeinsam/teilen');
// Ringfarben und Vorschaubild von Playlists und Highlights (Kasten 12).
const SammlungRegel = require('../../gemeinsam/sammlungen') as typeof import('../../gemeinsam/sammlungen');
// Spendencode, Zahlungsmethoden und Gründe — dieselbe Regel wie die Website
// und die Datenbank (Kasten 13, Schema 72).
const Zahlung = require('../../gemeinsam/zahlung') as typeof import('../../gemeinsam/zahlung');
// Kasten 25: @-Markierungen — dieselbe Erkennung wie Website und Datenbank.
const MarkierungRegel = require('../../gemeinsam/markierung') as typeof import('../../gemeinsam/markierung');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const FolgeRegel = require('../../gemeinsam/folgen') as typeof import('../../gemeinsam/folgen');

/**
 * Eine Zeile, die es entweder gibt oder nicht — Like, Speichern, Folgen.
 *
 * Gibt zurück, ob sie danach da ist. Gleiches Vorgehen wie umschalten() in
 * web/server/sync-handlers.js, damit beide Seiten sich gleich verhalten.
 */
async function umschalten(
  client: SupabaseClient,
  tabelle: string,
  schluessel: Record<string, string>,
  gesetzt?: boolean
): Promise<boolean> {
  let abfrage = client.from(tabelle).select('*', { count: 'exact', head: true });
  for (const [spalte, wert] of Object.entries(schluessel)) abfrage = abfrage.eq(spalte, wert);

  const { count, error: fehlerLesen } = await abfrage;
  if (fehlerLesen) throw fehlerLesen;

  const vorhanden = (count ?? 0) > 0;
  if (gesetzt === vorhanden) return vorhanden;
  if (vorhanden) {
    /*
     * `count: 'exact'` ist hier keine Zierde.
     *
     * Verbietet eine Regel der Datenbank das Loeschen, kommt kein Fehler
     * zurueck — PostgREST loescht null Zeilen und meldet Erfolg. Ohne diese
     * Zahl gaebe `umschalten` dann `false` zurueck, das Herz wuerde grau, und
     * das Like bliebe stehen. Beim naechsten Laden waere es wieder rot, ohne
     * dass irgendwo ein Fehler stuende.
     */
    let loeschen = client.from(tabelle).delete({ count: 'exact' });
    for (const [spalte, wert] of Object.entries(schluessel)) loeschen = loeschen.eq(spalte, wert);
    const { error, count: geloescht } = await loeschen;
    if (error) throw error;
    if ((geloescht ?? 0) === 0 && gesetzt === false) {
      const erneut = await abfrage;
      if (erneut.error) throw erneut.error;
      if (erneut.count === 0) return false;
    }
    if ((geloescht ?? 0) === 0) throw new Error(`Zeile in ${tabelle} liess sich nicht entfernen`);
    return false;
  }

  const { error } = await client.from(tabelle).insert(schluessel);
  // 23505 = die Zeile gab es schon (zweimal schnell getippt). Kein Fehlerfall.
  if (error && error.code !== '23505') throw error;
  return true;
}

/** Herz an oder aus. Gibt zurück, ob der Beitrag danach geliked ist. */
export function like(client: SupabaseClient, ichId: string, beitragId: string) {
  return beitragReaktion(client, beitragId, 'like');
}

/** Lesezeichen an oder aus. */
export function speichern(client: SupabaseClient, ichId: string, beitragId: string) {
  return umschalten(client, 'saves', { post_id: beitragId, user_id: ichId });
}

/** Repost an oder aus. */
export function repost(client: SupabaseClient, ichId: string, beitragId: string) {
  return umschalten(client, 'reposts', { post_id: beitragId, user_id: ichId });
}

/** „Sag mir Bescheid, wenn diese Person etwas Neues postet." */
const Profilglocke = require('../../gemeinsam/profilglocke') as typeof import('../../gemeinsam/profilglocke');
export function beitragshinweis(client: SupabaseClient, ichId: string, beitragId: string, an?: boolean) {
  return Profilglocke.vomBeitrag(client, ichId, beitragId, an);
}

/**
 * Einer Person folgen, eine Folgeanfrage zurückziehen oder entfolgen.
 *
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): seit Schema 150 wird ein
 * INSERT auf ein privates Profil zur Anfrage (`angenommen = false`, gesetzt
 * vom Auslöser folgen_vorgaben). Ob gefolgt oder angefragt, steht deshalb
 * erst nach dem Schreiben fest — der Wert wird aus der Datenbank
 * zurückgelesen, nicht geraten. Gibt den Zustand danach zurück:
 * 'folgen' (keine Zeile), 'angefragt' oder 'gefolgt'. Gleicher Weg in
 * web/server/sync-handlers.js (handleFollowUser).
 */
export async function folgen(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  nurEntfolgen = false
): Promise<import('../../gemeinsam/folgen').FolgeZustand> {
  // Sich selbst zu folgen wäre eine Zeile, die niemand je sehen will — und
  // die Datenbank ließe sie durch.
  if (zielId === ichId) throw new Error('Sich selbst folgen geht nicht');
  const zeileLesen = () =>
    client.from('follows').select('angenommen').eq('follower_id', ichId).eq('followee_id', zielId).maybeSingle();

  const { data: vorhanden, error: fehlerLesen } = await zeileLesen();
  if (fehlerLesen) throw fehlerLesen;
  if (nurEntfolgen && !vorhanden?.angenommen) return FolgeRegel.ausZeile(vorhanden as any);

  if (vorhanden) {
    // Entfolgen oder Anfrage zurückziehen. count: ein verbotenes DELETE
    // löscht unter RLS still null Zeilen und meldet trotzdem Erfolg.
    const { error, count } = await client
      .from('follows')
      .delete({ count: 'exact' })
      .eq('follower_id', ichId)
      .eq('followee_id', zielId);
    if (error) throw error;
    if ((count ?? 0) === 0) throw new Error('Zeile in follows liess sich nicht entfernen');
    return 'folgen';
  }

  const { data, error } = await client
    .from('follows')
    .insert({ follower_id: ichId, followee_id: zielId })
    .select('angenommen')
    .maybeSingle();
  // 23505 = die Zeile gab es schon (zweimal schnell getippt). Kein Fehlerfall.
  if (error && error.code !== '23505') throw error;
  if (data) return FolgeRegel.ausZeile(data as any);
  const { data: danach, error: fehlerDanach } = await zeileLesen();
  if (fehlerDanach) throw fehlerDanach;
  return FolgeRegel.ausZeile(danach as any);
}

/**
 * Kasten 6.7 (E16-6): eine an mich gerichtete Folgeanfrage annehmen
 * (folgeanfrage_annehmen, Schema 150 — nur die angefragte Person).
 */
export async function folgeanfrageAnnehmen(client: SupabaseClient, _ichId: string, vonId: string): Promise<void> {
  const { data, error } = await client.rpc('folgeanfrage_annehmen', { p_von: vonId });
  if (error) {
    if (FolgeRegel.fehltSchema(error)) throw new Error('Folgeanfragen gehen erst nach dem Datenbank-Update.');
    throw error;
  }
  if (data !== true) throw new Error('Diese Folgeanfrage gibt es nicht mehr');
}

/**
 * Kasten 6.7 (E16-6): eine Folgeanfrage ablehnen — die gefolgte Person darf
 * die Zeile löschen (Regel „Follower entfernen“, Schema 150). Mit Zählung:
 * null gelöschte Zeilen sind ein Fehler, kein Erfolg.
 */
export async function folgeanfrageAblehnen(client: SupabaseClient, ichId: string, vonId: string): Promise<void> {
  const { error, count } = await client
    .from('follows')
    .delete({ count: 'exact' })
    .eq('follower_id', vonId)
    .eq('followee_id', ichId)
    .eq('angenommen', false);
  if (error) throw error;
  if ((count ?? 0) === 0) throw new Error('Diese Folgeanfrage gibt es nicht mehr');
}

/**
 * Einer Community beitreten oder sie verlassen.
 *
 * Auch das lief in der App bis zum 01.09.2026 nur in der Anzeige: der Knopf
 * sagte „Gefolgt", die Community stand aber weder unter „Meine" noch sah
 * die Website davon etwas.
 */
export function communityBeitritt(client: SupabaseClient, ichId: string, communityId: string) {
  return umschalten(client, 'community_members', {
    community_id: communityId,
    user_id: ichId,
  });
}

/*
 * Kasten 28/15.1–15.3 (Schema 97): private Communitys nur mit Freigabe.
 *
 * Henrik am 28.09.2026: „Bei privaten Communitys kann ich einfach auf
 * Beitreten drücken […] Achte darauf, dass dort der Administrator erst mal
 * meine Anfrage genehmigen muss." Seit Schema 95 lässt die Datenbank den
 * Direktbeitritt nicht mehr zu; die Anfrage ist der Weg hinein. Welche
 * Anfrage gestellt werden darf, entscheidet die Regel „Beitrittsanfrage
 * stellen" — nicht dieser Code. Gleiche Wege in web/server/sync-handlers.js.
 */

/**
 * Die Datenbank weist eine Anfrage mit 42501 ab. Liegt es an der eigenen
 * Sperre (Schema 202), das sagen — sonst klänge es, als läge es am Gegenüber.
 */
async function anfrageAbgelehnt(client: SupabaseClient, sonst: string): Promise<Error> {
  const { data } = await client.rpc('nicht_gesperrt');
  return new Error(data === false ? Beitritt.GESPERRT : sonst);
}

/** Beitritt zu einer privaten Community anfragen. */
export async function beitrittAnfragen(client: SupabaseClient, ichId: string, communityId: string) {
  const { error } = await client
    .from('community_beitrittsanfragen')
    .insert({ community_id: communityId, user_id: ichId });
  if (error && error.code === '23505') return; // schon angefragt
  if (error && Beitritt.fehltSchema(error)) throw new Error(Beitritt.FEHLT_SCHEMA);
  if (error && error.code === '42501') throw await anfrageAbgelehnt(client, 'Diese Community nimmt gerade keine Anfrage von dir an');
  if (error) throw error;
}

/** Die eigene Anfrage zurückziehen. Mit Zählung — ein verbotenes DELETE meldet sonst Erfolg. */
export async function beitrittsanfrageZurueckziehen(client: SupabaseClient, ichId: string, communityId: string) {
  const { error, count } = await client
    .from('community_beitrittsanfragen')
    .delete({ count: 'exact' })
    .eq('community_id', communityId)
    .eq('user_id', ichId);
  if (error && Beitritt.fehltSchema(error)) throw new Error(Beitritt.FEHLT_SCHEMA);
  if (error) throw error;
  if ((count ?? 0) === 0) throw new Error('Diese Anfrage gibt es nicht mehr');
}

/**
 * Als Ersteller über eine Anfrage entscheiden. Annehmen geht nur über
 * beitrittsanfrage_annehmen() — die Funktion prüft, dass ich die Community
 * angelegt habe, und trägt die Mitgliedschaft selbst ein. Ablehnen ist ein
 * DELETE, das die Regel nur dem Ersteller (und dem Fragenden) erlaubt.
 */
export async function beitrittsanfrageEntscheiden(
  client: SupabaseClient,
  communityId: string,
  userId: string,
  annehmen: boolean
) {
  if (annehmen) {
    const { error } = await client.rpc('beitrittsanfrage_annehmen', { p_community: communityId, p_user: userId });
    if (error && Beitritt.fehltSchema(error)) throw new Error(Beitritt.FEHLT_SCHEMA);
    if (error) throw new Error(error.message);
    return;
  }
  const { error, count } = await client
    .from('community_beitrittsanfragen')
    .delete({ count: 'exact' })
    .eq('community_id', communityId)
    .eq('user_id', userId);
  if (error && Beitritt.fehltSchema(error)) throw new Error(Beitritt.FEHLT_SCHEMA);
  if (error) throw error;
  if ((count ?? 0) === 0) throw new Error('Diese Anfrage gibt es nicht mehr');
}

export interface MitgliedZeile {
  id: string;
  name: string;
  handle: string;
  /** Privates Profil — „Freundschaftsanfrage senden" statt „+ Befreunden" (Kasten 15.4). */
  privat?: boolean;
}

/**
 * Kasten 28/9: Mitglieder und – für den Ersteller – offene Anfragen.
 *
 * Was hier ankommt, entscheidet die Regel „Mitglieder lesen" (Schema 97):
 * öffentlich alle, privat nur der Ersteller; sonst nur die eigene Zeile.
 * Die Oberfläche fragt bei privaten Communitys gar nicht erst
 * (Beitritt.listeSichtbar), damit dort nicht „1 Mitglied: Du" steht.
 */
export async function mitgliederLaden(
  client: SupabaseClient,
  ichId: string,
  communityId: string
): Promise<{ mitglieder: MitgliedZeile[]; anfragen: MitgliedZeile[] }> {
  const [{ data: zeilen, error }, { data: offene, error: fehlerAnfragen }] = await Promise.all([
    client.from('community_members').select('user_id, joined_at').eq('community_id', communityId).limit(500),
    client
      .from('community_beitrittsanfragen')
      .select('user_id, created_at')
      .eq('community_id', communityId)
      .order('created_at', { ascending: true }),
  ]);
  if (error) throw error;
  if (fehlerAnfragen && !Beitritt.fehltSchema(fehlerAnfragen)) throw fehlerAnfragen;

  const mitgliedIds = ((zeilen ?? []) as any[]).map((z) => z.user_id as string);
  const anfrageIds = ((offene ?? []) as any[]).map((z) => z.user_id as string).filter((id) => id !== ichId);
  const alle = [...new Set([...mitgliedIds, ...anfrageIds])];
  const profile = new Map<string, any>();
  if (alle.length) {
    const { data, error: fehlerProfile } = await inTeilen(alle, (teil) => client.from('profiles').select('id, name, handle').in('id', teil));
    if (fehlerProfile) throw fehlerProfile;
    for (const p of (data ?? []) as any[]) profile.set(p.id, p);
  }
  const zeile = (id: string): MitgliedZeile => ({
    id: id === ichId ? 'me' : id,
    name: profile.get(id)?.name ?? 'Unbekannt',
    handle: profile.get(id)?.handle ?? '',
  });
  return { mitglieder: mitgliedIds.map(zeile), anfragen: anfrageIds.map(zeile) };
}

/**
 * Kasten 28/15.5: Personen in der ganzen Datenbank suchen, nicht nur unter
 * den 500 geladenen. Wen ich sehen darf, entscheidet die Regel auf
 * `profiles` (nur_freigegebene, Schema 52/74: Minderjährige ohne Freigabe
 * bleiben unsichtbar). Gleiche Abfrage in web/server/supabase-api.js.
 */
export async function personenSuchen(
  client: SupabaseClient,
  ichId: string,
  eingabe: string
): Promise<MitgliedZeile[]> {
  const filter = Beitritt.suchFilter(['name', 'handle'], eingabe);
  if (!filter) return [];
  const { data, error } = await client
    .from('profiles')
    .select('id, name, handle, privat')
    .or(filter)
    .neq('id', ichId)
    .order('name', { ascending: true })
    .limit(30);
  if (error) throw error;
  return ((data ?? []) as any[]).map((p) => ({
    id: p.id,
    name: p.name ?? '',
    handle: p.handle ?? '',
    privat: Boolean(p.privat),
  }));
}

/*
 * Kasten 28/15.4 (Schema 98): Befreunden unter Communitys.
 *
 * Henrik am 28.09.2026: „Ich denke mal, dass der Button befreunden und
 * angefragt und so nicht synchronisiert ist […]". Bis hierher schrieb
 * „+ Befreunden" in der App nur in die Anzeige. Jetzt steht der Stand in
 * `freundschaften`; ob eine neue Freundschaft sofort gilt (öffentliches
 * Profil) oder eine Anfrage ist (privat), entscheidet der Auslöser dort.
 * Gleiche Wege in web/server/sync-handlers.js.
 */

/** Meine Freundschaften und Anfragen, je Gegenüber ein Zustand. Ohne Schema 98: keine. */
export async function freundschaftenLaden(
  client: SupabaseClient,
  ichId: string
): Promise<Record<string, FreundZustand>> {
  const { data, error } = await client.from('freundschaften').select('von, an, angenommen');
  if (error && Freundschaft.fehltSchema(error)) return {};
  if (error) throw error;
  return Freundschaft.ausZeilen((data ?? []) as any[], ichId);
}

/**
 * Den Schritt ausführen, den der Knopf gerade anbietet (Freundschaft.schritt),
 * und den Zustand danach zurückgeben — aus der Datenbank, nicht geraten.
 */
export async function freundschaftSchritt(
  client: SupabaseClient,
  ichId: string,
  userId: string,
  vorher: FreundZustand
): Promise<FreundZustand> {
  const schritt = Freundschaft.schritt(vorher);
  if (schritt === 'anfragen') {
    const { data, error } = await client
      .from('freundschaften')
      .insert({ von: ichId, an: userId })
      .select('angenommen')
      .single();
    if (error && Freundschaft.fehltSchema(error)) throw new Error(Freundschaft.FEHLT_SCHEMA);
    // Das Paar gibt es schon (z. B. hat die andere Person gerade gefragt): neu lesen.
    if (error && error.code === '23505') return Freundschaft.zustand(await freundschaftenLaden(client, ichId), userId);
    if (error && error.code === '42501') throw await anfrageAbgelehnt(client, 'Diese Person nimmt gerade keine Anfrage von dir an');
    if (error) throw error;
    return (data as any)?.angenommen ? 'befreundet' : 'angefragt';
  }
  if (schritt === 'zurueckziehen') {
    // Mit Zählung — ein verbotenes DELETE meldet sonst Erfolg.
    const { error, count } = await client
      .from('freundschaften')
      .delete({ count: 'exact' })
      .eq('von', ichId)
      .eq('an', userId);
    if (error && Freundschaft.fehltSchema(error)) throw new Error(Freundschaft.FEHLT_SCHEMA);
    if (error) throw error;
    if ((count ?? 0) === 0) return Freundschaft.zustand(await freundschaftenLaden(client, ichId), userId);
    return 'keine';
  }
  if (schritt === 'annehmen') {
    const { error } = await client.rpc('freundschaft_annehmen', { p_von: userId });
    if (error && Freundschaft.fehltSchema(error)) throw new Error(Freundschaft.FEHLT_SCHEMA);
    if (error) throw new Error(error.message);
    return 'befreundet';
  }
  return vorher;
}

/** Eine eingegangene Anfrage ablehnen (aus der Mitteilung). Mit Zählung, siehe oben. */
export async function freundschaftAblehnen(client: SupabaseClient, ichId: string, vonId: string) {
  const { error, count } = await client
    .from('freundschaften')
    .delete({ count: 'exact' })
    .eq('von', vonId)
    .eq('an', ichId)
    .eq('angenommen', false);
  if (error && Freundschaft.fehltSchema(error)) throw new Error(Freundschaft.FEHLT_SCHEMA);
  if (error) throw error;
  if ((count ?? 0) === 0) throw new Error('Diese Anfrage gibt es nicht mehr');
}

/**
 * Eine Community stummschalten oder wieder hoerbar machen.
 *
 * Kein umschalten(): stumm ist keine Zeile, die es gibt oder nicht, sondern
 * eine Spalte der Mitgliedschaft. Wer nicht Mitglied ist, kann auch nichts
 * stummschalten — dann trifft das UPDATE keine Zeile, und das ist der
 * richtige Ausgang, kein Fehler. Zurueck kommt der Zustand danach.
 *
 * Der Einstellungspunkt „Gestummte Communitys" stand in App und Website,
 * seit es die Einstellungen gibt. Gespeichert wurde bis zum 02.09.2026
 * nichts; die App zeigte dort schlicht alle privaten Communitys.
 */
export async function communityStumm(
  client: SupabaseClient,
  ichId: string,
  communityId: string,
  stumm?: boolean
): Promise<boolean> {
  const { data: zeile, error: fehlerLesen } = await client
    .from('community_members')
    .select('is_muted')
    .eq('community_id', communityId)
    .eq('user_id', ichId)
    .maybeSingle();
  if (fehlerLesen) throw fehlerLesen;
  if (!zeile) throw new Error('Du bist in dieser Community nicht Mitglied.');

  const neu = stumm ?? !zeile.is_muted;
  const { data: gespeichert, error } = await client
    .from('community_members')
    .update({ is_muted: neu })
    .eq('community_id', communityId)
    .eq('user_id', ichId)
    .select('is_muted')
    .single();
  if (error) throw error;
  return Boolean(gespeichert.is_muted);
}

/**
 * Kasten 8.4 (Henrik 28.09.2026): der Schalter „Push-to-Talk-Benachrichtigung"
 * je Community. Er sitzt an der Mitgliedschaft (Schema 90,
 * community_members.ptt_benachrichtigung) und wirkt in der Datenbank: der
 * Ausloeser ptt_sitzung_zuordnen schickt „Push to Talk beitreten?" nur an
 * Mitglieder, bei denen er an ist.
 *
 * Mit `.select()`: ein verbotenes oder ins Leere gehendes UPDATE meldet
 * sonst Erfolg mit null Zeilen. Gleiche Regel in web/server/sync-handlers.js
 * (handlePttBenachrichtigung).
 */
export async function pttBenachrichtigungSetzen(
  client: SupabaseClient,
  ichId: string,
  communityId: string,
  an: boolean
): Promise<boolean> {
  const { data, error } = await client
    .from('community_members')
    .update({ ptt_benachrichtigung: an })
    .eq('community_id', communityId)
    .eq('user_id', ichId)
    .select('ptt_benachrichtigung');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Du bist in dieser Community nicht Mitglied.');
  return Boolean((data[0] as any).ptt_benachrichtigung);
}

/*
 * Blockieren je Bereich — Einstellungsfeedback 11.26, Kasten 6.4 (E16-6).
 *
 * Bis Schema 149 gab es eine Blockliste für alles, und hier stand ein
 * Umschalter. Jetzt trägt jede Zeile in `blocks` ihren Bereich (messenger,
 * videos, communitys), und das Blatt „<Name> blockieren" setzt genau die
 * gewählten Bereiche. Eine Blockierung, die nur im Arbeitsspeicher stand,
 * war nach dem nächsten Start wieder weg — deshalb geht auch das hier in die
 * Datenbank. Gleicher Ablauf: handleBlockSetzen in web/server/sync-handlers.js.
 */
export type { BlockBereich } from '../../gemeinsam/blockieren';
import type { Angaben } from '../../gemeinsam/kontaktangaben';
import type { BlockBereich, BlockFakten } from '../../gemeinsam/blockieren';
const BlockRegel = require('../../gemeinsam/blockieren') as typeof import('../../gemeinsam/blockieren');

/**
 * Setzt genau diese Bereiche: fehlende einfügen, übrige löschen. Leere Liste
 * = überall entsperren. Gibt den Stand danach zurück (aus der Datenbank).
 *
 * Folgen wie auf der Website: neu im Messenger blockiert → die Person fällt
 * aus den eigenen Kontakten; neu unter Videos → ich folge ihr nicht mehr.
 */
export async function blockierenSetzen(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  bereiche: BlockBereich[]
): Promise<BlockBereich[]> {
  if (!zielId || zielId === ichId) throw new Error('Sich selbst blockieren geht nicht');
  const soll = BlockRegel.bereinigen(bereiche);

  const { data: vorher, error: fehlerLesen } = await client
    .from('blocks')
    .select('bereich')
    .eq('user_id', ichId)
    .eq('blocked_user_id', zielId);
  if (fehlerLesen) throw fehlerLesen;
  const ist = BlockRegel.bereinigen(((vorher ?? []) as any[]).map((z) => z.bereich || 'messenger'));

  const neu = soll.filter((b) => !ist.includes(b));
  const weg = ist.filter((b) => !soll.includes(b));

  if (neu.length) {
    const { error } = await client
      .from('blocks')
      .upsert(
        neu.map((bereich) => ({ user_id: ichId, blocked_user_id: zielId, bereich })),
        { onConflict: 'user_id,blocked_user_id,bereich', ignoreDuplicates: true }
      );
    if (error) throw error;
  }
  if (weg.length) {
    /*
     * `count: 'exact'`: verbietet eine Regel das Löschen, meldet PostgREST
     * Erfolg mit null Zeilen. Ohne Zahl stünde „entsperrt" da, und die
     * Sperre bliebe.
     */
    const { error, count } = await client
      .from('blocks')
      .delete({ count: 'exact' })
      .eq('user_id', ichId)
      .eq('blocked_user_id', zielId)
      .in('bereich', weg);
    if (error) throw error;
    if ((count ?? 0) < weg.length) throw new Error('Die Blockierung ließ sich nicht aufheben');
  }

  if (neu.includes('messenger')) {
    const { error } = await client.from('contacts').delete().eq('user_id', ichId).eq('contact_id', zielId);
    if (error) throw error;
  }
  if (neu.includes('videos')) {
    const { error } = await client.from('follows').delete().eq('follower_id', ichId).eq('followee_id', zielId);
    if (error) throw error;
  }
  return soll;
}

/**
 * Was das Blatt „<Name> blockieren" anbietet: der aktuelle Stand und je
 * Bereich, ob dort eine Beziehung besteht (Kontakt; Folgen in eine der
 * beiden Richtungen; angenommene Freundschaft oder gemeinsame Community).
 * Gleiche Abfragen: blockBeziehungen in web/server/sync-handlers.js.
 *
 * Alle Abfragen lesen Zeilen, die die Regeln mir zeigen: eigene Kontakte,
 * Follows mit mir auf einer Seite, Freundschaften mit mir, Mitglieder der
 * Communitys, in denen ich bin. Ein Fehler wird geworfen, nicht verschluckt —
 * ein leerer Befund sähe sonst aus wie „keine Beziehung".
 */
export async function blockBeziehungen(
  client: SupabaseClient,
  ichId: string,
  zielId: string
): Promise<{ aktuell: BlockBereich[]; fakten: BlockFakten }> {
  const [blocks, kontakt, ichFolge, folgtMir, freund, meine] = await Promise.all([
    client.from('blocks').select('bereich').eq('user_id', ichId).eq('blocked_user_id', zielId),
    client.from('contacts').select('contact_id').eq('user_id', ichId).eq('contact_id', zielId).limit(1),
    client.from('follows').select('followee_id').eq('follower_id', ichId).eq('followee_id', zielId).limit(1),
    client.from('follows').select('follower_id').eq('follower_id', zielId).eq('followee_id', ichId).limit(1),
    client
      .from('freundschaften')
      .select('von')
      .eq('angenommen', true)
      .or(`and(von.eq.${ichId},an.eq.${zielId}),and(von.eq.${zielId},an.eq.${ichId})`)
      .limit(1),
    client.from('community_members').select('community_id').eq('user_id', ichId),
  ]);
  for (const r of [blocks, kontakt, ichFolge, folgtMir, freund, meine]) if (r.error) throw r.error;

  const meineIds = ((meine.data ?? []) as any[]).map((z) => z.community_id);
  let gemeinsameCommunity = false;
  // In Teilen, damit die Adresse bei vielen Communitys nicht zu lang wird.
  for (let i = 0; i < meineIds.length && !gemeinsameCommunity; i += 150) {
    const { data, error } = await client
      .from('community_members')
      .select('community_id')
      .eq('user_id', zielId)
      .in('community_id', meineIds.slice(i, i + 150))
      .limit(1);
    if (error) throw error;
    gemeinsameCommunity = (data ?? []).length > 0;
  }

  return {
    aktuell: BlockRegel.bereinigen(((blocks.data ?? []) as any[]).map((z) => z.bereich || 'messenger')),
    fakten: {
      kontakt: (kontakt.data ?? []).length > 0,
      ichFolge: (ichFolge.data ?? []).length > 0,
      folgtMir: (folgtMir.data ?? []).length > 0,
      befreundet: (freund.data ?? []).length > 0,
      gemeinsameCommunity,
    },
  };
}

/**
 * Namen der Blockierten, die nicht im geladenen Bestand (500 Profile) stehen.
 * Vorher filterte die Liste den Bestand — wer außerhalb lag, fehlte still.
 * Getrennte Abfrage statt Einbettung: `blocks` hat zwei Fremdschlüssel auf
 * `profiles`. Wen die Regeln verbergen, kommt nicht zurück; die Liste zeigt
 * ihn trotzdem (als „Unbekanntes Profil").
 */
export async function blockiertNamen(
  client: SupabaseClient,
  ids: string[]
): Promise<Record<string, { name: string; handle: string }>> {
  const raus: Record<string, { name: string; handle: string }> = {};
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await client.from('profiles').select('id, name, handle').in('id', ids.slice(i, i + 150));
    if (error) throw error;
    for (const p of (data ?? []) as any[]) raus[p.id] = { name: p.name ?? '', handle: p.handle ?? '' };
  }
  return raus;
}

/** Jemanden stummschalten oder wieder hoerbar machen. */
export function stummschalten(client: SupabaseClient, ichId: string, zielId: string, stumm?: boolean) {
  if (zielId === ichId) throw new Error('Sich selbst stummschalten geht nicht');
  return umschalten(client, 'mutes', { user_id: ichId, muted_user_id: zielId }, stumm);
}

/**
 * Etwas melden.
 *
 * Kein Umschalten: eine Meldung nimmt man nicht zurueck, indem man noch
 * einmal darauf tippt. `art` muss zu den Werten passen, die die Datenbank
 * zulaesst (SUPABASE_SCHEMA_2.sql, Spalte target_type).
 */
export async function melden(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  grund: string,
  art: 'post' | 'comment' | 'story' | 'user' | 'message' = 'post'
) {
  const { error } = await client
    .from('reports')
    .insert({ reported_by: ichId, target_type: art, target_id: zielId, reason: grund || '' });
  if (error) throw error;
  return true;
}

/* -------------------------------------------------------------------------
 * Melden und Moderation nach DSA (Kasten RS 3, Schema 102)
 *
 * `melden()` oben ist der alte Weg (direkter Eintrag, nur fünf Arten). Neue
 * Aufrufer nehmen `inhaltMelden()`: es ruft inhalt_melden() und fällt NUR
 * dann auf den alten Weg zurück, wenn die Funktion in der Datenbank fehlt
 * (Schema 102 nicht eingespielt — Meldung.fehltFunktion). Arten, die die
 * alte Tabelle nicht kennt (community, kanal_nachricht, problem), sagen dann
 * ehrlich `grund: 'update'` statt eine Meldung vorzutäuschen.
 *
 * Gleicher Ablauf auf der Website: web/server/sync-handlers.js
 * (handleInhaltMelden).
 * ---------------------------------------------------------------------- */

const Meldung = require('../../gemeinsam/meldung') as typeof import('../../gemeinsam/meldung');
export type MeldeEingabe = import('../../gemeinsam/meldung').MeldeEingabe;

export interface MeldeErgebnis {
  ok: boolean;
  id?: string | null;
  /** Ein `grund` aus Schema 102 oder 'update' / 'netz'. */
  grund?: string;
  /** Ohne Schema 102 über den alten Eintrag gespeichert. */
  alterWeg?: boolean;
}

export async function inhaltMelden(
  client: SupabaseClient,
  ichId: string,
  eingabe: MeldeEingabe
): Promise<MeldeErgebnis> {
  // Dieselbe Prüfung wie in der Datenbank — der Fehler steht im Blatt,
  // bevor etwas losgeht.
  const grund = Meldung.pruefen(eingabe);
  if (grund) return { ok: false, grund };

  const { data, error } = await client.rpc('inhalt_melden', {
    p_art: eingabe.art,
    p_ziel: eingabe.art === 'problem' ? null : eingabe.ziel,
    p_kategorie: eingabe.art === 'problem' ? 'problem' : eingabe.kategorie,
    p_begruendung: eingabe.begruendung ?? '',
    p_gutglaeubig: eingabe.gutglaeubig === true,
    p_beleg: eingabe.beleg ?? null,
  });
  if (!error) {
    const d = (data ?? {}) as { ok?: boolean; id?: string; grund?: string };
    return d.ok ? { ok: true, id: d.id ?? null } : { ok: false, grund: d.grund || 'ziel' };
  }
  if (!Meldung.fehltFunktion(error, 'inhalt_melden')) throw error;

  // Schema 102 fehlt: alter Weg, wo es ihn gibt.
  if (!Meldung.alterWegMoeglich(eingabe.art)) return { ok: false, grund: 'update' };
  await melden(
    client,
    ichId,
    eingabe.ziel as string,
    Meldung.alterGrund(eingabe),
    eingabe.art as 'post' | 'comment' | 'story' | 'user' | 'message'
  );
  return { ok: true, id: null, alterWeg: true };
}

/** Eine eigene Meldung mit Stand (meine_meldungen). */
export interface MeineMeldung {
  id: string;
  art: string;
  kategorie: string;
  status: string;
  massnahme: string | null;
  begruendung: string | null;
  erstellt: string;
  entschieden: string | null;
  /** Nur bei entschiedenen Meldungen gesetzt. */
  widerspruch_bis: string | null;
  beschwerde_status: string | null;
}

/** Eine Entscheidung, die mich betrifft (mich_betreffende_entscheidungen). */
export interface MichBetreffend {
  id: string;
  art: string;
  kategorie: string;
  massnahme: string;
  begruendung: string | null;
  grundlage: string | null;
  sperre_bis: string | null;
  entschieden: string;
  widerspruch_bis: string;
  beschwerde_status: string | null;
}

/** `fehlt: true` = Schema 102 ist nicht eingespielt; dann KEINE leere Liste zeigen. */
export type Liste<T> = { fehlt: true } | { fehlt: false; zeilen: T[] };

async function listeHolen<T>(client: SupabaseClient, funktion: string): Promise<Liste<T>> {
  const { data, error } = await client.rpc(funktion);
  if (error) {
    if (Meldung.fehltFunktion(error, funktion)) return { fehlt: true };
    throw error;
  }
  return { fehlt: false, zeilen: (data ?? []) as T[] };
}

export const meineMeldungen = (client: SupabaseClient) => listeHolen<MeineMeldung>(client, 'meine_meldungen');

export const michBetreffendeEntscheidungen = (client: SupabaseClient) =>
  listeHolen<MichBetreffend>(client, 'mich_betreffende_entscheidungen');

/** Widerspruch (Art. 20 DSA). Gibt `{ ok }` oder `{ ok: false, grund }`. */
export async function entscheidungWidersprechen(
  client: SupabaseClient,
  meldungId: string,
  text: string
): Promise<MeldeErgebnis> {
  const { data, error } = await client.rpc('entscheidung_widersprechen', {
    p_meldung: meldungId,
    p_text: text ?? '',
  });
  if (error) {
    if (Meldung.fehltFunktion(error, 'entscheidung_widersprechen')) return { ok: false, grund: 'update' };
    throw error;
  }
  const d = (data ?? {}) as { ok?: boolean; id?: string; grund?: string };
  return d.ok ? { ok: true, id: d.id ?? null } : { ok: false, grund: d.grund || 'meldung' };
}

/** Eine Mitteilung als gelesen vermerken. */
export async function mitteilungGelesen(client: SupabaseClient, ichId: string, id: string) {
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', ichId);
  if (error) throw error;
  return true;
}

/**
 * Alle Mitteilungen eines Bereichs als gelesen vermerken.
 *
 * Ohne `bereich` gilt es für alle. Nur ungelesene werden angefasst, damit
 * der Zeitpunkt einer schon gelesenen Mitteilung nicht neu gesetzt wird.
 */
export async function alleMitteilungenGelesen(
  client: SupabaseClient,
  ichId: string,
  bereich?: string
) {
  let abfrage = client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', ichId)
    .is('read_at', null);
  // Kasten RS 3: Rechtsmitteilungen (bereich 'system') stehen in beiden Glocken.
  if (bereich) abfrage = abfrage.in('bereich', [bereich, 'system']);

  const { error } = await abfrage;
  if (error) throw error;
  return true;
}

/** Eine Nachricht mit einem Stern versehen — oder den Stern wieder wegnehmen. */
/** `an` ist der gewünschte Zustand; zurück kommt der gespeicherte. Umschalten täte nach einer Änderung am zweiten Gerät das Gegenteil. */
export function nachrichtMarkieren(client: SupabaseClient, ichId: string, nachrichtId: string, kanal: boolean, an: boolean) {
  // Unterthemen haben eigene Nachrichten und darum eine eigene Sternliste (Schema 198).
  return umschalten(client, kanal ? 'kanalnachricht_sterne' : 'message_stars', { message_id: nachrichtId, user_id: ichId }, an);
}

/**
 * Einen Kontakt umbenennen und mit einer Notiz versehen.
 *
 * Henrik, 07.09.2026: "Kontaktinfo-Änderungen (z.B. Name) speichern/
 * synchronisieren nicht." Das Blatt "Kontakt bearbeiten" schrieb bis heute
 * nirgendwohin — der neue Name lag in einem Zustand im Bildschirm und war
 * beim naechsten Oeffnen weg, die Notiz wurde gar nicht erst gelesen.
 *
 * Geschrieben wird an `contacts`, nicht an `profiles`: wie jemand heisst,
 * entscheidet die Person selbst; wie ich sie in meiner Liste nenne, ich
 * (Schema 33). Ein leeres Feld nimmt den Spitznamen wieder zurueck — sonst
 * gaebe es keinen Weg zurueck zum echten Namen.
 */
export async function kontaktBearbeiten(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  werte: { spitzname?: string; notiz?: string }
) {
  const felder: { spitzname?: string | null; notiz?: string | null } = {};
  if (werte.spitzname !== undefined) felder.spitzname = werte.spitzname.trim() || null;
  if (werte.notiz !== undefined) felder.notiz = werte.notiz.trim() || null;

  const { data, error } = await client
    .from('contacts')
    .update(felder)
    .eq('user_id', ichId)
    .eq('contact_id', zielId)
    .select('contact_id');
  if (error) throw error;
  /*
   * Gegengeprueft, nicht geglaubt: unter den Zeilenregeln liefert ein
   * abgelehntes UPDATE null Zeilen und keinen Fehler. Ohne diese Pruefung
   * meldete die Oberflaeche wieder "gespeichert", und wieder waere nichts
   * gespeichert — genau der Fehler, den dieser Punkt behebt.
   */
  if (!data || data.length === 0) {
    throw new Error('Diese Person steht nicht in deinen Kontakten');
  }
  return true;
}

/**
 * Alles aus „Kontakt bearbeiten“ in einem Schritt (Schema 191). Wirft bei
 * jedem Fehler; dann steht nichts davon.
 */
export async function kontaktSpeichern(
  client: SupabaseClient, ichId: string, zielId: string, angaben: Angaben,
  mehr: { bild?: string | null; chatId?: string; favorit?: boolean } = {}
): Promise<void> {
  const { error } = await client.rpc('kontakt_speichern', {
    p_konto: ichId, p_kontakt: zielId, p_angaben: angaben,
    p_bild: mehr.bild === undefined ? null : mehr.bild ?? '',
    p_chat: mehr.chatId ?? null, p_favorit: mehr.favorit ?? null,
  });
  if (error) throw error;
}

/** Frisch hochgeladenes Kontaktbild, noch nicht gespeichert: Der Server löscht es, wenn nichts darauf zeigt (Schema 191). */
export async function kontaktbildVormerken(client: SupabaseClient, ichId: string, url: string): Promise<void> {
  const { error } = await client.rpc('kontaktbild_vormerken', { p_konto: ichId, p_url: url });
  if (error) throw error;
}

export async function kontaktEntfernen(client: SupabaseClient, ichId: string, zielId: string): Promise<void> {
  const { error } = await client.rpc('kontakt_entfernen', { p_konto: ichId, p_kontakt: zielId });
  if (error) throw error;
}

/**
 * Vermerken, dass ich diese Story gesehen habe — das macht den Ring grau.
 *
 * Kein normales insert: hat man dieselbe Story schon einmal gesehen, gibt es
 * die Zeile bereits. `ignoreDuplicates` laesst sie dann in Ruhe. Ein upsert
 * ohne das wuerde daraus ein UPDATE machen, und dafuer hat story_views gar
 * keine Regel — die Datenbank weist es ab (siehe web/server/sync-handlers.js,
 * handleViewStory).
 */
export async function storyGesehen(client: SupabaseClient, ichId: string, storyId: string) {
  const { error } = await client
    .from('story_views')
    .upsert(
      { story_id: storyId, user_id: ichId },
      { onConflict: 'story_id,user_id', ignoreDuplicates: true }
    );
  if (error) throw error;
  return true;
}

/**
 * Gesehene Beitraege vermerken — die Grundlage des spaeteren Feed-Rankings.
 *
 * Gebuendelt, nicht einzeln: wer zwei Minuten scrollt, hat zwanzig
 * Sichtungen gesammelt, und zwanzig Rundreisen ueber das Mobilfunknetz sind
 * zwanzig Gelegenheiten zu scheitern. Gemessen wird in
 * `lib/impressionen.ts`, geschrieben wird hier.
 *
 * Der Betrachter kommt aus `auth.uid()` in der Datenbank und wird bewusst
 * nicht mitgeschickt — die Lehre aus Fund 11 der Sicherheitspruefung.
 * Andernfalls koennte sich jeder Sichtungen unter fremdem Namen ausdenken
 * und damit spaeter das Ranking faerben.
 *
 * Die Website macht dasselbe in `web/server/sync-handlers.js`.
 */
export async function impressionenVermerken(
  client: SupabaseClient,
  eintraege: Impression[]
): Promise<number> {
  if (eintraege.length === 0) return 0;
  const { data, error } = await client.rpc('impressionen_vermerken', { eintraege });
  if (error) throw error;
  return Number(data ?? 0);
}

export interface NeuerBeitrag {
  /** 'post' = Bild, 'reel' = Hochformat, 'clip' = Querformat. */
  art?: 'post' | 'reel' | 'clip';
  titel?: string;
  beschreibung?: string;
  ort?: string;
  musik?: string;
  /** Kasten 7.5: ab welcher Sekunde der Sound läuft (posts.sound_ab). */
  soundAb?: number;
  mediaUrl?: string;
  medien?: import('../../gemeinsam/karussell').Medium[];
  thumbnail?: string;
  dauer?: string;
  sekunden?: number;
  /**
   * "Spaeter posten": Zeitpunkt, ab dem der Beitrag sichtbar ist.
   * Leer heisst sofort. Steht in posts.publish_at.
   */
  geplantAb?: string | null;
  /** Querformat-Art: 'live' nur fuer den laufenden Stream (posts.format). */
  format?: 'standard' | '360' | 'live';
  /** G15-5 (Schema 171): Autorin/Autor kennzeichnet den Beitrag als KI-generiert. */
  kiGeneriert?: boolean;
}

/**
 * G15-5 (Schema 171): KI-Kennzeichnung eines eigenen Beitrags lesen.
 * `von` = 'moderation', wenn die Moderation das Label gesetzt hat; dann lässt
 * es sich nicht selbst entfernen.
 */
export async function kiKennzeichnungLesen(
  client: SupabaseClient,
  beitragId: string
): Promise<{ an: boolean; von: 'autor' | 'moderation' | null }> {
  const { data, error } = await client.from('posts').select('ki_generiert, ki_von').eq('id', beitragId).single();
  if (error) throw error;
  return { an: data?.ki_generiert === true, von: (data?.ki_von as 'autor' | 'moderation' | null) ?? null };
}

/**
 * G15-5: eigene Kennzeichnung berichtigen. Die Datenbank lehnt fremde
 * Beiträge und das Entfernen eines Moderationslabels mit Fehler ab (kein
 * stilles „0 Zeilen“).
 */
export async function kiKennzeichnungSetzen(
  client: SupabaseClient,
  beitragId: string,
  ki: boolean
): Promise<boolean> {
  const { data, error } = await client.rpc('ki_kennzeichnung_setzen', { p_beitrag: beitragId, p_ki: ki });
  if (error) throw new Error(error.message);
  return data === true;
}

/** G15-5 (Gegenprüfung R1/5): darf dieses Konto moderieren (Schema 102)? */
export async function binModerator(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('ist_moderator');
  if (error) return false;
  return data === true;
}

/**
 * G15-5 (Gegenprüfung R1/5): Moderation setzt oder entfernt das KI-Label an
 * einem fremden Beitrag — etwa nach einer Meldung „KI-Inhalt ohne
 * Kennzeichnung“. Ein so gesetztes Label kann die Autorin/der Autor nicht
 * selbst entfernen. Die Datenbank prüft ist_moderator().
 */
export async function kiKennzeichnungModerieren(
  client: SupabaseClient,
  beitragId: string,
  ki: boolean
): Promise<boolean> {
  const { data, error } = await client.rpc('ki_kennzeichnung_moderieren', { p_beitrag: beitragId, p_ki: ki });
  if (error) throw new Error(error.message);
  return data === true;
}

/**
 * Welche Konten tragen das KI-Konto-Label (ab 3 KI-Beiträgen in 30 Tagen,
 * entscheidet ki_konten() in Schema 171)?
 */
export async function kiKonten(client: SupabaseClient, ids: string[]): Promise<Set<string>> {
  const echte = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!echte.length) return new Set();
  const { data, error } = await client.rpc('ki_konten', { p_ids: echte });
  if (error) throw error;
  return new Set(((data ?? []) as unknown[]).map((z: any) => (typeof z === 'string' ? z : z?.ki_konten)).filter(Boolean));
}

/**
 * Einen eigenen Beitrag anlegen.
 *
 * Gibt die Kennung zurueck, die die Datenbank vergeben hat. Die App hat sich
 * ihre Kennungen vorher selbst ausgedacht („p_1756…") — brauchbar fuer die
 * Anzeige, aber unter dieser Kennung liess sich der Beitrag danach weder
 * liken noch kommentieren noch loeschen, weil es ihn nirgends gab.
 *
 * Dasselbe tut die Website in handleCreatePost.
 */
export async function beitragAnlegen(
  client: SupabaseClient,
  ichId: string,
  felder: NeuerBeitrag = {}
): Promise<string> {
  if(felder.medien!==undefined){const fehler=require('../../gemeinsam/karussell').pruefen(felder.medien);if(fehler)throw new Error(fehler);}
  // Dauer gibt nur der Upload vor; die Datenbank nimmt sie aus dem Beleg (Schema 132).
  if ((felder.art === 'reel' || felder.art === 'clip') && felder.sekunden !== undefined) {
    const fehler = require('../../gemeinsam/reel').pruefen(felder.sekunden);
    if (fehler) throw new Error(fehler);
  }
  const { data, error } = await Beitragschema.schreiben(client,{
      user_id: ichId,
      kind: felder.art || 'post',
      title: felder.titel || '',
      description: felder.beschreibung || '',
      location: felder.ort || '',
      music: felder.musik || '',
      // Schema 67: welche Stelle des Sounds (sound_id setzt die Datenbank aus music).
      sound_ab: felder.soundAb || 0,
      media_url: felder.mediaUrl || felder.medien?.[0]?.url || null,
      ...(felder.medien?.length?{medien:felder.medien.map(({url,typ})=>({url,typ}))}:{}),
      thumbnail_url: felder.thumbnail || null,
      duration: felder.sekunden ? require('../../gemeinsam/reel').zeit(felder.sekunden) : felder.dauer || null,
      publish_at: felder.geplantAb || null,
      format: felder.format || 'standard',
      ki_generiert: felder.kiGeneriert === true,
    },'id');
  if (error) throw error;
  return data.id as string;
}

/** Einen eigenen Beitrag wieder loeschen. Fremde ruehrt die Datenbank nicht an. */
export async function beitragLoeschen(client: SupabaseClient, ichId: string, id: string) {
  await medienAnfrage(client, `/api/eigene/${encodeURIComponent(id)}/loeschen`, {});
  return true;
}

/**
 * Das eigene Profil ändern — Name, Info, Link.
 *
 * Es werden nur Felder durchgereicht, die es wirklich gibt; die Regeln der
 * Datenbank lassen ohnehin nur die eigene Zeile zu. Dieselbe Liste wie in
 * web/server/sync-handlers.js, handleUpdateProfile.
 */
export async function profilAendern(
  client: SupabaseClient,
  ichId: string,
  aenderungen: Record<string, unknown>
) {
  // Kasten 1.3 (Schema 88): pronomen und links dazu.
  const erlaubt = ['name', 'handle', 'bio', 'link', 'status', 'initials', 'color', 'phone', 'privat', 'pronomen', 'links'];
  const felder: Record<string, unknown> = {};
  for (const feld of erlaubt) {
    if (aenderungen[feld] !== undefined) felder[feld] = aenderungen[feld];
  }
  if (Object.keys(felder).length === 0) throw new Error('Nichts zu ändern');

  felder.updated_at = new Date().toISOString();

  // `.select('id')`: ein von RLS abgelehntes UPDATE meldet keinen Fehler,
  // sondern null Zeilen — ohne Rückgabe hiesse das „gespeichert“.
  const mitLinks = 'link' in felder || 'links' in felder;
  const { data, error } = await client.from('profiles').update(felder).eq('id', ichId).select(mitLinks ? 'id, link, links' : 'id');
  if (error) {
    // Spalte fehlt bzw. ist nicht freigegeben: Schema 88 noch nicht eingespielt.
    if (('pronomen' in felder || 'links' in felder) && ['42703', 'PGRST204', '42501'].includes(error.code)) {
      throw new Error(Profilfelder.TEXTE.nochNichtDa);
    }
    throw error;
  }
  if (!data?.length) throw new Error('Das Profil ließ sich nicht speichern');
  if (!mitLinks) return {};
  const links = Profilfelder.linksAus(data[0] as any);
  return { links, link: links[0]?.url ?? '' };
}

/**
 * Den eigenen Benutzernamen ändern (Kasten 1.3, Seite „Profil bearbeiten“).
 *
 * Über `handle_aendern` (Schema 4) — dieselbe Prüfung wie bei der
 * Registrierung (Form, frei). Gibt den neuen @-Namen oder den Grund zurück.
 * Gegenstück: Anmeldung.benutzernameAendern in web/public/anmeldung.js.
 */
export async function benutzernameAendern(
  client: SupabaseClient,
  eingabe: string
): Promise<{ ok: true; handle: string } | { ok: false; meldung: string }> {
  const { data, error } = await client.rpc('handle_aendern', { eingabe });
  if (error) return { ok: false, meldung: 'Die Änderung ist gerade nicht möglich.' };
  if (!data?.ok) return { ok: false, meldung: data?.meldung || 'Dieser Benutzername ist schon vergeben.' };
  return { ok: true, handle: data.handle };
}

/* ------------------------------------------------------------------------ */
/* Benutzernamen reservieren (Kasten G15-7, Schema 173)                      */
/* ------------------------------------------------------------------------ */

/** Eigene gültige Reservierung: `@name` und Ablauf (ISO). */
export interface NamensReservierung {
  /** Je Reservierung neu (Schema 173, R2/3): Freigabe/Übernahme treffen nur genau diese. */
  id: string;
  handle: string;
  giltBis: string;
}

type ReservierungErgebnis =
  | { ok: true; reservierung: NamensReservierung }
  | { ok: false; meldung: string; grund?: string };

/**
 * Die eigene, noch gültige Reservierung — oder null. Liegt in der Datenbank,
 * bleibt also nach erneuter Anmeldung und auf jedem Gerät sichtbar.
 * Fehler werden nicht als „keine Reservierung“ ausgegeben (Lehre
 * „Fehlerwert gleich Ladewert“): `{ fehler }` statt null.
 */
export async function meineNamensReservierung(
  client: SupabaseClient
): Promise<{ reservierung: NamensReservierung | null } | { fehler: string }> {
  const { data, error } = await client.rpc('meine_handle_reservierung');
  if (error) return { fehler: 'Die Reservierung lässt sich gerade nicht laden.' };
  if (!data?.handle) return { reservierung: null };
  return { reservierung: { id: data.id, handle: data.handle, giltBis: data.gilt_bis } };
}

/**
 * Alle eigenen gültigen Reservierungen und das Kontingent (Schema 174,
 * Henrik 21.12.2026): normale Konten bis zu 5, jede kostenpflichtig (Preis
 * folgt); All Media Plus enthält 8, mehr gibt es nicht.
 */
export interface NamensKontingent {
  plus: boolean;
  grenze: number;
  kostenlos: number;
  /** null = Preis steht noch nicht fest. */
  preisCent: number | null;
  reservierungen: NamensReservierung[];
}

export async function meineNamensReservierungen(
  client: SupabaseClient
): Promise<{ kontingent: NamensKontingent } | { fehler: string }> {
  const { data, error } = await client.rpc('meine_handle_reservierungen');
  if (error || !data) return { fehler: 'Die Reservierungen lassen sich gerade nicht laden.' };
  return {
    kontingent: {
      plus: !!data.plus,
      grenze: Number(data.grenze) || 0,
      kostenlos: Number(data.kostenlos) || 0,
      preisCent: data.preis_cent == null ? null : Number(data.preis_cent),
      reservierungen: (data.reservierungen || []).map((r: { id: string; handle: string; gilt_bis: string }) => ({
        id: r.id,
        handle: r.handle,
        giltBis: r.gilt_bis,
      })),
    },
  };
}

/** Einen Wunschnamen 30 Tage für das eigene Konto festhalten. */
export async function benutzernameReservieren(client: SupabaseClient, eingabe: string): Promise<ReservierungErgebnis> {
  const { data, error } = await client.rpc('handle_reservieren', { eingabe });
  if (error) return { ok: false, meldung: 'Die Reservierung ist gerade nicht möglich.' };
  if (!data?.ok) return { ok: false, meldung: data?.meldung || 'Dieser Benutzername ist reserviert.', grund: data?.grund };
  return { ok: true, reservierung: { id: data.id, handle: data.handle, giltBis: data.gilt_bis } };
}

/**
 * Eigene Reservierung aufgeben; der Name ist sofort wieder frei.
 * `erwartet` ist der angezeigte Name: Hat ein anderes Gerät die Reservierung
 * inzwischen geändert, trifft die Freigabe nichts (`geaendert`).
 */
export async function namensReservierungFreigeben(
  client: SupabaseClient,
  r: NamensReservierung
): Promise<{ ok: true } | { ok: false; meldung: string; geaendert?: boolean }> {
  const { data, error } = await client.rpc('handle_reservierung_freigeben', { erwartet: r.handle, reservierung: r.id });
  if (error) return { ok: false, meldung: 'Die Freigabe ist gerade nicht möglich.' };
  if (!data?.ok) return { ok: false, meldung: data?.meldung || 'Die Freigabe ist gerade nicht möglich.', geaendert: data?.grund === 'geaendert' };
  return { ok: true };
}

/** Den reservierten Namen jetzt als Benutzernamen übernehmen. */
export async function namensReservierungUebernehmen(
  client: SupabaseClient,
  r: NamensReservierung
): Promise<{ ok: true; handle: string } | { ok: false; meldung: string }> {
  const { data, error } = await client.rpc('handle_reservierung_uebernehmen', { erwartet: r.handle, reservierung: r.id });
  if (error) return { ok: false, meldung: 'Die Übernahme ist gerade nicht möglich.' };
  if (!data?.ok) return { ok: false, meldung: data?.meldung || 'Die Übernahme ist gerade nicht möglich.' };
  return { ok: true, handle: data.handle };
}

/**
 * Eine Person ueber ihre Telefonnummer suchen.
 *
 * Henrik am 07.09.2026: „Kontakt hinzufügen nur über Telefonnummer/QR-Code,
 * nicht Username."
 *
 * WARUM DIE DATENBANK UND NICHT DIE GELADENE LISTE
 *
 * `AddContactSheet` suchte bis dahin in `useDaten().users`. Dort steht die
 * Nummer aber nur von Leuten, mit denen man schon beidseitig Kontakt ist
 * (Sicherheitspruefung 04.09.2026, Fund 1 — `meine_kontaktnummern()`). Wer
 * jemand Neues ueber die Nummer suchte, bekam also „Zu dieser Nummer gibt es
 * noch kein Konto", obwohl es das Konto gab. Genau der Weg, den Henrik als
 * einzigen behalten will, war der einzige, der nicht funktionierte.
 *
 * `finde_per_nummer` (Schema 24) rechnet dieselbe Vergleichsform wie
 * gemeinsam/telefon.js und gibt nur die eine passende Zeile heraus — wer die
 * Nummer kennt, findet die Person, wer sie nicht kennt, bekommt nichts. Die
 * Website nimmt denselben Weg (`handleFindPerson` in
 * web/server/sync-handlers.js).
 */
export async function personPerNummer(
  client: SupabaseClient,
  nummer: string
): Promise<{ id: string; name: string; handle: string; privat: boolean; about?: string } | null> {
  const grund = Telefon.pruefe(nummer);
  if (grund) throw new Error(grund);

  const { data, error } = await client.rpc('finde_per_nummer', {
    nummer: Telefon.speicherform(nummer),
  });
  if (error) throw error;
  if (!data) return null;

  const p = data as any;
  return {
    id: p.id,
    name: p.name,
    handle: p.handle,
    privat: Boolean(p.privat),
    about: p.about ?? '',
  };
}

/**
 * Die eigene Telefonnummer ändern.
 *
 * Bis zum 07.09.2026 stand hinter „Telefonnummer ändern" ein Formular, das
 * „Wir haben dir einen Bestätigungscode geschickt" meldete und nichts tat.
 * Beides war falsch: es ging kein Code raus, und die Nummer wurde nirgends
 * gespeichert — obwohl `profiles.phone` seit SUPABASE_SCHEMA_2.sql da ist und
 * die Kontaktinfo im Profil daraus liest.
 *
 * Ein Bestätigungscode bleibt aus, solange kein SMS-Versand eingerichtet ist.
 * Die Nummer wird deshalb gespeichert und die Meldung sagt genau das.
 *
 * DIE DOPPLUNGSPRÜFUNG
 *
 * `profiles_phone_einmalig` aus SUPABASE_SCHEMA_11_handbuch.sql lässt
 * dieselbe Nummer nur einmal zu — aber nur zeichengleich. „0151 2345678" und
 * „+49 151 2345678" sind für den Index zwei verschiedene Werte. Gefragt wird
 * deshalb vorher `finde_per_nummer`: dieselbe Funktion, mit der die App auch
 * Personen über ihre Nummer sucht, und sie vergleicht auf reine Ziffern.
 *
 * Der Index bleibt trotzdem der letzte Riegel — zwischen Frage und Schreiben
 * kann sich etwas ändern. Postgres meldet ihn als 23505; ohne Übersetzung
 * stünde dort „duplicate key value violates unique constraint".
 */
export async function telefonAendern(
  client: SupabaseClient,
  ichId: string,
  nummer: string
): Promise<string> {
  const grund = Telefon.pruefe(nummer);
  if (grund) throw new Error(grund);

  const sauber = Telefon.speicherform(nummer);

  /*
   * Der Fehlerwert wird hier ausgewertet und nicht weggeworfen.
   *
   * Seit Schema 38 hat `finde_per_nummer` eine Bremse (40 Nachschlaege je
   * Stunde). Loest sie aus, kommt ein Fehler statt einer Person — und mit dem
   * alten `const { data: schonDa } = …` waere `schonDa` dann null gewesen und
   * die Dopplungspruefung stillschweigend uebersprungen. Die Bremse haette
   * also ausgerechnet das Loch aufgemacht, das der Index darunter zuhaelt.
   */
  const { data: schonDa, error: pruefFehler } = await client.rpc('finde_per_nummer', {
    nummer: sauber,
  });
  if (pruefFehler) throw pruefFehler;
  if (schonDa) throw new Error('Diese Nummer gehört schon zu einem anderen Konto');

  const { error } = await client
    .from('profiles')
    .update({ phone: sauber, updated_at: new Date().toISOString() })
    .eq('id', ichId);

  if (error) {
    if (error.code === '23505') throw new Error('Diese Nummer gehört schon zu einem anderen Konto');
    throw error;
  }
  return sauber;
}

/**
 * Eine eigene Community anlegen — und sich selbst als erstes Mitglied
 * eintragen.
 *
 * Gibt die Kennung aus der Datenbank zurueck. Ohne die Mitgliedschaft stuende
 * sie unter „Erstellt", aber nicht unter „Meine"; scheitert sie, wird die
 * halb angelegte Community wieder weggeraeumt.
 */
export async function communityAnlegen(
  client: SupabaseClient,
  ichId: string,
  name: string,
  thema = '',
  privat = false,
  zusatz: { bio?: string; link?: string; bildUrl?: string | null } = {}
): Promise<string> {
  const zeile: Record<string, unknown> = {
    name,
    topic: thema,
    visibility: privat ? 'private' : 'public',
    created_by: ichId,
  };
  if (zusatz.bio) zeile.bio = zusatz.bio;
  if (zusatz.link) zeile.link = zusatz.link;
  // Vollständiger Bildvertrag (eigener Host + avatars/), derselbe wie die
  // Website (/api/communities) und communities_bild_url_check (Schema 99).
  if (zusatz.bildUrl && !Erstellen.bildAdresseGueltig(zusatz.bildUrl, SUPABASE_CONFIG.url)) {
    throw new Error(Erstellen.FEHLER.bildFremd);
  }
  // Kasten 28/16 (Schema 99): das Bild. Fehlt die Spalte, ohne Bild anlegen
  // und es sagen (communityErstellen meldet FEHLT_SCHEMA).
  let { data, error } = await client
    .from('communities')
    .insert(zusatz.bildUrl ? { ...zeile, bild_url: zusatz.bildUrl } : zeile)
    .select('id')
    .single();
  if (error && zusatz.bildUrl && Erstellen.fehltSchema(error)) {
    ({ data, error } = await client.from('communities').insert(zeile).select('id').single());
  }
  if (error) throw error;
  if (!data) throw new Error('Die Community ließ sich nicht anlegen');

  const { error: fehlerMitglied } = await client
    .from('community_members')
    .insert({ community_id: data.id, user_id: ichId });
  if (fehlerMitglied) {
    await client.from('communities').delete().eq('id', data.id);
    throw fehlerMitglied;
  }

  return data.id as string;
}

/** Ein Kommentar-Herz. */
export function kommentarLike(client: SupabaseClient, ichId: string, kommentarId: string) {
  return umschalten(client, 'comment_likes', { comment_id: kommentarId, user_id: ichId });
}

/** Schickt je Person einzeln in den Zweierchat des gewählten Bereichs. */
async function jePerson(
  client: SupabaseClient, ichId: string, empfaenger: string[], bereich: string | Record<string, string>,
  senden: (chatId: string) => Promise<unknown>
): Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[] }> {
  /*
   * Scheitert eine Person, gehen die anderen trotzdem raus, und je
   * gescheiterter Person steht der Grund in `fehlgeschlagen`. Bis zum
   * 26.09.2026 brach der erste Fehler alles ab — mit dem Senden-Knopf
   * (Feedback 21.09., Kasten 4) wählt man mehrere auf einmal, und eine
   * offene Anfrage bei einem Fremden hätte die Kontakte mitgerissen.
   *
   * Gleiche Regel in web/server/sync-handlers.js (handleShareToChats).
   */
  const gesendet: string[] = [];
  const fehlgeschlagen: { id: string; grund: string }[] = [];
  for (const zielId of empfaenger) {
    try {
      /*
       * `bereich` entscheidet, in welcher der beiden Chatlisten die Nachricht
       * landet — Messenger oder Communitys. Hier stand bis zum 17.09.2026 ein
       * Aufruf ohne diesen Wert, und `chatMit` nahm dann seinen Standard
       * 'messenger'. Zusammen mit den drei anderen Aufrufern hiess das: **kein**
       * Codepfad hat je einen Chat mit bereich='community' erzeugt. Die
       * Community-Chatliste konnte sich durch Benutzung nie fuellen; was dort
       * stand, kam aus dem Testbestand (vorlage_chats).
       */
      const wo = typeof bereich === 'string' ? bereich : bereich[zielId] ?? 'messenger';
      const chatId = await chatMit(client, ichId, zielId, wo);

      /*
       * Die Grenze „ein Beitrag bis zur Annahme" steht in der Datenbank
       * (Schema 21) und hält auch ohne diese Frage. Gefragt wird vorher, damit
       * der Grund ein Satz ist und kein „violates row-level security policy".
       */
      const { data: darf, error: fehlerDarf } = await client.rpc('anfrage_erlaubt', {
        ziel_chat: chatId,
        absender: ichId,
      });
      if (fehlerDarf) throw fehlerDarf;
      if (darf === false) {
        const { data: chat } = await client.from('chats').select('anfrage_zustand').eq('id', chatId).maybeSingle();
        fehlgeschlagen.push({
          id: zielId,
          grund: Teilen.grund(null, (chat as any)?.anfrage_zustand === 'abgelehnt' ? 'declined' : 'pending'),
        });
        continue;
      }

      await senden(chatId);
      gesendet.push(zielId);
    } catch (e: any) {
      console.error('Teilen an', zielId, 'fehlgeschlagen:', e?.message ?? e);
      fehlgeschlagen.push({ id: zielId, grund: Teilen.grund(e) });
    }
  }
  return { gesendet, fehlgeschlagen };
}

/**
 * Einen Beitrag an Personen schicken — als Nachricht in ihren Chat, und als
 * gezählte Weiterleitung.
 *
 * Zwei Dinge, die zusammengehören: die Website macht in handleShareToChats
 * genau dasselbe. Fehlte hier der Eintrag in `shares`, stünde unter dem
 * Beitrag weiter dieselbe Zahl.
 */
export async function teilen(
  client: SupabaseClient,
  ichId: string,
  beitragId: string,
  empfaenger: string[],
  vorschau = 'Beitrag geteilt',
  bereich: string | Record<string, string> = 'messenger'
): Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[] }> {
  if (empfaenger.length === 0) throw new Error('Bitte mindestens eine Person auswählen');

  const { gesendet, fehlgeschlagen } = await jePerson(client, ichId, empfaenger, bereich, (chatId) =>
    nachrichtSenden(client, ichId, chatId, vorschau, { geteilterBeitragId: beitragId }));

  if (gesendet.length) {
    const { error } = await client
      .from('shares')
      .insert(gesendet.map((id) => ({ post_id: beitragId, shared_by: ichId, shared_to: id })));
    if (error) throw error;
  }

  return { gesendet, fehlgeschlagen };
}

/**
 * Eine Kontaktkarte an Personen und Gruppen (Messenger-Feedback Dezember 2026,
 * Kasten 5.5). Den Text setzt nachrichtSenden aus dem echten Profilnamen.
 */
export async function kontaktTeilen(
  client: SupabaseClient, ichId: string, personId: string, empfaenger: string[], bereiche: Record<string, string>, versuche: Kartenversuche
) {
  return jePerson(client, ichId, empfaenger, bereiche, (chatId) => karteSenden(client, ichId, chatId, personId, versuche));
}

/** Je Chat die Kennung einer noch unbestätigten Karte (lib/kartenversuche.ts); `neu` erzeugt eine. */
export interface Kartenversuche {
  offen: (chatId: string) => Promise<string | null>;
  merken: (chatId: string, id: string) => Promise<void>;
  fertig: (chatId: string) => Promise<void>;
  neu: () => string;
  /** Karten, die beim erneuten Teilen schon angekommen waren. Es ging nichts Neues hinaus, das muss die Meldung sagen. */
  schonDa: number;
}

/**
 * Eine Karte, auch wenn die Antwort des ersten Versuchs verloren ging:
 * Der zweite Versuch sieht erst nach, ob sie schon da ist.
 */
async function karteSenden(client: SupabaseClient, ichId: string, chatId: string, personId: string, versuche: Kartenversuche) {
  const alt = await versuche.offen(chatId);
  let kennung = alt ?? versuche.neu();
  if (alt) {
    const { data, error } = await client.from('messages').select('id, deleted_at').eq('id', kennung).eq('sender_id', ichId).maybeSingle();
    if (error) throw error;
    // Samt Schlüsseln, wenn sie da ist: nachricht_mit_kuverts legt beides zusammen an (Schema 201).
    if (data && !data.deleted_at) { versuche.schonDa++; return versuche.fertig(chatId); }
    // Angekommen und inzwischen zurückgenommen: jetzt eine neue.
    if (data) kennung = versuche.neu();
  }
  await versuche.merken(chatId, kennung);
  await nachrichtSenden(client, ichId, chatId, '', { kontaktId: personId, kennung });
  await versuche.fertig(chatId);
}

export async function kontaktInGruppen(client: SupabaseClient, ichId: string, personId: string, chatIds: string[], versuche: Kartenversuche) {
  const gesendet: string[] = [];
  const fehlgeschlagen: { id: string; grund: string }[] = [];
  for (const id of chatIds) {
    try {
      await karteSenden(client, ichId, id, personId, versuche);
      gesendet.push(id);
    } catch (e: any) {
      console.error('Kontakt in Gruppe fehlgeschlagen:', e?.message ?? e);
      fehlgeschlagen.push({ id, grund: Teilen.grund(e) });
    }
  }
  return { gesendet, fehlgeschlagen };
}

/**
 * „Kontakt: Name“ mit dem Namen, den die Person sich selbst gibt. In der
 * Oberfläche steht der eigene Name für sie, und den darf niemand sonst lesen.
 */
async function kontaktText(client: SupabaseClient, personId: string): Promise<string> {
  const { data, error } = await client.from('profiles').select('name').eq('id', personId).single();
  if (error) throw error;
  return `Kontakt: ${(data as { name: string }).name}`;
}

/** Nummern zu Kontaktkarten, soweit freigegeben (Schema 191). */
export async function kartenNummern(client: SupabaseClient, ids: string[]): Promise<Record<string, string>> {
  const alle: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await client.rpc('kontaktkarten_nummern', { p_nachrichten: ids.slice(i, i + 200) });
    if (error) throw error;
    Object.assign(alle, data);
  }
  return alle;
}

/**
 * Einen Beitrag in ganze Communitys teilen — als Karte in ein Unterthema,
 * wo alle Mitglieder ihn sehen (Henrik, 26.09.2026; Schema 59).
 *
 * `kanaele` ordnet einer Community das gewählte Unterthema zu (29.09.2026).
 * Ohne Wahl sucht die Datenbank das erste heraus, nicht das Blatt: so zählt
 * die Reihenfolge, die jetzt gilt. Eine Wahl muss zur Community gehören,
 * sonst landete die Karte in einer fremden. Mitglied sein muss man; das prüft die Regel
 * „Beitrag nur als Mitglied teilen". Gleiche Rechnung in
 * web/server/sync-handlers.js (handleShareToCommunities).
 */
export async function teilenInCommunitys(
  client: SupabaseClient,
  ichId: string,
  beitragId: string,
  communityIds: string[],
  vorschau = 'Beitrag geteilt',
  kanaele: Record<string, string> = {}
): Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[] }> {
  const gesendet: string[] = [];
  const fehlgeschlagen: { id: string; grund: string }[] = [];
  for (const communityId of communityIds) {
    try {
      let abfrage = client.from('community_channels').select('id').eq('community_id', communityId);
      if (kanaele[communityId]) abfrage = abfrage.eq('id', kanaele[communityId]);
      const { data: kanal, error: fehlerKanal } = await abfrage
        .order('position', { ascending: true })
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (fehlerKanal) throw fehlerKanal;
      if (!kanal) {
        fehlgeschlagen.push({
          id: communityId,
          grund: kanaele[communityId] ? 'Dieses Unterthema gibt es nicht mehr' : 'Diese Community hat noch kein Unterthema',
        });
        continue;
      }
      const { error } = await client
        .from('community_channel_messages')
        .insert({ channel_id: (kanal as any).id, sender_id: ichId, text: vorschau, shared_post_id: beitragId });
      if (error) throw error;
      gesendet.push(communityId);
    } catch (e: any) {
      console.error('Teilen in Community', communityId, 'fehlgeschlagen:', e?.message ?? e);
      const text = String(e?.message ?? '');
      fehlgeschlagen.push({
        id: communityId,
        grund: /row-level security/i.test(text) ? 'Nur Mitglieder können hier teilen' : Teilen.grund(e),
      });
    }
  }
  return { gesendet, fehlgeschlagen };
}

/**
 * Ein Profil über den genauen Nutzernamen — Fremde im Teilen-Blatt.
 *
 * Absichtlich kein Teilwort und kein Name: Fremde soll nur finden, wer den
 * Nutzernamen kennt (Henrik, 21.09.2026). Gleiche Abfrage in
 * web/server/sync-handlers.js (handlePersonPerNutzername).
 */
export async function personPerNutzername(client: SupabaseClient, ichId: string, eingabe: string) {
  const handle = Teilen.nutzername(eingabe);
  if (!handle) return null;
  const { data, error } = await client
    .from('profiles')
    .select('id, name, handle, initials, color')
    .eq('handle', handle)
    .neq('id', ichId)
    .maybeSingle();
  if (error) throw error;
  return (data as { id: string; name: string; handle: string; initials: string; color: string } | null) ?? null;
}

/** Darf es zwischen den beiden einen Messenger-Chat geben? (Schema 57) */
export async function messengerErlaubt(client: SupabaseClient, ichId: string, zielId: string) {
  const { data, error } = await client.rpc('messenger_erlaubt', { ich: ichId, ziel: zielId });
  if (error) throw error;
  return data === true;
}

/**
 * Der Zweierchat mit dieser Person — der vorhandene, sonst ein neuer.
 *
 * Ohne die Suche nach dem vorhandenen entstünde bei jedem Teilen ein neuer
 * Chat, und der Verlauf zerfiele in lauter Einzelstücke.
 */
const chatMitLaeuft = new Map<string, Promise<string>>();

export function chatMit(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  bereich = 'messenger',
  /** Für einen Anruf: Entstünde dabei eine leere Anfrage, bricht die Datenbank ab (Schema 199). */
  fuerAnruf = false
): Promise<string> {
  /*
   * Codex-Prüfung 10.11.2026: zweimal schnell angetippt liefen zwei
   * Ermittlungen, beide fanden noch keinen Chat und legten je einen an —
   * zwei Chats für dasselbe Paar. Laufende Aufrufe je Paar und Bereich
   * werden zusammengeführt. Gleicher Schutz in web/server/sync-handlers.js.
   */
  const schluessel = `${ichId}|${zielId}|${bereich}|${fuerAnruf}`;
  const laufend = chatMitLaeuft.get(schluessel);
  if (laufend) return laufend;
  const lauf = chatMitErmitteln(client, ichId, zielId, bereich, fuerAnruf).finally(() => chatMitLaeuft.delete(schluessel));
  chatMitLaeuft.set(schluessel, lauf);
  return lauf;
}

async function chatMitErmitteln(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  bereich: string,
  fuerAnruf: boolean
): Promise<string> {
  /*
   * Fremde lernt man unter Communitys kennen (Feedback 21.09., Kasten 3).
   * Ein Teilen aus Videos an jemanden, der kein Kontakt ist, legte bis zum
   * 24.09.2026 einen Messenger-Chat an — und stand damit in einer fremden
   * Messenger-Liste. Schema 57 weist das jetzt ab; hier landet es gleich am
   * richtigen Ort. Gleiche Regel in web/server/sync-handlers.js (chatMit).
   */
  if (bereich === 'messenger' && !(await messengerErlaubt(client, ichId, zielId))) {
    bereich = 'community';
  }

  const { data: meine, error } = await client
    .from('chat_members')
    .select('chat_id, chats(id, is_group, bereich)')
    .eq('user_id', ichId);
  if (error) throw error;

  const zweier = (meine ?? []).filter((m: any) => {
    const c = Array.isArray(m.chats) ? m.chats[0] : m.chats;
    return c && !c.is_group && (c.bereich || 'messenger') === bereich;
  });

  if (zweier.length > 0) {
    const { data: andere, error: fehlerAndere } = await inTeilen(zweier.map((z: any) => z.chat_id), (teil) => client
      .from('chat_members')
      .select('chat_id, user_id')
      .in('chat_id', teil)
      .eq('user_id', zielId));
    // Sonst entstünde neben dem vorhandenen Chat ein zweiter.
    if (fehlerAndere) throw fehlerAndere;
    if (andere && andere.length > 0) return andere[0].chat_id;
  }

  /*
   * Vor dem Anlegen fragen, nicht danach.
   *
   * Die Regel aus Schema 22 wuerde das Eintragen des zweiten Mitglieds
   * ohnehin abweisen — aber erst, nachdem die Chatzeile schon steht. Uebrig
   * bliebe ein Chat ohne Gegenueber und eine Fehlermeldung aus der Datenbank.
   * Die Frage vorweg kostet einen Aufruf und spart beides.
   */
  if (!(await darfAngeschriebenWerden(client, zielId, ichId))) {
    throw new Error('Diese Person empfängt keine Nachrichten.');
  }

  const { data: person } = await client
    .from('profiles')
    .select('name')
    .eq('id', zielId)
    .maybeSingle();

  /*
   * Schema 126: Suchen und Anlegen in EINER Transaktion mit Schloss je Paar
   * und Bereich. Tippen zwei Geräte gleichzeitig, wartet der zweite Aufruf
   * und bekommt den Chat des ersten. Scheitert das Eintragen der Mitglieder,
   * verschwindet auch die Chatzeile. Gleicher Aufruf in
   * web/server/sync-handlers.js (chatMit).
   */
  const { data: chatId, error: fehlerNeu } = await client.rpc(fuerAnruf ? 'zweierchat_fuer_anruf' : 'zweierchat_anlegen', {
    p_ziel: zielId,
    p_bereich: bereich,
    p_name: person?.name || 'Chat',
  });
  if (fehlerNeu) {
    // Die Sätze aus Schema 199 sind für Menschen geschrieben.
    if (fuerAnruf && /^(Schreib zuerst|Warte, bis)/.test(fehlerNeu.message)) throw new VorAnnahmeFehler(fehlerNeu.message);
    throw fehlerNeu;
  }
  return chatId as string;
}

/* ======================================================================== *
 *  Der zweite Teil: was am 01.09.2026 noch fehlte
 *
 *  Oben stehen die Aktionen rund um Beiträge und Profile — die wurden zuerst
 *  nachgezogen, weil sie am sichtbarsten waren. Alles rund um Chats,
 *  Kontakte, Storys, Kommentare und Communitys blieb dabei liegen: die
 *  Website konnte es (web/server/sync-handlers.js), die App zeigte es nur an.
 *
 *  Ein archivierter Chat war nach dem Neustart wieder in der Liste, eine
 *  angelegte Gruppe war weg, eine Story-Antwort kam bei niemandem an. Auf der
 *  Website war von alldem nie etwas zu sehen — die beiden Fassungen zeigten
 *  denselben Lesestand und liefen beim Schreiben auseinander.
 *
 *  Jede Funktion hier hat ihr Gegenstück in sync-handlers.js und schreibt in
 *  dieselbe Tabelle mit denselben Spalten. Wer eine ändert, ändert beide.
 * ======================================================================== */

// ---------------------------------------------------------------- Chats --

/**
 * Was sich an einem Chat einstellen lässt — und wie die Spalte dazu heißt.
 *
 * Die Einstellung hängt an chat_members, also am einzelnen Mitglied. Sonst
 * würde Annas Archivieren auch Bobs Liste verändern. Dieselbe Zuordnung wie
 * in handleChatAction.
 */
const CHAT_SPALTEN: Record<string, string> = {
  archiv: 'is_archived',
  stumm: 'is_muted',
  gelesen: 'is_read',
  favorit: 'is_favorite',
  sperren: 'is_locked',
  mitteilungen: 'notifications_off',
};

export type ChatEinstellung = keyof typeof CHAT_SPALTEN;

/**
 * Eine Einstellung am Chat setzen — oder umschalten, wenn kein Wert kommt.
 *
 * Ohne ausdrücklichen Wert wird umgeschaltet: die Oberfläche weiß den alten
 * Zustand nicht sicher, wenn App und Website gleichzeitig offen sind. Gibt
 * zurück, wie die Einstellung danach steht.
 */
export async function chatEinstellung(
  client: SupabaseClient,
  ichId: string,
  chatId: string,
  was: ChatEinstellung,
  wert?: boolean
): Promise<boolean> {
  const spalte = CHAT_SPALTEN[was];
  if (!spalte) throw new Error(`Unbekannte Einstellung: ${was}`);

  let neu = wert;
  if (neu === undefined || neu === null) {
    const { data, error } = await client
      .from('chat_members')
      .select(spalte)
      .eq('chat_id', chatId)
      .eq('user_id', ichId)
      .maybeSingle();
    if (error) throw error;
    neu = !(data as Record<string, unknown> | null)?.[spalte];
  }

  const felder: Record<string, unknown> = { [spalte]: neu };
  // „Gelesen" ist nicht nur ein Häkchen: der Zeitpunkt entscheidet, welche
  // Nachrichten danach noch als ungelesen zählen.
  if (spalte === 'is_read' && neu) felder.last_read_at = new Date().toISOString();

  const { error } = await client
    .from('chat_members')
    .update(felder)
    .eq('chat_id', chatId)
    .eq('user_id', ichId);
  if (error) throw error;

  return neu;
}

/**
 * Einen Chat verlassen.
 *
 * Gelöscht wird die eigene Mitgliedschaft, nicht der Chat: er gehört auch der
 * anderen Person. Bleibt niemand übrig, kommt er weg.
 */
export async function chatVerlassen(client: SupabaseClient, ichId: string, chatId: string) {
  const { error } = await client
    .from('chat_members')
    .delete()
    .eq('chat_id', chatId)
    .eq('user_id', ichId);
  if (error) throw error;

  const { count } = await client
    .from('chat_members')
    .select('*', { count: 'exact', head: true })
    .eq('chat_id', chatId);

  /*
   * Nachsehen, ob wirklich etwas weg ist.
   *
   * Ein DELETE, das die Regeln der Datenbank nicht zulassen, wird nicht
   * abgewiesen: es loescht null Zeilen und meldet Erfolg. Fuer chat_members
   * gab es bis zum 01.09.2026 gar keine Regel zum Loeschen — die App meldete
   * "Chat geloescht", und beim naechsten Laden stand er wieder da. Behoben
   * in SUPABASE_SCHEMA_9_loeschen.sql; die Kontrolle bleibt, damit derselbe
   * stille Fehlschlag nicht ein zweites Mal unbemerkt bleibt.
   */
  const { count: meine } = await client
    .from('chat_members')
    .select('*', { count: 'exact', head: true })
    .eq('chat_id', chatId)
    .eq('user_id', ichId);
  if ((meine ?? 0) > 0) {
    throw new Error('Der Chat liess sich nicht verlassen — die Datenbank hat es abgelehnt');
  }

  if (!count) await client.from('chats').delete().eq('id', chatId);

  return true;
}

/**
 * Chat leeren: nur für mich (Schema 187). Der Server zieht einen Strich
 * (`geleert_bis`); Nachrichten werden nicht gelöscht, beim Gegenüber bleibt
 * alles stehen. `bis` leert nur bis dahin. Gibt den gültigen Strich zurück.
 */
export async function chatLeeren(client: SupabaseClient, chatId: string, bis?: number, stand?: Record<string, string | null>): Promise<number> {
  const p_bis = bis === undefined ? null : new Date(bis).toISOString();
  const { data, error } = stand
    ? await client.rpc('chat_leeren_geprueft', { p_chat: chatId, p_bis, p_stand: stand })
    : await client.rpc('chat_leeren', { p_chat: chatId, p_bis });
  if (error?.code === 'PT409') throw Object.assign(new Error('Im Chat hat sich seitdem etwas geändert. Erstelle die Datei noch einmal.'), { eigener: true, veraltet: true });
  if (error) throw error;
  return Date.parse(data as string);
}

/** Stummschalten mit Ende; das Ende rechnet der Server (Schema 187). */
export async function stummSetzen(client: SupabaseClient, art: 'chat' | 'community', id: string, dauer: StummDauer): Promise<{ stumm: boolean; bis: string | null }> {
  const { data, error } = await client.rpc('stumm_setzen', { p_art: art, p_id: id, p_dauer: dauer });
  if (error) throw error;
  return data as { stumm: boolean; bis: string | null };
}

export async function chatDatenschutzSetzen(client: SupabaseClient, chatId: string, an: boolean): Promise<boolean> {
  const { data, error } = await client.rpc('chat_datenschutz_setzen', { p_chat: chatId, p_an: an });
  if (error) throw error;
  return Boolean(data);
}

export interface Chatspeicher {
  nachrichten: number;
  /** Nachrichten bis zum gefragten Zeitpunkt (Vorjahre). */
  vorher: number;
  summen: Partial<Record<SpeicherArt, { bytes: number; anzahl: number }>>;
  dateien: { id: string; sender_id: string; created_at: string; art: SpeicherArt; bytes: number }[];
}
export type SpeicherArt = 'fotos' | 'videos' | 'dokumente' | 'sprache';

export async function chatSpeicher(client: SupabaseClient, chatId: string, vor: number): Promise<Chatspeicher> {
  const { data, error } = await client.rpc('chat_speicher', { p_chat: chatId, p_vor: new Date(vor).toISOString() });
  if (error) throw error;
  return data as Chatspeicher;
}

/** Nur bei mir löschen (Schema 187). Beim Gegenüber bleibt die Nachricht samt Datei. */
export async function nachrichtenVerbergen(client: SupabaseClient, ids: string[]): Promise<void> {
  const { error } = await client.rpc('nachrichten_verbergen', { p_ids: ids });
  if (error) throw error;
}

/** Entsperrcode (sonst Spenden-PIN) prüfen; der Server zählt die Versuche. Ohne Code sagt er nur, ob es einen gibt. */
export async function chatCodePruefen(client: SupabaseClient, code?: string): Promise<{ ok: boolean; grund?: string; meldung?: string }> {
  const { data, error } = await client.rpc('chat_code_pruefen', { p_code: code ?? null });
  if (error) throw error;
  return data as { ok: boolean; grund?: string; meldung?: string };
}

/**
 * Eine Gruppe anlegen und alle Mitglieder eintragen.
 *
 * Gibt die Kennung aus der Datenbank zurueck. Die App hat sich ihre bisher
 * selbst ausgedacht („c1756…") — unter der liess sich danach nichts in die
 * Gruppe schreiben, weil es sie nirgends gab.
 */
export async function gruppeAnlegen(
  client: SupabaseClient,
  ichId: string,
  name: string,
  mitglieder: string[] = [],
  bereich = 'messenger'
): Promise<string> {
  const { data, error } = await client
    .from('chats')
    .insert({ name, is_group: true, bereich, created_by: ichId })
    .select('id')
    .single();
  if (error) throw error;

  const alle = [...new Set([ichId, ...mitglieder])];
  const { error: fehlerM } = await client
    .from('chat_members')
    .insert(alle.map((id) => ({ chat_id: data.id, user_id: id })));
  if (fehlerM) {
    // Eine Gruppe ohne Mitglieder steht in keiner Liste und nimmt trotzdem
    // Nachrichten an. Lieber wieder wegräumen.
    await client.from('chats').delete().eq('id', data.id);
    throw fehlerM;
  }

  return data.id as string;
}

/** Was an einer Nachricht hängen kann — Bild, Ton, Standort, Kontakt. */
export interface Anhang {
  url?: string | null;
  typ?: string | null;
  standortId?: string | null;
  kontaktId?: string | null;
  /** Bezug: eine Antwort zeigt ihn an, ein Zitat nimmt den Text mit. */
  antwortAuf?: string | null;
  zitatVon?: string | null;
  /** Bei einer Datei: ohne Name und Groesse steht dort ein graues Kaestchen. */
  dateiName?: string | null;
  dateiGroesse?: number | null;
  /**
   * Die Story, auf die sich diese Nachricht bezieht — eine Antwort darauf
   * oder ein Herz. Der Chat zeigt dann die Vorschau der Story an der Blase
   * statt eines Satzes ohne Bezug. Siehe
   * SUPABASE_SCHEMA_41_story_im_chat.sql.
   *
   * Nur bei `messages`. Ein Unterthema einer Community hat die Spalte nicht —
   * dort wird `storyId` schlicht nicht gelesen.
   */
  storyId?: string | null;
  geteilterBeitragId?: string | null;
  /** Von wem die Nachricht ursprünglich stammt (`forwarded_from`). */
  weitergeleitetVon?: string | null;
  /** Feste Kennung der Nachricht, damit ein zweiter Versuch sie wiedererkennt. */
  kennung?: string;
}

/**
 * Eine Nachricht senden.
 *
 * Der ChatDetailScreen schrieb bisher selbst in `messages` — an zwei Stellen,
 * jede mit einer eigenen Spaltenliste. Hier steht es einmal, gleichlautend
 * mit handleSendMessage.
 *
 * Seit Schema 31 geht der Text durch `fuerChatVerschliessen`. In einem Chat
 * zu zweit, in dem beide Seiten ein Gerät angemeldet haben, steht danach in
 * `text` nichts mehr und in `chiffre` alles. In jedem anderen Fall — Gruppe,
 * Gegenüber ohne Gerät — bleibt es beim Klartext von vorher.
 *
 * Seit dem 16.10.2026 (AR-05) fällt es nicht mehr still auf Klartext, wenn
 * verschlüsselt werden MÜSSTE und es nicht geht (eigener Schlüssel nicht
 * lesbar, Schlüsselabfrage gescheitert, Gegenüber plötzlich ohne Gerät in
 * einem schon verschlüsselten Chat). Dann wirft `fuerChatVerschliessen`
 * einen `VerschluesselnFehler`, es wird nichts geschrieben, und der
 * Bildschirm zeigt dessen Satz. Gleiche Regel auf der Website
 * (web/public/krypto.js, gemeinsam/krypto.js `sendeweg`).
 */
export async function nachrichtSenden(
  client: SupabaseClient,
  ichId: string,
  chatId: string,
  text: string,
  anhang: Anhang = {},
  /** Gesetzt, wenn das Foto in `anhang.url` schon verschlossen hochgeladen ist (chatfotoSenden). */
  verschluss: Verschluss | null = null
): Promise<{ id: string; created_at: string }> {
  if (anhang.kontaktId) text = await kontaktText(client, anhang.kontaktId);
  const paket = await fuerChatVerschliessen(client, chatId, ichId, text, { antwortAuf: anhang.antwortAuf, zitatVon: anhang.zitatVon, kennung: anhang.kennung }, verschluss);
  // Seit dem Hochladen hat das Gegenüber ein Gerät angemeldet: kein offenes Foto an eine verschlüsselte Nachricht hängen.
  if (paket.kuverts.length && anhang.url && !verschluss) throw new VerschluesselnFehler();

  const zeile = {
      chat_id: chatId,
      sender_id: ichId,
      ...(anhang.kennung ? { id: anhang.kennung } : {}),
      ...paket.spalten,
      media_url: anhang.url || null,
      media_type: anhang.typ || null,
      place_id: anhang.standortId || null,
      contact_user_id: anhang.kontaktId || null,
      reply_to: anhang.antwortAuf || null,
      quote_of: anhang.zitatVon || null,
      file_name: anhang.dateiName || null,
      file_size: anhang.dateiGroesse || null,
      reply_to_story: anhang.storyId || null,
      shared_post_id: anhang.geteilterBeitragId || null,
      ...(anhang.weitergeleitetVon ? { forwarded_from: anhang.weitergeleitetVon } : {}),
  };
  /*
   * Mit Kuverts (einer je mitlesendem Gerät) in einem Schritt, Schema 201: Ohne sie
   * könnte niemand die Nachricht öffnen. Bis zum 27.12.2026 gingen sie danach hinaus;
   * scheiterte das, blieb vor der Annahme einer Anfrage die eine Nachricht verbraucht.
   */
  const { data, error } = paket.kuverts.length
    ? await client.rpc('nachricht_mit_kuverts', {
        p_nachricht: zeile,
        p_kuverts: paket.kuverts.map((k) => ({ schluessel_id: k.schluesselId, nonce: k.nonce, chiffre: k.chiffre })),
      })
    : await client.from('messages').insert(zeile).select('id, created_at').single();
  if (error) {
    const KryptoZeit = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');
    if (Number(paket.spalten.krypto) === 2 && KryptoZeit.sendezeitFehler(error)) throw new Error(KryptoZeit.MELDUNG_SENDEZEIT);
    throw error;
  }

  // Kasten 25.6: verschlüsselt sieht die Datenbank die @-Namen nicht.
  if (paket.kuverts.length) {
    await verschluesseltMarkieren(client, ichId, chatId, (data as any).id, text);
  }

  // Damit der Chat in der Liste nach oben rutscht. Klappt das nicht, ist die
  // Nachricht trotzdem angekommen — kein Grund, das Senden scheitern zu
  // lassen, aber auch keiner, es zu verschweigen.
  const { error: fehlerReihenfolge } = await client
    .from('chats')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', chatId);
  if (fehlerReihenfolge) {
    console.warn('Chat konnte nicht nach oben sortiert werden:', fehlerReihenfolge.message);
  }

  return data as { id: string; created_at: string };
}

/** Vor der Annahme (oder nach einer Ablehnung) geht das hier nicht raus; `message` ist der Satz dazu. */
export class VorAnnahmeFehler extends Error {
  constructor(satz: string) {
    super(satz);
    this.name = 'VorAnnahmeFehler';
  }
}

/**
 * Darf in alle diese Chats etwas hinein? Vor der Annahme geht genau eine
 * Textnachricht. Die Regel steht in der Datenbank (Schema 197); gefragt wird
 * vorher, damit nichts hochgeladen wird und kein Teil schon hinausging.
 */
async function vorAnnahmePruefen(client: SupabaseClient, ichId: string, chatIds: string[], was: 'text' | 'datei' | 'anruf') {
  const { data, error } = await client.from('chats').select('id, anfrage_zustand, anfrage_von').in('id', chatIds);
  if (error) throw error;
  for (const c of (data ?? []) as any[]) {
    if (c.anfrage_von !== ichId || !['wartet', 'abgelehnt'].includes(c.anfrage_zustand)) continue;
    if (c.anfrage_zustand === 'abgelehnt') throw new VorAnnahmeFehler('Deine Anfrage wurde abgelehnt');
    const { data: frei, error: fehler } = await client.rpc('anfrage_erlaubt', { ziel_chat: c.id, absender: ichId });
    if (fehler) throw fehler;
    if (!frei) throw new VorAnnahmeFehler('Warte, bis die Anfrage angenommen wurde');
    if (was === 'anruf') throw new VorAnnahmeFehler('Schreib zuerst eine Nachricht');
    if (was === 'datei') throw new VorAnnahmeFehler('Vor der Annahme geht nur eine Textnachricht');
  }
}

/**
 * Ein Foto senden — in einen Chat (`chatId`) oder ein Unterthema (`kanalId`).
 *
 * Reihenfolge (22.12.2026): erst entscheiden, ob und wie gesendet werden darf,
 * dann die Datei, dann die Nachricht. Der Text wird zuletzt verschlossen, weil
 * seine Sendezeit höchstens fünf Minuten alt sein darf (Schema 127) und das
 * Hochladen im Mobilfunk dauern kann. Scheitert die Nachricht, geht die Datei
 * wieder weg.
 */
export async function chatfotoSenden(
  client: SupabaseClient,
  ichId: string,
  ziel: { chatId?: string | null; kanalId?: string | null },
  uri: string,
  text = 'Foto',
  anhang: Pick<Anhang, 'antwortAuf' | 'zitatVon' | 'weitergeleitetVon' | 'kennung'> = {},
  /** Schon als JPEG vorbereitet (Weiterleiten an mehrere)? */
  vorbereitet = false,
  /** Ein Sticker geht denselben Weg wie ein Foto (Kasten 7). */
  typ: 'image' | 'sticker' = 'image'
): Promise<{ id: string; created_at: string; ohneBezug?: boolean }> {
  if (!ziel.kanalId && !ziel.chatId) throw new Error('Kein Chat für dieses Foto');
  if (ziel.chatId && !ziel.kanalId) await vorAnnahmePruefen(client, ichId, [ziel.chatId], 'datei');
  const verschluss = ziel.kanalId ? null : await fotoVerschluss(client, ziel.chatId!, ichId, anhang.kennung);
  const foto = vorbereitet ? uri : await fotoVorbereiten(uri);
  const url = await chatfotoHochladen(client, foto, verschluss);
  try {
    const gesendet = ziel.kanalId
      ? await kanalNachricht(client, ichId, ziel.kanalId, text, { url, typ }, anhang.antwortAuf ?? null)
      : await nachrichtSenden(client, ichId, ziel.chatId!, text, { ...anhang, url, typ }, verschluss);
    if (!/^https?:/.test(foto)) chatfotoMerken(gesendet.id, foto);
    return gesendet;
  } catch (e) {
    // Kam die Nachricht doch an (Antwort verloren), gibt die Datenbank die Datei nicht frei.
    await chatfotoLoeschen(client, url);
    throw e;
  }
}

/**
 * Ein Dokument senden (Messenger-Feedback Dezember 2026, Kasten 3) — dieselbe
 * Reihenfolge wie beim Foto: entscheiden, hochladen, Nachricht, sonst aufräumen.
 */
export async function dokumentSenden(
  client: SupabaseClient,
  ichId: string,
  ziel: { chatId?: string | null; kanalId?: string | null },
  datei: { uri: string; name: string; groesse?: number | null },
  text = datei.name,
  anhang: Pick<Anhang, 'antwortAuf' | 'zitatVon' | 'weitergeleitetVon' | 'kennung'> = {},
  /** 'gif': aus der Galerie, unverändert übertragen. Neu geschrieben stünde es still. */
  typ: 'file' | 'gif' = 'file'
): Promise<{ id: string; created_at: string; ohneBezug?: boolean }> {
  if (!ziel.kanalId && !ziel.chatId) throw new Error('Kein Chat für diese Datei');
  if (ziel.chatId && !ziel.kanalId) await vorAnnahmePruefen(client, ichId, [ziel.chatId], 'datei');
  dokumentGroessePruefen(datei.uri, datei.groesse);
  const verschluss = ziel.kanalId ? null : await fotoVerschluss(client, ziel.chatId!, ichId, anhang.kennung);
  const url = await dokumentHochladen(client, datei.uri, verschluss);
  const teil = { url, typ, dateiName: datei.name, dateiGroesse: datei.groesse ?? null };
  try {
    return ziel.kanalId
      ? await kanalNachricht(client, ichId, ziel.kanalId, text, teil, anhang.antwortAuf ?? null)
      : await nachrichtSenden(client, ichId, ziel.chatId!, text, { ...anhang, ...teil }, verschluss);
  } catch (e) {
    await chatfotoLoeschen(client, url);
    throw e;
  }
}

/**
 * Einen Anruf im Chat vermerken.
 *
 * Henrik 07.09.2026: „Anrufe sollen als Chatnachricht protokolliert werden
 * (wie WhatsApp)." Vorher ging der Anrufbildschirm auf und wieder zu, und
 * danach war nirgends mehr festzustellen, dass es ihn gab.
 *
 * Der Eintrag ist eine gewoehnliche Nachricht mit leerem Text und gesetztem
 * `anruf_art` (SUPABASE_SCHEMA_35_anrufe.sql) — deshalb steht er in der
 * richtigen Reihenfolge, zaehlt fuer die Vorschau in der Chatliste und
 * unterliegt denselben Leserechten wie jede andere Zeile.
 *
 * Verschluesselt wird er nicht: Er traegt keinen Text, und er soll auch dann
 * lesbar bleiben, wenn ein Geraet den Chatschluessel nicht hat. Was er verraet
 * — dass angerufen wurde —, weiss die Gegenseite ohnehin.
 *
 * Gleiche Regel in web/server/sync-handlers.js (handleAnrufNotieren).
 */
export async function anrufNotieren(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  art: 'audio' | 'video',
  sekunden: number,
  status: 'beendet' | 'verpasst' | 'abgelehnt' = 'beendet'
): Promise<boolean> {
  const chatId = await chatMit(client, ichId, zielId, 'messenger', true);
  await vorAnnahmePruefen(client, ichId, [chatId], 'anruf');

  const { error } = await client.from('messages').insert({
    chat_id: chatId,
    sender_id: ichId,
    text: '',
    anruf_art: art,
    anruf_status: status,
    anruf_dauer: status === 'beendet' ? Math.max(0, Math.round(sekunden)) : 0,
  });
  if (error) throw error;

  await client.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
  return true;
}

/**
 * Einen Anruf beim START im Chat vermerken — Kasten 5.2–5.4 (28.09.2026).
 *
 * Henrik: „Wenn ich eine Person oder eine Gruppe oder eine Community, egal
 * was, anrufe, soll das im Chat wie eine Nachricht angezeigt werden, dass
 * ich einen Anruf gestartet habe. Andersherum bei eingehenden Anrufen
 * genauso."
 *
 * Vorher entstand der Eintrag erst beim Auflegen, nur im Zweierchat, und
 * mit der Dauer aus einer simulierten Verbindung — „Videoanruf · 02:14"
 * fuer ein Gespraech, das nie stattfand. Jetzt:
 *
 *   - Zeitpunkt: beim Start, Zustand `gestartet`, Dauer 0 (Schema 89).
 *     Eine Uebertragung gibt es nicht (Kasten 5.1); erfunden wird nichts.
 *   - Ort: der Chat, aus dem angerufen wurde — Person, Gruppe, Community-
 *     Chat (alle `messages`) oder Unterthema (`community_channel_messages`,
 *     Spalten erst mit Schema 89).
 *   - Ohne Chat (Anruf aus dem Kontaktprofil): der Zweierchat im Messenger
 *     wie bisher (`chatMit`).
 *
 * Wer schreiben darf, entscheidet die Datenbank: es ist eine gewoehnliche
 * Zeile unter „Nachricht senden" bzw. „Im Kanal schreiben". Die Gegenseite
 * liest sie aus derselben Tabelle — deshalb steht der Eintrag bei beiden
 * gleich (5.4).
 *
 * Gleiche Regel in web/server/sync-handlers.js (handleAnrufStarten).
 */
export async function anrufStarten(
  client: SupabaseClient,
  ichId: string,
  ziel: { chatId?: string | null; kanalId?: string | null; zielId?: string | null },
  art: 'audio' | 'video'
): Promise<string> {
  const zeile = {
    sender_id: ichId,
    text: '',
    anruf_art: art,
    anruf_status: 'gestartet',
    anruf_dauer: 0,
  };

  if (ziel.kanalId) {
    const { data, error } = await client
      .from('community_channel_messages')
      .insert({ ...zeile, channel_id: ziel.kanalId })
      .select('id')
      .single();
    if (error) throw error;
    return (data as { id: string }).id;
  }

  const chatId = ziel.chatId || (ziel.zielId ? await chatMit(client, ichId, ziel.zielId, 'messenger', true) : null);
  if (!chatId) throw new Error('Kein Chat für diesen Anruf');
  // Ein Anruf schreibt eine Zeile in den Chat und verbrauchte sonst die eine freie Nachricht.
  await vorAnnahmePruefen(client, ichId, [chatId], 'anruf');

  const { data, error } = await client
    .from('messages')
    .insert({ ...zeile, chat_id: chatId })
    .select('id')
    .single();
  if (error) throw error;

  // Nach oben sortieren wie jede andere Nachricht.
  await client.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId);
  return (data as { id: string }).id;
}

/*
 * „Lesebestätigung aus“ steht sofort da, gespeichert wird im Hintergrund. So
 * lange fragt niemand die Datenbank: sie kennt noch das alte „an“. Bewusst kein
 * Warten auf das Speichern — ein verspäteter Aufruf bestätigte sonst
 * Nachrichten, die nie zu sehen waren, oder die eines anderen Kontos.
 */
const leseAusUnterwegs = new Set<string>();
let leseKonto = '';
export const leseKontoSetzen = (konto: string) => { leseKonto = konto; };
export const leseAusMerken = (konto: string, unterwegs: boolean) => {
  if (unterwegs) leseAusUnterwegs.add(konto);
  else leseAusUnterwegs.delete(konto);
};

/**
 * Alle fremden Nachrichten eines Chats als gelesen vermerken.
 *
 * Die Entscheidung trifft die Datenbank (Schema 40, `chat_gelesen`): sie prüft
 * die Mitgliedschaft und den Schalter „lesebestaetigung" des Lesers. Direkt
 * schreiben ginge ohnehin nicht — die Regel „Eigene Nachricht aendern" lässt
 * nur den Absender an `read_at`, und ein verbotenes UPDATE trifft still null
 * Zeilen. Gibt die Zahl der bestätigten Nachrichten zurück.
 */
export async function chatGelesen(client: SupabaseClient, chatId: string) {
  if (leseAusUnterwegs.has(leseKonto)) return 0;
  const { data, error } = await client.rpc('chat_gelesen', { p_chat: chatId });
  if (error) throw error;
  return Number(data) || 0;
}

// ------------------------------------------------------------- Kontakte --

/**
 * Jemanden als Kontakt aufnehmen — und den gemeinsamen Chat gleich mit.
 *
 * Bei einem privaten Profil bleibt es zunächst bei `pending`: die Anfrage
 * läuft. Bei einem öffentlichen ist man sofort verbunden — eine Freigabe,
 * die niemand geben muss, wäre nur eine Hürde ohne Zweck. Wie handleAddContact.
 */
export async function kontaktHinzufuegen(
  client: SupabaseClient,
  ichId: string,
  zielId: string,
  privat = false,
  nachricht = ''
): Promise<{ status: string; chatId: string }> {
  if (zielId === ichId) throw new Error('Sich selbst hinzufügen geht nicht');

  const { count } = await client
    .from('contacts')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', ichId)
    .eq('contact_id', zielId);
  if ((count ?? 0) > 0) throw new Error('Diese Person steht schon in deinen Kontakten');

  const status = privat ? 'pending' : 'friend';
  const { error } = await client
    .from('contacts')
    .insert({ user_id: ichId, contact_id: zielId, status });
  if (error && error.code !== '23505') throw error;

  const chatId = await chatMit(client, ichId, zielId);
  if (nachricht.trim()) {
    await nachrichtSenden(client, ichId, chatId, nachricht.trim());
  }

  return { status, chatId };
}

/**
 * Über eine Chat-Anfrage entscheiden — annehmen oder ablehnen.
 *
 * Hier stand bis zum 03.09.2026 `anfrageAnnehmen`, und die schrieb
 * `contacts.status = 'friend'` in die Zeile des ABSENDERS. Damit nahm der
 * Absender seine eigene Anfrage an. Der Knopf dazu hieß im Chat ehrlich
 * „Annahme simulieren" — nur stand er beim Falschen und wirkte echt.
 *
 * Jetzt geht es an den Chat, den beide sehen. Wer nicht entscheiden darf,
 * kommt am Auslöser in Schema 21 nicht vorbei; die Meldung von dort ist
 * verständlich genug, um sie durchzureichen.
 */
export async function anfrageEntscheiden(
  client: SupabaseClient,
  chatId: string,
  annehmen: boolean
) {
  const { error } = await client
    .from('chats')
    .update({ anfrage_zustand: annehmen ? 'angenommen' : 'abgelehnt' })
    .eq('id', chatId);
  if (error) throw error;

  /*
   * Wer im Messenger annimmt, hat die Person damit auch in den Kontakten —
   * unter Communitys nicht, dort braucht es die Messenger-Anfrage (Schema 57).
   * Gleiche Regel in web/server/sync-handlers.js (handleAcceptRequest).
   */
  const { data: derChat } = await client.from('chats').select('bereich').eq('id', chatId).maybeSingle();
  if (annehmen && (derChat?.bereich || 'messenger') === 'messenger') {
    const { data: ich } = await client.auth.getUser();
    const { data: andere } = await client
      .from('chat_members')
      .select('user_id')
      .eq('chat_id', chatId)
      .neq('user_id', ich.user?.id ?? '');
    const ziel = (andere || [])[0]?.user_id;
    if (ziel && ich.user) {
      await client
        .from('contacts')
        .upsert(
          { user_id: ich.user.id, contact_id: ziel, status: 'friend' },
          { onConflict: 'user_id,contact_id' }
        );
    }
  }
  return true;
}

/**
 * Aus einem Community-Chat fragen, ob man in den Messenger wechselt.
 *
 * Henrik, Feedback 21.09.: erst nach etwas Austausch unter Communitys. Die
 * Bedingungen stehen in der Datenbank (Schema 57, messenger_anfragen) — die
 * Meldung von dort ist für den Nutzer geschrieben und wird durchgereicht.
 * Gleiche Aufrufe in web/server/sync-handlers.js.
 */
export async function messengerAnfragen(client: SupabaseClient, chatId: string) {
  const { data, error } = await client.rpc('messenger_anfragen', { p_chat: chatId });
  if (error) throw error;
  return data as { ok: boolean; zustand: string };
}

/** Annehmen legt Kontakte und Messenger-Chat an; ablehnen lässt alles unter Communitys. */
export async function messengerAnfrageBeantworten(
  client: SupabaseClient,
  chatId: string,
  annehmen: boolean
) {
  const { data, error } = await client.rpc('messenger_anfrage_beantworten', {
    p_chat: chatId,
    p_annehmen: annehmen,
  });
  if (error) throw error;
  return data as { ok: boolean; zustand: string; messengerChat?: string };
}

// --------------------------------------------------------------- Storys --

/** Fehlt eine Spalte oder Tabelle, weil ein Schema noch nicht eingespielt ist? */
const schemaFehlt = (fehler: any): boolean =>
  Boolean(fehler) &&
  (['42703', 'PGRST204', '42P01', 'PGRST202', 'PGRST205'].includes(fehler.code) ||
    /does not exist|Could not find/i.test(String(fehler.message ?? '')));

/** Eine eigene Story anlegen. Gibt die Kennung aus der Datenbank zurueck. */
export async function storyAnlegen(
  client: SupabaseClient,
  ichId: string,
  felder: {
    mediaUrl?: string | null;
    mediaTyp?: string;
    text?: string;
    /*
     * Henrik am 07.09.2026: „beim Posten fragen ob uebergreifend teilen."
     * Die Antwort gilt fuer diese eine Story (Schema 36). Ohne Angabe:
     * nein — eine Story ist eine Messenger-Sache, und was nicht ausdruecklich
     * in einen oeffentlichen Bereich gehoert, gehoert nicht dorthin.
     */
    inVideos?: boolean;
    /**
     * Kasten 11.5: „Nur Videos" heisst in_messenger = false. Ohne Angabe
     * steht die Story im Messenger (so war es immer).
     */
    inMessenger?: boolean;
    /** Kasten 11.6: Text, Schrift, Farbe, Filter und Lage der Markierungen. */
    overlays?: any;
    /** Kasten 11.6: markierte Personen (Kennungen). */
    markiert?: string[];
    /** G15-5: eigene Angabe (nur ohne Ursprungsbeitrag). */
    kiGeneriert?: boolean;
    /**
     * G15-5 (Gegenprüfung R2/2): Ursprungsbeitrag. Die Datenbank leitet das
     * KI-Label daraus ab und zieht spätere Berichtigungen nach (Schema 171).
     */
    kiBeitrag?: string;
  } = {}
): Promise<string> {
  const inVideos = Boolean(felder.inVideos);
  // Mindestens ein Ziel — die Datenbank prueft dasselbe (stories_ziel_check).
  const inMessenger = felder.inMessenger === undefined ? true : Boolean(felder.inMessenger) || !inVideos;
  const overlays = felder.overlays ? StoryRegeln.overlaysPruefen(felder.overlays) : null;
  const zeile: Record<string, any> = {
    user_id: ichId,
    media_url: felder.mediaUrl || null,
    media_type: felder.mediaTyp === 'video' ? 'video' : 'image',
    caption: felder.text || '',
    in_videos: inVideos,
    in_messenger: inMessenger,
    overlays: overlays && StoryRegeln.hatOverlays(overlays) ? overlays : null,
  };
  if (felder.kiGeneriert) zeile.ki_generiert = true;
  if (felder.kiBeitrag) zeile.ki_beitrag = felder.kiBeitrag;

  let { data, error } = await client.from('stories').insert(zeile).select('id').single();
  if (error && schemaFehlt(error)) {
    // Vor dem Story-Schema (Kasten 11) gibt es in_messenger und overlays
    // noch nicht. Dann wenigstens die Story selbst — ohne Bearbeitung.
    console.warn('[aktionen] Story-Schema fehlt, lege Story ohne Ziel/Bearbeitung an:', error.message);
    const { in_messenger, overlays: _o, ...alt } = zeile;
    ({ data, error } = await client.from('stories').insert(alt).select('id').single());
  }
  if (error) throw error;
  const id = (data as any).id as string;

  const markiert = [...new Set((felder.markiert ?? []).filter((k) => k && k !== ichId))];
  // Markierungen legt die Datenbank mit der Story an (Schema 194), samt Namensschild oder ohne beides.
  // Hier nur, was dort noch fehlt: einzeln und ohne zu werfen, die Story steht schon.
  const { data: gesetzt } = markiert.length ? await client.from('story_tags').select('user_id').eq('story_id', id) : { data: [] };
  const da = new Set((gesetzt ?? []).map((t: any) => t.user_id));
  for (const user_id of markiert.filter((k) => !da.has(k))) {
    const { error: fTag } = await client.from('story_tags').insert({ story_id: id, user_id });
    if (fTag) console.warn('[aktionen] Markierung nicht gesetzt:', fTag.message);
  }
  return id;
}

/** Die eigene Markierung aus einer fremden Story nehmen, jederzeit (Schema 194). Das Namensschild geht mit. */
export async function storyAustragen(client: SupabaseClient, storyId: string): Promise<void> {
  const { error } = await client.rpc('story_austragen', { p_story: storyId });
  if (error) throw error;
}

/**
 * Text, Filter und Markierungen der eigenen Story ändern (Schema 194). Frist,
 * Rechte und Mitteilungen regelt die Datenbank; `stand` ist `bearbeitetAm`,
 * wie es geladen wurde.
 */
export async function storyBearbeiten(
  client: SupabaseClient,
  storyId: string,
  overlays: import('../../gemeinsam/story').StoryOverlays,
  stand?: string
): Promise<{ overlays: import('../../gemeinsam/story').StoryOverlays | null; bearbeitetAm?: string; abgelehnt: number }> {
  const { data, error } = await client.rpc('story_bearbeiten', {
    p_story: storyId,
    p_overlays: StoryRegeln.overlaysPruefen(overlays),
    p_stand: stand ?? null,
  });
  if (error) throw schemaFehlt(error) ? new Error('Bearbeiten geht gerade noch nicht.') : error;
  return { overlays: data.overlays, bearbeitetAm: data.bearbeitet_am ?? undefined, abgelehnt: data.abgelehnt };
}

/**
 * Wen darf ich in einer Story markieren? (Kasten 11.6)
 *
 * Die Liste kommt aus der Datenbank (`story_markierbar`), weil dort die
 * Einstellung „Wer darf mich markieren" der ANDEREN Person steht — die kann
 * die App nicht lesen. Dieselbe Funktion ruft die Website.
 */
export async function storyMarkierbar(
  client: SupabaseClient,
  suche = ''
): Promise<{ id: string; name: string; handle: string }[]> {
  const { data, error } = await client.rpc('story_markierbar', { suche: suche || null });
  if (error) throw error;
  return (data ?? []) as { id: string; name: string; handle: string }[];
}

/**
 * Einen Beitrag als eigene Story weitergeben — "Zu Story hinzufügen" im
 * Drei-Punkte-Menü (Henrik am 21.09.2026, Vorbild TikTok).
 *
 * Die Story zeigt dieselbe Datei wie der Beitrag; kopiert wird nur die
 * Adresse aus der Datenbank, nicht die unterschriebene aus der Anzeige —
 * die liefe nach einer Stunde ab. Sie steht auch unter Videos, weil sie
 * von dort kommt. Gleiche Regel in web/server/app.js (/api/beitraege/:id/story).
 */
export async function beitragInStory(client: SupabaseClient, ichId: string, beitragId: string) {
  const { data: beitrag, error } = await client
    .from('posts')
    .select('media_url, kind, description, ki_generiert')
    .eq('id', beitragId)
    .maybeSingle();
  if (error) throw error;
  if (!beitrag?.media_url) throw new Error('Dieser Beitrag hat kein Bild und kein Video');
  const video = beitrag.kind !== 'post' || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(beitrag.media_url);
  return storyAnlegen(client, ichId, {
    mediaUrl: beitrag.media_url,
    mediaTyp: video ? 'video' : 'image',
    inVideos: true,
    // G15-5 (R1/8, R2/2): die Story verweist auf den Beitrag; das KI-Label
    // leitet die Datenbank daraus ab und hält es aktuell.
    kiBeitrag: beitragId,
  });
}

/**
 * "Kein Interesse" — der Beitrag faellt aus dem eigenen Feed (Schema 55).
 * Doppelt tippen schadet nicht: die Zeile gibt es dann schon.
 */
export async function keinInteresse(client: SupabaseClient, ichId: string, beitragId: string) {
  const { error } = await client
    .from('kein_interesse')
    .upsert({ user_id: ichId, post_id: beitragId }, { onConflict: 'user_id,post_id', ignoreDuplicates: true });
  if (error) throw error;
  return true;
}

/**
 * Ein Herz an einer Story, mit dem gewünschten Zustand statt eines Umschalters.
 *
 * Was daraus wird, entscheidet die Datenbank (Schema 188): der Hinweis „XY
 * gefällt deine Story“ im Chat oder, ohne Messenger-Kontakt, die Mitteilung.
 * Zurücknehmen entfernt beides. Bis zum 24.12.2026 schickte dieses Gerät
 * stattdessen eine Nachricht „❤️“, bei jedem erneuten Liken noch eine.
 *
 * Gleiche Regel in web/server/sync-handlers.js (handleLikeStory).
 */
/** Habe ich diese Story geliked? Für Storys, die in keiner Leiste stehen. */
export async function storyGeliked(client: SupabaseClient, ichId: string, storyId: string): Promise<boolean> {
  const { data } = await client.from('story_likes').select('story_id').eq('user_id', ichId).eq('story_id', storyId).maybeSingle();
  return !!data;
}

export async function storyLike(client: SupabaseClient, ichId: string, storyId: string, an: boolean) {
  return umschalten(client, 'story_likes', { story_id: storyId, user_id: ichId }, an);
}

/**
 * Auf eine Story antworten.
 *
 * Die Antwort landet im normalen Chat mit dieser Person — im Betrachter sieht
 * es aus wie ein eigenes Eingabefeld, geschickt wird eine ganz gewöhnliche
 * Nachricht. In der App ging sie bisher nirgendwo hin.
 */
export async function storyAntwort(
  client: SupabaseClient,
  ichId: string,
  storyId: string,
  text: string
): Promise<string> {
  const { data: story, error } = await client
    .from('stories')
    .select('id, user_id')
    .eq('id', storyId)
    .maybeSingle();
  if (error) throw error;
  if (!story) throw new Error('Diese Story gibt es nicht mehr');

  const chatId = await chatMit(client, ichId, story.user_id as string);
  // Mit Bezug auf die Story. Ohne ihn stand im Chat ein Satz wie „schönes
  // Bild!", und niemand — auch der Schreiber nicht — wusste zwei Tage später
  // noch, worauf er sich bezog.
  await nachrichtSenden(client, ichId, chatId, text, { storyId });
  return chatId;
}

/** Eine eigene Story wieder loeschen. */
export async function storyLoeschen(client: SupabaseClient, ichId: string, id: string) {
  const { error } = await client.from('stories').delete().eq('id', id).eq('user_id', ichId);
  if (error) throw error;
  return true;
}

// ----------------------------------------------------------- Kommentare --

/**
 * Einen Kommentar schreiben.
 *
 * Gibt Kennung und Zeitpunkt aus der Datenbank zurueck — beides steht danach
 * unter dem Kommentar, und beides soll von dort kommen und nicht von der Uhr
 * des Geraets.
 */
export async function kommentarAnlegen(
  client: SupabaseClient,
  ichId: string,
  beitragId: string,
  text: string,
  /*
   * Nachtrag 4.3b (11.10.2026): Antwort auf einen Kommentar — `antwortAuf`
   * ist die Wurzel (comments.reply_to), `antwortAn` der angesprochene
   * Kommentar (antwort_an, bekommt die Mitteilung). Siehe
   * gemeinsam/kommentar.js (antwortZiel). Kennt die Datenbank die Spalten
   * noch nicht (Schema 92), geht der Kommentar ohne Faden raus und
   * `ohneFaden` sagt das dem Blatt. Gleiche Weiche in
   * web/server/sync-handlers.js (handleCreateComment).
   */
  bezug: { antwortAuf: string | null; antwortAn: string | null } | null = null
): Promise<{ id: string; created_at: string; ohneFaden?: boolean }> {
  const zeile: Record<string, unknown> = { post_id: beitragId, user_id: ichId, text };
  if (bezug?.antwortAuf) {
    zeile.reply_to = bezug.antwortAuf;
    zeile.antwort_an = bezug.antwortAn ?? bezug.antwortAuf;
  }
  const anlegen = () => client.from('comments').insert(zeile).select('id, created_at').single();
  let { data, error } = await anlegen();
  let ohneFaden = false;
  if (error && bezug?.antwortAuf && Kommentar.fehltSpalte(error)) {
    delete zeile.reply_to;
    delete zeile.antwort_an;
    ohneFaden = true;
    ({ data, error } = await anlegen());
  }
  if (error) throw error;
  return { ...(data as { id: string; created_at: string }), ...(ohneFaden ? { ohneFaden } : {}) };
}

/**
 * Einen Kommentar löschen: den eigenen oder einen fremden unter dem eigenen
 * Beitrag (OF Allein 1). Wer darf, entscheidet die Datenbank (Regeln auf
 * comments, Schema 19 und 182).
 */
export async function kommentarLoeschen(
  client: SupabaseClient,
  _ichId: string,
  kommentarId: string
) {
  const { data, error } = await client
    .from('comments')
    .delete()
    .eq('id', kommentarId)
    .select('id');
  if (error) throw error;
  // Abgelehntes DELETE trifft still null Zeilen — nicht als Erfolg melden.
  if (!data?.length) throw new Error('Der Kommentar wurde nicht gelöscht.');
  return true;
}

// ----------------------------------------------------------- Communitys --

/**
 * Ein neues Unterthema in einer Community.
 *
 * Den Kurznamen baut die App genauso wie die Website, damit derselbe Name
 * auf beiden Seiten denselben Kanal ergibt.
 */
export async function kanalAnlegen(
  client: SupabaseClient,
  _ichId: string,
  communityId: string,
  name: string,
  zusatz: { bio?: string; link?: string; privat?: boolean } = {}
): Promise<string> {
  const slug = 'ch-' + name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '');

  const { count } = await client
    .from('community_channels')
    .select('*', { count: 'exact', head: true })
    .eq('community_id', communityId)
    .ilike('name', name);
  if ((count ?? 0) > 0) throw new Error('Dieses Unterthema gibt es schon');

  // Ans Ende, nicht auf 0 — sonst entschied der Zufall, welches Unterthema
  // „das erste" ist. Gleiche Rechnung in web/server/sync-handlers.js.
  const { data: letztes } = await client
    .from('community_channels')
    .select('position')
    .eq('community_id', communityId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  const zeile: Record<string, unknown> = {
    community_id: communityId,
    slug,
    name,
    position: letztes ? ((letztes as any).position ?? 0) + 1 : 0,
  };
  // Kasten 28/10.2 (Schema 99): Biografie, Link, privat. Ohne 99 nicht
  // stillschweigend weglassen, wenn es privat sein soll — ein privates
  // Unterthema, das öffentlich angelegt wird, wäre schlimmer als keins.
  const mitZusatz = { ...zeile, bio: zusatz.bio ?? '', link: zusatz.link ?? '', privat: !!zusatz.privat };
  const brauchtZusatz = !!(zusatz.bio || zusatz.link || zusatz.privat);
  let { data, error } = await client.from('community_channels').insert(mitZusatz).select('id').single();
  if (error && Erstellen.fehltSchema(error)) {
    if (brauchtZusatz) throw new Error(Erstellen.FEHLT_SCHEMA);
    ({ data, error } = await client.from('community_channels').insert(zeile).select('id').single());
  }
  if (error) throw error;
  return (data as any).id as string;
}

/**
 * Den Einladungscode einer Community oder eines Unterthemas speichern
 * (Kästen 28/10.2 und 16, Schema 99). Der Code stand schon auf der
 * Erstellen-Seite; gültig wird er hier. Gegenstück: sync-handlers.js
 * (handleEinladungSpeichern).
 */
export async function einladungSpeichern(
  client: SupabaseClient,
  ichId: string,
  code: string,
  communityId: string,
  kanalId: string | null = null
): Promise<void> {
  if (!Erstellen.istCode(code)) throw new Error('Der Einladungscode ist ungültig');
  const { error } = await client
    .from('einladungen')
    .insert({ code, community_id: communityId, channel_id: kanalId, erstellt_von: ichId });
  if (error) {
    if (Erstellen.fehltSchema(error)) throw new Error(Erstellen.FEHLT_SCHEMA);
    throw error;
  }
}

/** Wohin eine Einladung führt. Trägt nichts ein (einladung_ansehen, Schema 193). */
export interface EinladungVorschau {
  communityId: string;
  kanalId: string | null;
  name: string;
  unterthema: string | null;
  privat: boolean;
  mitglieder: number;
  mitglied: boolean;
}

export async function einladungAnsehen(client: SupabaseClient, code: string): Promise<EinladungVorschau> {
  const { data, error } = await client.rpc('einladung_ansehen', { p_code: code });
  if (error) throw new Error(error.message);
  return {
    communityId: data.community_id, kanalId: data.channel_id ?? null, name: data.name, unterthema: data.unterthema ?? null,
    privat: data.privat === true, mitglieder: Number(data.mitglieder ?? 0), mitglied: data.mitglied === true,
  };
}

/**
 * Eine Einladung annehmen (Link oder QR-Code). Gibt Community und ggf.
 * Unterthema zurück. Die Datenbank entscheidet (einladung_annehmen).
 */
export async function einladungAnnehmen(
  client: SupabaseClient,
  code: string,
  /** Anmeldung des gefragten Kontos (lib/kontoToken.ts). */
  token: string
): Promise<{ communityId: string; kanalId: string | null }> {
  const { data, error } = await client.rpc('einladung_annehmen', { p_code: code }).setHeader('Authorization', `Bearer ${token}`);
  if (error) {
    if (Erstellen.fehltSchema(error)) throw new Error(Erstellen.FEHLT_SCHEMA);
    throw error;
  }
  const z = (data ?? {}) as any;
  return { communityId: z.community_id, kanalId: z.channel_id ?? null };
}

/**
 * Eine Nachricht in einem Community-Kanal — mit oder ohne Anhang.
 *
 * Kanaele haben eine eigene Tabelle. Der ChatDetailScreen las von dort
 * (ladeKanalNachrichten), schrieb aber nach `messages` — was man in einem
 * Unterthema schrieb, war beim naechsten Oeffnen spurlos weg.
 *
 * Der ANHANG kam am 04.09.2026 dazu, und mit ihm faellt eine zweite Luecke
 * weg: Foto, Gif, Sticker, Datei, Standort und Kontakt gingen im Kanal
 * ausnahmslos ueber `nachrichtSenden()` nach `messages`. Dort verlangt die
 * Regel „Nachricht senden" eine Mitgliedschaft im Chat mit dieser Kennung —
 * eine Kanal-Kennung ist keine, und die Datenbank wies den Datensatz mit
 * 42501 ab. Auf dem Bildschirm stand „Der Anhang ging nicht raus", und im
 * Kanal blieb es leer. Die Spalten dafuer stehen seit
 * SUPABASE_SCHEMA_25_kanal_anhang.sql.
 */
export async function kanalNachricht(
  client: SupabaseClient,
  ichId: string,
  kanalId: string,
  text: string,
  anhang: Anhang = {},
  /*
   * Kasten 4.2 (Feedback 28.09.): die Nachricht, auf die geantwortet wird
   * (`reply_to`, Schema XX). Ist das Schema noch nicht eingespielt, geht die
   * Nachricht ohne Bezug raus und `ohneBezug` sagt das dem Bildschirm.
   * Gleiche Weiche in web/server/sync-handlers.js (handleSendChannelMessage).
   */
  antwortAuf: string | null = null
): Promise<{ id: string; created_at: string; ohneBezug?: boolean }> {
  if (anhang.kontaktId) text = await kontaktText(client, anhang.kontaktId);
  const zeile: Record<string, unknown> = {
    channel_id: kanalId,
    sender_id: ichId,
    text,
    media_url: anhang.url || null,
    media_type: anhang.typ || null,
    place_id: anhang.standortId || null,
    contact_user_id: anhang.kontaktId || null,
    file_name: anhang.dateiName || null,
    file_size: anhang.dateiGroesse || null,
  };
  if (antwortAuf) zeile.reply_to = antwortAuf;
  let { data, error } = await client
    .from('community_channel_messages')
    .insert(zeile)
    .select('id, created_at')
    .single();
  let ohneBezug = false;
  if (error && antwortAuf && Chatblase.fehltSpalte(error, 'reply_to')) {
    delete zeile.reply_to;
    ohneBezug = true;
    ({ data, error } = await client
      .from('community_channel_messages')
      .insert(zeile)
      .select('id, created_at')
      .single());
  }
  if (error) throw error;
  return { ...(data as { id: string; created_at: string }), ...(ohneBezug ? { ohneBezug } : {}) };
}

// ---------------------------------------------------------------- Profil --

/**
 * Ein Highlight oder eine Playlist anlegen.
 *
 * Beides sind Textlisten in der eigenen Profilzeile. Sie lagen in der App nur
 * im Arbeitsspeicher — nach dem Neustart waren sie weg, obwohl die Website
 * sie längst speicherte. Gibt die vollständige Liste danach zurueck.
 */
export async function profilListe(
  client: SupabaseClient,
  ichId: string,
  spalte: 'highlights' | 'playlists',
  name: string
): Promise<string[]> {
  if (!['highlights', 'playlists'].includes(spalte)) throw new Error('Unbekannte Sammlung');

  const { data, error } = await client
    .from('profiles')
    .select(spalte)
    .eq('id', ichId)
    .maybeSingle();
  if (error) throw error;

  const bestand: string[] = ((data as Record<string, unknown> | null)?.[spalte] as string[]) || [];
  if (bestand.includes(name)) {
    throw new Error(
      spalte === 'highlights' ? 'Dieses Highlight gibt es schon' : 'Diese Playlist gibt es schon'
    );
  }

  const neu = [...bestand, name];
  const { error: fehlerSchreiben } = await client
    .from('profiles')
    .update({ [spalte]: neu })
    .eq('id', ichId);
  if (fehlerSchreiben) throw fehlerSchreiben;

  return neu;
}

/**
 * Gegenstueck zu profilListe: einen Namen aus der Textliste nehmen.
 *
 * Solange `profiles.highlights` / `.playlists` noch gelesen werden, muss der
 * Name beim Loeschen an beiden Stellen verschwinden — sonst steht der Kreis
 * beim naechsten Start wieder da, nur ohne id und ohne Inhalt.
 */
export async function profilListeOhne(
  client: SupabaseClient,
  ichId: string,
  spalte: 'highlights' | 'playlists',
  name: string
): Promise<string[]> {
  if (!['highlights', 'playlists'].includes(spalte)) throw new Error('Unbekannte Sammlung');

  const { data, error } = await client
    .from('profiles')
    .select(spalte)
    .eq('id', ichId)
    .maybeSingle();
  if (error) throw error;

  const bestand: string[] = ((data as Record<string, unknown> | null)?.[spalte] as string[]) || [];
  const rest = bestand.filter((n) => n !== name);
  if (rest.length === bestand.length) return bestand;

  const { error: fehlerSchreiben } = await client
    .from('profiles')
    .update({ [spalte]: rest })
    .eq('id', ichId);
  if (fehlerSchreiben) throw fehlerSchreiben;

  return rest;
}

/** Das Spendenziel setzen — oder mit `null` wieder abräumen. */
export async function spendeSetzen(
  client: SupabaseClient,
  ichId: string,
  spende: Record<string, unknown> | null
) {
  const { error } = await client
    .from('profiles')
    .update({ spende: spende ? JSON.stringify(spende) : null })
    .eq('id', ichId);
  if (error) throw error;
  return true;
}

/**
 * Der Stand eines Spendenziels: Summe und Zahl der Spender seit `seit`
 * (Kasten 12.3). Null heisst „für dich nicht sichtbar“; geht die Abfrage schief, wirft es.
 *
 * Erst ueber `spendenstand()` aus SUPABASE_SCHEMA_71_spendenziel.sql — die
 * einzige Stelle, an der ein Besucher eine Summe erfahren darf, denn
 * `donations` ist nur fuer Sender und Empfaenger lesbar.
 * Gegenstueck: GET /api/spendenstand/:userId in web/server/app.js.
 */
export async function spendenstand(
  client: SupabaseClient,
  empfaengerId: string,
  seit: string | null
): Promise<{ summe_cent: number; spender: number } | null> {
  const { data, error } = await client.rpc('spendenstand', {
    p_empfaenger: empfaengerId,
    p_seit: seit,
  });
  // Kein eigenes Nachrechnen: Den Zeitraum kennt nur die Datenbank (Schema 199).
  if (error) throw error;
  const z = (Array.isArray(data) ? data[0] : data) as any;
  if (!z) return null; // Ziel für dieses Konto nicht sichtbar (Schema 184)
  return { summe_cent: Number(z.summe_cent ?? 0), spender: Number(z.spender ?? 0) };
}

/**
 * Das Profilbild setzen oder entfernen (Kasten 12.5).
 *
 * `url` ist die bestaendige Form aus `ladeHoch(…, 'avatars', …)` — nie die
 * unterschriebene, die nach vier Stunden ablaeuft. Gegenstueck:
 * POST /api/eigene/profilbild in web/server/app.js.
 */
export async function profilbildSetzen(
  client: SupabaseClient,
  ichId: string,
  url: string | null
): Promise<void> {
  // Eigener Host + Ordner avatars, kein ?/# — gleiche Regel wie
  // POST /api/eigene/profilbild und der CHECK aus Schema 118.
  if (url && !eigeneMedienadresse(url, 'avatars')) {
    throw new Error('Dieses Bild kommt nicht aus dem eigenen Upload');
  }
  const { data, error } = await client
    .from('profiles')
    .update({ avatar_url: url })
    .eq('id', ichId)
    .select('id');
  if (error) {
    if (error.code === '42703' || error.code === 'PGRST204' || error.code === '42501') {
      throw new Error('Profilbilder gehen erst, wenn das Datenbank-Update eingespielt ist');
    }
    throw error;
  }
  if (!data?.length) throw new Error('Das Profilbild ließ sich nicht speichern');
}

/**
 * Kasten 28/7.8 (Schema 94): mein eigenes Bild für einen Messenger-Kontakt
 * setzen (`url`) oder entfernen (null = zurück zum Profilbild). Nur ich sehe
 * es (RLS: nur Eigentümer). Hochgeladen wird vorher über die vorhandene
 * Medienstelle (lib/profilbild.ts → supabaseStorage.ladeHoch, Ordner
 * avatars). Gleicher Weg auf der Website: POST /api/kontaktbild.
 */
export async function kontaktBildSetzen(
  client: SupabaseClient,
  ichId: string,
  kontaktId: string,
  url: string | null
): Promise<void> {
  const fehltSchema = (e: any) =>
    ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(String(e?.code ?? '')) ||
    /kontakt_bilder/.test(String(e?.message ?? '')) && /does not exist|schema cache/i.test(String(e?.message ?? ''));
  if (url === null) {
    const { error } = await client.from('kontakt_bilder').delete().eq('owner_id', ichId).eq('kontakt_id', kontaktId);
    if (error) throw new Error(fehltSchema(error) ? Kontaktbild.FEHLT_SCHEMA : error.message);
    // Ein abgelehntes DELETE meldet unter RLS Erfolg mit null Zeilen —
    // nachsehen, ob die Zeile wirklich weg ist.
    const { data: rest, error: nachFehler } = await client
      .from('kontakt_bilder')
      .select('kontakt_id')
      .eq('owner_id', ichId)
      .eq('kontakt_id', kontaktId);
    // Eine fehlgeschlagene Kontrolle ist kein Erfolg (wie POST /api/kontaktbild, Paket 8).
    if (nachFehler || rest?.length) throw new Error(Kontaktbild.NICHT_GESPEICHERT);
    return;
  }
  if (!Kontaktbild.adresseGueltig(url)) throw new Error(Kontaktbild.NICHT_GESPEICHERT);
  const { data, error } = await client
    .from('kontakt_bilder')
    .upsert({ owner_id: ichId, kontakt_id: kontaktId, media_url: url }, { onConflict: 'owner_id,kontakt_id' })
    .select('kontakt_id');
  if (error) {
    if (fehltSchema(error)) throw new Error(Kontaktbild.FEHLT_SCHEMA);
    if (error.code === '42501') throw new Error('Ein eigenes Foto geht nur für Messenger-Kontakte');
    throw error;
  }
  if (!data?.length) throw new Error(Kontaktbild.NICHT_GESPEICHERT);
}

/** Livestream an oder aus. */
export async function livestreamSetzen(
  client: SupabaseClient,
  ichId: string,
  live: string | null
) {
  const { error } = await client.from('profiles').update({ live: live || null }).eq('id', ichId);
  if (error) throw error;
  return Boolean(live);
}

/**
 * „Beenden“ getippt: Sendung sofort zu, noch vor der Wahl über die Aufzeichnung
 * (Schema 198). true: steht in der Datenbank. false: noch einmal versuchen.
 */
export async function streamBeenden(client: SupabaseClient, postId: string): Promise<boolean> {
  const { error } = await client.rpc('stream_beenden', { p_post: postId });
  // 42501: Den Livestream gibt es nicht mehr, er ist also schon zu.
  if (!error || error.code === '42501') return true;
  console.warn('Livestream beenden:', error.message);
  return false;
}

/**
 * Einen Livestream beenden: aus dem Profil nehmen und mit dem Stream-Beitrag
 * tun, was der Host gewaehlt hat.
 *
 * Henrik am 28.09.2026: "Erst wenn das Live Video beendet wurde, gibt's die
 * Möglichkeit, dass der Administrator des Live Videos das als normales
 * Querformat Video veröffentlicht oder es automatisch veröffentlicht wird."
 * Veroeffentlichen macht aus demselben Beitrag ein Standard-Video — Likes und
 * Kommentare bleiben dran. Nicht veroeffentlichen loescht ihn; Spenden
 * ueberleben das (donations.post_id ist ON DELETE SET NULL).
 *
 * Gegenstueck: handleStreamEnde in web/server/sync-handlers.js.
 */
export async function liveBeenden(
  client: SupabaseClient,
  ichId: string,
  postId: string,
  ende: { veroeffentlichen: boolean; sekunden: number }
) {
  await livestreamSetzen(client, ichId, null);
  if (!ende.veroeffentlichen) {
    const { data, error } = await client.from('posts').delete().eq('id', postId).eq('user_id', ichId).select('id');
    if (error) throw error;
    // Ein abgelehntes Loeschen meldet keinen Fehler, nur null Zeilen.
    if (!data?.length) throw new Error('Die Aufzeichnung liess sich nicht löschen');
    return false;
  }
  const s = Math.max(1, Math.round(ende.sekunden));
  const { data, error } = await client
    .from('posts')
    .update({
      format: 'standard',
      title: 'Livestream-Aufzeichnung',
      description: '',
      duration: `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
    })
    .eq('id', postId)
    .eq('user_id', ichId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Die Aufzeichnung liess sich nicht veröffentlichen');
  return true;
}

// ===========================================================================
//  Was das Handbuch verlangt — nachgetragen am 01.09.2026
//
//  Der Abgleich mit `All-Media Handbuch.pdf` ergab ein gutes Dutzend
//  beschriebener, nie gebauter Funktionen. Die Gegenstücke auf der Website
//  stehen in web/server/sync-handlers.js unter derselben Überschrift.
// ===========================================================================

// ------------------------------------------------------------- Insights --
//
//  Zur Begriffsklärung, weil sie im Code schon einmal schiefging: ein
//  *Insight* ist ein Foto oder Video, das an ausgewählte Personen geht — das
//  Snapchat-Äquivalent. Die *Insight Time* zählt die Tage in Folge, an denen
//  sich beide Seiten gegenseitig einen geschickt haben. Die *Insights* im
//  Einstellungsmenü sind etwas völlig anderes: Statistik zum eigenen Profil.

export interface NeuerInsight {
  mediaUrl: string;
  mediaTyp?: 'image' | 'video';
  filter?: string;
  /** Anzeigedauer in Sekunden; 0 heißt unbegrenzt ansehen. */
  dauer?: number;
  /** Nach dem ersten Öffnen verschwunden. */
  einmal?: boolean;
  /** Selbstlöschend: nach so vielen Stunden ist die Aufnahme ganz weg. */
  loeschtNachStunden?: number;
  /** Bei sich selbst behalten. */
  gespeichert?: boolean;
}

/**
 * Einen Insight an mehrere Personen schicken und die Ketten fortschreiben.
 *
 * Die Kette rechnet die Datenbank aus (`insight_streak_fortschreiben`), nicht
 * die App. Sonst stünde die Regel „Tage in Folge, an denen beide gesendet
 * haben" zweimal da — hier und in der Website — und liefe beim ersten
 * Zahlendreher auseinander.
 */
export async function insightSenden(
  client: SupabaseClient,
  ichId: string,
  empfaenger: string[],
  felder: NeuerInsight
): Promise<{ id: string; streaks: Record<string, number> }> {
  if (!empfaenger.length) throw new Error('Ohne Empfänger geht kein Insight raus');

  const ablauf = felder.loeschtNachStunden
    ? new Date(Date.now() + felder.loeschtNachStunden * 3600_000).toISOString()
    : null;

  const { data, error } = await client
    .from('insights')
    .insert({
      sender_id: ichId,
      media_url: felder.mediaUrl,
      media_type: felder.mediaTyp || 'image',
      filter: felder.filter || '',
      dauer: felder.dauer ?? 0,
      einmal: felder.einmal ?? true,
      ablauf_at: ablauf,
      gespeichert: felder.gespeichert ?? false,
    })
    .select('id')
    .single();
  if (error) throw error;

  const id = (data as { id: string }).id;

  const { error: fehlerEmpfaenger } = await client
    .from('insight_recipients')
    .insert(empfaenger.map((user_id) => ({ insight_id: id, user_id })));
  if (fehlerEmpfaenger) throw fehlerEmpfaenger;

  // Für jeden Empfänger die Kette fortschreiben. Schlägt eine fehl, ist der
  // Insight trotzdem angekommen — die Zahl daneben ist dann nur eine Weile
  // veraltet. Das Senden daran scheitern zu lassen wäre die schlechtere Wahl.
  const streaks: Record<string, number> = {};
  for (const partner of empfaenger) {
    const { data: tage, error: fehlerStreak } = await client.rpc(
      'insight_streak_fortschreiben',
      { partner }
    );
    if (fehlerStreak) {
      console.warn('Insight Time nicht fortgeschrieben:', fehlerStreak.message);
      continue;
    }
    streaks[partner] = (tage as number) ?? 0;
  }

  return { id, streaks };
}

/**
 * Einen empfangenen Insight als gesehen vermerken.
 *
 * Bei Einmalansicht ist er danach vorbei — deshalb wird der Zeitpunkt
 * gesetzt und nicht nur ein Schalter umgelegt: so lässt sich später sagen,
 * wann er verbraucht wurde, ohne die Zeile zu löschen.
 */
export async function insightGesehen(
  client: SupabaseClient,
  ichId: string,
  insightId: string
) {
  const { error } = await client
    .from('insight_recipients')
    .update({ gesehen_at: new Date().toISOString() })
    .eq('insight_id', insightId)
    .eq('user_id', ichId)
    .is('gesehen_at', null);
  if (error) throw error;
  return true;
}

/** Einen eigenen Insight behalten oder das Behalten zurücknehmen. */
export async function insightSpeichern(
  client: SupabaseClient,
  ichId: string,
  insightId: string,
  behalten: boolean
) {
  const { error } = await client
    .from('insights')
    .update({ gespeichert: behalten })
    .eq('id', insightId)
    .eq('sender_id', ichId);
  if (error) throw error;
  return behalten;
}

/**
 * Einen Insight noch einmal schicken — an dieselben oder an andere.
 *
 * Das Handbuch nennt das „Insights wiederholen". Es wird bewusst ein neuer
 * Insight angelegt und nicht die Empfängerliste des alten erweitert: sonst
 * bekäme jemand eine Aufnahme, deren Einmalansicht ein anderer schon
 * verbraucht hat.
 */
export async function insightWiederholen(
  client: SupabaseClient,
  ichId: string,
  insightId: string,
  empfaenger: string[]
) {
  const { data, error } = await client
    .from('insights')
    .select('media_url, media_type, filter, dauer, einmal')
    .eq('id', insightId)
    .eq('sender_id', ichId)
    .single();
  if (error) throw error;

  const alt = data as {
    media_url: string;
    media_type: 'image' | 'video';
    filter: string;
    dauer: number;
    einmal: boolean;
  };

  return insightSenden(client, ichId, empfaenger, {
    mediaUrl: alt.media_url,
    mediaTyp: alt.media_type,
    filter: alt.filter,
    dauer: alt.dauer,
    einmal: alt.einmal,
  });
}

/** Jemanden in die feste Empfängerliste aufnehmen — oder wieder heraus. */
export function insightZiel(client: SupabaseClient, ichId: string, zielId: string) {
  return umschalten(client, 'insight_targets', { user_id: ichId, target_id: zielId });
}

// ------------------------------------------------ Nachrichten-Werkzeuge --

/**
 * Eine eigene Nachricht ändern.
 *
 * `edited_at` wird mitgesetzt, damit in der Blase „bearbeitet" stehen kann.
 * Eine stille Änderung wäre schlimmer als gar keine: das Gegenüber erinnert
 * sich an einen anderen Text und findet ihn nicht wieder.
 */
export async function nachrichtBearbeiten(
  client: SupabaseClient,
  ichId: string,
  nachrichtId: string,
  text: string,
  /** Nur ändern, wenn die Nachricht noch auf diesem Stand ist (null = nie bearbeitet). */
  stand?: { bearbeitetAm: string | null }
) {
  /*
   * Eine verschlüsselte Nachricht wird neu verschlossen, nicht überschrieben.
   * Der naheliegende Weg — einfach `text` setzen — hätte den geänderten Text
   * im Klartext neben die alte Chiffre gelegt. Die Datenbank weist das seit
   * Schema 31 zurück (`messages_krypto_stimmig`), und das ist gut so: sonst
   * wäre ausgerechnet die bearbeitete Fassung die lesbare.
   *
   * Kasten 27 (06.10.2026): bis hierher wurde mit einem NEUEN
   * Sitzungsschlüssel verschlossen und die Kuverts „ausgetauscht". Das
   * Löschen der alten traf still null Zeilen (auf message_keys gibt es keine
   * Löschregel), das Einfügen der neuen scheiterte am Primärschlüssel — da
   * war die neue Chiffre aber schon gespeichert, und die Nachricht war für
   * alle unlesbar. Jetzt bleibt der Sitzungsschlüssel, nur der Inhalt wird
   * neu verschlossen; die Kuverts passen weiter (fuerBearbeitenUmschliessen).
   */
  const { data: alt } = await client
    .from('messages')
    .select('chat_id, krypto')
    .eq('id', nachrichtId)
    .maybeSingle();

  let felder: Record<string, unknown>;
  if (alt && Number((alt as any).krypto) > 0) {
    const neu = await fuerBearbeitenUmschliessen(client, ichId, nachrichtId, text);
    if (!neu) throw new Error('Diese Nachricht lässt sich auf diesem Gerät nicht bearbeiten');
    felder = { ...neu, edited_at: new Date().toISOString() };
  } else {
    if (!alt) throw new Error('Nachricht nicht ladbar');
    const pruefung = await fuerChatVerschliessen(client, (alt as any).chat_id, ichId, text);
    if (pruefung.spalten.krypto) throw new Error('Diese alte Klartextnachricht kann hier nicht mehr bearbeitet werden. Bitte sende den Text als neue verschlüsselte Nachricht.');
    felder = { ...pruefung.spalten, edited_at: new Date().toISOString() };
  }

  let auftrag = client.from('messages').update(felder).eq('id', nachrichtId).eq('sender_id', ichId);
  if (stand) auftrag = stand.bearbeitetAm ? auftrag.eq('edited_at', stand.bearbeitetAm) : auftrag.is('edited_at', null);
  const { data: getroffen, error } = await auftrag.select('id, edited_at');
  if (error) throw error;
  if (stand && !getroffen?.length) {
    throw Object.assign(new Error('Das Ereignis wurde inzwischen geändert. Bitte öffne es noch einmal.'), { code: '55000' });
  }
  // Ein verbotenes UPDATE trifft still null Zeilen — dann ist nichts passiert.
  if (!getroffen || !getroffen.length) throw new Error('Die Nachricht wurde nicht geändert');
  // Kasten 25.6: neu Markierte melden, Entfernte nimmt die Datenbank zurück.
  if (alt && Number((alt as any).krypto) > 0) {
    await verschluesseltMarkieren(client, ichId, (alt as any).chat_id, nachrichtId, text);
  }
  /** Der neue Stand, wie ihn die Datenbank schreibt. */
  return String((getroffen[0] as any).edited_at);
}

/**
 * Kasten 25.6 — Markieren in einem verschlüsselten Zweierchat.
 *
 * Der Text liegt als Chiffre in der Datenbank (Schema 31); ihr Auslöser kann
 * die @-Namen nicht lesen. Deshalb meldet der Absender selbst, wen er meint:
 * nur Mitglieder dieses Chats (im Zweierchat der Partner), die Datenbank
 * prüft es in `markierungen_melden` noch einmal. Auch eine leere Liste wird
 * gemeldet — beim Bearbeiten nimmt sie entfernte Markierungen zurück.
 * Scheitert das Melden, steht die Nachricht trotzdem; es fehlt nur die
 * Markierung.
 */
async function verschluesseltMarkieren(
  client: SupabaseClient,
  ichId: string,
  chatId: string,
  nachrichtId: string,
  text: string
) {
  try {
    const ids = await markierteIds(client, ichId, chatId, text);
    await markierungenMelden(client, nachrichtId, ids);
  } catch (e: any) {
    console.warn('[aktionen] Markierung im verschlüsselten Chat nicht gemeldet:', e?.message ?? e);
  }
}

/** Wen der Text in diesem Chat mit @ meint. */
export async function markierteIds(client: SupabaseClient, ichId: string, chatId: string, text: string): Promise<string[]> {
  if (!MarkierungRegel.handles(text).length) return [];
  const { data } = await client.from('chat_members').select('user_id, profiles!user_id(handle)').eq('chat_id', chatId);
  const mitglieder = ((data ?? []) as any[]).map((z) => ({ id: z.user_id, handle: z.profiles?.handle ?? '' }));
  return MarkierungRegel.markierteMitglieder(text, mitglieder, ichId);
}

/**
 * Eine eigene Nachricht zurücknehmen.
 *
 * Die Zeile bleibt stehen und bekommt nur `deleted_at`. Würde sie gelöscht,
 * verlören Antworten und Zitate ihren Bezug und stünden ohne Anlass da.
 */
export async function nachrichtZuruecknehmen(
  client: SupabaseClient,
  ichId: string,
  nachrichtId: string
) {
  // Die Datei gehört mit weg, nicht nur der Verweis darauf (22.12.2026).
  const { data: vorher } = await client
    .from('messages')
    .select('media_url')
    .eq('id', nachrichtId)
    .eq('sender_id', ichId)
    .maybeSingle();
  const { error } = await client
    .from('messages')
    .update({
      deleted_at: new Date().toISOString(),
      text: '',
      // Die Chiffre muss mit weg, nicht nur der Text. Bliebe sie stehen,
      // wäre die zurückgenommene Nachricht die einzige, die noch da ist —
      // und `messages_krypto_stimmig` ließe die Änderung ohnehin nicht zu.
      krypto: 0,
      chiffre: null,
      krypto_nonce: null,
      absender_schluessel: null,
      // Anhang mit weg (Codex-Fund F9, 31.10.2026): Sonst blieb die Datei über
      // die Zeile für alle im Chat abrufbar, und ein gesperrtes Konto konnte
      // eine Foto-/Dateinachricht gar nicht zurücknehmen (nicht_gesperrt_aendern
      // in Schema 102 verlangt den leeren Zustand). Gleich in
      // web/server/sync-handlers.js (handleNachrichtZuruecknehmen).
      media_url: null,
      media_type: null,
      file_name: null,
      file_size: null,
    })
    .eq('id', nachrichtId)
    .eq('sender_id', ichId);
  if (error) throw error;
  // Bleibt sie liegen (Netz, gemeldet, weitergeleitet), kommt trotzdem niemand mehr
  // heran: lesbar ist sie nur über eine Nachricht. „Speicher verwalten“ bietet sie an.
  if ((vorher as any)?.media_url) await chatfotoLoeschen(client, (vorher as any).media_url);
  return true;
}

export interface Weitergeleitet {
  gesendet: string[];
  abgelehnt: { chatId: string; grund: string }[];
}

/**
 * Weiterleiten, das nicht überall ankam: je Ziel dieselbe Nachrichtenkennung, wenn man es gleich
 * noch einmal versucht. So steht die Nachricht nirgends doppelt, auch wenn nur die Antwort verloren
 * ging. Nach zehn Minuten oder sobald alles ankam, ist es wieder ein neues Weiterleiten.
 */
interface WeiterZiel { kennung: string; versucht: boolean; da: boolean }
const weiterVersuche = new Map<string, { zeit: number; ziele: Map<string, WeiterZiel> }>();
const WEITER_GILT_MS = 10 * 60_000;

/** Ein Ziel nach dem anderen. Lehnt eines ab, geht es beim nächsten weiter; das Ergebnis nennt jedes. */
async function jeZiel(chatIds: string[], ziele: Map<string, WeiterZiel>, senden: (chatId: string, kennung: string) => Promise<unknown>): Promise<Weitergeleitet> {
  const ergebnis: Weitergeleitet = { gesendet: [], abgelehnt: [] };
  for (const chatId of chatIds) {
    const ziel = ziele.get(chatId)!;
    try {
      ziel.versucht = true;
      // 23505: Genau diese Nachricht steht schon da (doppelt getippt).
      await senden(chatId, ziel.kennung).catch((e: any) => { if (e?.code !== '23505') throw e; });
      ziel.da = true;
      ergebnis.gesendet.push(chatId);
    } catch (e: any) {
      console.error('Weiterleiten fehlgeschlagen:', e?.message ?? e);
      ergebnis.abgelehnt.push({ chatId, grund: e?.message || 'Das Weiterleiten hat nicht geklappt' });
    }
  }
  return ergebnis;
}

/**
 * Eine Nachricht in andere Chats weiterleiten.
 *
 * `forwarded_from` merkt sich, von wem sie ursprünglich stammt — ohne das
 * sähe eine weitergeleitete Nachricht aus wie eine selbst geschriebene.
 *
 * `kanal`: Die Vorlage steht in einem Community-Unterthema. Dort gibt es weder
 * Verschlüsselung noch Datenschutzmodus (OF Allein 21).
 *
 * Vor dem ersten Schreiben werden alle Ziele geprüft; passt eines nicht, geht nichts
 * hinaus. Lehnt danach ein Ziel ab, bekommen die übrigen die Nachricht trotzdem, und
 * das Ergebnis nennt je Ziel, wo und warum es nicht ging.
 */
export async function nachrichtWeiterleiten(
  client: SupabaseClient,
  ichId: string,
  nachrichtId: string,
  chatIds: string[],
  kanal = false
): Promise<Weitergeleitet> {
  const schluessel = `${ichId}|${nachrichtId}`;
  let versuch = weiterVersuche.get(schluessel);
  if (!versuch || Date.now() - versuch.zeit > WEITER_GILT_MS) weiterVersuche.set(schluessel, versuch = { zeit: Date.now(), ziele: new Map() });
  const { ziele } = versuch;
  for (const c of chatIds) if (!ziele.has(c)) ziele.set(c, { kennung: neueKennung(), versucht: false, da: false });
  // Beim vorigen Versuch ohne Antwort geblieben: Steht sie schon da?
  const unklar = chatIds.filter((c) => ziele.get(c)!.versucht && !ziele.get(c)!.da);
  if (unklar.length) {
    const { data, error } = await client.from('messages').select('id').in('id', unklar.map((c) => ziele.get(c)!.kennung));
    if (error) throw error;
    for (const c of unklar) if (data?.some((m: any) => m.id === ziele.get(c)!.kennung)) ziele.get(c)!.da = true;
  }
  const schonDa = chatIds.filter((c) => ziele.get(c)!.da);
  const offen = chatIds.filter((c) => !ziele.get(c)!.da);
  const neu = offen.length || !chatIds.length ? await weiterleitenAn(client, ichId, nachrichtId, offen, kanal, ziele) : { gesendet: [], abgelehnt: [] };
  if (!neu.abgelehnt.length) weiterVersuche.delete(schluessel);
  return { gesendet: [...schonDa, ...neu.gesendet], abgelehnt: neu.abgelehnt };
}

async function weiterleitenAn(
  client: SupabaseClient,
  ichId: string,
  nachrichtId: string,
  chatIds: string[],
  kanal: boolean,
  ziele: Map<string, WeiterZiel>
): Promise<Weitergeleitet> {
  const runde = dokumentRunde(); // vor dem ersten Warten: Ein Kontowechsel bricht das Weiterleiten eines Dokuments ab.
  if (!chatIds.length) throw new Error('Kein Ziel gewählt');

  const { data, error } = await client
    .from(kanal ? 'community_channel_messages' : 'messages')
    .select(
      'id, reply_to, created_at, text, media_url, media_type, file_name, file_size, sender_id, contact_user_id, place_id, shared_post_id' +
      (kanal ? '' : ', chat_id, quote_of, krypto_gesendet_am, krypto, chiffre, krypto_nonce, absender_schluessel')
    )
    .eq('id', nachrichtId)
    .single();
  if (error) throw error;

  const alt = data as any;
  if (!alt.text && !(Number(alt.krypto) > 0) && !alt.media_url && !alt.media_type && !alt.contact_user_id && !alt.place_id && !alt.shared_post_id) {
    throw new Error('Diese Nachricht lässt sich nicht weiterleiten');
  }

  await vorAnnahmePruefen(client, ichId, chatIds, alt.media_url || alt.media_type ? 'datei' : 'text');

  // Frisch gefragt, nicht aus der Liste: Das Gegenüber kann es eben eingeschaltet haben.
  // Ein GIF aus der Suche hat keine eigene Datei, gehört aber genauso dazu.
  if (!kanal && (alt.media_url || alt.media_type === 'gif')) {
    const { data: herkunft, error: fehlerHerkunft } = await client.from('chats').select('datenschutz').eq('id', alt.chat_id).single();
    if (fehlerHerkunft) throw fehlerHerkunft;
    if ((herkunft as any).datenschutz) throw new Error(DATENSCHUTZ_WEITERLEITEN);
  }

  /*
   * Eine verschlüsselte Nachricht steht mit leerem `text` da. Ohne diesen
   * Schritt wäre das Weitergeleitete eine leere Blase gewesen — der Fehler,
   * den man beim Einbau einer Verschlüsselung genau an solchen Nebenwegen
   * macht. Sie wird deshalb erst geöffnet und dann für jedes Ziel neu
   * verschlossen.
   *
   * Neu verschlossen, nicht mitgenommen: die Kuverts des Ursprungschats sind
   * für dessen Geräte bestimmt und passen im Zielchat auf niemanden.
   */
  let text = (alt.text as string | null) ?? '';
  let mediaSitzung: string | null = null;
  if (Number(alt.krypto) > 0) {
    const meiner = await meinSchluessel(client, ichId);
    const [geoeffnet] = await aufschliessen(client, [{ ...alt }], meiner);
    text = geoeffnet.text;
    mediaSitzung = geoeffnet._mediaSitzung ?? null;
    if (text === NICHT_LESBAR) {
      throw new Error('Diese Nachricht lässt sich auf diesem Gerät nicht weiterleiten');
    }
  }

  /*
   * Ein Foto geht als eigene Datei in jedes Ziel (22.12.2026). Die Adresse zu
   * übernehmen reicht nicht: Verschlossene Fotos öffnet nur der Schlüssel ihrer
   * Nachricht, und ein offenes Foto aus einer Gruppe gehört in einem
   * Zweierchat verschlossen. Zuerst alle Ziele prüfen, wie unten beim Text.
   */
  if ((alt.media_type === 'image' || alt.media_type === 'sticker') && alt.media_url) {
    const adresse = await signiereMedien(client, alt.media_url as string);
    if (!adresse) throw new Error('Dieses Foto ist nicht mehr verfügbar');
    if (KryptoRegeln.istVerschlosseneDatei(alt.media_url) && !mediaSitzung) {
      throw new Error('Dieses Foto lässt sich auf diesem Gerät nicht weiterleiten');
    }
    for (const chatId of chatIds) await fotoVerschluss(client, chatId, ichId);
    const quelle = mediaSitzung ? await chatfotoOeffnen(alt.id, adresse, mediaSitzung) : adresse;
    return jeZiel(chatIds, ziele, (chatId, kennung) =>
      chatfotoSenden(client, ichId, { chatId }, quelle, text, { weitergeleitetVon: alt.sender_id, kennung }, true, alt.media_type));
  }

  // Dokumente ebenso: eigene Datei je Ziel, dort verschlossen oder offen.
  if (alt.media_type === 'file' || (alt.media_type === 'gif' && alt.media_url)) {
    if (!alt.media_url) throw new Error(DOKUMENT_NIE_UEBERTRAGEN);
    const adresse = await signiereMedien(client, alt.media_url as string);
    if (!adresse) throw new Error('Diese Datei ist nicht mehr verfügbar');
    for (const chatId of chatIds) await fotoVerschluss(client, chatId, ichId);
    const offen = await dokumentOeffnen(alt.id, adresse, mediaSitzung, alt.file_name, false, runde);
    const datei = { uri: offen.uri, name: (alt.file_name as string) || offen.name, groesse: Number(alt.file_size) || null };
    return jeZiel(chatIds, ziele, (chatId, kennung) =>
      dokumentSenden(client, ichId, { chatId }, datei, text, { weitergeleitetVon: alt.sender_id, kennung }, alt.media_type));
  }

  /*
   * Ein Ziel nach dem anderen statt eines gemeinsamen Inserts: jeder Chat
   * hat seine eigenen Geräte und bekommt damit eine eigene Chiffre. Ein
   * Insert über alle Ziele könnte nur eine einzige tragen.
   *
   * Alle Ziele vor dem ersten Schreiben prüfen und verschließen. Scheitert
   * ein Ziel an fehlenden Schlüsseln oder Mitgliedern, bleibt auch bei den
   * vorherigen Zielen alles aus.
   */
  // Ein Beitrag, den ich nicht mehr sehen darf, geht nicht als Karte mit; der Text bleibt wie bisher.
  if (alt.shared_post_id) {
    const { data: beitrag, error: fehlerBeitrag } = await client.from('posts').select('id').eq('id', alt.shared_post_id).maybeSingle();
    if (fehlerBeitrag) throw fehlerBeitrag;
    if (!beitrag) alt.shared_post_id = null;
  }
  // Ältere Karten tragen im Text noch den eigenen Namen für die Person.
  if (alt.contact_user_id) text = await kontaktText(client, alt.contact_user_id);
  const plan = new Map<string, Awaited<ReturnType<typeof fuerChatVerschliessen>>>();
  for (const chat_id of chatIds) plan.set(chat_id, await fuerChatVerschliessen(client, chat_id, ichId, text, { kennung: ziele.get(chat_id)!.kennung }));

  const ergebnis = await jeZiel(chatIds, ziele, async (chat_id, kennung) => {
    const paket = plan.get(chat_id)!;
    const zeile = {
      id: kennung,
      chat_id,
      sender_id: ichId,
      ...paket.spalten,
      media_url: alt.media_url,
      media_type: alt.media_type,
      file_name: alt.file_name,
      file_size: alt.file_size,
      contact_user_id: alt.contact_user_id,
      place_id: alt.place_id,
      shared_post_id: alt.shared_post_id,
      forwarded_from: alt.sender_id,
    };
    // Mit Kuverts in einem Schritt wie nachrichtSenden(): Eine Nachricht ohne Kuverts könnte niemand öffnen.
    const { error: fehler } = paket.kuverts.length
      ? await client.rpc('nachricht_mit_kuverts', {
          p_nachricht: zeile,
          p_kuverts: paket.kuverts.map((k) => ({ schluessel_id: k.schluesselId, nonce: k.nonce, chiffre: k.chiffre })),
        })
      : await client.from('messages').insert(zeile);
    if (fehler) throw fehler;
  });

  // Damit die Chats in der Liste nach oben rutschen.
  if (ergebnis.gesendet.length) await client
    .from('chats')
    .update({ updated_at: new Date().toISOString() })
    .in('id', ergebnis.gesendet);

  return ergebnis;
}

/**
 * Eine Reaktion setzen, wechseln oder wegnehmen.
 *
 * Eine Person hat je Nachricht genau eine Reaktion — daher der
 * Primärschlüssel ohne Emoji. Wer dasselbe Emoji noch einmal antippt, nimmt
 * es weg; ein anderes ersetzt das alte.
 */
export async function nachrichtReaktion(
  client: SupabaseClient,
  ichId: string,
  nachrichtId: string,
  emoji: string,
  /** Unterthemen haben eigene Nachrichten und darum eigene Reaktionen (Schema 200). */
  kanal = false
): Promise<string | null> {
  const tabelle = kanal ? 'kanalnachricht_reaktionen' : 'message_reactions';
  const { data, error } = await client
    .from(tabelle)
    .select('emoji')
    .eq('message_id', nachrichtId)
    .eq('user_id', ichId)
    .maybeSingle();
  if (error) throw error;

  const bisher = (data as { emoji: string } | null)?.emoji ?? null;

  if (bisher === emoji) {
    const { error: fehler } = await client
      .from(tabelle)
      .delete()
      .eq('message_id', nachrichtId)
      .eq('user_id', ichId);
    if (fehler) throw fehler;
    return null;
  }

  if (kanal && bisher) {
    // Kein Upsert: Er schriebe auch die Schlüsselspalten, und die sind im Unterthema fest.
    const { data: getroffen, error: fehler } = await client
      .from(tabelle)
      .update({ emoji })
      .eq('message_id', nachrichtId)
      .eq('user_id', ichId)
      .select('emoji');
    if (fehler) throw fehler;
    if (!getroffen?.length) throw new Error('Die Reaktion wurde nicht geändert');
    return emoji;
  }

  const zeile = { message_id: nachrichtId, user_id: ichId, emoji };
  const { error: fehler } = await (kanal ? client.from(tabelle).insert(zeile) : client.from(tabelle).upsert(zeile));
  if (fehler) throw fehler;
  return emoji;
}

/** Eine eigene Nachricht im Unterthema ändern (Schema 200). Gibt den neuen Stand zurück. */
export const kanalNachrichtAendern = (client: SupabaseClient, ichId: string, nachrichtId: string, text: string) =>
  karte<string>(client, 'kanal_nachricht_aendern', { p_konto: ichId, p_nachricht: nachrichtId, p_text: text });

/** Eine eigene Nachricht im Unterthema für alle zurücknehmen (Schema 200), samt Datei. Eine fremde löscht nur der Ersteller der Community; das prüft die Datenbank. */
export async function kanalNachrichtZuruecknehmen(client: SupabaseClient, ichId: string, nachrichtId: string, fremde = false) {
  const adresse = await karte<string | null>(client, 'kanal_nachricht_zuruecknehmen', { p_konto: ichId, p_nachricht: nachrichtId });
  // Die Datei ist schon vorgemerkt: Scheitert das Löschen hier, holt der Server es nach.
  // Eine fremde Datei darf nur der Server löschen.
  if (fremde || (adresse && !(await chatfotoLoeschen(client, adresse)))) medienAufraeumen().catch(() => {});
  return true;
}

// -------------------------------------------------------------- Umfragen --

export interface NeueUmfrage {
  frage: string;
  antworten: string[];
  mehrfach?: boolean;
  /** Läuft nach so vielen Stunden aus; leer heißt ohne Ende. */
  endetNachStunden?: number;
}

/** Eine Umfrage an einen Beitrag, eine Story oder einen Kanal hängen. */
export async function umfrageAnlegen(
  client: SupabaseClient,
  ichId: string,
  traeger: { art: 'post' | 'story' | 'channel'; id: string },
  felder: NeueUmfrage
): Promise<string> {
  const antworten = felder.antworten.map((t) => t.trim()).filter(Boolean);
  if (!felder.frage.trim()) throw new Error('Die Frage fehlt');
  if (antworten.length < 2) throw new Error('Eine Umfrage braucht mindestens zwei Antworten');

  const { data, error } = await client
    .from('polls')
    .insert({
      user_id: ichId,
      traeger_art: traeger.art,
      traeger_id: traeger.id,
      frage: felder.frage.trim(),
      mehrfach: felder.mehrfach ?? false,
      ende_at: felder.endetNachStunden
        ? new Date(Date.now() + felder.endetNachStunden * 3600_000).toISOString()
        : null,
    })
    .select('id')
    .single();
  if (error) throw error;

  const id = (data as { id: string }).id;

  const { error: fehler } = await client
    .from('poll_options')
    .insert(antworten.map((text, position) => ({ poll_id: id, text, position })));
  if (fehler) throw fehler;

  return id;
}

/**
 * Abstimmen.
 *
 * Bei einfacher Wahl ersetzt die neue Stimme die alte — sonst könnte jemand
 * für zwei Antworten gleichzeitig stimmen und die Summe wäre größer als die
 * Zahl der Teilnehmer.
 */
export async function umfrageStimmen(
  client: SupabaseClient,
  ichId: string,
  pollId: string,
  optionId: string
) {
  const { data, error } = await client
    .from('polls')
    .select('mehrfach, ende_at')
    .eq('id', pollId)
    .single();
  if (error) throw error;

  const umfrage = data as { mehrfach: boolean; ende_at: string | null };
  if (umfrage.ende_at && new Date(umfrage.ende_at) < new Date()) {
    throw new Error('Diese Umfrage ist beendet');
  }

  if (!umfrage.mehrfach) {
    const { error: fehlerAlt } = await client
      .from('poll_votes')
      .delete()
      .eq('poll_id', pollId)
      .eq('user_id', ichId)
      .neq('option_id', optionId);
    if (fehlerAlt) throw fehlerAlt;
  }

  return umschalten(client, 'poll_votes', {
    poll_id: pollId,
    option_id: optionId,
    user_id: ichId,
  });
}

// --------------------------------------------------- Sichtbarkeit (4x) --

export type SichtbarkeitBereich =
  | 'standort'
  | 'story'
  | 'repost'
  | 'onlinestatus'
  | 'nutzerstatus'
  | 'ptt'
  | 'likes'
  | 'download'
  /*
   * Zwei Bereiche, die bis zum 03.09.2026 fehlten — und es sind die beiden,
   * wegen derer man so eine Einstellung ueberhaupt aufmacht. Ohne sie blieb
   * einem nur, das ganze Profil privat zu stellen.
   */
  | 'kommentare'
  | 'markierung'
  | 'dm'
  // E16-6 (6.2, Schema 148): Profilbild und Info je Bereich.
  | 'profilbild_messenger'
  | 'info_messenger'
  | 'profilbild_profil'
  | 'info_profil';

/*
 * Seit Kasten 19 (01.10.2026, Schema 76) mit „nur_follower“ — erlaubt nur bei
 * den Likes. Typ und Liste stehen in gemeinsam/sichtbarkeit.js.
 */
export type SichtbarkeitStufe = import('../../gemeinsam/sichtbarkeit').SichtbarkeitStufe;

/**
 * Eine Sichtbarkeitsstufe setzen.
 *
 * Vier Stufen, nicht drei. Bis zum 01.09.2026 stand in App und Website
 * überall „Alle / Meine Kontakte / Niemand" — die beiden mittleren Stufen
 * des Handbuchs fehlten, und mit ihnen die Ausnahmelisten. „Alle bis auf
 * meinen Chef" ließ sich schlicht nicht ausdrücken.
 */
export async function sichtbarkeitSetzen(
  client: SupabaseClient,
  ichId: string,
  bereich: SichtbarkeitBereich,
  stufe: SichtbarkeitStufe
) {
  const { error } = await client
    .from('visibility_settings')
    .upsert(
      { user_id: ichId, bereich, stufe, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,bereich' }
    );
  if (error) throw error;

  // Ohne Ausnahme ist „bis auf" sinnlos, aber die Liste bleibt trotzdem
  // stehen: wer von „Alle bis auf" auf „Alle" und wieder zurück schaltet,
  // will seine mühsam zusammengesuchten Namen wiederfinden.
  return stufe;
}

/**
 * „Story auch in Videos teilen" — der Zusatz zur Stufe „Alle".
 *
 * Das Handbuch führt ihn nicht als eigene Einstellung, sondern als Anhängsel
 * der Story-Sichtbarkeit: „… Jeder -> Story auch in Videos teilen". Er
 * entscheidet, ob die eigene Story zusätzlich im Videos-Bereich der Leute
 * erscheint, die einem folgen — Kontakte sehen sie ohnehin.
 *
 * Der Wert steht auf `profiles` und nicht in `user_settings`, weil fremde
 * Geräte ihn lesen müssen (Schema 30). Dass er nur bei Stufe „Alle" gilt,
 * setzt die Datenbank durch; hier wird es nicht noch einmal geprüft, sonst
 * stünde dieselbe Regel an drei Stellen.
 */
export async function storyInVideosSetzen(
  client: SupabaseClient,
  ichId: string,
  an: boolean
) {
  const { error } = await client
    .from('profiles')
    .update({ story_in_videos: an })
    .eq('id', ichId);
  if (error) throw error;
  return an;
}

/**
 * Jemanden auf eine Ausnahmeliste setzen — oder herunternehmen.
 * E16-6 (6.10, Schema 148): `liste` ist 'erlaubt' („Niemand bis auf“) oder
 * 'gesperrt' („Alle bis auf“); die beiden Listen sind getrennt.
 */
export function sichtbarkeitAusnahme(
  client: SupabaseClient,
  ichId: string,
  bereich: SichtbarkeitBereich,
  zielId: string,
  liste: 'erlaubt' | 'gesperrt',
  /** Zielzustand. Ohne ihn wird umgelegt, was gerade in der Datenbank steht. */
  gesetzt?: boolean
) {
  return umschalten(client, 'visibility_exceptions', {
    user_id: ichId,
    bereich,
    liste,
    target_id: zielId,
  }, gesetzt);
}

// ---------------------------------------------------- Datenauskunft --

/**
 * Alles, was zu diesem Konto gespeichert ist — Artikel 15 DSGVO.
 *
 * Die Zusammenstellung macht die Datenbank (`meine_daten()`), nicht der
 * Client. So steht an einer Stelle, was „meine Daten" sind, und eine neue
 * Tabelle wird dort ergänzt statt in App und Website getrennt.
 *
 * Nicht enthalten sind fremde Inhalte. Ein Chat gehört zwei Menschen; die
 * Nachrichten des Gegenübers sind dessen Daten, nicht die eigenen.
 */
export async function meineDaten(
  client: SupabaseClient,
  _ichId: string
): Promise<unknown> {
  const { data, error } = await client.rpc('meine_daten');
  if (error) throw error;
  return data;
}

// ------------------------------------------------------ Einstellungen --

/**
 * Eine Einstellung setzen.
 *
 * Bis zum 03.09.2026 gab es das nicht. Neun Schalter und achtzehn Auswahlen
 * lagen im Bildschirmzustand der App und in einem Modul-Objekt der Website —
 * „Privates Profil" war beim nächsten Start wieder aus.
 *
 * Ein `upsert` und kein `umschalten()`: eine Einstellung ist kein Zustand,
 * den es gibt oder nicht, sondern einer mit einem Wert. Der Wert ist immer
 * Text; ein Schalter ist `'an'` oder `'aus'`. Zahlen und Wahrheitswerte
 * wären drei Spalten für dieselbe Sache, und die Oberfläche weiß ohnehin,
 * was sie geschrieben hat.
 */
export async function einstellungSetzen(
  client: SupabaseClient,
  ichId: string,
  schluessel: string,
  wert: string
): Promise<string> {
  const { error } = await client
    .from('user_settings')
    .upsert(
      { user_id: ichId, schluessel, wert, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,schluessel' }
    );
  if (error) throw error;

  /*
   * Zwei Einstellungen haben über die Liste hinaus Bedeutung für die
   * Datenbank selbst und stehen deshalb zusätzlich in `profiles`: das
   * private Profil steuert, wer die Inhalte sieht, und der Nutzerstatus
   * steht in der Chatliste hinter dem Namen. Ohne diese Zeilen wäre der
   * Schalter zwar gespeichert — nur eben ohne Wirkung.
   */
  if (schluessel === 'videoPrivate' || schluessel === 'commPrivate') {
    const { error: fehler } = await client
      .from('profiles')
      .update({ privat: wert === 'an' })
      .eq('id', ichId);
    if (fehler) throw fehler;

    /*
     * „Privates Profil" steht zweimal in den Einstellungen — einmal unter
     * Videos, einmal unter Communitys. Beide schalten dieselbe Spalte
     * `profiles.privat`; es gibt kein privates Videoprofil neben einem
     * oeffentlichen Community-Profil.
     *
     * In `user_settings` liefen die zwei Schluessel trotzdem auseinander: wer
     * den einen umlegte, sah den anderen unveraendert stehen, obwohl er sich
     * mitgeaendert hatte. Ein Widerspruch auf demselben Bildschirm. Deshalb
     * wandert der Wert immer an beide Schluessel. Gleiche Regel in
     * web/server/sync-handlers.js.
     */
    const anderer = schluessel === 'videoPrivate' ? 'commPrivate' : 'videoPrivate';
    const { error: zwilling } = await client
      .from('user_settings')
      .upsert(
        { user_id: ichId, schluessel: anderer, wert, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,schluessel' }
      );
    if (zwilling) throw zwilling;
  }

  return wert;
}

/**
 * Einen fremden Profilaufruf vermerken.
 *
 * „Wie viele Aufrufe hatte mein Profil in den letzten Wochen?" ließ sich
 * bisher nicht beantworten, weil nichts gemessen wurde. Das eigene Profil
 * zählt nicht mit — die Datenbank lehnt es über eine Prüfregel ab, und ein
 * Fehler daraus wäre hier nur Lärm.
 */
export async function profilAufrufVermerken(
  client: SupabaseClient,
  ichId: string,
  profilId: string
): Promise<void> {
  if (!profilId || profilId === ichId) return;
  const { error } = await client
    .from('profile_views')
    .insert({ profile_id: profilId, viewer_id: ichId });
  // Ein nicht gezählter Aufruf ist ärgerlich, aber kein Grund, dem Nutzer
  // das Profil nicht zu zeigen.
  if (error) console.error('Profilaufruf nicht vermerkt:', error.message);
}

// --------------------------------------------------------- Wortfilter --

/** Wo der Text stehen soll — „mild“ gilt nur für Kommentare (Schema 193). */
export type WortfilterStelle = 'kommentar' | 'beitrag' | 'name';

/**
 * Enthält der Text ein Wort von der Filterliste? Gibt es zurück, oder null.
 *
 * Die Regel steht seit Schema 193 allein in der Datenbank (intern.wortfilter):
 * Auslöser setzen sie durch, diese Abfrage sagt es nur früher — vor dem
 * Hochladen. Nie mit Chattext aufrufen.
 */
export async function wortfilter(
  client: SupabaseClient,
  _ichId: string,
  text: string,
  wo: WortfilterStelle = 'kommentar'
): Promise<{ wort: string } | null> {
  if (!text.trim()) return null;
  if (text.length > 20000) return { wort: ZU_LANG };
  const { data, error } = await client.rpc('wortfilter_pruefen', { p_text: text, p_wo: wo });
  if (error) throw error;
  return data ? { wort: data as string } : null;
}

/** Ein Satz für alle Stellen; wortgleich mit dem Auslöser in Schema 193. */
export const wortfilterText = (wort: string) =>
  wort === ZU_LANG ? 'Der Text ist zu lang (höchstens 20.000 Zeichen).' : `„${wort}“ geht hier nicht. Formuliere es bitte anders.`;
/** So antwortet intern.wortfilter() auf Texte über 20.000 Zeichen; gesucht wird darin nicht. */
const ZU_LANG = 'zu langer Text';

// ------------------------------------------------------- Push-to-Talk --

/**
 * Eine Push-to-Talk-Nachricht an eine Community schicken.
 *
 * Bis zum 01.09.2026 war Push-to-Talk ein Ein/Aus-Schalter in den
 * Einstellungen — geschickt wurde damit nie etwas. Im Handbuch ist es eine
 * Funktion: eine Sprachnachricht an alle Mitglieder, gedacht für
 * Gruppenanrufe und für Momente außergewöhnlich hoher Aktivität.
 */
export async function pttSenden(
  client: SupabaseClient,
  ichId: string,
  communityId: string,
  audioUrl: string,
  dauer: number,
  channelId?: string | null
) {
  const { data, error } = await client
    .from('ptt_messages')
    .insert({
      community_id: communityId,
      channel_id: channelId || null,
      sender_id: ichId,
      audio_url: audioUrl,
      dauer: Math.max(0, Math.round(dauer)),
    })
    .select('id, created_at')
    .single();
  if (error) throw error;
  return data as { id: string; created_at: string };
}

// -------------------------------------------- Livestream: Kommentare ----

/** Einen Kommentar in die Live-Spalte schreiben. */
export async function streamKommentar(
  client: SupabaseClient,
  ichId: string,
  postId: string,
  text: string,
  /*
   * Nachtrag 4.3c (11.10.2026): Antwort auf einen Live-Kommentar
   * (`stream_comments.reply_to`, Schema 92). Fehlt die Spalte noch, geht der
   * Kommentar ohne Bezug raus (`ohneBezug`). Gleiche Weiche in
   * web/server/sync-handlers.js (handleStreamKommentar).
   */
  antwortAuf: string | null = null
) {
  if (!text.trim()) throw new Error('Leerer Kommentar');
  const zeile: Record<string, unknown> = { post_id: postId, user_id: ichId, text: text.trim() };
  if (antwortAuf) zeile.reply_to = antwortAuf;
  const anlegen = () => client.from('stream_comments').insert(zeile).select('id, created_at').single();
  let { data, error } = await anlegen();
  let ohneBezug = false;
  if (error && antwortAuf && Kommentar.fehltSpalte(error)) {
    delete zeile.reply_to;
    ohneBezug = true;
    ({ data, error } = await anlegen());
  }
  if (error) throw error;
  return { ...(data as { id: string; created_at: string }), ...(ohneBezug ? { ohneBezug } : {}) };
}

/**
 * Spenden — an ein Profil, während eines Streams oder über einen Spendenlink.
 *
 * Seit Kasten 13 (Feedback 21.09.2026) gibt es genau einen Weg zu einer
 * Spende: die Datenbankfunktion `spende_senden`. Sie prüft Betrag,
 * Empfänger, Zahlungsmethode und den persönlichen Spendencode und trägt erst
 * dann ein. Der frühere direkte INSERT in `donations` ist in der Datenbank
 * zu (Schema 72) — wer ihn noch versuchte, bekäme einen
 * Rechtefehler.
 *
 * `freigabe` bringt Code und gewählte Methode mit. Ohne Methode nimmt die
 * Datenbank die Standardmethode. Den Code fragt das Spendenblatt ab
 * (SpendenwegContext) — jeder Aufruf über useAktionen().spenden läuft dort
 * durch.
 *
 * Eine echte Zahlung läuft noch nicht: die Spende steht mit
 * `zahlungsstatus = 'vorgemerkt'` in der Datenbank, bis ein Zahlungsdienst
 * angeschlossen ist.
 */
export class SpendenFehler extends Error {
  grund: string;
  verbleibend?: number;
  constructor(grund: string, verbleibend?: number) {
    super(Zahlung.grundText(grund, verbleibend));
    this.grund = grund;
    this.verbleibend = verbleibend;
  }
}

export interface SpendenFreigabe {
  code: string;
  methodeId?: string | null;
}

export async function spenden(
  client: SupabaseClient,
  ichId: string,
  empfaengerId: string,
  betragCent: number,
  postId?: string | null,
  nachricht?: string,
  freigabe?: SpendenFreigabe | null
) {
  const betrag = Math.round(Number(betragCent));
  const falsch = Zahlung.betragPruefe(betrag);
  if (falsch) throw new SpendenFehler('betrag');
  if (empfaengerId === ichId) throw new SpendenFehler('selbst');
  if (!freigabe || !freigabe.code) throw new SpendenFehler('kein_code');

  const { data, error } = await client.rpc('spende_senden', {
    p_empfaenger: empfaengerId,
    p_betrag_cent: betrag,
    p_code: freigabe.code,
    p_methode: freigabe.methodeId || null,
    p_post: postId || null,
    p_nachricht: nachricht || '',
  });
  if (error) throw error;
  const antwort = (data || {}) as {
    ok?: boolean; grund?: string; verbleibend?: number;
    id?: string; created_at?: string; zahlungsstatus?: string;
  };
  if (!antwort.ok) throw new SpendenFehler(antwort.grund || 'ungueltig', antwort.verbleibend);
  return { id: antwort.id as string, created_at: antwort.created_at as string, zahlungsstatus: antwort.zahlungsstatus };
}

// ------------------------------------------- Spendencode, Zahlungsmethoden --
//
// Kasten 13.2/13.3. Die Regeln (Codeform, Kartenangaben, PayPal-Maske)
// stehen in gemeinsam/zahlung.js und gleich in der Datenbank. Gespeichert
// werden nie Kartennummern oder CVC — nur Anbieter, Name, letzte vier
// Ziffern und Ablauf bzw. die maskierte PayPal-Adresse.

export interface SpendenStatus {
  gesetzt: boolean;
  gesperrt: boolean;
  methoden: number;
  standard: string | null;
  geaendert_am?: string | null;
}

function rpcAntwort(data: unknown): { ok?: boolean; grund?: string; verbleibend?: number } & Record<string, unknown> {
  return (data || {}) as { ok?: boolean; grund?: string; verbleibend?: number } & Record<string, unknown>;
}

/** Hat der Nutzer einen Code, ist er gesperrt, wie viele Methoden hat er? */
export async function spendenStatus(client: SupabaseClient): Promise<SpendenStatus> {
  const { data, error } = await client.rpc('spendencode_status');
  if (error) throw error;
  const a = rpcAntwort(data);
  if (!a.ok) throw new SpendenFehler(a.grund || 'nicht_angemeldet');
  return {
    gesetzt: Boolean(a.gesetzt),
    gesperrt: Boolean(a.gesperrt),
    methoden: Number(a.methoden || 0),
    standard: (a.standard as string) || null,
    geaendert_am: (a.geaendert_am as string) || null,
  };
}

/**
 * Den eigenen Spendencode setzen oder ändern. Ist schon einer gesetzt,
 * braucht es den bisherigen — oder `spendencodeMitPasswort`.
 */
export async function spendencodeSetzen(client: SupabaseClient, neu: string, bisher?: string | null) {
  const falsch = Zahlung.codePruefe(neu);
  if (falsch) throw new SpendenFehler('ungueltig');
  const { data, error } = await client.rpc('spendencode_setzen', {
    p_neu: neu,
    p_bisher: bisher && bisher.trim() ? bisher : null,
  });
  if (error) throw error;
  const a = rpcAntwort(data);
  if (!a.ok) throw new SpendenFehler(a.grund || 'ungueltig', a.verbleibend);
  return true;
}

/**
 * „Code vergessen": erst mit dem Passwort frisch anmelden, dann ohne den
 * alten Code setzen. Die Datenbank prüft selbst, ob die Anmeldung frisch ist
 * (höchstens zehn Minuten alt, `amr` im Zugangstoken).
 */
export async function spendencodeMitPasswort(
  client: SupabaseClient,
  email: string,
  passwort: string,
  neu: string
) {
  const falsch = Zahlung.codePruefe(neu);
  if (falsch) throw new SpendenFehler('ungueltig');
  /*
   * E16-4, Gegenprüfung R1 (Befund 7): mit Zwei-Faktor würde die neue
   * Passwort-Anmeldung die laufende aal2-Sitzung durch eine aal1-Sitzung
   * ersetzen. Deshalb VOR dem Anmelden fragen und auf den Weg mit Code schicken.
   */
  const { data: faktoren, error: faktorFehler } = await client.auth.mfa.listFactors();
  // R2 Befund 5: unklarer Stand → nicht neu anmelden (die aal2-Sitzung bleibt).
  if (faktorFehler) throw new Error('Das hat gerade nicht geklappt. Versuch es gleich noch einmal.');
  if ((faktoren?.totp ?? []).some((f: any) => f.status === 'verified')) {
    throw new Error('Mit Zwei-Faktor-Anmeldung: Einstellungen → Allgemein → Spenden-PIN → „PIN vergessen?“, dort zusammen mit dem Code.');
  }
  // Captcha (Fahrplan C6): wirft CaptchaAbbruch mit lesbarer Meldung.
  const captchaToken = await captchaHolen();
  const { error } = await client.auth.signInWithPassword({ email, password: passwort, options: { captchaToken } });
  if (error) throw new Error('Das Passwort stimmt nicht');
  return spendencodeSetzen(client, neu, null);
}

/** Den eigenen Code entfernen — mit dem bisherigen Code. */
export async function spendencodeEntfernen(client: SupabaseClient, bisher: string) {
  const { data, error } = await client.rpc('spendencode_entfernen', { p_bisher: bisher });
  if (error) throw error;
  const a = rpcAntwort(data);
  if (!a.ok) throw new SpendenFehler(a.grund || 'bisher_falsch', a.verbleibend);
  return true;
}

export type Zahlungsmethode = import('../../gemeinsam/zahlung').Zahlungsmethode;

const METHODE_SPALTEN =
  'id, anbieter, anzeigename, letzte4, ablauf_monat, ablauf_jahr, paypal_maskiert, standard, created_at';

/** Die eigenen Zahlungsmethoden, Standard zuerst. */
export async function zahlungsmethoden(client: SupabaseClient): Promise<Zahlungsmethode[]> {
  const { data, error } = await client
    .from('zahlungsmethoden')
    .select(METHODE_SPALTEN)
    .order('standard', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as Zahlungsmethode[];
}

/**
 * Eine Zahlungsmethode anlegen. `eingabe` wird mit methodeBauen() geprüft
 * und reduziert — was darüber hinausgeht (etwa eine ganze Kartennummer),
 * erreicht die Datenbank nie.
 */
export async function zahlungsmethodeAnlegen(
  client: SupabaseClient,
  anbieter: string,
  eingabe: import('../../gemeinsam/zahlung').MethodeEingabe,
  umgebung?: import('../../gemeinsam/zahlung').Umgebung | null,
  standard?: boolean
): Promise<Zahlungsmethode> {
  const gebaut = Zahlung.methodeBauen(anbieter, eingabe, umgebung || null);
  if (!gebaut.zeile) throw new Error(gebaut.fehler || 'Angaben unvollständig');
  const { data, error } = await client
    .from('zahlungsmethoden')
    .insert({ ...gebaut.zeile, standard: Boolean(standard) })
    .select(METHODE_SPALTEN)
    .single();
  if (error) throw error;
  return data as Zahlungsmethode;
}

/** Eine Methode zur Standardmethode machen. Die anderen verlieren es (Auslöser). */
export async function zahlungsmethodeStandard(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from('zahlungsmethoden')
    .update({ standard: true })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Zahlungsmethode nicht gefunden');
  return true;
}

/** E16-5: den eigenen Namen einer Methode ändern (Spaltenrecht anzeigename). */
export async function zahlungsmethodeUmbenennen(client: SupabaseClient, id: string, name: string) {
  const fehler = Zahlung.anzeigenamePruefe(name);
  if (fehler) throw new Error(fehler);
  const { data, error } = await client
    .from('zahlungsmethoden')
    .update({ anzeigename: name.trim() })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Zahlungsmethode nicht gefunden');
  return true;
}

/**
 * Eine Methode löschen. Ein von RLS abgelehntes DELETE meldet keinen
 * Fehler, sondern löscht null Zeilen — deshalb wird gezählt.
 */
export async function zahlungsmethodeLoeschen(client: SupabaseClient, id: string) {
  const { error, count } = await client
    .from('zahlungsmethoden')
    .delete({ count: 'exact' })
    .eq('id', id);
  if (error) throw error;
  if (!count) throw new Error('Zahlungsmethode nicht gefunden');
  return true;
}

// ------------------------------------------------------ Standortanfrage --

/*
 * Alles über Funktionen der Datenbank (Schema 189): Sie prüfen Kontakt,
 * Blockierung, Sichtbarkeit und Eltern-Konto und legen die Karte im Chat an.
 */
async function karte<T>(client: SupabaseClient, funktion: string, werte: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(funktion, werte);
  if (error) throw error;
  return data as T;
}

/** Den Standort des Gegenübers anfragen — nur im Zweierchat des Messengers. */
export const standortAnfragen = (client: SupabaseClient, ichId: string, chatId: string) =>
  karte<string>(client, 'standortanfrage_stellen', { p_konto: ichId, p_chat: chatId });

/** Annehmen startet die Freigabe im selben Schritt und gibt deren Kennung zurück. */
export const standortAnnehmen = (client: SupabaseClient, ichId: string, anfrageId: string, minuten: number) =>
  karte<string>(client, 'standortanfrage_annehmen', { p_konto: ichId, p_id: anfrageId, p_minuten: minuten });

/** Ablehnen (gefragte Person) oder zurücknehmen (fragende Person). */
export const standortSchliessen = (client: SupabaseClient, ichId: string, anfrageId: string) =>
  karte<string>(client, 'standortanfrage_schliessen', { p_konto: ichId, p_id: anfrageId });

// --------------------------------------------- Abstimmung und Ereignis --

/** Die eigene Stimme oder Zusage setzen; leer nimmt sie zurück. */
export const kartenAntwort = (client: SupabaseClient, ichId: string, nachrichtId: string, kanal: boolean, auswahl: number[]) =>
  karte<null>(client, 'chat_antwort_setzen', { p_konto: ichId, p_nachricht: nachrichtId, p_kanal: kanal, p_auswahl: auswahl });

/** Ein eigenes Ereignis ändern oder absagen. Im Zweierchat wird der Text neu verschlossen. Ein veralteter Stand überschreibt nichts. */
export async function ereignisAendern(client: SupabaseClient, ichId: string, nachrichtId: string, kanal: boolean, text: string, bearbeitetAm: string | null): Promise<string> {
  if (kanal) {
    return karte<string>(client, 'kanal_ereignis_aendern', { p_konto: ichId, p_nachricht: nachrichtId, p_text: text, p_stand: bearbeitetAm });
  }
  return nachrichtBearbeiten(client, ichId, nachrichtId, text, { bearbeitetAm });
}

/**
 * Gibt es eine Community mit diesem Namen schon — irgendwo?
 *
 * Das Handbuch verlangt einen „Filter gegen Erstellung an Communitys, die
 * schon vorhanden sind". Bis zum 01.09.2026 prüfte die App nur die eigenen:
 * wer einer Community nicht beigetreten war, legte sie fröhlich ein zweites
 * Mal an, und beide standen danach nebeneinander in der Suche.
 *
 * Verglichen wird ohne Rücksicht auf Groß- und Kleinschreibung. „Kochen" und
 * „kochen" sind für jeden, der sucht, dieselbe Community.
 */
export async function communityNameFrei(
  client: SupabaseClient,
  name: string
): Promise<boolean> {
  const { data, error } = await client
    .from('communities')
    .select('id')
    .ilike('name', name.trim())
    .limit(1);
  if (error) throw error;
  return ((data ?? []) as unknown[]).length === 0;
}

// ------------------------------------------------------- Anwesenheit --
//
// "Zuletzt online" — bis zum 03.09.2026 gab es dazu keine einzige Angabe in
// der Datenbank. Im Chatkopf stand fest das Wort "Online", bei jedem
// Menschen, zu jeder Zeit.

/**
 * „Ich bin da." Der Zeitpunkt kommt aus der Datenbank, nicht vom Gerät —
 * eine Uhr auf einem Telefon kann falsch gehen, und „zuletzt online in vier
 * Stunden" wäre schwer zu erklären.
 */
export async function hierBinIch(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('hier_bin_ich');
  // Ein nicht vermerkter Besuch ist kein Grund, das zu melden — es lädt die
  // Oberfläche nicht, und jede Meldung eines stillen Fehlers irritiert mehr.
}

/**
 * Wann war diese Person zuletzt da? `null`, wenn sie ihren Status verbirgt —
 * die Leseregel auf `presence` gibt dann keine Zeile heraus. Für den
 * Betrachter sieht das aus wie „war noch nie da", und das ist Absicht: ein
 * „verborgen" wäre selbst die Auskunft, die die Einstellung verhindert.
 */
export async function praesenzLesen(
  client: SupabaseClient,
  profilId: string
): Promise<{ zuletzt: string | null; status: string | null } | null> {
  if (!profilId) return null;
  const { data, error } = await client.rpc('praesenz_mit_status', { profil: profilId }).maybeSingle();
  if (error) throw error;
  return data as { zuletzt: string | null; status: string | null } | null;
}

export const praesenzText = Sichtbarkeit.praesenzText;

/**
 * Darf ich die Inhalte dieser Person auf mein Gerät holen?
 *
 * Die „Downloadeinstellungen" standen seit dem 01.09.2026 in den
 * Einstellungen und wurden nie gefragt — es gab überhaupt keinen Weg, einen
 * fremden Inhalt zu sichern, also auch nichts zu erlauben.
 *
 * Was das nicht kann: ein Bildschirmfoto verhindern. Wer etwas sehen darf,
 * hat es geladen. Die Einstellung nimmt den Knopf weg, mehr verspricht sie
 * nicht — deshalb steht sie in der Datenbank auch als Funktion und nicht als
 * Regel.
 */
export async function darfHerunterladen(
  client: SupabaseClient,
  inhaberId: string,
  ichId: string
): Promise<boolean> {
  if (!inhaberId || inhaberId === ichId) return true;
  const { data, error } = await client.rpc('darf_herunterladen', {
    inhaber: inhaberId,
    wer: ichId,
  });
  // Im Zweifel nein: ein Knopf, der bei einer Stoerung erscheint, waere
  // genau der Fall, den die Einstellung ausschliessen soll.
  if (error) return false;
  return data === true;
}

/**
 * Wer hat meine Story gesehen?
 *
 * Steht in public.story_views (Schema 2); lesen darf die Liste laut RLS nur,
 * wem die Story gehört. Bis zum 09.09.2026 rechnete das Sheet sie sich
 * stattdessen aus den eigenen Kontakten aus — die Namen waren erfunden und
 * die Zahl stieg mit dem Alter der Story statt mit den Zuschauern.
 *
 * Gegenstück auf der Website: GET /api/stories/:id/ansichten.
 */
export interface StorySeher {
  id: string;
  name: string;
  handle: string;
  zeit: string | null;
  /** Hat die Story auch geliked (Kasten 2.12). */
  gefaellt: boolean;
}

export async function storyAnsichten(
  client: SupabaseClient,
  storyId: string,
  ichId: string
): Promise<StorySeher[]> {
  const [ansichten, likes] = await Promise.all([
    client.from('story_views').select('user_id, viewed_at, profiles!user_id(name, handle)').eq('story_id', storyId).order('viewed_at', { ascending: false }),
    client.from('story_likes').select('user_id, profiles!user_id(name, handle)').eq('story_id', storyId),
  ]);
  if (ansichten.error || likes.error) throw ansichten.error ?? likes.error;
  return StoryRegeln.ansichtenListe(ansichten.data ?? [], likes.data ?? [], ichId);
}

/**
 * Darf ich dieser Person überhaupt schreiben?
 *
 * Der Sichtbarkeitsbereich `dm` — „Nachrichten senden deaktivieren" aus dem
 * Handbuch. Seit Schema 19 lehnt die Datenbank die Nachricht ab; der Chat
 * entstand trotzdem, und in der Liste der angeschriebenen Person stand ein
 * leerer Eintrag. Seit Schema 22 sperrt die Regel schon das Eintragen als
 * Mitglied — diese Funktion ist die Auskunft davor, damit der Knopf gar nicht
 * erst erscheint.
 *
 * Gegenstueck auf der Website: GET /api/dm-erlaubt/:userId.
 */
export async function darfAngeschriebenWerden(
  client: SupabaseClient,
  zielId: string,
  ichId: string
): Promise<boolean> {
  if (!zielId || zielId === ichId) return true;
  const { data, error } = await client.rpc('darf_angeschrieben_werden', {
    inhaber: zielId,
    wer: ichId,
  });
  // Im Zweifel nein — dieselbe Richtung wie oben. Ein Eingabefeld, das bei
  // einer Stoerung aufgeht, fuehrt genau in die abgewiesene Nachricht.
  if (error) return false;
  return data === true;
}

// -------------------------------------------------------- Markierungen --
//
// „Wer darf mich markieren" stand in den Einstellungen, und der Reiter
// „Markiert" stand im Profil. Dazwischen war nichts: keine Tabelle, kein
// Weg, jemanden zu markieren, und folglich ein Reiter, der bei jedem
// Menschen leer war. Zwei Anzeigen, die zusammen so aussahen, als gaebe es
// die Funktion.

/*
 * Kasten 25 (08.10.2026): Markiert wird seit Schema 86 von der DATENBANK —
 * ein Auslöser auf posts, comments, messages und community_channel_messages
 * löst die @-Namen beim Anlegen und Bearbeiten auf und legt Markierung und
 * Mitteilung an. Bis dahin tat das hier `markierungenSetzen()` nach dem
 * Anlegen eines Beitrags — nur dort, nicht beim Bearbeiten, und mit einer
 * eigenen Erkennung, die es in der Website ein zweites Mal gab. Jetzt steht
 * die Erkennung in gemeinsam/markierung.js (gleiches Muster in der
 * Datenbank, test:markierung-einheit vergleicht beide).
 */

/** Die @-Namen aus einem Text, ohne das Zeichen und ohne Doppelte. */
export function erwaehnungen(text: string): string[] {
  return MarkierungRegel.handles(text);
}

/** Ein Vorschlag beim Tippen von @ (aus `markierung_vorschlaege`). */
export type MarkierungVorschlag = import('../../gemeinsam/markierung').MarkierungVorschlag;

/**
 * Wen kann ich an dieser Stelle markieren? (25.1)
 *
 * Die Liste kommt aus der Datenbank, weil dort die Regeln stehen: „Wer darf
 * mich markieren", Blockierte in beide Richtungen, Minderjährige, Testkonten.
 * Im Chat/Unterthema zuerst die Mitglieder (`chat` bzw. `kanal`).
 */
export async function markierungVorschlaege(
  client: SupabaseClient,
  suche: string,
  ort: { chat?: string | null; kanal?: string | null } = {}
): Promise<MarkierungVorschlag[]> {
  const { data, error } = await client.rpc('markierung_vorschlaege', {
    p_suche: suche || null,
    p_chat: ort.chat || null,
    p_kanal: ort.kanal || null,
  });
  if (error) throw error;
  // Profilbilder liegen im privaten Eimer — unterschreiben wie überall.
  return signiereMedien(client, (data ?? []) as MarkierungVorschlag[]);
}

/**
 * Verschlüsselter Zweierchat (25.6): Die Datenbank sieht den Text nicht und
 * kann die @-Namen nicht selbst auflösen. Der Absender meldet nach dem Senden
 * oder Bearbeiten, wen er meint — nur Mitglieder des Chats, die Datenbank
 * prüft es noch einmal (`markierungen_melden`). Gibt die Zahl zurück.
 */
export async function markierungenMelden(
  client: SupabaseClient,
  nachrichtId: string,
  ids: string[]
): Promise<number> {
  const { data, error } = await client.rpc('markierungen_melden', {
    p_nachricht: nachrichtId,
    p_ids: ids,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

/** Chats, in denen ich ungelesen erwähnt wurde — das „@" in der Chatliste. */
export async function meineChatErwaehnungen(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.rpc('meine_chat_erwaehnungen');
  if (error) throw error;
  return ((data ?? []) as any[]).map((z) => z.chat_id as string);
}

/**
 * Zu @-Namen die Profile — damit nur Namen, die es gibt, zum Link werden.
 * Liest `profiles` direkt; wartende Konten (Schema 52) gibt die Leseregel
 * gar nicht heraus, sie bleiben also gewöhnlicher Text.
 */
export async function profileZuHandles(
  client: SupabaseClient,
  handles: string[]
): Promise<{ id: string; handle: string; name: string }[]> {
  const namen = [...new Set(handles.map((h) => '@' + MarkierungRegel.normal(h)))].slice(0, 100);
  if (!namen.length) return [];
  const { data, error } = await client.from('profiles').select('id, handle, name').in('handle', namen);
  if (error) throw error;
  return (data ?? []) as { id: string; handle: string; name: string }[];
}

/**
 * Eine Kachel im Profilraster — für alle drei Reiter dieselbe Form.
 */
export interface Rasterkachel {
  medienAnzahl?:number;
  id: string;
  kind: string;
  mediaUrl: string | null;
  thumbnail: string | null;
  /** G15-5: KI-Label auch in der Vorschau. */
  kiGeneriert?: boolean;
}

/** Aus einer `posts`-Zeile eine Kachel machen. */
function kachel(b: any): Rasterkachel {
  return {
    id: b.id,
    kind: b.kind,
    medienAnzahl: b.medien?.length,
    mediaUrl: b.media_url ?? null,
    thumbnail: b.thumbnail_url ?? null,
    kiGeneriert: b.ki_generiert === true,
  };
}

/**
 * Die Beiträge einer Person — der erste Reiter im Profil.
 *
 * Bis zum 03.09.2026 zeichnete `UserProfileScreen` hier zwölf feste Kacheln
 * aus einer Konstanten: bei jedem Menschen dieselben zwölf, unabhängig davon,
 * ob er drei Beiträge hatte oder keinen. Darüber stand gleichzeitig die
 * echte Zahl aus `profile_zahlen` — die Anzeige widersprach sich also selbst.
 *
 * `publish_at` in der Zukunft bleibt draußen; sonst zeigte das fremde Profil
 * einen Beitrag, den „später posten" gerade zurückhält.
 */
export async function beitraegeVon(
  client: SupabaseClient,
  profilId: string
): Promise<Rasterkachel[]> {
  const { data, error } = await Beitragschema.lesen((mitMedien:boolean)=>{
    return client
    .from('posts')
    .select(Beitragschema.spalten('id, kind, media_url, thumbnail_url, created_at, ki_generiert',mitMedien))
    .eq('user_id', profilId)
    .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(200);
  });
  if (error) throw error;
  // Fund 4: Kachelbilder brauchen unterschriebene Adressen (lib/medien.ts).
  return signiereMedien(client, ((data ?? []) as any[]).map(kachel));
}

/**
 * Was eine Person repostet hat — der Reiter „Reposts".
 *
 * Die Repost-Sichtbarkeit steckt nicht hier, sondern als Leseregel auf
 * `reposts` (Schema 20). Wer seine Reposts verbirgt, liefert hier schlicht
 * keine Zeilen — der Reiter ist dann leer, ohne dass die Oberfläche etwas
 * über die Einstellung verrät.
 */
export async function repostsVon(
  client: SupabaseClient,
  profilId: string
): Promise<Rasterkachel[]> {
  const { data, error } = await client
    .from('reposts')
    .select('post_id, created_at, posts!post_id(id, kind, media_url, thumbnail_url, ki_generiert)')
    .eq('user_id', profilId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  // Fund 4: Kachelbilder brauchen unterschriebene Adressen (lib/medien.ts).
  return signiereMedien(
    client,
    ((data ?? []) as any[])
      .map((z) => z.posts)
      .filter(Boolean)
      .map(kachel)
  );
}

/** Die Beiträge, in denen jemand markiert wurde — der Reiter „Markiert". */
export async function markierteBeitraege(
  client: SupabaseClient,
  profilId: string
): Promise<Rasterkachel[]> {
  const { data, error } = await client
    .from('post_tags')
    .select('post_id, created_at, posts!post_id(id, kind, media_url, thumbnail_url, ki_generiert)')
    .eq('user_id', profilId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  // Fund 4: Kachelbilder brauchen unterschriebene Adressen (lib/medien.ts).
  return signiereMedien(
    client,
    ((data ?? []) as any[])
      .map((z) => z.posts)
      .filter(Boolean)
      .map(kachel)
  );
}

/**
 * Die Beiträge, die man selbst gespeichert hat — der Reiter mit dem
 * Lesezeichen im eigenen Profil.
 *
 * WARUM ES DAS ERST SEIT DEM 18.09.2026 GIBT
 *
 * Das Lesezeichen unter einem Beitrag schreibt seit jeher nach `saves`. Was
 * fehlte, war jede Möglichkeit, dort wieder hineinzusehen: `saves` wurde an
 * genau einer Stelle gelesen — in `ladeBeitraege`, und zwar nur, um zu
 * wissen, welches Lesezeichen im Feed ausgefüllt zu zeichnen ist. Eine Liste
 * der gespeicherten Beiträge gab es weder in der App noch auf der Website.
 *
 * Henrik am 18.09.2026: „Gespeicherte Beiträge werden nicht synchronisiert
 * (unter Videos/Profil kann ich sie nicht sehen)." Synchronisiert waren sie
 * — sie waren nur nirgends abrufbar.
 *
 * Der Prototyp-Frame „VP + Gespeichert" zeigt den Reiter als vierten neben
 * Raster, Repost und @; genau dort steht er jetzt.
 *
 * Nur für einen selbst. Was jemand speichert, geht niemanden sonst etwas an;
 * die Leseregel auf `saves` sieht das genauso, ein fremder Aufruf käme mit
 * leeren Händen zurück.
 */
export async function gespeicherteVon(
  client: SupabaseClient,
  profilId: string
): Promise<Rasterkachel[]> {
  const { data, error } = await client
    .from('saves')
    .select('post_id, created_at, posts!post_id(id, kind, media_url, thumbnail_url, ki_generiert)')
    .eq('user_id', profilId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  // Fund 4: Kachelbilder brauchen unterschriebene Adressen (lib/medien.ts).
  return signiereMedien(
    client,
    ((data ?? []) as any[])
      .map((z) => z.posts)
      .filter(Boolean)
      .map(kachel)
  );
}

/** Ein Beitrag, den man selbst geliked hat — für die Liste, nicht fürs Raster. */
export interface GelikterBeitrag {
  id: string;
  kind: string;
  /** Was in der Zeile steht: Titel, sonst Beschreibung, sonst die Art. */
  titel: string;
  /** Wann man ihn geliked hat, als ISO-Zeitpunkt. */
  wann: string;
}

/**
 * Die Beiträge, die man selbst geliked hat.
 *
 * Dasselbe Bild wie bei den gespeicherten: `post_likes` wurde nur gelesen, um
 * das Herz im Feed rot zu färben. Wer wissen wollte, was ihm alles gefallen
 * hat, hatte keinen Weg dorthin. Henrik am 18.09.2026: „Likes … werden nicht
 * synchronisiert (unter Videos/Profil kann ich sie nicht sehen)."
 *
 * WARUM KEIN REITER IM PROFIL
 *
 * Der Prototyp zeigt dort genau vier — Raster, Repost, @ und Gespeichert. Ein
 * fünfter wäre erfunden, und erfunden wird bei All Media nichts. Die Liste
 * steht deshalb in den Einstellungen unter „Videos", direkt neben
 * „Likes-Sichtbarkeit", wo sie thematisch hingehört.
 *
 * Deshalb auch keine Kacheln: der Einstellungsbereich kennt Textzeilen. Ein
 * Raster dort wäre eine neue Darstellungsform, die es im Prototyp nicht gibt.
 *
 * Nur für einen selbst — die Leseregel auf `post_likes` sieht das genauso.
 */
export async function gelikteVon(
  client: SupabaseClient,
  profilId: string
): Promise<GelikterBeitrag[]> {
  const { data, error } = await client
    .from('post_likes')
    .select('post_id, created_at, posts!post_id(id, kind, title, description)')
    .eq('user_id', profilId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const ART: Record<string, string> = { post: 'Foto', reel: 'Video (Hochformat)', clip: 'Video' };

  return ((data ?? []) as any[])
    .filter((z) => z.posts)
    .map((z) => {
      const b = z.posts;
      // Ein Beitrag ohne Titel und ohne Beschreibung ist kein Fehler — dann
      // steht die Art dort. Ein leerer Strich waere die schlechtere Antwort.
      const text = (b.title || b.description || '').trim();
      return {
        id: b.id,
        kind: b.kind,
        titel: text || ART[b.kind] || 'Beitrag',
        wann: z.created_at,
      };
    });
}

/** Ein eigener Kommentar — für die Liste in den Einstellungen. */
export interface EigenerKommentar {
  /** Die Kennung des Kommentars, nicht die des Beitrags. */
  id: string;
  /** Der Beitrag, unter dem er steht — für den Sprung dorthin. */
  beitragId: string;
  kind: string;
  /** Was man geschrieben hat. */
  text: string;
  /** Der Beitrag, unter dem es steht: Titel, sonst Beschreibung, sonst Art. */
  beitrag: string;
  wann: string;
}

/**
 * Die eigenen Kommentare.
 *
 * Henrik am 18.09.2026: „Likes, Kommentare, Reposts, Gespeicherte Beiträge …
 * werden nicht synchronisiert (unter Videos/Profil kann ich sie nicht
 * sehen)." Drei der vier Gattungen haben ihren Ort an diesem Tag bekommen,
 * die Kommentare nicht — sie waren die einzige, für die es nirgends eine
 * Ansicht gab.
 *
 * Wie bei `gelikteVon()` kein fünfter Profilreiter: der Prototyp zeigt dort
 * genau vier ([[Prototyp ist bindend]]). Die Liste steht in den Einstellungen
 * unter „Videos", neben „Wer darf kommentieren".
 *
 * WAS DABEI AUFFIEL
 *
 * Der Testkommentar hing an einem Beitrag, den sein eigener Verfasser nicht
 * lesen durfte — `starter_inhalte()` wählte ihn mit `b.demo and b.user_id <>
 * ziel`, also derselben Bedingung, die am 18.09. schon Merkliste, Repost und
 * Likes leer aussehen ließ. Diese Liste wäre ohne Schema 50 leer geblieben,
 * obwohl die Zeile existiert.
 *
 * Deshalb wird hier auch nichts gefiltert, was nicht gefiltert werden muss:
 * ein Kommentar ohne lesbaren Beitrag fällt heraus (er hat keinen Ort, auf
 * den er zeigen könnte), und genau dafür gibt es jetzt die Gegenprobe in der
 * Datenbank.
 */
export async function kommentierteVon(
  client: SupabaseClient,
  profilId: string
): Promise<EigenerKommentar[]> {
  const { data, error } = await client
    .from('comments')
    .select('id, text, created_at, post_id, posts!post_id(id, kind, title, description)')
    .eq('user_id', profilId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  // E16-6 (Gegenprüfung R3-6): ohne lesbaren Beitrag bleibt der eigene
  // Kommentar stehen, nur ohne Sprung (beitragId leer).
  return ((data ?? []) as any[]).map((z) => ({
    id: z.id,
    beitragId: z.posts?.id ?? '',
    kind: z.posts?.kind,
    text: (z.text || '').trim(),
    beitrag: z.posts ? Kommentar.beitragsName(z.posts) : Kommentar.NICHT_SICHTBAR,
    wann: z.created_at,
  }));
}

/** Die Zeile, wie sie auch die Website baut — siehe gemeinsam/kommentar.js. */
export function kommentarZeile(k: EigenerKommentar): string {
  return Kommentar.zeile(k);
}

/**
 * „Mein Verlauf" — Like, Kommentar, Teilen, Repost und Speichern in
 * zeitlicher Folge (Feedback 21.09.2026, Kasten 10.1).
 *
 * Die Abfragen stehen in gemeinsam/verlauf.js, damit /api/verlauf auf der
 * Website wörtlich dieselben stellt. Nur für einen selbst — kein Aufruf mit
 * fremder Kennung.
 */
export async function verlaufVon(client: SupabaseClient, ichId: string): Promise<VerlaufEintrag[]> {
  return Verlauf.laden(client, ichId);
}

/** `Gespeichert · Titel` — dieselbe Zeile wie auf der Website. */
export function verlaufZeile(e: VerlaufEintrag): string {
  return Verlauf.zeile(e);
}

/** `28.09.2026, 14:05` — dieselbe Schreibweise wie auf der Website. */
export function verlaufZeit(e: VerlaufEintrag): string {
  return Verlauf.zeit(e.wann);
}

/* ==========================================================================
 *  Sammlungen — Playlists und Highlights
 * ========================================================================== */

/**
 * Eine Sammlung, wie sie im Profil als Kreis erscheint.
 *
 * BEFUND 20.09.2026
 *
 * `profiles.highlights` und `profiles.playlists` waren Textlisten — nur
 * Namen. Es gab keine Zuordnung, welcher Beitrag zu welcher Playlist gehoert
 * und welche Story in welchem Highlight liegt. Deshalb hatte kein Kreis ein
 * Vorschaubild: es gab nichts, wovon es das Vorschaubild gewesen waere. Und
 * Antippen antwortete mit einer Meldung statt mit dem Inhalt.
 *
 * Seit Schema 46 gibt es `sammlungen` und `sammlung_inhalte`.
 */
export interface Sammlung {
  id: string;
  art: 'playlist' | 'highlight';
  name: string;
  /** Wie viele Beitraege beziehungsweise Storys darin liegen. */
  anzahl: number;
  /**
   * Das Bild im Kreis — oder null. Welches, entscheidet
   * `vorschaubild` in gemeinsam/sammlungen.js: gewaehltes Titelbild vor dem
   * zuletzt hinzugefuegten Stueck.
   *
   * Null ist ein gueltiger Zustand, keine Panne: eine gerade angelegte
   * Sammlung ist leer. Die Oberflaeche zeigt dann ihr Symbol, wie bisher.
   */
  bild: string | null;
  /** Gewaehltes Titelbild einer Playlist (Kasten 12.7). */
  titelPostId?: string | null;
  /** Gewaehltes Titelbild eines Highlights aus seinen Storys (Kasten 12.8). */
  titelStoryId?: string | null;
  /** Das Highlight hat ein eigenes, hochgeladenes Foto als Titelbild. */
  eigenesTitelbild?: boolean;
}

/**
 * Die Sammlungen eines Profils, je Gattung.
 *
 * Das Vorschaubild kommt aus derselben Abfrage — eine zweite je Kreis waere
 * bei fuenf Kreisen fuenf Abfragen fuer fuenf Bilder.
 */
export async function sammlungenVon(
  client: SupabaseClient,
  profilId: string,
  art: 'playlist' | 'highlight'
): Promise<Sammlung[]> {
  const { data, error } = await client
    .from('sammlungen')
    .select(
      `id, art, name, created_at,
       sammlung_inhalte (
         created_at, post_id, story_id,
         posts!post_id (thumbnail_url, media_url),
         stories!story_id (media_url)
       )`
    )
    .eq('user_id', profilId)
    .eq('art', art)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const wahl = await titelWahlen(client, ((data ?? []) as any[]).map((s) => s.id));

  const sammlungen: Sammlung[] = ((data ?? []) as any[]).map((s) => {
    const inhalte = (s.sammlung_inhalte ?? []) as any[];
    const w = wahl.get(s.id) ?? {};
    return {
      id: s.id,
      art: s.art,
      name: s.name,
      anzahl: inhalte.length,
      // Dieselbe Regel wie /api/sammlungen auf der Website.
      bild: SammlungRegel.vorschaubild(w, inhalte),
      titelPostId: w.titel_post_id ?? null,
      titelStoryId: w.titel_story_id ?? null,
      eigenesTitelbild: Boolean(w.titelbild_url),
    };
  });

  // Fund 4: der Medieneimer ist nicht oeffentlich, jede Adresse wird
  // unterschrieben. `signiereMedien` arbeitet auf `mediaUri` — deshalb der
  // Umweg ueber eine Zwischenform statt eines zweiten Unterschreibers.
  const unterschrieben = await signiereMedien(
    client,
    sammlungen.map((s) => ({ id: s.id, mediaUri: s.bild ?? undefined })) as any
  );
  return sammlungen.map((s, i) => ({ ...s, bild: (unterschrieben[i] as any)?.mediaUri ?? null }));
}

/*
 * Die Titelbild-Wahl je Sammlung — oder nichts.
 *
 * Die drei Spalten kommen erst mit SUPABASE_SCHEMA_70_titelbild.sql. Stuenden
 * sie in der Abfrage oben, fiele bis zum Einspielen jede Sammlungsreihe aus.
 * So faellt nur die Wahl aus. Gegenstueck: titelWahlen in web/server/app.js.
 */
async function titelWahlen(client: SupabaseClient, ids: string[]) {
  const karte = new Map<string, { titel_post_id?: string | null; titel_story_id?: string | null; titelbild_url?: string | null }>();
  if (!ids.length) return karte;
  const { data, error } = await client
    .from('sammlungen')
    .select('id, titel_post_id, titel_story_id, titelbild_url')
    .in('id', ids);
  if (error) return karte;
  for (const z of (data ?? []) as any[]) karte.set(z.id, z);
  return karte;
}

/**
 * Das Titelbild einer eigenen Sammlung setzen (Kasten 12.7 und 12.8).
 *
 * Genau eine Quelle oder keine (dann wieder „das neueste Stueck"). Ob das
 * Stueck in der Sammlung liegt, prueft der Ausloeser sammlung_titel_pruefen;
 * wem sie gehoert, die Regel sammlungen_aendern. Gegenstueck:
 * POST /api/eigene/sammlung/:id/titelbild.
 */
export async function titelbildSetzen(
  client: SupabaseClient,
  sammlungId: string,
  wahl: { postId?: string; storyId?: string; bildUrl?: string }
): Promise<void> {
  const zeile = {
    titel_post_id: wahl.postId ?? null,
    titel_story_id: wahl.storyId ?? null,
    titelbild_url: wahl.bildUrl ?? null,
  };
  if ([zeile.titel_post_id, zeile.titel_story_id, zeile.titelbild_url].filter(Boolean).length > 1) {
    throw new Error('Bitte nur ein Titelbild wählen');
  }
  // Eigener Host + Ordner stories/posts, kein ?/# — wie der Website-Server
  // und der CHECK aus Schema 118.
  if (zeile.titelbild_url && !eigeneMedienadresse(zeile.titelbild_url, ['stories', 'posts'])) {
    throw new Error('Dieses Bild kommt nicht aus dem eigenen Upload');
  }
  const { data, error } = await client
    .from('sammlungen')
    .update(zeile)
    .eq('id', sammlungId)
    .select('id');
  if (error) {
    if (error.code === '42703' || error.code === 'PGRST204') {
      throw new Error('Titelbilder gehen erst, wenn das Datenbank-Update eingespielt ist');
    }
    throw error;
  }
  // Unter RLS aendert ein abgelehntes UPDATE null Zeilen, ohne Fehler.
  if (!data?.length) throw new Error('Diese Sammlung gehört nicht dir');
}

/** Was in einer Sammlung liegt — Beitraege bei Playlists, Storys bei Highlights. */
export async function sammlungInhalt(
  client: SupabaseClient,
  sammlungId: string
): Promise<Rasterkachel[]> {
  const { data, error } = await client
    .from('sammlung_inhalte')
    .select(
      `position, created_at,
       posts!post_id (id, kind, media_url, thumbnail_url, ki_generiert),
       stories!story_id (id, media_url)`
    )
    .eq('sammlung_id', sammlungId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;

  const stuecke = ((data ?? []) as any[])
    .map((z) =>
      z.posts
        ? kachel(z.posts)
        : z.stories
          ? // Bis Kasten 17 stand hier `mediaUri` — die Kachel liest aber
            // `mediaUrl`/`thumbnail` wie bei Beitraegen; jedes Highlight-Raster
            // zeigte darum nur Platzhalter.
            { id: z.stories.id, kind: 'story', mediaUrl: z.stories.media_url ?? null, thumbnail: null }
          : null
    )
    .filter(Boolean) as Rasterkachel[];

  return signiereMedien(client, stuecke);
}

/**
 * Die Storys eines Highlights, so wie der Story-Betrachter sie braucht
 * (Kasten 17.1).
 *
 * Henrik am 01.10.2026: „Die Highlights kannst du einfach komplett von
 * Instagram übernehmen." Bis dahin öffnete ein Highlight ein Raster aus
 * Kacheln — im fremden Profil nur einen Hinweis. Jetzt laufen die Storys im
 * vorhandenen Betrachter nacheinander ab; dafür reichen `sammlungInhalt`s
 * Kacheln nicht (kein Urheber, kein Medientyp, keine Bearbeitung).
 *
 * Lesen darf das jeder Angemeldete, der die Story sehen darf: die zweite
 * Leseregel `stories_im_highlight` (Schema 48) hebt den Ablauf auf, nicht
 * die Sichtbarkeit. Was die Datenbank nicht herausgibt, kommt als null und
 * fällt hier heraus.
 *
 * Gegenstück: GET /api/sammlung/:id/storys in web/server/app.js. Die Form
 * jeder Story legt gemeinsam/sammlungen.js fest (alsHighlightStory).
 */
export async function highlightStorys(
  client: SupabaseClient,
  sammlungId: string,
  ichId: string
): Promise<Story[]> {
  const abfrage = (spalten: string) =>
    client
      .from('sammlung_inhalte')
      .select(`position, created_at, stories!story_id (${spalten})`)
      .eq('sammlung_id', sammlungId)
      .not('story_id', 'is', null)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });

  const basis = 'id, user_id, media_url, media_type, caption, created_at, profiles!stories_user_id_fkey(name)';
  // G15-5: ki_generiert (Schema 171) für das KI-Label im Betrachter.
  let { data, error } = await abfrage(`${basis}, overlays, ki_generiert`);
  // Ohne das Story-Schema (Kasten 11) fehlt `overlays` — dann ohne.
  if (error && (error.code === '42703' || error.code === 'PGRST204' || /overlays/.test(error.message ?? ''))) {
    ({ data, error } = await abfrage(basis));
  }
  if (error) throw error;

  const zeilen = ((data ?? []) as any[]).map((z) => z.stories).filter(Boolean);
  if (!zeilen.length) return [];

  const { data: likes } = await inTeilen(zeilen.map((s: any) => s.id), (teil) => client
    .from('story_likes')
    .select('story_id')
    .eq('user_id', ichId)
    .in('story_id', teil));
  const gemocht = new Set<string>(((likes ?? []) as any[]).map((l) => l.story_id));

  const storys = zeilen.map(
    (z: any) => SammlungRegel.alsHighlightStory(z, { ichId, ichKennung: 'me', gemocht }) as unknown as Story
  );
  return signiereMedien(client, storys);
}

/**
 * Die eigenen Sammlungen einer Gattung — und ob ein bestimmtes Stück schon
 * darin liegt (Kasten 17.3: „Zu Playlist hinzufügen" / „Zu Highlight
 * hinzufügen" mit Häkchen).
 *
 * Gegenstück: GET /api/eigene/zuordnung in web/server/app.js.
 */
export async function sammlungenFuerStueck(
  client: SupabaseClient,
  ichId: string,
  art: 'playlist' | 'highlight',
  stueck: { postId?: string; storyId?: string }
): Promise<{ id: string; name: string; enthalten: boolean }[]> {
  const { data, error } = await client
    .from('sammlungen')
    .select('id, name')
    .eq('user_id', ichId)
    .eq('art', art)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const liste = (data ?? []) as { id: string; name: string }[];
  if (!liste.length) return [];

  let frage = client
    .from('sammlung_inhalte')
    .select('sammlung_id')
    .in('sammlung_id', liste.map((s) => s.id));
  frage = stueck.postId ? frage.eq('post_id', stueck.postId) : frage.eq('story_id', stueck.storyId!);
  const { data: drin, error: fehler } = await frage;
  if (fehler) throw fehler;
  const enthalten = new Set(((drin ?? []) as any[]).map((z) => z.sammlung_id));
  return liste.map((s) => ({ id: s.id, name: s.name, enthalten: enthalten.has(s.id) }));
}

/**
 * Neue Playlist bzw. neues Highlight anlegen und das Stück gleich hineinlegen
 * — „Neue Playlist" im Zuordnen-Blatt (Kasten 17.3).
 *
 * Wie ProfilContext.playlistAnlegen schreibt es beide Stellen: die alte
 * Namensliste in `profiles` (an ihr hängt noch die Rückfalltür der Kreise)
 * und die Zeile in `sammlungen`. Steht der Name schon in der alten Liste,
 * aber ohne Zeile, heilt es das, statt abzubrechen.
 */
export async function neueSammlungMit(
  client: SupabaseClient,
  ichId: string,
  art: 'playlist' | 'highlight',
  name: string,
  stueck: { postId?: string; storyId?: string }
): Promise<Sammlung> {
  const sauber = name.trim();
  if (!sauber) throw new Error('Ohne Namen geht das nicht');
  const spalte = art === 'highlight' ? 'highlights' : 'playlists';
  try {
    await profilListe(client, ichId, spalte, sauber);
  } catch (e: any) {
    // „gibt es schon" in der Namensliste ist hier kein Abbruch — entscheidend
    // ist die Zeile in `sammlungen`, und die prüft sammlungAnlegen.
    if (!/gibt es schon/.test(e?.message ?? '')) throw e;
  }
  const neu = await sammlungAnlegen(client, ichId, art, sauber);
  await inSammlung(client, neu.id, stueck);
  return { ...neu, anzahl: 1 };
}

/**
 * Eine Sammlung anlegen.
 *
 * Der Name muss neu sein. Die Datenbank sagt das ohnehin (unique auf
 * Nutzer + Gattung + Name); hier steht es nur, damit die Meldung auf
 * Deutsch ankommt statt als Postgres-Code.
 */
export async function sammlungAnlegen(
  client: SupabaseClient,
  ichId: string,
  art: 'playlist' | 'highlight',
  name: string
): Promise<Sammlung> {
  const sauber = name.trim();
  if (!sauber) throw new Error('Ohne Namen geht das nicht');

  const { data, error } = await client
    .from('sammlungen')
    .insert({ user_id: ichId, art, name: sauber })
    .select('id, art, name')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(
        art === 'highlight' ? 'Dieses Highlight gibt es schon' : 'Diese Playlist gibt es schon'
      );
    }
    throw error;
  }
  return { id: data.id, art: data.art, name: data.name, anzahl: 0, bild: null };
}

/**
 * Etwas in eine Sammlung legen.
 *
 * Ob Beitrag oder Story richtig ist, entscheidet die Gattung der Sammlung —
 * geprueft im Ausloeser in der Datenbank, nicht hier. Eine zweite Pruefung
 * an dieser Stelle waere eine zweite Wahrheit, und die beiden wuerden
 * auseinanderlaufen.
 */
export async function inSammlung(
  client: SupabaseClient,
  sammlungId: string,
  stueck: { postId?: string; storyId?: string }
): Promise<void> {
  const { error } = await client.from('sammlung_inhalte').insert({
    sammlung_id: sammlungId,
    post_id: stueck.postId ?? null,
    story_id: stueck.storyId ?? null,
  });
  if (error) {
    if (error.code === '23505') throw new Error('Das liegt schon in dieser Sammlung');
    throw error;
  }
}

/**
 * Eine ganze Sammlung loeschen.
 *
 * Der Inhalt faellt per `on delete cascade` mit — die Beitraege und Storys
 * selbst bleiben stehen, es verschwindet nur die Zuordnung.
 */
export async function sammlungLoeschen(
  client: SupabaseClient,
  sammlungId: string
): Promise<void> {
  // Wie in ausSammlung: unter Row Level Security loescht ein abgelehntes
  // DELETE null Zeilen und meldet keinen Fehler. Gezaehlt wird, was weg ist.
  const { data, error } = await client
    .from('sammlungen')
    .delete()
    .eq('id', sammlungId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Diese Sammlung liess sich nicht loeschen');
}

/** Etwas wieder herausnehmen. */
export async function ausSammlung(
  client: SupabaseClient,
  sammlungId: string,
  stueck: { postId?: string; storyId?: string }
): Promise<void> {
  let frage = client.from('sammlung_inhalte').delete().eq('sammlung_id', sammlungId);
  frage = stueck.postId ? frage.eq('post_id', stueck.postId) : frage.eq('story_id', stueck.storyId!);

  // Bei Row Level Security loescht ein abgelehntes DELETE null Zeilen und
  // meldet keinen Fehler. Deshalb wird zurueckgegeben, was wirklich weg ist.
  const { data, error } = await frage.select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Das liess sich nicht herausnehmen');
}

async function beitragReaktion(client: SupabaseClient, beitragId: string, art: string): Promise<boolean> {
  const { data, error } = await client.rpc('beitrag_reaktion', { p_post: beitragId, p_art: art });
  if (error) throw error;
  return !!data;
}
export function dislike(client: SupabaseClient, ichId: string, beitragId: string) {
  return beitragReaktion(client, beitragId, 'dislike');
}
