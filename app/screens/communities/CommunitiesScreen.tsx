import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { EmptyState } from '../../components/EmptyState';
import { FilterPille, FilterPillen } from '../../components/FilterPillen';
import { SearchBar } from '../../components/SearchBar';
import { Avatar } from '../../components/Avatar';
import { PersonenVorschlaege } from '../../components/PersonenVorschlaege';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useProfil } from '../../contexts/ProfilContext';
import { Community } from '../../types';

// Kasten 28/15: dieselbe Meldung wie auf der Community-Seite und der Website.
const Beitritt = require('../../../gemeinsam/beitritt') as typeof import('../../../gemeinsam/beitritt');

/*
 * Henrik: "Home zeigt nur Communitys, denen der Nutzer bereits beigetreten
 * ist." Nicht beigetretene stehen unter Suchen (Kasten 28/3.2).
 *
 * Kasten 28/13 (Prototyp „Communitys - Home“): darüber Alle | Öffentlich |
 * Privat. Gleiche Regel auf der Website (renderCommunities).
 */
type Filter = 'alle' | 'oeffentlich' | 'privat';

const FILTERS: FilterPille<Filter>[] = [
  { key: 'alle', label: 'Alle' },
  { key: 'oeffentlich', label: 'Öffentlich' },
  { key: 'privat', label: 'Privat' },
];

interface Props {
  onOpenCommunity: (community: Community) => void;
  onNotice: (message: string) => void;
  /** Neue Community erstellen (Plus-Button oben rechts). */
  onCreateChannel?: () => void;
  /** Kasten 23: eine Karte unter „Personen, die du kennen könntest" angetippt. */
  onOpenProfile?: (userId: string) => void;
}

export const CommunitiesScreen = ({ onOpenCommunity, onNotice, onCreateChannel, onOpenProfile }: Props) => {
  useFarbthema();
  const { communities, kanalBeitreten, kanalGelesen } = useProfil();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('alle');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const passt = (c: Community) =>
      !q || c.name.toLowerCase().includes(q) || c.topic.toLowerCase().includes(q);

    return communities.filter(
      (c) =>
        c.joined &&
        passt(c) &&
        (filter === 'alle' || (filter === 'privat') === (c.visibility === 'private'))
    );
  }, [communities, query, filter]);

  const toggleJoin = async (community: Community) => {
    const vorher = Beitritt.zustand(community);
    const grund = await kanalBeitreten(community.id);
    onNotice(grund ?? Beitritt.meldung(vorher, community.name));
  };

  const open = (community: Community) => {
    if (!community.joined) {
      onNotice('Tritt der Community zuerst bei');
      return;
    }
    kanalGelesen(community.id);
    onOpenCommunity(community);
  };

  const renderCommunity = ({ item }: { item: Community }) => (
    <Druck
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      onPress={() => open(item)}
      testID={`community-${item.id}`}
    >
      {/*
        Frueher eine Flaeche in einer von acht Farben - als einzige Stelle der
        App, die den Wechsel auf Verlaeufe nicht mitgemacht hat. Neben der
        Community-Uebersicht im Profil, wo laengst Verlaeufe stehen, sah das
        aus wie zwei verschiedene Apps.
      */}
      <Avatar id={item.id} name={item.name} size={52} ecke={radius.lg} bild={item.bild} />

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          {item.visibility === 'private' && (
            <Ionicons name="lock-closed" size={13} color={colors.text3} />
          )}
        </View>
        <Text style={styles.topic} numberOfLines={1}>
          {item.topic}
        </Text>
        <Text style={styles.members}>{item.members.toLocaleString('de-DE')} Mitglieder</Text>
      </View>

      <View style={styles.actions}>
        {item.unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{item.unreadCount}</Text>
          </View>
        )}
        <Druck
          style={[styles.join, item.joined && styles.joinActive]}
          onPress={() => toggleJoin(item)}
          testID={`community-beitritt-${item.id}`}
        >
          <Text style={[styles.joinText, item.joined && styles.joinTextActive]}>
            {item.joined ? 'Gefolgt' : 'Beitreten'}
          </Text>
        </Druck>
      </View>
    </Druck>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Suche hier nach deinen Communitys..."
        />
        {onCreateChannel && (
          <>
            <Druck testID="community-neu" style={styles.plusButton} onPress={onCreateChannel} hitSlop={8}>
              <Ionicons name="add-outline" size={24} color={colors.text} />
            </Druck>
            <Druck style={styles.moreButton} onPress={() => {}} hitSlop={8}>
              <Ionicons name="ellipsis-vertical" size={20} color={colors.text} />
            </Druck>
          </>
        )}
      </View>
      <FilterPillen pillen={FILTERS} aktiv={filter} onChange={setFilter} />

      <FlatList
        data={visible}
        renderItem={renderCommunity}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        /*
         * Kasten 23: „Personen, die du kennen könntest" über den eigenen
         * Communitys — nicht während einer Suche, die gilt den Communitys.
         * Gegenstück: renderCommunities() in web/public/app.js.
         */
        ListHeaderComponent={
          query.trim() ? undefined : (
            <PersonenVorschlaege bereich="communitys" onOpenProfile={onOpenProfile} onNotice={onNotice} />
          )
        }
        ListEmptyComponent={
          <EmptyState
            icon="people-outline"
            title={
              query
                ? 'Keine Community gefunden'
                : filter === 'alle'
                  ? 'Noch keiner Community beigetreten'
                  : filter === 'privat'
                    ? 'Keine private Community'
                    : 'Keine öffentliche Community'
            }
            text={
              query
                ? `Für „${query}" wurde nichts gefunden.`
                : 'Unter „Suchen" findest du Communitys zum Beitreten.'
            }
          />
        }
      />
    </View>
  );
};

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: 14, paddingBottom: 10, gap: spacing.sm },
  plusButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  moreButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { marginBottom: spacing.md, color: colors.text, ...typography.title },


  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  rowPressed: { backgroundColor: colors.surface2 },
  body: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, color: colors.text, ...typography.name },
  topic: { marginTop: 2, color: colors.text2, ...typography.preview },
  members: { marginTop: 2, color: colors.text3, ...typography.small },

  actions: { alignItems: 'flex-end', gap: 6 },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.white, fontSize: 11.5, fontWeight: '700' },
  join: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.brand },
  joinActive: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  joinText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  joinTextActive: { color: colors.text2 },
}));
