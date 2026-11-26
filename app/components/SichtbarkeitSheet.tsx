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

import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { SearchBar } from './SearchBar';
import { SheetRahmen } from './SheetRahmen';
import { Schalter } from './Schalter';
import { AuswahlZeile, Gruppentitel, Karte } from './EinstellungBausteine';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { SichtbarkeitStufe } from '../lib/aktionen';

/*
 * Die Stufen kommen aus gemeinsam/sichtbarkeit.js — die Website liest
 * dieselbe Liste. Seit Kasten 19 (01.10.2026) gibt es bei den Likes
 * zusätzlich „Nur Follower“; welche Stufe wo angeboten wird, entscheidet
 * `stufenFuer(bereich)`, nicht dieses Blatt.
 */
const Sichtbarkeit = require('../../gemeinsam/sichtbarkeit') as typeof import('../../gemeinsam/sichtbarkeit');

interface Props {
  visible: boolean;
  titel: string;
  /*
   * Kasten 19: der Bereich, um den es geht. Ohne ihn gäbe es nur die vier
   * Grundstufen; mit `likes` kommt „Nur Follower“ dazu und unter jeder Stufe
   * der Satz, dass der Ersteller das Like immer sieht.
   */
  bereich?: string;
  stufe: SichtbarkeitStufe;
  ausnahmen: string[];
  onStufe: (stufe: SichtbarkeitStufe) => void;
  onAusnahme: (userId: string) => void;
  onClose: () => void;
  /*
   * Nur bei der Story-Sichtbarkeit gesetzt. Das Handbuch haengt den Zusatz
   * „Jeder -> Story auch in Videos teilen" ausdruecklich an die Stufe
   * „Jeder" — deshalb steht er hier unter der Wahl und nicht als eigene
   * Zeile in den Einstellungen: dort waere nicht zu sehen, wovon er abhaengt.
   */
  inVideos?: boolean;
  onInVideos?: (an: boolean) => void;
  /*
   * Kasten 9.1 (28.09.2026): Personen, die zusaetzlich zu den
   * Messenger-Kontakten zur Wahl stehen. Bei den Likes sind das Follower und
   * Gefolgte — genau die Menschen, die „Gefällt …“ ueberhaupt zu sehen
   * bekommen (Schema 65 zeigt den Namen nur Leuten, die einem folgen). Mit
   * Kontakten allein liess sich ein Follower, der kein Kontakt ist, gar
   * nicht ausnehmen.
   */
  weitere?: string[];
}

export const SichtbarkeitSheet = ({
  visible,
  titel,
  bereich,
  stufe,
  ausnahmen,
  onStufe,
  onAusnahme,
  onClose,
  inVideos,
  onInVideos,
  weitere,
}: Props) => {
  useFarbthema();
  const { contacts, users } = useDaten();
  const [suche, setSuche] = useState('');

  const brauchtListe = Sichtbarkeit.brauchtListe(stufe);
  const stufen = Sichtbarkeit.stufenFuer(bereich ?? '');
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
    ...ausnahmen
      .filter((id) => !kontaktIds.has(id) && !zusatz.includes(id) && users[id])
      .map((id) => ({ id, name: users[id]!.name })),
  ]
    .filter((k) => !suche || k.name.toLowerCase().includes(suche.toLowerCase()))
    .sort((a, b) => {
      const ad = ausnahmen.includes(a.id) ? 0 : 1;
      const bd = ausnahmen.includes(b.id) ? 0 : 1;
      return ad !== bd ? ad - bd : a.name.localeCompare(b.name);
    });

  return (
    <SheetRahmen visible={visible} title={titel} onClose={onClose} hoch={brauchtListe}>
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        {/*
          * Kasten 19.1 (Henrik, 01.10.2026): „Der Besitzer des Beitrages darf
          * immer sehen, wer seinen Beitrag geliked hat. Die Regelung zählt nur
          * für die Öffentlichkeit.“ Das steht hier über allen Stufen, damit
          * „Niemand“ nicht als „auch der Ersteller nicht“ gelesen wird.
          */}
        {istLikes && (
          <Text style={styles.erstellerHinweis}>{Sichtbarkeit.LIKES_ERSTELLER_HINWEIS}</Text>
        )}
        {/* Kasten E16-1.5: dasselbe Auswahlmuster wie jede andere „eine aus mehreren“-Einstellung. */}
        <Gruppentitel>Wer darf das?</Gruppentitel>
        <Karte>
          {stufen.map((st, nr) => (
            <AuswahlZeile
              key={st.key}
              label={st.label}
              hinweis={st.hinweis}
              gewaehlt={st.key === stufe}
              onPress={() => onStufe(st.key)}
              letzte={nr === stufen.length - 1}
              testID={`stufe-${st.key}`}
            />
          ))}
        </Karte>

        {/*
          * Der Zusatz zur Stufe „Jeder". Er steht auch dann da, wenn eine
          * andere Stufe gewaehlt ist — sonst wuesste niemand, dass es ihn
          * gibt —, ist dann aber abgeblendet und nicht bedienbar. Die
          * Datenbank nimmt ihn beim Stufenwechsel selbst zurueck (Schema 30).
          */}
        {onInVideos && (
          <Druck
            style={styles.zusatz}
            onPress={() => onInVideos(!inVideos)}
            // Nach Runde 3: eine bedienbare Fläche mit Name, Zustand und echter Sperre.
            disabled={stufe !== 'alle'}
            accessibilityRole="switch"
            accessibilityLabel="Story auch in Videos teilen"
            accessibilityState={{ checked: !!inVideos && stufe === 'alle', disabled: stufe !== 'alle' }}
          >
            <View style={styles.stufeText}>
              <Text style={[styles.stufeLabel, stufe !== 'alle' && styles.zusatzAus]}>
                Story auch in Videos teilen
              </Text>
              <Text style={styles.stufeHinweis}>
                {stufe === 'alle'
                  ? 'Deine Story erscheint dann auch bei Profilen, die dir folgen.'
                  : 'Nur bei „Alle" möglich.'}
              </Text>
            </View>
            {/* E16-1.2 (Gegenprüfung R2): derselbe Grau-Grün-Schalter, außerhalb von „Alle“ gesperrt. */}
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Schalter value={!!inVideos && stufe === 'alle'} onValueChange={() => {}} disabled={stufe !== 'alle'} />
            </View>
          </Druck>
        )}

        {brauchtListe && (
          <>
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
            <View style={styles.sucheFeld}>
              <SearchBar
                value={suche}
                onChangeText={setSuche}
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
                <Druck key={p.id} style={styles.person} onPress={() => onAusnahme(p.id)}>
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
  zusatz: {
    marginHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 11,
    marginTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  zusatzAus: { color: colors.text3 },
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
