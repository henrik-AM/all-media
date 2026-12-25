/**
 * Formulare für Abstimmung und Ereignis aus dem Plus-Menü
 * (Messenger-Feedback Dezember 2026, Kasten 6). Dasselbe Blatt ändert ein
 * Ereignis und füllt sich aus einer Nachricht mit Datum und Uhrzeit vor.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { EreignisEntwurf } from '../../gemeinsam/chatkarten';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';
import { Schalter } from './Schalter';
import { SheetRahmen } from './SheetRahmen';
import { WalzenKnopf } from './Drehwalze';
import { naechsteStunde, Zeitpunkt } from './ZeitpunktWahl';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');
const G = ChatKarten.GRENZEN;

interface Props {
  art: 'abstimmung' | 'ereignis';
  vorlage?: EreignisEntwurf;
  /** Ändert ein vorhandenes Ereignis. */
  aendern?: boolean;
  /** Livestream (OF Allein 15): eine Antwort je Person, das Ergebnis geht hierhin statt als Nachricht. */
  onAbstimmung?: (frage: string, antworten: string[]) => Promise<string | null>;
  /** Gibt den Fehlersatz zurück oder null; bei null schließt der Aufrufer das Blatt. */
  onFertig?: (text: string) => Promise<string | null>;
  onClose: () => void;
}

