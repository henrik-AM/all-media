/**
 * Sprung zu einer Nachricht und Suche im offenen Chat (Messenger-Feedback
 * Dezember 2026, Kasten 3). Steht getrennt vom Chatbildschirm, der nur anschließt.
 *
 * Regeln:
 * - Ein Ziel vor den geladenen 500 wird nachgeladen, lückenlos bis dorthin.
 * - Wer an einer alten Stelle steht, wird vom Takt, von neuen Nachrichten und
 *   von nachladenden Bildern nicht ans Ende gerissen (`halten`), bis er selbst
 *   wieder unten ist oder etwas sendet.
 * - Ein Sprung gilt erst als fertig, wenn die Zeile gemessen im Bild steht: Zeilen sind
 *   verschieden hoch, und Android kappt den ersten Sprung manchmal.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import type { Merkzettel } from './rueckweg';
import { aelteresFenster, aeltereLaden, aeltesteStelle, altbestandStand, altesAbgleichen, ChatOrt, standPasst, stelleVon, treffer, ALTES_PAUSE_MS, LANGER_VERLAUF, type Verlaufsstand } from './chatverlauf';

const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');
const FENSTER = ChatAbgleich.VERLAUF_FENSTER;

export interface Sprungbitte { nr: number; nachrichtId: string; suchtext?: string }

type Messbar = { measureInWindow: (f: (x: number, y: number, b: number, h: number) => void) => void };

const messen = (v: Messbar | null | undefined) => new Promise<{ y: number; h: number } | null>((r) => {
  if (!v?.measureInWindow) return r(null);
  const uhr = setTimeout(() => r(null), 200);
  v.measureInWindow((_x, y, _b, h) => { clearTimeout(uhr); r(h ? { y, h } : null); });
});

const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const NACHRICHT_WEG = 'Diese Nachricht gibt es nicht mehr.';
const NACHRICHT_FERN = 'Die Nachricht ließ sich nicht laden. Bitte erneut versuchen.';

/** Ein groß geöffnetes Foto oder Dokument schließt sich, wenn seine Nachricht zurückgenommen wird oder verschwindet. */
export function useMitNachrichtZu(id: string | undefined, nachrichten: Message[], zu: () => void) {
  // Eben Gesendetes wechselt noch seine Kennung: Erst was aus der Datenbank kam, kann verschwinden.
  const gesehen = useRef<string | null>(null);
  useEffect(() => {
    if (!id) { gesehen.current = null; return; }
    const m = nachrichten.find((x) => x.id === id);
    if (m && !m.zurueckgenommen) { if (m.zeitpunkt && !m.lokal) gesehen.current = id; return; }
    if (m || gesehen.current === id) zu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, nachrichten]);
}

/** So lange nach einer Eingabe gilt eine Bewegung der Liste als von Hand. */
const HAND_MS = 400;

