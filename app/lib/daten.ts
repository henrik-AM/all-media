/**
 * All Media — Inhalte aus Supabase.
 *
 * Das ist die einzige Stelle, an der die App Inhalte herholt. Es gibt keine
 * Beispieldaten mehr, aus denen sie ersatzweise lesen könnte: bis zum
 * 31.08.2026 lasen sechsundzwanzig Dateien aus `app/mocks/index.ts`, während
 * die Website ihre eigene Kopie derselben Daten im Server hatte. Zwei
 * Bestände, die auseinander liefen — genau das sollte hier aufhören.
 *
 * Die Website hat ihre Fassung in web/server/supabase-api.js. Beide fragen
 * dasselbe ab und formen es gleich um; app/test/_gleichstand.js vergleicht
 * das Ergebnis beider Seiten und schlägt an, wenn sie abweichen.
 *
 * Die Spaltennamen folgen SUPABASE_SCHEMA.sql bis SUPABASE_SCHEMA_6. Sie frei
 * zu erfinden führt dazu, dass jede Abfrage still fehlschlägt.
 */

import type { Standortanfrage, Stimme } from '../../gemeinsam/chatkarten';
import { SupabaseClient } from '@supabase/supabase-js';
import { signiereMedien } from './medien';
const Beitragschema = require('../../gemeinsam/beitragschema') as typeof import('../../gemeinsam/beitragschema');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const FolgeRegel = require('../../gemeinsam/folgen') as typeof import('../../gemeinsam/folgen');
import { SUPABASE_CONFIG } from '../constants/supabase';
import {
  Chat,
  Clip,
  Comment,
  Community,
  Contact,
  Hashtag,
  Insight,
  InsightStatus,
  InsightStreak,
  Message,
  Mitteilung,
  Place,
  Post,
  Profile,
  Sichtbarkeit,
  Sound,
  Spende,
  Story,
  Umfrage,
  User,
  Video,
} from '../types';

/*
 * Die Spaltenlisten stehen in ../../gemeinsam/spalten.js — einmal fuer App
 * und Website. Vorher standen sie hier und in web/server/supabase-api.js
 * doppelt; dort ist genau deshalb `is_locked, notifications_off` verloren
 * gegangen. Warum `phone` nicht dabei ist, steht in der gemeinsamen Datei.
 */
import {
  BEITRAG_SPALTEN,
  CHATMITGLIED_SPALTEN,
  NACHRICHT_SPALTEN,
  PROFIL_SPALTEN,
} from '../../gemeinsam/spalten';
/*
 * Die Reihenfolge des Feeds — ebenfalls einmal fuer App und Website. Die
 * Punkte rechnet `feed_rang()` (Schema 51), aus Punkten eine Reihenfolge zu
 * machen steht in ../../gemeinsam/rang.js.
 */
import { neulingsliste, ordnenJeArt, punktekarte } from '../../gemeinsam/rang';
/*
 * Kasten 24 „Feed steuern": die eigenen Einträge werden zu einem Faktor je
 * Beitrag (gemeinsam/lenkung.js), rang.js legt ihn auf die Punkte. Dieselbe
 * Rechnung in web/server/supabase-api.js.
 */
// Als require und nicht als import: test/_modulquelle.js setzt dafuer
// globalThis.Lenkung ein, ein umbenannter ESM-Import („as") ueberstuende das
// nicht. Und kein Import aus './lenkung' — das Zusammenlegen dort kennt nur
// './medien' und './krypto'; deshalb steht ladeLenkung hier in der Datei.
const Lenkung = require('../../gemeinsam/lenkung') as typeof import('../../gemeinsam/lenkung');
// Kasten 1.3 (Nachtrag 10.10.2026): Pronomen und Links — gemeinsam mit der Website.
const Profilfelder = require('../../gemeinsam/profilfelder') as typeof import('../../gemeinsam/profilfelder');
// Nachtrag 4.3b: Antworten auf Kommentare (Fäden, fehlende Spalten vor Schema 92).
const Kommentar = require('../../gemeinsam/kommentar') as typeof import('../../gemeinsam/kommentar');
// Kästen 28/9 und 15: Mitgliederzahl, Beitrittsanfragen (Schema 97).
const Beitritt = require('../../gemeinsam/beitritt') as typeof import('../../gemeinsam/beitritt');
// Kästen 28/10.2 und 16: Community und Unterthema erstellen (Schema 99).
const Erstellen = require('../../gemeinsam/erstellen') as typeof import('../../gemeinsam/erstellen');
// Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je Bereich.
const BlockRegel = require('../../gemeinsam/blockieren') as typeof import('../../gemeinsam/blockieren');
import type { BlockBereich } from '../../gemeinsam/blockieren';
import { aufschliessen, meinSchluessel } from './krypto';

/** Die Oberfläche erkennt einen selbst an der Kennung „me". */
export const ICH = 'me';

// ============================================================================
// Zeit
// ============================================================================

/**
 * Aus „vor wie langer Zeit" wird der Text, den der Prototyp zeigt.
 *
 * Gespeichert ist immer der Zeitpunkt, nie der Text. Sonst stünde in einem
 * halben Jahr noch „vor 2 Tagen" an einem uralten Beitrag.
 */
export function zeitText(zeitpunkt?: string | null): string {
  if (!zeitpunkt) return '';
  const minuten = Math.max(0, Math.floor((Date.now() - new Date(zeitpunkt).getTime()) / 60000));
  if (minuten < 1) return 'gerade eben';
  if (minuten < 60) return `vor ${minuten} min`;
  const stunden = Math.floor(minuten / 60);
  if (stunden < 24) return `vor ${stunden} h`;
  const tage = Math.floor(stunden / 24);
  if (tage === 1) return 'vor 1 Tag';
  if (tage < 7) return `vor ${tage} Tagen`;
  const wochen = Math.floor(tage / 7);
  if (wochen < 5) return `vor ${wochen} W`;
  return `vor ${Math.floor(tage / 30)} M`;
}

/** Uhrzeit für die Chatliste: heute „14:32", gestern „Gestern", davor „Mo". */
export function chatZeit(zeitpunkt?: string | null): string {
  if (!zeitpunkt) return '';
  const d = new Date(zeitpunkt);
  const jetzt = new Date();
  const tageZurueck = Math.floor((jetzt.getTime() - d.getTime()) / 86400000);
  if (d.toDateString() === jetzt.toDateString()) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (tageZurueck < 2) return 'Gestern';
  if (tageZurueck < 7) return ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()];
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}

// ============================================================================
// Menschen
// ============================================================================

/*
 * "spende" steht als JSON in einer Textspalte — so schreibt es der Server
 * (web/server/sync-handlers.js). Beim Lesen muss daraus wieder ein Objekt
 * werden, sonst greift die Oberflaeche auf spende.titel eines Strings zu.
 *
 * Ein kaputter Eintrag darf nicht den ganzen Ladevorgang mitnehmen: dann
 * lieber nichts als ein Absturz beim Aufbau des Profils.
 */
function jsonOderNull(wert: unknown): any {
  if (!wert) return null;
  if (typeof wert === 'object') return wert;
  try {
    return JSON.parse(String(wert));
  } catch {
    return null;
  }
}

export interface PersonZahlen {
  followers: number;
  following: number;
  beitraege: number;
}

/*
 * Eine Zeile aus `profiles` (PROFIL_SPALTEN) wird zu Person und Profil —
 * gemeinsam für ladeNutzer (die ersten 500) und ladePerson (eine einzelne,
 * nachgeladen beim Öffnen).
 */
function personAusZeile(
  zeile: any,
  z: any,
  ichId: string,
  phone: string | undefined,
  avatar: string | undefined,
  zusatz?: { pronomen: string; links: unknown }
): { user: User; profile: Profile } {
  const schluessel = zeile.id === ichId ? ICH : zeile.id;
  return {
    user: {
      id: schluessel,
      name: zeile.name,
      handle: zeile.handle,
      status: zeile.status ?? 'offline',
      about: zeile.about ?? '',
      phone,
      color: zeile.color ?? undefined,
      // Bestaendige Form; unterschrieben wird mit allem anderen in
      // ladeAlles bzw. ladePerson (signiereMedien).
      avatar,
      privat: Boolean(zeile.privat),
      bildMessenger: zeile.bild_messenger !== false,
      bildProfil: zeile.bild_profil !== false,
    },
    profile: {
      userId: schluessel,
      bio: zeile.bio ?? '',
      link: zeile.link ?? '',
      pronomen: zusatz?.pronomen ?? '',
      links: Profilfelder.linksAus({ links: zusatz?.links, link: zeile.link }),
      spende: jsonOderNull(zeile.spende),
      posts: Number(z?.beitraege ?? zeile.beitraege_basis ?? 0),
      followers: Number(z?.followers ?? zeile.followers_basis ?? 0),
      following: Number(z?.following ?? zeile.following_basis ?? 0),
      isFollowing: false, // wird aus `follows` gefüllt
      highlights: zeile.highlights ?? [],
      playlists: zeile.playlists ?? [],
    },
  };
}


/**
 * E16-6 (Q25–Q27, Schema 150): Profiltexte und Profilbild-Freigabe je Bereich.
 *
 * `about` (Messenger-Info) und `bio` (Profiltext Videos/Communitys) liest kein
 * Client mehr direkt; `profil_texte()` gibt sie nur heraus, wenn die
 * Einstellung „Info sichtbar für“ der Person mich zulässt, und sagt dazu, ob
 * ich ihr Profilbild im Messenger bzw. im Profil sehen darf. In Blöcken zu
 * 500 (Grenze der Funktion: 1000). Fehler → leere Texte, Bild nach Standard;
 * die Datenbank unterschreibt das Bild ohnehin nur, wenn es erlaubt ist.
 */
export async function ladeProfilTexte(
  client: SupabaseClient,
  ids: string[]
): Promise<Map<string, { about: string; bio: string; bildMessenger: boolean; bildProfil: boolean }>> {
  const raus = new Map<string, { about: string; bio: string; bildMessenger: boolean; bildProfil: boolean }>();
  const ziele = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ziele.length; i += 500) {
    const frage = () => client.rpc('profil_texte', { p_ids: ziele.slice(i, i + 500) });
    let { data, error } = await frage();
    if (error) ({ data, error } = await frage());
    if (error) {
      console.error('Profiltexte laden fehlgeschlagen:', error.message);
      continue;
    }
    for (const z of (data ?? []) as any[]) {
      raus.set(z.id, {
        about: z.about ?? '',
        bio: z.bio ?? '',
        bildMessenger: z.bild_messenger !== false,
        bildProfil: z.bild_profil !== false,
      });
    }
  }
  return raus;
}

const EIGENE_TEXTE_FEHLEN = 'Dein Profil ließ sich nicht vollständig laden';

/** Zeile aus `profiles` um Texte und Bild-Freigaben ergänzen (E16-6). */
function mitTexten(zeile: any, texte: Map<string, { about: string; bio: string; bildMessenger: boolean; bildProfil: boolean }>) {
  const t = texte.get(zeile.id);
  return { ...zeile, about: t?.about ?? '', bio: t?.bio ?? '', bild_messenger: t?.bildMessenger ?? true, bild_profil: t?.bildProfil ?? true };
}

export async function ladeNutzer(
  client: SupabaseClient,
  ichId: string
): Promise<{ users: Record<string, User>; profile: Record<string, Profile> }> {
  // Fund 1: die Nummern kommen getrennt — die eigene aus `mein_profil()`, die
  // der Kontakte aus `meine_kontaktnummern()` (nur beidseitige Kontakte).
  const [{ data, error }, { data: zahlen }, { data: ich }, { data: nummern }, bilder] = await Promise.all([
    // Fest sortiert, damit alle Abfragen dieselben 500 treffen.
    client.from('profiles').select(PROFIL_SPALTEN).order('id').limit(500),
    client.from('profile_zahlen').select('id, followers, following, beitraege').order('id').limit(500),
    client.rpc('mein_profil'),
    client.rpc('meine_kontaktnummern'),
    ladeProfilbilder(client),
  ]);
  if (error) throw error;
  const [zusatz, texte] = await Promise.all([
    ladeProfilZusatz(client),
    ladeProfilTexte(client, [...((data ?? []) as any[]).map((z) => z.id), ichId]),
  ]);
  /*
   * Ohne die eigenen Texte gilt nichts als geladen: „Profil bearbeiten“ zeigte sonst
   * eine leere Biografie und speicherte sie so (Codex, OF Allein 21).
   */
  if (!texte.has(ichId)) throw new Error(EIGENE_TEXTE_FEHLEN);

  const nummerVon = (id: string): string | undefined =>
    (id === ichId ? (ich as any)?.phone : (nummern as any)?.[id]) || undefined;

  const zahlenNach = new Map((zahlen ?? []).map((z: any) => [z.id, z]));
  const users: Record<string, User> = {};
  const profile: Record<string, Profile> = {};

  for (const zeile of (data ?? []) as any[]) {
    const eintrag = personAusZeile(mitTexten(zeile, texte), zahlenNach.get(zeile.id), ichId, nummerVon(zeile.id), bilder.get(zeile.id), zusatz.get(zeile.id));
    users[eintrag.user.id] = eintrag.user;
    profile[eintrag.user.id] = eintrag.profile;
  }

  /*
   * Das eigene Konto gehört immer dazu (26.12.2026): Lag es hinter den 500,
   * fehlten Name, Bild und Biografie, und „Profil bearbeiten“ ging nie auf.
   */
  if (!users[ICH]) {
    const eigen = await ladePerson(client, ichId, ICH);
    if (eigen) {
      users[ICH] = { ...eigen.user, ...((ich as any)?.phone ? { phone: (ich as any).phone } : {}) };
      profile[ICH] = eigen.profile;
    }
  }

  return { users, profile };
}

/**
 * Eine einzelne Person nachladen — für Profile außerhalb der ersten 500
 * aus ladeNutzer (Codex-Fund 05.11.2026: Suchtreffer und Mitglieder
 * öffneten sonst „Profil nicht verfügbar").
 *
 * Dieselben Spalten wie ladeNutzer (Schema 23: kein `*`), dieselbe
 * Zeilenregel — was RLS nicht zeigt, kommt als `null` zurück. Das Bild
 * nachsichtig wie ladeProfilbilder, die Nummer wie dort nur für Kontakte.
 * Wirft bei einem echten Fehler, damit der Bildschirm Laden und Fehler
 * auseinanderhalten kann.
 */
export async function ladePerson(
  client: SupabaseClient,
  ichId: string,
  userId: string
): Promise<{ user: User; profile: Profile } | null> {
  const ziel = userId === ICH ? ichId : userId;
  const [{ data, error }, { data: z }, { data: bild }, { data: folge }, { data: nummern }] = await Promise.all([
    client.from('profiles').select(PROFIL_SPALTEN).eq('id', ziel).maybeSingle(),
    client.from('profile_zahlen').select('id, followers, following, beitraege').eq('id', ziel).maybeSingle(),
    client.from('profiles').select('id, avatar_url').eq('id', ziel).maybeSingle(),
    // Kasten 6.7 (E16-6): `angenommen` mitlesen — eine offene Anfrage ist kein „Gefolgt“.
    client.from('follows').select('followee_id, angenommen').eq('follower_id', ichId).eq('followee_id', ziel).maybeSingle(),
    client.rpc('meine_kontaktnummern'),
  ]);
  if (error) throw error;
  if (!data) return null;
  const [zusatz, texte] = await Promise.all([ladeProfilZusatz(client, [ziel]), ladeProfilTexte(client, [ziel])]);
  if (ziel === ichId && !texte.has(ziel)) throw new Error(EIGENE_TEXTE_FEHLEN);
  const eintrag = personAusZeile(
    mitTexten(data, texte),
    z,
    ichId,
    ((nummern as any)?.[ziel] as string | undefined) || undefined,
    ((bild as any)?.avatar_url as string | undefined) || undefined,
    zusatz.get(ziel)
  );
  const folgeZustand = FolgeRegel.ausZeile(folge as any);
  eintrag.profile.isFollowing = folgeZustand === 'gefolgt';
  eintrag.profile.angefragt = folgeZustand === 'angefragt';
  return signiereMedien(client, eintrag);
}

/**
 * Mehrere Personen auf einmal nachladen — für Listen (Follower, Gefolgt),
 * in denen Menschen außerhalb der ersten 500 aus ladeNutzer stehen
 * (Codex-Fund Runde 2, 05.11.2026: sie fielen bisher still aus der Liste).
 *
 * Dieselben Spalten und dieselbe Zeilenregel wie ladePerson. In Blöcken
 * zu höchstens 100 IDs, damit `.in()` die Adresse nicht sprengt. Wer nicht
 * zurückkommt (RLS, gelöscht), fehlt im Ergebnis. Wirft bei einem echten
 * Fehler der Profilabfrage; Bild und Zahlen sind nachsichtig.
 */
