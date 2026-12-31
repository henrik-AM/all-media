/*
 * OF Allein 16 (ID-1312-9): Foto und Video vor dem Veröffentlichen ansehen und
 * bearbeiten. Eine Ebene und kein Fenster: Der Karussell-Editor ist schon ein
 * Fenster, ein zweites darüber macht iOS nicht auf.
 *
 * „Abbrechen“ gibt nichts weiter, das Medium bleibt, wie es war. „Übernehmen“ ohne
 * Änderung liefert die Originaldatei.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, Platform, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { FilterUeberlagerung } from './FilterBild';
import { FilterBrenner, type Brenner } from './FilterBrenner';
import { spielbareAdresse } from './KameraTeile';
import { Videoflaeche, type VideoSteuerung } from './Videoflaeche';
import { FILTER } from '../constants/filter';
import { radius, spacing, typography } from '../constants/design';
import { fotoAufbereiten, fotoBearbeiten } from '../lib/aufnahmeBild';
import {
  anfangRasten, ausschnitt, BILD_NEUTRAL, bildUnveraendert, endeKlemmen, FORMATE, gedreht, geklemmt, schnittUnveraendert, verhaeltnis,
  weiterDrehen, zeitText, ZOOM_MAX, type Bild, type EntwurfMedium, type Quelle, type Schnitt,
} from '../lib/medienBearbeitung';
import { videoLesen, videoSchneiden, wegwerfen, ZuGross, type VideoAngaben } from '../lib/videoSchnitt';
import * as Reel from '../../gemeinsam/reel';
import * as Story from '../../gemeinsam/story';

const WEISS = '#FFFFFF';
/** Zurück-Taste, Escape und Browser-Zurück schließen zuerst den Editor. */
export const medienEditorZurueck: { current: (() => boolean) | null } = { current: null };

export const quelleVon = (m: EntwurfMedium): Quelle =>
  m.original ?? { url: m.url, mime: m.mime, sekunden: m.sekunden, bytes: m.bytes, breite: m.breite, hoehe: m.hoehe };

interface Props {
  medium: EntwurfMedium; oben: number; unten: number;
  onAbbrechen: () => void; onFertig: (m: EntwurfMedium) => void;
}

export const MedienEditor = (p: Props) => {
  const zu = useRef(p.onAbbrechen);
  zu.current = p.onAbbrechen;
  useEffect(() => {
    const meins = () => { zu.current(); return true; };
    medienEditorZurueck.current = meins;
    return () => { if (medienEditorZurueck.current === meins) medienEditorZurueck.current = null; };
  }, []);
  return p.medium.typ === 'video' ? <VideoTeil {...p} /> : <FotoTeil {...p} />;
};

/* ------------------------------------------------------------- Rahmen */
const Rahmen = ({ titel, oben, unten, arbeitet, bereit, fehler, geaendert, onAbbrechen, onFertig, onZuruecksetzen, buehne, children }: {
  titel: string; oben: number; unten: number; arbeitet: boolean; bereit: boolean; fehler: string | null; geaendert: boolean;
  onAbbrechen: () => void; onFertig: () => void; onZuruecksetzen: () => void; buehne: React.ReactNode; children: React.ReactNode;
}) => (
  <View style={stile.ebene} testID="medien-editor">
    <View style={[stile.kopf, { paddingTop: oben + spacing.sm }]}>
      <Druck onPress={onAbbrechen} hitSlop={10} style={stile.kopfKnopf} testID="editor-abbrechen" accessibilityLabel="Bearbeitung abbrechen">
        <Text style={stile.kopfText}>Abbrechen</Text>
      </Druck>
      <Text accessibilityRole="header" style={stile.titel}>{titel}</Text>
      <Druck onPress={onFertig} disabled={!bereit || arbeitet} hitSlop={10} style={[stile.kopfKnopf, stile.haupt, (!bereit || arbeitet) && { opacity: 0.5 }]} testID="editor-fertig" accessibilityLabel="Bearbeitung übernehmen">
        {arbeitet ? <ActivityIndicator color="#0B0B0C" /> : <Text style={[stile.kopfText, { color: '#0B0B0C', fontWeight: '700' }]}>Übernehmen</Text>}
      </Druck>
    </View>
    {buehne}
    <View style={[stile.fuss, { paddingBottom: unten + spacing.md }]} pointerEvents={arbeitet ? 'none' : 'auto'}>
      {!!fehler && <Text accessibilityRole="alert" style={stile.fehler} testID="editor-fehler">{fehler}</Text>}
      {children}
      <Druck onPress={onZuruecksetzen} disabled={!geaendert} style={[stile.zurueck, !geaendert && { opacity: 0.4 }]} testID="editor-original" accessibilityLabel="Zurück zum Original">
        <Ionicons name="refresh-outline" size={17} color={WEISS} /><Text style={stile.text}>Zurück zum Original</Text>
      </Druck>
    </View>
  </View>
);

