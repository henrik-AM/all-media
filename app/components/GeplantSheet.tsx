/**
 * Nachricht planen, ansehen, ändern und löschen (Messenger-Feedback Dezember
 * 2026, Kasten 14). Alles in EINEM Blatt: Ein zweites Modal darüber bliebe
 * auf iOS unsichtbar.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { PLAN_GRUND, type GeplanteNachricht } from '../lib/geplant';
import { NICHT_LESBAR } from '../lib/krypto';
import { planzeitFehler, planzeitText } from '../lib/planzeit';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { WalzenKnopf } from './Drehwalze';
import { naechsteStunde, Zeitpunkt } from './ZeitpunktWahl';

interface Props {
  /** Entwurf aus dem Eingabefeld; null öffnet die Liste. */
  entwurf: string | null;
  plaene: GeplanteNachricht[];
  /** Was beim Planen wegfällt, z. B. der Bezug einer Antwort. */
  hinweis?: string;
  /** Beide geben den Fehlersatz zurück oder null. */
  onSpeichern: (plan: GeplanteNachricht | null, text: string, wann: Date) => Promise<string | null>;
  onLoeschen: (plan: GeplanteNachricht) => Promise<string | null>;
  onClose: () => void;
}

type Seite = { art: 'liste' } | { art: 'formular' | 'loeschen'; plan: GeplanteNachricht | null };

