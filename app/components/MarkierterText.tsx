/**
 * Text mit @-Markierungen als antippbare Links zum Profil (Kasten 25.3).
 *
 * Überall, wo Text von Menschen steht — Beschreibung, Kommentar, Chatblase,
 * Unterthema, Story —, steht statt eines nackten <Text> dieses Bauteil.
 * Nur Namen, die es gibt, werden zum Link; ein @-Wort zu einem Namen ohne
 * Konto bleibt gewöhnlicher Text (gemeinsam/markierung.js, `stuecke`).
 *
 * Ein Link öffnet das öffentliche Profil über den Öffner, den App.tsx in
 * lib/markierung.ts anmeldet. Wer den Link-Stil an einer Stelle anders
 * braucht (weiße Schrift auf dem Video), gibt `linkStil` mit.
 */

import React, { useEffect, useMemo, useReducer } from 'react';
import { StyleProp, TextProps, TextStyle } from 'react-native';
import { Text } from './AppText';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useFarbthema, colors } from '../constants/design';
import type { Stelle } from '../../gemeinsam/chatkarten';
import {
  aufHandlesHoeren,
  handleKennung,
  handleMerken,
  handlesNachschlagen,
  profilOeffnen,
} from '../lib/markierung';

const MarkierungRegel = require('../../gemeinsam/markierung') as typeof import('../../gemeinsam/markierung');
const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

interface Props extends Omit<TextProps, 'children'> {
  text: string;
  style?: StyleProp<TextStyle>;
  linkStil?: StyleProp<TextStyle>;
  /** Statt des allgemeinen Öffners (z. B. erst ein Blatt schließen). */
  onOpenProfile?: (userId: string) => void;
  /** Was vor dem Text steht, im selben Absatz (z. B. der fette Name im Kommentar). */
  davor?: React.ReactNode;
  /** Nur im Chat: Nummern und Termine werden antippbar. `zeitpunkt` ist der Bezug für „morgen“. */
  stellen?: { zeitpunkt?: string; onStelle: (s: Stelle) => void; onLang: () => void };
}

/** Den Text eines Stücks ab `von` an den erkannten Stellen zerlegen. */
function zerlegen(text: string, von: number, stellen: Stelle[]): (string | Stelle)[] {
  const aus: (string | Stelle)[] = [];
  let ab = 0;
  for (const s of stellen) {
    const a = s.a - von;
    const b = s.b - von;
    if (a < ab || b > text.length) continue;
    if (a > ab) aus.push(text.slice(ab, a));
    aus.push(s);
    ab = b;
  }
  if (ab < text.length) aus.push(text.slice(ab));
  return aus;
}

export const MarkierterText = ({ text, style, linkStil, onOpenProfile, davor, stellen, ...rest }: Props) => {
  useFarbthema();
  const { users } = useDaten();
  const { supabase } = useSupabase();
  const [, neu] = useReducer((x: number) => x + 1, 0);

  // Die geladenen Personen kennen ihren Namen schon.
  const ausDaten = useMemo(() => {
    const karte = new Map<string, string>();
    for (const u of Object.values(users)) {
      if (u?.handle) karte.set(MarkierungRegel.normal(u.handle), u.id);
    }
    return karte;
  }, [users]);

  const namen = useMemo(() => MarkierungRegel.handles(text || ''), [text]);

  useEffect(() => {
    if (!namen.length) return;
    namen.forEach((h) => {
      const id = ausDaten.get(h);
      if (id) handleMerken(h, id);
    });
    const ab = aufHandlesHoeren(neu);
    handlesNachschlagen(supabase, namen.filter((h) => handleKennung(h) === undefined));
    return ab;
  }, [namen, ausDaten, supabase]);

  const kennung = (h: string) => ausDaten.get(h) ?? handleKennung(h) ?? null;
  const stuecke = MarkierungRegel.stuecke(text || '', (h) => Boolean(kennung(h)));
  const zeitpunkt = stellen?.zeitpunkt;
  const erkannt = useMemo(() => (stellen ? ChatKarten.erkennen(text, zeitpunkt) : []), [text, zeitpunkt, !stellen]);
  let von = 0;
  const anfang = stuecke.map((s) => { const a = von; von += s.text.length; return a; });

  return (
    <Text style={style} {...rest}>
      {davor}
      {stuecke.map((s, i) =>
        s.art === 'markierung' ? (
          <Text
            key={i}
            style={[{ color: colors.brand, fontWeight: '600' }, linkStil]}
            accessibilityRole="link"
            onPress={() => {
              const id = kennung(s.handle);
              if (!id) return;
              (onOpenProfile ?? profilOeffnen)(id);
            }}
          >
            {s.text}
          </Text>
        ) : (
          <React.Fragment key={i}>
            {erkannt.length
              ? zerlegen(s.text, anfang[i], erkannt).map((t, k) => typeof t === 'string' ? t : (
                  <Text
                    key={k}
                    style={[{ color: colors.brand, textDecorationLine: 'underline' }, linkStil]}
                    accessibilityRole="link"
                    onPress={() => stellen!.onStelle(t)}
                    onLongPress={stellen!.onLang}
                    testID={`stelle-${t.art}`}
                  >
                    {t.text}
                  </Text>
                ))
              : s.text}
          </React.Fragment>
        )
      )}
    </Text>
  );
};
