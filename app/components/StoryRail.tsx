import React, { useMemo } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from './Avatar';
import { istVideo } from './Videoflaeche';
import { useFarbthema, brandGradient, colors, sizes, spacing, storyGradient, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useProfil } from '../contexts/ProfilContext';
import { Story } from '../types';

const StoryRegeln = require('../../gemeinsam/story') as typeof import('../../gemeinsam/story');

interface Props {
  stories: Story[];
  onPress: (story: Story) => void;
}

type RailStory = Story & { stumm?: boolean };
const RING = sizes.storyRing;

/**
 * Story-Leiste. Der Ring ist ein Verlauf, kein einfarbiger Rand — das ist der
 * eine Punkt, an dem eine Story-Leiste hochwertig oder selbstgebaut aussieht.
 *
 * WAS DER RING SAGT
 *
 * Henrik, 07.09.2026: "Story-Kreis-Logik (grau=gesehen, farbig=neu, ohne=keine
 * Story) fehlerhaft." Drei Zustände, und zwei davon stimmten nicht:
 *
 *  * Die eigene Kachel trug auch dann den bunten Verlauf, wenn gar nichts
 *    aufgenommen war. Bunt heißt "neu" — dort war aber nichts. Jetzt trägt sie
 *    in diesem Fall gar keinen Ring, so wie es der dritte Zustand verlangt.
 *
 *  * Die Leiste zeigte eine Kachel je STORY, nicht je Person. Wer drei Storys
 *    hatte, stand dreimal in der Reihe, und jede Kachel färbte sich für sich.
 *    Man sah dann denselben Namen einmal grau und daneben zweimal bunt —
 *    genau das Bild, an dem die Logik als kaputt auffällt. Eine Person ist
 *    jetzt eine Kachel: bunt, solange auch nur eine ihrer Storys ungesehen
 *    ist, grau erst, wenn alle gesehen sind.
 *
 * Getippt wird auf die erste ungesehene Story dieser Person — der Betrachter
 * blättert von dort aus durch die restliche Liste weiter. Gleiche Regel in
 * web/public/app.js (renderStoryRail).
 */
