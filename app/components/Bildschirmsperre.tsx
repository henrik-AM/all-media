/**
 * Einstellungen 16.11., Kasten 4.7 (E16-4): „Bildschirmsperre“ wirkt.
 *
 * Bis hierher war der Schalter nur gespeichert (Abgleich E16-1, 1.7). Jetzt:
 * Ist er an, verdeckt die App ihren Inhalt beim Start und nach der Rückkehr
 * aus dem Hintergrund, bis Face ID / Touch ID oder der Gerätecode bestätigt
 * ist (expo-local-authentication, SDK 58). Ohne Gerätecode gibt es nichts zu
 * prüfen — dann sperrt die App nicht und sagt das beim Einschalten.
 *
 * Website: kein Gegenstück; ein Browser hat keine Gerätesperre. Das steht im
 * Info-i (gemeinsam/sicherheit.js → INFO.bildschirmsperre).
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AuthContext } from '../contexts/AuthContext';
import { AppState, View } from 'react-native';
import { Text } from './AppText';
import * as LocalAuthentication from 'expo-local-authentication';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { entsperrerSetzen, sperreLokalLaden, sperreLokalSetzen, sperreSetzen, useSperreLokal } from '../lib/sperre';
import { HauptKnopf } from './GeheimnisFelder';
import { colors, spacing, themenStyles, typography } from '../constants/design';

/** Kurze Ausflüge (Kamera-Rückfrage, Teilen-Blatt) sperren nicht neu. */
const GNADE_MS = 30_000;

/** Kann dieses Gerät überhaupt prüfen (Gerätecode oder Biometrie gesetzt)? */
export async function sperreMoeglich(): Promise<boolean> {
  try {
    const stufe = await LocalAuthentication.getEnrolledLevelAsync();
    return stufe !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    // R2 Befund 2: Prüffehler gibt nichts frei — dann fragt das System selbst.
    return true;
  }
}

/** Einmal prüfen — für das Einschalten und das Entsperren. */
export async function entsperrenFragen(grund = 'All Media entsperren'): Promise<{ ok: boolean; fehler?: string }> {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: grund,
      cancelLabel: 'Abbrechen',
      fallbackLabel: 'Code eingeben',
    });
    if (r.success) return { ok: true };
    const f = (r as { error?: string }).error;
    return {
      ok: false,
      fehler:
        f === 'passcode_not_set' || f === 'not_enrolled'
          ? 'Auf diesem Gerät ist kein Gerätecode eingerichtet.'
          : f === 'user_cancel' || f === 'system_cancel' || f === 'app_cancel'
            ? undefined
            : 'Das hat nicht geklappt.',
    };
  } catch (e: any) {
    return { ok: false, fehler: e?.message || 'Das hat nicht geklappt.' };
  }
}