export async function ladePersonen(
  client: SupabaseClient,
  ichId: string,
  ids: string[]
): Promise<{ users: Record<string, User>; profile: Record<string, Profile> }> {
  const users: Record<string, User> = {};
  const profile: Record<string, Profile> = {};
  const ziele = [...new Set(ids.map((id) => (id === ICH ? ichId : id)).filter(Boolean))];
  if (!ziele.length) return { users, profile };

  const { data: nummern } = await client.rpc('meine_kontaktnummern');
  for (let i = 0; i < ziele.length; i += 100) {
    const teil = ziele.slice(i, i + 100);
    const [{ data, error }, { data: zahlen }, { data: bilder }, { data: folgen }] = await Promise.all([
      client.from('profiles').select(PROFIL_SPALTEN).in('id', teil),
      client.from('profile_zahlen').select('id, followers, following, beitraege').in('id', teil),
      client.from('profiles').select('id, avatar_url').in('id', teil),
      client.from('follows').select('followee_id, angenommen').eq('follower_id', ichId).in('followee_id', teil),
    ]);
    if (error) throw error;
    const [zusatz, texte] = await Promise.all([ladeProfilZusatz(client, teil), ladeProfilTexte(client, teil)]);
    const zahlenNach = new Map(((zahlen ?? []) as any[]).map((z) => [z.id, z]));
    const bildNach = new Map(((bilder ?? []) as any[]).map((b) => [b.id, b.avatar_url]));
    // Kasten 6.7 (E16-6): angenommen und offen getrennt.
    const stand = FolgeRegel.teilen((folgen ?? []) as any[]);
    const gefolgt = new Set(stand.gefolgt);
    const angefragt = new Set(stand.angefragt);
    for (const zeile of (data ?? []) as any[]) {
      const eintrag = personAusZeile(
        mitTexten(zeile, texte),
        zahlenNach.get(zeile.id),
        ichId,
        ((nummern as any)?.[zeile.id] as string | undefined) || undefined,
        (bildNach.get(zeile.id) as string | undefined) || undefined,
        zusatz.get(zeile.id)
      );
      eintrag.profile.isFollowing = gefolgt.has(zeile.id);
      eintrag.profile.angefragt = angefragt.has(zeile.id);
      users[eintrag.user.id] = eintrag.user;
      profile[eintrag.user.id] = eintrag.profile;
    }
  }
  return signiereMedien(client, { users, profile });
}

/*
 * Die Profilbilder (Kasten 12.5) — getrennt und nachsichtig geladen.
 *
 * `avatar_url` kommt erst mit SUPABASE_SCHEMA_69_profilbild.sql. Stuende die
 * Spalte in PROFIL_SPALTEN, schluege bis zum Einspielen jede Profilabfrage
 * fehl (Schema 23: nicht freigegebene Spalten sind ein Fehler, kein null).
 * So fehlen hoechstens die Bilder, und es bleibt bei den Initialen.
 * Gegenstueck: profilbilder() in web/server/supabase-api.js.
 */
export async function ladeProfilbilder(client: SupabaseClient): Promise<Map<string, string>> {
  const karte = new Map<string, string>();
  const { data, error } = await client.from('profiles').select('id, avatar_url').not('avatar_url', 'is', null).order('id').limit(500);
  if (error) return karte;
  for (const z of (data ?? []) as any[]) if (z.avatar_url) karte.set(z.id, z.avatar_url);
  return karte;
}

/*
 * Pronomen und Links (Kasten 1.3, Nachtrag 10.10.2026) — getrennt und
 * nachsichtig geladen, aus demselben Grund wie die Profilbilder darüber:
 * beide Spalten kommen erst mit SUPABASE_SCHEMA_88_profilseite.sql. Stuenden
 * sie in PROFIL_SPALTEN, fiele bis zum Einspielen das ganze Laden des Profils
 * um (Schema 23_audit: eine ungewaehrte Spalte laesst das select scheitern).
 * So fehlen hoechstens Pronomen und Zusatzlinks. Gegenstueck:
 * profilZusatz() in web/server/supabase-api.js.
 */
export async function ladeProfilZusatz(
  client: SupabaseClient,
  ids?: string[]
): Promise<Map<string, { pronomen: string; links: unknown }>> {
  const karte = new Map<string, { pronomen: string; links: unknown }>();
  try {
    let q = client.from('profiles').select('id, pronomen, links');
    q = ids ? q.in('id', ids) : q.order('id').limit(500);
    const { data, error } = await q;
    if (error) return karte;
    for (const z of (data ?? []) as any[]) karte.set(z.id, { pronomen: z.pronomen ?? '', links: z.links });
  } catch {
    /* Netz weg — dann eben ohne */
  }
  return karte;
}

export async function ladeGefolgt(client: SupabaseClient, ichId: string): Promise<string[]> {
  return (await ladeFolgeStand(client, ichId)).gefolgt;
}

/**
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): seit Schema 150 ist eine
 * Zeile in `follows` erst mit `angenommen` ein Folgen. Offene eigene Anfragen
 * (ich → X) stehen getrennt in `angefragt`, damit der Knopf „Angefragt“ zeigt
 * und nicht „Gefolgt“. Gegenstück: ladeFolgen() in web/server/supabase-api.js.
 */
export async function ladeFolgeStand(
  client: SupabaseClient,
  ichId: string
): Promise<{ gefolgt: string[]; angefragt: string[] }> {
  const { data, error } = await client.from('follows').select('followee_id, angenommen').eq('follower_id', ichId);
  if (error) throw error;
  return FolgeRegel.teilen((data ?? []) as any[]);
}

/**
 * An mich gerichtete offene Folgeanfragen (X → ich, nicht angenommen) — für
 * „Einstellungen → Folgeanfragen“. Neueste zuerst. Die Zeilen sehen laut
 * Regel „Folgen lesen“ (Schema 150) nur die beiden Beteiligten.
 */
export async function ladeFolgeanfragen(client: SupabaseClient, ichId: string): Promise<string[]> {
  const { data, error } = await client
    .from('follows')
    .select('follower_id, created_at')
    .eq('followee_id', ichId)
    .eq('angenommen', false)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as any[]).map((f) => f.follower_id);
}

/**
 * Wer folgt dieser Person — und wem folgt sie?
 *
 * Bis zum 02.09.2026 stand in `FollowersScreen` und `FollowingScreen` eine
 * feste Liste im Code: u1 bis u5 als Follower, u2 bis u6 als Gefolgte, bei
 * jeder Person dieselben. Auf der Website war es das Gegenstück davon —
 * `openFollowerList` las `state.users.followers`, eine Eigenschaft, die
 * niemand je gesetzt hat, und zeigte deshalb immer „Noch niemand". Die Zahl
 * über der Liste kam aus `profile_zahlen` und war echt; nur die Namen
 * darunter hatten damit nichts zu tun.
 *
 * `follows` ist für alle Angemeldeten lesbar, die Liste braucht also keinen
 * Umweg. Die eigene Kennung kommt als `ICH` zurück, weil die Bildschirme
 * ihre Nutzer unter diesem Schlüssel führen.
 */
export async function ladeFolgeListe(
  client: SupabaseClient,
  ichId: string,
  userId: string,
  art: 'follower' | 'gefolgt'
): Promise<string[]> {
  const ziel = userId === ICH ? ichId : userId;
  const [gesucht, gegeben] =
    art === 'follower' ? ['follower_id', 'followee_id'] : ['followee_id', 'follower_id'];

  // Kasten 6.7 (E16-6): offene Folgeanfragen gehören nicht in die Listen.
  const { data, error } = await client.from('follows').select(gesucht).eq(gegeben, ziel).eq('angenommen', true);
  if (error) throw error;

  return (data ?? []).map((f: any) => (f[gesucht] === ichId ? ICH : f[gesucht]));
}

export async function ladeKontakte(client: SupabaseClient, ichId: string): Promise<Contact[]> {
  const { data, error } = await client
    .from('contacts')
    .select(
      'contact_id, status, spitzname, notiz, created_at, geburtstag, email, adresse, firma,' +
      ' profiles!contacts_contact_id_fkey(name)'
    )
    .eq('user_id', ichId);
  if (error) throw error;

  /*
   * Fund 1: `phone` laesst sich hier nicht mehr mitlesen — die Einbettung
   * greift auf `profiles` zu, und die Spalte ist fuer `authenticated`
   * gesperrt. Die Nummern kommen aus `meine_kontaktnummern()`, das nur die
   * beidseitigen Kontakte herausgibt.
   */
  const [{ data: nummern }, texte] = await Promise.all([
    client.rpc('meine_kontaktnummern'),
    // E16-6 (Q26/Q27): die Info nur, wenn die Einstellung der Person mich zulässt.
    ladeProfilTexte(client, ((data ?? []) as any[]).map((k) => k.contact_id)),
  ]);

  /*
   * Der Spitzname geht vor. Henrik, 07.09.2026: "Kontaktinfo-Änderungen (z.B.
   * Name) speichern/synchronisieren nicht." Wer einen Kontakt umbenennt, will
   * ihn ueberall so sehen — in der Kontaktliste, in der Chatliste und im
   * Chatkopf. Deshalb steht die Regel hier, an der einen Stelle, an der die
   * Kontakte entstehen, und nicht in jedem Bildschirm noch einmal.
   * Gleiche Regel in web/server/supabase-api.js.
   */
  return (data ?? []).map((k: any) => ({
    id: k.contact_id,
    name: k.spitzname || k.profiles?.name || '',
    status: k.status,
    about: texte.get(k.contact_id)?.about ?? '',
    phone: (nummern ?? {})[k.contact_id] ?? undefined,
    notiz: k.notiz ?? undefined,
    spitzname: k.spitzname ?? undefined,
    profilname: k.profiles?.name ?? undefined,
    seit: k.created_at ?? undefined,
    geburtstag: k.geburtstag ?? undefined,
    email: k.email ?? undefined,
    adresse: k.adresse ?? undefined,
    firma: k.firma ?? undefined,
  }));
}

/**
 * Blockiert, stummgeschaltet, markierte Nachrichten, Lieblingskontakte.
 *
 * Vier Listen, die bisher nur im Arbeitsspeicher lagen und nach jedem
 * Neustart wieder leer waren — und die die Website gar nicht kannte.
 */
export async function ladeEigeneListen(client: SupabaseClient, ichId: string) {
  const [{ data: blocks }, { data: mutes }, { data: sterne }, { data: kanalSterne }] =
    await Promise.all([
      // Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): mit Bereich (Schema 149).
      client.from('blocks').select('blocked_user_id, bereich').eq('user_id', ichId),
      client.from('mutes').select('muted_user_id').eq('user_id', ichId),
      client.from('message_stars').select('message_id').eq('user_id', ichId),
      // Sterne in Unterthemen (Schema 198). Fehlt die Tabelle noch, bleiben nur sie weg.
      client.from('kanalnachricht_sterne').select('message_id').eq('user_id', ichId),
    ]);

  const blockiertIn = BlockRegel.ausZeilen((blocks ?? []) as any[]);
  return {
    // In irgendeinem Bereich blockiert — wie bisher. Je Bereich: blockiertIn.
    blockiert: Object.keys(blockiertIn),
    blockiertIn,
    stummgeschaltet: (mutes ?? []).map((m: any) => m.muted_user_id) as string[],
    markierte: [...(sterne ?? []), ...(kanalSterne ?? [])].map((s: any) => s.message_id) as string[],
  };
}

// ============================================================================
// Chats
// ============================================================================

/**
 * Der Anfragezustand aus der Sicht des Lesenden.
 *
 * Dieselbe Umrechnung steht in web/server/supabase-api.js. Wer eine aendert,
 * aendert beide — sonst sperrt die eine Oberflaeche das Eingabefeld und die
 * andere nicht.
 */
export function anfrageZustand(
  chat: { anfrage_zustand?: string | null; anfrage_von?: string | null },
  ichId: string
): 'pending' | 'accepted' | 'incoming' | 'declined' {
  const zustand = chat.anfrage_zustand ?? 'offen';
  if (zustand === 'wartet') return chat.anfrage_von === ichId ? 'pending' : 'incoming';
  if (zustand === 'abgelehnt' && chat.anfrage_von === ichId) return 'declined';
  return 'accepted';
}

/**
 * Die Messenger-Anfrage aus einem Community-Chat, aus der Sicht des Lesenden
 * (Schema 57). Wer abgelehnt hat, sieht wieder „keine" — fragen darf er
 * später selbst. Dieselbe Umrechnung steht in web/server/supabase-api.js.
 */
export function messengerAnfrageZustand(
  chat: { messenger_anfrage?: string | null; messenger_anfrage_von?: string | null },
  ichId: string
): 'keine' | 'gesendet' | 'eingegangen' | 'abgelehnt' | 'angenommen' {
  const zustand = chat.messenger_anfrage ?? 'keine';
  const vonMir = chat.messenger_anfrage_von === ichId;
  if (zustand === 'wartet') return vonMir ? 'gesendet' : 'eingegangen';
  if (zustand === 'abgelehnt') return vonMir ? 'abgelehnt' : 'keine';
  if (zustand === 'angenommen') return 'angenommen';
  return 'keine';
}

