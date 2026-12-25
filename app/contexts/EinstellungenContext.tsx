/*
 * Eine Quelle für die Einstellungen — für die ganze App.
 *
 * Vorher lud jeder Bildschirm sie selbst: `App.tsx` (nur das Design),
 * `SettingsScreen` (alle) und `MessengerProfileScreen` (nur die
 * Lesebestätigung). Drei Abfragen, drei Kopien, und keine wusste von den
 * anderen. Wer in den Einstellungen etwas umlegte, sah die Wirkung anderswo
 * erst nach einem Neustart — genau die Art Lücke, um die es am 17.09.2026
 * ging: gespeichert ist nicht dasselbe wie überall angekommen.
 *
 * Jetzt lädt dieser Kontext einmal, gibt die Werte an alle weiter und schreibt
 * beim Umlegen durch: erst anzeigen, dann speichern, bei einem Fehler
 * zurückdrehen. Dieselbe Reihenfolge wie beim Herz.
 *
 * Gegenstück auf der Website ist `state.einstellungen` in `web/public/app.js`
 * — die hatte von Anfang an eine gemeinsame Quelle, der App fehlte sie.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { darstellungBeibehalten, schreibwache, SCHRIFT_KEY, stufe, STUFEN } from '../../gemeinsam/darstellung';

import { AuthContext } from './AuthContext';
import { useSupabase } from './SupabaseContext';
import { einstellungSetzen as schreibeEinstellung, leseAusMerken, leseKontoSetzen } from '../lib/aktionen';
import { ladeEinstellungen } from '../lib/daten';
import { vibrationSetzen } from '../lib/haptics';
import { toeneSetzen } from '../lib/toene';
import { medienqualitaetSetzen } from '../lib/medienwahl';

type Werte = Record<string, string>;

const SCHRIFT_SPEICHER = 'all-media.schriftgroesse.v1';

function schriftSichern(wert?: string) {
  const schrift = STUFEN[stufe(wert)];
  AsyncStorage.setItem(SCHRIFT_SPEICHER, schrift).catch(() => {});
  return schrift;
}

/*
 * Der Auslieferungszustand jedes Schalters. Was in `user_settings` steht,
 * sticht ihn; was fehlt, gilt als dieser Wert. So braucht eine neue
 * Einstellung keine Nachtraege fuer bestehende Konten.
 *
 * Stand bis zum 17.09.2026 im `SettingsScreen` — also genau dort, wo ihn
 * niemand sonst lesen konnte. Gegenstueck ist `SCHALTER_STANDARD` in
 * web/public/app.js; die beiden Tabellen muessen gleich bleiben.
 */
export const SCHALTER_STANDARD: Record<string, boolean> = {
  videoPrivate: false,
  commPrivate: false,
  bildschirmsperre: false,
  toene: true,
  vibration: true,
  vorschau: true,
  lesebestaetigung: true,
  datensparen: false,
  // Livestream: Aufzeichnung ohne Rueckfrage veroeffentlichen (28.09.2026).
  liveAutoVeroeffentlichen: false,
  instantsEmpfangen: true,
  // Adressbuch abgleichen (Schema 87). Leer heißt: noch nicht gefragt.
  kontakteAbgleich: false,
  // Kasten 5.6: Kontakte dürfen meine Nummer in Kontaktkarten weitergeben (Schema 191).
  nummerWeitergeben: false,
  // Gemeinsame Freunde unter Videos sehen und dort genannt werden (Schema 194).
  gemeinsameFreunde: true,
};

type EinstellungenWert = {
  /** `null`, solange nicht geladen — vorher wäre jeder Schalter eine Behauptung. */
  einstellungen: Werte | null;
  schriftgroesse: string;
  /** Ein Wert mit Rückfall auf den Auslieferungszustand. */
  wert: (schluessel: string, standard?: string) => string;
  /** Ein Schalter als Ja/Nein. In `user_settings` steht Text: 'an' oder 'aus'. */
  an: (schluessel: string, standard?: boolean) => boolean;
  /** Umlegen und durchschreiben. Gibt `false`, wenn nichts gespeichert wurde. */
  setzen: (schluessel: string, neuerWert: string) => Promise<boolean>;
};

const leer: EinstellungenWert = {
  einstellungen: null,
  schriftgroesse: STUFEN[stufe()],
  wert: (_s, standard = '') => standard,
  an: (s, standard) => standard ?? SCHALTER_STANDARD[s] ?? false,
  setzen: async () => false,
};

export const EinstellungenContext = createContext<EinstellungenWert>(leer);

