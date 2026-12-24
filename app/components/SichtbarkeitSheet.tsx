/**
 * Wer etwas sehen darf — in den vier Stufen des Handbuchs.
 *
 * WARUM VIER UND NICHT DREI
 *
 * In App und Website stand bis zum 01.09.2026 überall dasselbe Trio: „Alle /
 * Meine Kontakte / Niemand". Das Handbuch nennt an jeder dieser Stellen aber
 * vier Stufen:
 *
 *     Niemand · Niemand bis auf … · Alle bis auf … · Alle
 *
 * Die beiden mittleren sind der eigentliche Punkt. „Alle bis auf meinen
 * Chef" und „Niemand außer meinen drei besten Freunden" sind die Fälle, für
 * die man eine Sichtbarkeitseinstellung überhaupt aufmacht — und beide
 * ließen sich vorher nicht ausdrücken. Wer sie brauchte, musste die
 * Einstellung auf „Niemand" stellen und damit auch alle anderen aussperren.
 *
 * WARUM DIE AUSNAHMELISTE HIER STEHT UND NICHT WOANDERS
 *
 * Eine Stufe „Alle bis auf …" ohne die Liste daneben ist eine Einstellung,
 * die nichts tut. Sie erscheint deshalb sofort unter der Wahl, sobald eine
 * der beiden „bis auf"-Stufen gewählt ist, und verschwindet wieder — die
 * Einträge bleiben aber erhalten, denn wer zwischen den Stufen hin und her
 * schaltet, will seine mühsam zusammengesuchten Namen wiederfinden.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { SearchBar } from './SearchBar';
import { SheetRahmen } from './SheetRahmen';
import { useZumFeld } from '../lib/zumFeld';
import { AuswahlZeile, Gruppentitel, Karte } from './EinstellungBausteine';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { sichtVon, useDaten, type SichtAenderung } from '../contexts/DatenContext';
import type { SichtbarkeitBereich } from '../lib/aktionen';

/*
 * Die Stufen kommen aus gemeinsam/sichtbarkeit.js — die Website liest
 * dieselbe Liste. Seit Kasten 19 (01.10.2026) gibt es bei den Likes
 * zusätzlich „Nur Follower“; welche Stufe wo angeboten wird, entscheidet
 * `stufenFuer(bereich)`, nicht dieses Blatt.
 */
const Sichtbarkeit = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');

const FEHLER = 'Das ließ sich nicht speichern. Es gilt wieder die vorige Auswahl.';

interface Props {
  visible: boolean;
  titel: string;
  /*
   * Der Bereich, um den es geht. Das Blatt liest und schreibt ihn selbst über
   * den DatenContext — fünf Aufrufer hatten dafür fünf Kopien, vier davon mit
   * vollem neuLaden() nach jedem Tipp (Messenger-Feedback Dezember 2026, Kasten 10).
   */
  bereich: SichtbarkeitBereich;
  onClose: () => void;
  /** Für einen Fehler, der erst nach dem Schließen feststeht; sonst steht er im Blatt. */
  onNotice?: (text: string) => void;
  /*
   * E16-6 (6.6, Q41/Q66, Henrik 03.12.2026): „Story auch in Videos teilen“
   * gibt es hier nicht mehr — ob eine Story zusätzlich in Videos bzw. im
   * Messenger erscheint, wird bei jeder Story beim Posten entschieden.
   */
  /*
   * Kasten 9.1 (28.09.2026): Personen, die zusaetzlich zu den
   * Messenger-Kontakten zur Wahl stehen. Bei den Likes sind das Follower und
   * Gefolgte — genau die Menschen, die „Gefällt …“ ueberhaupt zu sehen
   * bekommen (Schema 65 zeigt den Namen nur Leuten, die einem folgen). Mit
   * Kontakten allein liess sich ein Follower, der kein Kontakt ist, gar
   * nicht ausnehmen.
   */
  weitere?: string[];
  status?: { wert: string; optionen: string[]; onWahl: (wahl: string) => Promise<void> };
}

