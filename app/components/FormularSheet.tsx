import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { AuswahlZeile, Karte } from './EinstellungBausteine';
import { MarkierungsEingabe } from './MarkierungsEingabe';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

export interface FormularFeld {
  key: string;
  label: string;
  /** 'geheim': verdeckte Eingabe ohne Autokorrektur (Entsperrcode, 17.10.2026). */
  typ?: 'text' | 'mehrzeilig' | 'zahl' | 'auswahl' | 'geheim';
  platzhalter?: string;
  pflicht?: boolean;
  /**
   * Bei typ 'auswahl': die möglichen Werte. Musik tippt man nicht ab, man
   * sucht sie aus dem aus, was es gibt (Punkt 38).
   */
  auswahl?: string[];
  /** Kasten 25.1: beim Tippen von @ Personen vorschlagen (Beschreibung). */
  markierbar?: boolean;
  /**
   * G15-5: Auswahl ohne Vorbelegung — man muss aktiv wählen (mit pflicht:
   * ohne Wahl kein Absenden). Sonst steht eine Auswahl auf dem ersten Wert.
   */
  ohneVorwahl?: boolean;
}

interface Props {
  visible: boolean;
  title: string;
  felder: FormularFeld[];
  knopf?: string;
  /*
   * Was beim Oeffnen schon in den Feldern stehen soll. Beim Bearbeiten -
   * etwa des eigenen Profils - muss der jetzige Wert drinstehen: sonst
   * muesste man alles neu tippen, und ein leer gelassenes Feld wuerde den
   * bisherigen Wert loeschen.
   */
  vorbelegung?: Record<string, string>;
  onClose: () => void;
  /** Gibt einen Fehlertext zurueck, dann bleibt das Blatt offen. */
  onSubmit: (werte: Record<string, string>) => string | null | Promise<string | null>;
  /** Frueher fuer Fehler gebraucht, die stehen jetzt im Blatt selbst. */
  onNotice?: (message: string) => void;
  /**
   * Was ueber den Feldern steht — beim Profil das Profilbild (Kasten 12.5).
   * Im Blatt selbst statt als zweites Blatt: zwei Modals uebereinander
   * zeigt iOS nicht zuverlaessig an.
   */
  kopf?: React.ReactNode | ((werte: Record<string, string>) => React.ReactNode);
  /** Tastatur erst beim Antippen: das Blatt soll zuerst ganz zu sehen sein. */
  ohneFokus?: boolean;
  /** Was unter den Feldern steht — beim Profil der Hinweis auf die Einstellungen (Kasten 1.3). */
  unten?: React.ReactNode;
}

/**
 * Ein Blatt mit Eingabefeldern - fuer Highlight, Playlist, Spendenaktion,
 * neuen Kanal und die Beschreibung zu einer Aufnahme.
 */
