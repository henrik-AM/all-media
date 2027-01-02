/*
 * Die Teile der Kamera, die für sich stehen (Messenger-Feedback 23.12.2026,
 * Kasten 9): Zoomlineal nach Figma, Einstellfeld, Aufnahme im Vollbild und die
 * Frage nach dem Ziel. Aufnahme und Frage sind Ebenen und keine Fenster: Chat
 * und Ortsseite zeigen die Kamera schon in einem Fenster, und ein zweites
 * darüber macht iOS nicht auf.
 */
import React, { useRef, useState } from 'react';
import { Image, PanResponder, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { FilterUeberlagerung } from './FilterBild';
import { Videoflaeche } from './Videoflaeche';
import { radius, spacing, typography } from '../constants/design';
import { wegEntlang, type KameraMedium, type Marke, type Raender } from '../lib/kameraRegeln';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const WEISS = '#FFFFFF';
const FLAECHE = 'rgba(0,0,0,0.45)';

export const LINEAL_BREITE = 168;

/** Lineal mit rotem Zeiger. Antippen einer Zahl springt dorthin, Ziehen läuft stufenlos. */
export const Zoomlineal = ({ marken, stellung, text, offenesEnde, gesperrt, grad = 0, onStellung, onLos }: {
  marken: Marke[]; stellung: number; text: string;
  /** Am rechten Ende steht „+“ statt einer Zahl, weil das Gerät seinen Faktor nicht nennt. */
  offenesEnde: boolean;
  gesperrt?: boolean;
  /** Drehung der Bedienung: Der Fingerweg kommt in Bildschirmrichtung. */
  grad?: number;
  onStellung: (p: number) => void; onLos: () => void;
}) => {
  const stand = useRef({ onStellung, onLos, gesperrt, grad, x0: 0, grad0: 0 });
  Object.assign(stand.current, { onStellung, onLos, gesperrt, grad });
  const zug = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !stand.current.gesperrt,
    onMoveShouldSetPanResponder: () => !stand.current.gesperrt,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      stand.current.x0 = e.nativeEvent.locationX;
      // Dreht sich das Gerät mitten im Zug, gilt weiter die Richtung vom Aufsetzen.
      stand.current.grad0 = stand.current.grad;
      stand.current.onStellung(e.nativeEvent.locationX / LINEAL_BREITE);
    },
    onPanResponderMove: (_e, g) => stand.current.onStellung((stand.current.x0 + wegEntlang(g.dx, g.dy, stand.current.grad0)) / LINEAL_BREITE),
    onPanResponderRelease: () => stand.current.onLos(),
    onPanResponderTerminate: () => stand.current.onLos(),
  })).current;
  const schritt = (d: number) => onStellung(Math.min(1, Math.max(0, stellung + d)));
  return (
    <View style={teile.linealRahmen}>
      <View
        testID="kamera-zoom"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Zoom"
        accessibilityValue={{ text: text || `${Math.round(stellung * 100)} Prozent` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => schritt(e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)}
        style={[teile.lineal, Platform.OS === 'web' && ({ touchAction: 'none', cursor: 'pointer' } as any)]}
        {...zug.panHandlers}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: 25 }, (_, i) => (
            <View key={i} style={[teile.strich, { left: (i / 24) * LINEAL_BREITE - 0.5, height: i % 6 ? 10 : 18, top: i % 6 ? 9 : 5 }]} />
          ))}
          <View testID="kamera-zoom-zeiger" style={[teile.zeiger, { left: stellung * LINEAL_BREITE - 1 }]} />
        </View>
      </View>
      <View style={teile.marken} pointerEvents="none">
        {marken.map((m) => (
          <Text key={m.text} testID={`kamera-zoom-stufe-${m.text}`} style={[teile.marke, { left: m.p * LINEAL_BREITE - 14 }, Math.abs(m.p - stellung) < 0.01 && teile.markeAn]}>{m.text}</Text>
        ))}
        {offenesEnde && <Text style={[teile.marke, { left: LINEAL_BREITE - 14 }]}>+</Text>}
      </View>
    </View>
  );
};

export interface Einstellung { key: string; titel: string; icon: IconName; wahl: { key: string; text: string }[]; wert: string; setzen: (key: string) => void }