export const StoryRail = ({ stories, onPress }: Props) => {
  useFarbthema();
  const { users: alleNutzer } = useDaten();
  const { istStumm } = useProfil();

  const gruppen = useMemo(() => {
    const nachPerson = new Map<string, RailStory[]>();
    // Kasten 2.10: Stummgeschaltete stehen ausgegraut am Ende.
    for (const s of StoryRegeln.stummeAnsEnde(stories as RailStory[], istStumm)) {
      if (!nachPerson.has(s.userId)) nachPerson.set(s.userId, []);
      nachPerson.get(s.userId)!.push(s);
    }
    // Die Map behält die Reihenfolge des Eintragens — die eigene Kachel bleibt
    // also links, die Fremden dahinter in der Reihenfolge aus daten.ts.
    return [...nachPerson.values()].map((eigene) => {
      const ungesehen = eigene.find((s) => !s.viewed);
      return {
        story: ungesehen ?? eigene[eigene.length - 1],
        alleGesehen: !ungesehen,
        stumm: Boolean(eigene[0].stumm),
        // Ein Vorschaubild hat die Kachel, sobald irgendeine der Storys eines
        // hat: eine Person mit Story soll nie wie eine ohne aussehen.
        bild: (ungesehen ?? eigene[eigene.length - 1]).mediaUri
          ?? eigene.find((s) => s.mediaUri)?.mediaUri,
      };
    });
  }, [stories, istStumm]);

  return (
  <View style={styles.railWrap}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      {/* Nach dem Laden steht hier immer die eigene Kachel. Bis dahin hält eine unsichtbare den Platz,
          sonst rutscht alles darunter weg, während man es antippt. */}
      {!gruppen.length && (
        <View style={[styles.item, styles.platz]} aria-hidden importantForAccessibility="no-hide-descendants">
          <View style={styles.ring} />
          <Text style={styles.name} numberOfLines={1}>{'\u00A0'}</Text>
        </View>
      )}
      {gruppen.map(({ story, alleGesehen, bild, stumm }) => {
        const inner = RING - 7;
        // Der dritte Zustand: keine Story, kein Ring. Es gibt ihn nur bei der
        // eigenen Kachel — fremde stehen ohne Story gar nicht in der Leiste.
        const ohneStory = Boolean(story.own) && !bild;
        /*
         * Die eigene Kachel mit Story ist bunt (sie ist ja nie „ungesehen"
         * für einen selbst, aber sie IST da) — dieselbe Regel wie
         * StoryRegeln.ringFuer, damit Leiste und Profilring übereinstimmen.
         */
        const grau = !story.own && (alleGesehen || stumm);
        /*
         * story.name ist der kurze Name UNTER dem Ring ("Anna", "Deine
         * Story"). Die Initialen im Kreis gehören aber zur Person, sonst
         * stand dort "A" statt "AS" und bei der eigenen Story "DS" statt
         * "DU" — in der Chatliste direkt darunter steht es richtig, also
         * fiel der Unterschied sofort auf.
         */
        const person = alleNutzer[story.userId];
        const vollerName = person?.name ?? story.name;

        /*
         * Im Ring steht das Bild der Story, nicht die Initialen — so ist es
         * im Prototyp und so macht es die Website. Die App zeigte hier immer
         * den Avatar; die eigene Story mit Bild sah deshalb genauso aus wie
         * eine leere.
         *
         * Ohne Bild bleibt es beim Avatar: bei der eigenen Story ist das der
         * Zustand "noch nichts aufgenommen", bei fremden gab es noch nie ein
         * Vorschaubild.
         */
        /*
         * Kasten 15: eine Video-Story hat kein Bild für die Kachel — ein
         * <Image> mit einer .mp4-Adresse blieb leer, die Kachel sah aus wie
         * ein Loch. Dann der Avatar, wie auf der Website (storyItem).
         */
        const standbild =
          bild && story.mediaType !== 'video' && !istVideo(bild) ? bild : undefined;
        const kern = standbild ? (
          <Image
            source={{ uri: standbild }}
            style={{ width: inner - 4, height: inner - 4, borderRadius: (inner - 4) / 2 }}
          />
        ) : (
          <Avatar id={story.userId} name={vollerName} size={inner - 4} />
        );

        return (
          <Druck
            key={story.id}
            testID={`story-${story.id}`}
            style={({ pressed }) => [styles.item, stumm && styles.itemStumm, pressed && styles.itemPressed]}
            accessibilityLabel={stumm ? `${vollerName}, stummgeschaltet` : undefined}
            onPress={() => onPress(story)}
          >
            {ohneStory || grau ? (
              <View style={[styles.ring, ohneStory ? styles.ringOhne : styles.ringViewed]}>
                <View style={styles.inner}>{kern}</View>
              </View>
            ) : (
              <LinearGradient
                colors={storyGradient}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={styles.ring}
              >
                <View style={styles.inner}>{kern}</View>
              </LinearGradient>
            )}

            {/* Kasten 11.4: das Plus bleibt IMMER an der eigenen Kachel.
                Bis zum 29.09.2026 verschwand es, sobald eine Story da war —
                eine zweite ließ sich dann nicht mehr hochladen (Henrik 21.09.:
                „Nur eine Story möglich"). Die Kachel selbst öffnet die
                vorhandenen Storys, das Plus nimmt eine weitere auf. */}
            {story.own && (
              <Druck
                hitSlop={8}
                testID="story-neu"
                accessibilityLabel={ohneStory ? 'Story aufnehmen' : 'Weitere Story hinzufügen'}
                style={styles.addBadgeGriff}
                onPress={() => onPress({ ...story, id: 'eigene', mediaUri: undefined })}
              >
                <LinearGradient
                  colors={brandGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.addBadge}
                >
                  <Ionicons name="add" size={14} color={colors.white} />
                </LinearGradient>
              </Druck>
            )}

            <Text style={[styles.name, story.own && styles.nameOwn]} numberOfLines={1}>
              {story.name}
            </Text>
          </Druck>
        );
      })}
    </ScrollView>
  </View>
  );
};

const styles = themenStyles((colors) => ({
  railWrap: {
    flexGrow: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  rail: {
    gap: 15,
    paddingHorizontal: spacing.lg,
    paddingTop: 13,
    paddingBottom: 12,
  },
  item: {
    width: RING,
    alignItems: 'center',
  },
  platz: { opacity: 0 },
  itemPressed: { opacity: 0.62 },
  itemStumm: { opacity: 0.4 },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringViewed: {
    backgroundColor: colors.border,
  },
  /* Der dritte Zustand: kein Ring. Der Platz bleibt, damit die eigene Kachel
     nicht kleiner ist als die daneben und die Reihe nicht springt. */
  ringOhne: {
    backgroundColor: 'transparent',
  },
  /* Der weiße Spalt zwischen Ring und Bild — ohne ihn klebt der Verlauf am
     Gesicht und der Ring wirkt wie ein Rahmen statt wie ein Signal. */
  inner: {
    width: RING - 5,
    height: RING - 5,
    borderRadius: (RING - 5) / 2,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBadgeGriff: { position: 'absolute', right: -1, top: RING - 21, width: 21, height: 21 },
  addBadge: {
    width: 21,
    height: 21,
    borderRadius: 10.5,
    borderWidth: 2.5,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Breiter als der Ring — sonst wird „Deine Story" auf „Deine Sto…" gekürzt. */
  name: {
    width: 72,
    marginHorizontal: -4,
    textAlign: 'center',
    marginTop: 7,
    color: colors.text2,
    ...typography.small,
    fontSize: 11.5,
    letterSpacing: -0.1,
  },
  nameOwn: { color: colors.text, fontWeight: '600' },
}));
