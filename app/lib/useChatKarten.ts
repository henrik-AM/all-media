/**
 * Stimmen, Zusagen und Standortanfragen im offenen Chat
 * (Messenger-Feedback Dezember 2026, Kasten 6).
 *
 * Der Verlauf selbst kennt sie nicht. Nachgesehen wird, wenn eine Karte
 * dazukommt und wenn der Chat nachsieht (Klingel, Takt, Rückkehr in die App).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from '../types';
import { ICH, ladeKartenStand, type KartenStand } from './daten';
import * as Aktion from './aktionen';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

/** Die Datenbank sagt in ganzen Sätzen, warum etwas nicht geht; alles andere wäre Technik. */
export const satzVon = (e: any, sonst: string) =>
  e?.name === 'VerschluesselnFehler' || (['42501', '54000', '55000', '22023'].includes(e?.code) && / /.test(e.message) && !/permission|policy|violates/i.test(e.message)) ? String(e.message) : sonst;

export function useChatKarten(opt: {
  client: SupabaseClient | null; ichId: string | null; kanal: boolean; messages: Message[]; onNotice?: (text: string) => void;
}) {
  const { client, ichId, kanal, messages, onNotice } = opt;
  const [stand, setStand] = useState<KartenStand>({ stimmen: {}, anfragen: {} });
  /** Karten, deren Stimmen schon einmal ankamen. Vorher wäre die eigene Auswahl unbekannt und ginge beim Tippen verloren. */
  const [bereit, setBereit] = useState<ReadonlySet<string>>(new Set());
  /** Was die Datenbank zuletzt bestätigt hat, für den Fall, dass eine Stimme nicht ankommt. */
  const bestaetigt = useRef<Record<string, number[]>>({});
  const ids = useMemo(() => {
    const karten: string[] = [];
    const anfragen: string[] = [];
    for (const m of messages) {
      if (!m.zeitpunkt && !m.lokal) continue;
      // Vorläufige Kennungen („m1735…“) kennt die Datenbank nicht.
      if (!/^[0-9a-f-]{36}$/i.test(m.id) || m.zurueckgenommen) continue;
      if (ChatKarten.istAnfrage(m)) anfragen.push(m.id);
      else if (!m.media && ChatKarten.ausText(m.text)) karten.push(m.id);
    }
    return { karten, anfragen, schluessel: [...karten, ...anfragen].join() };
  }, [messages]);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  /** Zählt jede eigene Änderung: Ein älterer Abruf darf sie nicht überschreiben. */
  const lauf = useRef(0);
  const offen = useRef(0);
  const da = useRef(true);
  useEffect(() => { da.current = true; return () => { da.current = false; }; }, []);

  const laden = useCallback(async () => {
    const { karten, anfragen } = idsRef.current;
    if (!client || !ichId || (!karten.length && !anfragen.length)) return;
    const nr = ++lauf.current;
    const frisch = await ladeKartenStand(client, ichId, kanal, karten, anfragen);
    if (da.current && nr === lauf.current && !offen.current) {
      for (const id of karten) bestaetigt.current[id] = frisch.stimmen[id]?.find((s) => s.userId === ICH)?.auswahl ?? [];
      setBereit((alt) => (karten.every((id) => alt.has(id)) ? alt : new Set([...alt, ...karten])));
      setStand((alt) => (JSON.stringify(alt) === JSON.stringify(frisch) ? alt : frisch));
    }
  }, [client, ichId, kanal]);

  const nachsehen = useCallback(() => {
    laden().catch((e) => console.warn('Karten nachsehen fehlgeschlagen:', e?.message ?? e));
  }, [laden]);
  useEffect(() => { nachsehen(); }, [ids.schluessel, nachsehen]);

  // Eine Stimme nach der anderen: Die letzte Auswahl gewinnt auch bei schnellem Tippen.
  const juengste = useRef<Record<string, number>>({});
  const kette = useRef<Promise<unknown>>(Promise.resolve());
  const zeigen = (nachrichtId: string, auswahl: number[]) =>
    setStand((alt) => {
      const andere = (alt.stimmen[nachrichtId] ?? []).filter((s) => s.userId !== ICH);
      return { ...alt, stimmen: { ...alt.stimmen, [nachrichtId]: auswahl.length ? [...andere, { userId: ICH, auswahl }] : andere } };
    });
  const stimmen = (nachrichtId: string, auswahl: number[]) => {
    if (!client || !ichId) return;
    offen.current++;
    const nr = ++lauf.current;
    juengste.current[nachrichtId] = nr;
    zeigen(nachrichtId, auswahl);
    kette.current = kette.current.then(async () => {
      try {
        await Aktion.kartenAntwort(client, ichId, nachrichtId, kanal, auswahl);
        bestaetigt.current[nachrichtId] = auswahl;
      } catch (e: any) {
        // Ohne Netz scheitert auch das Nachsehen: von Hand zurück, außer es steht schon eine neuere Auswahl da.
        if (da.current && juengste.current[nachrichtId] === nr) zeigen(nachrichtId, bestaetigt.current[nachrichtId] ?? []);
        onNotice?.(satzVon(e, 'Deine Antwort kam nicht an'));
      } finally {
        offen.current--;
        if (!offen.current) nachsehen();
      }
    });
  };

  return { stand, bereit, nachsehen, laden, stimmen };
}
