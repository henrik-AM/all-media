import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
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
import { sichtVon, useDaten } from '../../contexts/DatenContext';
import { SichtbarkeitSheet } from '../../components/SichtbarkeitSheet';
import { StandortTeilenSheet } from '../../components/StandortTeilenSheet';
import { AuthContext } from '../../contexts/AuthContext';
import { useKartenStandort } from '../../contexts/KartenStandortContext';
import { useKontaktorte } from '../../lib/useKontaktorte';
import { ICH } from '../../lib/daten';

const Kontaktbild = require('../../../gemeinsam/kontaktbild') as typeof import('../../../gemeinsam/kontaktbild');
const KartenStandort = require('../../../gemeinsam/karten-standort') as typeof import('../../../gemeinsam/karten-standort');

interface Props {
  onOpenProfile: (userId: string) => void;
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
  niemand: 'Niemand. Wähle zuerst, wer dich sehen darf.',
  niemand_bis_auf: 'Nur Kontakte, die du auswählst',
  alle_bis_auf: 'Alle deine Kontakte bis auf die, die du ausnimmst',
  alle: 'Alle deine Kontakte',
};

// Die Namen stehen in gemeinsam/sichtbarkeit.js — wortgleich mit Einstellungen und Website.
const Sichtbarkeit = require('../../../gemeinsam/sichtbarkeit') as typeof import('../../../gemeinsam/sichtbarkeit');
const STUFEN_NAME = (stufe: string) => Sichtbarkeit.stufeName(stufe);

/** Hoehe der Karte ueber der Liste; auf kleinen iPhones weniger, damit die Liste Platz behaelt. */
const KARTE_HOEHE = 320;
/** Darunter passen Knopfreihe und Ansichtsfenster nicht mehr hinein (geteilter Bildschirm). */
const KARTE_MIN = 120;