export const FormularSheet = ({ visible, title, felder, knopf = 'Fertig', vorbelegung, onClose, onSubmit, kopf, ohneFokus, unten }: Props) => {
  useFarbthema();
  const [werte, setWerte] = useState<Record<string, string>>({});
  /*
   * Fehler stehen im Blatt. Als Hinweis des Bildschirms lagen sie hinter dem
   * Blatt und waren nicht zu sehen (Kasten 6.5, 28.09.2026) — wie beim
   * Kommentarblatt in Kasten 5.
   */
  const sperre = useRef(false);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  // Beim Oeffnen zuruecksetzen, sonst steht die vorige Eingabe noch drin -
  // auf die Vorbelegung, wo es eine gibt.
  useEffect(() => {
    if (visible) setWerte(vorbelegung ?? {});
    setFehler(null);
    // vorbelegung bewusst nicht in der Liste: sie ist bei jedem Bildaufbau
    // ein neues Objekt und wuerde das Feld beim Tippen staendig zuruecksetzen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, title]);

  /*
   * Das angetippte Feld bleibt über „Speichern“ und der Tastatur sichtbar: geht
   * sie auf, schrumpft die Rollfläche, und auf dem iPhone SE lag „Biografie“
   * dann ganz unter dem Knopf (24.12.2026). Im Browser rollt der Browser selbst.
   */
  const rolle = useRef<ScrollViewInstance>(null);
  const feldOben = useRef<Record<string, number>>({});
  const imFokus = useRef<string | null>(null);
  const zumFeld = () => {
    const y = imFokus.current ? feldOben.current[imFokus.current] : undefined;
    if (Platform.OS !== 'web' && y !== undefined) rolle.current?.scrollTo({ y, animated: true });
  };
  // Erst wenn sie ganz da ist: vorher begrenzt iOS das Rollen auf die alte Höhe.
  useEffect(() => {
    if (!visible) return;
    const lauscher = Keyboard.addListener('keyboardDidShow', zumFeld);
    return () => lauscher.remove();
  }, [visible]);
  const fokus = (key: string) => ({
    onFocus: () => { imFokus.current = key; zumFeld(); },
    onBlur: () => { if (imFokus.current === key) imFokus.current = null; },
  });

  const absenden = async () => {
    if (sperre.current) return;
    const gefuellt: Record<string, string> = {};
    for (const f of felder) {
      // Eine Auswahl steht schon auf dem ersten Wert, auch ohne Antippen —
      // sonst käme sie leer an, obwohl sichtbar etwas ausgewählt ist.
      const stand = werte[f.key] ?? (f.typ === 'auswahl' && !f.ohneVorwahl ? f.auswahl?.[0] ?? '' : '');
      gefuellt[f.key] = stand.trim();
    }

    const fehlt = felder.find((f) => f.pflicht && !gefuellt[f.key]);
    if (fehlt) {
      return setFehler(
        fehlt.typ === 'auswahl' ? `Bitte wählen: ${fehlt.label}` : `Bitte ${fehlt.label.toLowerCase()} ausfüllen`
      );
    }

    Keyboard.dismiss();
    sperre.current = true;
    setSpeichert(true);
    setFehler(null);
    try {
      const abgelehnt = await onSubmit(gefuellt);
      if (abgelehnt) return setFehler(abgelehnt);
      onClose();
    } catch (e: any) {
      setFehler(e?.message || 'Die Aufnahme ließ sich nicht speichern');
    } finally {
      sperre.current = false;
      setSpeichert(false);
    }
  };

  return (
    <SheetRahmen
      visible={visible}
      title={title}
      onClose={() => { if (!sperre.current) onClose(); }}
      fuss={
        <Druck testID="formular-absenden" style={styles.knopf} disabled={speichert} onPress={absenden}>
          <Text style={styles.knopfText}>{speichert ? 'Wird gespeichert …' : knopf}</Text>
        </Druck>
      }
    >
      {/*
        Die Tastatur hebt jetzt SheetRahmen an - das ganze Blatt samt Knopf.
        Ein zweites KeyboardAvoidingView hier innen hob doppelt.
      */}
      <ScrollView ref={rolle} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        {typeof kopf === 'function' ? kopf(werte) : kopf}
        {felder.map((f, i) => (
          <View key={f.key} style={styles.feld} onLayout={(e) => { feldOben.current[f.key] = e.nativeEvent.layout.y; }}>
            <Text style={styles.label}>{f.label}</Text>
            {f.typ === 'auswahl' && (f.auswahl?.length ?? 0) <= 4 ? (
              /*
               * Kasten E16-1.5: wenige Möglichkeiten als Kreiszeilen — dasselbe
               * Muster wie jede andere Auswahl in den Einstellungen und wie
               * openFormular auf der Website. Lange Listen (Musik) bleiben Reihe.
               */
              <View style={styles.wahlListe}>
                <Karte>
                  {(f.auswahl ?? []).map((w, nr) => (
                    <AuswahlZeile
                      key={w}
                      label={w}
                      gewaehlt={(werte[f.key] ?? (f.ohneVorwahl ? undefined : f.auswahl?.[0])) === w}
                      onPress={() => {
                        setFehler(null);
                        setWerte((prev) => ({ ...prev, [f.key]: w }));
                      }}
                      letzte={nr === (f.auswahl?.length ?? 0) - 1}
                    />
                  ))}
                </Karte>
              </View>
            ) : f.typ === 'auswahl' ? (
              // Waagerechte Reihe statt eines Aufklappmenüs: React Native
              // hat keins, und bei einer Handvoll Sounds sieht man so gleich
              // alles, was zur Wahl steht.
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.wahlReihe}>
                {(f.auswahl ?? []).map((w) => {
                  const an = (werte[f.key] ?? (f.ohneVorwahl ? undefined : f.auswahl?.[0])) === w;
                  return (
                    <Druck
                      key={w}
                      style={[styles.wahl, an && styles.wahlAn]}
                      onPress={() => {
                        setFehler(null);
                        setWerte((prev) => ({ ...prev, [f.key]: w }));
                      }}
                    >
                      <Text style={[styles.wahlText, an && styles.wahlTextAn]}>{w}</Text>
                    </Druck>
                  );
                })}
                </ScrollView>
              ) : (
              f.markierbar ? (
              <MarkierungsEingabe
                listeUnten
                style={[styles.eingabe, f.typ === 'mehrzeilig' && styles.mehrzeilig]}
                value={werte[f.key] ?? ''}
                testID={`formular-${f.key}`}
                {...fokus(f.key)}
                onChangeText={(t) => {
                  setWerte((prev) => ({ ...prev, [f.key]: t }));
                  setFehler(null);
                }}
                placeholder={f.platzhalter}
                placeholderTextColor={colors.text3}
                multiline={f.typ === 'mehrzeilig'}
                secureTextEntry={f.typ === 'geheim'}
                autoCapitalize={f.typ === 'geheim' ? 'none' : undefined}
                autoCorrect={f.typ === 'geheim' ? false : undefined}
                editable={!speichert}
                autoFocus={i === 0 && !ohneFokus}
              />
              ) : (
              <TextInput
                style={[styles.eingabe, f.typ === 'mehrzeilig' && styles.mehrzeilig]}
                value={werte[f.key] ?? ''}
                testID={`formular-${f.key}`}
                {...fokus(f.key)}
                onChangeText={(t) => {
                  setWerte((prev) => ({ ...prev, [f.key]: t }));
                  setFehler(null);
                }}
                placeholder={f.platzhalter}
                placeholderTextColor={colors.text3}
                /* Mit Komma: „2,50" liess sich auf dem Ziffernblock nicht tippen. */
                keyboardType={f.typ === 'zahl' ? 'decimal-pad' : 'default'}
                multiline={f.typ === 'mehrzeilig'}
                secureTextEntry={f.typ === 'geheim'}
                autoCapitalize={f.typ === 'geheim' ? 'none' : undefined}
                autoCorrect={f.typ === 'geheim' ? false : undefined}
                editable={!speichert}
                autoFocus={i === 0 && !ohneFokus}
                returnKeyType={i === felder.length - 1 ? 'done' : 'next'}
                onSubmitEditing={i === felder.length - 1 ? absenden : undefined}
              />
              )
              )}
            </View>
          ))}
        {unten}
        {!!fehler && (
          <Text testID="formular-fehler" style={styles.fehler} accessibilityRole="alert">
            {fehler}
          </Text>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingVertical: spacing.sm },
  feld: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  label: { ...typography.small, fontWeight: '600', color: colors.text2, marginBottom: 6 },
  eingabe: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.text,
    ...typography.body,
  },
  mehrzeilig: { minHeight: 76, textAlignVertical: 'top' },
  // Die Karte bringt eigenen Randabstand mit; das Feld hat schon spacing.lg.
  wahlListe: { marginHorizontal: -spacing.lg },
  wahlReihe: { gap: spacing.sm, paddingRight: spacing.lg },
  wahl: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wahlAn: { backgroundColor: colors.brand, borderColor: colors.brand },
  wahlText: { ...typography.small, fontWeight: '600', color: colors.text2 },
  wahlTextAn: { color: colors.white },
  knopf: {
    minHeight: 44,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knopfText: { ...typography.name, color: colors.white },
  // Kasten E16-1.6: Fehler als eigener Kasten, nicht als roter Halbsatz.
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
}));