const Wahl = ({ name, wert, wahl, onWahl }: { name: string; wert: string; wahl: { key: string; text: string }[]; onWahl: (k: string) => void }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={stile.reihe}>
    {wahl.map((w) => (
      <Druck key={w.key} testID={`editor-${name}-${w.key}`} onPress={() => onWahl(w.key)} style={[stile.wahl, wert === w.key && stile.wahlAn]}
        accessibilityLabel={`${name === 'format' ? 'Format' : 'Filter'} ${w.text}`} accessibilityState={{ selected: wert === w.key }}>
        <Text style={[stile.text, wert === w.key && { color: '#0B0B0C', fontWeight: '700' }]}>{w.text}</Text>
      </Druck>
    ))}
  </ScrollView>
);

/* --------------------------------------------------------------- Foto */
const FotoTeil = ({ medium, oben, unten, onAbbrechen, onFertig }: Props) => {
  const quelle = useMemo(() => quelleVon(medium), [medium]);
  const [b, setB] = useState<Bild>(medium.bild ?? BILD_NEUTRAL);
  const [schau, setSchau] = useState<{ uri: string; w: number; h: number } | null>(null);
  const [flaeche, setFlaeche] = useState({ w: 0, h: 0 });
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const brenner = useRef<Brenner>(null);
  const weg = useRef(false);

  useEffect(() => {
    weg.current = false;
    let zu = false;
    let klein: string | undefined;
    // Zum Ansehen reicht eine kleine Fassung; Android bricht bei sehr großen Bildern ab.
    fotoAufbereiten(quelle.url, { kante: 2048 })
      .then((f) => {
        if (zu) return wegwerfen(f.uri);
        klein = f.uri;
        setSchau({ uri: f.uri, w: f.breite, h: f.hoehe });
      })
      .catch(() => { if (!zu) setFehler('Dieses Foto lässt sich nicht öffnen.'); });
    // Die Vorschau gehört nur diesem Öffnen.
    return () => { zu = true; weg.current = true; wegwerfen(klein); };
  }, [quelle.url]);

  const r = schau ? verhaeltnis(schau.w, schau.h, b) : 1;
  const rw = Math.min(flaeche.w, flaeche.h * r), rh = rw / r;
  const a = schau ? ausschnitt(schau.w, schau.h, b) : null;
  const s = a ? rw / a.width : 1;
  const g = schau ? gedreht(schau.w, schau.h, b.drehung) : { w: 1, h: 1 };

  const stand = useRef({ b, s, g, schau, arbeitet });
  stand.current = { b, s, g, schau, arbeitet };
  const setzen = (neu: Bild) => { const q = stand.current.schau; if (q && !stand.current.arbeitet) setB(geklemmt(q.w, q.h, neu)); };
  const setzenRef = useRef(setzen);
  setzenRef.current = setzen;
  const griff = useRef({ b, abstand: 0, x: 0, y: 0 });
  const zug = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { griff.current = { b: stand.current.b, abstand: 0, x: 0, y: 0 }; },
    onPanResponderMove: (e: GestureResponderEvent, z) => {
      const [p, q] = e.nativeEvent.touches;
      const d = p && q ? Math.hypot(p.pageX - q.pageX, p.pageY - q.pageY) : 0;
      // Kommt ein Finger dazu oder geht einer weg, beginnt der Zug an der jetzigen Stelle neu.
      if (!!d !== !!griff.current.abstand) griff.current = { b: stand.current.b, abstand: d, x: z.dx, y: z.dy };
      const start = griff.current, { s: mass, g: ganz } = stand.current;
      setzenRef.current({
        ...stand.current.b,
        zoom: d ? start.b.zoom * (d / start.abstand) : start.b.zoom,
        x: start.b.x - (z.dx - start.x) / mass / ganz.w,
        y: start.b.y - (z.dy - start.y) / mass / ganz.h,
      });
    },
  })).current;

  const fertig = async () => {
    if (arbeitet || !schau) return;
    if (bildUnveraendert(b)) return onFertig({ ...medium, ...quelle, original: undefined, bild: undefined });
    setArbeitet(true); setFehler(null);
    try {
      const f = await fotoBearbeiten(quelle.url, b);
      if (weg.current) return wegwerfen(f.uri);
      const uri = await brenner.current!.brennen(f.uri, b.filter).catch((e) => { wegwerfen(f.uri); throw e; });
      if (uri !== f.uri) wegwerfen(f.uri);
      if (weg.current) wegwerfen(uri);
      else onFertig({ ...medium, url: uri, mime: 'image/jpeg', bytes: null, breite: f.breite, hoehe: f.hoehe, original: quelle, bild: b });
    } catch (e: any) {
      console.warn('[editor] Foto:', e?.message ?? e);
      if (!weg.current) { setFehler('Das hat nicht geklappt. Dein Foto ist unverändert, versuche es noch einmal.'); setArbeitet(false); }
    }
  };

  const zoomen = (f: number) => setzen({ ...b, zoom: b.zoom * f });
  return (
    <Rahmen titel="Foto bearbeiten" oben={oben} unten={unten} arbeitet={arbeitet} bereit={!!schau} fehler={fehler} geaendert={!bildUnveraendert(b)}
      onAbbrechen={onAbbrechen} onFertig={() => void fertig()} onZuruecksetzen={() => setB(BILD_NEUTRAL)}
      buehne={
        <View style={stile.buehne} onLayout={(e) => setFlaeche({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {schau && a ? (
            <View testID="editor-bild" collapsable={false} accessibilityLabel="Ausschnitt, zum Verschieben ziehen"
              style={[{ width: rw, height: rh, overflow: 'hidden' }, Platform.OS === 'web' && ({ touchAction: 'none', cursor: 'move' } as any)]} {...zug.panHandlers}>
              <View pointerEvents="none" style={{ position: 'absolute', left: -a.originX * s, top: -a.originY * s, width: g.w * s, height: g.h * s }}>
                <Image source={{ uri: schau.uri }} accessibilityLabel="Vorschau" style={{
                  position: 'absolute', width: schau.w * s, height: schau.h * s,
                  left: ((g.w - schau.w) * s) / 2, top: ((g.h - schau.h) * s) / 2, transform: [{ rotate: `${b.drehung}deg` }],
                }} />
              </View>
              <FilterUeberlagerung filter={b.filter} />
            </View>
          ) : !fehler && <ActivityIndicator color={WEISS} />}
        </View>
      }>
      <View style={stile.werkzeuge}>
        <Druck style={stile.knopf} onPress={() => setzen(weiterDrehen(b))} testID="editor-drehen" accessibilityLabel="Um 90 Grad drehen">
          <Ionicons name="reload-outline" size={19} color={WEISS} /><Text style={stile.text}>Drehen</Text>
        </Druck>
        <View style={stile.gruppe}>
          <Druck style={stile.rund} onPress={() => zoomen(1 / 1.25)} disabled={b.zoom <= 1.001} testID="editor-kleiner" accessibilityLabel="Verkleinern"><Ionicons name="remove" size={20} color={WEISS} /></Druck>
          <Text style={[stile.text, stile.zahl]} testID="editor-zoom">{`${b.zoom.toFixed(1).replace('.', ',')}×`}</Text>
          <Druck style={stile.rund} onPress={() => zoomen(1.25)} disabled={b.zoom >= ZOOM_MAX} testID="editor-groesser" accessibilityLabel="Vergrößern"><Ionicons name="add" size={20} color={WEISS} /></Druck>
        </View>
      </View>
      <Wahl name="format" wert={b.format} wahl={FORMATE} onWahl={(k) => setzen({ ...b, format: k as Bild['format'] })} />
      <Wahl name="filter" wert={b.filter} wahl={FILTER.map((f) => ({ key: f.key, text: f.label }))} onWahl={(k) => setzen({ ...b, filter: k })} />
      <FilterBrenner ref={brenner} />
    </Rahmen>
  );
};

/* -------------------------------------------------------------- Video */
const VideoTeil = ({ medium, oben, unten, onAbbrechen, onFertig }: Props) => {
  const quelle = useMemo(() => quelleVon(medium), [medium]);
  const [angaben, setAngaben] = useState<VideoAngaben | null>(null);
  /** Unbekannte und beschädigte Dateien lassen sich nur ansehen. */
  const [nurAnsehen, setNurAnsehen] = useState(false);
  const [kaputt, setKaputt] = useState(false);
  const [s, setS] = useState<Schnitt>(medium.schnitt ?? { von: 0, bis: quelle.sekunden ?? 0, ohneTon: false });
  const [laeuft, setLaeuft] = useState(true);
  const [bei, setBei] = useState(0);
  const [breite, setBreite] = useState(0);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const spieler = useRef<VideoSteuerung>(null);
  const weg = useRef(false);
  const abbruch = useRef<AbortController | null>(null);

  useEffect(() => {
    weg.current = false;
    videoLesen(quelle.url).then((v) => {
      if (weg.current) return;
      setAngaben(v);
      setS((alt) => (medium.schnitt ? alt : { ...alt, von: v.marken[0], bis: v.sekunden }));
    }).catch((e) => { console.warn('[editor] Video:', e?.message ?? e); if (!weg.current) setNurAnsehen(true); });
    return () => { weg.current = true; abbruch.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quelle.url]);

  const dauer = angaben?.sekunden ?? quelle.sekunden ?? 0;
  const unveraendert = !angaben || schnittUnveraendert(s, angaben.marken, dauer);
  const bytes = angaben && dauer ? (angaben.bytes * (s.bis - s.von)) / dauer : 0;

  const stand = useRef({ s, angaben, dauer, breite });
  stand.current = { s, angaben, dauer, breite };
  const start = useRef(0);
  const stellen = (welcher: 'von' | 'bis', wunsch: number) => {
    const { s: jetzt, angaben: v, dauer: d } = stand.current;
    if (!v) return;
    setFehler(null);
    const neu = welcher === 'von' ? { ...jetzt, von: anfangRasten(v.marken, wunsch, jetzt.bis) } : { ...jetzt, bis: endeKlemmen(wunsch, jetzt.von, d) };
    stand.current.s = neu;
    setS(neu);
    const ziel = welcher === 'von' ? neu.von : Math.max(neu.von, neu.bis - 0.1);
    setBei(ziel);
    spieler.current?.springen(ziel);
  };
  const stellenRef = useRef(stellen);
  stellenRef.current = stellen;
  const griffe = useRef((['von', 'bis'] as const).map((k) => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = stand.current.s[k]; setLaeuft(false); },
    onPanResponderMove: (_e, z) => { const { breite: w, dauer: d } = stand.current; if (w) stellenRef.current(k, start.current + (z.dx / w) * d); },
  }))).current;
  /** Ein Schritt für Bedienhilfe und Tastatur: zum nächsten möglichen Anfang bzw. eine halbe Sekunde. */
  const schritt = (k: 'von' | 'bis', r: 1 | -1) => {
    if (k === 'bis') return stellen('bis', s.bis + r * 0.5);
    const m = angaben!.marken, i = m.findIndex((x) => Math.abs(x - s.von) < 0.02);
    stellen('von', m[Math.min(m.length - 1, Math.max(0, i + r))]);
  };

  const fertig = async () => {
    if (arbeitet) return;
    if (unveraendert) return onFertig({ ...medium, ...quelle, sekunden: quelle.sekunden ?? angaben?.sekunden, bytes: quelle.bytes ?? angaben?.bytes, original: undefined, schnitt: undefined });
    setArbeitet(true); setLaeuft(false); setFehler(null);
    const steuerung = new AbortController();
    abbruch.current = steuerung;
    try {
      const f = await videoSchneiden(quelle.url, s, Story.VIDEO_BYTES_HOECHSTENS, steuerung.signal);
      if (weg.current) return wegwerfen(f.uri);
      const grund = Reel.pruefen(f.sekunden) || Story.videoPruefen({ bytes: f.bytes });
      if (grund) { wegwerfen(f.uri); setFehler(grund); setArbeitet(false); return; }
      onFertig({ ...medium, url: f.uri, mime: f.mime, sekunden: f.sekunden, bytes: f.bytes, breite: angaben!.breite, hoehe: angaben!.hoehe, original: quelle, schnitt: s });
    } catch (e: any) {
      if (weg.current) return;
      if (e instanceof ZuGross) { setFehler(Story.videoPruefen({ bytes: e.bytes }) + ' Kürze es weiter.'); setArbeitet(false); return; }
      console.warn('[editor] Schnitt:', e?.message ?? e);
      setFehler('Das hat nicht geklappt. Dein Video ist unverändert, versuche es noch einmal.'); setArbeitet(false);
    }
  };

  const px = (t: number) => (dauer ? (t / dauer) * breite : 0);
  const Griff = (k: 'von' | 'bis') => (
    <View key={k} testID={`editor-${k}`} accessible accessibilityRole="adjustable" accessibilityLabel={k === 'von' ? 'Anfang' : 'Ende'}
      accessibilityValue={{ text: zeitText(s[k]) }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => schritt(k, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...(Platform.OS === 'web' ? { tabIndex: 0, onKeyDown: (e: any) => { if (/^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); schritt(k, e.key === 'ArrowRight' ? 1 : -1); } } } as any : {})}
      style={[stile.griff, { left: px(s[k]) + (k === 'von' ? 0 : GRIFF) }, Platform.OS === 'web' && ({ touchAction: 'none', cursor: 'ew-resize' } as any)]}
      {...griffe[k === 'von' ? 0 : 1].panHandlers}>
      <View style={stile.griffStrich} />
    </View>
  );

  return (
    <Rahmen titel={nurAnsehen ? 'Video ansehen' : 'Video bearbeiten'} oben={oben} unten={unten} arbeitet={arbeitet} bereit={!kaputt && (!!angaben || nurAnsehen)} fehler={kaputt ? 'Dieses Video lässt sich nicht abspielen.' : fehler} geaendert={!unveraendert}
      onAbbrechen={onAbbrechen} onFertig={() => void fertig()} onZuruecksetzen={() => { if (angaben) { setFehler(null); setS({ von: angaben.marken[0], bis: angaben.sekunden, ohneTon: false }); } }}
      buehne={
        <Druck style={stile.buehne} onPress={() => setLaeuft((v) => !v)} disabled={arbeitet} testID="editor-video" accessibilityLabel={laeuft ? 'Vorschau anhalten' : 'Vorschau abspielen'}>
          <Videoflaeche ref={spieler} id="medien-editor" quelle={spielbareAdresse(quelle.url)} laeuft={laeuft} schleife genau stumm={s.ohneTon} fuellen="contain"
            style={StyleSheet.absoluteFill as any} onFehler={() => setKaputt(true)}
            onFortschritt={(t) => {
              const { s: jetzt } = stand.current;
              setBei(t);
              if (laeuft && jetzt.bis && (t >= jetzt.bis || t < jetzt.von - 0.3)) spieler.current?.springen(jetzt.von);
            }} />
          {!laeuft && <View style={stile.spielen} pointerEvents="none"><Ionicons name="play" size={30} color={WEISS} /></View>}
        </Druck>
      }>
      {nurAnsehen ? <Text style={[stile.text, { textAlign: 'center' }]} testID="editor-nur-ansehen">Dieses Video lässt sich hier ansehen, aber nicht schneiden.</Text> : (
        <>
          <View style={stile.zeiten}>
            <Text style={stile.text} testID="editor-zeiten">{`${zeitText(s.von)} – ${zeitText(s.bis)}`}</Text>
            <Text style={stile.text} testID="editor-laenge">{`${zeitText(s.bis - s.von)} lang${bytes ? ` · etwa ${Math.max(1, Math.round(bytes / 1048576))} MB` : ''}`}</Text>
          </View>
          <View style={stile.leiste} onLayout={(e) => setBreite(Math.max(0, e.nativeEvent.layout.width - 2 * GRIFF))}>
            <View style={[stile.bahn, { left: GRIFF, width: breite }]} />
            <View style={[stile.bereich, { left: GRIFF + px(s.von), width: Math.max(0, px(s.bis) - px(s.von)) }]} />
            <View pointerEvents="none" style={[stile.zeiger, { left: GRIFF + px(Math.min(Math.max(bei, s.von), s.bis)) - 1 }]} />
            {angaben && (['von', 'bis'] as const).map(Griff)}
          </View>
          <Text style={stile.hinweis}>Der Anfang rastet an der nächsten möglichen Schnittstelle ein.</Text>
          <View style={stile.werkzeuge}>
            <Druck style={[stile.knopf, s.ohneTon && stile.wahlAn]} onPress={() => setS((v) => ({ ...v, ohneTon: !v.ohneTon }))} disabled={!angaben?.ton} testID="editor-ton"
              accessibilityLabel={!angaben?.ton ? 'Das Video hat keinen Ton' : s.ohneTon ? 'Ton wieder dazunehmen' : 'Ton entfernen'} accessibilityState={{ selected: s.ohneTon, disabled: !angaben?.ton }}>
              <Ionicons name={s.ohneTon || (angaben && !angaben.ton) ? 'volume-mute-outline' : 'volume-high-outline'} size={19} color={s.ohneTon ? '#0B0B0C' : WEISS} />
              <Text style={[stile.text, s.ohneTon && { color: '#0B0B0C', fontWeight: '700' }]}>{!angaben ? 'Ton' : !angaben.ton ? 'Kein Ton' : s.ohneTon ? 'Ton entfernt' : 'Ton entfernen'}</Text>
            </Druck>
          </View>
        </>
      )}
    </Rahmen>
  );
};

