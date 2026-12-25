/**
 * Formulare für Abstimmung und Ereignis aus dem Plus-Menü
 * (Messenger-Feedback Dezember 2026, Kasten 6). Dasselbe Blatt ändert ein
 * Ereignis und füllt sich aus einer Nachricht mit Datum und Uhrzeit vor.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { EreignisEntwurf } from '../../gemeinsam/chatkarten';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';
import { Schalter } from './Schalter';
import { SheetRahmen } from './SheetRahmen';
import { UhrzeitWalze, WalzenKnopf } from './Drehwalze';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');
const G = ChatKarten.GRENZEN;

interface Props {
  art: 'abstimmung' | 'ereignis';
  vorlage?: EreignisEntwurf;
  /** Ändert ein vorhandenes Ereignis. */
  aendern?: boolean;
  /** Gibt den Fehlersatz zurück oder null; bei null schließt der Aufrufer das Blatt. */
  onFertig: (text: string) => Promise<string | null>;
  onClose: () => void;
}

/** Die nächste volle Stunde, frühestens in 30 Minuten. */
const naechsteStunde = () => {
  const d = new Date(Date.now() + 90 * 60000);
  d.setMinutes(0, 0, 0);
  return d;
};
const mitTag = (d: Date, tag: Date) => new Date(tag.getFullYear(), tag.getMonth(), tag.getDate(), d.getHours(), d.getMinutes());
const mitZeit = (d: Date, t: string) => { const [h, m] = t.split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m); };

/** Ein Monat zum Antippen, Woche ab Montag. */
const Monat = ({ wert, onWahl }: { wert: Date; onWahl: (d: Date) => void }) => {
  useFarbthema();
  const [erster, setErster] = useState(new Date(wert.getFullYear(), wert.getMonth(), 1));
  const leer = (erster.getDay() + 6) % 7;
  const tage = new Date(erster.getFullYear(), erster.getMonth() + 1, 0).getDate();
  const blaettern = (n: number) => setErster(new Date(erster.getFullYear(), erster.getMonth() + n, 1));
  const heute = new Date().toDateString();
  return (
    <View style={styles.monat} testID="monat">
      <View style={styles.monatKopf}>
        <Druck onPress={() => blaettern(-1)} style={styles.pfeil} accessibilityRole="button" accessibilityLabel="Voriger Monat" testID="monat-zurueck">
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Druck>
        <Text style={styles.monatName}>{erster.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</Text>
        <Druck onPress={() => blaettern(1)} style={styles.pfeil} accessibilityRole="button" accessibilityLabel="Nächster Monat" testID="monat-weiter">
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Druck>
      </View>
      <View style={styles.raster}>
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((t) => <Text key={t} style={[styles.feld, styles.wochentag]}>{t}</Text>)}
        {Array.from({ length: leer }, (_, i) => <View key={`l${i}`} style={styles.feld} />)}
        {Array.from({ length: tage }, (_, i) => {
          const d = new Date(erster.getFullYear(), erster.getMonth(), i + 1);
          const an = d.toDateString() === wert.toDateString();
          return (
            <Druck
              key={i}
              style={styles.feld}
              onPress={() => onWahl(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: an }}
              accessibilityLabel={d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}
              testID={`tag-${i + 1}`}
            >
              <View style={[styles.tag, an && styles.tagAn]}>
                <Text style={[styles.tagText, d.toDateString() === heute && styles.heute, an && { color: colors.white }]}>{i + 1}</Text>
              </View>
            </Druck>
          );
        })}
      </View>
    </View>
  );
};

/** Datum und Uhrzeit; antippen klappt Monat oder Walze auf. */
const Zeitpunkt = ({ name, wert, onChange, offen, setOffen }: {
  name: string; wert: Date; onChange: (d: Date) => void; offen: string | null; setOffen: (o: string | null) => void;
}) => {
  const kennung = name.toLowerCase();
  const um = (teil: string) => setOffen(offen === kennung + teil ? null : kennung + teil);
  return (
    <>
      <View style={styles.reihe}>
        <Text style={styles.reiheName}>{name}</Text>
        <Druck style={[styles.wert, offen === `${kennung}-tag` && styles.wertAn]} onPress={() => um('-tag')} accessibilityRole="button" accessibilityLabel={`${name}, Datum ${ChatKarten.tag(wert)}`} testID={`${kennung}-tag`}>
          <Text style={styles.wertText}>{ChatKarten.tag(wert)}</Text>
        </Druck>
        <Druck style={[styles.wert, offen === `${kennung}-uhr` && styles.wertAn]} onPress={() => um('-uhr')} accessibilityRole="button" accessibilityLabel={`${name}, Uhrzeit ${ChatKarten.uhr(wert)}`} testID={`${kennung}-uhr`}>
          <Text style={styles.wertText}>{ChatKarten.uhr(wert)}</Text>
        </Druck>
      </View>
      {offen === `${kennung}-tag` ? <Monat wert={wert} onWahl={(d) => { onChange(mitTag(wert, d)); setOffen(null); }} /> : null}
      {offen === `${kennung}-uhr` ? <UhrzeitWalze wert={ChatKarten.uhr(wert)} onChange={(t) => onChange(mitZeit(wert, t))} kennung={`${kennung}-walze`} /> : null}
    </>
  );
};

export const KarteErstellenSheet = ({ art, vorlage, aendern, onFertig, onClose }: Props) => {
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
    const grund = await onFertig(art === 'abstimmung' ? ChatKarten.abstimmungAlsText(poll) : ChatKarten.ereignisAlsText(termin));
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
          <WalzenKnopf text={laeuft ? 'Wird gesendet …' : aendern ? 'Speichern' : 'Senden'} aktiv={!laeuft} onPress={() => { void fertig(); }} kennung="karte-senden" />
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
            <View style={styles.reihe}>
              <Text style={styles.reiheName}>Mehrere Antworten erlauben</Text>
              <Schalter value={mehrfach} onValueChange={setMehrfach} accessibilityLabel="Mehrere Antworten erlauben" testID="abstimmung-mehrfach" />
            </View>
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
  wert: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 11, borderRadius: radius.md, backgroundColor: farben.surface3 },
  wertAn: { backgroundColor: farben.brandSoft },
  wertText: { ...typography.body, color: farben.text, fontVariant: ['tabular-nums'] },
  monat: { paddingBottom: spacing.sm },
  monatKopf: { flexDirection: 'row', alignItems: 'center' },
  pfeil: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monatName: { flex: 1, textAlign: 'center', ...typography.name, color: farben.text },
  raster: { flexDirection: 'row', flexWrap: 'wrap' },
  feld: { width: '14.28%', height: 42, alignItems: 'center', justifyContent: 'center' },
  wochentag: { height: 24, textAlign: 'center', ...typography.tiny, color: farben.text3 },
  tag: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tagAn: { backgroundColor: farben.brand },
  tagText: { ...typography.body, color: farben.text },
  heute: { color: farben.brand, fontWeight: '700' },
  fehler: { ...typography.small, color: farben.danger, textAlign: 'center' },
}));
