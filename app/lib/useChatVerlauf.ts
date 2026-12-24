/**
 * Sprung zu einer Nachricht und Suche im offenen Chat (Messenger-Feedback
 * Dezember 2026, Kasten 3). Steht getrennt vom Chatbildschirm, der nur anschließt.
 *
 * Regeln:
 * - Ein Ziel vor den geladenen 500 wird nachgeladen, lückenlos bis dorthin.
 * - Wer an einer alten Stelle steht, wird vom Takt, von neuen Nachrichten und
 *   von nachladenden Bildern nicht ans Ende gerissen (`halten`), bis er selbst
 *   wieder unten ist oder etwas sendet.
 * - Ein Sprung gilt erst als fertig, wenn die Zeile sichtbar war: Zeilen sind
 *   verschieden hoch, und Android kappt den ersten Sprung manchmal.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import type { Merkzettel } from './rueckweg';
import { aelteresFenster, aeltereLaden, aeltesteStelle, altbestandStand, ChatOrt, stelleVon, treffer } from './chatverlauf';

const ChatAbgleich = require('../../gemeinsam/chatabgleich') as typeof import('../../gemeinsam/chatabgleich');
const FENSTER = ChatAbgleich.VERLAUF_FENSTER;

export interface Sprungbitte { nr: number; nachrichtId: string; suchtext?: string }

const warte = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const NACHRICHT_WEG = 'Diese Nachricht gibt es nicht mehr.';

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
  const sichtbar = useRef<Set<string>>(new Set());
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
  const altStand = useRef<string | null>(null);
  const altesRef = useRef<(() => Promise<void>) | null>(null);
  const lauf = useRef<Promise<void>>(Promise.resolve());
  const nachladen = useCallback((genug: (seite: Message[]) => boolean, schonDa: () => boolean): Promise<void> => {
    const dran = async () => {
      if (!client || !ichId || weg.current || endeRef.current || schonDa()) return;
      const vor = aeltesteStelle(messagesRef.current);
      // Weniger als ein volles Fenster heißt: Davor gibt es nichts.
      if (!vor || aelteresFenster(messagesRef.current) < FENSTER) { endeRef.current = true; setEnde(true); return; }
      setLaedt(true);
      setFehler(false);
      try {
        const r = await aeltereLaden(client, ichId, ort, vor, genug, () => weg.current);
        if (weg.current) return;
        endeRef.current = r.ende;
        setEnde(r.ende);
        if (r.nachrichten.length) {
          altStand.current = null;
          halten.current = true;
          setMessages((alt) => {
            const da = new Set(alt.map((m) => m.id));
            return [...r.nachrichten.filter((m) => !da.has(m.id)), ...alt];
          });
          // Erst weiter, wenn die Liste sie wirklich hat.
          const erste = r.nachrichten[0].id;
          for (let i = 0; i < 40 && !weg.current && !messagesRef.current.some((m) => m.id === erste); i++) await warte(25);
          // Vergleichsstand für spätere Änderungen in diesem Teil.
          void altesRef.current?.();
        }
      } finally {
        if (!weg.current) setLaedt(false);
      }
    };
    const neu = lauf.current.catch(() => {}).then(dran);
    lauf.current = neu;
    return neu;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ichId, ort.chatId, ort.kanal]);

  /* ------------------------------------------------------------- Sprung -- */

  const hinrollen = useCallback(async (id: string) => {
    const nr = ++springt.current;
    halten.current = true;
    let gesehen = 0;
    for (let i = 0; i < 40 && nr === springt.current && !weg.current; i++) {
      const index = messagesRef.current.findIndex((m) => m.id === id);
      if (index < 0) return;
      // Zweimal hintereinander sichtbar: Danach schiebt keine nachgemessene Zeile sie mehr weg.
      if (sichtbar.current.has(id)) { if (++gesehen >= 2) break; } else gesehen = 0;
      try { listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.4 }); } catch { /* onScrollToIndexFailed rollt grob hin */ }
      await warte(i < 4 ? 90 : 140);
    }
    if (nr !== springt.current || weg.current) return;
    setHervor(id);
    if (uhr.current) clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setHervor(null), 1800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Zu dieser Nachricht, auch wenn sie noch nicht geladen ist. */
  const zuNachricht = useCallback(async (id: string): Promise<boolean> => {
    const da = () => messagesRef.current.some((m) => m.id === id);
    if (!da()) {
      if (!client) return false;
      halten.current = true;
      try {
        const stelle = await stelleVon(client, ort, id);
        if (stelle) await nachladen((seite) => seite.some((m) => m.id === id) || ChatAbgleich.istAelter(seite[0], stelle), da);
      } catch (e: any) {
        console.warn('Sprung zur Nachricht:', e?.message ?? e);
        onNotice?.('Die Nachricht ließ sich nicht laden. Bitte erneut versuchen.');
        return false;
      }
      if (weg.current) return false;
      if (!da()) { onNotice?.(NACHRICHT_WEG); return false; }
    }
    await hinrollen(id);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ort.chatId, ort.kanal, nachladen, hinrollen]);

  /* -------------------------------------------------------------- Suche -- */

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
        // Vorn sind Zeilen dazugekommen: wieder an den Treffer, an dem man steht.
        const id = sucheRef.current?.id;
        if (!ab && id && messagesRef.current.length !== vorher) void hinrollen(id);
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
      if (!erster) return;
      setSuche((s) => (s && !s.id ? { ...s, id: erster.id } : s));
      void hinrollen(erster.id);
    }, 250);
    return () => clearTimeout(t);
  }, [suche, gefunden, hinrollen]);

  const suchen = useCallback((text: string) => setSuche({ text, id: null }), []);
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
        // Kein Ziel mehr: die Suche bleibt offen und nimmt den nächsten Treffer.
        if (!ok && !weg.current) { halten.current = false; setSuche((s) => (s ? { ...s, id: null } : s)); }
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

  /** Rollt nur ans Ende, wenn niemand an einer alten Stelle liest. */
  const darfAnsEnde = useCallback(() => !halten.current, []);
  /** Vor dem eigenen Senden: Die neue Nachricht soll zu sehen sein. */
  const loslassen = useCallback(() => { springt.current++; halten.current = false; setSuche(null); }, []);

  const beiScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    vonHand.current = vonHand.current && !sucheOffen.current;
    if (vonHand.current && contentSize.height - contentOffset.y - layoutMeasurement.height < 60) halten.current = false;
  }, []);
  const vonHand = useRef(false);
  /** Wer selbst zieht, bricht einen laufenden Sprung ab. */
  const beiZiehen = useCallback(() => { vonHand.current = true; springt.current++; }, []);

  const beiSichtbar = useRef(({ viewableItems }: { viewableItems: { item: Message }[] }) => {
    sichtbar.current = new Set(viewableItems.map((v) => v.item.id));
  }).current;
  const sichtbarAb = useRef({ itemVisiblePercentThreshold: 30, minimumViewTime: 0 }).current;

  const mehrDavor = geladen && !ende && messages.length >= FENSTER;
  /** Knopf am Anfang der Liste; danach steht man, wo man stand. */
  const davorLaden = useCallback(async () => {
    const oben = messagesRef.current[0]?.id;
    const zahl = messagesRef.current.length;
    try {
      await nachladen(() => true, () => messagesRef.current.length !== zahl);
      const index = messagesRef.current.findIndex((m) => m.id === oben);
      if (index > 0) await hinrollen(oben!);
    } catch { onNotice?.('Ältere Nachrichten ließen sich nicht laden. Bitte erneut versuchen.'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nachladen, hinrollen]);

  /* ----------------------------------- Bearbeitet oder gelöscht im Alten -- */

  /** Vom Takt gerufen, wenn sich im Chat etwas geändert haben kann. */
  const altesNachsehen = useCallback(async () => {
    const liste = messagesRef.current;
    if (!client || !ichId || aelteresFenster(liste) <= FENSTER) { altStand.current = null; return; }
    const grenze = liste.filter((m) => m.zeitpunkt && !m.lokal).slice(-FENSTER)[0];
    const von = aeltesteStelle(liste);
    if (!grenze || !von) return;
    try {
      const stand = await altbestandStand(client, ort, von, { id: grenze.id, zeitpunkt: grenze.zeitpunkt! });
      const vorher = altStand.current;
      altStand.current = stand;
      if (vorher === stand) return;
      const da = new Set(stand.split('|').map((z) => z.slice(0, 36)));
      if (vorher === null) {
        // Erster Blick: Nur Verschwundenes fällt auf, der Text ist frisch geladen.
        if (!weg.current) setMessages((alt) => alt.filter((m) => !m.zeitpunkt || !ChatAbgleich.istAelter(m, grenze as any) || m.zeitpunkt === grenze.zeitpunkt || da.has(m.id)));
        return;
      }
      const r = await aeltereLaden(client, ichId, ort, { id: grenze.id, zeitpunkt: grenze.zeitpunkt! },
        (seite) => !ChatAbgleich.istAelter({ ...von }, seite[0]), () => weg.current);
      if (weg.current) return;
      setMessages((alt) => [...r.nachrichten, ...alt.filter((m) => !m.zeitpunkt || !ChatAbgleich.istAelter(m, grenze as any))]);
    } catch (e: any) { console.warn('Alten Verlauf nachsehen:', e?.message ?? e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ichId, ort.chatId, ort.kanal]);

  altesRef.current = altesNachsehen;

  return {
    hervor, laedt, zuNachricht, darfAnsEnde, loslassen, mehrDavor, davorLaden, altesNachsehen,
    liste: { onScroll: beiScroll, onScrollBeginDrag: beiZiehen, onViewableItemsChanged: beiSichtbar, viewabilityConfig: sichtbarAb },
    suche: suche ? {
      text: suche.text, anzahl: gefunden.length, stelle, laedt, fehler: fehler && !ende,
      suchen, weiter, zu: sucheZu, nochmal: () => { setFehler(false); setVollVersuch((v) => v + 1); },
    } : null,
    sucheOeffnen: () => { halten.current = true; setSuche({ text: '', id: null }); },
  };
}
