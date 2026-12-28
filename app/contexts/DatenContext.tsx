/**
 * Die Inhalte der App — aus Supabase, für alle Bildschirme.
 *
 * Vorher las jeder Bildschirm einzeln aus `app/mocks/index.ts`. Sechsund-
 * zwanzig Dateien, ein fester Bestand, der sich nie änderte und mit dem, was
 * die Website zeigte, nichts zu tun hatte.
 *
 * Jetzt wird einmal beim Anmelden geladen und hier bereitgehalten. `useDaten()`
 * gibt jedem Bildschirm dieselben Listen — dieselben, die auch die Website
 * über /api/bootstrap bekommt.
 *
 * Wer etwas ändert, ruft danach `neuLaden()`. Das ist absichtlich einfach
 * gehalten: eine Änderung geht in die Datenbank und wird von dort neu geholt,
 * statt an zwei Stellen mitgeführt zu werden. Was man sieht, steht damit
 * wirklich in der Datenbank — der häufigste Weg, wie Anzeige und Wirklichkeit
 * auseinander laufen, ist damit zu.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AlleDaten, ladeAlles, ladeChatlisten, ladeChatlistenStand, ladePersonen, ladeBeitraege } from '../lib/daten';
import type { Chat, Profile, Sichtbarkeit, User } from '../types';
import { meinSchluessel } from '../lib/krypto';
import { useGeplantAuffrischen } from '../lib/geplant';
import { AuthContext } from './AuthContext';
import { useSupabase } from './SupabaseContext';
import * as Aktion from '../lib/aktionen';
const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');

const SichtRegeln = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');

/** Eine Änderung an der Sichtbarkeit: neue Stufe, oder eine Person auf/von einer Liste. */
export type SichtAenderung =
  | { stufe: Aktion.SichtbarkeitStufe }
  | { person: string; liste: 'erlaubt' | 'gesperrt'; drauf: boolean };

interface OffeneSicht { nr: number; konto: string; bereich: Aktion.SichtbarkeitBereich; was: SichtAenderung }

/** Der Stand eines Bereichs; ohne Eintrag gilt seine Standardstufe. */
export const sichtVon = (alle: Record<string, Sichtbarkeit>, bereich: string): Sichtbarkeit =>
  alle[bereich] ?? { stufe: SichtRegeln.standardStufe(bereich), ausnahmen: [], erlaubt: [], gesperrt: [] };

/** Eine Änderung auf einen Stand anwenden. Zweimal angewandt ergibt dasselbe wie einmal. */
function sichtMit(alle: Record<string, Sichtbarkeit>, bereich: string, was: SichtAenderung): Record<string, Sichtbarkeit> {
  const neu = { ...sichtVon(alle, bereich) };
  if ('stufe' in was) neu.stufe = was.stufe;
  else {
    const ohne = neu[was.liste].filter((id) => id !== was.person);
    neu[was.liste] = was.drauf ? [...ohne, was.person] : ohne;
  }
  const liste = SichtRegeln.listeFuer(neu.stufe);
  neu.ausnahmen = liste ? neu[liste] : [];
  return { ...alle, [bereich]: neu };
}

/** Fehlen die eigenen Likes und Merkungen, gelten für bekannte Beiträge die bisherigen weiter. */
function zustandBehalten(neu: AlleDaten, alt: AlleDaten): AlleDaten {
  if (!neu.zustandFehlt || neu.ichId !== alt.ichId) return neu;
  const wie = <E extends { id: string; liked?: boolean; saved?: boolean; disliked?: boolean; reposted?: boolean }>(liste: E[], bisher: E[]) => {
    const da = new Map(bisher.map((e) => [e.id, e]));
    return liste.map((e) => {
      const b = da.get(e.id);
      return b ? { ...e, liked: b.liked, saved: b.saved, disliked: b.disliked, reposted: b.reposted } : e;
    });
  };
  return { ...neu, posts: wie(neu.posts, alt.posts), videos: wie(neu.videos, alt.videos), clips: wie(neu.clips, alt.clips) };
}

