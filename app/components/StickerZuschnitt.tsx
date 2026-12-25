import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { StickerForm } from '../../gemeinsam/chatkarten';
import type { Ausschnitt } from '../lib/sticker';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { Text } from './AppText';
import { Druck } from './Druck';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

const RAHMEN = 240;
const ZOOM_MAX = 4;

/** Rundung je Form, bezogen auf die Kantenlänge. Dieselbe wie im Chat. */
export const formRundung = (form: StickerForm, kante: number) => (form === 'kreis' ? kante / 2 : form === 'rund' ? kante * 0.18 : 0);

const abstand = (t: { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);

/**
 * Foto verschieben, vergrößern und eine Form wählen (Kasten 7.2). Im Blatt
 * selbst, nicht in einem zweiten Fenster: iOS zeigt nur eins.
 */
export function StickerZuschnitt({ bild, laeuft, onFertig, onAbbrechen }: {
  bild: { uri: string; breite: number; hoehe: number };
  laeuft: boolean;
  onFertig: (teil: Ausschnitt, form: StickerForm) => void;
  onAbbrechen: () => void;
}) {
  useFarbthema();
  const [form, setForm] = useState<StickerForm>('rund');
  const [lage, setLage] = useState({ zoom: 1, x: 0, y: 0 });
  const jetzt = useRef(lage);
  const grund = RAHMEN / Math.min(bild.breite, bild.hoehe);

  const setzen = (zoom: number, x: number, y: number) => {
    const z = Math.min(ZOOM_MAX, Math.max(1, zoom));
    // Nie über den Bildrand hinaus: Im Sticker stünde sonst ein leerer Streifen.
    const rx = Math.max(0, (bild.breite * grund * z - RAHMEN) / 2);
    const ry = Math.max(0, (bild.hoehe * grund * z - RAHMEN) / 2);
    jetzt.current = { zoom: z, x: Math.min(rx, Math.max(-rx, x)), y: Math.min(ry, Math.max(-ry, y)) };
    setLage(jetzt.current);
  };
  const setzenRef = useRef(setzen);
  setzenRef.current = setzen;
  const zoomen = (faktor: number) => { const l = jetzt.current; const z = Math.min(ZOOM_MAX, Math.max(1, l.zoom * faktor)); setzen(z, l.x * z / l.zoom, l.y * z / l.zoom); };

  const griff = useMemo(() => {
    let start = { ...jetzt.current }, dx0 = 0, dy0 = 0, weite = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { start = { ...jetzt.current }; dx0 = 0; dy0 = 0; weite = 0; },
      onPanResponderMove: (e, g) => {
        const t = e.nativeEvent.touches;
        if (t && t.length >= 2) {
          const w = abstand(t as any);
          // Zweiter Finger dazu: von hier aus weiterrechnen, sonst springt das Bild.
          if (!weite) { weite = w; start = { ...jetzt.current }; dx0 = g.dx; dy0 = g.dy; return; }
          const z = Math.min(ZOOM_MAX, Math.max(1, start.zoom * w / weite));
          setzenRef.current(z, start.x * z / start.zoom + g.dx - dx0, start.y * z / start.zoom + g.dy - dy0);
          return;
        }
        if (weite) { weite = 0; start = { ...jetzt.current }; dx0 = g.dx; dy0 = g.dy; return; }
        setzenRef.current(start.zoom, start.x + g.dx - dx0, start.y + g.dy - dy0);
      },
    });
  }, []);

  const fertig = () => {
    const { zoom, x, y } = jetzt.current;
    const masstab = grund * zoom;
    const kante = Math.min(bild.breite, bild.hoehe, Math.floor(RAHMEN / masstab));
    const klemmen = (v: number, max: number) => Math.min(Math.max(0, Math.round(v)), Math.max(0, max));
    onFertig({
      originX: klemmen((bild.breite - RAHMEN / masstab) / 2 - x / masstab, bild.breite - kante),
      originY: klemmen((bild.hoehe - RAHMEN / masstab) / 2 - y / masstab, bild.hoehe - kante),
      width: kante, height: kante,
    }, form);
  };

  const b = bild.breite * grund * lage.zoom, h = bild.hoehe * grund * lage.zoom;
  return (
    <View style={styles.seite} testID="sticker-zuschnitt">
      <Text style={styles.hinweis}>Verschiebe das Foto und wähle eine Form.</Text>
      <View style={[styles.rahmen, { borderRadius: formRundung(form, RAHMEN) }]} {...(laeuft ? {} : griff.panHandlers)}
        accessibilityLabel="Ausschnitt. Ziehen zum Verschieben" testID="sticker-rahmen">
        <Image source={{ uri: bild.uri }} style={{ position: 'absolute', width: b, height: h, left: (RAHMEN - b) / 2 + lage.x, top: (RAHMEN - h) / 2 + lage.y }} />
      </View>
      <View style={styles.reihe}>
        <Druck style={styles.rund} onPress={() => zoomen(1 / 1.25)} disabled={laeuft || lage.zoom <= 1} accessibilityRole="button" accessibilityLabel="Verkleinern" testID="sticker-kleiner">
          <Ionicons name="remove" size={20} color={lage.zoom <= 1 ? colors.text3 : colors.text} />
        </Druck>
        <Druck style={styles.rund} onPress={() => zoomen(1.25)} disabled={laeuft || lage.zoom >= ZOOM_MAX} accessibilityRole="button" accessibilityLabel="Vergrößern" testID="sticker-groesser">
          <Ionicons name="add" size={20} color={lage.zoom >= ZOOM_MAX ? colors.text3 : colors.text} />
        </Druck>
      </View>
      <View style={styles.reihe} accessibilityRole="radiogroup">
        {ChatKarten.FORMEN.map((f) => (
          <Druck key={f.key} style={[styles.form, form === f.key && styles.formAn]} onPress={() => setForm(f.key)} disabled={laeuft}
            accessibilityRole="radio" accessibilityState={{ checked: form === f.key }} accessibilityLabel={f.name} testID={`sticker-form-${f.key}`}>
            <View style={[styles.probe, { borderRadius: formRundung(f.key, 24) }]} />
            <Text style={styles.formText}>{f.name}</Text>
          </Druck>
        ))}
      </View>
      <View style={styles.reihe}>
        <Druck style={styles.neben} onPress={onAbbrechen} disabled={laeuft} accessibilityRole="button" testID="sticker-abbrechen"><Text style={styles.nebenText}>Abbrechen</Text></Druck>
        <Druck style={styles.haupt} onPress={fertig} disabled={laeuft} accessibilityRole="button" accessibilityLabel="Sticker speichern" testID="sticker-speichern">
          {laeuft ? <ActivityIndicator color={colors.white} /> : <Text style={styles.hauptText}>Speichern</Text>}
        </Druck>
      </View>
    </View>
  );
}

const styles = themenStyles((colors) => ({
  seite: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  hinweis: { ...typography.message, color: colors.text2 },
  rahmen: { width: RAHMEN, height: RAHMEN, overflow: 'hidden', backgroundColor: colors.surface3 },
  reihe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  rund: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface2 },
  form: { alignItems: 'center', gap: 4, minWidth: 88, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent' },
  formAn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  probe: { width: 24, height: 24, backgroundColor: colors.text2 },
  formText: { fontSize: 12.5, color: colors.text },
  neben: { paddingHorizontal: spacing.lg, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: colors.surface2 },
  nebenText: { ...typography.name, color: colors.text },
  haupt: { minWidth: 130, alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: colors.brand },
  hauptText: { ...typography.name, color: colors.white },
}));
