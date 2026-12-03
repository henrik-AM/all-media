/**
 * Einstellungen → „Blockierte Kontakte" / „Blockierte Profile" —
 * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6).
 *
 * Henrik (Q27): „Füge bei dem Punkt ‚blockierte Kontakte' die Optionen
 * hinzu, Kontakte zu blockieren, direkt in der Einstellung Seite."
 *
 *   bereich null        Datenschutz: alle Sperren, je Person Bereichs-Chips
 *   bereich messenger   Messenger: nur Messenger-Sperren, Suche in Kontakten
 *   bereich videos      Videos: nur Videos-Sperren, Profilsuche
 *   bereich communitys  Communitys: nur Communitys-Sperren, Profilsuche
 *
 * Oben „Person blockieren" mit Suche; eine Auswahl oder ein Eintrag der
 * Liste öffnet das Blatt „<Name> blockieren" — an Stelle dieses Blatts, kein
 * zweites Modal darüber (iOS zeigt es sonst nicht).
 *
 * Gegenstück auf der Website: openBlockierteListe() in web/public/app.js.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { SearchBar } from './SearchBar';
import { SheetRahmen } from './SheetRahmen';
import { Gruppentitel, Hinweis } from './EinstellungBausteine';
import { BlockierenSheet } from './BlockierenSheet';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useProfil } from '../contexts/ProfilContext';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from '../lib/aktionen';
import type { BlockBereich } from '../../gemeinsam/blockieren';

const BlockRegel = require('../../gemeinsam/blockieren') as typeof import('../../gemeinsam/blockieren');

interface Props {
  titel: string;
  /** null = alle Bereiche (Datenschutz). */
  bereich: BlockBereich | null;
  onClose: () => void;
  onNotice: (text: string) => void;
}

interface Person {
  id: string;
  name: string;
  handle?: string;
}

