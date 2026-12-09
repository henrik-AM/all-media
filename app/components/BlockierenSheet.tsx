/**
 * Blatt „<Name> blockieren" — Einstellungsfeedback 11.26, Kasten 6.4 (E16-6).
 *
 * Henrik (Q27/Q32/Q39): „Falls ein Kontakt aus Messenger blockiert werden
 * soll und dieser auch unter Videos/Communitys geaddet ist, soll die Option
 * zusätzlich auftauchen, ihn auch dort zu sperren."
 *
 * Drei Zeilen mit Schalter — Messenger, Videos, Communitys. Der Bereich, aus
 * dem das Blatt geöffnet wurde, ist vorausgewählt; die anderen erscheinen,
 * wenn dort eine Beziehung besteht (Kontakt, Folgen, Freundschaft oder
 * gemeinsame Community) oder dort schon blockiert ist. Gesetzt wird genau
 * die Auswahl (Schema 149, eine Zeile je Bereich). Fehler stehen im Blatt.
 *
 * Gegenstück auf der Website: openBlockierenBlatt() in web/public/app.js.
 * Texte, Reihenfolge und Begründungen aus gemeinsam/blockieren.js.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { Schalter } from './Schalter';
import { Karte, Gruppentitel, Hinweis } from './EinstellungBausteine';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useProfil } from '../contexts/ProfilContext';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from '../lib/aktionen';
import type { BlockBereich, BlockFakten } from '../../gemeinsam/blockieren';

const BlockRegel = require('../../gemeinsam/blockieren') as typeof import('../../gemeinsam/blockieren');

interface Props {
  userId: string;
  /** Name, falls die Person nicht im geladenen Bestand steht (Suche). */
  name?: string;
  /** Der Bereich, aus dem das Blatt geöffnet wurde — vorausgewählt. */
  einstieg: BlockBereich;
  onClose: () => void;
  onNotice: (text: string) => void;
  /** Nach erfolgreichem Speichern: der Stand danach und davor. */
  onGespeichert?: (danach: BlockBereich[], vorher: BlockBereich[]) => void;
}