export const Bildschirmsperre = ({ children }: { children: React.ReactNode }) => {
  const { an, einstellungen } = useEinstellungen();
  const { user } = useContext(AuthContext);
  /*
   * Gegenprüfung R1/R2 (Befunde 3, 2, 3): Die Sperre gilt je Gerät
   * (lib/sperre.ts). Wirksam ist sie, wenn das Gerät „an“ gespeichert hat ODER
   * das Konto „an“ meldet — ausschalten kann nur dieses Gerät, nach dem
   * Gerätecode (SettingsScreen). Beim Start entscheidet der Gerätewert, bevor
   * Inhalt zu sehen ist; ist er nicht lesbar und meldet auch das Konto nichts,
   * bleibt die Decke zu.
   */
  const lokal = useSperreLokal();
  useEffect(() => {
    void sperreLokalLaden(user?.id ?? null);
  }, [user?.id]);
  const serverWert = einstellungen && 'bildschirmsperre' in einstellungen ? an('bildschirmsperre') : null;
  const aktiv = lokal === 'an' || serverWert === true;
  // Das Konto meldet „an“ (anderes Gerät eingeschaltet): auf diesem Gerät übernehmen.
  useEffect(() => {
    if (user?.id && serverWert === true && lokal === 'aus') void sperreLokalSetzen(user.id, true).catch(() => undefined);
  }, [user?.id, serverWert, lokal]);
  // Bis zur Startentscheidung deckt die Decke alles zu.
  const [gesperrt, setGesperrt] = useState(true);
  const [startOffen, setStartOffen] = useState(true);
  const [fehler, setFehler] = useState('');
  // R3 Befund 1: unklarer Start bleibt zu, bis einmal entsperrt wurde.
  const haltZu = useRef(false);
  const weg = useRef<number | null>(null);
  const fragtGerade = useRef(false);

  const fragen = useCallback(async () => {
    if (fragtGerade.current) return;
    fragtGerade.current = true;
    setFehler('');
    const r = await entsperrenFragen();
    fragtGerade.current = false;
    if (r.ok) {
      haltZu.current = false;
      setGesperrt(false);
    } else if (r.fehler === 'Auf diesem Gerät ist kein Gerätecode eingerichtet.') {
      // Nichts, womit sich prüfen ließe: nicht aussperren.
      setGesperrt(false);
    } else if (r.fehler) {
      setFehler(r.fehler);
    }
  }, []);

  /*
   * Startentscheidung, einmal: lokal „an“ → sofort fragen. Sonst auf die
   * Datenbank warten (höchstens bis sie geantwortet hat) und dann frei oder
   * fragen. Wer die Sperre gerade erst einschaltet, wird danach nicht noch
   * einmal gefragt — die Entscheidung ist dann schon gefallen.
   */
  useEffect(() => {
    if (!startOffen || lokal === null) return;
    if (lokal !== 'an' && einstellungen === null) return;
    setStartOffen(false);
    // Gerätespeicher unlesbar und Konto ohne Antwort: lieber gesperrt (Wiederholen per Knopf).
    const unklar = lokal === 'unklar' && serverWert === null;
    haltZu.current = unklar;
    if (!aktiv && !unklar) return setGesperrt(false);
    void (async () => {
      if (!unklar && !(await sperreMoeglich())) return setGesperrt(false);
      void fragen();
    })();
  }, [startOffen, lokal, einstellungen, aktiv, serverWert, fragen]);

  useEffect(() => {
    const abo = AppState.addEventListener('change', (z) => {
      if (!aktiv) return;
      if (z === 'background') weg.current = Date.now();
      if (z === 'active' && weg.current !== null) {
        const lange = Date.now() - weg.current > GNADE_MS;
        weg.current = null;
        if (lange && !fragtGerade.current) {
          // R3 Befund 2: erst zudecken, dann (asynchron) prüfen.
          setGesperrt(true);
          void (async () => {
            if (!(await sperreMoeglich())) return setGesperrt(false);
            void fragen();
          })();
        }
      }
    });
    return () => abo.remove();
  }, [aktiv, fragen]);

  useEffect(() => {
    entsperrerSetzen(() => void fragen());
    return () => entsperrerSetzen(null);
  }, [fragen]);

  // Offene Modals (Blätter, Vollbilder) decken sich zu, solange zu ist (SperrModal).
  useEffect(() => {
    sperreSetzen(gesperrt && !(startOffen && lokal !== 'an'));
    return () => sperreSetzen(false);
  }, [gesperrt, startOffen, lokal]);

  // Ausgeschaltet (in den Einstellungen dieses Geräts): sofort frei.
  useEffect(() => {
    if (!startOffen && !aktiv && !haltZu.current) setGesperrt(false);
  }, [startOffen, aktiv]);

  return (
    <View style={{ flex: 1 }}>
      {/* R3 Befund 5: unter der Decke auch für VoiceOver/TalkBack unsichtbar. */}
      <View
        style={{ flex: 1 }}
        importantForAccessibility={gesperrt ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={gesperrt}
      >
        {children}
      </View>
      {/* Bis zur Startentscheidung (meist Millisekunden) nur eine leere Fläche, kein Schloss. */}
      {gesperrt && startOffen && lokal !== 'an' && <View style={styles.decke} testID="bildschirmsperre-start" />}
      {gesperrt && !(startOffen && lokal !== 'an') && (
        <View style={styles.decke} testID="bildschirmsperre" accessibilityViewIsModal>
          <View style={styles.icon}>
            <Ionicons name="lock-closed" size={34} color={colors.white} />
          </View>
          <Text style={styles.titel}>All Media ist gesperrt</Text>
          <Text style={styles.text}>Entsperre mit Face ID, Touch ID oder deinem Gerätecode.</Text>
          {!!fehler && <Text style={styles.fehler}>{fehler}</Text>}
          <View style={{ alignSelf: 'stretch' }}>
            <HauptKnopf text="Entsperren" onPress={() => void fragen()} kennung="bildschirmsperre-entsperren" />
          </View>
        </View>
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  decke: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    zIndex: 1000,
    elevation: 1000,
  },
  icon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  titel: { ...typography.h2, color: colors.text, textAlign: 'center' },
  text: { ...typography.preview, color: colors.text2, textAlign: 'center', marginTop: spacing.sm },
  fehler: { ...typography.small, color: colors.danger, textAlign: 'center', marginTop: spacing.md },
}));