const LEER: AlleDaten = {
  users: {},
  profile: {},
  contacts: [],
  chats: [],
  archivierteChats: [],
  communityChats: [],
  stories: [],
  storiesVideos: [],
  storiesVideosAlle: [],
  posts: [],
  videos: [],
  clips: [],
  communities: [],
  hashtags: [],
  sounds: [],
  places: [],
  mitteilungen: [],
  gefolgt: [],
  angefragt: [],
  folgeanfragen: [],
  blockiert: [],
  blockiertIn: {},
  stummgeschaltet: [],
  markierte: [],
  eigenesProfil: { name: '', bio: '', link: '', pronomen: '', links: [] },
  highlights: [],
  playlists: [],
  spende: null,
  insights: [],
  insightStatus: [],
  insightStreaks: {},
  insightZiele: [],
  sichtbarkeit: {},
  keinInteresse: [],
  kontaktBilder: {},
  ichId: '',
  geladen: '',
};

type Beitragsart = 'post' | 'reel' | 'clip';

interface DatenWert extends AlleDaten {
  /**
   * Kennung aus der Sitzung: sofort da, auch wenn der Bestand noch lädt
   * (26.12.2026). Vorher kam sie aus dem Bestand, und wer in den ersten Sekunden
   * eine Einstellung speicherte, las „Dafür musst du angemeldet sein“. Ob der
   * Bestand schon da ist, sagt `geladen`.
   */
  ichId: string;
  /**
   * Warum gerade nichts geändert werden darf, das den gespeicherten Stand
   * voraussetzt (Umschalter, Profilfelder); null, sobald der Bestand da ist.
   */
  nochNichtDa: string | null;
  /** Läuft gerade ein Ladevorgang? Beim ersten Mal steht der Bildschirm noch leer. */
  laedt: boolean;
  /**
   * Was schiefging. Nicht null zu lassen ist Absicht: ein Fehler, der still
   * zu einer leeren Liste wird, sieht aus wie „es gibt nichts" — und genau
   * das hat monatelang verborgen, dass gar nichts ankam.
   */
  fehler: string | null;
  neuLaden: () => Promise<void>;
  /**
   * Sichtbarkeit ändern: sofort überall anzeigen, im Hintergrund speichern
   * (Messenger-Feedback Dezember 2026, Kasten 10). Gibt `false`, wenn es nicht
   * gespeichert wurde — dann steht wieder der bestätigte Stand da. Eine schon
   * überholte Wahl meldet nichts.
   */
  sichtbarkeitAendern: (bereich: Aktion.SichtbarkeitBereich, was: SichtAenderung) => Promise<boolean>;
  insightGesehenMerken: (id: string) => void;
  beitragNachladen: (id: string, erneutPruefen?: boolean) => Promise<Beitragsart | null>;
  /**
   * Nur die Chatlisten neu holen (Kasten 27) — nach dem Zurueckkehren aus
   * einem Chat und im Takt, wenn sich ihr Stand in der Datenbank geaendert
   * hat. `neuLaden` holt alles und waere dafuer zu schwer.
   */
  chatsNeuLaden: () => Promise<boolean>;
  /** Eine eben gespeicherte Chat-Einstellung sofort überall zeigen; danach lädt die Liste nach. */
  chatAendern: (id: string, werte: Partial<Chat>) => void;
  /** Beginn des zuletzt erfolgreich bestätigten Chatlisten-/Standabrufs. */
  chatsGelesenSeit: number;
  /**
   * Nimmt einen Beitrag sofort aus dem Feed, ohne alles neu zu laden. Das
   * Schreiben in die Datenbank macht das Drei-Punkte-Menue (BeitragOptionen).
   */
  keinInteresseMerken: (beitragId: string) => void;
  /**
   * Eine einzeln nachgeladene Person (ladePerson) in den gemeinsamen Bestand
   * übernehmen — Codex-Fund Runde 2, 05.11.2026. Bis hierher hielt das
   * fremde Profil sie nur für sich; Optionen (Blockieren/Melden), Follower
   * und Gefolgt lasen `users` und fanden sie nicht. Überschreibt nichts,
   * was ladeAlles schon geliefert hat.
   */
  /** `konto`: für wen geladen wurde. Nach einem Kontowechsel wird die Antwort verworfen. */
  personMerken: (eintrag: { user: User; profile: Profile }, konto: string) => void;
  /**
   * Fehlende Personen per ID nachladen und übernehmen (ladePersonen). Jede
   * ID wird je Anmeldung höchstens EINMAL versucht — auch nach einem
   * Fehler oder „gibt es nicht" nicht erneut, sonst liefe bei jedem
   * Zeichnen eine neue Abfrage (Lehre „Fehlerwert gleich Ladewert").
   * Antwort: 'fertig' (geladen oder nichts zu tun) oder 'fehler'.
   */
  personenNachladen: (ids: string[]) => Promise<'fertig' | 'fehler'>;
}