export const BlockierenSheet = ({ userId, name, einstieg, onClose, onNotice, onGespeichert }: Props) => {
  useFarbthema();
  const { users, ichId } = useDaten();
  const { supabase } = useSupabase();
  const { blockiertBereiche, blockierenSetzen } = useProfil();
  const anzeigeName = users[userId]?.name || name || 'Person';

  const [laedt, setLaedt] = useState(true);
  const [ladeFehler, setLadeFehler] = useState(false);
  const [fakten, setFakten] = useState<BlockFakten | null>(null);
  const [aktuell, setAktuell] = useState<BlockBereich[]>(() => blockiertBereiche(userId));
  const [auswahl, setAuswahl] = useState<BlockBereich[]>(() => BlockRegel.vorauswahl(einstieg, blockiertBereiche(userId)));
  const [fehler, setFehler] = useState('');
  const [speichert, setSpeichert] = useState(false);
  const laeuft = useRef(false);

  // Beziehungen und den Stand aus der Datenbank holen, nicht aus dem Zwischenspeicher.
  useEffect(() => {
    let weg = false;
    (async () => {
      if (!supabase || !ichId) {
        setLaedt(false);
        setLadeFehler(true);
        return;
      }
      try {
        const r = await Aktion.blockBeziehungen(supabase, ichId, userId);
        if (weg) return;
        setFakten(r.fakten);
        setAktuell(r.aktuell);
        setAuswahl(BlockRegel.vorauswahl(einstieg, r.aktuell));
      } catch (e: any) {
        console.error('Blockieren: Beziehungen laden fehlgeschlagen:', e?.message ?? e);
        if (!weg) setLadeFehler(true);
      } finally {
        if (!weg) setLaedt(false);
      }
    })();
    return () => {
      weg = true;
    };
  }, [supabase, ichId, userId, einstieg]);

  const gruende = BlockRegel.gruende(fakten);
  /*
   * Ließen sich die Beziehungen nicht laden, stehen alle drei Bereiche da —
   * ohne Begründung. Sonst fehlte gerade die Zeile, um die es geht.
   */
  const sichtbar = ladeFehler ? BlockRegel.BEREICHE : BlockRegel.sichtbareBereiche(einstieg, gruende, aktuell);

  const speichern = async (ziel: BlockBereich[]) => {
    if (laeuft.current) return;
    laeuft.current = true;
    setSpeichert(true);
    setFehler('');
    const vorher = aktuell;
    const r = await blockierenSetzen(userId, ziel);
    laeuft.current = false;
    setSpeichert(false);
    if (!r.ok) return setFehler(r.fehler);
    onNotice(BlockRegel.meldung(anzeigeName, vorher, r.bereiche));
    onGespeichert?.(r.bereiche, vorher);
    onClose();
  };

  const nichtsGewaehlt = auswahl.length === 0 && aktuell.length === 0;

  const fuss = (
    <View style={styles.fuss}>
      <Druck
        style={[styles.knopf, (speichert || laedt || nichtsGewaehlt) && styles.knopfAus]}
        onPress={() => speichern(auswahl)}
        disabled={speichert || laedt || nichtsGewaehlt}
        accessibilityRole="button"
        testID="blockieren-speichern"
      >
        <Text style={styles.knopfText}>{speichert ? 'Wird gespeichert …' : BlockRegel.knopfText(aktuell)}</Text>
      </Druck>
      {aktuell.length > 0 && (
        <Druck
          style={[styles.knopfLeise, speichert && styles.knopfAus]}
          onPress={() => speichern([])}
          disabled={speichert}
          accessibilityRole="button"
          testID="blockieren-entsperren"
        >
          <Text style={styles.knopfLeiseText}>Überall entsperren</Text>
        </Druck>
      )}
    </View>
  );

  return (
    <SheetRahmen visible title={BlockRegel.titel(anzeigeName)} onClose={onClose} hoch fuss={fuss}>
      <ScrollView contentContainerStyle={styles.inhalt}>
        {!!fehler && (
          <Text style={styles.fehler} accessibilityRole="alert" testID="blockieren-fehler">
            {fehler}
          </Text>
        )}
        {laedt ? (
          <View style={styles.laden}>
            <ActivityIndicator color={colors.text3} />
          </View>
        ) : (
          <>
            <Gruppentitel>Blockieren in</Gruppentitel>
            <Karte>
              {sichtbar.map((b, i) => {
                const an = auswahl.includes(b);
                const hinweis = BlockRegel.zeilenHinweis(b, gruende, aktuell);
                return (
                  <View key={b} style={styles.zeile}>
                    <View style={[styles.zeileInnen, i < sichtbar.length - 1 && styles.trenner]}>
                      <View style={styles.text}>
                        <Text style={styles.label}>{BlockRegel.NAME[b]}</Text>
                        {!!hinweis && <Text style={styles.zeilenHinweis}>{hinweis}</Text>}
                      </View>
                      <Schalter
                        value={an}
                        onValueChange={(neu) =>
                          setAuswahl((prev) => BlockRegel.bereinigen(neu ? [...prev, b] : prev.filter((x) => x !== b)))
                        }
                        disabled={speichert}
                        accessibilityLabel={`In ${BlockRegel.NAME[b]} blockieren`}
                        testID={`blockieren-${b}`}
                      />
                    </View>
                  </View>
                );
              })}
            </Karte>
            {ladeFehler && (
              <Hinweis>
                Ob ihr in Videos oder Communitys verbunden seid, ließ sich gerade nicht prüfen. Darum stehen alle
                Bereiche da.
              </Hinweis>
            )}
            {sichtbar.map((b) => (
              <Hinweis key={b}>
                {BlockRegel.NAME[b]}: {BlockRegel.WIRKUNG[b]}
              </Hinweis>
            ))}
            <Hinweis>{BlockRegel.IMMER}</Hinweis>
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.lg },
  laden: { paddingVertical: spacing.xl, alignItems: 'center' },
  zeile: { paddingLeft: spacing.lg },
  zeileInnen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 50,
    paddingVertical: 10,
    paddingRight: spacing.lg,
  },
  trenner: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  text: { flex: 1, minWidth: 0 },
  label: { ...typography.body, color: colors.text },
  zeilenHinweis: { ...typography.small, fontWeight: '400', color: colors.text3, marginTop: 2 },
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
  fuss: { gap: spacing.sm },
  knopf: {
    height: 44,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knopfAus: { opacity: 0.6 },
  knopfText: { ...typography.name, color: colors.white },
  knopfLeise: {
    height: 44,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knopfLeiseText: { ...typography.name, color: colors.text },
}));
