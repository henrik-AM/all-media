import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { Alter } from '../lib/registrierung';

const HOEHE = 42;
const reihe = (anzahl: number) => Array.from({ length: anzahl }, (_, i) => i + 1);
const zweistellig = (n: number) => String(n).padStart(2, '0');

function Walze({ label, werte, wert, aendern, gesperrt }: {
  label: string;
  werte: number[];
  wert: number;
  aendern: (wert: number) => void;
  gesperrt?: boolean;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const abschluss = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const auswahl = Math.max(0, werte.indexOf(wert) + 1);

  useEffect(() => {
    scroll.current?.scrollTo({ y: auswahl * HOEHE, animated: false });
  }, [auswahl]);

  useEffect(() => () => clearTimeout(abschluss.current), []);

  const waehlen = (index: number) => aendern(werte[index - 1] ?? 0);

  return (
    <View style={styles.spalte}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.walze}>
        <View pointerEvents="none" style={styles.markierung} />
        <ScrollView
          ref={scroll}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={HOEHE}
          decelerationRate="fast"
          scrollEnabled={!gesperrt}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => clearTimeout(abschluss.current)}
          onScrollEndDrag={(e) => {
            // Bei einem kurzen Zug sendet iOS unter Umständen kein Momentum-Ende.
            const index = Math.round(e.nativeEvent.contentOffset.y / HOEHE);
            clearTimeout(abschluss.current);
            abschluss.current = setTimeout(() => waehlen(index), 150);
          }}
          onMomentumScrollBegin={() => clearTimeout(abschluss.current)}
          onMomentumScrollEnd={(e) => {
            clearTimeout(abschluss.current);
            waehlen(Math.round(e.nativeEvent.contentOffset.y / HOEHE));
          }}
          contentContainerStyle={styles.inhalt}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: String(wert || 'Bitte wählen') }}
          accessibilityState={{ disabled: gesperrt }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            if (!gesperrt) waehlen(Math.max(0, Math.min(werte.length,
              auswahl + (e.nativeEvent.actionName === 'increment' ? 1 : -1))));
          }}
        >
          {[0, ...werte].map((n) => (
            <Druck key={n} style={styles.zeile} disabled={gesperrt} onPress={() => { clearTimeout(abschluss.current); aendern(n); }}>
              <Text style={[styles.wert, wert === n && styles.aktiv]}>{n ? zweistellig(n) : '–'}</Text>
            </Druck>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function datumLesen(wert: string) {
  const [jahr, monat, tag] = Alter.lesen(wert).split('-').map(Number);
  return { jahr: jahr || 0, monat: monat || 0, tag: tag || 0 };
}

export function GeburtsdatumWalzen({ wert, aendern, gesperrt }: {
  wert: string;
  aendern: (wert: string) => void;
  gesperrt?: boolean;
}) {
  useFarbthema();
  const [datum, setDatum] = useState(() => datumLesen(wert));
  const aktuelleAuswahl = useRef(datum);
  const ausgegebenerWert = useRef(wert);
  useEffect(() => {
    if (wert === ausgegebenerWert.current) return;
    ausgegebenerWert.current = wert;
    aktuelleAuswahl.current = datumLesen(wert);
    setDatum(aktuelleAuswahl.current);
  }, [wert]);

  const tage = (jahr: number, monat: number) => monat ? new Date(jahr || 2000, monat, 0).getDate() : 31;
  const setzen = (teil: keyof typeof datum, n: number) => {
    const neu = { ...aktuelleAuswahl.current, [teil]: n };
    neu.tag = Math.min(neu.tag, tage(neu.jahr, neu.monat));
    aktuelleAuswahl.current = neu;
    setDatum(neu);
    ausgegebenerWert.current = neu.tag && neu.monat && neu.jahr
      ? `${neu.jahr}-${zweistellig(neu.monat)}-${zweistellig(neu.tag)}`
      : '';
    aendern(ausgegebenerWert.current);
  };

  return (
    <View>
      <Text style={styles.titel} accessibilityRole="header">Geburtsdatum</Text>
      <View style={styles.reihe}>
        <Walze label="Tag" werte={reihe(tage(datum.jahr, datum.monat))} wert={datum.tag} aendern={(n) => setzen('tag', n)} gesperrt={gesperrt} />
        <Walze label="Monat" werte={reihe(12)} wert={datum.monat} aendern={(n) => setzen('monat', n)} gesperrt={gesperrt} />
        <Walze label="Jahr" werte={reihe(Alter.HOECHSTALTER + 2).map((n) => new Date().getFullYear() + 1 - n)} wert={datum.jahr} aendern={(n) => setzen('jahr', n)} gesperrt={gesperrt} />
      </View>
    </View>
  );
}

const styles = themenStyles((farben) => ({
  titel: { ...typography.body, color: farben.text, fontWeight: '600' },
  reihe: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  spalte: { flex: 1 },
  label: { ...typography.small, color: farben.text2, marginBottom: spacing.xs },
  walze: { backgroundColor: farben.surface2, borderRadius: radius.md, height: HOEHE * 3, overflow: 'hidden' },
  markierung: { position: 'absolute', top: HOEHE, left: 0, right: 0, height: HOEHE, backgroundColor: farben.surface3 },
  inhalt: { paddingVertical: HOEHE },
  zeile: { height: HOEHE, alignItems: 'center', justifyContent: 'center' },
  wert: { ...typography.body, color: farben.text2 },
  aktiv: { color: farben.text, fontWeight: '700' },
}));
