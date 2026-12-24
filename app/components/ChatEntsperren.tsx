/*
 * Die Tür eines gesperrten Chats: Face ID oder Gerätecode, im Browser und auf
 * Geräten ohne Gerätecode der Entsperrcode (chat_code_pruefen, Schema 187 —
 * der Server zählt die Versuche). Wer seinen Code inzwischen entfernt hat,
 * bestätigt mit dem Kontopasswort. Als ganze Seite (ChatsperreTor) und im
 * Blatt beim Ein- und Ausschalten der Sperre.
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useFarbthema, colors, spacing, themenStyles } from '../constants/design';
import { chatCodePruefen } from '../lib/aktionen';
import { geraetFragen } from '../lib/chatschloss';
import { passwortBestaetigen } from '../lib/sicherheit';
import { Druck } from './Druck';
import { GeheimFeld, HauptKnopf, LeiserKnopf, Meldung, SchrittKopf } from './GeheimnisFelder';

interface Props { titel: string; text: string; grund: string; knopf?: string; onOffen: () => void }

export const ChatEntsperren = ({ titel, text, grund, knopf = 'Entsperren', onOffen }: Props) => {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const [weg, setWeg] = useState<'laedt' | 'geraet' | 'code' | 'passwort'>('laedt');
  const [code, setCode] = useState('');
  const [passwort, setPasswort] = useState('');
  const [zweiter, setZweiter] = useState<string | null>(null);
  const [fehler, setFehler] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const da = useRef(true);
  useEffect(() => { da.current = true; return () => { da.current = false; }; }, []);

  const codeWeg = useCallback(async () => {
    try {
      if (!supabase) throw new Error();
      const a = await chatCodePruefen(supabase);
      if (da.current) setWeg(a.grund === 'kein_code' ? 'passwort' : 'code');
    } catch {
      if (da.current) { setWeg('code'); setFehler('Keine Verbindung. Versuch es gleich noch einmal.'); }
    }
  }, [supabase]);

  const fragen = useCallback(async () => {
    setFehler('');
    const r = await geraetFragen(grund);
    if (!da.current) return;
    if (r.ergebnis === 'ok') return onOffen();
    if (r.ergebnis === 'code') return void codeWeg();
    setWeg('geraet');
    setFehler(r.fehler ?? '');
    // Der Auftrag des Aufrufers ändert sich beim Zeichnen, die Frage nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grund, codeWeg]);
  // Einmal beim Öffnen; Wiederholen per Knopf.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void fragen(); }, []);

  const pruefen = async () => {
    if (arbeitet || !supabase) return;
    setArbeitet(true);
    setFehler('');
    try {
      if (weg === 'code') {
        const a = await chatCodePruefen(supabase, code.trim());
        if (!da.current) return;
        if (a.ok) return onOffen();
        setCode('');
        if (a.grund === 'kein_code') setWeg('passwort');
        else setFehler(a.meldung ?? 'Der Code stimmt nicht.');
      } else {
        await passwortBestaetigen(supabase, user?.email ?? '', passwort, zweiter);
        if (da.current) onOffen();
      }
    } catch (e: any) {
      if (!da.current) return;
      if (e?.grund === 'zwei_faktor') setZweiter((z) => z ?? '');
      setFehler(weg === 'code' ? 'Das ließ sich gerade nicht prüfen. Versuch es noch einmal.' : e?.message ?? 'Das hat nicht geklappt.');
    } finally {
      if (da.current) setArbeitet(false);
    }
  };

  return (
    <View testID="chat-entsperren">
      <SchrittKopf titel={titel} text={text} />
      {weg === 'laedt' && <ActivityIndicator color={colors.brand} style={{ marginVertical: spacing.lg }} />}
      {weg === 'geraet' && (
        <>
          <Meldung fehler={fehler} />
          <HauptKnopf text={knopf} onPress={() => void fragen()} kennung="chat-entsperren-geraet" />
          <LeiserKnopf text="Entsperrcode eingeben" onPress={() => { setFehler(''); void codeWeg(); }} kennung="chat-entsperren-codeweg" />
        </>
      )}
      {weg === 'code' && (
        <GeheimFeld label="Entsperrcode oder Spenden-PIN" wert={code} setzen={setCode} kennung="chat-entsperren-code" autoFokus onFertig={() => void pruefen()} />
      )}
      {weg === 'passwort' && (
        <>
          <GeheimFeld label="Passwort deines Kontos" wert={passwort} setzen={setPasswort} kennung="chat-entsperren-passwort" inhalt="password" onFertig={() => void pruefen()} />
          {zweiter !== null && <GeheimFeld label="Code aus deiner Authenticator-App" wert={zweiter} setzen={setZweiter} kennung="chat-entsperren-2fa" ziffern offen />}
        </>
      )}
      {(weg === 'code' || weg === 'passwort') && (
        <>
          <Meldung fehler={fehler} />
          <HauptKnopf text={knopf} onPress={() => void pruefen()} arbeitet={arbeitet} aus={weg === 'code' ? !code.trim() : !passwort} kennung="chat-entsperren-pruefen" />
        </>
      )}
    </View>
  );
};

/** Steht statt des Chats und aller Ansichten, die ihn zeigen. Verrät nur, dass er gesperrt ist. */
export const ChatsperreTor = ({ onOffen, onZurueck }: { onOffen: () => void; onZurueck: () => void }) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.seite} testID="chatsperre-tor">
      <View style={[styles.kopf, { paddingTop: insets.top + 8 }]}>
        <Druck onPress={onZurueck} hitSlop={8} accessibilityRole="button" accessibilityLabel="Zurück">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        <Ionicons name="lock-closed" size={44} color={colors.brand} style={styles.schloss} />
        <ChatEntsperren titel="Dieser Chat ist gesperrt" text="Entsperre ihn, um Nachrichten, Medien und Infos zu sehen." grund="Chat entsperren" onOffen={onOffen} />
      </ScrollView>
    </View>
  );
};

const styles = themenStyles((farben) => ({
  seite: { flex: 1, backgroundColor: farben.surface },
  kopf: { paddingHorizontal: spacing.lg, paddingBottom: 10 },
  inhalt: { flexGrow: 1, paddingTop: spacing.xl, paddingBottom: spacing.xl, maxWidth: 520, width: '100%', alignSelf: 'center' },
  schloss: { alignSelf: 'center', marginBottom: spacing.lg },
}));
