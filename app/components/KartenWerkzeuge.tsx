/*
 * Was ueber der Karte liegt: Zoom, Vollbild, Ansichtswahl, Schild und die
 * Vorschauflaeche. Eine Datei fuer App (KarteWeb.tsx) und Browser
 * (KarteWeb.web.tsx) — bis zum 23.12.2026 stand alles doppelt da.
 *
 * Echte Knoepfe ueber der Karte und nicht darin: dort wuerden sie mitzoomen,
 * und VoiceOver und `mac:tippen` faenden sie nicht.
 */
import React, { useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { KARTEN_STILE } from './karteGemeinsam';
import type { KartenProps } from './karteGemeinsam';

interface Props extends Pick<KartenProps,
  'vollbild' | 'onVollbild' | 'pruefStilOffen' | 'vorschau' | 'onKarteTippen' | 'vorschauLabel' | 'obenFrei'> {
  stilIndex: number;
  onStil: (index: number) => void;
  onEin: () => void;
  onAus: () => void;
  /** Hoehe der Karte: reicht sie fuer die Spalte nicht, liegen die Knoepfe nebeneinander. */
  hoehe: number;
}

const KNOPF = 36;
const RAND = 10;
/** Vier Knoepfe mit ihren Abstaenden — die Hoehe der Spalte. */
const SPALTE = 4 * KNOPF + 4 + 2 * 6;

export const KartenWerkzeuge = ({
  stilIndex, onStil, onEin, onAus, vollbild, onVollbild, pruefStilOffen, vorschau, onKarteTippen, vorschauLabel, obenFrei = 0, hoehe,
}: Props) => {
  /*
   * Henrik, 07.09.2026: "Kartenstil-Button switcht direkt statt
   * Auswahlfenster (Standard/Satellit/Gelände)."
   */
  const [stilOffen, setStilOffen] = useState(Boolean(pruefStilOffen));
  const stil = KARTEN_STILE[stilIndex];

  if (vorschau) {
    return (
      <Druck
        style={StyleSheet.absoluteFill}
        onPress={onKarteTippen}
        accessibilityRole="button"
        accessibilityLabel={vorschauLabel || 'Karte öffnen'}
      />
    );
  }

  const oben = RAND + obenFrei;
  const flach = hoehe < oben + SPALTE + RAND;
  return (
    <>
      {/* Laeuft die Karte unter der Statusleiste, richtet sich deren Schrift
          nach der Karte und nicht nach dem Thema: Standard und Gelaende sind
          immer hell, Satellit ist dunkel. */}
      {obenFrei > 0 && <StatusBar barStyle={stil.key === 'satellit' ? 'light-content' : 'dark-content'} />}

      <View style={[styles.werkzeuge, flach && styles.reihe, { top: oben }]} pointerEvents="box-none">
        <View style={[styles.zoomStack, flach && styles.reihe]}>
          <Druck style={styles.werkzeug} onPress={onEin} accessibilityLabel="Hineinzoomen">
            <Ionicons name="add-outline" size={18} color="#1a1d21" />
          </Druck>
          <Druck style={styles.werkzeug} onPress={onAus} accessibilityLabel="Herauszoomen">
            <Ionicons name="remove-outline" size={18} color="#1a1d21" />
          </Druck>
        </View>
        <Druck
          style={styles.werkzeug}
          onPress={onVollbild}
          accessibilityLabel={vollbild ? 'Vollbild verlassen' : 'Karte im Vollbild'}
        >
          <Ionicons name={vollbild ? 'contract-outline' : 'expand-outline'} size={18} color="#1a1d21" />
        </Druck>
        <Druck
          style={[styles.werkzeug, stilOffen && styles.werkzeugAn]}
          onPress={() => setStilOffen((o) => !o)}
          accessibilityLabel={`Kartenansicht wählen, gerade ${stil.label}`}
        >
          <Ionicons name="layers-outline" size={18} color="#1a1d21" />
        </Druck>
      </View>

      {/*
        M23-11.7: Das Fenster steht NEBEN der Spalte, nicht in ihr. Als Kind
        der Spalte machte es sie so breit wie sich selbst, und alle Knoepfe
        rueckten nach links. Geschwister statt ueberstehendes Kind: ausserhalb
        der Elternflaeche nimmt Android keine Beruehrung an.
      */}
      {stilOffen && (
        <View style={[styles.stilPlatz, { top: oben }, flach && { top: oben + KNOPF + 6, right: RAND, height: 'auto' }]} pointerEvents="box-none">
          <View style={[styles.stilFenster, flach && styles.stilFlach]}>
            {KARTEN_STILE.map((s, i) => {
              const an = i === stilIndex;
              return (
                <Druck
                  key={s.key}
                  style={[styles.stilZeile, an && styles.stilZeileAn]}
                  onPress={() => { setStilOffen(false); onStil(i); }}
                  accessibilityLabel={s.label}
                >
                  <Text style={[styles.stilText, an && styles.stilTextAn]}>{s.label}</Text>
                  {an && <Ionicons name="checkmark" size={15} color="#0a66ff" />}
                </Druck>
              );
            })}
          </View>
        </View>
      )}

      {/* Das Schild sagt, welche Ansicht gerade gilt. */}
      <View style={[styles.schild, { top: oben }]} pointerEvents="none">
        <Text style={styles.schildText}>{stil.label}</Text>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  werkzeuge: {
    position: 'absolute',
    right: RAND,
    gap: 6,
    alignItems: 'center',
  },
  zoomStack: { gap: 4 },
  reihe: { flexDirection: 'row' },
  werkzeug: {
    width: KNOPF,
    height: KNOPF,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  werkzeugAn: { backgroundColor: '#dbe8ff' },
  /* So hoch wie die Spalte, Fenster unten: es schliesst mit dem Ebenen-Knopf ab. */
  stilPlatz: {
    position: 'absolute',
    right: RAND + KNOPF + 8,
    height: SPALTE,
    justifyContent: 'flex-end',
  },
  stilFenster: {
    minWidth: 132,
    borderRadius: 11,
    paddingVertical: 4,
    backgroundColor: 'rgba(255,255,255,0.97)',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  stilFlach: { flexDirection: 'row', paddingVertical: 0, overflow: 'hidden' },
  stilZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  stilZeileAn: { backgroundColor: 'rgba(10,102,255,0.08)' },
  stilText: { fontSize: 13, color: '#1a1d21' },
  stilTextAn: { fontWeight: '700', color: '#0a66ff' },
  schild: {
    position: 'absolute',
    left: RAND,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  schildText: { fontSize: 11, fontWeight: '600', color: '#1a1d21' },
});