/** Ein Feld für alle Einstellungen; je Zeile eine Einstellung, der Stand ist hell hinterlegt. */
export const EinstellFeld = ({ zeilen, hoechstens, onZu }: { zeilen: Einstellung[]; hoechstens: number; onZu: () => void }) => (
  <View style={[teile.feld, { maxHeight: hoechstens }]} testID="kamera-feld">
    <View style={teile.feldKopf}>
      <Text style={teile.feldTitel}>Einstellungen</Text>
      <Druck onPress={onZu} hitSlop={10} accessibilityLabel="Einstellungen schließen" testID="kamera-feld-zu">
        <Ionicons name="chevron-down" size={22} color={WEISS} />
      </Druck>
    </View>
    <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
      {zeilen.map((z) => (
        <View key={z.key} style={teile.zeile}>
          <Ionicons name={z.icon} size={18} color={WEISS} />
          <Text style={teile.zeileTitel}>{z.titel}</Text>
          <ScrollView horizontal style={{ flex: 1 }} showsHorizontalScrollIndicator={false} contentContainerStyle={teile.wahlReihe}>
            {z.wahl.map((w) => (
              <Druck
                key={w.key}
                testID={`kamera-${z.key}-${w.key}`}
                accessibilityLabel={`${z.titel} ${w.text}`}
                accessibilityState={{ selected: z.wert === w.key }}
                style={[teile.wahl, z.wert === w.key && teile.wahlAn]}
                onPress={() => z.setzen(w.key)}
              >
                <Text style={[teile.wahlText, z.wert === w.key && teile.wahlTextAn]}>{w.text}</Text>
              </Druck>
            ))}
          </ScrollView>
        </View>
      ))}
    </ScrollView>
  </View>
);

/** Eine Browser-Aufnahme heißt `blob:…` ohne Endung; Videoflaeche erkennt Videos an ihr. */
export const spielbareAdresse = (uri: string) => (/^(blob|data):/.test(uri) ? `${uri.split('#')[0]}#aufnahme.mp4` : uri);