export async function ladeChats(
  client: SupabaseClient,
  ichId: string,
  bereich: 'messenger' | 'community' = 'messenger'
): Promise<Chat[]> {
  const { data, error } = await client
    .from('chat_members')
    .select(CHATMITGLIED_SPALTEN)
    .eq('user_id', ichId);
  if (error) throw error;

  const zeilen = (data ?? []).filter(
    (z: any) => z.chats && (z.chats.bereich ?? 'messenger') === bereich
  );
  if (zeilen.length === 0) return [];

  const ids = zeilen.map((z: any) => z.chat_id);

  /*
   * Letzte Nachricht und Mitglieder in zwei Abfragen statt in zweien pro Chat.
   *
   * Henrik, 07.09.2026: "Kontaktsortierung falsch (älterer Chat über
   * neuerem)" und "Chat-Vorschautext nicht synchron mit letzter echter
   * Nachricht."
   *
   * Hier stand eine gewoehnliche Abfrage auf messages mit .limit(500) — ueber
   * alle Chats zusammen. Ein vielbeschriebener Chat fuellte die Grenze allein,
   * und jeder aeltere bekam gar keine Zeile: ohne Vorschautext und mit
   * chats.updated_at als Sortierschluessel. Das ist genau der aeltere Chat,
   * der ueber dem neueren steht. Die Begruendung in voller Laenge steht in
   * SUPABASE_SCHEMA_32_letzte_nachricht.sql.
   *
   * `letzte_nachrichten` gibt je Chat genau die juengste Nachricht zurueck und
   * zieht den Zeitstrich `geleert_bis` gleich mit. Gleiche Regel in
   * web/server/supabase-api.js.
   */
  const [{ data: nachrichten, error: fN }, { data: mitglieder, error: fM }, { data: kontakte, error: fK }] =
    await Promise.all([
      client.rpc('letzte_nachrichten', { chat_ids: ids }),
      client.from('chat_members').select('chat_id, user_id').in('chat_id', ids),
      client.from('contacts').select('contact_id, status, spitzname').eq('user_id', ichId),
    ]);
  if (fN) throw fN;
  if (fM) throw fM;
  if (fK) throw fK;

  /*
   * Der Anfragezustand steht seit dem 03.09.2026 am Chat — aus den Kontakten
   * kommt nur noch der selbst vergebene Name (Schema 33). Er muss hier stehen
   * und nicht erst im Bildschirm: sonst hiesse dieselbe Person in der
   * Kontaktliste anders als in der Chatliste daneben.
   */
  const spitznamen = new Map<string, string>(
    (kontakte ?? [])
      .filter((k: any) => k.spitzname)
      .map((k: any) => [k.contact_id, k.spitzname as string])
  );

  // Ein geleerter Chat zeigt auch in der Liste keine Vorschau von vorher.
  // Gleiche Regel wie in web/server/supabase-api.js.
  const strichNach = new Map<string, string | null>(
    (zeilen as any[]).map((z) => [z.chat_id, z.geleert_bis ?? null])
  );

  const letzte = new Map<string, any>();
  for (const n of (nachrichten ?? []) as any[]) {
    const strich = strichNach.get(n.chat_id);
    if (strich && new Date(n.created_at) <= new Date(strich)) continue;
    if (!letzte.has(n.chat_id)) letzte.set(n.chat_id, n);
  }

  /*
   * Die Vorschau in der Chatliste muss mit aufgeschlossen werden.
   *
   * Ohne das stuende in der Liste bei jedem verschluesselten Chat eine leere
   * Zeile — der Chat selbst waere lesbar, die Uebersicht darueber nicht. Das
   * ist die Stelle, an der eine Verschluesselung sich zuerst als kaputte
   * Oberflaeche zeigt.
   *
   * Aufgeschlossen wird nur die jeweils letzte Nachricht je Chat, nicht die
   * bis zu fuenfhundert geladenen. Mehr braucht die Liste nicht.
   */
  const vorschauen = [...letzte.values()];
  if (vorschauen.some((n) => Number(n?.krypto) > 0)) {
    const meiner = await meinSchluessel(client, ichId);
    await aufschliessen(client, vorschauen, meiner);
  }
  /*
   * Nachtrag 11.10. (7.5): eine geteilte Karte als letzte Nachricht, deren
   * Beitrag gelöscht (Merker, Schema 93) oder für mich nicht sichtbar ist,
   * heißt auch in der Liste „Beitrag nicht mehr verfügbar". Gleiche Rechnung
   * in web/server/supabase-api.js (ladeChats).
   */
  const geteiltSichtbar = await Chatblase.geteiltSichtbar(
    client,
    [...new Set(vorschauen.map((n) => n?.shared_post_id).filter(Boolean) as string[])]
  );

  const mitgliederNach = new Map<string, string[]>();
  for (const m of (mitglieder ?? []) as any[]) {
    if (!mitgliederNach.has(m.chat_id)) mitgliederNach.set(m.chat_id, []);
    mitgliederNach.get(m.chat_id)!.push(m.user_id);
  }

  /*
   * Ein Zweiergespraech heisst wie das Gegenueber — und zwar auf beiden Seiten.
   *
   * chats.name wird beim Anlegen einmal festgeschrieben (chatMit in
   * aktionen.ts). Das geht nur fuer den auf, der den Chat angefangen hat: der
   * andere sieht seinen eigenen Namen. Aelteren Chats fehlt der Name ganz —
   * dann stand in der Liste nur ein Kreis und eine Uhrzeit.
   *
   * Deshalb kommt der Name zur Anzeigezeit aus dem Profil. Gleiche Regel in
   * web/server/supabase-api.js.
   */
  const gegenueberIds = [
    ...new Set(
      (zeilen as any[])
        .filter((z) => !z.chats.is_group)
        .map((z) => (mitgliederNach.get(z.chat_id) ?? []).find((u) => u !== ichId))
        .filter(Boolean) as string[]
    ),
  ];
  const namen = new Map<string, string>();
  if (gegenueberIds.length) {
    const { data: profile } = await client.from('profiles').select('id, name').in('id', gegenueberIds);
    for (const p of (profile ?? []) as any[]) namen.set(p.id, p.name);
  }

  return zeilen
    .map((z: any): Chat & { zeitpunkt?: string; archiviert?: boolean } => {
      const vorschau = letzte.get(z.chat_id);
      const andere = (mitgliederNach.get(z.chat_id) ?? []).filter((u) => u !== ichId);
      // Bei einem Zweiergespräch ist das Gegenüber die eine andere Person.
      const gegenueber = z.chats.is_group ? undefined : andere[0];
      return {
        id: z.chats.id,
        name: z.chats.is_group
          ? z.chats.name || 'Gruppe'
          : (gegenueber && (spitznamen.get(gegenueber) || namen.get(gegenueber))) ||
            z.chats.name ||
            'Chat',
        userId: gegenueber,
        requestState: anfrageZustand(z.chats, ichId),
        messengerAnfrage: messengerAnfrageZustand(z.chats, ichId),
        isGroup: Boolean(z.chats.is_group),
        memberIds: z.chats.is_group ? andere : undefined,
        // Ein Anrufeintrag traegt keinen Text (Schema 35) — ohne diese Zeile
        // stuende in der Chatliste nach einem Anruf gar nichts.
        preview: vorschau?.anruf_art
          ? vorschau.anruf_art === 'video'
            ? 'Videoanruf'
            : 'Sprachanruf'
          : /*
             * Kasten 16: die Story-Markierung hat absichtlich keinen Text
             * (Schema 75). Ohne diesen Zweig stuende in der Chatliste — und
             * bei einer Chat-Anfrage unter Communitys → Chats als einziger
             * Inhalt — eine leere Zeile. Gleiche Regel in
             * web/server/supabase-api.js.
             */
            ChatKarten.istAnfrage(vorschau)
            ? ChatKarten.anfrageVorschau(vorschau.sender_id === ichId)
            : StoryRegeln.istStoryHinweis(vorschau)
            ? StoryRegeln.storyHinweisVorschau(vorschau, vorschau.sender_id === ichId)
            : Chatblase.geteiltVorschau(vorschau, geteiltSichtbar) ?? ChatKarten.vorschau(vorschau?.text) ?? vorschau?.text ?? '',
        letzteNachricht: vorschau ? { id: vorschau.id, absender: vorschau.sender_id, zeit: vorschau.created_at } : undefined,
        previewMedia: vorschau?.media_type ?? undefined,
        time: chatZeit(vorschau?.created_at ?? z.chats.updated_at),
        unreadCount: z.is_read ? 0 : 1,
        muted: ChatEinstellungen.stummAktiv(z.is_muted, z.stumm_bis),
        stummBis: z.stumm_bis ?? undefined,
        datenschutz: Boolean(z.chats.datenschutz),
        archiviert: Boolean(z.is_archived),
        favorit: Boolean(z.is_favorite),
        /*
         * is_locked und notifications_off wurden seit jeher geladen
         * (CHATMITGLIED_SPALTEN) und hier weggeworfen. Der Wert stand in der
         * Datenbank, kam ueber die Leitung — und war nach dem naechsten Laden
         * weg. Gleiche Regel in web/server/supabase-api.js (ladeChats).
         */
        gesperrt: Boolean(z.is_locked),
        mitteilungenAus: Boolean(z.notifications_off),
        zeitpunkt: vorschau?.created_at ?? z.chats.updated_at,
      };
    })
    .sort(
      (a, b) => new Date(b.zeitpunkt ?? 0).getTime() - new Date(a.zeitpunkt ?? 0).getTime()
    );
}

/**
 * Die beiden Anfragezustände eines Chats, frisch aus der Datenbank.
 *
 * Die Chatliste ist ein Stand von ihrem letzten Laden. Antwortet das
 * Gegenüber danach, hat die Datenbank die Anfrage längst angenommen
 * (Schema 21, `chat_antwort_nimmt_an`), die geöffnete Liste aber sperrte
 * weiter mit „Warten auf Annahme …" (24.09.2026). Deshalb holt der Chat beim
 * Öffnen seinen Zustand selbst. Gleiche Abfrage in web/server/app.js
 * (/api/chats/:chatId/zustand).
 */
export async function ladeChatZustand(
  client: SupabaseClient,
  chatId: string,
  ichId: string
): Promise<{ requestState: Chat['requestState']; messengerAnfrage: Chat['messengerAnfrage'] } | null> {
  const { data, error } = await client
    .from('chats')
    .select('anfrage_zustand, anfrage_von, messenger_anfrage, messenger_anfrage_von')
    .eq('id', chatId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    requestState: anfrageZustand(data, ichId),
    messengerAnfrage: messengerAnfrageZustand(data, ichId),
  };
}

/**
 * Der „Stand" eines offenen Chats — ein paar hundert Byte statt des ganzen
 * Verlaufs (Kasten 27), mit Reaktionen (Kasten AF 1).
 *
 * Ein offener Chat fragt das alle INTERVALL_CHAT_MS ab und laedt den
 * Verlauf nur, wenn sich der Stand geaendert hat. Bis zum 06.10.2026 lud er
 * genau einmal beim Oeffnen — was danach geschrieben wurde, kam nicht an,
 * und B sah als letzte Nachricht eine aeltere als die, die A gerade
 * geschrieben hatte. Gleiche Abfrage in web/server/supabase-api.js
 * (ladeChatStand).
 *
 * Gibt null zurueck, wenn die Abfrage scheitert: dann bleibt der Bildschirm,
 * wie er ist, und der naechste Takt fragt wieder.
 */
export async function ladeChatStand(
  client: SupabaseClient,
  chatId: string,
  istKanal = false,
  schluesselId: string | null = null,
  kuvertIds: string[] = []
): Promise<string | null> {
  const { data, error } = istKanal
    ? await client
        .from('community_channel_messages')
        .select(ChatAbgleich.STAND_SPALTEN_KANAL)
        .eq('channel_id', chatId)
        .order('created_at', { ascending: false })
        .limit(ChatAbgleich.STAND_ZEILEN)
    : await client
        .from('messages')
        .select(ChatAbgleich.STAND_SPALTEN)
        .eq('chat_id', chatId)
        .order('created_at', { ascending: false })
        .limit(ChatAbgleich.STAND_ZEILEN);
  if (error) return null;
  const zeilen = (data ?? []) as any[];

  /*
   * Kasten AF 1: Reaktionen gehoeren zum Stand. Vorher aenderte eine
   * Reaktion ihn nicht — sie kam erst mit der naechsten Nachricht an.
   * Scheitert die Abfrage, zaehlen sie diesmal nicht mit (dann laedt der
   * naechste Takt einmal zu viel, nie zu wenig). Im Unterthema traegt die
   * Nachricht selbst den Stempel (reaktion_am, Schema 200).
   */
  const { data: reaktionen, error: reaktionsFehler } = istKanal || !zeilen.length ? { data: [], error: null } : await client
    .from('message_reactions')
    .select('message_id, user_id, emoji')
    .in('message_id', zeilen.map((z) => z.id));
  if (reaktionsFehler) return null;
  try {
    const { kuvertStandHolen } = require('../../gemeinsam/kryptodaten');
    return ChatAbgleich.stand(zeilen, (reaktionen ?? []) as any[]) +
      (istKanal ? '' : await kuvertStandHolen(client, schluesselId, kuvertIds));
  } catch { return null; }
}

/**
 * Der „Stand" der Chatliste: Mitgliedschaften und je Chat die juengste
 * Nachricht (Kasten 27). Aendert er sich, laedt die App die Chatlisten neu.
 * Gleiche Abfrage in web/server/supabase-api.js (ladeChatlistenStand).
 */
export async function ladeChatlistenStand(
  client: SupabaseClient,
  ichId: string
): Promise<string | null> {
  const { data: mitglieder, error } = await client
    .from('chat_members')
    .select('chat_id, is_read, is_archived, is_muted, notifications_off, is_locked, is_favorite, geleert_bis, stumm_bis')
    .eq('user_id', ichId);
  if (error) return null;
  const ids = (mitglieder ?? []).map((m: any) => m.chat_id);
  if (!ids.length) return ChatAbgleich.listenStand([], []);
  const { data: letzte, error: fehlerL } = await client
    .rpc('letzte_nachrichten', { chat_ids: ids })
    .select('chat_id, id, edited_at, deleted_at');
  if (fehlerL) return null;
  return ChatAbgleich.listenStand((mitglieder ?? []) as any[], (letzte ?? []) as any[]);
}

export interface Verlaufsstelle { id: string; zeitpunkt: string }

/** PostgREST-Filter „liegt davor“, bei gleicher Zeit entscheidet die Kennung. */
const vorStelle = (s: Verlaufsstelle) =>
  `created_at.lt."${s.zeitpunkt}",and(created_at.eq."${s.zeitpunkt}",id.lt.${s.id})`;