export function useChatVerlauf({ client, ichId, ort, geladen, messages, messagesRef, setMessages, listRef, springeZu, merk, onNotice }: {
  client: SupabaseClient | null;
  ichId: string | null | undefined;
  ort: ChatOrt;
  /** Der erste Abruf ist da — vorher weiß niemand, was fehlt. */
  geladen: boolean;
  messages: Message[];
  messagesRef: { current: Message[] };
  setMessages: (f: (alt: Message[]) => Message[]) => void;
  listRef: { current: FlatList<Message> | null };
  springeZu?: Sprungbitte;
  merk?: Merkzettel;
  onNotice?: (text: string) => void;
}) {
  const [hervor, setHervor] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [ende, setEnde] = useState(false);
  const [suche, setSuche] = useState<{ text: string; id: string | null } | null>(null);
  const [fehler, setFehler] = useState(false);
  const halten = useRef(false);
  const springt = useRef(0);
  /** Rollt gerade jemand von Hand? */
  const vonHand = useRef(false);
  const eingaben = useRef(0);
  /** Aktuelle Rollstelle der Liste. */
  const stand = useRef(0);
  /** Wie weit es noch bis ans Ende der Liste ist. */
  const abstand = useRef(0);
  /** Von Hand hochgerollt: Bis man selbst wieder unten ankommt, zieht nichts ans Ende. */
  const oben = useRef(false);
  /** Letzte Eingabe von Hand, letzte davon nach oben, Finger gerade auf der Liste. */
  const hand = useRef(0);
  const hochSeit = useRef(0);
  const schritteHoch = useRef(0);
  const zieht = useRef(false);
  const laenge = useRef(0);
  const offenSeit = useRef(Date.now());
  const zeilen = useRef<Map<string, Messbar>>(new Map());
  const uhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  const weg = useRef(false);
  const sucheOffen = useRef(false);
  sucheOffen.current = !!suche;
  const endeRef = useRef(false);
  endeRef.current = ende;

  useEffect(() => {
    weg.current = false;
    return () => { weg.current = true; if (uhr.current) clearTimeout(uhr.current); };
  }, []);

  /* ---------------------------------------------------------- Nachladen -- */

  // Immer nur ein Lauf: Zwei gleichzeitig holten dieselben Seiten doppelt.
  const altStand = useRef<Verlaufsstand | null>(null);
  const warVoll = useRef(false);
  if (aelteresFenster(messages) >= FENSTER) warVoll.current = true;
  const altesRef = useRef<((liste?: Message[], kuverte?: Set<string>) => Promise<boolean>) | null>(null);
  const lauf = useRef<Promise<void>>(Promise.resolve());
  const nachladen = useCallback((genug: (seite: Message[]) => boolean, schonDa: () => boolean): Promise<void> => {
    const dran = async (nochmal = true): Promise<void> => {
      if (!client || !ichId || weg.current || endeRef.current || schonDa()) return;
      const vor = aeltesteStelle(messagesRef.current);
      // Nie ein volles Fenster gesehen heißt: Davor gibt es nichts. (Abgelaufene Nachrichten machen ein volles kürzer.)
      if (!vor || !warVoll.current) { endeRef.current = true; setEnde(true); return; }
      setLaedt(true);
      setFehler(false);
      try {
        const r = await aeltereLaden(client, ichId, ort, vor, genug, () => weg.current);
        if (weg.current) return;
        if (r.nachrichten.length) {
          altStand.current = null;
          halten.current = true;
          setMessages((alt) => {
            const da = new Set(alt.map((m) => m.id));
            // Der Anschluss fehlt: Der Chat wurde inzwischen geleert. Altes nicht zurückholen.
            if (!da.has(vor.id)) return alt;
            return [...r.nachrichten.filter((m) => !da.has(m.id)), ...alt];
          });
          // Erst weiter, wenn die Liste sie wirklich hat.
          const erste = r.nachrichten[0].id;
          for (let i = 0; i < 40 && !weg.current && !messagesRef.current.some((m) => m.id === erste); i++) await warte(25);
          if (weg.current) return;
          if (!messagesRef.current.some((m) => m.id === erste)) return nochmal ? dran(false) : undefined;
          // Vergleichsstand für spätere Änderungen in diesem Teil.
          void altesRef.current?.();
        }
        endeRef.current = r.ende;
        setEnde(r.ende);
      } finally {
        if (!weg.current) setLaedt(false);
      }
    };
    const neu = lauf.current.catch(() => {}).then(() => dran());
    lauf.current = neu;
    return neu;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ichId, ort.chatId, ort.kanal]);

  /* ------------------------------------------------------------- Sprung -- */

  const aufleuchten = (id: string) => {
    setHervor(id);
    if (uhr.current) clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setHervor(null), 1800);
  };

  /**
   * Steht die Zeile ganz im sichtbaren Teil der Liste? Gemessen, nicht gemeldet:
   * onViewableItemsChanged hinkt nach, wenn vorn Zeilen dazukommen, und meldete
   * die Zeile noch als sichtbar, während die Liste schon woanders stand.
   */
  const stehtDa = useCallback(async (id: string) => {
    const [z, l] = await Promise.all([messen(zeilen.current.get(id)), messen(listRef.current?.getNativeScrollRef() as Messbar | null | undefined)]);
    if (!z || !l) return false;
    // Was höher ist als der Bildschirm, zählt, sobald sein Anfang zu sehen ist.
    return z.y >= l.y - 1 && (z.y + z.h <= l.y + l.h + 1 || (z.h > l.h * 0.5 && z.y < l.y + l.h * 0.5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Die Liste kennt die Höhe ferner Zeilen nicht. Der Schnitt mal Platz allein
   * landet immer an derselben falschen Stelle; darum von der nächsten schon
   * gezeichneten Zeile aus weiterrechnen — jeder Schritt kommt näher.
   */
  const annaehern = useCallback(async ({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
    const liste = listRef.current;
    let nah = -1;
    messagesRef.current.forEach((m, i) => {
      if (zeilen.current.has(m.id) && (nah < 0 || Math.abs(i - index) < Math.abs(nah - index))) nah = i;
    });
    const nr = springt.current;
    const [z, l] = await Promise.all([messen(nah < 0 ? null : zeilen.current.get(messagesRef.current[nah].id)), messen(liste?.getNativeScrollRef() as Messbar | null | undefined)]);
    if (nr !== springt.current || weg.current) return;
    const offset = z && l
      ? stand.current + (z.y - l.y) + (index - nah) * averageItemLength - l.h * 0.4
      : averageItemLength * index;
    liste?.scrollToOffset({ offset: Math.max(0, offset), animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Wohin zuletzt gesprungen wurde und ob der Sprung noch läuft. */
  const amZiel = useRef<{ id: string; laeuft: boolean } | null>(null);
  const hinrollen = useCallback(async (id: string, leise = false) => {
    const nr = ++springt.current;
    const ziel = { id, laeuft: true };
    amZiel.current = ziel;
    const leuchten = () => { if (!leise) aufleuchten(id); };
    try {
      vonHand.current = false;
      const gilt = () => nr === springt.current && !weg.current;
      halten.current = true;
      let gesehen = 0;
      for (let i = 0; i < 50 && gilt(); i++) {
        const index = messagesRef.current.findIndex((m) => m.id === id);
        if (index < 0) { amZiel.current = null; return; }
        if (i > 0 && await stehtDa(id)) {
          // Dreimal in Ruhe dort: Danach schiebt keine nachgemessene Zeile sie mehr weg.
          if (++gesehen === 1) leuchten();
          if (gesehen >= 4) return;
        } else {
          gesehen = 0;
          // Die Liste merkt sich Plätze einmal gezeichneter Zeilen. Kommen vorn ältere
          // dazu, stimmen sie nicht mehr, und scrollToIndex landet jedes Mal gleich
          // falsch. Darum im Wechsel selbst rechnen, sobald der erste Versuch nicht saß.
          if (i % 2) await annaehern({ index, averageItemLength: laenge.current / Math.max(1, messagesRef.current.length) });
          else try { listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.4 }); } catch { /* onScrollToIndexFailed rollt grob hin */ }
        }
        await warte(gesehen ? 150 : 100);
      }
      if (gilt()) leuchten();
    } finally { ziel.laeuft = false; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Steht der Treffer noch da? Kommt eine Nachricht dazu oder misst die Liste Zeilen nach,
   * rutscht er im Browser manchmal aus dem Bild, auch erst Sekunden später und ohne dass die
   * Liste rollt. Dann wieder hin, solange niemand selbst gerollt hat. Läuft gerade ein Sprung,
   * wird danach nachgesehen: Eine Nachricht, die mitten hineinkam, blieb sonst ungeprüft.
   */
  const nachsehUhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nachsehen = useCallback(() => {
    if (nachsehUhr.current || !amZiel.current || vonHand.current) return;
    nachsehUhr.current = setTimeout(async () => {
      nachsehUhr.current = null;
      const z = amZiel.current;
      if (!z || weg.current) return;
      if (z.laeuft) { nachsehen(); return; }
      const gilt = () => amZiel.current === z && !vonHand.current && halten.current && !weg.current;
      if (gilt() && !(await stehtDa(z.id)) && gilt()) void hinrollen(z.id, true);
    }, 400);
  }, [stehtDa, hinrollen]);
  useEffect(() => { nachsehen(); }, [messages, nachsehen]);
  useEffect(() => () => { if (nachsehUhr.current) clearTimeout(nachsehUhr.current); }, []);

  /** Zu dieser Nachricht, auch wenn sie noch nicht geladen ist. */
  const zuNachricht = useCallback(async (id: string): Promise<boolean> => {
    const da = () => messagesRef.current.some((m) => m.id === id);
    if (!da()) {
      if (!client) return false;
      halten.current = true;
      let stelle: Awaited<ReturnType<typeof stelleVon>> = null;
      try {
        stelle = await stelleVon(client, ort, id);
        const ab = stelle;
        if (ab) await nachladen((seite) => seite.some((m) => m.id === id) || ChatAbgleich.istAelter(seite[0], ab), da);
      } catch (e: any) {
        console.warn('Sprung zur Nachricht:', e?.message ?? e);
        onNotice?.(NACHRICHT_FERN);
        return false;
      }
      if (weg.current) return false;
      if (!da()) { onNotice?.(stelle && !endeRef.current ? NACHRICHT_FERN : NACHRICHT_WEG); return false; }
    }
    await hinrollen(id);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ort.chatId, ort.kanal, nachladen, hinrollen]);

  /* -------------------------------------------------------------- Suche -- */

  /** Eingaben von Hand bisher, und wie viele es beim Suchbeginn waren: Wer danach selbst rollt, wird nicht mehr zum Treffer geholt. */
  const sucheSeit = useRef(0);
  const gefunden = useMemo(() => (suche ? treffer(messages, suche.text) : []), [messages, suche?.text]);
  const gefundenRef = useRef(gefunden);
  gefundenRef.current = gefunden;
  const stelle = suche?.id ? gefunden.findIndex((m) => m.id === suche.id) : -1;

  // Der ganze Verlauf gehört zur Suche; geholt wird er erst, wenn wirklich gesucht wird.
  const sucheLaeuft = !!suche && suche.text.trim().length > 0;
  const [vollVersuch, setVollVersuch] = useState(0);
  useEffect(() => {
    if (!sucheLaeuft || !geladen) return;
    let ab = false;
    const vorher = messagesRef.current.length;
    // Schließt jemand die Suche, endet auch das Laden nach der laufenden Seite.
    nachladen(() => ab || !sucheOffen.current, () => false).then(
      () => {
        // Vorn sind Zeilen dazugekommen: wieder an den Treffer, an dem man steht. Wer inzwischen selbst rollt, bleibt dort.
        const id = sucheRef.current?.id;
        if (!ab && id && !vonHand.current && messagesRef.current.length !== vorher) void hinrollen(id);
      },
      (e: any) => { console.warn('Suche im Verlauf:', e?.message ?? e); if (!ab) setFehler(true); }
    );
    return () => { ab = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sucheLaeuft, geladen, vollVersuch, nachladen, hinrollen]);

  const sucheRef = useRef(suche);
  sucheRef.current = suche;
  // Der jüngste Treffer, sobald sich das Wort ändert oder Treffer erst mit älteren Seiten kommen.
  useEffect(() => {
    if (!suche || suche.id || !gefunden.length) return;
    const t = setTimeout(() => {
      const erster = gefundenRef.current[0];
      if (!erster || eingaben.current !== sucheSeit.current) return; // die Pfeile führen weiter hin
      setSuche((s) => (s && !s.id ? { ...s, id: erster.id } : s));
      void hinrollen(erster.id);
    }, 250);
    return () => clearTimeout(t);
  }, [suche, gefunden, hinrollen]);

  const suchen = useCallback((text: string) => { sucheSeit.current = eingaben.current; setSuche({ text, id: null }); }, []);
  /** +1 = älter (hoch), −1 = jünger (runter). */
  const weiter = useCallback((schritt: 1 | -1) => {
    const liste = gefundenRef.current;
    if (!liste.length) return;
    const jetzt = liste.findIndex((m) => m.id === sucheRef.current?.id);
    const ziel = liste[Math.min(liste.length - 1, Math.max(0, jetzt + schritt))];
    if (!ziel || ziel.id === sucheRef.current?.id) return;
    setSuche((s) => (s ? { ...s, id: ziel.id } : s));
    void hinrollen(ziel.id);
  }, [hinrollen]);
  // Der gewählte Treffer wurde zurückgenommen oder gelöscht: weiter zum nächsten an dieser Stelle.
  const zuletzt = useRef({ id: '', platz: -1 });
  useEffect(() => {
    const id = suche?.id;
    if (!id) return;
    if (stelle >= 0) { zuletzt.current = { id, platz: stelle }; return; }
    if (zuletzt.current.id !== id) return; // noch gar nicht geladen
    const ziel = gefunden[Math.min(zuletzt.current.platz, gefunden.length - 1)];
    setSuche((s) => (s && s.id === id ? { ...s, id: ziel?.id ?? null } : s));
    if (ziel) void hinrollen(ziel.id);
  }, [suche?.id, stelle, gefunden, hinrollen]);
  const sucheZu = useCallback(() => setSuche(null), []);

  // Zurück aus Profil oder Story: dieselbe Suche am selben Treffer.
  useEffect(() => { if (merk) merk.suche = suche; }, [merk, suche]);

  /* ------------------------------------------------- Von außen geöffnet -- */

  const anfang = useRef(merk?.suche ?? null);
  // Sofort halten, sonst rollt der erste Aufbau ans Ende und der Sprung hinterher.
  if (!geladen && ((springeZu && merk?.sprungFertig !== springeZu.nr) || anfang.current)) halten.current = true;
  useEffect(() => {
    if (!geladen) return;
    if (springeZu && merk?.sprungFertig !== springeZu.nr) {
      if (merk) merk.sprungFertig = springeZu.nr;
      anfang.current = null;
      setSuche(springeZu.suchtext ? { text: springeZu.suchtext, id: springeZu.nachrichtId } : null);
      void zuNachricht(springeZu.nachrichtId).then((ok) => {
        // Inzwischen zurückgenommen oder geändert: Es passt nicht mehr zum Suchwort.
        const da = messagesRef.current.find((m) => m.id === springeZu.nachrichtId);
        if (ok && springeZu.suchtext && da && !treffer([da], springeZu.suchtext).length) ok = false;
        // Kein Ziel mehr: die Suche bleibt offen und nimmt den nächsten Treffer.
        if (!ok && !weg.current) { halten.current = false; sucheSeit.current = eingaben.current; setSuche((s) => (s ? { ...s, id: null } : s)); }
      });
    } else if (anfang.current) {
      const s = anfang.current;
      anfang.current = null;
      setSuche(s);
      if (s.id) void zuNachricht(s.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geladen, springeZu?.nr]);

  /* ---------------------------------------------------- Anschluss Liste -- */

  const nahAmEnde = useCallback(() => laenge.current > 0 && abstand.current < 600 && Date.now() - offenSeit.current > 3000, []);
  /** Rollt nur ans Ende, wenn niemand an einer alten Stelle liest. */
  // Wer nur ein paar Punkte über dem Ende steht, folgt weiter, sobald die Hand ruht.
  const darfAnsEnde = useCallback(
    () => !halten.current && !(oben.current && (abstand.current >= 60 || Date.now() - hochSeit.current < HAND_MS)), []);
  /** Vor dem eigenen Senden: Die neue Nachricht soll zu sehen sein. */
  /**
   * Ans wirkliche Ende. FlatList.scrollToEnd rechnet mit geschätzten Höhen und landet nach einem
   * weiten Sprung zu kurz; der Rollbehälter darunter kennt das Ende.
   */
  const ansEnde = useCallback((animated: boolean) => {
    const rollt = listRef.current?.getScrollResponder() as { scrollToEnd?: (o: { animated: boolean }) => void } | null | undefined;
    if (rollt?.scrollToEnd) rollt.scrollToEnd({ animated });
    else listRef.current?.scrollToEnd({ animated });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loslassen = useCallback(() => {
    const nr = ++springt.current;
    const fern = halten.current || oben.current;
    halten.current = false;
    oben.current = false;
    amZiel.current = null;
    setSuche(null);
    if (!fern) return;
    // Aus der Ferne genügt ein scrollToEnd nicht: Die Liste zeichnet die Zeilen
    // unterwegs erst und wird dabei länger. Wiederholen, bis das Ende steht.
    void (async () => {
      let ruhig = 0;
      for (let i = 0; i < 50 && ruhig < 6 && nr === springt.current && !weg.current; i++) {
        ansEnde(false);
        await warte(100);
        ruhig = abstand.current < 4 ? ruhig + 1 : 0;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Wer selbst zieht (oder am Rechner das Rad dreht), bricht einen laufenden Sprung ab. */
  const beiZiehen = useCallback(() => { vonHand.current = true; eingaben.current++; hand.current = Date.now(); springt.current++; }, []);
  const beiScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const jetzt = Date.now();
    // Die Stelle allein genügt nicht: Beim Nachmessen verschiebt auch die Liste sie. Es zählt nur mit einer Hand dabei.
    // iPhone, Tipp auf die Statusleiste: Die Liste rollt ohne Finger hoch und meldet es erst am Ende. Nachmessen verschiebt sie
    // in einem Satz, das hier sind viele Schritte hintereinander. Eigene Sprünge nach oben halten ohnehin (halten).
    const rest = contentSize.height - contentOffset.y - layoutMeasurement.height;
    schritteHoch.current = contentOffset.y < stand.current - 1 && contentSize.height >= laenge.current ? schritteHoch.current + 1 : 0;
    const ohneFinger = Platform.OS === 'ios' && rest >= 60 && schritteHoch.current >= 3;
    const hoch = contentOffset.y < stand.current - 1 && (zieht.current || jetzt - hand.current < HAND_MS || ohneFinger);
    stand.current = contentOffset.y;
    laenge.current = contentSize.height;
    abstand.current = rest;
    // Ausrollen zählt mit: Jede Bewegung nach oben hält die Hand „dran“.
    // Schon jetzt eine Eingabe, nicht erst am Ende der Bewegung: Sonst springt der Suchtimer dazwischen. Eigene Sprünge zählen nicht.
    if (ohneFinger && !amZiel.current?.laeuft) beiZiehen();
    if (hoch) { oben.current = true; hand.current = hochSeit.current = jetzt; }
    else if (abstand.current < 60 && jetzt - hochSeit.current >= HAND_MS) oben.current = false;
    // Selbst wieder unten angekommen: ab jetzt folgt die Liste neuen Nachrichten.
    if (vonHand.current && !sucheOffen.current && abstand.current < 60) halten.current = false;
  }, [beiZiehen]);
  const ziehBeginn = useCallback(() => { zieht.current = true; beiZiehen(); }, [beiZiehen]);
  const ziehEnde = useCallback(() => { zieht.current = false; hand.current = Date.now(); }, []);
  /** iPhone, Tipp auf die Statusleiste: gemeldet wird erst, wenn die Liste oben steht. Gewollt nach oben, also oben halten. */
  const nachGanzOben = useCallback(() => { beiZiehen(); oben.current = true; hochSeit.current = Date.now(); }, [beiZiehen]);
  /** Im Browser steht die Richtung in der Eingabe: gleich merken, nicht erst, wenn die Liste sich gemeldet hat. */
  const richtung = useCallback((hoch: boolean, runter: boolean) => {
    beiZiehen();
    if (hoch) { oben.current = true; hochSeit.current = Date.now(); } else if (runter) hochSeit.current = 0;
  }, [beiZiehen]);
  const beiRad = useCallback((e: { deltaY: number }) => richtung(e.deltaY < 0, e.deltaY > 0), [richtung]);
  const beiTaste = useCallback((e: object) => {
    const taste = (e as { key?: string }).key ?? '';
    richtung(['ArrowUp', 'PageUp', 'Home'].includes(taste), ['ArrowDown', 'PageDown', 'End'].includes(taste));
  }, [richtung]);

  /** ref jeder Zeile, damit der Sprung sie messen kann. */
  const zeileMerken = useCallback((id: string, v: unknown) => {
    if (v) zeilen.current.set(id, v as Messbar);
    else zeilen.current.delete(id);
  }, []);

  const mehrDavor = geladen && !ende && warVoll.current;
  /** Knopf am Anfang der Liste; danach steht man, wo man stand. */
  const davorLaden = useCallback(async () => {
    const oben = messagesRef.current[0]?.id;
    const zahl = messagesRef.current.length;
    const nr = springt.current;
    try {
      await nachladen(() => true, () => messagesRef.current.length !== zahl);
      const index = messagesRef.current.findIndex((m) => m.id === oben);
      // Hat inzwischen jemand gerollt, bleibt die Liste, wo sie ist.
      if (index > 0 && nr === springt.current) await hinrollen(oben!);
    } catch { onNotice?.('Ältere Nachrichten ließen sich nicht laden. Bitte erneut versuchen.'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nachladen, hinrollen]);

  /* ----------------------------------- Bearbeitet oder gelöscht im Alten -- */

  /** Vom Takt gerufen, wenn sich im Chat etwas geändert haben kann. false: später noch einmal. */
  const altesZuletzt = useRef(0);
  const altesUhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Beim letzten Mal blieb etwas offen, gleich wer nachsah: Der Takt holt es nach. */
  const altesOffen = useRef(false);
  const altesFaellig = useCallback(() => altesOffen.current && (messagesRef.current.length <= LANGER_VERLAUF || Date.now() - altesZuletzt.current >= ALTES_PAUSE_MS), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (altesUhr.current) clearTimeout(altesUhr.current); }, []);
  /** `liste`: der eben geladene Stand, falls er noch nicht gezeichnet ist. `kuverte`: beim Laden fehlend, jetzt da. */
  const altesNachsehen = useCallback(async (liste: Message[] = messagesRef.current, kuverte?: Set<string>): Promise<boolean> => {
    if (!client || !ichId || weg.current) return true;
    const pause = altesZuletzt.current + ALTES_PAUSE_MS - Date.now();
    if (liste.length > LANGER_VERLAUF && pause > 0 && !kuverte?.size) {
      if (!altesUhr.current) altesUhr.current = setTimeout(() => { altesUhr.current = null; void altesRef.current?.(); }, pause);
      return true;
    }
    altesZuletzt.current = Date.now();
    try {
      const r = await altesAbgleichen(client, ichId, ort, liste, altStand.current, () => weg.current, kuverte);
      if (weg.current) return true;
      altStand.current = r.stand;
      if (r.neu) setMessages(r.neu);
      altesOffen.current = !!r.offen;
      return !r.offen;
    } catch (e: any) { console.warn('Alten Verlauf nachsehen:', e?.message ?? e); altesOffen.current = true; return false; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ichId, ort.chatId, ort.kanal]);

  /**
   * Der Takt vergleicht nur die jüngsten Zeilen, `altesNachsehen` beginnt vor dem
   * Fenster. Dazwischen fiele eine zurückgenommene Nachricht nicht auf. Gibt eine
   * Funktion zurück, wenn neu geladen werden muss; sie merkt sich den Stand danach.
   */
  const jungStand = useRef<Verlaufsstand | null>(null);
  const fensterGeaendert = useCallback(async (): Promise<(() => void) | null> => {
    const jung = messagesRef.current.filter((m) => m.zeitpunkt && !m.lokal).slice(-FENSTER);
    if (!client || jung.length <= ChatAbgleich.STAND_ZEILEN) return null;
    const neu = await altbestandStand(client, ort, { id: jung[0].id, zeitpunkt: jung[0].zeitpunkt! });
    const merken = () => { jungStand.current = neu; };
    if (!standPasst(neu, jung, jungStand.current)) return merken;
    merken();
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ort.chatId, ort.kanal]);

  altesRef.current = altesNachsehen;

  return {
    hervor, zeileMerken, laedt, zuNachricht, darfAnsEnde, ansEnde, nahAmEnde, loslassen, mehrDavor, davorLaden, altesNachsehen, altesFaellig, fensterGeaendert, nachsehen,
    liste: { onScrollToIndexFailed: annaehern, onScroll: beiScroll, onScrollBeginDrag: ziehBeginn, onScrollEndDrag: ziehEnde, onScrollToTop: nachGanzOben, ...(Platform.OS === 'web' ? { onWheel: beiRad, onPointerDown: beiZiehen, onTouchMove: beiZiehen, onKeyDown: beiTaste } : null) },
    suche: suche ? {
      text: suche.text, anzahl: gefunden.length, stelle, laedt, fehler: fehler && !ende,
      suchen, weiter, zu: sucheZu, nochmal: () => { setFehler(false); setVollVersuch((v) => v + 1); },
    } : null,
    sucheOeffnen: () => { halten.current = true; setSuche({ text: '', id: null }); },
  };
}