export const SichtbarkeitSheet = ({
  visible,
  titel,
  bereich,
  onClose,
  onNotice,
  weitere,
  status,
}: Props) => {
  useFarbthema();
  const { contacts, users, sichtbarkeit, sichtbarkeitFehlt, sichtbarkeitAendern, neuLaden } = useDaten();
  /** Nicht geladen und nichts gewählt: dann keine Stufe behaupten, sondern noch einmal holen. */
  const unbekannt = !!sichtbarkeitFehlt && !sichtbarkeit[bereich];
  const { stufe, erlaubt, gesperrt } = sichtVon(sichtbarkeit, bereich);
  const [suche, setSuche] = useState('');
  const [fehler, setFehler] = useState(false);
  const { rolle, feld, fokus } = useZumFeld(visible);
  const offen = useRef(false);
  useEffect(() => {
    offen.current = visible;
    setFehler(false);
    if (visible && sichtbarkeitFehlt) void neuLaden();
    return () => { offen.current = false; };
    // Nur beim Öffnen: scheitert es wieder, nicht endlos nachfassen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, bereich]);

  const aendern = async (was: SichtAenderung) => {
    setFehler(false);
    if (await sichtbarkeitAendern(bereich, was)) return;
    if (offen.current) {
      setFehler(true);
      // Die Meldung steht über den Stufen; aus der Personenliste sähe man sie nicht.
      rolle.current?.scrollTo({ y: 0, animated: true });
    }
    else onNotice?.(FEHLER);
  };

  const brauchtListe = Sichtbarkeit.brauchtListe(stufe);
  const listeArt = Sichtbarkeit.listeFuer(stufe);
  const ausnahmen = listeArt === 'erlaubt' ? erlaubt : listeArt === 'gesperrt' ? gesperrt : [];
  const info = Sichtbarkeit.BEREICH_INFO[bereich]?.info;
  const stufen = Sichtbarkeit.stufenFuer(bereich);
  const istLikes = bereich === 'likes';

  /*
   * Wer schon auf der Liste steht, steht oben. Sonst müsste man in einer
   * Kontaktliste mit hundert Namen suchen, wen man vorhin eingetragen hat.
   *
   * Henrik, 07.09.2026: "Liste zeigt nicht alle Messenger-Kontakte."
   *
   * Hier stand `.filter((k) => users[k.id])`: wer im Kontaktbuch steht, aber
   * kein geladenes Profil hat, fiel lautlos heraus. Genau das passiert bei
   * jedem, dessen Profil die Sichtbarkeitsregeln nicht herausgeben — ein
   * Kontakt, den man vom Standort ausnehmen WILL, war deshalb der, den man
   * hier nicht fand. Jetzt bleibt jeder Kontakt in der Liste; fehlt das
   * Profil, traegt die Zeile den Namen aus dem Kontaktbuch.
   */
  const kontaktIds = new Set(contacts.map((k) => k.id));
  const zusatz = weitere ?? [];
  const liste = [
    ...contacts.map((k) => ({ id: k.id, name: users[k.id]?.name ?? k.name ?? 'Unbenannter Kontakt' })),
    // Follower und Gefolgte ohne Kontakt; ohne geladenes Profil kein Name,
    // also auch keine Zeile — ein „Unbenannt“ ohne Kontaktbuch waere geraten.
    ...zusatz
      .filter((id, i) => !kontaktIds.has(id) && zusatz.indexOf(id) === i && users[id])
      .map((id) => ({ id, name: users[id]!.name })),
    // Wer schon auf der Liste steht, aber weder Kontakt noch Follower ist,
    // muss trotzdem wieder heruntergenommen werden koennen.
    // Gegenprüfung R1-13: auch ohne geladenes Profil — sonst zählt die
    // Zusammenfassung eine Ausnahme, die man nicht mehr entfernen kann.
    ...ausnahmen
      .filter((id) => !kontaktIds.has(id) && !zusatz.includes(id))
      .map((id) => ({ id, name: users[id]?.name ?? 'Profil nicht geladen' })),
  ]
    .filter((k) => !suche || k.name.toLowerCase().includes(suche.toLowerCase()))
    .sort((a, b) => {
      const ad = ausnahmen.includes(a.id) ? 0 : 1;
      const bd = ausnahmen.includes(b.id) ? 0 : 1;
      return ad !== bd ? ad - bd : a.name.localeCompare(b.name);
    });

  return (
    <SheetRahmen visible={visible} title={titel} onClose={onClose} hoch={brauchtListe || !!status} begrenzt>
      <ScrollView ref={rolle} contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        {/*
          * Kasten 19.1 (Henrik, 01.10.2026): „Der Besitzer des Beitrages darf
          * immer sehen, wer seinen Beitrag geliked hat. Die Regelung zählt nur
          * für die Öffentlichkeit.“ Das steht hier über allen Stufen, damit
          * „Niemand“ nicht als „auch der Ersteller nicht“ gelesen wird.
          */}
        {/* E16-6: was die Einstellung bewirkt und wo — dieselben Sätze wie die Website. */}
        {info && !istLikes ? <Text style={styles.erstellerHinweis} testID="sicht-info">{info}</Text> : null}
        {istLikes && (
          <Text style={styles.erstellerHinweis}>{Sichtbarkeit.LIKES_ERSTELLER_HINWEIS}</Text>
        )}
        {status && (
          <>
            <Gruppentitel>Status</Gruppentitel>
            <Karte>
              {status.optionen.map((option, index) => (
                <AuswahlZeile key={option} label={option} gewaehlt={option === status.wert}
                  onPress={() => void status.onWahl(option)} letzte={index === status.optionen.length - 1} />
              ))}
            </Karte>
          </>
        )}
        {/* E16-6 (6.10): klare Zusammenfassung der aktuellen Wahl. */}
        <Text style={styles.zusammenfassung} testID="sicht-zusammenfassung">
          {unbekannt || (sichtbarkeitFehlt && brauchtListe) ? 'Deine gespeicherte Auswahl ließ sich nicht laden.' : Sichtbarkeit.zusammenfassung(stufe, ausnahmen.length, bereich)}
        </Text>
        {fehler && (
          <Text style={styles.fehler} testID="sicht-fehler" accessibilityRole="alert">{FEHLER}</Text>
        )}
        {/* Kasten E16-1.5: dasselbe Auswahlmuster wie jede andere „eine aus mehreren“-Einstellung. */}
        <Gruppentitel>{status ? 'Für wen gilt der Status?' : bereich === 'ptt' ? 'Mitteilungen von' : 'Wer darf das?'}</Gruppentitel>
        <Karte>
          {stufen.map((st, nr) => (
            <AuswahlZeile
              key={st.key}
              label={st.label}
              hinweis={st.hinweis}
              gewaehlt={!unbekannt && st.key === stufe}
              // Auch die schon markierte: vor dem ersten Laden ist das nur die Vorgabe.
              onPress={() => void aendern({ stufe: st.key })}
              letzte={nr === stufen.length - 1}
              testID={`stufe-${st.key}`}
            />
          ))}
        </Karte>


        {brauchtListe && (
          <>
            {sichtbarkeitFehlt && (
              <Text style={styles.fehler} testID="sicht-liste-fehlt">
                Deine gespeicherte Liste ließ sich nicht laden. Schließe das Blatt und öffne es noch einmal.
              </Text>
            )}
            <Text style={styles.listeTitel}>
              {stufe === 'alle_bis_auf' ? 'Diese Personen nicht' : 'Nur diese Personen'}
              {ausnahmen.length ? `  ·  ${ausnahmen.length}` : ''}
            </Text>

            {/*
              * Henrik, 07.09.2026: "Bei „Alle bis auf"/„Niemand bis auf" fehlt
              * Suchleiste." Der Filter darunter gab es schon — `suche` wurde
              * gelesen und angewandt —, nur hatte niemand je ein Feld
              * bekommen, in das er etwas haette tippen koennen. Der Zustand
              * stand seit jeher auf dem leeren Text.
              */}
            <View style={styles.sucheFeld} {...feld('suche')}>
              <SearchBar
                value={suche}
                onChangeText={setSuche}
                {...fokus('suche')}
                placeholder={weitere ? 'Person suchen …' : 'Kontakt suchen …'}
              />
            </View>

            {liste.length === 0 && (
              <Text style={styles.leer}>
                {suche
                  ? `Für „${suche}" ist kein Kontakt dabei.`
                  : weitere
                    ? 'Noch keine Kontakte, Follower oder Gefolgten, die du hier eintragen könntest.'
                    : 'Du hast noch keine Kontakte, die du hier eintragen könntest.'}
              </Text>
            )}

            {liste.map((p) => {
              const drauf = ausnahmen.includes(p.id);
              return (
                <Druck key={p.id} style={styles.person} testID={`sicht-person-${p.id}`} onPress={() => { if (listeArt) void aendern({ person: p.id, liste: listeArt, drauf: !drauf }); }}>
                  <Avatar id={p.id} name={p.name} size={36} />
                  <Text style={styles.personName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Ionicons
                    name={drauf ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={drauf ? colors.brand : colors.border}
                  />
                </Druck>
              );
            })}
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.xl },
  stufe: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 11 },
  stufeText: { flex: 1 },
  stufeLabel: { ...typography.body, color: colors.text },
  stufeLabelAn: { fontWeight: '600', color: colors.brand },
  stufeHinweis: { ...typography.small, fontWeight: '400', color: colors.text3, marginTop: 2 },
  erstellerHinweis: { ...typography.small, fontWeight: '400', color: colors.text2, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  zusammenfassung: { ...typography.body, fontWeight: '600', color: colors.text, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  fehler: {
    ...typography.small,
    fontWeight: '600',
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  listeTitel: {
    marginHorizontal: spacing.lg,
    ...typography.small,
    color: colors.text2,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  sucheFeld: { marginBottom: spacing.sm, marginHorizontal: spacing.lg },
  leer: { ...typography.small, color: colors.text3, marginHorizontal: spacing.lg },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 8, marginHorizontal: spacing.lg },
  personName: { flex: 1, ...typography.name, color: colors.text },
}));
