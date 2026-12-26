/*
 * Einstellungen → Bildschirmzeit (Kasten 22, neu gegliedert E16-8).
 *
 * Ein Blatt mit Unterseiten — so wie iOS-Bildschirmzeit:
 *
 *   uebersicht   Nutzung & Analyse: Heute · 7 Tage · 30 Tage, Verlauf,
 *                Bereiche, Vergleich, Sätze — nur aus gemessenen Zahlen (Q34)
 *   limits       Tageslimit gesamt + Limits je Bereich + begrenzte
 *                Überschreitung auf EINER Seite, Zeiten per Drehwalze (Q35)
 *   auszeit      Zeitfenster per Drehwalze, dieselbe Überschreitung (Q36)
 *   ruhezeiten   eine oder mehrere eigene Ruhezeiten (stumm, nicht gesperrt;
 *                aus „Mitteilungen“ hierher verlegt, Q33)
 *   pause        Pausen-Erinnerung: Vorgaben oder eigene Zeit, Pausendauer,
 *                je Messenger/Videos/Communitys (Q37)
 *   kinder       Eltern legen die Bildschirmzeit ihrer Kinder fest (Schema 52)
 *
 * Regeln gehen an bildschirmzeit_setzen(); lehnt die Datenbank ab (z. B.
 * weil die Eltern sie gesetzt haben), steht der Grund hier im Blatt. Die
 * Ruhezeiten sind eine Einstellung des eigenen Kontos (user_settings) und
 * gehören nicht zu den Eltern-Regeln.
 *
 * Gleiches Blatt auf der Website: openBildschirmzeit() in web/public/app.js,
 * gleiche Rechnung und Texte aus gemeinsam/bildschirmzeit.js und
 * gemeinsam/mitteilungseinstellungen.js.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { Schalter } from './Schalter';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Druck } from './Druck';
import { HilfeEltern } from './HilfeKarte';
import { SheetRahmen } from './SheetRahmen';
import { DauerWalze, UhrzeitWalze, WalzenKnopf, ZahlWalze } from './Drehwalze';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useBildschirmzeit } from '../contexts/BildschirmzeitContext';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { useSupabase } from '../contexts/SupabaseContext';

const Einwilligung = require('../../gemeinsam/einwilligung') as typeof import('../../gemeinsam/einwilligung');
const KartenStandort = require('../../gemeinsam/karten-standort') as typeof import('../../gemeinsam/karten-standort');
const Sichtbarkeit = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');
const Mitteilung = require('../../gemeinsam/mitteilungseinstellungen') as typeof import('../../gemeinsam/mitteilungseinstellungen');
import {
  Bildschirmzeit,
  BzBereich,
  BzPerson,
  BzStand,
  bzElternkontrolleBeenden,
  bzMeldung,
  bzKindStandLaden,
  bzVerlaufLaden,
} from '../lib/bildschirmzeit';

/** 'gesamt'/'bereiche' sind ältere Einstiege (Prüfläufe) und führen auf „Limits“. */
export type BzAnsicht = 'uebersicht' | 'limits' | 'gesamt' | 'bereiche' | 'auszeit' | 'ruhezeiten' | 'pause' | 'kinder';
type Seite = Exclude<BzAnsicht, 'gesamt' | 'bereiche'> | 'menue' | `bereich:${BzBereich}` | `ruhezeit:${number | 'neu'}`;
type Regeln = ReturnType<typeof Bildschirmzeit.normalisieren>;

export const BZ_TITEL: Record<string, string> = {
  uebersicht: 'Nutzung & Analyse',
  limits: 'Limits',
  auszeit: 'Auszeit',
  ruhezeiten: 'Ruhezeiten',
  pause: 'Pausen-Erinnerung',
  kinder: 'Bildschirmzeit meiner Kinder',
  menue: 'Bildschirmzeit',
};

const PAUSE_VORGABEN = [15, 20, 30, 45, 60, 90];
const PAUSE_DAUER_VORGABEN = [5, 10, 15, 30];

interface Props {
  ansicht: BzAnsicht;
  onClose: () => void;
}

