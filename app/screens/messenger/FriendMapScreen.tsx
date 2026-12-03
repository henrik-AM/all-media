import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Text } from '../../components/AppText';
import { Schalter } from '../../components/Schalter';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { KarteWeb, KartenSteuerung, Pin } from '../../components/KarteWeb';
import { useFarbthema, avatarColor, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { SichtbarkeitSheet } from '../../components/SichtbarkeitSheet';
import { useAktionen } from '../../lib/useAktionen';
import { SichtbarkeitStufe } from '../../lib/aktionen';
import { ICH } from '../../lib/daten';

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

/** Prototyp-Frame "Messenger - Friend-Map": Karte plus Liste darunter. */
export const FriendMapScreen = ({ onOpenProfile, onEditSelectedContacts, onNotice, pruefStilOffen }: Props) => {
  useFarbthema();
  const { friendPins: alleNadeln, users: alleNutzer, neuLaden } = useDaten();
  const insets = useSafeAreaInsets();
  const karte = useRef<KartenSteuerung>(null);
  const blatt = useRef<ScrollViewInstance>(null);
  const [aktiv, setAktiv] = useState<string | null>(null);
  const { sichtbarkeit } = useDaten();
  const aktionen = useAktionen(onNotice);
  const [sichtOffen, setSichtOffen] = useState(false);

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
   * Henrik hatte das für die Website gefordert („Vollbild-Pfeil statt
   * Plus/Minus") — in der App war es liegen geblieben.
   */
  const [vollbild, setVollbild] = useState(false);
  /*
   * Die sichtbare Hoehe des Bereichs. Sie wird gemessen und nicht geraten:
   * die Karte rechnet mit `hoehe` (Zoomweg, Mittigsetzen einer Nadel), ein
   * geschaetzter Wert wuerde die Nadel beim Hineinzoomen danebensetzen.
   */
  const [flaeche, setFlaeche] = useState(0);

  const percentToCoords = (x: number, y: number): [number, number] => {
    const lat = 55.1 - ((y / 100) * (55.1 - 47.3));
    const lng = 5.9 + ((x / 100) * (15.0 - 5.9));
    return [lat, lng];
  };

  const pins: Pin[] = alleKartenpunkte.map((pin) => {
    const [lat, lng] = percentToCoords(pin.x, pin.y);
    const user = alleNutzer[pin.id];
    return {
      id: pin.id,
      name: user?.name || 'Unbekannt',
      lat,
      lng,
      // Dieselbe Farbe wie der Avatar in der Liste darunter - sonst laesst
      // sich eine Nadel keiner Zeile zuordnen.
      farbe: avatarColor(pin.id),
    };
  });

  /**
   * Tippen auf einen Kontakt zoomt auf der Karte zu ihm - vorher landete man
   * im Bereich Videos, was aus der Karte heraus nicht passt.
   *
   * Henrik, 07.09.2026: "Kontakt in „In deiner Nähe" antippen → soll zur
   * Karte hochscrollen + nah heranzoomen (Straßenebene)." Der Zoom lief
   * vorher schon, nur sah ihn niemand: die Liste steht unter der Karte, und
   * wer weit unten tippt, hat die Karte gar nicht im Bild. Die Bewegung
   * passierte ausserhalb des Sichtfelds.
   */
  const zeigeAufKarte = (id: string) => {
    setAktiv(id);
    blatt.current?.scrollTo({ y: 0, animated: true });
    karte.current?.zoomAuf(id);
  };

  return (
    <ScrollView
      ref={blatt}
      style={styles.screen}
      /*
       * Hier stand `insets.top + spacing.md`. Den Platz fuer die Insel und
       * die Statusleiste macht aber schon App.tsx frei (`inselPlatz`) — der
       * Abstand wurde also zweimal gezaehlt, und ueber der Karte klaffte ein
       * Streifen von knapp achtzig Punkten. Kein anderer Bildschirm rechnet
       * hier mit `insets`.
       */
      contentContainerStyle={[styles.content, vollbild && styles.contentVoll, { paddingTop: vollbild ? 0 : spacing.md }]}
      scrollEnabled={!vollbild}
      onLayout={(e) => setFlaeche(e.nativeEvent.layout.height)}
    >
      <KarteWeb
        ref={karte}
        pins={pins}
        aktiv={aktiv}
        onPinPress={zeigeAufKarte}
        vollbild={vollbild}
        onVollbild={() => setVollbild((v) => !v)}
        pruefStilOffen={pruefStilOffen}
        hoehe={vollbild && flaeche > 0 ? flaeche : 320}
        /* Henrik: "Standort ausschalten wird nicht beachtet - der Nutzer wird
           noch angezeigt." Der Schalter und die Freigabe "Niemand" nehmen die
           eigene Nadel jetzt wirklich von der Karte. */
        eigenerStandort={sichtbar ? { lat: 52.52, lng: 13.405 } : null}
      />

      {/* Standort-Freigabe: steht bewusst ueber der Liste, weil es die Frage
          ist, die man sich zuerst stellt. Im Vollbild gehoert der Platz
          ganz der Karte. */}
      {!vollbild && (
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
      </View>
      )}

      {!vollbild && <Text style={styles.listHead}>IN DEINER NÄHE</Text>}
      {!vollbild && alleKartenpunkte.length === 0 && (
        <Text style={styles.leer}>
          Gerade gibt niemand aus deinen Kontakten seinen Standort für dich frei.
        </Text>
      )}
      {!vollbild && alleKartenpunkte.map((pin) => {
        const person = alleNutzer[pin.id];
        const istAktiv = aktiv === pin.id;
        const name = person?.name || 'Unbekannt';
        return (
          <Druck
            key={pin.id}
            style={[styles.row, istAktiv && styles.rowAktiv]}
            onPress={() => zeigeAufKarte(pin.id)}
          >
            <Avatar id={pin.id} name={name} size={44} />
            <View style={styles.rowBody}>
              <Text style={styles.rowName}>{name}</Text>
              <Text style={styles.rowSub}>
                {pin.place} · {pin.when}
              </Text>
            </View>
            {/* Zum Profil geht es weiterhin - aber ausdruecklich ueber diesen
                Knopf, nicht mehr durch Tippen auf die ganze Zeile. */}
            <Druck
              hitSlop={8}
              style={styles.profilBtn}
              onPress={() => onOpenProfile(pin.id)}
            >
              <Ionicons name="person-circle-outline" size={24} color={colors.text3} />
            </Druck>
          </Druck>
        );
      })}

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
    </ScrollView>
  );
};

const styles = themenStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xl },
  /* Im Vollbild fuellt die Karte den Bereich - kein Rand, kein Scrollen. */
  contentVoll: { flexGrow: 1, paddingTop: 0, paddingBottom: 0 },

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
  optionen: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  /* Wie die Filter im Messenger: nicht gewählt ist nur eine Linie, gewählt
     trägt die Markenfarbe. Drei graue Kacheln nebeneinander sind unruhig. */
  option: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionAn: { backgroundColor: colors.brand, borderColor: 'transparent' },
  optionText: { color: colors.text2, fontSize: 13, fontWeight: '600' },
  optionTextAn: { color: colors.white },

  bearbeitenLink: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: colors.brand,
  },
  bearbeitenLinkContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  bearbeitenLinkText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.brand,
    flex: 1,
  },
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