export const KarteErstellenSheet = ({ art, vorlage, aendern, onAbstimmung, onFertig, onClose }: Props) => {
  useFarbthema();
  const [frage, setFrage] = useState('');
  const [antworten, setAntworten] = useState(['', '']);
  const [mehrfach, setMehrfach] = useState(false);

  const [name, setName] = useState(vorlage?.name ?? '');
  const [beginn, setBeginn] = useState(vorlage?.beginn ?? naechsteStunde());
  const [ende, setEnde] = useState<Date | null>(vorlage?.ende ?? null);
  const [ort, setOrt] = useState(vorlage?.ort ?? '');
  const [info, setInfo] = useState(vorlage?.info ?? '');
  const [offen, setOffen] = useState<string | null>(null);

  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  /** Gilt sofort, nicht erst nach dem nächsten Zeichnen: Ein Doppeltipp sendet einmal. */
  const sendet = useRef(false);

  // Das letzte Feld ist immer leer: Wer tippt, bekommt das nächste.
  const antwortSetzen = (i: number, text: string) => {
    const neu = antworten.map((a, k) => (k === i ? text : a));
    if (neu[neu.length - 1].trim() && neu.length < G.antwortenMax) neu.push('');
    setAntworten(neu);
    setFehler('');
  };
  // Ein verschobener Beginn nimmt das Ende mit.
  const beginnSetzen = (d: Date) => {
    if (ende) setEnde(new Date(ende.getTime() + d.getTime() - beginn.getTime()));
    setBeginn(d);
    setFehler('');
  };

  const fertig = async () => {
    if (sendet.current) return;
    const poll = { frage, antworten, mehrfach };
    const termin = { name, beginn, ende, ort, info };
    const pruefung = art === 'abstimmung' ? ChatKarten.abstimmungPruefen(poll) : ChatKarten.ereignisPruefen(termin);
    if (pruefung.fehler) return setFehler(pruefung.fehler);
    sendet.current = true;
    setLaeuft(true);
    const sauber = onAbstimmung ? ChatKarten.abstimmungPruefen(poll) : null;
    const grund = onAbstimmung && sauber
      ? await onAbstimmung(sauber.frage ?? '', sauber.antworten ?? [])
      : await onFertig?.(art === 'abstimmung' ? ChatKarten.abstimmungAlsText(poll) : ChatKarten.ereignisAlsText(termin)) ?? null;
    if (grund === null) return;
    sendet.current = false;
    setLaeuft(false);
    setFehler(grund);
  };

  const feld = (p: { wert: string; setzen: (t: string) => void; platz: string; max: number; id: string; hoch?: boolean }) => (
    <TextInput
      style={[styles.input, p.hoch && styles.inputHoch]}
      value={p.wert}
      onChangeText={(t) => { p.setzen(t); setFehler(''); }}
      placeholder={p.platz}
      placeholderTextColor={colors.text3}
      accessibilityLabel={p.platz}
      maxLength={p.max}
      multiline={p.hoch}
      textAlignVertical={p.hoch ? 'top' : 'center'}
      onFocus={() => setOffen(null)}
      testID={p.id}
    />
  );

  return (
    <SheetRahmen
      visible
      title={art === 'abstimmung' ? 'Abstimmung' : aendern ? 'Ereignis ändern' : 'Ereignis'}
      // Beim Senden bleibt das Blatt stehen, sonst schlösse die späte Antwort das nächste.
      onClose={() => { if (!sendet.current) onClose(); }}
      fuss={
        <>
          {fehler ? <Text style={styles.fehler} accessibilityRole="alert" testID="karte-fehler">{fehler}</Text> : null}
          <WalzenKnopf text={onAbstimmung ? (laeuft ? 'Wird gestartet …' : 'Starten') : laeuft ? 'Wird gesendet …' : aendern ? 'Speichern' : 'Senden'} aktiv={!laeuft} onPress={() => { void fertig(); }} kennung="karte-senden" />
        </>
      }
    >
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        {art === 'abstimmung' ? (
          <>
            {feld({ wert: frage, setzen: setFrage, platz: 'Frage', max: G.frage, id: 'abstimmung-frage' })}
            <Text style={styles.titel}>Antworten</Text>
            {antworten.map((a, i) => (
              <React.Fragment key={i}>
                {feld({ wert: a, setzen: (t) => antwortSetzen(i, t), platz: `Antwort ${i + 1}`, max: G.antwort, id: `abstimmung-antwort-${i}` })}
              </React.Fragment>
            ))}
            {onAbstimmung ? null : (
              <View style={styles.reihe}>
                <Text style={styles.reiheName}>Mehrere Antworten erlauben</Text>
                <Schalter value={mehrfach} onValueChange={setMehrfach} accessibilityLabel="Mehrere Antworten erlauben" testID="abstimmung-mehrfach" />
              </View>
            )}
          </>
        ) : (
          <>
            {feld({ wert: name, setzen: setName, platz: 'Name', max: G.name, id: 'ereignis-name' })}
            <Zeitpunkt name="Beginn" wert={beginn} onChange={beginnSetzen} offen={offen} setOffen={setOffen} />
            <View style={styles.reihe}>
              <Text style={styles.reiheName}>Ende angeben</Text>
              <Schalter
                value={!!ende}
                onValueChange={(an) => { setEnde(an ? new Date(beginn.getTime() + 3600000) : null); setOffen(null); setFehler(''); }}
                accessibilityLabel="Ende angeben"
                testID="ereignis-ende"
              />
            </View>
            {ende ? <Zeitpunkt name="Ende" wert={ende} onChange={(d) => { setEnde(d); setFehler(''); }} offen={offen} setOffen={setOffen} /> : null}
            {feld({ wert: ort, setzen: setOrt, platz: 'Ort (freiwillig)', max: G.ort, id: 'ereignis-ort' })}
            {feld({ wert: info, setzen: setInfo, platz: 'Beschreibung (freiwillig)', max: G.info, id: 'ereignis-info', hoch: true })}
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  input: { minHeight: 46, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, backgroundColor: farben.surface3, color: farben.text, ...typography.body },
  inputHoch: { minHeight: 84 },
  titel: { ...typography.small, color: farben.text2, paddingTop: spacing.sm },
  reihe: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  reiheName: { flex: 1, ...typography.body, color: farben.text },
  fehler: { ...typography.small, color: farben.danger, textAlign: 'center' },
}));