export const BildschirmzeitSheet = ({ ansicht, onClose }: Props) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const bz = useBildschirmzeit();
  const einst = useEinstellungen();
  const start: Seite = ansicht === 'gesamt' || ansicht === 'bereiche' ? 'limits' : ansicht;
  const [stapel, setStapel] = useState<Seite[]>([start]);
  const [kind, setKind] = useState<BzPerson | null>(null);
  const [kindStand, setKindStand] = useState<BzStand | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState<string | null>(null);
  // Kasten RS 5 (Schema 106): Zustimmung zurücknehmen — Stand je Kind und Rückfrage.
  const [einw, setEinw] = useState<import('../../gemeinsam/einwilligung').Kind[] | null>(null);
  const [widerrufFrage, setWiderrufFrage] = useState(false);
  const widerrufLaeuft = useRef(false);
  // Analyse
  const [zeitraum, setZeitraum] = useState<'heute' | 'woche' | 'monat'>('woche');
  const [verlaufRoh, setVerlauf] = useState<{ fuer: string | null; tag: string; zeilen: { tag: string; bereich: string; sekunden: number }[] } | null>(null);
  // Nur der Verlauf des gerade gezeigten Kontos zählt — schon beim ersten Zeichnen (R2/1).
  const verlauf = verlaufRoh && verlaufRoh.fuer === (kind?.id ?? null) ? verlaufRoh : null;
  const [verlaufFehler, setVerlaufFehler] = useState(false);
  // Entwürfe der Drehwalzen (gespeichert erst mit „Speichern“)
  const [entwurf, setEntwurf] = useState<Record<string, number | string | null>>({});
  const [offenesFeld, setOffenesFeld] = useState<string | null>(null);
  const [ruheEntwurf, setRuheEntwurf] = useState<{ von: string; bis: string; tage: number[] } | null>(null);

  const seite = stapel[stapel.length - 1];
  const stand = kind ? kindStand : bz.stand;
  const regeln = Bildschirmzeit.normalisieren(stand?.regeln);
  const nutzung = kind ? kindStand?.nutzung ?? {} : bz.nutzungJetzt();
  const ruhezeiten = Mitteilung.ruhezeitenLesen(einst.einstellungen?.[Mitteilung.RUHE_SCHLUESSEL]);

  const kindId = kind?.id;
  const kindRef = useRef<string | null>(null);
  kindRef.current = kindId ?? null;
  const kindStandRef = useRef(kindStand);
  kindStandRef.current = kindStand;
  const kindAbruf = useRef({ nummer: 0, geladenUm: null as number | null });
  const kindLaden = useCallback(async () => {
    if (!supabase || !kindId || kindRef.current !== kindId) return;
    const nummer = ++kindAbruf.current.nummer;
    kindAbruf.current.geladenUm = Date.now();
    const st = await bzKindStandLaden(supabase, kindId).catch(() => null);
    // Bei einem Aussetzer bleibt der letzte bestätigte Stand: Er ist die Grundlage fürs Speichern.
    if (kindAbruf.current.nummer !== nummer || kindRef.current !== kindId) return;
    if (st === 'verboten') {
      setKind(null);
      setKindStand(null);
      setVerlauf(null);
      setOffenesFeld(null);
      setEntwurf({});
      setErfolg(null);
      setStapel((alt) => (alt.includes('menue') ? alt.slice(0, alt.indexOf('menue')) : alt));
      setMeldung('Du hast keinen Zugriff mehr auf die Bildschirmzeit dieses Kindes.');
    } else if (st) setKindStand(st);
  }, [supabase, kindId]);

  useEffect(() => {
    if (!kindId) return;
    void kindLaden();
    const nachladen = () => {
      if (AppState.currentState === 'active' &&
          Bildschirmzeit.standFaellig(kindAbruf.current.geladenUm, Date.now(), 'takt')) {
        void kindLaden();
      }
    };
    const uhr = setInterval(nachladen, Bildschirmzeit.TAKT_SEKUNDEN * 1000);
    const vordergrund = AppState.addEventListener('change', (zustand) => {
      if (zustand === 'active') nachladen();
    });
    return () => {
      clearInterval(uhr);
      vordergrund.remove();
      kindAbruf.current.nummer++;
    };
  }, [kindId, kindLaden]);

  useEffect(() => {
    setWiderrufFrage(false);
    if (!supabase || !kind) return;
    void Einwilligung.kinder(supabase).then((r) => setEinw(r.ok ? r.liste : null));
  }, [supabase, kind]);

  // Verlauf für die Analyse — beim Öffnen der Seite frisch, je Konto/Kind.
  useEffect(() => {
    if (seite !== 'uebersicht' || !supabase) return;
    let gilt = true;
    setVerlauf(null); // nie den Verlauf eines anderen Kontos unter neuem Namen (R1/8)
    setVerlaufFehler(false);
    void bzVerlaufLaden(supabase, kind?.id ?? null).then((v) => {
      if (!gilt) return;
      setVerlauf(v ? { ...v, fuer: kind?.id ?? null } : null);
      setVerlaufFehler(!v);
    });
    return () => {
      gilt = false;
    };
  }, [seite, supabase, kind?.id]);

  const widerrufen = async () => {
    if (!supabase || !kind || widerrufLaeuft.current) return;
    widerrufLaeuft.current = true;
    const r = await Einwilligung.widerrufen(supabase, kind.id);
    widerrufLaeuft.current = false;
    setWiderrufFrage(false);
    setMeldung(r.text);
    const neu = await Einwilligung.kinder(supabase);
    setEinw(neu.ok ? neu.liste : null);
  };

  const zu = (s: Seite) => {
    setMeldung(null);
    setErfolg(null);
    setOffenesFeld(null);
    setEntwurf({});
    setStapel((alt) => [...alt, s]);
  };
  const zurueck = () => {
    setMeldung(null);
    setErfolg(null);
    setOffenesFeld(null);
    setEntwurf({});
    if (stapel.length <= 1) return onClose();
    const neu = stapel.slice(0, -1);
    // Zurück aus dem Kind-Menü: wieder die eigenen Regeln.
    if (seite === 'menue') {
      setKind(null);
      setKindStand(null);
    }
    setStapel(neu);
  };

  /*
   * Änderungen laufen nacheinander und bauen auf dem zuletzt gespeicherten
   * Stand auf (regelnRef) — sonst überschreibt ein schnell getippter zweiter
   * Schalter den ersten mit alten Regeln. Gleich in web/public/app.js.
   */
  const regelnRef = useRef(regeln);
  regelnRef.current = regeln;
  const kette = useRef<Promise<unknown>>(Promise.resolve());
  // Das offene Feld samt Entwurf: Eine Speicherantwort räumt nur auf, was zu ihr gehört.
  const eingabeRef = useRef({ feld: offenesFeld, entwurf });
  eingabeRef.current = { feld: offenesFeld, entwurf };
  // Das Zielkonto gilt ab dem Tippen; wechselt es inzwischen, wird verworfen (R1/3).
  const aendern = (f: (r: Regeln) => void, danach?: string): Promise<boolean> => {
    const fuer = kind?.id ?? null;
    const eingabe = eingabeRef.current;
    const lauf = kette.current
      .then(() => (kindRef.current === fuer ? aendernJetzt(f, danach, fuer, eingabe) : false))
      .catch(() => false);
    kette.current = lauf;
    return lauf;
  };

  /** Eine Änderung speichern, mit Grund im Blatt bei Ablehnung. */
  const aendernJetzt = async (
    f: (r: Regeln) => void,
    danach: string | undefined,
    fuer: string | null,
    eingabe: { feld: string | null; entwurf: typeof entwurf },
  ) => {
    // Ohne geladenen Stand würde der Regelsatz des Kindes aus Vorgaben neu gebaut.
    if (fuer && !kindStandRef.current) {
      setMeldung('Der Stand deines Kindes ist noch nicht geladen. Versuch es gleich noch einmal.');
      return false;
    }
    const neu = JSON.parse(JSON.stringify(regelnRef.current)) as Regeln;
    f(neu);
    const fehler = Bildschirmzeit.pruefen(Bildschirmzeit.normalisieren(neu));
    if (fehler) {
      setMeldung(fehler);
      return false;
    }
    const a = await bz.speichern(neu, fuer);
    if (kindRef.current !== fuer) return false;
    if (!a.ok) {
      setMeldung(bzMeldung(a));
      setErfolg(null);
      return false;
    }
    regelnRef.current = Bildschirmzeit.normalisieren(neu);
    setMeldung(null);
    setErfolg(danach ?? null);
    if (eingabeRef.current.feld === eingabe.feld && eingabeRef.current.entwurf === eingabe.entwurf) {
      setOffenesFeld(null);
      setEntwurf({});
    }
    if (fuer) {
      // Sofort übernehmen; ein älterer Abruf zählt nicht mehr, das Nachladen bestätigt nur.
      kindAbruf.current.nummer++;
      setKindStand((alt) => (alt ? { ...alt, regeln: regelnRef.current } : alt));
      await kindLaden();
    }
    return true;
  };

  const ruhezeitenSpeichern = async (liste: { von: string; bis: string; tage: number[] }[], danach: string) => {
    let text: string;
    try {
      text = Mitteilung.ruhezeitenSchreiben(liste);
    } catch (e) {
      setMeldung((e as Error).message);
      return false;
    }
    const ok = await einst.setzen(Mitteilung.RUHE_SCHLUESSEL, text);
    if (!ok) {
      setMeldung('Die Ruhezeiten konnten nicht gespeichert werden.');
      return false;
    }
    setMeldung(null);
    setErfolg(danach);
    return true;
  };

  const zeile = (text: string, neben: string, onPress?: () => void, haken?: boolean, key?: string, kennung?: string) => (
    <Druck key={key ?? text} style={styles.zeile} onPress={onPress} disabled={!onPress} testID={kennung}>
      <Text style={styles.zeileText} numberOfLines={1}>{text}</Text>
      {!!neben && <Text style={styles.neben}>{neben}</Text>}
      {haken ? <Ionicons name="checkmark" size={20} color={colors.brand} /> : null}
      {onPress && haken === undefined ? <Ionicons name="chevron-forward" size={18} color={colors.text3} /> : null}
    </Druck>
  );
  const kopf = (text: string) => <Text style={styles.kopf}>{text}</Text>;
  const hinweis = (text: string) => <Text style={styles.hinweis}>{text}</Text>;
  const schalterZeile = (text: string, wert: boolean, onWert: (an: boolean) => void, kennung?: string) => (
    <View style={styles.zeile}>
      <Text style={styles.zeileText}>{text}</Text>
      <Schalter value={wert} onValueChange={onWert} accessibilityLabel={text} testID={kennung} />
    </View>
  );

  /**
   * Eine Zeile mit Wert; Antippen klappt die Drehwalze darunter auf,
   * „Speichern“ schreibt. `feld` ist der Entwurfsschlüssel.
   */
  const walzenZeile = (
    feld: string,
    titel: string,
    aktuell: number,
    wertText: string,
    speichern: (m: number) => Promise<unknown>,
    walze: { min?: number; max?: number; art?: 'dauer' | 'anzahl' | 'minuten'; einheit?: string } = {},
  ) => {
    const offen = offenesFeld === feld;
    const e = (entwurf[feld] as number | undefined) ?? aktuell;
    return (
      <View key={feld}>
        <Druck
          style={styles.zeile}
          onPress={() => {
            setOffenesFeld(offen ? null : feld);
            setEntwurf({});
          }}
          accessibilityState={{ expanded: offen }}
          testID={`bz-feld-${feld}`}
        >
          <Text style={styles.zeileText}>{titel}</Text>
          <Text style={[styles.neben, offen && { color: colors.brand }]}>{wertText}</Text>
          <Ionicons name={offen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text3} />
        </Druck>
        {offen && (
          <View style={styles.walzenBox}>
            {walze.art === 'anzahl' || walze.art === 'minuten' ? (
              <ZahlWalze
                wert={e}
                von={walze.min ?? 1}
                bis={walze.max ?? 5}
                einheit={walze.einheit ?? ''}
                label={titel}
                onChange={(n) => setEntwurf((x) => ({ ...x, [feld]: n }))}
                kennung={`bz-walze-${feld}`}
              />
            ) : (
              <DauerWalze
                minuten={e}
                min={walze.min ?? 1}
                max={walze.max ?? 1440}
                onChange={(n) => setEntwurf((x) => ({ ...x, [feld]: n }))}
                kennung={`bz-walze-${feld}`}
              />
            )}
            <WalzenKnopf aktiv={e !== aktuell} onPress={() => void speichern(e)} kennung={`bz-speichern-${feld}`} />
          </View>
        )}
      </View>
    );
  };

  /** Uhrzeit-Zeile mit aufklappbarer Walze (Auszeit). */
  const uhrzeitZeile = (feld: string, titel: string, aktuell: string, speichern: (t: string) => Promise<unknown>) => {
    const offen = offenesFeld === feld;
    const e = (entwurf[feld] as string | undefined) ?? aktuell;
    return (
      <View key={feld}>
        <Druck
          style={styles.zeile}
          onPress={() => {
            setOffenesFeld(offen ? null : feld);
            setEntwurf({});
          }}
          accessibilityState={{ expanded: offen }}
          testID={`bz-feld-${feld}`}
        >
          <Text style={styles.zeileText}>{titel}</Text>
          <Text style={[styles.neben, offen && { color: colors.brand }]}>{aktuell}</Text>
          <Ionicons name={offen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text3} />
        </Druck>
        {offen && (
          <View style={styles.walzenBox}>
            <UhrzeitWalze wert={e} onChange={(t) => setEntwurf((x) => ({ ...x, [feld]: t }))} kennung={`bz-walze-${feld}`} />
            <WalzenKnopf aktiv={e !== aktuell} onPress={() => void speichern(e)} kennung={`bz-speichern-${feld}`} />
          </View>
        )}
      </View>
    );
  };

  /** Begrenzte Überschreitung — eine Einstellung, auf Limits UND Auszeit gezeigt (Q35/Q36). */
  const ueberziehenBlock = () => {
    const u = regeln.ueberziehen;
    return (
      <>
        {kopf('Begrenzte Überschreitung')}
        {schalterZeile(
          'Selbst kurz verlängern',
          u.an,
          (an) =>
            void aendern((r) => {
              r.ueberziehen = an ? { ...Bildschirmzeit.UEBERZIEHEN_VORSCHLAG, anzahl: u.anzahl, minuten: u.minuten } : { ...r.ueberziehen, an: false };
            }, an ? `Eingeschaltet: ${u.anzahl} × ${u.minuten} Min.` : 'Ausgeschaltet'),
          'bz-ueberziehen',
        )}
        {hinweis(Bildschirmzeit.TEXTE.ueberziehenErklaerung)}
        {u.an && (
          <>
            {walzenZeile('ueb-anzahl', 'Wie oft', u.anzahl, `${u.anzahl} ×`, (n) =>
              aendern((r) => {
                r.ueberziehen = { ...r.ueberziehen, an: true, anzahl: n };
              }, `Gespeichert: ${n} × ${u.minuten} Min.`), { art: 'anzahl', min: 1, max: Bildschirmzeit.UEBERZIEHEN_ANZAHL_MAX, einheit: '×' })}
            {walzenZeile('ueb-minuten', 'Wie lange je Mal', u.minuten, Bildschirmzeit.minutenText(u.minuten), (n) =>
              aendern((r) => {
                r.ueberziehen = { ...r.ueberziehen, an: true, minuten: n };
              }, `Gespeichert: ${u.anzahl} × ${n} Min.`), { art: 'minuten', min: 1, max: Bildschirmzeit.UEBERZIEHEN_MINUTEN_MAX, einheit: 'Min.' })}
            {hinweis(Bildschirmzeit.TEXTE.ueberziehenHeisst(u.anzahl, u.minuten))}
          </>
        )}
      </>
    );
  };

  const analyseSeite = (aktuellerStand: BzStand) => {
    // Ohne Verlauf liegen nur 7 Tage vor — dann nie über 30 Tage rechnen (R1/7).
    const tage = Math.min(Bildschirmzeit.ZEITRAEUME.find((z) => z.key === zeitraum)!.tage, verlauf ? 30 : 7);
    if (!verlauf && !verlaufFehler) return hinweis('Wird geladen …');
    const zeilen = verlauf ? Bildschirmzeit.verlaufMitWoche(verlauf.zeilen, aktuellerStand.woche) : aktuellerStand.woche;
    const heute = kind ? aktuellerStand.tag : verlauf?.tag ?? aktuellerStand.tag;
    const a = Bildschirmzeit.analyse({ zeilen, heute, tage, regeln, heuteNutzung: nutzung });
    const limit = Bildschirmzeit.heutigesLimit(regeln.gesamt, false);
    const balken = tage === 1
      ? a.bereiche.map((b) => ({ key: b.key, unten: b.label.split(' ')[0], wert: b.sekunden }))
      : a.verlauf.map((t) => ({ key: t.tag, unten: tage <= 7 ? t.wochentag : t.tag.slice(8, 10), wert: t.gesamt, wochenende: t.wochenende }));
    const max = Math.max(60, ...balken.map((b) => b.wert), limit && tage > 1 ? limit * 60 : 0);
    const kachel = (titel: string, wert: string, unter?: string, farbe?: string) => (
      <View style={styles.kachel} accessible accessibilityLabel={`${titel}: ${wert}${unter ? `, ${unter}` : ''}`}>
        <Text style={styles.kachelTitel}>{titel}</Text>
        <Text style={styles.kachelWert}>{wert}</Text>
        {!!unter && <Text style={[styles.kachelUnter, farbe ? { color: farbe } : null]}>{unter}</Text>}
      </View>
    );
    const ver = a.veraenderung;
    return (
      <>
        <View style={styles.segment} accessibilityRole="tablist">
          {Bildschirmzeit.ZEITRAEUME.map((z) => (
            <Druck
              key={z.key}
              style={[styles.segmentTeil, zeitraum === z.key && styles.segmentAn]}
              onPress={() => setZeitraum(z.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: zeitraum === z.key }}
              testID={`bz-zeitraum-${z.key}`}
            >
              <Text style={[styles.segmentText, zeitraum === z.key && styles.segmentTextAn]}>{z.label}</Text>
            </Druck>
          ))}
        </View>
        {verlaufFehler && hinweis('Ältere Tage konnten nicht geladen werden — gezeigt werden höchstens die letzten 7 Tage.')}
        <View style={styles.kacheln}>
          {kachel(tage === 1 ? 'Heute' : 'Gesamt', Bildschirmzeit.dauerText(a.gesamt))}
          {tage > 1 && kachel('Ø pro Tag', Bildschirmzeit.dauerText(a.schnitt))}
          {kachel(
            tage === 1 ? 'Gestern' : 'Zeitraum davor',
            ver == null ? '—' : Bildschirmzeit.dauerText(tage === 1 ? a.vorherGesamt : a.vorherSchnitt) + (tage === 1 ? '' : ' Ø'),
            ver == null ? 'kein Vergleich' : ver === 0 ? 'gleich' : `${ver > 0 ? '+' : '−'}${Math.abs(ver)} %`,
            ver == null || ver === 0 ? undefined : ver < 0 ? colors.success : colors.danger,
          )}
        </View>
        {kopf(tage === 1 ? 'Heute nach Bereich' : 'Verlauf')}
        {balken.length ? (
          <View style={styles.balken} accessibilityLabel={tage === 1 ? 'Nutzung heute je Bereich' : `Nutzung der letzten ${tage} Tage`}>
            {limit && tage > 1 ? (
              <View pointerEvents="none" style={[styles.limitLinie, { bottom: 18 + (limit * 60 / max) * 102 }]}>
                <Text style={styles.limitText}>{`Limit ${Bildschirmzeit.minutenText(limit)}`}</Text>
              </View>
            ) : null}
            {balken.map((b) => (
              <View key={b.key} style={styles.balkenSpalte}>
                <View style={styles.balkenRahmen}>
                  <View style={[styles.balkenFuell, 'wochenende' in b && b.wochenende ? { opacity: 0.6 } : null, { height: `${Math.round((b.wert / max) * 100)}%` }]} />
                </View>
                {(tage <= 7 || Number(b.unten) % 5 === 0) && <Text style={styles.balkenTag} numberOfLines={1}>{b.unten}</Text>}
              </View>
            ))}
          </View>
        ) : (
          hinweis('Heute wurde noch nichts gemessen.')
        )}
        {kopf('Was auffällt')}
        {a.saetze.map((s) => (
          <View key={s} style={styles.satz}>
            <Ionicons name="sparkles-outline" size={16} color={colors.brand} />
            <Text style={styles.satzText}>{s}</Text>
          </View>
        ))}
        {a.bereiche.length > 0 && kopf('Bereiche')}
        {a.bereiche.map((b) => (
          <View key={b.key} style={styles.bereich} accessible accessibilityLabel={`${b.label}: ${Bildschirmzeit.dauerText(b.sekunden)}, ${b.anteil} Prozent`}>
            <View style={styles.bereichKopf}>
              <Text style={styles.zeileText} numberOfLines={1}>{b.label}</Text>
              <Text style={styles.neben}>{Bildschirmzeit.dauerText(b.sekunden)}</Text>
            </View>
            <View style={styles.anteilRahmen}>
              <View style={[styles.anteilFuell, { width: `${Math.max(2, b.anteil)}%` }]} />
            </View>
            <Text style={styles.klein}>
              {`${b.anteil} %`}
              {tage > 1 ? ` · Ø ${Bildschirmzeit.dauerText(b.schnitt)} pro Tag` : ''}
              {b.veraenderung != null ? ` · ${b.veraenderung > 0 ? '+' : b.veraenderung < 0 ? '−' : '±'}${Math.abs(b.veraenderung)} % zum Zeitraum davor` : ''}
            </Text>
          </View>
        ))}
        {tage > 1 && a.tageMitDaten > 0 && (
          <>
            {kopf('Muster')}
            {a.werktagSchnitt != null && zeile('Ø werktags', Bildschirmzeit.dauerText(a.werktagSchnitt))}
            {a.wochenendeSchnitt != null && zeile('Ø am Wochenende', Bildschirmzeit.dauerText(a.wochenendeSchnitt))}
            {a.spitze && zeile(`Längster Tag: ${a.spitze.wochentag}, ${a.spitze.tag.slice(8, 10)}.${a.spitze.tag.slice(5, 7)}.`, Bildschirmzeit.dauerText(a.spitze.gesamt))}
            {a.imLimit && zeile('Jetziges Limit nicht überschritten', `${a.imLimit.gehalten} von ${a.imLimit.von} Tagen`)}
            {zeile('Tage mit Nutzung', `${a.tageMitDaten} von ${tage}`)}
          </>
        )}
        {hinweis('Gezählt wird nur, solange ein Bereich offen und im Vordergrund ist — App und Website zusammen. Vergleiche erscheinen erst, wenn es genug gemessene Tage gibt.')}
      </>
    );
  };

  const limitsSeite = () => {
    const w = regeln.gesamt.werktag;
    const we = regeln.gesamt.wochenende;
    return (
      <>
        {hinweis('Lege fest, wie lange du All Media am Tag nutzen willst — gesamt und je Bereich. Ist ein Limit erreicht, schließt der Bereich bis morgen.')}
        {kopf('Tageslimit gesamt')}
        {schalterZeile('Tageslimit', w != null, (an) =>
          void aendern((r) => {
            r.gesamt = an ? { werktag: 120, wochenende: null } : { werktag: null, wochenende: null };
          }, an ? 'Tageslimit 2 Std. eingeschaltet' : 'Tageslimit ausgeschaltet'), 'bz-tageslimit')}
        {w != null && walzenZeile('gw', 'Werktags (Mo–Fr)', w, Bildschirmzeit.minutenText(w), (m) =>
          aendern((r) => {
            r.gesamt.werktag = m;
          }, `Werktags: ${Bildschirmzeit.minutenText(m)}`))}
        {w != null && walzenZeile('gwe', 'Am Wochenende (Sa, So)', we ?? w, we == null ? 'Wie werktags' : Bildschirmzeit.minutenText(we), (m) =>
          aendern((r) => {
            r.gesamt.wochenende = m === r.gesamt.werktag ? null : m;
          }, `Wochenende: ${Bildschirmzeit.minutenText(m)}`))}
        {w != null && hinweis('Ist es erreicht, bleiben nur Bereiche mit „Immer erlaubt“ offen. Sie zählen nicht mit.')}
        {kopf('Limits je Bereich')}
        {Bildschirmzeit.BEREICHE.map((b) =>
          zeile(b.label, Bildschirmzeit.bereichWertText(regeln, b.key), () => zu(`bereich:${b.key}`), undefined, b.key, `bz-bereich-${b.key}`)
        )}
        {ueberziehenBlock()}
      </>
    );
  };

  const bereichSeite = (key: BzBereich) => {
    const b = Bildschirmzeit.BEREICHE.find((x) => x.key === key)!;
    const modus = Bildschirmzeit.modusVon(regeln, key);
    const e = regeln.bereiche[key];
    return (
      <>
        {hinweis(b.hinweis)}
        {Bildschirmzeit.MODI.map((m) => (
          <Druck
            key={m.key}
            style={styles.modus}
            onPress={() =>
              void aendern((r) => {
                if (m.key === 'standard') delete r.bereiche[key];
                else if (m.key === 'limit') r.bereiche[key] = { modus: 'limit', werktag: e?.werktag ?? 30, wochenende: e?.wochenende ?? null };
                else r.bereiche[key] = { modus: m.key };
              }, `${b.label}: ${m.label}`)
            }
            accessibilityRole="radio"
            accessibilityState={{ selected: modus === m.key }}
            testID={`bz-modus-${m.key}`}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.zeileText}>{m.label}</Text>
              <Text style={styles.klein}>{m.hinweis}</Text>
            </View>
            {modus === m.key && <Ionicons name="checkmark" size={20} color={colors.brand} />}
          </Druck>
        ))}
        {modus === 'limit' && e?.werktag != null && (
          <>
            {kopf('Limit')}
            {walzenZeile('bw', 'Werktags (Mo–Fr)', e.werktag, Bildschirmzeit.minutenText(e.werktag), (m) =>
              aendern((r) => {
                r.bereiche[key] = { ...r.bereiche[key]!, modus: 'limit', werktag: m };
              }, `Werktags: ${Bildschirmzeit.minutenText(m)}`))}
            {walzenZeile('bwe', 'Am Wochenende (Sa, So)', e.wochenende ?? e.werktag, e.wochenende == null ? 'Wie werktags' : Bildschirmzeit.minutenText(e.wochenende), (m) =>
              aendern((r) => {
                const x = r.bereiche[key]!;
                r.bereiche[key] = { ...x, modus: 'limit', wochenende: m === x.werktag ? null : m };
              }, `Wochenende: ${Bildschirmzeit.minutenText(m)}`))}
          </>
        )}
      </>
    );
  };

  const auszeitSeite = () => {
    const a = regeln.auszeit;
    return (
      <>
        {schalterZeile('Auszeit', a.an, (an) =>
          void aendern((r) => {
            r.auszeit.an = an;
          }, an ? `Auszeit ${a.von}–${a.bis} eingeschaltet` : 'Auszeit ausgeschaltet'), 'bz-auszeit')}
        {hinweis(Bildschirmzeit.TEXTE.auszeitErklaerung)}
        {kopf('Zeitraum')}
        {uhrzeitZeile('av', 'Beginn', a.von, (t) =>
          aendern((r) => {
            r.auszeit.von = t;
          }, `Beginn ${t}`))}
        {uhrzeitZeile('ab', 'Ende', a.bis, (t) =>
          aendern((r) => {
            r.auszeit.bis = t;
          }, `Ende ${t}`))}
        {Bildschirmzeit.minuteAus(a.von)! > Bildschirmzeit.minuteAus(a.bis)! && hinweis(`Geht über Mitternacht: von ${a.von} bis ${a.bis} am nächsten Morgen.`)}
        {ueberziehenBlock()}
      </>
    );
  };

  const ruhezeitenSeite = () => (
    <>
      <View style={styles.info}>
        <Ionicons name="information-circle-outline" size={18} color={colors.brand} />
        <Text style={styles.infoText}>{Mitteilung.RUHE_INFO}</Text>
      </View>
      {Mitteilung.ruhezeitAktiv(ruhezeiten, new Date()) && (
        <Text style={styles.aktiv} testID="bz-ruhe-aktiv">Gerade ist Ruhezeit — Töne und Vibration sind still.</Text>
      )}
      {ruhezeiten.length ? (
        ruhezeiten.map((r, i) =>
          zeile(`${r.von}–${r.bis}`, Mitteilung.tageText(r.tage), () => {
            setRuheEntwurf({ ...r, tage: [...r.tage] });
            zu(`ruhezeit:${i}`);
          }, undefined, `${i}`, `bz-ruhezeit-${i}`)
        )
      ) : (
        hinweis('Noch keine Ruhezeit. Lege eine oder mehrere fest — zum Beispiel nachts und während der Arbeit.')
      )}
      {ruhezeiten.length < Mitteilung.RUHE_MAX && (
        <Druck
          style={styles.hinzu}
          onPress={() => {
            setRuheEntwurf({ von: '22:00', bis: '07:00', tage: [...Mitteilung.ALLE_TAGE] });
            zu('ruhezeit:neu');
          }}
          testID="bz-ruhezeit-neu"
        >
          <Ionicons name="add-circle-outline" size={20} color={colors.brand} />
          <Text style={styles.hinzuText}>Ruhezeit hinzufügen</Text>
        </Druck>
      )}
    </>
  );

  const ruhezeitSeite = (nr: number | 'neu') => {
    const e = ruheEntwurf;
    if (!e) return null;
    const fehler = Mitteilung.ruhezeitPruefen(e);
    return (
      <>
        {kopf('Beginn')}
        <UhrzeitWalze wert={e.von} onChange={(t) => setRuheEntwurf({ ...e, von: t })} kennung="bz-ruhe-von" />
        {kopf('Ende')}
        <UhrzeitWalze wert={e.bis} onChange={(t) => setRuheEntwurf({ ...e, bis: t })} kennung="bz-ruhe-bis" />
        {kopf('An diesen Tagen')}
        <View style={styles.tage}>
          {Mitteilung.ALLE_TAGE.map((t) => {
            const an = e.tage.includes(t);
            return (
              <Druck
                key={t}
                style={[styles.tag, an && styles.tagAn]}
                onPress={() => setRuheEntwurf({ ...e, tage: an ? e.tage.filter((x) => x !== t) : [...e.tage, t].sort() })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: an }}
                accessibilityLabel={Mitteilung.TAG_NAMEN[t - 1]}
                testID={`bz-ruhe-tag-${t}`}
              >
                <Text style={[styles.tagText, an && styles.tagTextAn]}>{Mitteilung.TAG_NAMEN[t - 1]}</Text>
              </Druck>
            );
          })}
        </View>
        {hinweis(fehler ?? `${Mitteilung.ruhezeitText(e)}${Bildschirmzeit.minuteAus(e.von)! > Bildschirmzeit.minuteAus(e.bis)! ? ' (über Mitternacht)' : ''}`)}
        <WalzenKnopf
          aktiv={!fehler}
          kennung="bz-ruhe-speichern"
          onPress={async () => {
            const liste = [...ruhezeiten];
            if (nr === 'neu') liste.push(e);
            else liste[nr] = e;
            if (await ruhezeitenSpeichern(liste, 'Ruhezeit gespeichert')) zurueck();
          }}
        />
        {nr !== 'neu' && (
          <Druck
            style={styles.gefahr}
            onPress={async () => {
              if (await ruhezeitenSpeichern(ruhezeiten.filter((_, i) => i !== nr), 'Ruhezeit gelöscht')) zurueck();
            }}
            testID="bz-ruhe-loeschen"
          >
            <Text style={styles.gefahrText}>Ruhezeit löschen</Text>
          </Druck>
        )}
      </>
    );
  };

  const pauseSeite = () => {
    const eigen = regeln.pause > 0 && !PAUSE_VORGABEN.includes(regeln.pause);
    const dauerEigen = !PAUSE_DAUER_VORGABEN.includes(regeln.pauseDauer);
    return (
      <>
        {schalterZeile('Pausen-Erinnerung', regeln.pause > 0, (an) =>
          void aendern((r) => {
            r.pause = an ? 45 : 0;
          }, an ? 'Erinnerung alle 45 Min. eingeschaltet' : 'Pausen-Erinnerung ausgeschaltet'), 'bz-pause')}
        {hinweis(Bildschirmzeit.TEXTE.pauseErklaerung(regeln.pauseDauer))}
        {regeln.pause > 0 && (
          <>
            {kopf('Erinnern nach')}
            {PAUSE_VORGABEN.map((p) =>
              zeile(Bildschirmzeit.minutenText(p), '', () => void aendern((r) => {
                r.pause = p;
              }, `Erinnerung nach ${Bildschirmzeit.minutenText(p)}`), regeln.pause === p, String(p), `bz-pause-${p}`)
            )}
            {walzenZeile('pause', 'Eigene Zeit auswählen', regeln.pause, eigen ? Bildschirmzeit.minutenText(regeln.pause) : '', (m) =>
              aendern((r) => {
                r.pause = m;
              }, `Erinnerung nach ${Bildschirmzeit.minutenText(m)}`), { min: 1, max: 240 })}
            {kopf('Pause dauert')}
            {PAUSE_DAUER_VORGABEN.map((p) =>
              zeile(Bildschirmzeit.minutenText(p), '', () => void aendern((r) => {
                r.pauseDauer = p;
              }, `Pause: ${Bildschirmzeit.minutenText(p)}`), regeln.pauseDauer === p, `d${p}`, `bz-pausedauer-${p}`)
            )}
            {walzenZeile('pausedauer', 'Eigene Zeit auswählen', regeln.pauseDauer, dauerEigen ? Bildschirmzeit.minutenText(regeln.pauseDauer) : '', (m) =>
              aendern((r) => {
                r.pauseDauer = m;
              }, `Pause: ${Bildschirmzeit.minutenText(m)}`), { min: 1, max: Bildschirmzeit.PAUSE_DAUER_MAX })}
            {kopf('Erinnern in')}
            {Bildschirmzeit.PAUSE_GRUPPEN.map((g) => {
              const an = regeln.pauseBereiche.includes(g.key);
              return (
                <View key={g.key}>
                  {schalterZeile(g.label, an, (neu) =>
                    void aendern((r) => {
                      r.pauseBereiche = neu ? [...r.pauseBereiche, g.key] : r.pauseBereiche.filter((x) => x !== g.key);
                    }, `${g.label}: ${neu ? 'an' : 'aus'}`), `bz-pausebereich-${g.key}`)}
                </View>
              );
            })}
            {hinweis('Zeit in einem Bereich ohne Erinnerung zählt nicht mit — sie gilt als Pause.')}
          </>
        )}
      </>
    );
  };

  const inhalt = () => {
    if (!stand) return hinweis('Wird geladen …');

    if (seite === 'menue') {
      return (
        <>
          {(['uebersicht', 'limits', 'auszeit', 'pause'] as const).map((p) =>
            zeile(BZ_TITEL[p], Bildschirmzeit.wertText(p, regeln, nutzung), () => zu(p))
          )}
          {hinweis('Ruhezeiten legt jedes Konto selbst fest — sie schalten nur Töne stumm.')}
          <Druck
            style={styles.gefahr}
            onPress={async () => {
              if (!supabase || !kind) return;
              const a = await bzElternkontrolleBeenden(supabase, kind.id);
              if (!a.ok) return setMeldung(bzMeldung(a));
              setMeldung(`${kind.name} kann die Bildschirmzeit jetzt selbst ändern.`);
              await kindLaden();
            }}
          >
            <Text style={styles.gefahrText}>Elternkontrolle beenden</Text>
          </Druck>
          {(() => {
            // Nur wenn Schema 106 da ist und es etwas zu widerrufen gibt — sonst kein Knopf ohne Wirkung.
            const e = einw?.find((e) => e.id === kind?.id);
            if (!e) return null;
            return (
              <>
                {/* Messenger-Feedback (Dezember 2026) Kasten 12, F1: Eltern sehen die Einstellung, nie den Ort. */}
                {!!e.standort && (
                  <>
                    {kopf('Standort auf der Friend-Map')}
                    <Text style={styles.hinweis} testID="bz-kind-standort">
                      {KartenStandort.elternText(e.standort, Sichtbarkeit.stufeName(e.standort.stufe))}
                    </Text>
                    {hinweis('Den Ort selbst siehst du nicht. Unter 18 geht das Teilen höchstens 24 Stunden am Stück.')}
                  </>
                )}
                {kopf('Zustimmung')}
                {zeile(Einwilligung.standText(e), e.entschieden_am ? Einwilligung.datum(e.entschieden_am) : '')}
                {e.widerrufbar && widerrufFrage && <Text style={styles.hinweis}>{Einwilligung.widerrufHinweis(e)}</Text>}
                {e.widerrufbar && (
                  <Druck
                    style={styles.gefahr}
                    onPress={() => (widerrufFrage ? widerrufen() : setWiderrufFrage(true))}
                    testID="bz-widerruf"
                  >
                    <Text style={styles.gefahrText}>{widerrufFrage ? 'Ja, zurücknehmen' : Einwilligung.WIDERRUF_KNOPF}</Text>
                  </Druck>
                )}
              </>
            );
          })()}
        </>
      );
    }

    if (seite === 'kinder') {
      const kinder = bz.stand?.kinder ?? [];
      if (!kinder.length) return <>{hinweis('Mit deinem Konto ist kein Kinderkonto verknüpft.')}<HilfeEltern /></>;
      return (
        <>
          {hinweis('Was du hier festlegst, kann dein Kind nur strenger machen. Entsperren geht mit deinem Entsperrcode.')}
          {kinder.map((k) =>
            zeile(k.name, k.handle, () => {
              setKind(k);
              setKindStand(null);
              zu('menue');
            }, undefined, k.id)
          )}
          <HilfeEltern />
        </>
      );
    }

    if (seite === 'uebersicht') return analyseSeite(stand);
    if (seite === 'limits') return limitsSeite();
    if (seite.startsWith('bereich:')) return bereichSeite(seite.slice(8) as BzBereich);
    if (seite === 'auszeit') return auszeitSeite();
    if (seite === 'ruhezeiten') return ruhezeitenSeite();
    if (seite.startsWith('ruhezeit:')) {
      const x = seite.slice(9);
      return ruhezeitSeite(x === 'neu' ? 'neu' : Number(x));
    }
    return pauseSeite();
  };

  const titel = seite.startsWith('bereich:')
    ? Bildschirmzeit.bereichName(seite.slice(8))
    : seite.startsWith('ruhezeit:')
      ? seite === 'ruhezeit:neu' ? 'Neue Ruhezeit' : 'Ruhezeit'
      : kind && seite !== 'kinder'
        ? `${BZ_TITEL[seite]} · ${kind.name}`
        : BZ_TITEL[seite];

  return (
    <SheetRahmen visible title={titel} onClose={zurueck} hoch>
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {!kind && bz.stand?.eltern && seite !== 'uebersicht' && seite !== 'kinder' && seite !== 'ruhezeiten' && !seite.startsWith('ruhezeit:') && (
          <Text style={styles.eltern}>{Bildschirmzeit.TEXTE.elternGesetzt(bz.stand.eltern.name)}</Text>
        )}
        {!!meldung && <Text style={styles.meldung} accessibilityRole="alert" testID="bz-meldung">{meldung}</Text>}
        {!!erfolg && !meldung && <Text style={styles.erfolg} accessibilityLiveRegion="polite" testID="bz-erfolg">{erfolg}</Text>}
        {inhalt()}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.xxl },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  zeileText: { flex: 1, ...typography.body, color: colors.text },
  neben: { ...typography.preview, color: colors.text3 },
  modus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  klein: { ...typography.small, color: colors.text3, marginTop: 2 },
  kopf: { ...typography.overline, color: colors.text3, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, textTransform: 'uppercase' },
  hinweis: { ...typography.small, color: colors.text2, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  eltern: { ...typography.small, color: colors.brand, backgroundColor: colors.brandSoft, padding: spacing.md, margin: spacing.md, borderRadius: radius.md },
  meldung: { ...typography.small, color: colors.danger, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  erfolg: { ...typography.small, color: colors.success, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  walzenBox: { backgroundColor: colors.surface2, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: spacing.sm },
  segment: { flexDirection: 'row', margin: spacing.lg, marginBottom: spacing.sm, padding: 3, borderRadius: radius.md, backgroundColor: colors.surface2 },
  segmentTeil: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radius.md - 2 },
  segmentAn: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segmentText: { ...typography.small, color: colors.text2, fontWeight: '600' },
  segmentTextAn: { color: colors.text },
  kacheln: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  kachel: { flex: 1, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface2, gap: 2 },
  kachelTitel: { ...typography.small, color: colors.text3 },
  kachelWert: { ...typography.h3, color: colors.text },
  kachelUnter: { ...typography.small, color: colors.text3 },
  balken: { flexDirection: 'row', height: 120, paddingHorizontal: spacing.lg, gap: 3, alignItems: 'flex-end' },
  balkenSpalte: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  balkenRahmen: { flex: 1, width: '80%', justifyContent: 'flex-end', backgroundColor: colors.surface2, borderRadius: 4, overflow: 'hidden' },
  balkenFuell: { width: '100%', backgroundColor: colors.brand, borderRadius: 4 },
  balkenTag: { ...typography.small, fontSize: 10.5, color: colors.text3, height: 14 },
  limitLinie: { position: 'absolute', left: spacing.lg, right: spacing.lg, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.danger, zIndex: 1 },
  limitText: { position: 'absolute', right: 0, top: -16, ...typography.small, fontSize: 10.5, color: colors.danger },
  satz: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 6, alignItems: 'flex-start' },
  satzText: { flex: 1, ...typography.body, color: colors.text },
  bereich: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 },
  bereichKopf: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  anteilRahmen: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  anteilFuell: { height: '100%', backgroundColor: colors.brand, borderRadius: 3 },
  info: { flexDirection: 'row', gap: spacing.sm, margin: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  infoText: { flex: 1, ...typography.small, color: colors.text },
  aktiv: { ...typography.small, color: colors.success, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, fontWeight: '600' },
  hinzu: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 52 },
  hinzuText: { ...typography.body, color: colors.brand, fontWeight: '600' },
  tage: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg },
  tag: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  tagAn: { backgroundColor: colors.brand, borderColor: colors.brand },
  tagText: { ...typography.small, color: colors.text2, fontWeight: '600' },
  tagTextAn: { color: '#fff' },
  gefahr: { margin: spacing.lg, paddingVertical: 12, alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger },
  gefahrText: { color: colors.danger, fontWeight: '600' },
}));
