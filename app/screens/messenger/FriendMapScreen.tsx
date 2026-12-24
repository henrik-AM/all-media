import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Schalter } from '../../components/Schalter';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { KarteWeb, KartenSteuerung, Pin } from '../../components/KarteWeb';
import { SheetRahmen } from '../../components/SheetRahmen';
import { INSEL_ABSTAND, INSEL_HOEHE } from '../../components/TopSwitcher';
import { useFarbthema, avatarPair, colors, initialsOf, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { SichtbarkeitSheet } from '../../components/SichtbarkeitSheet';
import { useAktionen } from '../../lib/useAktionen';
import { SichtbarkeitStufe } from '../../lib/aktionen';
import { ICH } from '../../lib/daten';
import { FriendPin } from '../../types';

const Kontaktbild = require('../../../gemeinsam/kontaktbild') as typeof import('../../../gemeinsam/kontaktbild');

interface Props {
  onOpenProfile: (userId: string) => void;
  onEditSelectedContacts?: () => void;
  onNotice?: (message: string) => void;
  /** Nur fuer die Prueflaeufe — siehe `pruefStilOffen` in KarteWeb. */
  pruefStilOffen?: boolean;
}

/*
 * Wem der eigene Standort gezeigt wird.
 *
 * Hier standen bis zum 03.09.2026 drei eigene Stufen — „Niemand / Alle
 * Kontakte / Ausgewählte" — in einem `useState`, der nichts speicherte.
 * Unter Einstellungen → Messenger → Standort-Sichtbarkeit standen zur selben
 * Sache vier Stufen mit Ausnahmeliste, und die gingen in die Datenbank.
 *
 * Zwei Wahlen für dieselbe Frage, die voneinander nichts wussten: wer hier
 * „Ausgewählte" einstellte, fand das in den Einstellungen nicht wieder, und
 * umgekehrt. Jetzt ist es eine Einstellung, an zwei Orten bedienbar —
 * dieselbe wie überall, `visibility_settings` mit Bereich `standort`.
 */
// Record<string, …>: „nur_follower“ gibt es beim Standort nicht (Kasten 19,
// nur bei den Likes) — ein Eintrag dafür wäre ein Satz, den niemand sieht.
const STUFEN_TEXT: Record<string, string> = {
  niemand: 'Dein Standort bleibt privat',
  niemand_bis_auf: 'Nur wen du freigibst',
  alle_bis_auf: 'Alle deine Kontakte bis auf die, die du ausnimmst',
  alle: 'Alle deine Kontakte sehen dich',
};

// Die Namen stehen in gemeinsam/sichtbarkeit.js — wortgleich mit Einstellungen und Website.
const Sichtbarkeit = require('../../../gemeinsam/sichtbarkeit') as typeof import('../../../gemeinsam/sichtbarkeit');
const STUFEN_NAME = (stufe: string) => Sichtbarkeit.stufeName(stufe);

/** Hoehe der Karte ueber der Liste; auf kleinen iPhones weniger, damit die Liste Platz behaelt. */
const KARTE_HOEHE = 320;
/** Darunter passen Knopfreihe und Ansichtsfenster nicht mehr hinein (geteilter Bildschirm). */
const KARTE_MIN = 120;

/** Prototyp-Frame "Messenger - Friend-Map": Karte plus Liste darunter. */
export const FriendMapScreen = ({ onOpenProfile, onEditSelectedContacts, onNotice, pruefStilOffen }: Props) => {
  useFarbthema();
  const { friendPins: alleNadeln, users: alleNutzer, contacts, kontaktBilder, neuLaden } = useDaten();
  const insets = useSafeAreaInsets();
  const karte = useRef<KartenSteuerung>(null);
  const [aktiv, setAktiv] = useState<string | null>(null);
  const { sichtbarkeit } = useDaten();
  const aktionen = useAktionen(onNotice);
  const [sichtOffen, setSichtOffen] = useState(false);
  /** Die Personen eines Stapels, den auch die groesste Zoomstufe nicht trennt. */
  const [stapel, setStapel] = useState<string[] | null>(null);

  /*
   * Henrik, 07.09.2026: "„In deiner Nähe" soll nur Personen mit einsehbarem
   * Standort zeigen."
   *
   * Wessen Standort man sehen darf, entscheidet die Datenbank (Regel „Pins
   * lesen", Schema 19) — was hier ankommt, ist also bereits gefiltert. Was
   * nicht gefiltert war: der eigene Pin. Der kommt als `ICH` mit und stand
   * damit als erster Eintrag unter „In deiner Nähe" — man selbst in der Liste
   * der Leute in der eigenen Naehe.
   *
   * Ebenfalls raus: Nadeln ohne Profil dahinter. Sie standen als „Unbekannt"
   * da und liessen sich weder oeffnen noch zuordnen.
   */
  const alleKartenpunkte = alleNadeln.filter(
    (pin) => pin.id !== ICH && Boolean(alleNutzer[pin.id])
  );

  /*
   * Die Stufe wird beim Umschalten sofort hier festgehalten und erst danach
   * gespeichert. Henrik, 07.09.2026: "„Standort teilen" + alle „Sichtbar
   * für"-Optionen zeitverzögert/buggy."
   *
   * Der Grund war nicht die Datenbank, sondern der Weg dorthin: jede Aenderung
   * loeste `neuLaden()` aus, und das laedt den gesamten Bestand der App neu —
   * Chats, Beitraege, Storys, alles. Bis der zurueck war, stand der Schalter
   * noch auf dem alten Wert und sprang dann verspaetet um. Wer zweimal
   * hintereinander tippte, sah ihn hin und her springen.
   */
  const [sofort, setSofort] = useState<{ stufe: SichtbarkeitStufe; ausnahmen: string[]; erlaubt: string[]; gesperrt: string[] } | null>(null);

  const gespeichert = sichtbarkeit.standort ?? { stufe: 'alle' as SichtbarkeitStufe, ausnahmen: [] as string[], erlaubt: [] as string[], gesperrt: [] as string[] };
  const sicht = sofort ?? gespeichert;
  // Gegenprüfung R2-3: „Niemand bis auf“ ohne Personen zählt als aus.
  const sichtbar = Sichtbarkeit.teiltMitJemandem(sicht.stufe, sicht.erlaubt);

  /*
   * Der Schalter ist die schnelle Geste: aus heißt „Niemand", an holt die
   * weiteste Stufe zurück. Er ist kein zweiter Speicher — sonst stünde der
   * Schalter auf „an" und die Stufe auf „Niemand", und beide hätten recht.
   */
  const stufeSetzen = async (stufe: SichtbarkeitStufe) => {
    const liste = Sichtbarkeit.listeFuer(stufe);
    setSofort({ ...sicht, stufe, ausnahmen: liste === 'erlaubt' ? sicht.erlaubt : liste === 'gesperrt' ? sicht.gesperrt : [] });
    await aktionen.sichtbarkeit('standort', stufe, () => {});
    await neuLaden();
    // Ab hier steht der gespeicherte Wert wieder zur Verfuegung; die
    // Zwischenanzeige wird nicht mehr gebraucht und darf ihn nicht ueberdecken.
    setSofort(null);
  };

  const schalten = (an: boolean) => {
    // Gegenprüfung R1-12/R3-1: Einschalten öffnet nichts von selbst — mit
    // Freigabeliste genau diese Personen, sonst erst die Auswahl.
    const stufe = an ? Sichtbarkeit.stufeBeimEinschalten(sicht.erlaubt) : 'niemand';
    if (!stufe) return setSichtOffen(true);
    onNotice?.(an ? 'Standort wird geteilt' : 'Standort ist aus');
    void stufeSetzen(stufe);
  };
  /*
   * Vollbild: die Karte füllt den Bereich, Freigabe und Liste treten zurück.
   *
   * M23-11.2 (Henrik, 23.12.2026): Sie laeuft dabei unter der oberen Leiste
   * und der Dynamic Island weiter. App.tsx haelt jedem Bildschirm oben den
   * Platz fuer die Leiste frei (`inselPlatz`) — genau diesen Streifen holt
   * sich die Karte im Vollbild zurueck. Die Leiste liegt darueber und bleibt
   * bedienbar.
   */
  const [vollbild, setVollbild] = useState(false);
  const kopfPlatz = insets.top + INSEL_ABSTAND + INSEL_HOEHE + INSEL_ABSTAND;
  /** Gemessen, nicht geraten; im Vollbild einschliesslich des Streifens oben. */
  const [flaeche, setFlaeche] = useState(0);

  const percentToCoords = (x: number, y: number): [number, number] => {
    const lat = 55.1 - ((y / 100) * (55.1 - 47.3));
    const lng = 5.9 + ((x / 100) * (15.0 - 5.9));
    return [lat, lng];
  };

  /*
   * M23-11.3: Bild und Name nach derselben Regel wie ueberall im Messenger —
   * mein eigenes Kontaktbild und mein eingespeicherter Name gehen vor
   * (gemeinsam/kontaktbild.js). Farbe und Initialen wie im `Avatar`, damit
   * sich eine Nadel ihrer Zeile in der Liste zuordnen laesst.
   */
  const spitznamen = useMemo(() => {
    const namen: Record<string, string> = {};
    for (const k of contacts) if (k.name) namen[k.id] = k.name;
    return namen;
  }, [contacts]);
  const anzeige = (id: string) =>
    Kontaktbild.anzeigeFuer(id, { profil: alleNutzer[id], kontaktBilder, spitznamen, messenger: true });
  const nameVon = (id: string) => anzeige(id).name || 'Unbekannt';
  const nadel = (id: string, lat: number, lng: number): Pin => {
    const [hell, dunkel] = avatarPair(id, alleNutzer[id]?.color);
    return {
      id,
      name: id === ICH ? 'Du' : nameVon(id),
      lat,
      lng,
      farbe: `linear-gradient(135deg, ${hell}, ${dunkel})`,
      bild: anzeige(id).bild,
      initialen: initialsOf(anzeige(id).name),
    };
  };

  const pins: Pin[] = alleKartenpunkte.map((pin) => nadel(pin.id, ...percentToCoords(pin.x, pin.y)));

  /**
   * Tippen auf einen Kontakt zoomt auf der Karte zu ihm (Henrik, 07.09.2026:
   * "nah heranzoomen (Straßenebene)"). Hochscrollen muss dafuer nichts mehr:
   * die Karte steht fest ueber der Liste.
   */
  const zeigeAufKarte = (id: string) => {
    setAktiv(id);
    karte.current?.zoomAuf(id);
  };

  /** Eine Person mit Ort — in der Liste und im Blatt eines Stapels gleich. */
  const zeile = (id: string, pin: FriendPin | undefined, onPress: () => void) => (
    <Druck key={id} style={[styles.row, aktiv === id && styles.rowAktiv]} onPress={onPress}>
      <Avatar id={id} name={id === ICH ? alleNutzer[ICH]?.name ?? 'Du' : nameVon(id)} size={44} />
      <View style={styles.rowBody}>
        <Text style={styles.rowName}>{id === ICH ? 'Du' : nameVon(id)}</Text>
        {pin && (
          <Text style={styles.rowSub}>
            {pin.place} · {pin.when}
          </Text>
        )}
      </View>
      {/* Zum Profil geht es ausdruecklich ueber diesen Knopf, nicht durch
          Tippen auf die ganze Zeile. */}
      {id !== ICH && (
        <Druck
          hitSlop={8}
          style={styles.profilBtn}
          accessibilityLabel={`Profil von ${nameVon(id)}`}
          onPress={() => { setStapel(null); onOpenProfile(id); }}
        >
          <Ionicons name="person-circle-outline" size={24} color={colors.text3} />
        </Druck>
      )}
    </Druck>
  );

  const hatListe = Sichtbarkeit.brauchtListe(sicht.stufe);

  return (
    <View
      style={[styles.screen, vollbild && { marginTop: -kopfPlatz }]}
      onLayout={(e) => setFlaeche(e.nativeEvent.layout.height)}
    >
      {/*
        M23-11.6: Die Karte steht UEBER der scrollenden Liste, nicht in ihr.
        Vorher lag sie in derselben ScrollView, und jede Bewegung auf der Karte
        konnte die Seite mitnehmen.
      */}
      <View style={!vollbild && styles.karte}>
        <KarteWeb
          ref={karte}
          personen
          pins={pins}
          aktiv={aktiv}
          onPinPress={zeigeAufKarte}
          onStapel={setStapel}
          vollbild={vollbild}
          onVollbild={() => setVollbild((v) => !v)}
          obenFrei={vollbild ? kopfPlatz : 0}
          pruefStilOffen={pruefStilOffen}
          hoehe={vollbild && flaeche > 0 ? flaeche : flaeche > 0 ? Math.min(KARTE_HOEHE, Math.max(KARTE_MIN, Math.round(flaeche * 0.5))) : KARTE_HOEHE}
          /* Henrik: "Standort ausschalten wird nicht beachtet - der Nutzer wird
             noch angezeigt." Der Schalter und die Freigabe "Niemand" nehmen die
             eigene Nadel wirklich von der Karte. */
          eigenerStandort={sichtbar ? nadel(ICH, 52.52, 13.405) : null}
        />
      </View>

      {!vollbild && (
      <ScrollView style={styles.liste} contentContainerStyle={styles.content} testID="friendmap-liste">
      {/* Standort-Freigabe: steht bewusst ueber der Liste, weil es die Frage
          ist, die man sich zuerst stellt. */}
      <View style={styles.freigabe}>
        <View style={styles.freigabeKopf}>
          <Ionicons name="location-outline" size={19} color={colors.brand} />
          <View style={styles.freigabeText}>
            <Text style={styles.freigabeTitel}>Deinen Standort teilen</Text>
            <Text style={styles.freigabeSub}>{STUFEN_TEXT[sicht.stufe]}</Text>
          </View>
          <Schalter
            value={sichtbar}
            onValueChange={schalten}
            accessibilityLabel="Deinen Standort teilen"
          />
        </View>

        {/*
          Eine Zeile statt drei Knöpfen. Vier Stufen samt Ausnahmeliste
          passen nicht nebeneinander, und der Prototyp will hier ohnehin
          keine Wahlleiste — er will wissen, was gerade gilt.
        */}
        <Druck style={styles.stufeZeile} onPress={() => setSichtOffen(true)}>
          <Text style={styles.stufeLabel}>Sichtbar für</Text>
          <Text style={styles.stufeWert}>
            {STUFEN_NAME(sicht.stufe)}
            {sicht.ausnahmen.length > 0 && sicht.stufe !== 'alle' && sicht.stufe !== 'niemand'
              ? ` (${sicht.ausnahmen.length})`
              : ''}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.text3} />
        </Druck>

        {/* F-01 (viermal genannt, M23-11.8): der ausdrueckliche Weg zu den
            ausgewaehlten Personen, sobald die Stufe eine Liste hat. */}
        {hatListe && (
          <Druck style={styles.stufeZeile} onPress={() => setSichtOffen(true)} testID="friendmap-ausgewaehlte">
            <Text style={styles.auswahlLink}>
              {sicht.stufe === 'alle_bis_auf' ? 'Ausgenommene Kontakte bearbeiten' : 'Ausgewählte Kontakte bearbeiten'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.brand} />
          </Druck>
        )}
      </View>

      <Text style={styles.listHead}>IN DEINER NÄHE</Text>
      {alleKartenpunkte.length === 0 && (
        <Text style={styles.leer}>
          Gerade gibt niemand aus deinen Kontakten seinen Standort für dich frei.
        </Text>
      )}
      {alleKartenpunkte.map((pin) => zeile(pin.id, pin, () => zeigeAufKarte(pin.id)))}
      </ScrollView>
      )}

      {/* M23-11.4: Personen am selben Fleck trennt auch die groesste Zoomstufe nicht. */}
      <SheetRahmen
        visible={!!stapel}
        title={stapel ? `${stapel.length} Personen an diesem Ort` : ''}
        onClose={() => setStapel(null)}
      >
        <ScrollView contentContainerStyle={styles.stapelInhalt}>
          {(stapel ?? []).map((id) =>
            zeile(id, alleKartenpunkte.find((p) => p.id === id), () => {
              setStapel(null);
              if (id !== ICH) zeigeAufKarte(id);
            })
          )}
        </ScrollView>
      </SheetRahmen>

      {/*
        Dasselbe Blatt wie in den Einstellungen — vier Stufen samt
        Ausnahmeliste. Wer hier etwas umstellt, findet es unter
        Einstellungen → Messenger → Standort-Sichtbarkeit wieder, und
        umgekehrt. Vorher waren es zwei Wahlen, die voneinander nichts
        wussten.
      */}
      {sichtOffen && (
      <SichtbarkeitSheet
        visible
        titel="Standort sichtbar für"
        bereich="standort"
        stufe={sicht.stufe}
        erlaubt={sicht.erlaubt}
        gesperrt={sicht.gesperrt}
        onStufe={stufeSetzen}
        onAusnahme={async (userId, liste) => {
          // Auch hier zuerst die Anzeige, dann der Weg in die Datenbank.
          const alt = sicht[liste];
          const neu = alt.includes(userId) ? alt.filter((x) => x !== userId) : [...alt, userId];
          setSofort({ ...sicht, [liste]: neu, ausnahmen: neu });
          await aktionen.sichtbarkeitAusnahme('standort', userId, liste, () => {});
          await neuLaden();
          setSofort(null);
        }}
        onClose={() => setSichtOffen(false)}
      />
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  karte: { paddingTop: spacing.md },
  liste: { flex: 1 },
  content: { paddingBottom: spacing.xl },
  stapelInhalt: { paddingBottom: spacing.xl },

  /* Die Zeile "Sichtbar für …" unter dem Schalter. */
  stufeZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
    marginTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  stufeLabel: { flex: 1, ...typography.body, color: colors.text },
  stufeWert: { ...typography.body, color: colors.text2 },
  auswahlLink: { flex: 1, ...typography.body, color: colors.brand, fontWeight: '600' },

  freigabe: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface2,
  },
  freigabeKopf: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  freigabeText: { flex: 1 },
  freigabeTitel: { color: colors.text, ...typography.name },
  freigabeSub: { color: colors.text2, marginTop: 2, ...typography.small },
  listHead: {
    ...typography.overline,
    color: colors.text3,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
  },
  leer: {
    ...typography.small,
    color: colors.text3,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  rowAktiv: { backgroundColor: colors.brandSoft },
  rowBody: { flex: 1 },
  rowName: { ...typography.name, color: colors.text },
  rowSub: { ...typography.preview, color: colors.text2, marginTop: 2 },
  profilBtn: { padding: 2 },
}));