export async function ladeNachrichten(
  client: SupabaseClient,
  chatId: string,
  ichId: string,
  sicherung = false,
  /** Nur ältere als diese Nachricht (Kasten 3, Dezember 2026: Sprung und Suche über das Fenster hinaus). */
  vor?: Verlaufsstelle,
  streng = false
): Promise<Message[]> {
  // Wer den Chat geleert hat, sieht nichts von vorher — siehe
  // handleClearChat() in web/server/sync-handlers.js.
  const { data: mitgliedschaft, error: fehlerStrich } = await client
    .from('chat_members')
    .select('geleert_bis')
    .eq('chat_id', chatId)
    .eq('user_id', ichId)
    .maybeSingle();
  // Ohne den Strich stünde Geleertes wieder da: lieber gleich noch einmal laden.
  if (fehlerStrich) throw fehlerStrich;
  const strich = (mitgliedschaft as any)?.geleert_bis ?? null;

  /*
   * Die JUENGSTEN 500, nicht die aeltesten (Kasten 27, 06.10.2026). Hier
   * stand `ascending: true` mit `limit(500)`: ab der 501. Nachricht kam in
   * einem Chat nichts Neues mehr an, und der Verlauf endete bei einer
   * alten Nachricht. Absteigend holen, dann umdrehen. Gleiche Regel in
   * web/server/supabase-api.js.
   */
  const laden = (mitFrist: boolean) => {
    let abfrage = client
      .from('messages')
      .select(mitFrist ? NACHRICHT_SPALTEN + ', selbstloeschung_am' : NACHRICHT_SPALTEN)
      .eq('chat_id', chatId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(ChatAbgleich.VERLAUF_FENSTER);
    if (vor) abfrage = abfrage.or(vorStelle(vor));
    if (strich) abfrage = abfrage.gt('created_at', strich);
    if (sicherung) abfrage = abfrage.is('selbstloeschung_am', null).is('deleted_at', null);

    return abfrage;
  };
  let { data, error } = await laden(true);
  if (!sicherung && Chatblase.fehltSpalte(error, 'selbstloeschung_am')) {
    ({ data, error } = await laden(false));
  }
  if (error) throw error;

  const zeilen = ChatAbgleich.chronologisch((data ?? []) as any[]);

  /*
   * Bezug, Reaktionen und Namen in einem Zug nachladen.
   *
   * Die naheliegende Fassung waere, je Nachricht mit Bezug eine weitere
   * Abfrage zu stellen. Bei einem Chat mit vielen Antworten waeren das
   * hunderte — der Chat braeuchte Sekunden zum Oeffnen. Deshalb einmal alles
   * auf einmal.
   */
  const bezugIds = [
    ...new Set(
      zeilen.flatMap((n) => [n.reply_to, n.quote_of]).filter(Boolean) as string[]
    ),
  ];
  const bezugZeilen: any[] = [];
  if (bezugIds.length) {
    const { data: gefunden } = await inTeilen(bezugIds, (teil: string[]) => client
      .from('messages')
      // Die vier Kryptospalten muessen mit: eine verschluesselte Nachricht,
      // auf die geantwortet wird, haette sonst einen leeren `text` — und im
      // Antwortbezug staende eine leere Zeile statt des Zitierten.
      .select('id, chat_id, sender_id, reply_to, quote_of, krypto_gesendet_am, text, krypto, chiffre, krypto_nonce, absender_schluessel')
      .in('id', teil));
    bezugZeilen.push(...((gefunden ?? []) as any[]));
  }

  /*
   * Aufschliessen — die Nachrichten und ihre Bezuege in einem Zug.
   *
   * Beide zusammen, weil `aufschliessen` alle Kuverts mit einer Abfrage
   * holt; zweimal aufgerufen waeren es zwei. Der Gerätschlüssel wird einmal
   * geholt und weitergereicht, damit nicht jede Chatoeffnung ihn erneut aus
   * der Schluesselkette liest.
   *
   * Ab hier steht der Klartext wieder in `text`. Alles danach — Vorschau,
   * Suche, Reaktionen, Bezuege — rechnet damit, als haette es nie eine
   * Chiffre gegeben. Genau so soll eine Verschluesselungsschicht liegen:
   * unten, nicht verteilt.
   */
  if (zeilen.some((z) => Number(z?.krypto) > 0) ||
      bezugZeilen.some((z) => Number(z?.krypto) > 0)) {
    const meiner = await meinSchluessel(client, ichId);
    // Absender prüfen (AR-04). Die Bezüge laufen mit, gekennzeichnet wird
    // aber nur die Blase selbst (nichtPruefbar unten).
    await aufschliessen(client, [...zeilen, ...bezugZeilen], meiner, { absenderPruefen: true, streng });
  }

  /*
   * Nachtrag 11.10. (7.5–7.7): Merker „gelöscht" (Schema 93, nachsichtig)
   * und Name/Profilbild der Konten über den Karten. Gleiche Rechnung in
   * web/server/supabase-api.js (ladeNachrichten).
   */
  const geteiltWeg = zeilen.length
    ? await Chatblase.geteiltWegLaden(client, 'messages', 'chat_id', chatId)
    : {};
  const geteiltKonten = await Chatblase.geteiltKonten(client, Chatblase.geteiltKontoIds(zeilen, geteiltWeg));

  const reaktionen = new Map<string, { userId: string; emoji: string }[]>();
  if (zeilen.length) {
    const { data: reakZeilen } = await inTeilen(zeilen.map((n) => n.id), (teil: string[]) => client
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', teil));
    for (const r of (reakZeilen ?? []) as any[]) {
      const liste = reaktionen.get(r.message_id) ?? [];
      liste.push({ userId: r.user_id === ichId ? ICH : r.user_id, emoji: r.emoji });
      reaktionen.set(r.message_id, liste);
    }
  }

  /*
   * Die Namen fuer beides — Bezugszeilen und Weiterleitungen — in einer
   * einzigen Abfrage. Ein Join ueber den Fremdschluesselnamen waere kuerzer,
   * bricht aber still, sobald der Schluessel anders heisst als vermutet: die
   * Abfrage schlaegt fehl und der Chat sieht aus, als haette er keine
   * Nachrichten. Diese Fassung kann das nicht.
   */
  const weiterIds = zeilen.map((n) => n.forwarded_from).filter(Boolean) as string[];
  const namenIds = [...new Set([...weiterIds, ...bezugZeilen.map((b) => b.sender_id)])];
  const namen = new Map<string, string>();
  if (namenIds.length) {
    const { data: profile } = await client.from('profiles').select('id, name').in('id', namenIds);
    for (const p of (profile ?? []) as any[]) namen.set(p.id, p.name);
  }

  const bezug = new Map<string, { text: string; autor: string; kuvertFehlt?: boolean }>();
  for (const b of bezugZeilen) {
    bezug.set(b.id, {
      text: b.text ?? '',
      kuvertFehlt: Boolean(b.kuvertFehlt),
      autor: b.sender_id === ichId ? 'Du' : namen.get(b.sender_id) ?? '',
    });
  }

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  const lesbar = sicherung
    ? zeilen.filter((n) => !n.krypto || n._geoeffnet === true)
    : zeilen;
  return signiereMedien(client, lesbar.map((n: any) => ({
    id: n.id,
    chatId: n.chat_id,
    senderId: n.sender_id === ichId ? ICH : n.sender_id,
    text: n.text,
    kuvertFehlt: Boolean(n.kuvertFehlt),
    time: chatZeit(n.created_at),
    selbstloeschungAm: n.selbstloeschung_am ?? undefined,
    zeitpunkt: n.created_at,
    media: n.media_type ?? undefined,
    read: Boolean(n.read_at),
    // Der Anhang selbst (Henrik 7.9.) — signiereMedien weiter unten macht
    // daraus eine unterschriebene Adresse. Gleiche Regel in
    // web/server/supabase-api.js.
    mediaUrl: n.media_url ?? undefined,
    // Verschlossenes Foto (Zweierchat): sein Schlüssel, siehe aufschliessen().
    mediaSitzung: n._mediaSitzung ?? undefined,
    // Die Karte im Chat für einen geteilten Beitrag. Gleiche Regel wie in
    // web/server/supabase-api.js.
    // Kasten 7 (28.09.): Name UND Beschreibung, `kind` zum Oeffnen, und
    // ehrlich „nicht mehr verfügbar", wenn die Leseregel ihn nicht herausgibt
    // (gemeinsam/chatblase.js, geteiltAus).
    geteilt: Chatblase.geteiltAus(n.shared_post_id, n.posts, geteiltWeg[n.id], geteiltKonten),
    // Angehängter Standort und Kontakt — gleiche Regel wie in
    // web/server/supabase-api.js.
    standort: n.places
      ? {
          name: n.places.name,
          adresse: n.places.adresse ?? '',
          koordinaten: n.places.koordinaten ?? '',
          x: Number(n.places.x ?? 50),
          y: Number(n.places.y ?? 50),
        }
      : undefined,
    kontakt: n.profiles
      ? { id: n.profiles.id, name: n.profiles.name, handle: n.profiles.handle }
      : undefined,
    /*
     * Die Story, auf die sich die Nachricht bezieht (Henrik 18.09., Schema
     * 41) — ein Herz oder eine Antwort darauf. `stories` ist null, sobald die
     * Story nach 24 Stunden verschwunden ist; dann bleibt die Nachricht
     * lesbar und die Vorschau fehlt, was der Wahrheit entspricht.
     * Gleiche Regel in web/server/supabase-api.js.
     */
    story: n.stories
      ? {
          id: n.stories.id,
          userId: n.stories.user_id === ichId ? ICH : n.stories.user_id,
          mediaUri: n.stories.media_url ?? undefined,
          bis: n.stories.expires_at ?? undefined,
          // Kasten 16: die Markierungs-Karte zeigt bei einer Video-Story das
          // Standbild und oeffnet sie im Betrachter als Video.
          mediaType: n.stories.media_type === 'video' ? ('video' as const) : ('image' as const),
        }
      : undefined,
    /*
     * Kasten 16 (Schema 75): Hinweis statt Nachricht. Bei 'story_markierung'
     * zeigt der Chat eine Karte („… hat dich in einer Story markiert“) statt
     * einer Sprechblase. Ist die Story abgelaufen, bleibt `story` leer — die
     * Karte sagt dann „Story nicht mehr verfügbar“. Gleiche Regel in
     * web/server/supabase-api.js.
     */
    hinweis: (n.hinweis ?? undefined) as Message['hinweis'],
    // Die Werkzeuge aus dem Handbuch — siehe Message in types/index.ts.
    antwortAuf: n.reply_to && bezug.has(n.reply_to)
      ? { id: n.reply_to, ...bezug.get(n.reply_to)! }
      : undefined,
    zitat: n.quote_of && bezug.has(n.quote_of)
      ? { id: n.quote_of, ...bezug.get(n.quote_of)! }
      : undefined,
    weitergeleitetVon: n.forwarded_from ? namen.get(n.forwarded_from) : undefined,
    bearbeitet: Boolean(n.edited_at),
    bearbeitetAm: n.edited_at ?? undefined,
    zurueckgenommen: Boolean(n.deleted_at),
    // AR-04: Absenderschlüssel gehört nicht zum Absender — die Blase sagt es.
    // Gleiche Regel in web/public/krypto.js (absenderPruefen).
    nichtPruefbar: n.nichtPruefbar ? true : undefined,
    reaktionen: reaktionen.get(n.id),
    datei: n.file_name ? { name: n.file_name, groesse: Number(n.file_size ?? 0) } : undefined,
    // Der Anrufeintrag (Henrik 7.9., Schema 35). Gleiche Regel in
    // web/server/supabase-api.js.
    anruf: n.anruf_art
      ? {
          art: n.anruf_art as 'audio' | 'video',
          status: (n.anruf_status ?? 'beendet') as 'gestartet' | 'beendet' | 'verpasst' | 'abgelehnt',
          dauer: Number(n.anruf_dauer ?? 0),
        }
      : undefined,
  })));
}

// ============================================================================
// Storys
// ============================================================================

/**
 * Storys — getrennt nach den beiden Bereichen, in denen sie erscheinen.
 *
 * WARUM ZWEI LISTEN UND NICHT EINE
 *
 * Bis zum 07.09.2026 gab es hier genau eine Liste. Der Messenger zeigte sie,
 * und der Videos-Bereich zeigte dieselbe noch einmal. Das Handbuch trennt
 * beides:
 *
 *   Messenger — „Über Chats erscheinen Storys der Kontakte"
 *   Videos    — „Storys der gefolgten Profile"
 *
 * Kontakte und Gefolgte sind nicht dasselbe. Wem man folgt, muss man nicht
 * kennen; wen man kennt, muss man nicht abonniert haben.
 *
 * Dazu kommt der Zusatz aus der Story-Sichtbarkeit („Jeder -> Story auch in
 * Videos teilen", Schema 30): in den Videos-Bereich wandert eine Story nur,
 * wenn ihr Urheber das ausdrücklich will. Der Filter hier ist eine
 * Anzeigeregel, keine Zugriffsregel — wer die Stufe „Alle" gewählt hat, gibt
 * seine Story ohnehin für jeden frei, und die Regel `Aktuelle Storys lesen`
 * lässt sie deshalb zu Recht durch. Was der Schalter entscheidet, ist allein,
 * ob sie zusätzlich *ungefragt* im Videos-Feed auftaucht.
 */
export interface StoryListen {
  /** Leiste im Messenger: eigene (in_messenger) und die der Kontakte. */
  messenger: Story[];
  /** Leiste im Videos-Bereich (Home): eigene (in_videos) und die der Gefolgten. */
  videos: Story[];
  /**
   * Alle sichtbaren Videos-Storys, auch von Nichtgefolgten. Daraus kommt der
   * Ring an Beitragsköpfen, im Kurz- und Querformat, in Profil, Suche und
   * Kommentaren (Kasten 11.1). Die Leiste bleibt bei den Gefolgten.
   */
  videosAlle: Story[];
}

/*
 * Die gemeinsame Regel — Aufteilung, Reihenfolge, Ring. Dieselbe Datei nutzt
 * web/server/supabase-api.js. Bis zum 29.09.2026 stand die Aufteilung hier und
 * dort je einmal, und jede Anzeige entschied danach noch einmal selbst, ob
 * jemand „eine Story hat" (Kasten 11.1).
 */
const ChatEinstellungen = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');
const StoryRegeln = require('../../gemeinsam/story') as typeof import('../../gemeinsam/story');
// Kasten 27: Takt, Stand und Reihenfolge offener Chats — gemeinsam mit der Website.
const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');
// Kasten 4/7 (28.09.): Bezug im Unterthema und die Karte geteilter Beitraege.
const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');
const Chatblase = require('../../gemeinsam/chatblase') as typeof import('../../gemeinsam/chatblase');
const Kontaktbild = require('../../gemeinsam/kontaktbild') as typeof import('../../gemeinsam/kontaktbild');

/** Spalten mit und ohne die Felder aus dem Story-Schema (Kasten 11) und aus Schema 194. */
const STORY_SPALTEN_194 =
  'id, user_id, media_url, media_type, caption, created_at, expires_at, in_videos, in_messenger, overlays, ki_generiert, bearbeitet_am, profiles!stories_user_id_fkey(name)';
const STORY_SPALTEN_NEU =
  'id, user_id, media_url, media_type, caption, created_at, expires_at, in_videos, in_messenger, overlays, ki_generiert, profiles!stories_user_id_fkey(name)';
const STORY_SPALTEN_ALT =
  'id, user_id, media_url, media_type, caption, created_at, expires_at, in_videos, profiles!stories_user_id_fkey(name)';

/** Fehlt eine Spalte, weil das Schema noch nicht eingespielt ist? */
export const spalteFehlt = (fehler: any): boolean =>
  Boolean(fehler) &&
  (fehler.code === '42703' ||
    fehler.code === 'PGRST204' ||
    /column .* does not exist|Could not find the '.*' column/i.test(String(fehler.message ?? '')));

export async function ladeStorys(client: SupabaseClient, ichId: string): Promise<StoryListen> {
  /*
   * Bis 29.09.2026: `.limit(50)` über ALLE lesbaren Storys, neueste zuerst.
   * Seit Schema 19 las jeder jede Story mit Stufe „alle" — auch die der
   * Prüfläufe und fremder Testkonten. Die sechs Beispielstorys der
   * Demoprofile sind vom Anfang September; sobald 50 neuere Zeilen da waren,
   * fielen sie aus der Abfrage, bevor der Kontakt-Filter überhaupt lief
   * (Kasten 11.3). Jetzt 300 Zeilen, nur nicht abgelaufene, und die
   * Datenbank entscheidet, was man überhaupt sieht (Schema 68).
   */
  const abfrage = (spalten: string, nurLeiste = false) => {
    const alle = client.from('stories').select(spalten).gt('expires_at', new Date().toISOString());
    // Schema 188: Beispielstorys aus Highlights sind lesbar, gehören aber nicht in die Leiste.
    return (nurLeiste ? alle.is('in_leiste', true) : alle).order('created_at', { ascending: false }).limit(300);
  };

  let { data, error } = await abfrage(STORY_SPALTEN_194, true);
  if (error && spalteFehlt(error)) ({ data, error } = await abfrage(STORY_SPALTEN_NEU, true));
  if (error && spalteFehlt(error)) ({ data, error } = await abfrage(STORY_SPALTEN_NEU));
  if (error && spalteFehlt(error)) ({ data, error } = await abfrage(STORY_SPALTEN_ALT));
  if (error) throw error;

  const [{ data: gesehen }, { data: gemocht }, { data: kontakte }, { data: gefolgt }] =
    await Promise.all([
      client.from('story_views').select('story_id').eq('user_id', ichId),
      client.from('story_likes').select('story_id').eq('user_id', ichId),
      client.from('contacts').select('contact_id').eq('user_id', ichId).eq('status', 'friend'),
      // Kasten 6.7 (E16-6): nur angenommene zählen als gefolgt.
      client.from('follows').select('followee_id').eq('follower_id', ichId).eq('angenommen', true),
    ]);

  const listen = StoryRegeln.listenBilden<Story & import('../../gemeinsam/story').StoryEintrag>({
    roh: (data ?? []) as any[],
    ichId,
    ichKennung: ICH,
    gesehen: new Set((gesehen ?? []).map((g: any) => g.story_id)),
    gemocht: new Set((gemocht ?? []).map((g: any) => g.story_id)),
    kontakte: new Set((kontakte ?? []).map((k: any) => k.contact_id)),
    gefolgte: new Set((gefolgt ?? []).map((f: any) => f.followee_id)),
  });

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  const [messenger, videos, videosAlle] = await Promise.all([
    signiereMedien(client, listen.messenger as Story[]),
    signiereMedien(client, listen.videos as Story[]),
    signiereMedien(client, listen.videosAlle as Story[]),
  ]);
  return { messenger, videos, videosAlle };
}

// ============================================================================
// Beiträge, Videos, Clips
// ============================================================================

interface RohBeitrag {
  medien?: import("../../gemeinsam/karussell").Medium[];
  id: string;
  userId: string;
  kind: 'post' | 'reel' | 'clip';
  format: 'standard' | '360' | 'live';
  title: string;
  description: string;
  location: string;
  music: string;
  duration: string;
  tags: string[];
  views: number;
  untertitel: boolean;
  kapitel: { bei: number; titel: string }[];
  age: string;
  /** Wann der Beitrag entstand — bei Live der Sendebeginn. */
  zeitpunkt?: string;
  likes: number;
  comments: number;
  shares: number;
  liked: boolean;
  likedBy: string;
  disliked?: boolean;
  saved: boolean;
  reposted: boolean;
  notify: boolean;
  mediaUri?: string;
  standbild?: string;
  kiGeneriert: boolean;
  kiVon: 'autor' | 'moderation' | null;
}

/**
 * Ein Video ist kein eigener Tabelleneintrag, sondern ein Beitrag mit
 * kind = 'reel' (Hochformat) oder 'clip' (Querformat).
 *
 * Likes und Kommentare werden gezählt, nicht gespeichert — auf einem Sockel,
 * der die Zahl aus den Beispielinhalten trägt. Ein neu angelegter Beitrag hat
 * Sockel 0, dort ist jede Zahl vollständig echt.
 */
/**
 * Eine Abfrage über viele Kennungen in Teilen zu hundert: Ab etwa 250 Kennungen wird die
 * Adresse zu lang (414), und eigene Likes, Merkungen und Umfragen fehlten still.
 */
async function inTeilen(ids: string[], frage: (teil: string[]) => PromiseLike<{ data: any; error: any }>) {
  const teile: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) teile.push(ids.slice(i, i + 100));
  // Ein gescheiterter Teil wird einmal wiederholt. Gewollt eins: Danach entscheidet, wer fragt.
  const antworten = await Promise.all(teile.map(async (t) => {
    const a = await frage(t);
    return a.error ? frage(t) : a;
  }));
  return { data: antworten.flatMap((a) => (a.data ?? []) as any[]), error: antworten.find((a) => a.error)?.error ?? null };
}

/** So viele Beiträge je Art holt die Ortsseite auf einmal. */
const ORT_SEITE = 100;

export async function ladeBeitraege(
  client: SupabaseClient,
  ichId: string,
  nurId?:string,
  /** Ortsseite: nur Beiträge dieser Art mit einer dieser Ortsangaben, seitenweise ab der neuesten. */
  ort?: { orte: string[]; art: 'post' | 'reel' | 'clip'; vor?: Verlaufsstelle }
): Promise<{
  posts: Post[]; videos: Video[]; clips: Clip[];
  /** Ortsseite: Dahinter geht es weiter. Fehlt sie, war das die letzte Seite. */
  weiter?: Verlaufsstelle;
  /** Eigene Likes, Merkungen und Reposts ließen sich nicht lesen: „aus“ heißt hier „unbekannt“. */
  zustandFehlt: boolean;
}> {
  const {data,error}=await Beitragschema.lesen((mitMedien:boolean)=>{
    let abfrage = client
    .from('posts')
    .select(Beitragschema.spalten(BEITRAG_SPALTEN,mitMedien))
    /*
     * "Spaeter posten": ein Beitrag mit einem Zeitpunkt in der Zukunft ist
     * angelegt, aber noch nicht sichtbar. Ohne diesen Filter erschiene er
     * sofort — und die ganze Einstellung waere wirkungslos.
     */
    .or(`publish_at.is.null,publish_at.lte.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(nurId?1:300);
  if(nurId)abfrage=abfrage.eq('id',nurId);
  if(ort){
    // Ein freier Ort ist beliebiger Text: eq braucht keine Anführungszeichen, in schon.
    abfrage=ort.orte.length===1?abfrage.eq('location',ort.orte[0]):abfrage.in('location',ort.orte);
    // Ab der letzten Zeile statt nach Anzahl: Kommt oder geht dazwischen ein Beitrag, verschöbe sich sonst die nächste Seite.
    abfrage=abfrage.eq('kind',ort.art).order('id',{ascending:false}).limit(ORT_SEITE);
    if(ort.vor)abfrage=abfrage.or(vorStelle(ort.vor));
  }
    return abfrage;
  });
  if (error) throw error;

  const zeilen = (data ?? []) as any[];
  const ids = zeilen.map((b) => b.id);

  const { data: negativ, error: negativFehler } = await inTeilen(ids, (t) => client.from('post_dislikes').select('post_id').eq('user_id', ichId).in('post_id', t));
  const abgelehnt = new Set((negativ || []).map((z: any) => z.post_id));

  const Profilglocke = require('../../gemeinsam/profilglocke') as typeof import('../../gemeinsam/profilglocke');
  const leer = { data: [] as any[], error: null as any };
  const [{ data: likes, error: f1 }, { data: gespeichert, error: f2 }, { data: geteilt, error: f3 }, hinweise, lenkung] =
    ids.length === 0
      ? [leer, leer, leer, [], []]
      : await Promise.all([
          inTeilen(ids, (t) => client.from('post_likes').select('post_id').eq('user_id', ichId).in('post_id', t)),
          inTeilen(ids, (t) => client.from('saves').select('post_id').eq('user_id', ichId).in('post_id', t)),
          inTeilen(ids, (t) => client.from('reposts').select('post_id').eq('user_id', ichId).in('post_id', t)),
          Profilglocke.laden(client, ichId),
          // Kasten 24: die eigenen „Feed steuern"-Einträge (Schema 82).
          ladeLenkung(client, ichId),
        ]);
  /*
   * Fehlt ein Teil auch beim zweiten Mal, ist unbekannt, was geliked oder gemerkt ist.
   * Beim Laden des ganzen Bestands ist das kein Grund, auch Chats und Kontakte zu verwerfen:
   * DatenContext behält die bekannten Zustände und fragt noch einmal.
   */
  const eigenesFehlt = negativFehler ?? f1 ?? f2 ?? f3;
  if (eigenesFehlt && (nurId || ort)) throw eigenesFehlt;
  if (eigenesFehlt) console.warn('Eigene Likes und Merkungen nicht geladen:', eigenesFehlt.message ?? eigenesFehlt);

  /*
   * Der Name unter dem Beitrag — "Gefaellt Anna und 14 weiteren Personen".
   * Hier stand bis zum 03.09.2026 fest `likedBy: ''`, also nie ein Name.
   *
   * Er kommt aus `liker_namen()` und nicht aus post_likes, weil er der
   * Likes-Sichtbarkeit des Likenden unterliegt. Die Zahl bleibt unberuehrt:
   * sie gehoert dem Beitrag, der Name dem Menschen.
   */
  /*
   * Seit Schema 65 (Kasten 9, 28.09.2026) gilt zusaetzlich: der Name kommt
   * nur von Profilen, denen ich folge, und die Datenbank prueft dieselbe
   * Likes-Sichtbarkeit wie die Leseregel auf post_likes.
   *
   * Die ZAHL kommt deshalb aus `like_zahlen()`: die Leseregel laesst
   * verborgene Likes nicht mehr durch, und `post_likes(count)` zaehlte dann
   * nur die sichtbaren — derselbe Beitrag haette je nach Betrachter
   * verschiedene Zahlen. Fehlt die Funktion (Schema 65 noch nicht
   * eingespielt), bleibt es bei der eingebetteten Zahl, die dann noch
   * ungefiltert und damit richtig ist.
   */
  const likerNamen = new Map<string, string>();
  const likeZahlen = new Map<string, number>();
  if (ids.length > 0) {
    const [{ data: namen }, { data: zahlen, error: zahlFehler }] = await Promise.all([
      client.rpc('liker_namen', { beitraege: ids, wer: ichId }),
      client.rpc('like_zahlen', { beitraege: ids }),
    ]);
    for (const z of (namen ?? []) as any[]) if (z.name) likerNamen.set(z.post_id, z.name);
    if (!zahlFehler) {
      for (const z of (zahlen ?? []) as any[]) likeZahlen.set(z.post_id, Number(z.anzahl ?? 0));
    }
  }

  const gemocht = new Set((likes ?? []).map((l: any) => l.post_id));
  const gemerkt = new Set((gespeichert ?? []).map((s: any) => s.post_id));
  const repostet = new Set((geteilt ?? []).map((r: any) => r.post_id));
  const benachrichtigt = new Set(hinweise);

  const roh: RohBeitrag[] = zeilen.map((b) => ({
    id: b.id,
    userId: b.user_id === ichId ? ICH : b.user_id,
    kind: b.kind,
    format: b.format ?? 'standard',
    title: b.title ?? '',
    description: b.description ?? '',
    location: b.location ?? '',
    music: b.music ?? '',
    duration: b.duration ?? '',
    tags: b.tags ?? [],
    views: Number(b.views ?? 0),
    untertitel: Boolean(b.untertitel),
    kapitel: b.kapitel ?? [],
    age: zeitText(b.created_at),
    zeitpunkt: b.created_at ?? undefined,
    likes: Number(b.likes_basis ?? 0) + (likeZahlen.get(b.id) ?? b.post_likes?.[0]?.count ?? 0),
    comments: Number(b.comments_basis ?? 0) + (b.comments?.[0]?.count ?? 0),
    // Gezaehlt wie Likes und Kommentare: Sockel plus die wirklich
    // eingetragenen Weiterleitungen. Vorher stand hier nur der Sockel —
    // wer in der App etwas teilte, sah die Zahl nie steigen, waehrend sie
    // auf der Website hochging (web/server/supabase-api.js zaehlt beides).
    shares: Number(b.shares_basis ?? 0) + (b.shares?.[0]?.count ?? 0),
    liked: gemocht.has(b.id),
    disliked: abgelehnt.has(b.id),
    likedBy: likerNamen.get(b.id) ?? '',
    saved: gemerkt.has(b.id),
    reposted: repostet.has(b.id),
    notify: benachrichtigt.has(b.user_id),
    medien: b.medien || [],
    mediaUri: b.media_url ?? undefined,
    standbild: b.thumbnail_url ?? undefined,
    // G15-5 (Schema 171)
    kiGeneriert: b.ki_generiert === true,
    kiVon: b.ki_von ?? null,
  }));

  /*
   * Und jetzt die Reihenfolge.
   *
   * Bis zum 21.09.2026 endete die Funktion hier, und jeder sah dieselben
   * Beitraege in derselben zeitlichen Reihenfolge. `feed_rang()` bewertet
   * die eben geholten Kandidaten (Schema 51), `ordnen()` macht daraus die
   * Liste — Verfasser aufgefaechert, damit kein Block entsteht.
   *
   * Bewertet wird die ganze Ausbeute auf einmal — die Punkte einer Zeile
   * haengen nicht von den anderen ab. Aufgefaechert wird dagegen JE ART:
   * Posts, Reels und Clips landen auf drei Bildschirmen, und ein Clip darf
   * die Reihenfolge der Fotos nicht verschieben. Die drei Listen unten
   * erben ihre Reihenfolge, weil sie aus `geordnet` gefiltert werden.
   *
   * Geht das Ranking schief, bleibt es bei der zeitlichen Reihenfolge. Ein
   * Feed ohne Algorithmus ist genau das, was All Media bis gestern hatte —
   * kein Zustand, der jemandem einen Fehler anzeigen muesste.
   */
  let geordnet = roh;
  /*
   * Kasten 24: Faktoren aus den rohen Zeilen, nicht aus `roh` — dort steht
   * bei eigenen Beitraegen schon „me" statt der Kennung, und `sound_id`
   * fehlt. Gleiche Rechnung in web/server/supabase-api.js.
   */
  const gelenkt = Lenkung.faktoren(zeilen, lenkung);
  if (ids.length > 0) {
    try {
      const { data: rang, error: rangFehler } = await client.rpc('feed_rang', {
        beitraege: ids,
        herkunft: 'feed',
      });
      if (rangFehler) throw rangFehler;
      const rangZeilen = (rang ?? []) as any[];
      geordnet = ordnenJeArt(roh, punktekarte(rangZeilen), (b) => b.kind, {
        // Jeder vierte Platz gehoert einem Beitrag, der noch keine Chance
        // hatte — sonst kommt ein frisch gestellter Beitrag nie nach oben.
        neulinge: neulingsliste(rangZeilen),
        lenkung: gelenkt,
      });
    } catch (e) {
      console.warn('[daten] Feed-Ranking nicht verfuegbar, bleibe bei created_at:', e);
      // Ohne Punkte wirkt die Lenkung trotzdem: „weniger davon" rutscht
      // nach hinten, sonst bleibt die zeitliche Reihenfolge (rang.js lenken).
      if (gelenkt.size > 0) geordnet = ordnenJeArt(roh, null, (b) => b.kind, { lenkung: gelenkt });
    }
  }

  const letzte = ort && zeilen.length >= ORT_SEITE ? zeilen[zeilen.length - 1] : null;

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  return signiereMedien(client, {
    zustandFehlt: !!eigenesFehlt,
    weiter: letzte ? { id: letzte.id, zeitpunkt: letzte.created_at } : undefined,
    posts: geordnet
      .filter((b) => b.kind === 'post')
      .map((b) => ({
        id: b.id,
        userId: b.userId,
        location: b.location,
        music: b.music,
        description: b.description,
        likedBy: b.likedBy,
        likes: b.likes,
        comments: b.comments,
        liked: b.liked,
        disliked: b.disliked,
        saved: b.saved,
        following: false, // kommt aus `gefolgt`, nicht vom Beitrag
        notify: b.notify,
        reposts: b.shares,
        reposted: b.reposted,
        medien: b.medien,
        mediaUri: b.mediaUri,
        standbild: b.standbild,
        kiGeneriert: b.kiGeneriert,
        kiVon: b.kiVon,
        tags: b.tags,
      })),
    videos: geordnet
      .filter((b) => b.kind === 'reel')
      .map((b) => ({
        id: b.id,
        userId: b.userId,
        description: b.description,
        location: b.location,
        music: b.music,
        likes: b.likes,
        likedBy: b.likedBy,
        comments: b.comments,
        shares: b.shares,
        liked: b.liked,
        disliked: b.disliked,
        saved: b.saved,
        reposted: b.reposted,
        notify: b.notify,
        mediaUri: b.mediaUri,
        standbild: b.standbild,
        kiGeneriert: b.kiGeneriert,
        kiVon: b.kiVon,
        tags: b.tags,
      })),
    clips: geordnet
      .filter((b) => b.kind === 'clip')
      .map((b) => ({
        id: b.id,
        userId: b.userId,
        title: b.title || b.description,
        duration: b.duration,
        views: b.views,
        age: b.age,
        art: b.format,
        seit: b.zeitpunkt,
        kapitel: b.kapitel.length > 0 ? b.kapitel : undefined,
        untertitel: b.untertitel,
        location: b.location,
        music: b.music,
        tags: b.tags,
        description: b.description,
        likes: b.likes,
        likedBy: b.likedBy,
        comments: b.comments,
        liked: b.liked,
        disliked: b.disliked,
        saved: b.saved,
        reposted: b.reposted,
        mediaUri: b.mediaUri,
        standbild: b.standbild,
        kiGeneriert: b.kiGeneriert,
        kiVon: b.kiVon,
      })),
  });
}

/**
 * Nachtrag 4.3 (Henrik, 12.10.2026): unter welchem Beitrag ein Kommentar
 * steht — für den Tipp auf eine Mitteilung zu einem Kommentar (Antwort, Herz,
 * @). Gleiche Abfrage in web/server/supabase-api.js (kommentarOrt).
 * Unsichtbar oder gelöscht → null.
 */
export async function kommentarOrt(
  client: SupabaseClient,
  kommentarId: string
): Promise<{ beitragId: string; kind: string } | null> {
  const { data, error } = await client
    .from('comments')
    .select('id, post_id, posts!post_id(kind)')
    .eq('id', kommentarId)
    .maybeSingle();
  if (error || !data || !(data as any).post_id) return null;
  return { beitragId: (data as any).post_id, kind: (data as any).posts?.kind ?? 'post' };
}

export async function ladeKommentare(
  client: SupabaseClient,
  ichId: string,
  beitragId: string
): Promise<Comment[]> {
  /*
   * Nachtrag 4.3b (11.10.2026): Antworten auf Kommentare (Schema 92,
   * `reply_to` + `antwort_an`). Kennt die Datenbank die Spalten noch nicht
   * (42703), einmal ohne — dann stehen alle Kommentare oben, statt dass die
   * Liste leer bleibt. Gleiche Weiche in web/server/supabase-api.js.
   */
  const abfrage = (spalten: string) =>
    client
      .from('comments')
      .select(spalten)
      .eq('post_id', beitragId)
      .order('created_at', { ascending: true })
      .limit(200);
  let { data, error } = await abfrage(
    'id, post_id, user_id, text, created_at, reply_to, antwort_an, comment_likes(count)'
  );
  if (error && Kommentar.fehltSpalte(error)) {
    ({ data, error } = await abfrage('id, post_id, user_id, text, created_at, comment_likes(count)'));
  }
  if (error) throw error;

  const ids = ((data ?? []) as any[]).map((k: any) => k.id);
  const { data: eigene } =
    ids.length === 0
      ? { data: [] as any[] }
      : await client.from('comment_likes').select('comment_id').eq('user_id', ichId).in('comment_id', ids);
  const gemocht = new Set((eigene ?? []).map((l: any) => l.comment_id));

  // Schema 84 (Kasten 26): die Leseregel auf comment_likes zeigt nur noch
  // Zeilen, die die Likes-Sichtbarkeit zulässt; die ZAHL kommt deshalb aus
  // kommentar_like_zahlen(). Fehlt die Funktion, gilt die eingebettete Zahl.
  const zahlen = new Map<string, number>();
  if (ids.length > 0) {
    const { data: z, error: zFehler } = await client.rpc('kommentar_like_zahlen', { kommentare: ids });
    if (!zFehler) for (const r of (z ?? []) as any[]) zahlen.set(r.comment_id, Number(r.anzahl ?? 0));
  }

  return ((data ?? []) as any[]).map((k: any) => ({
    id: k.id,
    userId: k.user_id === ichId ? ICH : k.user_id,
    text: k.text,
    time: chatZeit(k.created_at),
    likes: zahlen.get(k.id) ?? k.comment_likes?.[0]?.count ?? 0,
    liked: gemocht.has(k.id),
    antwortAuf: k.reply_to ?? null,
    antwortAn: k.antwort_an ?? null,
  }));
}

// ============================================================================
// Communitys
// ============================================================================

/*
 * Kasten 28/9 (Schema 97): Die Zahl steht in `communities.mitglieder_anzahl`.
 * `community_members(count)` zählt nur, was man lesen darf — in einer
 * privaten Community seit Schema 97 nur die eigene Zeile. Ohne Schema 97
 * fehlt die Spalte; dann einmal mit der alten Zählung.
 */
const COMMUNITY_SPALTEN =
  'id, name, topic, bio, link, visibility, created_by, mitglieder_basis, created_at,' +
  ' community_channels(id, slug, name, topics, position, created_at)';

/**
 * Communitys laden. Mit `suche` (Kasten 28/15.5) nur die passenden, aus der
 * ganzen Tabelle statt aus den ersten 100 — die Suche soll auch finden, was
 * nicht geladen und nicht vorgeschlagen ist. Gleiche Regel in
 * web/server/supabase-api.js (ladeCommunities).
 */
export async function ladeCommunities(
  client: SupabaseClient, ichId: string, suche = '', communityId?: string,
): Promise<Community[]> {
  const abfrage = (zaehlung: string) => {
    let q = client.from('communities').select(COMMUNITY_SPALTEN + zaehlung);
    const filter = Beitritt.suchFilter(['name', 'topic'], suche);
    if (filter) q = q.or(filter);
    if (communityId) q = q.eq('id', communityId);
    return q.order('created_at', { ascending: true }).limit(filter ? 30 : 100);
  };
  let { data, error } = await abfrage(', mitglieder_anzahl');
  if (error && Beitritt.fehltSchema(error)) ({ data, error } = await abfrage(', community_members(count)'));
  if (error) throw error;

  // Kasten 8.4: der PTT-Schalter (Schema 90). Fehlt die Spalte noch (42703),
  // einmal ohne — sonst stuende man in keiner Community mehr als Mitglied.
  const mitgliedschaft = (spalten: string) =>
    client.from('community_members').select(spalten).eq('user_id', ichId);
  let { data: meine, error: fehlerMeine } = await mitgliedschaft('community_id, is_muted, stumm_bis, ptt_benachrichtigung');
  if (fehlerMeine && (fehlerMeine as any).code === '42703') ({ data: meine } = await mitgliedschaft('community_id, is_muted'));
  const pttAn = new Set(((meine ?? []) as any[]).filter((m) => m.ptt_benachrichtigung).map((m) => m.community_id));
  /*
   * Kasten 28/15: offene Beitrittsanfragen. Die Regel aus Schema 97 gibt
   * genau zwei Sorten heraus: meine eigenen und die an meine Communitys.
   * Ohne Schema 97 keine.
   */
  const { data: anfragen } = await client.from('community_beitrittsanfragen').select('community_id, user_id');
  const angefragt = new Set<string>();
  const offeneAnfragen = new Map<string, number>();
  for (const a of (anfragen ?? []) as any[]) {
    if (a.user_id === ichId) angefragt.add(a.community_id);
    else offeneAnfragen.set(a.community_id, (offeneAnfragen.get(a.community_id) ?? 0) + 1);
  }

  const beigetreten = new Set((meine ?? []).map((m: any) => m.community_id));
  // Stumm ist eine Eigenschaft der Mitgliedschaft, nicht der Community.
  const stumme = new Map<string, string | undefined>((meine ?? []).filter((m: any) => ChatEinstellungen.stummAktiv(m.is_muted, m.stumm_bis)).map((m: any) => [m.community_id, m.stumm_bis ?? undefined]));

  // Kasten 28/10.2 und 16 (Schema 99): Bild, Biografie/Link/privat der
  // Unterthemen. Fehlt 99, bleibt es leer (gemeinsam/erstellen.js).
  const zusatz = await Erstellen.zusatzLaden(client, (data ?? []).map((c: any) => c.id));

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  return signiereMedien(client, (data ?? []).map((c: any) => ({
    id: c.id,
    name: c.name,
    topic: c.topic ?? '',
    bio: c.bio ?? '',
    link: c.link ?? '',
    bild: zusatz.bild[c.id] ?? null,
    visibility: c.visibility,
    members: Number(c.mitglieder_basis ?? 0) + Number(c.mitglieder_anzahl ?? c.community_members?.[0]?.count ?? 0),
    joined: beigetreten.has(c.id),
    angefragt: angefragt.has(c.id),
    offeneAnfragen: c.created_by === ichId ? offeneAnfragen.get(c.id) ?? 0 : 0,
    erstellerId: c.created_by === ichId ? ICH : c.created_by ?? undefined,
    stumm: stumme.has(c.id),
    stummBis: stumme.get(c.id),
    pttBenachrichtigung: pttAn.has(c.id),
    unreadCount: 0,
    // Eine selbst angelegte Community lässt sich nicht verlassen — sie stünde
    // sonst ohne Besitzer da.
    eigen: c.created_by === ichId,
    // Bei gleicher Position das ältere zuerst — dieselbe Reihenfolge, nach
    // der teilenInCommunitys „das erste“ Unterthema sucht (29.09.2026).
    unterthemen: (c.community_channels ?? [])
      .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0) || String(a.created_at).localeCompare(String(b.created_at)))
      .map((k: any) => ({ id: k.id, name: k.name, themen: k.topics ?? [], ...Erstellen.kanalFelder(zusatz, k.id, ichId) })),
  })));
}

export async function ladeCommunityZuUnterthema(
  client: SupabaseClient, ichId: string, kanalId: string,
): Promise<Community | undefined> {
  const { data, error } = await client.from('community_channels')
    .select('community_id').eq('id', kanalId).maybeSingle();
  if (error) throw error;
  if (!data) return undefined;
  const [community] = await ladeCommunities(client, ichId, '', data.community_id);
  return community;
}

/**
 * Die Reaktionen zu Nachrichten im Unterthema. Hundert Kennungen je Abfrage (sonst 414), seitenweise:
 * In großen Communitys kommen mehr als die tausend Zeilen zusammen, die eine Antwort höchstens trägt.
 */
async function ladeKanalReaktionen(client: SupabaseClient, ichId: string, ids: string[]) {
  const nach = new Map<string, { userId: string; emoji: string }[]>();
  for (let i = 0; i < ids.length; i += 100) {
    for (let ab = 0; ; ab += 1000) {
      const { data, error } = await client.from('kanalnachricht_reaktionen').select('message_id, user_id, emoji')
        .in('message_id', ids.slice(i, i + 100)).order('message_id').order('user_id').range(ab, ab + 999);
      // Ohne Reaktionen bleibt das Unterthema lesbar.
      if (error) { console.warn('[daten] Reaktionen im Unterthema:', error.message); return nach; }
      for (const r of (data ?? []) as any[]) {
        nach.set(r.message_id, [...(nach.get(r.message_id) ?? []), { userId: r.user_id === ichId ? ICH : r.user_id, emoji: r.emoji }]);
      }
      if ((data ?? []).length < 1000) break;
    }
  }
  return nach;
}

export async function ladeKanalNachrichten(
  client: SupabaseClient,
  ichId: string,
  kanalId: string,
  vor?: Verlaufsstelle
): Promise<Message[]> {
  /*
   * Die Anhang-Spalten kamen am 04.09.2026 dazu (Schema 25). Die Einbettung
   * von Standort und Kontakt laeuft ueber die SPALTE (`places!place_id`),
   * nicht ueber den Namen des Fremdschluessels: ein umbenannter Constraint
   * waere sonst ein stiller Ausfall der ganzen Kanalansicht.
   */
  const spalten =
    'id, channel_id, sender_id, text, created_at,' +
    ' media_url, media_type, file_name, file_size,' +
    ' place_id, places!place_id(id, name, adresse, koordinaten, x, y),' +
    ' contact_user_id, profiles!contact_user_id(id, name, handle),' +
    // Der geteilte Beitrag (Schema 59) — dieselbe Einbettung wie NACHRICHT_SPALTEN.
    ' shared_post_id, posts!shared_post_id(id, user_id, kind, title, description, media_url, thumbnail_url, ki_generiert,' +
    ' profiles!posts_user_id_fkey(name, handle))';
  /*
   * Spalten aus spaeteren Schemas: Bezug (91), Anrufeintrag (89),
   * Push-to-Talk-Sitzung (90). Fehlt eine noch — Code vor dem Schema
   * ausgeliefert —, faellt die Abfrage mit 42703 um und das ganze
   * Unterthema saehe leer aus. Dann ohne genau diese Gruppe nochmal.
   */
  let zusatz = ['reply_to', 'anruf_art, anruf_status, anruf_dauer', 'ptt_sitzung', 'selbstloeschung_am', 'edited_at', 'deleted_at', 'reaktion_am', 'vom_ersteller'];
  const holen = () => {
    const abfrage = client
      .from('community_channel_messages')
      .select([spalten, ...zusatz].join(', '))
      .eq('channel_id', kanalId)
      // Die juengsten 500 (Kasten 27) — siehe ladeNachrichten.
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(ChatAbgleich.VERLAUF_FENSTER);
    return vor ? abfrage.or(vorStelle(vor)) : abfrage;
  };
  let { data, error }: { data: any[] | null; error: any } = await holen();
  while (error && Chatblase.fehltSpalte(error) && zusatz.length) {
    const fehlt = zusatz.filter((g) => !g.split(', ').some((sp) => Chatblase.fehltSpalte(error, sp)));
    // Nennt die Meldung keine bekannte Spalte, alle Zusaetze weglassen.
    zusatz = fehlt.length < zusatz.length ? fehlt : [];
    ({ data, error } = await holen());
  }
  if (error) throw error;

  /*
   * Kasten 4.2: der Bezug einer Antwort im Unterthema. Das Original steht
   * fast immer unter denselben 500; die Namen der Originalabsender in einer
   * Abfrage (gemeinsam/chatblase.js, kanalBezug). Gleiche Rechnung in
   * web/server/supabase-api.js.
   */
  const alleZeilen = (data ?? []) as any[];
  const bezugAbsender = [
    ...new Set(
      alleZeilen
        .filter((z) => z.reply_to)
        .map((z) => alleZeilen.find((o) => o.id === z.reply_to)?.sender_id)
        .filter((id) => id && id !== ichId) as string[]
    ),
  ];
  const namen: Record<string, string> = {};
  if (bezugAbsender.length) {
    const { data: profile } = await client.from('profiles').select('id, name').in('id', bezugAbsender);
    for (const p of (profile ?? []) as any[]) namen[p.id] = p.name;
  }

  // Nachtrag 11.10. (7.5–7.7): wie in ladeNachrichten — Merker und Konten.
  const geteiltWeg = alleZeilen.length
    ? await Chatblase.geteiltWegLaden(client, 'community_channel_messages', 'channel_id', kanalId)
    : {};
  const geteiltKonten = await Chatblase.geteiltKonten(client, Chatblase.geteiltKontoIds(alleZeilen, geteiltWeg));

  const reaktionen = await ladeKanalReaktionen(client, ichId, alleZeilen.map((z) => z.id));

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  return signiereMedien(client, ChatAbgleich.chronologisch((data ?? []) as any[]).map((m: any) => ({
    id: m.id,
    chatId: m.channel_id,
    senderId: m.sender_id === ichId ? ICH : m.sender_id,
    text: m.text ?? '',
    time: chatZeit(m.created_at),
    selbstloeschungAm: m.selbstloeschung_am ?? undefined,
    media: m.media_type ?? undefined,
    // Wie in ladeNachrichten: `mediaUrl`, damit „Automatischer Download“ auch
    // hier gilt. `bildUri` ist nur das eben aufgenommene Foto auf dem Gerät.
    mediaUrl: m.media_url ?? undefined,
    // Gleiche Abbildung wie in ladeNachrichten — dieselbe Blase, dieselben
    // Felder. Weichen sie ab, zeigt der Kanal denselben Anhang anders als
    // der Chat.
    standort: m.places
      ? {
          name: m.places.name,
          adresse: m.places.adresse ?? '',
          koordinaten: m.places.koordinaten ?? '',
          x: Number(m.places.x ?? 50),
          y: Number(m.places.y ?? 50),
        }
      : undefined,
    kontakt: m.profiles
      ? { id: m.profiles.id, name: m.profiles.name, handle: m.profiles.handle }
      : undefined,
    // Die Karte eines in die Community geteilten Beitrags (Schema 59) —
    // gleiche Abbildung wie in ladeNachrichten.
    // Zurückgenommen: Der Merker „Beitrag gelöscht“ kann an der Zeile hängen bleiben, die Karte nicht.
    geteilt: m.deleted_at ? undefined : Chatblase.geteiltAus(m.shared_post_id, m.posts, geteiltWeg[m.id], geteiltKonten),
    datei: m.file_name ? { name: m.file_name, groesse: Number(m.file_size ?? 0) } : undefined,
    antwortAuf: Chatblase.kanalBezug(m, alleZeilen, ichId, namen),
    // Kasten 5: der Anrufeintrag im Unterthema (Schema 89) — dieselbe
    // Abbildung wie in ladeNachrichten.
    anruf: m.anruf_art
      ? {
          art: m.anruf_art as 'audio' | 'video',
          status: (m.anruf_status ?? 'gestartet') as 'gestartet' | 'beendet' | 'verpasst' | 'abgelehnt',
          dauer: Number(m.anruf_dauer ?? 0),
        }
      : undefined,
    // Kasten 8.5: die eine Zeile „Push to Talk" je Sitzung (Schema 90).
    pttSitzung: Boolean(m.ptt_sitzung) || undefined,
    // Schema 200: Zurücknehmen und Reaktionen, wie in ladeNachrichten.
    zurueckgenommen: Boolean(m.deleted_at),
    vomErsteller: m.vom_ersteller ? true : undefined,
    reaktionen: reaktionen.get(m.id),
    reaktionAm: m.reaktion_am ?? undefined,
    bearbeitet: Boolean(m.edited_at),
    bearbeitetAm: m.edited_at ?? undefined,
    zeitpunkt: m.created_at,
  })));
}

// ============================================================================
// Suche: Hashtags, Sounds, Standorte
// ============================================================================

export async function ladeHashtags(client: SupabaseClient): Promise<Hashtag[]> {
  const { data, error } = await client
    .from('hashtags_mit_anzahl')
    .select('tag, beitraege')
    .order('beitraege', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((h: any) => ({ tag: h.tag, posts: Number(h.beitraege) }));
}

const SOUND_SPALTEN = 'id, title, artist, uses, dauer, lyrics, songwriter, cover_url, audio_url';
// Schema 63 (lyrics_zeiten) und 67 (Wellenform, Länge der Hörprobe, Herkunft des Covers).
const SOUND_SPALTEN_NEU = 'lyrics_zeiten, wellenform, hoerprobe_sek, cover_quelle, cover_link';

export async function ladeSounds(client: SupabaseClient): Promise<Sound[]> {
  /*
   * Schema 63 bringt `lyrics_zeiten` (wann welche Liedzeile gesungen wird),
   * Schema 67 Wellenform und Herkunft des Covers.
   * Ist eines noch nicht eingespielt, kennt die Datenbank die Spalte nicht
   * (42703) - dann ohne sie weiter, sonst stuende die ganze Sound-Liste leer
   * da. Dieselbe Weiche in web/server/supabase-api.js.
   */
  let { data, error }: { data: any[] | null; error: any } = await client
    .from('sounds')
    .select(`${SOUND_SPALTEN}, ${SOUND_SPALTEN_NEU}`)
    .order('uses', { ascending: false });
  if (error && error.code === '42703') {
    ({ data, error } = await client.from('sounds').select(SOUND_SPALTEN).order('uses', { ascending: false }));
  }
  if (error) throw error;
  return (data ?? []).map((s: any) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    uses: Number(s.uses ?? 0),
    dauer: s.dauer ?? '',
    // null heißt instrumental. Die Seite sagt das dann auch, statt
    // „Instrumental" als Liedzeile auszugeben.
    lyrics: s.lyrics,
    // Schema 54. Die Pfade liegen auf der Website, die App braucht die volle
    // Adresse - dieselbe, auf die auch der Anmeldelink zeigt.
    songwriter: s.songwriter ?? '',
    // Offizielle Cover (7.4) sind volle Adressen bei Apple, keine Pfade der Website.
    cover: s.cover_url
      ? /^https?:/.test(s.cover_url)
        ? s.cover_url
        : `${SUPABASE_CONFIG.redirectUrl}${s.cover_url}`
      : undefined,
    audio: s.audio_url ? `${SUPABASE_CONFIG.redirectUrl}${s.audio_url}` : undefined,
    // Schema 63: Sekunden je gesungener Zeile, sonst null.
    lyricsZeiten: Array.isArray(s.lyrics_zeiten) ? s.lyrics_zeiten.map(Number) : null,
    // Schema 67: Wellenform aus der Tondatei und ihre Länge.
    wellenform: Array.isArray(s.wellenform) ? s.wellenform.map(Number) : null,
    hoerprobeSek: s.hoerprobe_sek ? Number(s.hoerprobe_sek) : null,
    coverQuelle: s.cover_quelle ?? '',
    coverLink: s.cover_link ?? '',
  }));
}

/**
 * Schema 67: wie oft jede Stelle eines Sounds in echten Beiträgen genutzt
 * wird ([{ ab, anzahl }], 5-Sekunden-Abschnitte). Leer, solange niemand den
 * Sound benutzt - oder das Schema fehlt; dann bleibt nur die Markierung weg.
 * Dieselbe Abfrage in web/server/supabase-api.js.
 */
export async function ladeSoundStellen(
  client: SupabaseClient,
  soundId: string
): Promise<{ ab: number; anzahl: number }[]> {
  const { data, error } = await client.rpc('sound_stellen', { p_sound: soundId });
  if (error) return [];
  return (data ?? []).map((x: any) => ({ ab: Number(x.ab), anzahl: Number(x.anzahl) }));
}

export async function ladeStandorte(client: SupabaseClient): Promise<Place[]> {
  const { data, error } = await client
    .from('places')
    .select('id, name, ort, adresse, koordinaten, x, y, beitraege_basis');
  if (error) throw error;
  return (data ?? []).map((p: any) => ({
    id: p.id,
    name: p.name,
    ort: p.ort ?? '',
    adresse: p.adresse ?? '',
    koordinaten: p.koordinaten ?? '',
    x: Number(p.x),
    y: Number(p.y),
    posts: Number(p.beitraege_basis ?? 0),
  }));
}

// ============================================================================
// Mitteilungen
// ============================================================================

export async function ladeMitteilungen(
  client: SupabaseClient,
  ichId: string,
  neu?: { seit?: string },
): Promise<Mitteilung[]> {
  const abfrage = client
    .from('notifications')
    .select('id, actor_id, art, bereich, target_type, target_id, text, read_at, created_at')
    .eq('user_id', ichId)
    .in('bereich', ['videos', 'communities', 'system']);
  if (neu?.seit) abfrage.gte('created_at', neu.seit);
  const { data, error } = await abfrage
    .order('created_at', { ascending: false })
    .limit(neu ? 50 : 100);
  if (error) throw error;

  return (data ?? []).map((b: any) => ({
    id: b.id,
    bereich: b.bereich,
    art: b.art,
    userId: b.actor_id,
    // Fertiger Satz nur bei Rechtsmitteilungen (Schema 102); sonst steht dort ''.
    text: b.text || undefined,
    ziel: { art: b.target_type, id: b.target_id },
    minuten: Math.max(0, Math.floor((Date.now() - new Date(b.created_at).getTime()) / 60000)),
    zeitpunkt: b.created_at,
    gelesen: Boolean(b.read_at),
  }));
}

// ============================================================================
// Alles auf einmal
// ============================================================================

export interface AlleDaten {
  users: Record<string, User>;
  profile: Record<string, Profile>;
  contacts: Contact[];
  chats: Chat[];
  archivierteChats: Chat[];
  communityChats: Chat[];
  /*
   * Zwei Storylisten statt einer: der Messenger zeigt die Kontakte, der
   * Videos-Bereich die gefolgten Profile, die ihre Story dort ausdruecklich
   * teilen. Siehe ladeStorys().
   */
  stories: Story[];
  storiesVideos: Story[];
  /** Kasten 11.1: alle sichtbaren Videos-Storys — Quelle des Rings im Videos-Bereich. */
  storiesVideosAlle: Story[];
  posts: Post[];
  videos: Video[];
  clips: Clip[];
  communities: Community[];
  hashtags: Hashtag[];
  sounds: Sound[];
  places: Place[];
  mitteilungen: Mitteilung[];
  gefolgt: string[];
  /** Kasten 6.7 (E16-6): meine offenen Folgeanfragen (ich → X). */
  angefragt: string[];
  /** Kasten 6.7 (E16-6): offene Folgeanfragen an mich (X → ich), neueste zuerst. */
  folgeanfragen: string[];
  blockiert: string[];
  /** Kasten 6.4 (E16-6): je Person die Bereiche, in denen ich sie blockiert habe. */
  blockiertIn: Record<string, BlockBereich[]>;
  stummgeschaltet: string[];
  markierte: string[];
  /** Eigenes Profil, fertig für die Bearbeitungsmaske. */
  eigenesProfil: { name: string; bio: string; link: string; pronomen: string; links: { url: string; titel: string }[] };
  highlights: string[];
  playlists: string[];
  /** Die eigene Spendenaktion — null, solange keine läuft. */
  spende: Spende | null;

  /*
   * Insight Time und was dazugehört. Nicht zu verwechseln mit den
   * „Insights" im Einstellungsmenü — das ist Statistik zum eigenen Profil.
   */
  insights: Insight[];
  insightStatus: InsightStatus[];
  /** Tage in Folge, je Person. */
  insightStreaks: Record<string, InsightStreak>;
  /** Die feste Empfängerliste für Insights. */
  insightZiele: string[];
  /** Sichtbarkeitsstufen je Bereich, mit Ausnahmelisten. */
  sichtbarkeit: Record<string, Sichtbarkeit>;
  /** Die Stufen ließen sich nicht lesen: `sichtbarkeit` ist dann kein Stand, der etwas ablösen darf. */
  sichtbarkeitFehlt?: boolean;
  /** Eigene Likes, Merkungen und Reposts der Beiträge fehlen in diesem Stand. */
  zustandFehlt?: boolean;
  /** Beitraege mit "Kein Interesse" — fallen aus beiden Feeds (Schema 55). */
  keinInteresse: string[];
  /**
   * Kasten 28/7.8 (Schema 94): meine eigenen Kontaktbilder, Kennung →
   * Adresse. Nur ich sehe sie, nur im Messenger (Avatar + KontaktBildBereich,
   * Regel in gemeinsam/kontaktbild.js).
   */
  kontaktBilder: Record<string, string>;

  ichId: string;
  geladen: string;
}

/**
 * „Feed steuern" (Kasten 24, Schema 82): die eigenen Einträge für den Rang.
 * Gleiche Abfrage wie ladeLenkung in web/server/supabase-api.js. Scheitert
 * sie (Schema noch nicht eingespielt, Netz weg), bleibt der Feed ungelenkt —
 * der Stand vor Kasten 24, kein Fehlerbild.
 */
export async function ladeLenkung(
  client: SupabaseClient,
  ichId: string
): Promise<import('../../gemeinsam/lenkung').LenkungEintrag[]> {
  const { data, error } = await client
    .from('feed_lenkung')
    .select('art, wert, anzeige, richtung')
    .eq('user_id', ichId);
  if (error) {
    console.warn('[daten] Feed-Lenkung nicht verfuegbar:', error.message);
    return [];
  }
  return (data ?? []) as import('../../gemeinsam/lenkung').LenkungEintrag[];
}

/**
 * "Kein Interesse" aus dem Drei-Punkte-Menue (Schema 55). Nur fuer den Feed:
 * Profil und Suche zeigen den Beitrag weiter. Scheitert die Abfrage, bleibt
 * der Feed vollstaendig - ein Beitrag zu viel ist besser als kein Feed.
 */
async function ladeKeinInteresse(client: SupabaseClient, ichId: string): Promise<string[]> {
  const { data, error } = await client.from('kein_interesse').select('post_id').eq('user_id', ichId);
  if (error) {
    console.warn('[daten] Kein-Interesse-Liste nicht verfuegbar:', error.message);
    return [];
  }
  return (data ?? []).map((z: any) => z.post_id as string);
}

/**
 * Nur die drei Chatlisten — fuer das Nachsehen im Takt (Kasten 27).
 *
 * `ladeAlles` holt dreissig Dinge; die Chatliste braucht davon zwei
 * Abfragen. Dieselbe Aufteilung in Archiv und Rest wie dort.
 */
export async function ladeChatlisten(
  client: SupabaseClient,
  ichId: string
): Promise<Pick<AlleDaten, 'chats' | 'archivierteChats' | 'communityChats'>> {
  const [chats, communityChats] = await Promise.all([
    ladeChats(client, ichId, 'messenger'),
    ladeChats(client, ichId, 'community'),
  ]);
  const alle = chats as (Chat & { archiviert?: boolean })[];
  return {
    chats: alle.filter((c) => !c.archiviert),
    archivierteChats: alle.filter((c) => c.archiviert),
    communityChats,
  };
}

/**
 * Lädt alles, was die App beim Start braucht — in einem Rutsch statt in
 * fünfzehn nacheinander. Auf einem Handy im Mobilfunknetz ist das der
 * Unterschied zwischen einer und acht Sekunden.
 */
/**
 * Kasten 28/7.8: meine eigenen Kontaktbilder (Schema 94) — nachsichtig.
 * Fehlt die Tabelle (Code vor dem Schema) oder scheitert die Abfrage, gibt es
 * keine eigenen Bilder, und überall bleibt das Profilbild. Unterschrieben wird
 * mit allem anderen in ladeAlles (signiereMedien). Gegenstück:
 * ladeKontaktBilder in web/server/supabase-api.js.
 */
export async function ladeKontaktBilder(client: SupabaseClient, ichId: string): Promise<Record<string, string>> {
  try {
    const { data, error } = await client
      .from('kontakt_bilder')
      .select('kontakt_id, media_url')
      .eq('owner_id', ichId);
    if (error) return {};
    return Kontaktbild.ausZeilen((data ?? []) as any[]);
  } catch {
    return {};
  }
}

export async function ladeAlles(client: SupabaseClient, ichId: string): Promise<AlleDaten> {
  const [
    { users, profile },
    contacts,
    chats,
    communityChats,
    storyListen,
    beitraege,
    communities,
    hashtags,
    sounds,
    places,
    mitteilungen,
    folgeStand,
    folgeanfragen,
    eigeneListen,
    insightDaten,
    insightStreaks,
    insightZiele,
    sichtbarkeit,
    keinInteresse,
    kontaktBilder,
  ] = await Promise.all([
    ladeNutzer(client, ichId),
    ladeKontakte(client, ichId),
    ladeChats(client, ichId, 'messenger'),
    ladeChats(client, ichId, 'community'),
    ladeStorys(client, ichId),
    ladeBeitraege(client, ichId),
    ladeCommunities(client, ichId),
    ladeHashtags(client),
    ladeSounds(client),
    ladeStandorte(client),
    ladeMitteilungen(client, ichId),
    ladeFolgeStand(client, ichId),
    // Nachsichtig: fehlt die Liste, bleibt sie leer statt das ganze Laden umzuwerfen.
    ladeFolgeanfragen(client, ichId).catch((e: any) => {
      console.warn('Folgeanfragen nicht geladen:', e?.message ?? e);
      return [] as string[];
    }),
    ladeEigeneListen(client, ichId),
    ladeInsights(client, ichId),
    ladeInsightStreaks(client, ichId),
    ladeInsightZiele(client, ichId),
    // Ein Aussetzer hieß vorher still „Alle“. Einmal nachfassen, dann den bisherigen Stand behalten.
    ladeSichtbarkeit(client, ichId).catch(() => ladeSichtbarkeit(client, ichId)).catch((e: any) => {
      console.warn('Sichtbarkeit nicht geladen:', e?.message ?? e);
      return null;
    }),
    ladeKeinInteresse(client, ichId),
    ladeKontaktBilder(client, ichId),
  ]);

  // „Folge ich?" gehört an die Person, nicht an den einzelnen Beitrag. Vorher
  // hing es am Beitrag: wer im Feed auf „Folgen" tippte, änderte damit nur
  // diesen einen — ein zweiter Beitrag derselben Person zeigte weiter
  // „Folgen".
  const { gefolgt, angefragt } = folgeStand;
  const folgeIch = new Set(gefolgt);
  const angefragtSet = new Set(angefragt);
  for (const p of Object.values(profile)) {
    p.isFollowing = folgeIch.has(p.userId);
    p.angefragt = angefragtSet.has(p.userId);
  }
  for (const p of beitraege.posts) p.following = folgeIch.has(p.userId);

  /*
   * Der selbst vergebene Name schlaegt bis in die Nutzerliste durch.
   *
   * Henrik, 07.09.2026: "Kontaktinfo-Änderungen (z.B. Name) speichern/
   * synchronisieren nicht." Das zweite Wort ist das schwierigere. Fast jeder
   * Bildschirm liest den Namen aus `users` — der Chatkopf, die Storyleiste,
   * die Mitgliederliste einer Gruppe. Stuende der Spitzname nur an `contacts`,
   * hiesse dieselbe Person je nach Bildschirm anders. Er wird deshalb einmal
   * hier eingesetzt, direkt nachdem beide Listen geladen sind.
   *
   * Nur im Messenger, nicht in Videos: dort ist der oeffentliche Name gemeint,
   * und der gehoert der Person. `profile` bleibt darum unangetastet.
   */
  for (const k of contacts) {
    const eintrag = users[k.id];
    if (eintrag && k.name && eintrag.name !== k.name) eintrag.name = k.name;
  }

  const alleChats = chats as (Chat & { archiviert?: boolean })[];

  const alles: AlleDaten = {
    users,
    profile,
    contacts,
    chats: alleChats.filter((c) => !c.archiviert),
    archivierteChats: alleChats.filter((c) => c.archiviert),
    communityChats,
    stories: storyListen.messenger,
    storiesVideos: storyListen.videos,
    storiesVideosAlle: storyListen.videosAlle,
    posts: beitraege.posts,
    videos: beitraege.videos,
    clips: beitraege.clips,
    communities,
    hashtags,
    sounds,
    places,
    mitteilungen,
    gefolgt,
    angefragt,
    folgeanfragen,
    ...eigeneListen,
    eigenesProfil: {
      name: users[ICH]?.name ?? '',
      bio: profile[ICH]?.bio ?? '',
      link: profile[ICH]?.link ?? '',
      pronomen: profile[ICH]?.pronomen ?? '',
      links: profile[ICH]?.links ?? [],
    },
    highlights: profile[ICH]?.highlights ?? [],
    playlists: profile[ICH]?.playlists ?? [],
    spende: (profile[ICH] as { spende?: Spende | null } | undefined)?.spende ?? null,
    ...insightDaten,
    insightStreaks,
    insightZiele,
    sichtbarkeit: sichtbarkeit ?? {},
    sichtbarkeitFehlt: !sichtbarkeit,
    zustandFehlt: beitraege.zustandFehlt,
    keinInteresse,
    kontaktBilder,
    ichId,
    geladen: new Date().toISOString(),
  };

  /*
   * Fund 4 (Sicherheitspruefung 04.09.2026): der Medieneimer ist nicht mehr
   * oeffentlich. Hier, an der Stelle, an der alles zusammenlaeuft, werden
   * saemtliche Adressen gegen unterschriebene getauscht. Die Einzellader
   * unten machen dasselbe fuer sich — der Aufruf ist wiederholbar, eine
   * bereits unterschriebene Adresse wird nicht noch einmal angefasst.
   */
  return signiereMedien(client, alles);
}

// ============================================================================
// Was das Handbuch verlangt — nachgetragen am 01.09.2026
// ============================================================================

/**
 * Die eigenen Insight Times.
 *
 * Gibt je Person die Tage in Folge zurück und dazu, wer heute schon gesendet
 * hat. Das zweite braucht die Chatliste, um die Zahl grau zu zeigen, solange
 * der Tag noch nicht vollständig ist — sonst sieht eine Kette, die gleich
 * reißt, genauso aus wie eine sichere.
 */
export async function ladeInsightStreaks(
  client: SupabaseClient,
  ichId: string
): Promise<Record<string, InsightStreak>> {
  const { data, error } = await client
    .from('insight_streaks')
    .select('user_a, user_b, tage, letzter_tag, a_gesendet, b_gesendet')
    .or(`user_a.eq.${ichId},user_b.eq.${ichId}`);
  if (error) throw error;

  const heute = new Date().toISOString().slice(0, 10);
  const raus: Record<string, InsightStreak> = {};

  for (const z of (data ?? []) as any[]) {
    const ichBinA = z.user_a === ichId;
    const partner = ichBinA ? z.user_b : z.user_a;
    const meins = ichBinA ? z.a_gesendet : z.b_gesendet;
    const seins = ichBinA ? z.b_gesendet : z.a_gesendet;

    /*
     * Eine Kette, deren letzter vollständiger Tag vor gestern lag, ist
     * gerissen — auch wenn in der Zeile noch eine Zahl steht. Die Datenbank
     * setzt sie erst beim nächsten Senden zurück; bis dahin würde die Liste
     * eine Zahl zeigen, die es nicht mehr gibt.
     */
    const gestern = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const lebt = z.letzter_tag === heute || z.letzter_tag === gestern;

    raus[partner] = {
      userId: partner,
      tage: lebt ? z.tage ?? 0 : 0,
      heuteGesendet: meins === heute,
      heuteEmpfangen: seins === heute,
    };
  }
  return raus;
}

/** Die feste Empfängerliste für Insights. */
export async function ladeInsightZiele(
  client: SupabaseClient,
  ichId: string
): Promise<string[]> {
  const { data, error } = await client
    .from('insight_targets')
    .select('target_id')
    .eq('user_id', ichId);
  if (error) throw error;
  return ((data ?? []) as any[]).map((z) => z.target_id);
}

/** Status enthält auch Einmalansichten, deren Medium bereits verbraucht ist. */
export async function ladeInsights(
  client: SupabaseClient,
  ichId: string,
): Promise<{ insights: Insight[]; insightStatus: InsightStatus[] }> {
  const [empfangen, gesendet] = await Promise.all([
    client
      .from('insight_recipients')
      .select(
        'gesehen_at, insights!inner(id, sender_id, media_url, media_type, filter, dauer, einmal, gespeichert, ablauf_at, created_at)',
      )
      .eq('user_id', ichId)
      .order('insights(created_at)', { ascending: false })
      .order('insight_id', { ascending: false })
      .limit(200),
    client
      .from('insights')
      .select('id, media_type, ablauf_at, created_at, einmal, insight_recipients(user_id)')
      .eq('sender_id', ichId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(200),
  ]);
  if (empfangen.error) throw empfangen.error;
  if (gesendet.error) throw gesendet.error;

  type Zeile = {
    id: string;
    media_type: Insight['mediaTyp'];
    einmal: boolean;
    ablauf_at: string | null;
    created_at: string;
  };
  type Empfang = {
    gesehen_at: string | null;
    insights: Zeile & {
      sender_id: string;
      media_url: string;
      filter: string | null;
      dauer: number | null;
      gespeichert: boolean;
    };
  };
  const erhalten = (empfangen.data ?? []) as unknown as Empfang[];
  const ausgang = (gesendet.data ?? []) as (Zeile & {
    insight_recipients: { user_id: string }[];
  })[];
  const status = (zeile: Zeile, kontaktId: string, richtung: InsightStatus['richtung'], gesehen: boolean): InsightStatus => ({
    id: zeile.id,
    kontaktId,
    medienart: zeile.media_type,
    erstellt: zeile.created_at,
    ablauf: zeile.ablauf_at,
    richtung,
    einmal: zeile.einmal,
    gesehen,
  });

  const jetzt = Date.now();
  const offen = erhalten
    .filter(({ insights: i, gesehen_at }) => (!gesehen_at || !i.einmal) && (!i.ablauf_at || Date.parse(i.ablauf_at) > jetzt))
    .map(({ insights: i, gesehen_at }) => ({
      id: i.id,
      senderId: i.sender_id === ichId ? ICH : i.sender_id,
      mediaUrl: i.media_url,
      mediaTyp: i.media_type,
      filter: i.filter ?? '',
      dauer: i.dauer ?? 0,
      einmal: i.einmal,
      gespeichert: i.gespeichert,
      zeit: zeitText(i.created_at),
      ablauf: i.ablauf_at,
      gesehen: Boolean(gesehen_at),
    }));

  // Der Ausgang trägt nur den Versandstatus. Gelesen wird der Öffnungsstand
  // ausschließlich für selbst empfangene Insights.
  const gesendetJeKontakt = new Map<string, InsightStatus>();
  for (const i of ausgang) {
    for (const r of i.insight_recipients) {
      if (!gesendetJeKontakt.has(r.user_id))
        gesendetJeKontakt.set(r.user_id, status(i, r.user_id, 'gesendet', false));
    }
  }

  return {
    insights: await signiereMedien(client, offen),
    insightStatus: [
      ...erhalten.map(({ insights: i, gesehen_at }) => status(i, i.sender_id, 'empfangen', Boolean(gesehen_at))),
      ...gesendetJeKontakt.values(),
    ],
  };
}

/**
 * Die Umfragen zu einer Reihe von Trägern — Beiträge, Storys oder Kanäle.
 *
 * Stimmen und eigene Wahl kommen mit, weil eine Umfrage ohne beides nur eine
 * Liste von Sätzen ist.
 */
export async function ladeUmfragen(
  client: SupabaseClient,
  ichId: string,
  art: 'post' | 'story' | 'channel',
  traegerIds: string[]
): Promise<Record<string, Umfrage>> {
  // Lokale Entwürfe haben noch keine Datenbankkennung. Eine solche ID
  // würde die UUID-Abfrage auch für alle bereits gespeicherten Beiträge abbrechen.
  const datenbankIds = [...new Set((traegerIds || []).filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ))];
  if (!datenbankIds.length) return {};

  const { data, error } = await inTeilen(datenbankIds, (teil) => client
    .from('polls')
    /*
     * "!poll_id" ist noetig, nicht Zierde. poll_votes zeigt auf polls UND auf
     * poll_options; PostgREST liest daraus einen zweiten, indirekten Weg
     * zwischen den beiden Tabellen und weigert sich dann mit "more than one
     * relationship was found". Der Hinweis nennt die Spalte, ueber die
     * verbunden werden soll — die Spalte und nicht den Namen des Fremd-
     * schluessels, denn ein umbenannter Constraint waere hier ein stiller
     * Ausfall aller Umfragen.
     */
    .select('id, traeger_id, frage, mehrfach, ende_at, poll_options!poll_id(id, text, position)')
    .eq('traeger_art', art)
    .in('traeger_id', teil));
  if (error) throw error;

  const umfragen = (data ?? []) as any[];
  if (!umfragen.length) return {};

  const { data: stimmen } = await inTeilen(umfragen.map((u) => u.id), (teil) => client
    .from('poll_votes')
    .select('poll_id, option_id, user_id')
    .in('poll_id', teil));

  const proOption = new Map<string, number>();
  const eigene = new Set<string>();
  for (const s of ((stimmen ?? []) as any[])) {
    proOption.set(s.option_id, (proOption.get(s.option_id) ?? 0) + 1);
    if (s.user_id === ichId) eigene.add(s.option_id);
  }

  const raus: Record<string, Umfrage> = {};
  for (const u of umfragen) {
    const antworten = (u.poll_options ?? [])
      .slice()
      .sort((a: any, b: any) => a.position - b.position)
      .map((o: any) => ({
        id: o.id,
        text: o.text,
        stimmen: proOption.get(o.id) ?? 0,
        gewaehlt: eigene.has(o.id),
      }));

    raus[u.traeger_id] = {
      id: u.id,
      frage: u.frage,
      mehrfach: u.mehrfach,
      endeAt: u.ende_at,
      beendet: Boolean(u.ende_at && new Date(u.ende_at) < new Date()),
      antworten,
      gesamt: antworten.reduce((s: number, a: any) => s + a.stimmen, 0),
    };
  }
  return raus;
}

const SichtbarkeitRegeln = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');

/**
 * Die eigenen Sichtbarkeitsstufen samt Ausnahmelisten.
 *
 * Fehlt ein Bereich, gilt „alle" — so verhalten sich Bestandskonten wie
 * vorher, statt nach dem Einspielen plötzlich alles zu verbergen.
 */
export async function ladeSichtbarkeit(
  client: SupabaseClient,
  ichId: string
): Promise<Record<string, Sichtbarkeit>> {
  const [{ data: stufen, error: f1 }, { data: ausnahmen, error: f2 }] = await Promise.all([
    client.from('visibility_settings').select('bereich, stufe').eq('user_id', ichId),
    // E16-6 (Schema 148): jede Ausnahme gehört zu einer Liste.
    client.from('visibility_exceptions').select('bereich, liste, target_id').eq('user_id', ichId),
  ]);
  if (f1 || f2) throw f1 ?? f2;

  const raus: Record<string, Sichtbarkeit> = {};
  const leer = (bereich: string): Sichtbarkeit => ({
    stufe: SichtbarkeitRegeln.standardStufe(bereich), ausnahmen: [], erlaubt: [], gesperrt: [],
  });
  for (const s of ((stufen ?? []) as any[])) {
    raus[s.bereich] = { ...leer(s.bereich), stufe: s.stufe };
  }
  for (const a of ((ausnahmen ?? []) as any[])) {
    if (!raus[a.bereich]) raus[a.bereich] = leer(a.bereich);
    (a.liste === 'erlaubt' ? raus[a.bereich].erlaubt : raus[a.bereich].gesperrt).push(a.target_id);
  }
  for (const b of Object.keys(raus)) {
    const liste = SichtbarkeitRegeln.listeFuer(raus[b].stufe);
    raus[b].ausnahmen = liste === 'erlaubt' ? raus[b].erlaubt : liste === 'gesperrt' ? raus[b].gesperrt : [];
  }
  // Bereiche ohne Zeile (z. B. info_messenger: Standard „Meine Kontakte“).
  for (const b of ['story', 'profilbild_messenger', 'info_messenger', 'profilbild_profil', 'info_profil', 'nutzerstatus']) {
    if (!raus[b]) raus[b] = leer(b);
  }

  return raus;
}

/**
 * Die „Insights" aus den Einstellungen — Statistik zum eigenen Content.
 *
 * Nicht zu verwechseln mit einem *Insight* (Foto an ausgewaehlte Personen).
 * Das Handbuch nennt beides so; hier ist die Statistik gemeint: Aufrufe und
 * Reichweite, nur fuer einen selbst sichtbar.
 *
 * Bis zum 02.09.2026 standen hier in App und Website dieselben vier
 * erfundenen Zahlen im Code — 340 Follower, 1.284 Aufrufe, 46 neue Follower.
 * Sie standen unter einer Ueberschrift, die Auskunft verspricht, und waren
 * bei jedem Konto gleich. Jetzt kommt jede der vier aus der Datenbank.
 *
 * „Neue Follower (30 Tage)" liest `follows.created_at`; die Aufrufe sind die
 * Summe ueber die eigenen Beitraege. Ein Zeitfenster gibt es dort nicht —
 * `posts.views` ist ein Zaehlerstand, kein Verlauf. Deshalb heisst die Zeile
 * „Aufrufe gesamt" und nicht mehr „Aufrufe (30 Tage)": lieber eine ehrliche
 * Zahl als eine, die einen Zeitraum behauptet, den niemand misst.
 */
export interface Statistik {
  beitraege: number;
  follower: number;
  /** Summe der Aufrufe über alle eigenen Beiträge. Ein Zählerstand. */
  aufrufe: number;
  follower30: number;
  follower7: number;
  /** Wie oft das eigene Profil aufgerufen wurde — mit Verlauf. */
  profilaufrufe: number;
  profilaufrufe30: number;
  profilaufrufe7: number;
  /** Wie viele verschiedene Menschen in dreißig Tagen. */
  besucher30: number;
}

export async function ladeStatistik(
  client: SupabaseClient,
  ichId: string
): Promise<Statistik> {
  const { data, error } = await client
    .from('profil_statistik')
    .select('*')
    .eq('id', ichId)
    .maybeSingle();
  if (error) throw error;

  const z = (wert: unknown) => Number(wert ?? 0);
  return {
    beitraege: z((data as any)?.beitraege),
    follower: z((data as any)?.follower),
    aufrufe: z((data as any)?.aufrufe_beitraege),
    follower30: z((data as any)?.follower_30),
    follower7: z((data as any)?.follower_7),
    profilaufrufe: z((data as any)?.profilaufrufe),
    profilaufrufe30: z((data as any)?.profilaufrufe_30),
    profilaufrufe7: z((data as any)?.profilaufrufe_7),
    besucher30: z((data as any)?.besucher_30),
  };
}

/**
 * Schalter und Auswahlen aus den Einstellungen.
 *
 * Bis zum 03.09.2026 lagen sie im Bildschirmzustand — neun Schalter und
 * achtzehn Auswahlen, weg beim nächsten Start. Im Code stand sogar der
 * Grund: „dauerhaft speichern kann erst das Backend". Das gibt es jetzt.
 *
 * Zurück kommt nur, was wirklich gesetzt wurde. Was fehlt, gilt als
 * Auslieferungszustand — sonst müsste jede neue Einstellung erst für alle
 * bestehenden Konten nachgetragen werden.
 */
export async function ladeEinstellungen(
  client: SupabaseClient,
  ichId: string
): Promise<Record<string, string>> {
  const { data, error } = await client
    .from('user_settings')
    .select('schluessel, wert')
    .eq('user_id', ichId);
  if (error) throw error;

  const raus: Record<string, string> = {};
  for (const zeile of (data ?? []) as any[]) raus[zeile.schluessel] = zeile.wert;
  return raus;
}

/** Der eigene Bann-Verlauf — mit Grund, wie das Handbuch es verlangt. */
export async function ladeBanne(client: SupabaseClient, ichId: string) {
  const { data, error } = await client
    .from('profile_bans')
    .select('id, bereich, grund, ausloeser, von_at, bis_at, aufgehoben')
    .eq('user_id', ichId)
    .order('von_at', { ascending: false });
  if (error) throw error;

  const jetzt = Date.now();
  return ((data ?? []) as any[]).map((b) => ({
    id: b.id,
    bereich: b.bereich as string,
    grund: b.grund as string,
    ausloeser: (b.ausloeser ?? '') as string,
    von: zeitText(b.von_at),
    bis: b.bis_at ? zeitText(b.bis_at) : null,
    laeuft:
      !b.aufgehoben && (!b.bis_at || new Date(b.bis_at).getTime() > jetzt),
  }));
}

/** Die Live-Kommentarspalte zu einem Stream. */
export async function ladeStreamKommentare(client: SupabaseClient, postId: string) {
  /*
   * Nachtrag 4.3c (11.10.2026): `reply_to` (Schema 92) — Antwort mit Zitat
   * wie im Chat. Fehlt die Spalte noch, einmal ohne. Die Einbettung heißt
   * `profiles!user_id`, damit sie eindeutig bleibt, falls später eine
   * zweite Verbindung zu profiles dazukommt. Gleich in
   * web/server/supabase-api.js.
   */
  const abfrage = (spalten: string) =>
    client
      .from('stream_comments')
      .select(spalten)
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(200);
  let { data, error } = await abfrage('id, user_id, text, created_at, reply_to, profiles!user_id(id, name)');
  if (error && Kommentar.fehltSpalte(error)) {
    ({ data, error } = await abfrage('id, user_id, text, created_at, profiles!user_id(id, name)'));
  }
  if (error) throw error;

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  return signiereMedien(client, Kommentar.liveBezuege(((data ?? []) as any[]).map((k) => ({
    id: k.id as string,
    userId: k.user_id as string,
    name: (k.profiles?.name ?? '') as string,
    text: k.text as string,
    zeit: chatZeit(k.created_at),
    antwortAufId: (k.reply_to ?? null) as string | null,
  }))));
}

/**
 * Kasten 8.6: die Wortmeldungen EINER Sitzung (Schema 90, sitzung_id), in
 * der Reihenfolge, in der gesprochen wurde — wer, wann, was. Gelesen wird
 * unter der Regel „PTT in eigenen Communitys lesen" (Mitglied +
 * sichtbar_fuer). Gleiche Abfrage in web/server/supabase-api.js.
 */
export async function ladePttSitzung(client: SupabaseClient, sitzungId: string) {
  const { data, error } = await client
    .from('ptt_messages')
    .select('id, sender_id, audio_url, dauer, created_at, profiles(id, name)')
    .eq('sitzung_id', sitzungId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return signiereMedien(client, ((data ?? []) as any[]).map((p) => ({
    id: p.id as string,
    userId: p.sender_id as string,
    name: (p.profiles?.name ?? '') as string,
    audioUrl: p.audio_url as string,
    dauer: Number(p.dauer ?? 0),
    zeitpunkt: p.created_at as string,
  })));
}

/** Push-to-Talk-Nachrichten einer Community, neueste zuerst. */
export async function ladePtt(client: SupabaseClient, communityId: string) {
  const { data, error } = await client
    .from('ptt_messages')
    .select('id, sender_id, audio_url, dauer, created_at, channel_id, profiles(id, name)')
    .eq('community_id', communityId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;

  // Fund 4: Medienadressen unterschreiben (siehe lib/medien.ts).
  return signiereMedien(client, ((data ?? []) as any[]).map((p) => ({
    id: p.id,
    userId: p.sender_id,
    name: p.profiles?.name ?? '',
    audioUrl: p.audio_url,
    dauer: p.dauer ?? 0,
    kanalId: p.channel_id,
    zeit: chatZeit(p.created_at),
  })));
}

/** Eine Antwort auf eine Karte. `name` nur, wenn das Profil lesbar ist. */
export interface KartenStimme extends Stimme { name?: string }
export interface KartenStand {
  stimmen: Record<string, KartenStimme[]>;
  anfragen: Record<string, Standortanfrage>;
}

/**
 * Stimmen, Zusagen und Standortanfragen zu den Karten eines Chats (Schema 189).
 * Eigene Abfrage neben dem Verlauf: Eine Stimme ändert keine Nachricht, auch
 * nicht bei einer Abstimmung von vor drei Wochen.
 */
export async function ladeKartenStand(
  client: SupabaseClient, ichId: string, kanal: boolean, karten: string[], anfragen: string[]
): Promise<KartenStand> {
  const spalte = kanal ? 'kanal_message_id' : 'message_id';
  const stand: KartenStand = { stimmen: {}, anfragen: {} };
  for (let i = 0; i < karten.length; i += 100) {
    for (let ab = 0; ; ab += 1000) {
      const { data, error } = await client.from('chat_antworten')
        .select(`${spalte}, user_id, auswahl, profiles!user_id(name)`)
        .in(spalte, karten.slice(i, i + 100)).order('id').range(ab, ab + 999);
      if (error) throw error;
      for (const z of (data ?? []) as any[]) {
        (stand.stimmen[z[spalte]] ??= []).push({ userId: z.user_id === ichId ? ICH : z.user_id, auswahl: z.auswahl, name: z.profiles?.name });
      }
      if ((data ?? []).length < 1000) break;
    }
  }
  for (let i = 0; i < anfragen.length; i += 100) {
    const { data, error } = await client.from('location_requests')
      .select('id, message_id, zustand, created_at, minuten').in('message_id', anfragen.slice(i, i + 100));
    if (error) throw error;
    for (const z of (data ?? []) as any[]) {
      stand.anfragen[z.message_id] = { id: z.id, zustand: z.zustand, angelegt: z.created_at, minuten: z.minuten ?? undefined };
    }
  }
  return stand;
}

/** Vorgemerkte Summe eines sichtbaren Livestreams, in Cent. */
export async function ladeSpendenSumme(
  client: SupabaseClient,
  postId: string
): Promise<number | null> {
  const { data, error } = await client.rpc('stream_spendenstand', { p_post: postId });
  return error || data == null ? null : Number(data);
}
