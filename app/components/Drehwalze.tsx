/*
 * Drehwalzen wie im Apple-Timer (Einstellungsfeedback 11.26, Kasten 8 —
 * Henrik Q33, Q35–Q37: „Schieberegler-Taktik mit dem Apple-Timer-Beispiel“,
 * „Drehregler“).
 *
 * Eine Walze ist eine senkrechte Liste, die auf ganze Zeilen einrastet; die
 * Zeile in der Mitte ist gewählt. Gebaut aus `ScrollView` mit
 * `snapToInterval` statt aus einem nativen Modul: läuft so in Expo Go und
 * sieht aus wie das Gegenstück auf der Website (walze() in web/public/app.js,
 * .walze in styles.css, CSS scroll-snap).
 *
 * Bedienung ohne Wischen: Antippen einer Zeile wählt sie; VoiceOver kann die
 * Walze als „anpassbar“ mit Wischen hoch/runter verstellen.
 *
 * Die Walzen melden nur den neuen Wert. Gespeichert wird erst mit dem Knopf
 * daneben (wie „Start“ beim Timer) — sonst schriebe jedes Einrasten in
 * Supabase und Eltern-Regeln würden schon beim Drehen abgelehnt.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { useFarbthema, radius, spacing, themenStyles, typography } from '../constants/design';

const ZEILE = 40;
const SICHTBAR = 5;

interface WalzeProps {
  werte: number[];
  wert: number;
  text: (w: number) => string;
  onWahl: (w: number) => void;
  /** Vorlesetext und Prüfkennung, z. B. „Stunden“. */
  label: string;
  kennung?: string;
  breite?: number;
}

