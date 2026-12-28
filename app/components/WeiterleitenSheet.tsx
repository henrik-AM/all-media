/**
 * Eine Nachricht in andere Chats weiterleiten.
 *
 * Gewählt werden Chats, nicht Personen. Das ist der Unterschied zum
 * TeilenSheet, das einen Beitrag an Profile schickt und dafür erst einen
 * Chat sucht oder anlegt: hier gibt es die Chats schon, und eine Gruppe ist
 * ein gültiges Ziel — an sie ließe sich über eine Personenliste gar nicht
 * weiterleiten.
 *
 * Mehrere Ziele auf einmal, weil Weiterleiten fast immer heißt: dasselbe an
 * zwei oder drei Stellen. Einzeln wäre es dreimal derselbe Weg.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { Chat } from '../types';

interface Props {
  visible: boolean;
  /** Alle Chats, in die weitergeleitet werden kann. */
  chats: Chat[];
  /** Der Chat, in dem die Nachricht steht — als Ziel sinnlos. */
  ausserId?: string;
  /** Warum dieser Chat gerade kein Ziel ist; null heißt: wählbar. */
  gesperrtWeil?: (chat: Chat) => string | null;
  onClose: () => void;
  onWeiterleiten: (chatIds: string[]) => void;
}

export const WeiterleitenSheet = ({
  visible,
  chats,
  ausserId,
  gesperrtWeil,
  onClose,
  onWeiterleiten,
}: Props) => {
  useFarbthema();
  const [angetippt, setGewaehlt] = useState<string[]>([]);

  const ziele = chats.filter((c) => c.id !== ausserId);
  // Ein inzwischen gesperrter Chat (abgelehnt, verlassen) fällt heraus und hält die übrigen nicht auf.
  const gewaehlt = angetippt.filter((id) => ziele.some((c) => c.id === id && !gesperrtWeil?.(c)));

  const umschalten = (id: string) =>
    setGewaehlt((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));

  // Zwei schnelle Tipps sind ein Weiterleiten: gesperrt, bis das Blatt neu aufgeht.
  const gesendet = useRef(false);
  useEffect(() => { gesendet.current = false; }, [visible]);
  const senden = () => {
    if (gesendet.current) return;
    gesendet.current = true;
    onWeiterleiten(gewaehlt);
    setGewaehlt([]);
  };

  return (
    <SheetRahmen
      visible={visible}
      title="Weiterleiten"
      onClose={() => {
        setGewaehlt([]);
        onClose();
      }}
      hoch
      fuss={
        <Druck
          style={[styles.knopf, !gewaehlt.length && styles.knopfAus]}
          disabled={!gewaehlt.length}
          onPress={senden}
        >
          <Ionicons name="arrow-redo" size={17} color={colors.white} />
          <Text style={styles.knopfText}>
            {gewaehlt.length
              ? `An ${gewaehlt.length} ${gewaehlt.length === 1 ? 'Chat' : 'Chats'} weiterleiten`
              : 'Wähle mindestens einen Chat'}
          </Text>
        </Druck>
      }
    >
      <ScrollView contentContainerStyle={styles.inhalt}>
        {ziele.length === 0 && (
          <Text style={styles.leer}>Es gibt keinen anderen Chat, in den das gehen könnte.</Text>
        )}
        {ziele.map((c) => {
          const an = gewaehlt.includes(c.id);
          const grund = gesperrtWeil?.(c) ?? null;
          return (
            <Druck
              key={c.id}
              style={[styles.zeile, !!grund && styles.zeileAus]}
              disabled={!!grund}
              onPress={() => umschalten(c.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: an, disabled: !!grund }}
              accessibilityLabel={grund ? `${c.name}, ${grund}` : c.name}
              testID={`weiterleiten-${c.id}`}
            >
              <Avatar id={c.userId ?? c.id} name={c.name} size={38} group={c.isGroup} />
              <View style={styles.mitte}>
                <Text style={styles.name} numberOfLines={1}>
                  {c.name}
                </Text>
                {grund ? <Text style={styles.grund} numberOfLines={2}>{grund}</Text> : null}
              </View>
              <Ionicons
                name={an ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={an ? colors.brand : colors.border}
              />
            </Druck>
          );
        })}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  leer: { ...typography.small, color: colors.text2, paddingVertical: spacing.md },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 9 },
  zeileAus: { opacity: 0.55 },
  mitte: { flex: 1 },
  name: { ...typography.name, color: colors.text },
  grund: { ...typography.small, color: colors.text2 },
  knopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.brand,
    paddingVertical: 13,
    borderRadius: radius.pill,
  },
  knopfAus: { backgroundColor: colors.border },
  knopfText: { ...typography.name, color: colors.white },
}));
