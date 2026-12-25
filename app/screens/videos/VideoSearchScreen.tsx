import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Motiv } from '../../components/Motiv';
import { KiLabel } from '../../components/KiLabel';
import { Avatar } from '../../components/Avatar';
import { StoryAvatar } from '../../components/StoryAvatar';
import { EmptyState } from '../../components/EmptyState';
import { HilfeStattTreffer } from '../../components/HilfeKarte';
import { SearchBar } from '../../components/SearchBar';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { ExplorerZiel } from './ExplorerScreen';
import { useSupabase } from '../../contexts/SupabaseContext';
import { useProfil } from '../../contexts/ProfilContext';
import { useKachelHoehe } from '../../lib/raster';
import { nachInteresse, VORSCHAU } from '../../lib/interesse';

const Hilfe = require('../../../gemeinsam/hilfe') as typeof import('../../../gemeinsam/hilfe');
const Profilglocke = require('../../../gemeinsam/profilglocke') as typeof import('../../../gemeinsam/profilglocke');

interface Props {
  profilglockenSuchen?: boolean;
  profilZurueck?: () => void;
  onOpenProfile: (userId: string) => void;
  /** Oeffnet die Seite zu einem Hashtag, Standort oder Sound. */
  onOpenExplorer: (ziel: ExplorerZiel) => void;
  /**
   * Einen Treffer oeffnen.
   *
   * Bis zum 02.09.2026 gab jede Kachel hier nur einen Hinweistext aus —
   * „Reel oeffnet im Hochformat", „Beitrag oeffnet im Feed" — und nichts
   * oeffnete sich. Auf der Website fuehrten dieselben Kacheln laengst
   * irgendwohin (`data-openvideo`, `data-openpost`).
   *
   * Ein Querformat-Video hat einen eigenen Bildschirm und laesst sich direkt
   * ansteuern; Reels und Beitraege leben in ihren Feeds. Deshalb dieselbe
   * Weiche wie bei einer Mitteilung: der Bereich wird gewechselt, nicht ein
   * einzelner Eintrag aufgeschlagen.
   */
  onOpenEintrag: (art: 'reel' | 'clip' | 'beitrag', id: string) => void;

  onNotice: (message: string) => void;
}

const compact = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.', ',')}k` : String(n);

const Section = ({ title, children, onTitlePress }: { title: string; children: React.ReactNode; onTitlePress?: () => void }) => {
  useFarbthema();
  return (
    <View style={styles.section}>
      <Druck style={styles.sectionHeadPress} onPress={onTitlePress} disabled={!onTitlePress}>
        <Text style={styles.sectionHead}>{title} →</Text>
      </Druck>
      {children}
    </View>
  );
};

const Row = ({
  id,
  icon,
  title,
  sub,
  onPress,
  ki,
}: {
  /*
   * Ohne id ist die Zeile eine Kategorie (Ort, Musik) und keine Aufnahme —
   * dann gibt es keine Motivfläche, sondern die gedämpfte Markenfarbe. Sonst
   * sähen Orte und Musik aus wie Vorschaubilder, die nicht geladen haben.
   */
  id?: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  sub: string;
  onPress: () => void;
  /** G15-5: KI-gekennzeichnete Aufnahme. */
  ki?: boolean;
}) => {
  useFarbthema();
  return (
    <Druck style={styles.row} onPress={onPress}>
      <View style={[styles.rowThumb, !id && styles.rowThumbKategorie]}>
        {id ? (
          <Motiv id={id} icon={icon} iconSize={18} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        ) : (
          <Ionicons name={icon} size={18} color={colors.brand} />
        )}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
        {ki ? <KiLabel art="zeile" /> : null}
      </View>
    </Druck>
  );
};

/**
 * Prototyp-Frame "Video - Suche": Explorer mit den Abschnitten Reels,
 * Querformat, Beiträge, Profile, Hashtags, Standorte und Sounds.
 */