export const GeplantSheet = ({ entwurf, plaene, hinweis, onSpeichern, onLoeschen, onClose }: Props) => {
  useFarbthema();
  const [seite, setSeite] = useState<Seite>(entwurf === null ? { art: 'liste' } : { art: 'formular', plan: null });
  const [text, setText] = useState(entwurf ?? '');
  const [wann, setWann] = useState(naechsteStunde());
  const [offen, setOffen] = useState<string | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  /** Gilt sofort: Ein Doppeltipp plant einmal. */
  const arbeitet = useRef(false);
  /** Was zuletzt gespeichert werden sollte; `id` null: neu. */
  const versuch = useRef<{ id: string | null; text: string; wann: number } | null>(null);

  const zurListe = () => { setSeite({ art: 'liste' }); setFehler(''); setOffen(null); };
  const zurueck = () => {
    if (arbeitet.current) return;
    if (seite.art !== 'liste' && entwurf === null) return zurListe();
    onClose();
  };
  const aendern = (plan: GeplanteNachricht) => {
    setText(plan.text ?? '');
    setWann(planzeitFehler(plan.faellig) ? naechsteStunde() : plan.faellig);
    setFehler('');
    setSeite({ art: 'formular', plan });
  };
  const ausfuehren = async (tun: () => Promise<string | null>) => {
    if (arbeitet.current) return;
    arbeitet.current = true;
    setLaeuft(true);
    // Der alte Satz sähe sonst aus wie die Antwort auf diesen Versuch.
    setFehler('');
    const grund = await tun();
    arbeitet.current = false;
    setLaeuft(false);
    if (grund) return setFehler(grund);
    if (entwurf !== null) onClose(); else zurListe();
  };
  const speichern = () => {
    if (!text.trim()) return setFehler('Bitte gib eine Nachricht ein.');
    const id = seite.art === 'liste' ? null : seite.plan?.id ?? null;
    // Derselbe Versuch noch einmal: Auch nach dem Termin weiß nur die Datenbank, ob sie hinausging.
    const v = versuch.current;
    const grund = v && v.id === id && v.text === text.trim() && v.wann === wann.getTime() ? null : planzeitFehler(wann);
    if (grund) return setFehler(grund);
    versuch.current = { id, text: text.trim(), wann: wann.getTime() };
    void ausfuehren(() => onSpeichern(seite.art === 'liste' ? null : seite.plan, text.trim(), wann));
  };

  const fehlerZeile = fehler ? <Text style={styles.fehler} accessibilityRole="alert" testID="geplant-fehler">{fehler}</Text> : null;

  return (
    <SheetRahmen
      visible
      begrenzt
      title={seite.art === 'liste' ? 'Geplante Nachrichten' : seite.art === 'loeschen' ? 'Nicht senden?' : seite.plan ? 'Geplante Nachricht ändern' : 'Später senden'}
      onClose={zurueck}
      fuss={seite.art === 'liste' ? undefined : (
        <>
          {fehlerZeile}
          {seite.art === 'loeschen'
            ? <WalzenKnopf text={laeuft ? 'Wird gelöscht …' : 'Löschen'} aktiv={!laeuft} onPress={() => { const p = seite.plan; if (p) void ausfuehren(() => onLoeschen(p)); }} kennung="geplant-loeschen-ja" />
            : <WalzenKnopf text={laeuft ? 'Wird gespeichert …' : seite.plan && !seite.plan.grund ? 'Speichern' : 'Planen'} aktiv={!laeuft} onPress={speichern} kennung="geplant-speichern" />}
        </>
      )}
    >
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        {seite.art === 'formular' ? (
          <>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={(t) => { setText(t); setFehler(''); }}
              onFocus={() => setOffen(null)}
              placeholder="Nachricht"
              placeholderTextColor={colors.text3}
              accessibilityLabel="Nachricht"
              maxLength={10000}
              multiline
              textAlignVertical="top"
              testID="geplant-text"
            />
            <Zeitpunkt name="Senden" wert={wann} onChange={(d) => { setWann(d); setFehler(''); }} offen={offen} setOffen={setOffen} />
            <Text style={styles.info} testID="geplant-wann">Wird gesendet: {planzeitText(wann)}. Dieses Gerät muss dafür nicht an sein.</Text>
            {hinweis && !seite.plan ? <Text style={styles.info} testID="geplant-hinweis">{hinweis}</Text> : null}
          </>
        ) : seite.art === 'loeschen' ? (
          <>
            <Text style={styles.zeit}>{seite.plan ? planzeitText(seite.plan.faellig) : ''}</Text>
            <Text style={styles.text}>{seite.plan?.text ?? NICHT_LESBAR}</Text>
          </>
        ) : plaene.length === 0 ? (
          <Text style={styles.info} testID="geplant-leer">Keine geplanten Nachrichten.</Text>
        ) : plaene.map((p) => (
          <View key={p.id} style={styles.eintrag} testID={`geplant-${p.id}`}>
            <View style={styles.links}>
              <Text style={styles.zeit}>{planzeitText(p.faellig)}</Text>
              <Text style={styles.text}>{p.text ?? NICHT_LESBAR}</Text>
              {p.grund ? <Text style={styles.gescheitert} testID="geplant-gescheitert">{PLAN_GRUND[p.grund] ?? PLAN_GRUND.fehler}</Text> : null}
            </View>
            {p.text !== null ? (
              <Druck style={styles.knopf} onPress={() => aendern(p)} accessibilityRole="button" accessibilityLabel="Ändern" testID="geplant-aendern">
                <Ionicons name="create-outline" size={22} color={colors.text2} />
              </Druck>
            ) : null}
            <Druck style={styles.knopf} onPress={() => { setFehler(''); setSeite({ art: 'loeschen', plan: p }); }} accessibilityRole="button" accessibilityLabel="Löschen" testID="geplant-loeschen">
              <Ionicons name="trash-outline" size={22} color={colors.danger} />
            </Druck>
          </View>
        ))}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  input: { minHeight: 84, maxHeight: 180, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, backgroundColor: farben.surface3, color: farben.text, ...typography.body },
  info: { ...typography.small, color: farben.text2 },
  eintrag: { flexDirection: 'row', alignItems: 'flex-start', gap: 2, paddingVertical: spacing.sm },
  links: { flex: 1, gap: 3 },
  zeit: { ...typography.small, fontWeight: '600', color: farben.text2, fontVariant: ['tabular-nums'] },
  text: { ...typography.body, color: farben.text },
  gescheitert: { ...typography.small, color: farben.danger },
  knopf: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  fehler: { ...typography.small, color: farben.danger, textAlign: 'center' },
}));