export const Walze = ({ werte, wert, text, onWahl, label, kennung, breite = 72 }: WalzeProps) => {
  useFarbthema();
  const ref = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, werte.indexOf(wert));
  const [mitte, setMitte] = useState(index);
  const ziehen = useRef(false);
  /*
   * Angetippte Zeile, zu der die Walze gerade rollt. Stellte der Effekt unten
   * währenddessen nach oder änderte sich contentOffset, rastete iOS eine Zeile
   * zu weit ein: 13 → 12 ergab 11 (25.12.2026).
   */
  const unterwegs = useRef<number | null>(null);
  const start = useRef({ x: 0, y: index * ZEILE }).current;

  // Von außen geänderter Wert (z. B. Begrenzung durch die andere Walze): hinrollen.
  useEffect(() => {
    if (ziehen.current) return;
    setMitte(index);
    if (unterwegs.current === index) return;
    unterwegs.current = null;
    ref.current?.scrollTo({ y: index * ZEILE, animated: false });
  }, [index]);

  const einrasten = (y: number) => {
    ziehen.current = false;
    unterwegs.current = null;
    const i = Math.max(0, Math.min(werte.length - 1, Math.round(y / ZEILE)));
    setMitte(i);
    if (werte[i] !== wert) onWahl(werte[i]);
  };
  const ende = (e: NativeSyntheticEvent<NativeScrollEvent>) => einrasten(e.nativeEvent.contentOffset.y);

  /*
   * Browser: Dort meldet ScrollView nur onScroll, nie das Ende des Ziehens oder
   * Rollens. Mausrad und Wischen verschoben darum nur die Anzeige, und
   * „Speichern“ blieb gesperrt (26.12.2026). Steht die Walze kurz still und
   * liegt kein Finger mehr darauf, rastet sie auf die ganze Zeile ein.
   */
  const ruhe = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stand = useRef(0);
  const finger = useRef(false);
  const gilt = useRef(index);
  gilt.current = index;
  const still = useRef(() => {});
  still.current = () => {
    const i = Math.max(0, Math.min(werte.length - 1, Math.round(stand.current / ZEILE)));
    if (Math.abs(stand.current - i * ZEILE) > 0.5) ref.current?.scrollTo({ y: i * ZEILE, animated: true });
    einrasten(stand.current);
    // Lehnte die Grenze die Wahl ab (0 Std. 0 Min.), zurück auf den gültigen Wert.
    ruhe.current = setTimeout(() => {
      if (gilt.current === i) return;
      setMitte(gilt.current);
      ref.current?.scrollTo({ y: gilt.current * ZEILE, animated: true });
    }, 50);
  };
  const ruheAbwarten = () => {
    clearTimeout(ruhe.current);
    if (!finger.current) ruhe.current = setTimeout(() => still.current(), 150);
  };
  useEffect(() => () => clearTimeout(ruhe.current), []);

  const waehle = (i: number) => {
    const j = Math.max(0, Math.min(werte.length - 1, i));
    unterwegs.current = j;
    ref.current?.scrollTo({ y: j * ZEILE, animated: true });
    setMitte(j);
    if (werte[j] !== wert) onWahl(werte[j]);
  };

  return (
    <View
      style={[styles.walze, { width: breite }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: text(werte[mitte] ?? wert) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => waehle(mitte + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      testID={kennung}
    >
      <View pointerEvents="none" style={styles.band} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ZEILE}
        decelerationRate="fast"
        contentOffset={start}
        contentContainerStyle={{ paddingVertical: ZEILE * ((SICHTBAR - 1) / 2) }}
        scrollEventThrottle={32}
        nestedScrollEnabled
        onScrollBeginDrag={() => {
          ziehen.current = true;
          unterwegs.current = null;
        }}
        onScroll={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.y / ZEILE);
          if (i !== mitte && i >= 0 && i < werte.length) setMitte(i);
          // Höhe 0: Das Blatt ist zu, der Browser hat die Stelle auf 0 gesetzt.
          if (Platform.OS === 'web' && e.nativeEvent.layoutMeasurement.height > 0) {
            stand.current = e.nativeEvent.contentOffset.y;
            ruheAbwarten();
          }
        }}
        {...(Platform.OS === 'web' && {
          onTouchStart: () => { finger.current = true; clearTimeout(ruhe.current); },
          onTouchEnd: () => { finger.current = false; ruheAbwarten(); },
          onTouchCancel: () => { finger.current = false; ruheAbwarten(); },
        })}
        onMomentumScrollEnd={ende}
        onScrollEndDrag={(e) => {
          // Ohne Schwung kommt kein MomentumScrollEnd — dann hier einrasten.
          const v = e.nativeEvent.velocity?.y ?? 0;
          if (Math.abs(v) < 0.05) einrasten(e.nativeEvent.contentOffset.y);
        }}
      >
        {werte.map((w, i) => {
          const abstand = Math.abs(i - mitte);
          return (
            <Druck key={w} style={styles.zeile} onPress={() => waehle(i)} accessible={false}>
              <Text
                style={[
                  styles.text,
                  abstand === 0 && styles.textMitte,
                  { opacity: abstand === 0 ? 1 : abstand === 1 ? 0.55 : 0.25 },
                ]}
              >
                {text(w)}
              </Text>
            </Druck>
          );
        })}
      </ScrollView>
    </View>
  );
};

const zahlen = (von: number, bis: number, schritt = 1) => {
  const l: number[] = [];
  for (let i = von; i <= bis; i += schritt) l.push(i);
  return l;
};
const zwei = (n: number) => (n < 10 ? '0' : '') + n;

/**
 * Eine Dauer in Minuten wie beim Apple-Timer: Stunden- und Minutenwalze.
 * Ergebnis bleibt zwischen `min` und `max`.
 */