/** Prototyp-Frame "Messenger - Friend-Map": Karte plus Liste darunter. */
export const FriendMapScreen = ({ onOpenProfile, onNotice, pruefStilOffen }: Props) => {
  useFarbthema();
  const { users: alleNutzer, contacts, kontaktBilder, sichtbarkeit } = useDaten();
  const insets = useSafeAreaInsets();
  const karte = useRef<KartenSteuerung>(null);
  const [aktiv, setAktiv] = useState<string | null>(null);
  const [sichtOffen, setSichtOffen] = useState(false);
  /** Die Personen eines Stapels, den auch die groesste Zoomstufe nicht trennt. */
  const [stapel, setStapel] = useState<string[] | null>(null);

  const { user } = useContext(AuthContext);
  /*
   * Kasten 12 (Dezember 2026): nur echte, freigegebene Orte. Wessen Ort
   * ankommt, entscheidet die Datenbank bei jedem Abruf (Schema 186):
   * gegenseitige Kontakte, Stufe „Standort“, nicht blockiert, jünger als 24
   * Stunden. Bis dahin standen hier Prozentwerte aus dem Testbestand und der
   * eigene Ort fest in Berlin.
   */
  const { orte: alleOrte, geladen, fehler, jetzt } = useKontaktorte(user?.id ?? '');
  // Ohne geladenes Profil ließe sich die Nadel weder benennen noch öffnen.
  const orte = alleOrte.filter((o) => alleNutzer[o.user_id] || contacts.some((k) => k.id === o.user_id));

  const eigen = useKartenStandort();
  const { stand, ortung } = eigen;
  const an = !!stand?.aktiv;
  const [teilenOffen, setTeilenOffen] = useState(false);

  const sicht = sichtVon(sichtbarkeit, 'standort');
  // Gegenprüfung R2-3: „Niemand bis auf“ ohne Personen zählt als aus.
  const jemand = Sichtbarkeit.teiltMitJemandem(sicht.stufe, sicht.erlaubt);

  /*
   * Der Schalter ist die Freigabe selbst: an fragt nach Dauer und Genauigkeit,
   * aus löscht den Ort. „Sichtbar für“ bleibt davon unberührt.
   */
  const schalten = (neu: boolean) => {
    if (neu) return setTeilenOffen(true);
    void eigen.beenden().then((ok) =>
      onNotice?.(ok ? 'Standort ist aus und gelöscht' : 'Das Teilen ließ sich nicht beenden. Prüfe deine Verbindung und versuche es noch einmal.'));
  };
  const alterVon = (id: string) => {
    if (id === ICH) return eigen.ort ? (jetzt - eigen.ort.um) / 1000 : null;
    return orte.find((o) => o.user_id === id)?.alter ?? null;
  };
  const genauVon = (id: string) => (id === ICH ? !!stand?.genau : !!orte.find((o) => o.user_id === id)?.genau);
  /** Was bei laufender Freigabe gerade nicht stimmt; sonst, wie alt der Ort ist. */
  const statusText = () => {
    if (!stand) return eigen.fehlt ? 'Dein Stand ließ sich nicht laden.' : 'Wird geladen …';
    if (!an) return 'Aus. Niemand sieht deinen Standort.';
    if (!jemand) return 'An, aber unter „Sichtbar für“ ist niemand ausgewählt.';
    return `${KartenStandort.genauText(!!stand.genau)}, ${KartenStandort.bisText(stand.bis ?? null, jetzt)}`;
  };
  const ortungText: Partial<Record<typeof ortung, string>> = {
    sucht: 'Dein Ort wird gesucht …',
    gesperrt: 'All Media darf deinen Standort nicht mehr verwenden.',
    kein_signal: 'Gerade kein Ortungssignal. Es wird weiter versucht.',
    anderes_geraet: 'Du teilst von einem anderen Gerät aus. Nur dort wird dein Ort aktualisiert.',
    netz: 'Dein Ort ließ sich nicht aktualisieren. Es wird weiter versucht.',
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
      zusatz: KartenStandort.vorText(alterVon(id) ?? 0),
      ungefaehr: !genauVon(id),
    };
  };

  const pins: Pin[] = orte.map((o) => nadel(o.user_id, o.lat, o.lng));
  const alterIch = alterVon(ICH);
  const ichNadel = an && eigen.ort && alterIch !== null && alterIch < KartenStandort.HOECHSTALTER
    ? nadel(ICH, eigen.ort.lat, eigen.ort.lng) : null;

  // Wer inzwischen nicht mehr teilt, steht auch im offenen Stapelblatt nicht mehr.
  const stapelJetzt = (stapel ?? []).filter((id) => (id === ICH ? !!ichNadel : pins.some((p) => p.id === id)));

  // Beim Öffnen der Karte: der eigene Stand kann sich auf einem anderen Gerät geändert haben.
  const eigenLaden = eigen.neuLaden;
  useEffect(() => { void eigenLaden(); }, [eigenLaden]);

  // Wer eben eingeschaltet hat, soll sich sehen, sobald der erste Ort da ist.
  const hinzoomen = useRef(false);
  const habeOrt = !!ichNadel;
  useEffect(() => {
    if (!habeOrt || !hinzoomen.current) return;
    hinzoomen.current = false;
    karte.current?.zoomAuf(ICH);
  }, [habeOrt]);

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
  const zeile = (id: string, onPress: () => void) => (
    <Druck key={id} style={[styles.row, aktiv === id && styles.rowAktiv]} onPress={onPress} testID={`friendmap-zeile-${id}`}>
      <Avatar id={id} name={id === ICH ? alleNutzer[ICH]?.name ?? 'Du' : nameVon(id)} size={44} />
      <View style={styles.rowBody}>
        <Text style={styles.rowName}>{id === ICH ? 'Du' : nameVon(id)}</Text>
        {alterVon(id) !== null && (
          <Text style={styles.rowSub}>
            {genauVon(id) ? '' : 'Ungefährer Ort · '}{KartenStandort.vorText(alterVon(id)!)}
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
          /* Nur was wirklich gespeichert ist, also genau das, was andere sehen. */
          eigenerStandort={ichNadel}
        />
        {/* 12.1: Ohne Freigabe steht hier nichts Erfundenes, sondern der Weg dorthin. */}
        {!!stand && !an && (vollbild || flaeche * 0.5 > 200) && (
          <View style={[styles.aus, vollbild && styles.ausVoll]} pointerEvents="box-none" testID="friendmap-aus">
            {/* Nur der Knopf fängt Finger und Mausrad ab, sonst bliebe hier die Karte stehen. */}
            <Text style={styles.ausText} pointerEvents="none">Dein Standort ist aus.</Text>
            <Druck style={styles.ausKnopf} onPress={() => setTeilenOffen(true)} accessibilityRole="button" testID="friendmap-teilen">
              <Text style={styles.ausKnopfText}>Teilen</Text>
            </Druck>
          </View>
        )}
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
            <Text style={styles.freigabeSub} testID="friendmap-status">{statusText()}</Text>
            {an && !!ortungText[ortung] && (
              <Text style={[styles.freigabeSub, ortung === 'gesperrt' && { color: colors.danger }]} testID="friendmap-ortung">{ortungText[ortung]}</Text>
            )}
          </View>
          <Schalter
            value={an}
            disabled={!stand}
            testID="friendmap-schalter"
            onValueChange={schalten}
            accessibilityLabel="Deinen Standort teilen"
          />
        </View>

        {!stand && eigen.fehlt && (
          <Druck style={styles.stufeZeile} onPress={() => void eigen.neuLaden()}>
            <Text style={styles.auswahlLink}>Noch einmal laden</Text>
          </Druck>
        )}
        {an && ortung === 'gesperrt' && Platform.OS !== 'web' && (
          <Druck style={styles.stufeZeile} onPress={() => void Linking.openSettings()}>
            <Text style={styles.auswahlLink}>Einstellungen des Geräts öffnen</Text>
          </Druck>
        )}
        {an && (
          <Druck style={styles.stufeZeile} onPress={() => setTeilenOffen(true)} testID="friendmap-aendern">
            <Text style={styles.stufeLabel}>Dauer und Genauigkeit</Text>
            <Text style={styles.stufeWert}>Ändern</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.text3} />
          </Druck>
        )}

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
      {orte.length === 0 && (
        <Text style={styles.leer} testID="friendmap-leer">
          {geladen
            ? 'Gerade teilt niemand aus deinen Kontakten den Standort mit dir. Sichtbar sind nur Personen, mit denen du gegenseitig als Kontakt verbunden bist.'
            : fehler ? 'Die Standorte ließen sich nicht laden. Es wird weiter versucht.' : 'Wird geladen …'}
        </Text>
      )}
      {orte.map((o) => zeile(o.user_id, () => zeigeAufKarte(o.user_id)))}
      </ScrollView>
      )}

      {/* M23-11.4: Personen am selben Fleck trennt auch die groesste Zoomstufe nicht. */}
      <SheetRahmen
        visible={!!stapel && stapelJetzt.length > 0}
        title={stapelJetzt.length === 1 ? '1 Person an diesem Ort' : `${stapelJetzt.length} Personen an diesem Ort`}
        onClose={() => setStapel(null)}
      >
        <ScrollView contentContainerStyle={styles.stapelInhalt}>
          {stapelJetzt.map((id) =>
            zeile(id, () => {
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
      {teilenOffen && (
        <StandortTeilenSheet
          werSiehtEs={STUFEN_TEXT[jemand ? sicht.stufe : 'niemand']}
          onClose={() => setTeilenOffen(false)}
          onGestartet={() => { hinzoomen.current = true; setTeilenOffen(false); }}
          // iOS zeigt kein zweites Blatt, solange das erste noch schließt.
          onSichtbarkeit={() => { setTeilenOffen(false); setTimeout(() => setSichtOffen(true), Platform.OS === 'web' ? 0 : 450); }}
        />
      )}
      {sichtOffen && (
      <SichtbarkeitSheet
        visible
        titel="Standort sichtbar für"
        bereich="standort"
        onNotice={onNotice}
        onClose={() => setSichtOffen(false)}
      />
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  karte: { paddingTop: spacing.md },
  /* Über der Quellenangabe, links neben der Knopfspalte. */
  aus: {
    position: 'absolute',
    left: spacing.lg + 10,
    bottom: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    paddingLeft: spacing.md,
    paddingRight: 6,
    paddingVertical: 6,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  ausVoll: { left: 10 },
  ausText: { ...typography.small, color: colors.text },
  ausKnopf: { borderRadius: radius.md, backgroundColor: colors.brand, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' },
  ausKnopfText: { ...typography.small, fontWeight: '600', color: colors.white },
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