export const EinstellungenProvider = ({ children }: { children: React.ReactNode }) => {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const [einstellungen, setEinstellungen] = useState<Werte | null>(null);
  const [schriftGeraet, setSchriftGeraet] = useState<string | null>(null);
  const [darstellungWache] = useState(schreibwache);

  useEffect(() => {
    let aktiv = true;
    AsyncStorage.getItem(SCHRIFT_SPEICHER)
      .then((schrift) => {
        if (aktiv) setSchriftGeraet((aktuell) => aktuell ?? STUFEN[stufe(schrift)]);
      })
      .catch(() => {});
    return () => { aktiv = false; };
  }, []);
  /*
   * E16-4: Wann jeder Schlüssel zuletzt hier geschrieben wurde. Ein Neuladen,
   * das VOR dem Schreiben losging (z. B. beim Zurückkommen aus der
   * Face-ID-/Gerätecode-Abfrage), darf den frischen Wert nicht mit dem alten
   * überschreiben — sonst zeigt der Schalter „aus“, obwohl „an“ gespeichert ist.
   */
  const geschrieben = useRef<Record<string, number>>({});
  /*
   * Je Schlüssel nacheinander schreiben: zweimal schnell umgelegt darf nicht
   * mit dem ersten Wert enden (Lesebestätigung an/aus). `davor` ist der Stand
   * vor der ersten noch offenen Änderung — dorthin geht es bei einem Fehler,
   * und nur, wenn danach nichts Neueres gewählt wurde.
   */
  const offen = useRef<Record<string, { nr: number; davor: string | undefined; reihe: Promise<unknown> }>>({});

  useEffect(() => {
    leseKontoSetzen(user?.id ?? '');
    if (!supabase || !user?.id) {
      setEinstellungen(null);
      return;
    }
    let gilt = true;

    const holen = () => {
      const schreibstand = darstellungWache.stand();
      const start = Date.now();
      // E16-4: frisch hier geschriebene Werte nicht mit dem älteren Ladestand überschreiben (5 s Puffer).
      const schuetzen = (basis: Werte, prev: Werte | null) => {
        const neu = { ...basis };
        for (const [k, um] of Object.entries(geschrieben.current)) {
          // Noch unterwegs oder seit dem Ladebeginn angekommen: der Ladestand ist älter.
          if ((um >= start - 5000 || offen.current[`${user.id}:${k}`]) && prev && k in prev) neu[k] = prev[k];
        }
        return neu;
      };
      return ladeEinstellungen(supabase, user.id)
        .then((werte) => {
          if (!gilt) return;
          if (darstellungWache.darfLesen(schreibstand)) {
            setEinstellungen((prev) => schuetzen(werte, prev));
            setSchriftGeraet(schriftSichern(werte[SCHRIFT_KEY]));
          } else {
            setEinstellungen((aktuell) => schuetzen(darstellungBeibehalten(werte, aktuell), aktuell));
          }
        })
        .catch((e: any) => {
          console.error('Einstellungen laden fehlgeschlagen:', e?.message ?? e);
          // Leer statt `null`: sonst warten die Schalter für immer auf Werte,
          // die nicht kommen, und zeigen nie ihren Auslieferungszustand.
          if (gilt) setEinstellungen((aktuell) => aktuell ?? {});
        });
    };

    holen();

    /*
     * Noch einmal holen, sobald die App in den Vordergrund kommt.
     *
     * Ohne das wandert eine Änderung von der Website erst beim nächsten
     * Neustart in die App — genau die Lücke, um die es am 17.09.2026 ging:
     * gespeichert ist nicht dasselbe wie überall angekommen. Ein
     * Echtzeit-Kanal wäre der saubere Weg, den gibt es im Projekt aber
     * nirgends; der Vordergrundwechsel ist der Moment, in dem es zählt.
     *
     * Gleiche Regel in web/public/app.js (`visibilitychange`).
     */
    const horcher = AppState.addEventListener('change', (zustand) => {
      if (zustand === 'active') void holen();
    });
    // E16-8 (R2/6): bleibt die App dauernd vorn, alle 5 Minuten nachholen —
    // sonst verpasst sie z. B. eine auf einem anderen Gerät angelegte Ruhezeit.
    const takt = setInterval(() => {
      if (AppState.currentState === 'active') void holen();
    }, 5 * 60 * 1000);

    return () => {
      gilt = false;
      horcher.remove();
      clearInterval(takt);
    };
  }, [supabase, user?.id, darstellungWache]);

  /*
   * `lib/haptics.ts` ist ein Modul und kann keinen Kontext lesen. Der Wert
   * wird ihm deshalb hinterlegt — hier, an einer Stelle, statt in jedem
   * Bildschirm vor jedem `haptic.light()` abgefragt zu werden.
   */
  useEffect(() => {
    if (!einstellungen) return;
    const roh = einstellungen.vibration;
    vibrationSetzen(roh === undefined ? SCHALTER_STANDARD.vibration : roh === 'an');
  }, [einstellungen?.vibration]);

  /* Dasselbe fuer den Nachrichtenton — siehe lib/toene.ts. */
  useEffect(() => {
    if (!einstellungen) return;
    const roh = einstellungen.toene;
    toeneSetzen(roh === undefined ? SCHALTER_STANDARD.toene : roh === 'an');
  }, [einstellungen?.toene]);

  /* E16-10: Medienqualität fürs Senden — lib/supabaseStorage.ts liest sie dort. */
  useEffect(() => {
    medienqualitaetSetzen(einstellungen);
  }, [einstellungen?.medienqualitaet]);

  const setzen = useCallback(
    async (schluessel: string, neuerWert: string) => {
      if (!supabase || !user?.id || darstellungWache.schreibt(schluessel)) return false;
      const beenden = darstellungWache.beginnen(schluessel);
      const fach = `${user.id}:${schluessel}`;
      const bisher = offen.current[fach];
      const eintrag = { nr: (bisher?.nr ?? 0) + 1, davor: bisher ? bisher.davor : einstellungen?.[schluessel], reihe: Promise.resolve() as Promise<unknown> };
      offen.current[fach] = eintrag;
      if (schluessel === 'lesebestaetigung') leseAusMerken(user.id, neuerWert === 'aus');
      geschrieben.current[schluessel] = Date.now();
      setEinstellungen((prev) => ({ ...(prev ?? {}), [schluessel]: neuerWert }));

      try {
        const schreiben = (bisher?.reihe ?? Promise.resolve()).catch(() => {}).then(() => schreibeEinstellung(supabase, user.id, schluessel, neuerWert));
        eintrag.reihe = schreiben;
        await schreiben;
        geschrieben.current[schluessel] = Date.now();
        if (offen.current[fach]) offen.current[fach].davor = neuerWert;
        if (schluessel === SCHRIFT_KEY) setSchriftGeraet(schriftSichern(neuerWert));
        /*
         * „Privates Profil" steht zweimal in der Liste — unter Videos
         * (videoPrivate) und unter Communitys (commPrivate). Beide schalten
         * dieselbe Spalte `profiles.privat`, die Schreibschicht setzt deshalb
         * immer beide Schlüssel (aktionen.ts). Hier zieht die Anzeige nach,
         * sonst stünde der zweite Schalter bis zum nächsten Laden auf dem
         * alten Wert. Gleiche Regel in web/public/app.js (einstellungSetzen).
         */
        if (schluessel === 'videoPrivate' || schluessel === 'commPrivate') {
          const anderer = schluessel === 'videoPrivate' ? 'commPrivate' : 'videoPrivate';
          setEinstellungen((prev) => ({ ...(prev ?? {}), [anderer]: neuerWert }));
        }
        return true;
      } catch (e: any) {
        console.error('Einstellung speichern fehlgeschlagen:', e?.message ?? e);
        if (offen.current[fach] === eintrag) setEinstellungen((prev) => {
          const vorher = eintrag.davor;
          const kopie = { ...(prev ?? {}) };
          if (vorher === undefined) delete kopie[schluessel];
          else kopie[schluessel] = vorher;
          return kopie;
        });
        return false;
      } finally {
        if (offen.current[fach] === eintrag) {
          delete offen.current[fach];
          if (schluessel === 'lesebestaetigung') leseAusMerken(user.id, false);
        }
        beenden();
      }
    },
    [supabase, user?.id, einstellungen, darstellungWache]
  );

  const inhalt = useMemo<EinstellungenWert>(() => {
    const wert = (schluessel: string, standard = '') => einstellungen?.[schluessel] ?? standard;
    return {
      einstellungen,
      schriftgroesse: STUFEN[stufe(einstellungen?.[SCHRIFT_KEY] ?? schriftGeraet)],
      wert,
      an: (schluessel: string, standard?: boolean) => {
        const roh = einstellungen?.[schluessel];
        if (roh !== undefined) return roh === 'an';
        return standard ?? SCHALTER_STANDARD[schluessel] ?? false;
      },
      setzen,
    };
  }, [einstellungen, schriftGeraet, setzen]);

  return <EinstellungenContext.Provider value={inhalt}>{children}</EinstellungenContext.Provider>;
};

export const useEinstellungen = () => useContext(EinstellungenContext);