const DatenContext = createContext<DatenWert | null>(null);

export const useDaten = () => {
  const wert = useContext(DatenContext);
  if (!wert) throw new Error('useDaten braucht den DatenProvider');
  return wert;
};

type Nachgeladen = { users: Record<string, User>; profile: Record<string, Profile> };
const OHNE_PERSONEN: Nachgeladen = { users: {}, profile: {} };

export const DatenProvider = ({ children }: { children: React.ReactNode }) => {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const ichId = user?.id ?? '';
  const kontoRef=useRef(ichId);kontoRef.current=ichId;

  const [daten, setDaten] = useState<AlleDaten>(LEER);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const ladeVorgang = useRef<{ konto: string; antwort: Promise<AlleDaten> } | null>(null);

  /*
   * Nachgeladene Personen (außerhalb der ersten 500 aus ladeNutzer). Eigener
   * Zustand statt in `daten`: neuLaden ersetzt `daten` ganz und hätte sie
   * sonst wieder vergessen — das offene Profil stünde plötzlich ohne Person
   * da. Gilt nur für das Konto, das sie geladen hat (Telefonnummern seiner
   * Kontakte): geprüft beim Lesen, denn ein Effekt leert erst nach dem ersten Bild.
   */
  const [extraStand, setExtraStand] = useState<{ konto: string | null } & Nachgeladen>({ konto: null, ...OHNE_PERSONEN });
  const extra: Nachgeladen = extraStand.konto === ichId ? extraStand : OHNE_PERSONEN;
  const extraErgaenzen = useCallback((konto: string, neu: (x: Nachgeladen) => Nachgeladen) => {
    if (kontoRef.current !== konto) return;
    setExtraStand((x) => {
      const alt = x.konto === konto ? x : OHNE_PERSONEN;
      const danach = neu(alt);
      return danach === x ? x : { konto, ...danach };
    });
  }, []);
  const versucht = useRef<Set<string>>(new Set());
  useEffect(() => {
    versucht.current = new Set();
    return () => setExtraStand({ konto: null, ...OHNE_PERSONEN });
  }, [ichId]);

  /*
   * Sichtbarkeit: was gewählt, aber noch nicht bestätigt ist, liegt als Liste
   * über dem geladenen Stand. Vorher wartete jede Wahl auf die Datenbank UND
   * auf einen vollen neuLaden() — Sekunden, in denen der Knopf tot wirkte.
   * Scheitert ein Schreiben, fällt nur dieser Eintrag weg.
   */
  const [offeneSicht, setOffeneSicht] = useState<OffeneSicht[]>([]);
  const sichtNr = useRef(0);
  /**
   * Bestätigte Änderungen. Sie bleiben in der Schicht, bis ein Laden eintrifft,
   * das nach ihnen begann: ein älteres kennt sie nicht, und vor dem ersten
   * Laden gibt es noch gar keinen Stand, in den sie gehören.
   */
  const sichtBestaetigt = useRef(new Set<number>());
  const sichtReihe = useRef<Record<string, Promise<unknown>>>({});
  /** Je Stufe bzw. Person die jüngste Wahl: scheitert eine schon überholte, gibt es nichts zu melden. */
  const sichtLetzte = useRef<Record<string, number>>({});

  const sichtbarkeitAendern = useCallback(
    (bereich: Aktion.SichtbarkeitBereich, was: SichtAenderung): Promise<boolean> => {
      if (!supabase || !ichId) return Promise.resolve(false);
      const nr = ++sichtNr.current;
      const ziel = `${ichId}:${bereich}:${'stufe' in was ? 'stufe' : `${was.liste}:${was.person}`}`;
      sichtLetzte.current[ziel] = nr;
      setOffeneSicht((o) => [...o, { nr, konto: ichId, bereich, was }]);
      // Je Bereich nacheinander: sonst kann die vorletzte Wahl zuletzt ankommen.
      const schluessel = `${ichId}:${bereich}`;
      const lauf = (sichtReihe.current[schluessel] ?? Promise.resolve()).then(async () => {
        let gespeichert = false;
        try {
          if (kontoRef.current !== ichId) return false;
          if ('stufe' in was) await Aktion.sichtbarkeitSetzen(supabase, ichId, bereich, was.stufe);
          else await Aktion.sichtbarkeitAusnahme(supabase, ichId, bereich, was.person, was.liste, was.drauf);
          gespeichert = true;
          sichtBestaetigt.current.add(nr);
        } catch (e: any) {
          console.error('Sichtbarkeit speichern fehlgeschlagen:', e?.message ?? e);
        } finally {
          if (!gespeichert) setOffeneSicht((o) => o.filter((x) => x.nr !== nr));
        }
        return gespeichert || sichtLetzte.current[ziel] !== nr;
      });
      sichtReihe.current[schluessel] = lauf;
      return lauf;
    },
    [supabase, ichId]
  );
  const sichtbarkeit = useMemo(
    () => offeneSicht.filter((o) => o.konto === ichId).reduce((alle, o) => sichtMit(alle, o.bereich, o.was), daten.ichId === ichId ? daten.sichtbarkeit : LEER.sichtbarkeit),
    [offeneSicht, daten.sichtbarkeit, daten.ichId, ichId]
  );

  const laden = useCallback(async () => {
    if (!supabase || !ichId) {
      ladeVorgang.current = null;
      setDaten(LEER);
      setLaedt(false);
      return;
    }
    setLaedt(true);
    setFehler(null);
    const sichtBekannt = new Set(sichtBestaetigt.current);
    const vorgang = { konto: ichId, antwort: ladeAlles(supabase, ichId) };
    ladeVorgang.current = vorgang;
    try {
      const inhalt = await vorgang.antwort;
      if (ladeVorgang.current === vorgang && kontoRef.current === ichId) {
        if (inhalt.sichtbarkeitFehlt) {
          setDaten((d) => (d.ichId === ichId ? { ...zustandBehalten(inhalt, d), sichtbarkeit: d.sichtbarkeit, sichtbarkeitFehlt: d.sichtbarkeitFehlt } : inhalt));
          return; // die bestätigten Änderungen bleiben in der Schicht
        }
        setDaten((d) => zustandBehalten(inhalt, d));
        setOffeneSicht((o) => o.filter((x) => !sichtBekannt.has(x.nr)));
        sichtBekannt.forEach((nr) => sichtBestaetigt.current.delete(nr));
      }
    } catch (e: any) {
      if (ladeVorgang.current === vorgang && kontoRef.current === ichId) {
        console.error('Inhalte laden fehlgeschlagen:', e?.message ?? e);
        setFehler(e?.message ?? 'Die Inhalte ließen sich nicht laden');
      }
    } finally {
      if (ladeVorgang.current === vorgang) {
        ladeVorgang.current = null;
        setLaedt(false);
      }
    }
  }, [supabase, ichId]);

  // Likes und Merkungen fehlten: nach einer halben Minute noch einmal, bis sie da sind.
  useEffect(() => {
    if (!daten.zustandFehlt) return;
    const t = setTimeout(() => void laden(), 30_000);
    return () => clearTimeout(t);
  }, [daten.zustandFehlt, daten.geladen, laden]);

  // Beim Anmelden laden, beim Abmelden leeren.
  useEffect(() => {
    laden();
  }, [laden]);

  /*
   * "Ich bin da" — beim Start und danach alle zwei Minuten.
   *
   * Ohne diesen Vermerk bliebe `presence` leer, und "zuletzt online" waere
   * eine Anzeige ohne Daten. Genau das war es bis zum 03.09.2026: im
   * Chatkopf stand fest "Online".
   */
  useEffect(() => {
    if (!supabase || !ichId) return;
    Aktion.hierBinIch(supabase);
    const uhr = setInterval(() => Aktion.hierBinIch(supabase), 120000);
    return () => clearInterval(uhr);
  }, [supabase, ichId]);

  /*
   * Die Chatlisten im Takt nachsehen (Kasten 27, 06.10.2026).
   *
   * Bis hierher wurden sie genau einmal geladen — beim Anmelden. Schrieb A
   * danach, stand bei B in der Liste weiter A's vorletzte Nachricht, ohne
   * Ungelesen-Punkt. Henrik las das als „es kommt ein anderer Text an".
   *
   * Gefragt wird zuerst nur der Stand (ladeChatlistenStand, zwei kleine
   * Abfragen). Nur wenn der sich geaendert hat, werden die Listen neu
   * geholt. Im Hintergrund wird nicht gefragt; beim Zurueckkommen sofort.
   *
   * Kasten AF 1 (21.10.2026): dazu die Klingel `nutzer:<ich>` (Schema 100) —
   * neue oder geaenderte Nachricht in einem eigenen Chat, eigene
   * Mitgliedszeile geaendert. Mit verbundener Klingel fragt der Takt nur noch
   * alle INTERVALL_LISTE_MIT_KLINGEL_MS.
   */
  const listenStand = useRef<string | null>(null);
  const chatListenLauf = useRef(0);
  const [chatsGelesenSeit, setChatsGelesenSeit] = useState(0);

  const chatsNeuLaden = useCallback(async () => {
    if (!supabase || !ichId) return false;
    const lauf = ++chatListenLauf.current;
    const gelesenSeit = Date.now();
    try {
      const listen = await ladeChatlisten(supabase, ichId);
      if (lauf !== chatListenLauf.current) return false;
      setDaten((d) => (d.ichId === ichId ? { ...d, ...listen } : d));
      setChatsGelesenSeit(gelesenSeit);
      return true;
    } catch (e: any) {
      console.warn('Chatliste nachladen fehlgeschlagen:', e?.message ?? e);
      return false;
    }
  }, [supabase, ichId]);

  const chatAendern = useCallback((id: string, werte: Partial<Chat>) => {
    const liste = (chats: Chat[]) => chats.map((c) => (c.id === id ? { ...c, ...werte } : c));
    setDaten((d) => ({ ...d, chats: liste(d.chats), archivierteChats: liste(d.archivierteChats), communityChats: liste(d.communityChats) }));
    // Zählt den Lauf hoch: Eine ältere Antwort, die noch unterwegs ist, überschreibt das nicht.
    void chatsNeuLaden();
  }, [chatsNeuLaden]);

  useEffect(() => {
    if (!supabase || !ichId) return;
    let aus = false;
    let laeuft = false;
    let nochmal = false;
    let kuvertVersion = 0;
    let kuvertBestaetigt = 0;
    let klingelDa = false;
    let letzteAbfrage = 0;
    listenStand.current = null;
    ++chatListenLauf.current;
    setChatsGelesenSeit(0);

    const nachsehen = async (geklingelt = false, kuvert = false) => {
      if (kuvert) kuvertVersion++;
      if (aus || AppState.currentState !== 'active') return;
      if (laeuft) {
        if (geklingelt) nochmal = true;
        return;
      }
      if (!geklingelt && !ChatAbgleich.faellig('liste', klingelDa, letzteAbfrage, Date.now())) return;
      laeuft = true;
      const kuvertVorher = kuvertVersion;
      letzteAbfrage = Date.now();
      const lauf = ++chatListenLauf.current;
      const gelesenSeit = letzteAbfrage;
      try {
        const stand = await ladeChatlistenStand(supabase, ichId);
        if (aus || stand === null || lauf !== chatListenLauf.current) return;
        const vorher = listenStand.current;
        if (kuvertVorher !== kuvertBestaetigt || vorher !== stand) {
          const listen = await ladeChatlisten(supabase, ichId);
          if (aus || lauf !== chatListenLauf.current) return;
          setDaten((d) => (d.ichId === ichId ? { ...d, ...listen } : d));
          listenStand.current = stand; // Erst erfolgreichen Listenabruf bestätigen.
          kuvertBestaetigt = kuvertVorher;
        }
        // Auch ein unveränderter Stand bestätigt, dass die vorhandene Liste
        // aktuell ist. Das löst bestätigte Wünsche nach einem Lesefehler ab.
        setChatsGelesenSeit(gelesenSeit);
      } catch (e: any) {
        console.warn('Chatliste nachsehen fehlgeschlagen:', e?.message ?? e);
      } finally {
        laeuft = false;
        if (nochmal && !aus) {
          nochmal = false;
          nachsehen(true);
        }
      }
    };

    nachsehen(true);
    const uhr = setInterval(() => nachsehen(), ChatAbgleich.INTERVALL_LISTE_MS);
    const horcher = AppState.addEventListener('change', (z) => {
      if (z === 'active') nachsehen(true);
    });
    const klingelAus = ChatAbgleich.klingelHoeren(
      supabase,
      ChatAbgleich.klingelThema('nutzer', ichId),
      (art) => nachsehen(true, art === 'kuvert'),
      (verbunden) => {
        klingelDa = verbunden;
      }
    );
    return () => {
      aus = true;
      ++chatListenLauf.current;
      clearInterval(uhr);
      horcher.remove();
      klingelAus();
    };
  }, [supabase, ichId, chatsNeuLaden]);

  /*
   * Den Geraeteschluessel gleich beim Anmelden anlegen, nicht erst beim
   * ersten verschluesselten Chat (Kasten 27). Ein Kuvert bekommt nur, wer
   * im Augenblick des Sendens schon einen Schluessel hat. Bis hierher legte
   * die App ihn erst an, wenn ein Zweierchat geoeffnet wurde — am 04.10.2026
   * vier Sekunden NACH einer eingegangenen Nachricht, die auf diesem Geraet
   * deshalb „nicht lesbar" blieb. Die Website meldet ihren Schluessel schon
   * beim Start an (bootstrap in web/public/app.js).
   */
  useEffect(() => {
    if (!supabase || !ichId) return;
    meinSchluessel(supabase, ichId).catch(() => {
      /* meinSchluessel wirft nicht; ohne Schluessel bleibt es beim Klartext. */
    });
  }, [supabase, ichId]);

  useGeplantAuffrischen(supabase, ichId);

  const keinInteresseMerken = useCallback(
    (beitragId: string) =>
      setDaten((d) => (d.keinInteresse.includes(beitragId) ? d : { ...d, keinInteresse: [...d.keinInteresse, beitragId] })),
    []
  );

  const personMerken = useCallback((eintrag: { user: User; profile: Profile }, konto: string) => {
    if (kontoRef.current !== konto) return;
    const id = eintrag.user.id;
    versucht.current.add(id);
    extraErgaenzen(konto, (x) =>
      x.users[id] && x.profile[id]
        ? x
        : { users: { ...x.users, [id]: eintrag.user }, profile: { ...x.profile, [id]: eintrag.profile } }
    );
  }, []);

  // Der gemeinsame Bestand: Geladenes geht vor, Nachgeladenes ergänzt nur.
  const users = useMemo(() => ({ ...extra.users, ...(daten.ichId === ichId ? daten.users : {}) }), [extra.users, daten.users, daten.ichId, ichId]);
  const profile = useMemo(() => ({ ...extra.profile, ...(daten.ichId === ichId ? daten.profile : {}) }), [extra.profile, daten.profile, daten.ichId, ichId]);
  const bekannt = useRef(users);
  bekannt.current = users;

  const personenNachladen = useCallback(
    async (ids: string[]): Promise<'fertig' | 'fehler'> => {
      if (!supabase || !ichId) return 'fertig';
      const fehlend = [...new Set(ids)].filter((id) => id && !bekannt.current[id] && !versucht.current.has(id));
      if (!fehlend.length) return 'fertig';
      fehlend.forEach((id) => versucht.current.add(id));
      try {
        const { data: vor } = await supabase.auth.getSession();
        const neu = await ladePersonen(supabase, ichId, fehlend);
        /*
         * Zwischendurch abgemeldet oder das Konto gewechselt: Die Antwort gilt für
         * das alte Konto (Telefonnummern seiner Kontakte) und kommt nicht ins neue.
         * Ein erneuertes Token desselben Kontos ist in Ordnung.
         */
        const { data: nach } = await supabase.auth.getSession();
        if (kontoRef.current !== ichId || vor.session?.user.id !== ichId || nach.session?.user.id !== ichId) return 'fertig';
        extraErgaenzen(ichId, (x) => ({ users: { ...neu.users, ...x.users }, profile: { ...neu.profile, ...x.profile } }));
        return 'fertig';
      } catch (e: any) {
        console.error('Personen nachladen fehlgeschlagen:', e?.message ?? e);
        return 'fehler';
      }
    },
    [supabase, ichId]
  );

  const beitragNachladen = useCallback(async (id: string, erneutPruefen = false): Promise<Beitragsart | null> => {
    const artIn = ({ posts, videos, clips }: Pick<AlleDaten, 'posts' | 'videos' | 'clips'>): Beitragsart | null => {
      if (posts.some((p) => p.id === id)) return 'post';
      if (videos.some((p) => p.id === id)) return 'reel';
      if (clips.some((p) => p.id === id)) return 'clip';
      return null;
    };
    const imBestand = daten.ichId === ichId ? artIn(daten) : null;
    if (imBestand && !erneutPruefen) return imBestand;
    if (!supabase || !ichId || !/^[0-9a-f-]{36}$/i.test(id)) return null;

    // Nach der Anmeldung kann eine Mitteilung vor dem Datenbestand eintreffen.
    // Warte auf die passenden Startdaten, bevor der einzelne Beitrag dazukommt.
    if (daten.ichId !== ichId) {
      let start = ladeVorgang.current;
      if (start?.konto !== ichId) return null;
      while (start?.konto === ichId) {
        await start.antwort;
        const naechster = ladeVorgang.current;
        if (naechster === start) break;
        start = naechster;
      }
    }
    if (kontoRef.current !== ichId) return null;
    const { data: vor } = await supabase.auth.getSession();
    const token = vor.session?.access_token;
    const teil = await ladeBeitraege(supabase, ichId, id);
    const { data: nach } = await supabase.auth.getSession();
    if (kontoRef.current !== ichId || !token || nach.session?.access_token !== token) return null;
    const art = artIn(teil);
    if (art && !imBestand) setDaten((d) => d.ichId !== ichId || artIn(d) ? d : {
      ...d,
      posts: [...d.posts.filter((p) => p.id !== id), ...teil.posts.map((p) => ({ ...p, nurEinzeln: true }))],
      videos: [...d.videos.filter((p) => p.id !== id), ...teil.videos.map((p) => ({ ...p, nurEinzeln: true }))],
      clips: [...d.clips.filter((p) => p.id !== id), ...teil.clips.map((p) => ({ ...p, nurEinzeln: true }))],
    });
    return art;
  }, [supabase, ichId, daten.ichId, daten.posts, daten.videos, daten.clips]);


  const [geseheneInsights, setGeseheneInsights] = useState<{ konto: string; ids: Set<string> }>();
  const insightGesehenMerken = useCallback((id: string) => {
    if (!ichId) return;
    setGeseheneInsights(v => ({
      konto: ichId,
      ids: new Set([...(v?.konto === ichId ? v.ids : []), id]),
    }));
  }, [ichId]);

  // Bis der Bestand des neuen Kontos da ist, gilt keiner: nie Daten von A unter der Kennung von B.
  const bestand = daten.ichId === ichId ? daten : LEER;
  const nochNichtDa = bestand.geladen
    ? null
    : fehler && !laedt
      ? 'Deine Daten konnten nicht geladen werden. Bitte versuch es später noch einmal.'
      : 'Deine Daten laden noch. Bitte versuch es gleich noch einmal.';

  const wert = useMemo<DatenWert>(
    () => {
      const gesehen = geseheneInsights?.konto === ichId ? geseheneInsights.ids : null;
      return {
        ...bestand,
        ichId,
        nochNichtDa,
        users,
        profile,
        sichtbarkeit,
        sichtbarkeitAendern,
        insights: gesehen ? bestand.insights
          .filter(i => !i.einmal || !gesehen.has(i.id))
          .map(i => gesehen.has(i.id) ? { ...i, gesehen: true } : i) : bestand.insights,
        insightStatus: gesehen ? bestand.insightStatus.map(i =>
          i.richtung === 'empfangen' && gesehen.has(i.id) ? { ...i, gesehen: true } : i) : bestand.insightStatus,
        insightGesehenMerken,
        laedt,
        fehler,
        neuLaden: laden,
        chatsNeuLaden,
        chatAendern,
        chatsGelesenSeit,
        keinInteresseMerken,
        personMerken,
        personenNachladen,
        beitragNachladen,
      };
    },
    [bestand, nochNichtDa, sichtbarkeit, sichtbarkeitAendern, geseheneInsights, ichId, insightGesehenMerken, users, profile, laedt, fehler, laden, chatsNeuLaden, chatAendern, chatsGelesenSeit, keinInteresseMerken, personMerken, personenNachladen, beitragNachladen]
  );

  return <DatenContext.Provider value={wert}>{children}</DatenContext.Provider>;
};