export const VideoSearchScreen = ({ onOpenProfile, onOpenExplorer, onOpenEintrag, onNotice, profilZurueck, profilglockenSuchen }: Props) => {
  useFarbthema();
  const { hashtags: alleHashtags, places: alleOrte, posts: alleBeitraege, sounds: alleSounds, users: alleNutzer, videos: alleVideos } = useDaten();
  const kachelHoehe = useKachelHoehe();
  // Eigene Aufnahmen sollen auch ueber die Suche zu finden sein.
  const { clips, eigeneBeitraege, eigeneVideos, folgtPerson } = useProfil();
  const { supabase } = useSupabase();
  const { ichId, neuLaden } = useDaten();
  const [glocken, setGlocken] = useState<string[] | null>(null);
  const [glockenFehler, setGlockenFehler] = useState('');
  const [glockenAbruf, setGlockenAbruf] = useState(0);
  const glockeLaeuft = useRef(new Set<string>());
  useEffect(() => {
    if (!profilglockenSuchen || !supabase || !ichId) return;
    let aktiv = true;
    setGlocken(null);
    setGlockenFehler('');
    Profilglocke.laden(supabase, ichId).then((ids) => {
      if (aktiv) setGlocken(ids);
    }).catch(() => {
      if (aktiv) setGlockenFehler('Die Profilglocken konnten nicht geladen werden.');
    });
    return () => { aktiv = false; };
  }, [profilglockenSuchen, supabase, ichId, glockenAbruf]);

  const glockeUmschalten = async (id: string) => {
    if (!supabase || !ichId || !glocken || glockeLaeuft.current.has(id)) return;
    const an = !glocken.includes(id);
    glockeLaeuft.current.add(id);
    setGlockenFehler('');
    try {
      await Profilglocke.setzen(supabase, ichId, id, an);
      setGlocken((stand) => an ? [...(stand ?? []), id] : stand?.filter((ziel) => ziel !== id) ?? []);
      void neuLaden();
    } catch {
      setGlockenFehler('Die Glocke konnte nicht geändert werden.');
    } finally {
      glockeLaeuft.current.delete(id);
    }
  };

  const [query, setQuery] = useState('');
  const filterArt = profilZurueck ? 'people' : 'alle';

  const allResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hit = (text: string) => !q || text.toLowerCase().includes(q);

  /*
   * Handbuch: gesucht wird auch nach Musik und Titel, nicht nur nach
   * Beschreibung und Name. Ein Reel mit dem Sound „Sommerhit" war bis zum
   * 02.09.2026 nur ueber den Sound-Abschnitt zu finden, nicht ueber die
   * Suche selbst — obwohl die Musik unter jedem Reel steht.
   *
   * Untertitel bleiben aussen vor, und zwar nicht aus Nachlaessigkeit:
   * `posts.untertitel` ist ein Ja/Nein, kein Text. Nach etwas zu suchen, das
   * nirgends gespeichert ist, ginge nicht — dafuer braeuchte es erst
   * Untertiteltexte in der Datenbank.
   */
    const gefolgt = (e: { userId: string }) => folgtPerson(e.userId);
    // Gezielt geöffnete Fremdbeiträge (nurEinzeln) gehören nicht in die Suche.
    return {
      reels: nachInteresse(
        [...eigeneVideos, ...alleVideos].filter(
          (v) => !v.nurEinzeln && (hit(v.description) || hit(v.music ?? '') || hit(alleNutzer[v.userId]?.name ?? ''))
        ),
        (v) => v.likes,
        gefolgt
      ),
      clips: nachInteresse(
        clips.filter((c) => !c.nurEinzeln && (hit(c.title) || hit(alleNutzer[c.userId]?.name ?? ''))),
        (c) => c.views,
        gefolgt
      ),
      posts: nachInteresse(
        [...eigeneBeitraege, ...alleBeitraege].filter(
          (p) => !p.nurEinzeln && (hit(p.description) || hit(p.music ?? '') || hit(alleNutzer[p.userId]?.name ?? ''))
        ),
        (p) => p.likes,
        gefolgt
      ),
      people: nachInteresse(
        Object.values(alleNutzer).filter((u) => u.id !== 'me' && (hit(u.name) || hit(u.handle))),
        () => 0,
        (u) => folgtPerson(u.id)
      ),
      tags: nachInteresse(alleHashtags.filter((h) => hit(h.tag)), (h) => h.posts),
      places: nachInteresse(alleOrte.filter((p) => hit(p.name)), (p) => p.posts),
      sounds: nachInteresse(alleSounds.filter((s) => hit(s.title) || hit(s.artist)), (s) => s.uses),
    };
  }, [query, clips, eigeneBeitraege, eigeneVideos, folgtPerson, alleHashtags, alleOrte, alleBeitraege, alleSounds, alleNutzer, alleVideos]);

  /*
   * Die Vorschau zeigt je Kategorie nur die ersten fuenf; alles Weitere
   * steht hinter der Ueberschrift. Gezaehlt wird trotzdem die volle Liste,
   * sonst meldete die Seite "Nichts gefunden", wo es Treffer gibt.
   */
  const vorschau = (liste: any[]) => liste.slice(0, VORSCHAU);
  const result = useMemo(() => {
    if (filterArt === 'alle') {
      return Object.fromEntries(
        Object.entries(allResults).map(([k, v]) => [k, vorschau(v)])
      ) as typeof allResults;
    }
    const filtered = { reels: [], clips: [], posts: [], people: [], tags: [], places: [], sounds: [] };
    (filtered as any)[filterArt] = allResults[filterArt as keyof typeof allResults];
    return filtered as typeof allResults;
  }, [allResults, filterArt]);

  const total = Object.values(result).reduce((sum, list) => sum + list.length, 0);

  return (
    <View style={styles.screen}>
      <View style={styles.head}>
        {profilZurueck && (
          <View style={styles.profilKopf}>
            <Druck onPress={profilZurueck} accessibilityRole="button" accessibilityLabel="Zurück zu den Einstellungen"
              style={styles.profilZurueck}>
              <Ionicons name="chevron-back" size={24} color={colors.brand} />
            </Druck>
            <Text style={styles.profilTitel} accessibilityRole="header">Profile</Text>
          </View>
        )}
        {!!glockenFehler && <Text accessibilityRole="alert" style={styles.rowSub}>{glockenFehler}</Text>}
        {profilglockenSuchen && !glocken && !!glockenFehler && (
          <Druck onPress={() => setGlockenAbruf((n) => n + 1)} style={styles.glocke}>
            <Text style={styles.glockeText}>Erneut versuchen</Text>
          </Druck>
        )}
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={profilZurueck ? "Profile suchen" : "Suche nach Videos, Musik, Profilen, #Hashtags"}
        />
      </View>

      {Hilfe.istKrise(query) ? <HilfeStattTreffer /> : total === 0 ? (
        <EmptyState icon="search-outline" title="Nichts gefunden" text={`Für „${query}" gibt es keinen Treffer.`} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {result.reels.length > 0 && (
            <Section title="Reels" onTitlePress={() => onOpenExplorer({ art: 'reels', wert: '', suche: query })}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reelRow}>
                {result.reels.map((v) => (
                  <Druck key={v.id} style={styles.reel} onPress={() => onOpenEintrag('reel', v.id)}>
                    <Motiv id={v.id} bild={v.standbild ?? v.mediaUri} icon="phone-portrait-outline" iconSize={26} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
                    {v.kiGeneriert ? <KiLabel art="kachel" /> : null}
                    {/*
                      Der Name gehoert unten auf eine dunkle Leiste, nicht
                      mittig aufs Bild. Graue Schrift auf einem hellen Foto
                      war nicht zu lesen — und mitten auf dem Motiv verdeckte
                      sie genau das, was die Kachel zeigen soll. Der Explorer
                      macht es an derselben Stelle schon so.
                    */}
                    <Text style={styles.reelName} numberOfLines={1}>
                      {alleNutzer[v.userId]?.name ?? ''}
                    </Text>
                  </Druck>
                ))}
              </ScrollView>
            </Section>
          )}

          {result.clips.length > 0 && (
            <Section title="Querformat" onTitlePress={() => onOpenExplorer({ art: 'querformat', wert: '', suche: query })}>
              {result.clips.map((c) => (
                <Row
                  key={c.id}
                  id={c.id}
                  icon="tv-outline"
                  title={c.title}
                  ki={c.kiGeneriert}
                  // Ohne Laufzeit kein Trennpunkt. Bei einem Livestream stand
                  // dort "Test Nutzer ·" und dahinter nichts.
                  sub={[alleNutzer[c.userId]?.name, c.art === 'live' ? 'LIVE' : c.duration]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => onOpenEintrag('clip', c.id)}
                />
              ))}
            </Section>
          )}

          {result.posts.length > 0 && (
            <Section title="Beiträge" onTitlePress={() => onOpenExplorer({ art: 'beitraege', wert: '', suche: query })}>
              <View style={styles.grid}>
                {result.posts.map((p) => (
                  <Druck key={p.id} style={[styles.gridItem, { height: kachelHoehe }]} onPress={() => onOpenEintrag('beitrag', p.id)}>
                    <Motiv id={p.id} bild={p.standbild ?? p.mediaUri} icon="image-outline" iconSize={20} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
                    {p.kiGeneriert ? <KiLabel art="kachel" /> : null}
                  </Druck>
                ))}
              </View>
            </Section>
          )}

          {result.people.length > 0 && (
            <Section title="Profile" onTitlePress={profilZurueck ? undefined : () => onOpenExplorer({ art: 'profile', wert: '', suche: query })}>
              {result.people.map((u) => {
                const an = glocken?.includes(u.id);
                const label = an ? 'Glocke deaktivieren' : 'Glocke aktivieren';
                const brauchtFolge = u.privat && !folgtPerson(u.id);
                return (
                  <View key={u.id} style={styles.profilTreffer}>
                    <Druck style={styles.profilTrefferName} onPress={() => onOpenProfile(u.id)}>
                      <StoryAvatar id={u.id} name={u.name} size={48} bereich="videos" onPressOhneStory={() => onOpenProfile(u.id)} />
                      <View style={styles.rowText}>
                        <Text style={styles.rowTitle}>{u.name}</Text>
                        <Text style={styles.rowSub}>{u.handle}</Text>
                      </View>
                    </Druck>
                    {profilglockenSuchen && glocken && brauchtFolge && !an && (
                      <Text style={styles.rowSub}>Mitteilungen nach angenommener Folge</Text>
                    )}
                    {profilglockenSuchen && glocken && (!brauchtFolge || an) && (
                      <Druck style={styles.glocke} accessibilityRole="button"
                        accessibilityLabel={`${label}: ${u.name}`} onPress={() => void glockeUmschalten(u.id)}>
                        <Text style={styles.glockeText}>{label}</Text>
                      </Druck>
                    )}
                  </View>
                );
              })}
            </Section>
          )}

          {result.tags.length > 0 && (
            <Section title="# Hashtags" onTitlePress={() => onOpenExplorer({ art: 'hashtag', wert: '#', suche: query })}>
              <View style={styles.tags}>
                {result.tags.map((h) => (
                  <Druck key={h.tag} style={styles.tag} onPress={() => onOpenExplorer({ art: 'hashtag', wert: h.tag })}>
                    <Text style={styles.tagText}>
                      {h.tag} · {compact(h.posts)}
                    </Text>
                  </Druck>
                ))}
              </View>
            </Section>
          )}

          {result.places.length > 0 && (
            <Section title="Standorte" onTitlePress={() => onOpenExplorer({ art: 'standort', wert: '', suche: query })}>
              {result.places.map((p) => (
                <Row
                  key={p.id}
                  icon="location-outline"
                  title={p.name}
                  sub={`${compact(p.posts)} Beiträge`}
                  onPress={() => onOpenExplorer({ art: 'standort', wert: p.id })}
                />
              ))}
            </Section>
          )}

          {result.sounds.length > 0 && (
            <Section title="Sounds" onTitlePress={() => onOpenExplorer({ art: 'sound', wert: '', suche: query })}>
              {result.sounds.map((s) => {
                const sound = s as any;
                return (
                  <Row
                    key={sound.id}
                    icon="musical-notes-outline"
                    title={sound.title}
                    sub={`${sound.artist} · ${compact(sound.uses)} Videos`}
                    onPress={() => onOpenExplorer({ art: 'sound', wert: sound.id })}
                  />
                );
              })}
            </Section>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  head: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  profilTreffer: { marginHorizontal: spacing.lg, paddingVertical: spacing.xs, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  profilTrefferName: { minWidth: 140, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  glocke: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.brandSoft },
  glockeText: { ...typography.preview, color: colors.brand },
  profilKopf: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  profilZurueck: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  profilTitel: { ...typography.h2, color: colors.text },
  content: { paddingBottom: spacing.xl },
  section: { paddingBottom: spacing.sm },
  sectionHead: {
    ...typography.h3,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  sectionHeadPress: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  reelRow: { gap: spacing.md, paddingHorizontal: spacing.lg },
  reel: {
    width: 116,
    height: 190,
    borderRadius: radius.md,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    overflow: 'hidden',
  },
  reelName: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 7,
    ...typography.tiny,
    color: colors.white,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
  },
  rowThumb: {
    width: 56,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowThumbKategorie: { backgroundColor: colors.brandSoft },
  rowText: { flex: 1 },
  rowTitle: { ...typography.message, fontWeight: '600', color: colors.text },
  rowSub: { ...typography.small, color: colors.text3, marginTop: 2 },
  /* 3 × 33 % plus zwei Lücken von je 2px sind breiter als die Zeile - das
     dritte Feld rutscht um. Abstand deshalb über einen Rand in
     Hintergrundfarbe, dann bleibt die Breite exakt ein Drittel. */
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridItem: {
    width: '33.333%',
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg },
  tag: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  tagText: { ...typography.small, color: colors.brand, fontWeight: '600' },
}));