export const DauerWalze = ({
  minuten,
  onChange,
  min = 1,
  max = 1440,
  kennung,
}: {
  minuten: number;
  onChange: (m: number) => void;
  min?: number;
  max?: number;
  kennung?: string;
}) => {
  useFarbthema();
  const h = Math.floor(minuten / 60);
  const m = minuten % 60;
  const stunden = useMemo(() => zahlen(0, Math.floor(max / 60)), [max]);
  const minutenListe = useMemo(() => zahlen(0, 59), []);
  const setzen = (nh: number, nm: number) => onChange(Math.max(min, Math.min(max, nh * 60 + nm)));
  return (
    <View style={styles.reihe}>
      {max >= 60 && (
        <>
          <Walze werte={stunden} wert={h} text={String} onWahl={(x) => setzen(x, m)} label="Stunden" kennung={kennung ? `${kennung}-std` : undefined} />
          <Text style={styles.einheit}>Std.</Text>
        </>
      )}
      <Walze werte={minutenListe} wert={m} text={String} onWahl={(x) => setzen(h, x)} label="Minuten" kennung={kennung ? `${kennung}-min` : undefined} />
      <Text style={styles.einheit}>Min.</Text>
    </View>
  );
};

/** Eine Uhrzeit „HH:MM“ — Stunden- und Minutenwalze. */
export const UhrzeitWalze = ({ wert, onChange, kennung }: { wert: string; onChange: (t: string) => void; kennung?: string }) => {
  useFarbthema();
  const [hh, mm] = wert.split(':').map(Number);
  const stunden = useMemo(() => zahlen(0, 23), []);
  const minutenListe = useMemo(() => zahlen(0, 59), []);
  return (
    <View style={styles.reihe}>
      <Walze werte={stunden} wert={hh} text={zwei} onWahl={(x) => onChange(`${zwei(x)}:${zwei(mm)}`)} label="Stunde" kennung={kennung ? `${kennung}-std` : undefined} />
      <Text style={styles.doppelpunkt}>:</Text>
      <Walze werte={minutenListe} wert={mm} text={zwei} onWahl={(x) => onChange(`${zwei(hh)}:${zwei(x)}`)} label="Minute" kennung={kennung ? `${kennung}-min` : undefined} />
      <Text style={styles.einheit}>Uhr</Text>
    </View>
  );
};

/** Eine einzelne Zahl mit Einheit, z. B. „3 ×“ oder „5 Min.“. */
export const ZahlWalze = ({
  wert,
  von,
  bis,
  einheit,
  onChange,
  label,
  kennung,
}: {
  wert: number;
  von: number;
  bis: number;
  einheit: string;
  onChange: (n: number) => void;
  label: string;
  kennung?: string;
}) => {
  useFarbthema();
  const werte = useMemo(() => zahlen(von, bis), [von, bis]);
  return (
    <View style={styles.reihe}>
      <Walze werte={werte} wert={wert} text={String} onWahl={onChange} label={label} kennung={kennung} />
      <Text style={styles.einheit}>{einheit}</Text>
    </View>
  );
};

const styles = themenStyles((colors) => ({
  reihe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  walze: { height: ZEILE * SICHTBAR, overflow: 'hidden' },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ZEILE * ((SICHTBAR - 1) / 2),
    height: ZEILE,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
  },
  zeile: { height: ZEILE, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 20, fontVariant: ['tabular-nums'], color: colors.text },
  textMitte: { fontWeight: '600' },
  einheit: { ...typography.body, color: colors.text2, minWidth: 34 },
  doppelpunkt: { fontSize: 22, fontWeight: '600', color: colors.text },
}));

/** Fürs Blatt: Knopf „Speichern“ unter einer Walze, aktiv nur bei Änderung. */
export const WalzenKnopf = ({ text = 'Speichern', aktiv, onPress, kennung }: { text?: string; aktiv: boolean; onPress: () => void; kennung?: string }) => {
  useFarbthema();
  return (
    <Druck
      style={[knopf.knopf, !aktiv && knopf.aus]}
      onPress={onPress}
      disabled={!aktiv}
      accessibilityRole="button"
      accessibilityState={{ disabled: !aktiv }}
      testID={kennung}
    >
      <Text style={knopf.text}>{text}</Text>
    </Druck>
  );
};

const knopf = themenStyles((colors) => ({
  knopf: { marginHorizontal: spacing.lg, marginVertical: spacing.sm, paddingVertical: 12, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.brand },
  aus: { opacity: 0.4 },
  text: { color: '#fff', fontWeight: '600' },
}));

