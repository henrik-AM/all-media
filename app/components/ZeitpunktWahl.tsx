/** Datum und Uhrzeit wählen: für Ereignisse und geplante Nachrichten. */
import React, { useState } from 'react';
import { Keyboard, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { Text } from './AppText';
import { Druck } from './Druck';
import { doppelteUhrzeit } from '../lib/planzeit';
import { UhrzeitWalze } from './Drehwalze';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

/** Die nächste volle Stunde, frühestens in 30 Minuten. */
export const naechsteStunde = () => {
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
export const Zeitpunkt = ({ name, wert, onChange, offen, setOffen }: {
  name: string; wert: Date; onChange: (d: Date) => void; offen: string | null; setOffen: (o: string | null) => void;
}) => {
  const kennung = name.toLowerCase();
  // Die Uhrzeit gibt es an diesem Tag nicht (Beginn der Sommerzeit): Die Walze zeigt dann die, die gilt.
  const [neu, setNeu] = useState(0);
  const uhrSetzen = (t: string) => { const d = mitZeit(wert, t); onChange(d); if (ChatKarten.uhr(d) !== t) setNeu((n) => n + 1); };
  // Die offene Tastatur ließe vom Kalender nur zwei Wochen übrig.
  const beide = doppelteUhrzeit(wert);
  const um = (teil: string) => { Keyboard.dismiss(); setOffen(offen === kennung + teil ? null : kennung + teil); };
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
      {offen === `${kennung}-uhr` ? <UhrzeitWalze key={neu} wert={ChatKarten.uhr(wert)} onChange={uhrSetzen} kennung={`${kennung}-walze`} /> : null}
      {beide ? (
        <View style={styles.reihe} testID={`${kennung}-doppelt`}>
          <Text style={styles.reiheName}>Diese Uhrzeit gibt es zweimal</Text>
          {beide.map((d, i) => (
            <Druck
              key={i}
              style={[styles.wert, d.getTime() === wert.getTime() && styles.wertAn]}
              onPress={() => onChange(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: d.getTime() === wert.getTime() }}
              testID={`${kennung}-${i ? 'winterzeit' : 'sommerzeit'}`}
            >
              <Text style={styles.wertText}>{i ? 'Winterzeit' : 'Sommerzeit'}</Text>
            </Druck>
          ))}
        </View>
      ) : null}
    </>
  );
};

const styles = themenStyles((farben) => ({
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
}));
