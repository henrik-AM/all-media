import { UploadAnzeige, blattOffen } from './UploadAnzeige';
import { CaptchaSchicht } from './CaptchaHost';
import React, { useEffect } from 'react';
import { Animated, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { browserBreite } from '../lib/browserBreite';
import { Text } from './AppText';
import { Modal } from './SperrModal';
import { Druck } from './Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFarbthema, colors, spacing, themenStyles } from '../constants/design';
import { useZiehenZumSchliessen } from '../lib/ziehen';
import { FarbfilterSchicht } from './Farbfilter';
import { useOberthema } from './Oberthema';

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Blatt auf volle Hoehe ziehen - fuer lange Listen. */
  hoch?: boolean;
  /**
   * Höchstens so hoch wie der Platz unter Statusleiste bzw. Dynamic Island und
   * über der Tastatur; der Inhalt scrollt. Nur für Blätter, deren Inhalt eine
   * ScrollView ist. Blätter mit `fuss` sind immer begrenzt: sonst schob die
   * Tastatur den Kopf samt Zurück-Pfeil aus dem Bild.
   */
  begrenzt?: boolean;
  children: React.ReactNode;
  /** Fest stehende Zeile ganz unten, z. B. ein Knopf. */
  fuss?: React.ReactNode;
}

/**
 * Blatt von unten mit X links und mittigem Titel - so wie es die
 * Prototyp-Frames "VP + Mitteilung" und "VP + erstellen" zeigen.
 */
export const SheetRahmen = ({ visible, title, onClose, hoch, begrenzt, children, fuss }: Props) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  /*
   * Android rechnet die offene Tastatur in den unteren Rand ein, obwohl das
   * Fenster schon kleiner ist: zwischen „Speichern“ und Tastatur klaffte eine
   * Lücke, und für die Felder blieb nichts übrig (24.12.2026). Eine
   * Bedienleiste ist nie so hoch.
   */
  const unten = Platform.OS === 'android' && insets.bottom > 100 ? 0 : insets.bottom;
  const passtEin = !hoch && (begrenzt || !!fuss);
  // Kasten E16-1.4: Oberthema klein über dem Titel, wenn die Einstellungen es setzen.
  const thema = useOberthema();
  // Gleich wie der Titel („Farbfilter“ über „Farbfilter“) sagt es nichts.
  const oberthema = thema && thema !== title ? thema : null;
  // Paket 9: solange ein Blatt offen ist, zeigt es die Upload-Anzeige selbst.
  useEffect(() => { if (!visible) return; blattOffen(true); return () => blattOffen(false); }, [visible]);
  /*
   * Punkt 23: nach unten ziehen schliesst das Blatt. Der Griff sitzt nur am
   * Kopf und nicht am ganzen Blatt - sonst liesse sich in einer langen Liste
   * darin nicht mehr blaettern.
   */
  const { griff, ziehStil } = useZiehenZumSchliessen(onClose);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/*
        Die Tastatur lag über dem Fuß: wer im Teilen-Blatt nach einem Namen
        suchte, sah den Senden-Knopf nicht mehr (26.09.2026). Wie beim
        Kontakt-Blatt muss das KeyboardAvoidingView den ganzen Bildschirm
        umfassen, sonst kann es das Blatt nicht anheben.
        Nur iOS: Android verkleinert das Fenster selbst; beides zusammen lief um
        die Wette, und „Speichern“ stand mal halb unter der Tastatur (24.12.2026).
      */}
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Druck style={[styles.backdrop, { minHeight: insets.top + spacing.sm }]} onPress={onClose} />
        <Animated.View
          style={[
            styles.sheet,
            Platform.OS === 'web' && { width: '100%', maxWidth: browserBreite(Infinity), alignSelf: 'center' },
            hoch && styles.sheetHoch,
            passtEin && styles.schrumpft,
            { paddingBottom: fuss ? 0 : unten + spacing.md },
            ziehStil,
          ]}
        >
          <View style={[styles.kopf, !!oberthema && styles.kopfMitThema]} {...griff}>
            {/* Der Griff, an dem gezogen wird - er zeigt auch, dass es geht. */}
            <View style={styles.griff} />
            <Druck testID="blatt-zurueck" style={styles.x} onPress={onClose} hitSlop={8} accessibilityLabel="Zurück">
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </Druck>
            {!!oberthema && (
              <Text style={styles.oberthema} numberOfLines={1} testID="blatt-oberthema">
                {oberthema}
              </Text>
            )}
            <Text style={styles.titel} numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
          </View>

          <View style={hoch ? styles.inhaltHoch : passtEin ? styles.schrumpft : undefined}>{children}</View>

          {fuss ? <View style={[styles.fuss, { paddingBottom: unten + spacing.md }]}>{fuss}</View> : null}
          {/*
            Das Blatt laeuft unter der Tastatur weiter. Deren Glas (iOS 26)
            ist durchsichtig, und darunter lag bis zum 28.09.2026 die Seite -
            hell, nicht abgedunkelt, als Streifen zwischen Blatt und Tasten.
          */}
          <View style={styles.unterTastatur} pointerEvents="none" />
          {/*
            Kasten 21: ein Modal ist ein eigenes Fenster, die Farbfilter-Fläche
            der App liegt nicht darüber. Hier im Blatt und nicht über dem
            ganzen Fenster — über dem durchsichtigen Schleier stünde sie auf
            Android als eigener Farbschleier.
          */}
          <FarbfilterSchicht radius={22} />
        </Animated.View>
        <UploadAnzeige eingebettet />
        {/* Captcha im Blatt selbst — ein zweites Modal zeigt iOS nicht (26.11.2026). */}
        <CaptchaSchicht />
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = themenStyles((colors) => ({
  /* 40 Prozent waren zu hell - die Seite darunter blieb voll lesbar und das
     Blatt wirkte aufgeklebt statt darueber. */
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(6,8,12,0.52)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    /* Schatten nach oben: ohne ihn hat die Oberkante des Blattes keine Hoehe. */
    shadowColor: '#0C0E14',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 16,
  },
  // 74 Prozent: genug fuer eine lange Liste, aber der Bildschirm dahinter
  // bleibt sichtbar - sonst wirkt es wie eine eigene Seite.
  sheetHoch: { height: '74%' },
  unterTastatur: { position: 'absolute', left: 0, right: 0, top: '100%', height: 600, backgroundColor: colors.surface },
  schrumpft: { flexShrink: 1, minHeight: 0 },
  inhaltHoch: { flex: 1, minHeight: 0 },
  griff: {
    position: 'absolute',
    top: 7,
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.text3,
    opacity: 0.35,
  },
  // Kasten E16-1.6: Mindest- statt fester Höhe — große Schrift lässt den Kopf mitwachsen.
  kopf: {
    minHeight: 52,
    paddingTop: 14,
    paddingBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  // zIndex: ein langer Titel füllt samt Innenabstand die ganze Breite und fing sonst
  // jedes Tippen auf „Zurück“ ab (23.12.2026, „Push-to-Talk-Benachrichtigungen“).
  x: { position: 'absolute', left: spacing.md, top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 },
  titel: { fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center', paddingHorizontal: 48 },
  kopfMitThema: { minHeight: 62, paddingTop: 12 },
  oberthema: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.brand, marginBottom: 1 },
  fuss: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
}));