export const BlockierteListeSheet = ({ titel, bereich, onClose, onNotice }: Props) => {
  useFarbthema();
  const { users, contacts, ichId } = useDaten();
  const { supabase } = useSupabase();
  const { blockiertIn } = useProfil();

  const [suche, setSuche] = useState('');
  const [treffer, setTreffer] = useState<Person[]>([]);
  const [sucheFehler, setSucheFehler] = useState('');
  const [sucht, setSucht] = useState(false);
  const [namen, setNamen] = useState<Record<string, { name: string; handle: string }>>({});
  const [namenFehler, setNamenFehler] = useState(false);
  const [ziel, setZiel] = useState<{ id: string; name: string; einstieg: BlockBereich } | null>(null);
  const sucheNr = useRef(0);

  // Wer in diesem Bereich (bzw. irgendwo) blockiert ist — aus blockiertIn, nicht aus dem Bestand.
  const ids = useMemo(
    () => Object.keys(blockiertIn).filter((id) => (bereich ? (blockiertIn[id] ?? []).includes(bereich) : true)),
    [blockiertIn, bereich]
  );

  // Namen der Blockierten außerhalb der geladenen 500 nachholen.
  const fehlend = ids.filter((id) => !users[id] && !namen[id]);
  const fehlendSchluessel = fehlend.join(',');
  useEffect(() => {
    if (!fehlend.length || !supabase) return;
    let weg = false;
    Aktion.blockiertNamen(supabase, fehlend)
      .then((n) => {
        if (weg) return;
        // Wen die Regeln verbergen, bekommt einen leeren Eintrag — dann nicht erneut fragen.
        const voll: Record<string, { name: string; handle: string }> = {};
        for (const id of fehlend) voll[id] = n[id] ?? { name: '', handle: '' };
        setNamen((prev) => ({ ...prev, ...voll }));
      })
      .catch((e: any) => {
        console.error('Blockierte: Namen laden fehlgeschlagen:', e?.message ?? e);
        if (!weg) setNamenFehler(true);
      });
    return () => {
      weg = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fehlendSchluessel, supabase]);

  const nameVon = (id: string) => users[id]?.name || namen[id]?.name || 'Unbekanntes Profil';

  /*
   * Suche: im Messenger die eigenen Kontakte (wen man dort blockiert, hat
   * man als Kontakt), sonst die Profilsuche in der ganzen Datenbank wie
   * unter Communitys (personenSuchen), Kontakte mit passendem Namen zuerst.
   */
  const q = suche.trim().toLowerCase();
  const kontaktTreffer: Person[] = useMemo(() => {
    if (!q) return [];
    return contacts
      .map((k) => ({ id: k.id, name: users[k.id]?.name ?? k.name ?? '', handle: users[k.id]?.handle }))
      .filter((p) => p.id !== ichId && (p.name.toLowerCase().includes(q) || (p.handle ?? '').toLowerCase().includes(q)))
      .slice(0, 30);
  }, [q, contacts, users, ichId]);

  useEffect(() => {
    if (bereich === 'messenger' || q.length < 2 || !supabase || !ichId) {
      setTreffer([]);
      setSucheFehler('');
      setSucht(false);
      return;
    }
    const nr = ++sucheNr.current;
    setSucht(true);
    const t = setTimeout(() => {
      Aktion.personenSuchen(supabase, ichId, q)
        .then((liste) => {
          if (nr !== sucheNr.current) return;
          setTreffer(liste.map((p) => ({ id: p.id, name: p.name, handle: p.handle })));
          setSucheFehler('');
        })
        .catch((e: any) => {
          if (nr !== sucheNr.current) return;
          console.error('Blockieren: Suche fehlgeschlagen:', e?.message ?? e);
          setTreffer([]);
          setSucheFehler('Die Suche hat gerade nicht geklappt. Bitte versuch es noch einmal.');
        })
        .finally(() => {
          if (nr === sucheNr.current) setSucht(false);
        });
    }, 300);
    return () => clearTimeout(t);
  }, [q, bereich, supabase, ichId]);

  const ergebnisse: Person[] = useMemo(() => {
    const gesehen = new Set<string>();
    return [...kontaktTreffer, ...(bereich === 'messenger' ? [] : treffer)].filter(
      (p) => p.id !== ichId && !gesehen.has(p.id) && !!gesehen.add(p.id)
    );
  }, [kontaktTreffer, treffer, bereich, ichId]);

  const oeffnen = (id: string, name: string) => {
    const schon = blockiertIn[id] ?? [];
    // Datenschutz hat keinen eigenen Bereich: bestehende Sperre zuerst, sonst Messenger.
    const einstieg: BlockBereich = bereich ?? schon[0] ?? 'messenger';
    setZiel({ id, name, einstieg });
  };

  if (ziel) {
    return (
      <BlockierenSheet
        userId={ziel.id}
        name={ziel.name}
        einstieg={ziel.einstieg}
        onClose={() => {
          setZiel(null);
          setSuche('');
        }}
        onNotice={onNotice}
      />
    );
  }

  const platzhalter = bereich === 'messenger' ? 'Kontakt suchen …' : 'Name oder @Benutzername …';

  return (
    <SheetRahmen visible title={titel} onClose={onClose} hoch>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        <Gruppentitel>Person blockieren</Gruppentitel>
        <View style={styles.suche}>
          <SearchBar value={suche} onChangeText={setSuche} placeholder={platzhalter} />
        </View>
        {!!sucheFehler && (
          <Text style={styles.fehler} accessibilityRole="alert">
            {sucheFehler}
          </Text>
        )}
        {!!q && ergebnisse.length === 0 && !sucht && !sucheFehler && (
          <Hinweis>
            {bereich === 'messenger'
              ? `Für „${suche.trim()}" ist kein Kontakt dabei.`
              : q.length < 2
              ? 'Mindestens zwei Zeichen eingeben.'
              : `Für „${suche.trim()}" wurde niemand gefunden.`}
          </Hinweis>
        )}
        {ergebnisse.map((p) => (
          <Druck
            key={`s-${p.id}`}
            style={({ pressed }) => [styles.person, pressed && styles.gedrueckt]}
            onPress={() => oeffnen(p.id, p.name)}
            accessibilityRole="button"
            accessibilityLabel={`${p.name} blockieren`}
          >
            <Avatar id={p.id} name={p.name} size={36} />
            <View style={styles.personText}>
              <Text style={styles.personName} numberOfLines={1}>
                {p.name || 'Unbekanntes Profil'}
              </Text>
              {!!p.handle && <Text style={styles.personHandle} numberOfLines={1}>{p.handle}</Text>}
            </View>
            {(blockiertIn[p.id] ?? []).length > 0 && <Text style={styles.chip}>blockiert</Text>}
            <Ionicons name="chevron-forward" size={16} color={colors.text3} />
          </Druck>
        ))}

        <Gruppentitel>{bereich ? `Blockiert in ${BlockRegel.NAME[bereich]}` : 'Blockiert'}</Gruppentitel>
        {ids.length === 0 ? (
          <Hinweis>{BlockRegel.leertext(bereich)}</Hinweis>
        ) : (
          ids.map((id) => (
            <Druck
              key={`b-${id}`}
              style={({ pressed }) => [styles.person, pressed && styles.gedrueckt]}
              onPress={() => oeffnen(id, nameVon(id))}
              accessibilityRole="button"
              accessibilityLabel={`${nameVon(id)}, blockiert in ${BlockRegel.namen(blockiertIn[id])}`}
            >
              <Avatar id={id} name={nameVon(id)} size={36} />
              <View style={styles.personText}>
                <Text style={styles.personName} numberOfLines={1}>
                  {nameVon(id)}
                </Text>
                {!bereich && (
                  <View style={styles.chips}>
                    {(blockiertIn[id] ?? []).map((b) => (
                      <Text key={b} style={styles.chip}>
                        {BlockRegel.NAME[b]}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.text3} />
            </Druck>
          ))
        )}
        {namenFehler && <Hinweis>Einige Namen ließen sich gerade nicht laden.</Hinweis>}
        <Hinweis>Antippen, um die Blockierung zu ändern oder aufzuheben.</Hinweis>
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.xl },
  suche: { paddingHorizontal: spacing.lg },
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
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  gedrueckt: { backgroundColor: colors.surface2 },
  personText: { flex: 1, minWidth: 0 },
  personName: { ...typography.body, color: colors.text },
  personHandle: { ...typography.small, fontWeight: '400', color: colors.text3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 3 },
  chip: {
    ...typography.small,
    color: colors.text2,
    backgroundColor: colors.surface3,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
}));