/** Foto oder Video ganz und unbeschnitten; der Filter liegt nur auf dem Bild, nicht auf den Rändern. */
export const MediumBild = ({ medium, grad = 0, ruht }: { medium: KameraMedium; /** So weit ist die Ebene gedreht; ein gerätefestes Video dreht sich zurück. */ grad?: number; /** Ein Blatt liegt darüber: Das Video steht, sonst liefen zwei. */ ruht?: boolean }) => {
  const [flaeche, setFlaeche] = useState({ w: 0, h: 0 });
  const r = medium.breite && medium.hoehe ? medium.breite / medium.hoehe : 0;
  const gegen = medium.geraetefest ? -grad : 0;
  const platz = Math.abs(gegen) === 90 ? { w: flaeche.h, h: flaeche.w } : flaeche;
  const w = r ? Math.min(platz.w, platz.h * r) : platz.w;
  const h = r ? w / r : platz.h;
  return (
    <View style={teile.mitte} onLayout={(e) => setFlaeche({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <View style={[{ width: w, height: h, backgroundColor: '#000' }, !!gegen && { transform: [{ rotate: `${gegen}deg` }] }]} testID="medium-bild" collapsable={false}>
        {medium.typ === 'video'
          ? <Videoflaeche id="kamera-aufnahme" quelle={spielbareAdresse(medium.uri)} laeuft={!ruht} schleife stumm={false} fuellen="contain" style={StyleSheet.absoluteFill as any} />
          : <Image source={{ uri: medium.uri }} style={StyleSheet.absoluteFill as any} resizeMode="contain" accessibilityLabel="Deine Aufnahme" />}
        <FilterUeberlagerung filter={medium.filter} />
      </View>
    </View>
  );
};

/** 9.9: die Aufnahme im Vollbild, mit Verwerfen und Weiter. */
export const MediumEbene = ({ medium, grad, rand, wartet, onVerwerfen, onBearbeiten, onWeiter }: {
  medium: KameraMedium; grad: number; rand: Raender; wartet: string | null; onVerwerfen: () => void; onWeiter: () => void;
  /** Nur auf dem Weg zu einem Beitrag, Reel oder Querformat-Video (OF Allein 16). */
  onBearbeiten?: () => void;
}) => (
  <View style={teile.ebene} testID="medium-ebene">
    <MediumBild medium={medium} grad={grad} />
    <View style={[teile.fuss, { paddingBottom: rand.unten + spacing.lg, paddingLeft: rand.links + spacing.lg, paddingRight: rand.rechts + spacing.lg }]}>
      <Druck style={teile.knopf} onPress={onVerwerfen} disabled={!!wartet} testID="medium-verwerfen" accessibilityLabel="Aufnahme verwerfen">
        <Ionicons name="trash-outline" size={19} color={WEISS} />
        {/* Zu dritt passen die Knöpfe nur ohne diese Aufschrift nebeneinander. */}
        {!onBearbeiten && <Text style={teile.knopfText}>Verwerfen</Text>}
      </Druck>
      {onBearbeiten && (
        <Druck style={teile.knopf} onPress={onBearbeiten} disabled={!!wartet} testID="medium-bearbeiten" accessibilityLabel="Aufnahme bearbeiten">
          <Ionicons name="create-outline" size={19} color={WEISS} />
          <Text style={teile.knopfText}>Bearbeiten</Text>
        </Druck>
      )}
      <Druck style={[teile.knopf, teile.haupt, !!wartet && { opacity: 0.6 }]} onPress={onWeiter} disabled={!!wartet} testID="medium-weiter">
        <Text style={[teile.knopfText, teile.hauptText]}>{wartet ?? 'Weiter'}</Text>
        {!wartet && <Ionicons name="arrow-forward" size={19} color="#0B0B0C" />}
      </Druck>
    </View>
  </View>
);

/** 9.10: was mit der Aufnahme geschehen soll, bildschirmfüllend. Zurück führt zur Aufnahme. Quer stehen Bild und Ziele nebeneinander. */
export const ZielEbene = ({ medium, grad, ziele, rand, quer, wartet, ruht, onZurueck, onZiel }: {
  medium: KameraMedium; grad: number; ziele: { key: string; label: string; icon: IconName }[]; rand: Raender; quer?: boolean; wartet: string | null;
  ruht?: boolean; onZurueck: () => void; onZiel: (key: string) => void;
}) => (
  <View style={[teile.ebene, { paddingTop: rand.oben, paddingBottom: rand.unten + spacing.lg, paddingLeft: rand.links, paddingRight: rand.rechts }]} testID="ziel-ebene">
    <View style={teile.kopf}>
      <Druck onPress={onZurueck} disabled={!!wartet} hitSlop={10} accessibilityLabel="Zurück" testID="ziel-zurueck">
        <Ionicons name="arrow-back" size={26} color={WEISS} />
      </Druck>
      <Text style={teile.titel}>Was möchtest du damit machen?</Text>
    </View>
    <View style={{ flex: 1, flexDirection: quer ? 'row' : 'column' }}>
      <View style={{ flex: 1, padding: spacing.lg }}><MediumBild medium={medium} grad={grad} ruht={ruht} /></View>
      <View style={quer && teile.zieleQuer}>
        {ziele.map((z) => (
          <Druck key={z.key} testID={`ziel-${z.key}`} style={[teile.ziel, !!wartet && { opacity: 0.5 }]} disabled={!!wartet} onPress={() => onZiel(z.key)}>
            <Ionicons name={z.icon} size={22} color={WEISS} />
            <Text style={teile.zielText}>{z.label}</Text>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.5)" />
          </Druck>
        ))}
        {!!wartet && <Text style={teile.wartet}>{wartet}</Text>}
      </View>
    </View>
  </View>
);

const teile = StyleSheet.create({
  linealRahmen: { width: LINEAL_BREITE + 28, paddingHorizontal: 14, paddingVertical: 5, borderRadius: radius.lg, backgroundColor: FLAECHE },
  lineal: { width: LINEAL_BREITE, height: 28 },
  strich: { position: 'absolute', width: 1, backgroundColor: 'rgba(255,255,255,0.75)' },
  zeiger: { position: 'absolute', top: 1, width: 2, height: 26, backgroundColor: '#FF3B30' },
  marken: { width: LINEAL_BREITE, height: 15 },
  marke: { position: 'absolute', width: 28, textAlign: 'center', ...typography.tiny, color: 'rgba(255,255,255,0.8)' },
  markeAn: { color: '#FF6B61' },

  feld: { backgroundColor: 'rgba(18,18,20,0.88)', borderRadius: radius.xl, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  feldKopf: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: spacing.xs },
  feldTitel: { ...typography.h3, color: WEISS },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44 },
  zeileTitel: { ...typography.small, color: WEISS, width: 74, flexShrink: 0 },
  wahlReihe: { gap: 6, alignItems: 'center' },
  wahl: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)' },
  wahlAn: { backgroundColor: WEISS },
  wahlText: { ...typography.small, color: WEISS },
  wahlTextAn: { color: '#0B0B0C', fontWeight: '700' },

  ebene: { ...StyleSheet.absoluteFill as any, backgroundColor: '#000', zIndex: 20 },
  mitte: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fuss: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  knopf: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, height: 48, borderRadius: radius.pill, backgroundColor: 'rgba(30,30,32,0.85)' },
  knopfText: { ...typography.h3, color: WEISS },
  haupt: { backgroundColor: WEISS },
  hauptText: { color: '#0B0B0C' },
  kopf: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  titel: { ...typography.h2, color: WEISS, flex: 1 },
  zieleQuer: { flex: 1, justifyContent: 'center' },
  ziel: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.lg, height: 58, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.12)' },
  zielText: { ...typography.h3, color: WEISS, flex: 1 },
  wartet: { ...typography.small, color: WEISS, textAlign: 'center' },
});
