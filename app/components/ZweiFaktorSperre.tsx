/**
 * Einstellungen 16.11., Kasten 4.5W und 4.6W (E16-4): die Tür hinter der
 * Anmeldung für Zwei-Faktor und abgemeldete Geräte.
 *
 * Die Sperre selbst sitzt in der Datenbank (Schema 141): Mit bestätigter
 * Authenticator-App bekommt eine reine Passwort-Sitzung (aal1) nichts, und
 * eine abgemeldete Sitzung auch nicht. Diese Komponente sagt, warum die App
 * sonst leer bliebe, und fragt den Code ab.
 *
 * Geprüft wird beim Start, bei jeder Anmeldung/jedem Kontowechsel und jedes
 * Mal, wenn die App in den Vordergrund kommt.
 *
 * Gegenstück der Website: zweiFaktorTuer() in web/public/sicherheit-web.js.
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { GeheimFeld, HauptKnopf, LeiserKnopf, Meldung } from './GeheimnisFelder';
import { colors, spacing, themenStyles, typography } from '../constants/design';
import { Sicherheit, anmeldungBestaetigen, brauchtZweitenFaktor, sitzungPruefen } from '../lib/sicherheit';

type Lage = 'pruefen' | 'frei' | 'code' | 'beendet';

export const ZweiFaktorSperre = ({ children }: { children: React.ReactNode }) => {
  const { supabase } = useSupabase();
  const { user, logout, profilNeuLaden } = useContext(AuthContext);
  const [lage, setLage] = useState<Lage>('pruefen');
  const [code, setCode] = useState('');
  const [fehler, setFehler] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const laeuft = useRef(false);

  const pruefen = useCallback(async () => {
    if (!supabase || !user || laeuft.current) return;
    laeuft.current = true;
    try {
      if (await brauchtZweitenFaktor(supabase)) {
        setLage('code');
        return;
      }
      const stand = await sitzungPruefen(supabase, user.id);
      if (stand === 'sitzung_beendet') setLage('beendet');
      else if (stand === 'zwei_faktor_noetig') setLage('code');
      else setLage('frei');
    } catch {
      // Offline o. Ä.: nicht aussperren, die Datenbank schützt ohnehin.
      setLage((l) => (l === 'pruefen' ? 'frei' : l));
    } finally {
      laeuft.current = false;
    }
  }, [supabase, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setLage('pruefen');
    setCode('');
    setFehler('');
    void pruefen();
  }, [user?.id, pruefen]);

  /*
   * Jede neue Passwort-Anmeldung (Code vergessen, Passwort ändern, Spenden-PIN
   * vergessen) setzt die Sitzung auf aal1 zurück. Scheitert danach der Code,
   * stünde die App ohne Daten da — darum dann die Tür. Mit Verzögerung: im
   * gelungenen Fall bestätigt das Blatt den Code Sekundenbruchteile nach der
   * Anmeldung, und die Tür soll ihm nicht mitten im Ablauf zuvorkommen.
   */
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((ereignis) => {
      if (ereignis === 'SIGNED_IN') setTimeout(() => void pruefen(), 5000);
    });
    return () => data.subscription.unsubscribe();
  }, [supabase, pruefen]);

  useEffect(() => {
    const abo = AppState.addEventListener('change', (z) => {
      if (z === 'active') void pruefen();
    });
    return () => abo.remove();
  }, [pruefen]);

  const bestaetigen = async () => {
    if (!supabase) return;
    const f = Sicherheit.totpPruefe(code);
    if (f) return setFehler(f);
    setArbeitet(true);
    setFehler('');
    try {
      await anmeldungBestaetigen(supabase, code);
      setCode('');
      await profilNeuLaden().catch(() => undefined);
      setLage('frei');
    } catch (e: any) {
      setCode('');
      setFehler(e?.message || 'Der Code stimmt nicht');
    } finally {
      setArbeitet(false);
    }
  };

  if (!user || lage === 'frei') return <>{children}</>;
  if (lage === 'pruefen') return <View style={{ flex: 1, backgroundColor: colors.surface }} />;

  return (
    <SafeAreaView style={styles.flaeche} testID={lage === 'code' ? 'zwei-faktor-tuer' : 'sitzung-beendet'}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
          <View style={styles.icon}>
            <Ionicons name={lage === 'code' ? 'shield-checkmark' : 'log-out-outline'} size={34} color={colors.white} />
          </View>
          {lage === 'code' ? (
            <>
              <Text style={styles.titel} accessibilityRole="header">
                Zwei-Faktor-Anmeldung
              </Text>
              <Text style={styles.text}>
                {`Gib den 6-stelligen Code aus deiner Authenticator-App ein${user?.email ? ` (Konto ${user.email})` : ''}.`}
              </Text>
              <GeheimFeld
                label="Code"
                wert={code}
                setzen={(t) => setCode(Sicherheit.totpNormal(t))}
                kennung="zf-anmelden-code"
                ziffern
                laenge={6}
                offen
                autoFokus
                onFertig={bestaetigen}
              />
              <Meldung fehler={fehler} />
              <HauptKnopf text="Bestätigen" onPress={bestaetigen} arbeitet={arbeitet} aus={Boolean(Sicherheit.totpPruefe(code))} kennung="zf-anmelden" />
              <Text style={styles.klein}>
                Kein Zugriff auf deine Authenticator-App? Nutze eine verbundene Ersatz-App. Sonst melde dich ab und schreib an die
                Kontakt-E-Mail aus dem Impressum — wir prüfen, dass das Konto dir gehört, und schalten die zweite Stufe ab.
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.titel} accessibilityRole="header">
                Abgemeldet
              </Text>
              <Text style={styles.text}>Dieses Gerät wurde von einem anderen Gerät aus abgemeldet. Melde dich neu an, um weiterzumachen.</Text>
            </>
          )}
          <LeiserKnopf text={lage === 'code' ? 'Abmelden' : 'Zur Anmeldung'} onPress={() => void logout()} kennung="zf-abmelden" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = themenStyles((colors) => ({
  flaeche: { flex: 1, backgroundColor: colors.surface },
  inhalt: { flexGrow: 1, justifyContent: 'center', paddingVertical: spacing.xl },
  icon: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  titel: { ...typography.title, color: colors.text, textAlign: 'center', paddingHorizontal: spacing.lg },
  text: { ...typography.preview, color: colors.text2, textAlign: 'center', paddingHorizontal: spacing.xl, marginTop: spacing.sm },
  klein: { ...typography.small, color: colors.text3, textAlign: 'center', paddingHorizontal: spacing.xl, marginTop: spacing.lg },
}));