const GRIFF = 22;
const stile = StyleSheet.create({
  ebene: { ...StyleSheet.absoluteFill as any, backgroundColor: '#0B0B0C', zIndex: 40 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  kopfKnopf: { minHeight: 40, minWidth: 92, paddingHorizontal: 12, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  haupt: { backgroundColor: WEISS },
  kopfText: { ...typography.body, color: WEISS },
  titel: { ...typography.h3, color: WEISS, flexShrink: 1, textAlign: 'center' },
  buehne: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginHorizontal: spacing.md },
  spielen: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  fuss: { gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.md, width: '100%', maxWidth: 640, alignSelf: 'center' },
  reihe: { gap: 8 },
  wahl: { paddingHorizontal: 14, height: 36, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)' },
  wahlAn: { backgroundColor: WEISS },
  text: { ...typography.small, color: WEISS },
  zahl: { minWidth: 38, textAlign: 'center' },
  fehler: { ...typography.small, color: '#FFB4AB', textAlign: 'center' },
  hinweis: { ...typography.tiny, color: 'rgba(255,255,255,0.7)', textAlign: 'center' },
  werkzeuge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  gruppe: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  knopf: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)' },
  rund: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  zurueck: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 32 },
  zeiten: { flexDirection: 'row', justifyContent: 'space-between' },
  // Eingerückt: Am Bildrand wertet Android das Ziehen am Griff als Zurück-Geste.
  leiste: { height: 48, justifyContent: 'center', marginHorizontal: 32 },
  bahn: { position: 'absolute', height: 36, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.16)' },
  bereich: { position: 'absolute', height: 36, backgroundColor: 'rgba(255,255,255,0.38)' },
  zeiger: { position: 'absolute', width: 2, height: 36, backgroundColor: '#FF3B30' },
  griff: { position: 'absolute', width: GRIFF, height: 48, borderRadius: 6, backgroundColor: WEISS, alignItems: 'center', justifyContent: 'center' },
  griffStrich: { width: 3, height: 18, borderRadius: 2, backgroundColor: '#0B0B0C' },
});
