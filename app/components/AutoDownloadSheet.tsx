import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { AuswahlZeile, Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { useNetz } from '../lib/medienwahl';
import * as Medienwahl from '../../gemeinsam/medienwahl';

/*
 * Einstellungsfeedback 16.11., Q50 (Kasten 10.1): „Automatischer Download“
 * getrennt nach Medienart und Netz, Größengrenze im Mobilfunk. Wirkung:
 * ChatDetailScreen (Platzhalter statt Laden). Gegenstück: autoDownloadSeite
 * in web/public/app.js. Gespeichert je Konto in user_settings.
 */
const NETZ_TEXT: Record<Medienwahl.NetzArt, string> = {
  wlan: 'WLAN',
  mobil: 'Mobilfunk',
  offline: 'keine Verbindung',
  pruefen: 'wird geprüft …',
  unbekannt: 'nicht erkennbar — gilt wie WLAN',
};

export const AutoDownloadSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { einstellungen, setzen, an } = useEinstellungen();
  const netz = useNetz();
  const [fehler, setFehler] = useState('');
  const [speichert, setSpeichert] = useState(false);

  const sichern = async (schluessel: string, wert: string) => {
    if (speichert) return;
    setSpeichert(true);
    setFehler('');
    const ok = await setzen(schluessel, wert);
    setSpeichert(false);
    if (!ok) setFehler('Konnte nicht gespeichert werden. Bitte erneut versuchen.');
  };

  return (
    <SheetRahmen visible title="Automatischer Download" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={styles.inhalt} testID="autodownload-blatt">
        <Hinweis>
          Gilt für Fotos und Videos, die andere dir in Messenger- und Community-Chats senden. Was nicht von selbst
          lädt, steht als Platzhalter mit Größe da — ein Tippen lädt es.
        </Hinweis>
        {(Object.keys(Medienwahl.ARTEN) as Medienwahl.MedienArt[]).map((art) => {
          const a = Medienwahl.ARTEN[art];
          const aktuell = Medienwahl.wahl(einstellungen, art);
          return (
            <View key={art}>
              <Gruppentitel>{a.titel}</Gruppentitel>
              <Karte>
                {Medienwahl.DOWNLOAD_WAHL.map((w, i) => (
                  <AuswahlZeile
                    key={w}
                    label={w}
                    hinweis={Medienwahl.DOWNLOAD_HINWEIS[w]}
                    gewaehlt={w === aktuell}
                    onPress={() => sichern(a.schluessel, w)}
                    letzte={i === Medienwahl.DOWNLOAD_WAHL.length - 1}
                    testID={`autodownload-${art}-${i}`}
                  />
                ))}
              </Karte>
            </View>
          );
        })}
        <Gruppentitel>Größengrenze im Mobilfunk</Gruppentitel>
        <Karte>
          {Medienwahl.GRENZE_WAHL.map((w, i) => (
            <AuswahlZeile
              key={w}
              label={w}
              gewaehlt={w === Medienwahl.grenze(einstellungen)}
              onPress={() => sichern(Medienwahl.GRENZE_SCHLUESSEL, w)}
              letzte={i === Medienwahl.GRENZE_WAHL.length - 1}
              testID={`autodownload-grenze-${i}`}
            />
          ))}
        </Karte>
        <Hinweis>Größere Dateien laden im Mobilfunk erst auf Tippen. Im WLAN gilt keine Grenze.</Hinweis>
        <Gruppentitel>So wirkt es gerade</Gruppentitel>
        <Karte>
          <View style={styles.zeile}>
            <Text style={styles.label}>Netz dieses Geräts</Text>
            <Text style={styles.wert} testID="autodownload-netz">{NETZ_TEXT[netz]}</Text>
          </View>
          <View style={styles.zeile}>
            <Text style={styles.label}>Datensparmodus</Text>
            <Text style={styles.wert}>{an('datensparen') ? 'an — im Mobilfunk nichts automatisch' : 'aus'}</Text>
          </View>
        </Karte>
        <Hinweis>
          Mehr automatisch heißt mehr Datenvolumen und mehr belegter Speicher auf dem Gerät. Roaming meldet das Telefon
          keiner App — im Ausland gilt Mobilfunk. Wer Roamingkosten vermeiden will, wählt „Nur im WLAN“.
        </Hinweis>
        {!!fehler && <Text accessibilityRole="alert" style={styles.fehler}>{fehler}</Text>}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingBottom: spacing.xl },
  zeile: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 12 },
  label: { ...typography.body, color: farben.text },
  wert: { ...typography.body, color: farben.text2, flexShrink: 1, textAlign: 'right' },
  fehler: { ...typography.small, margin: spacing.lg, color: farben.danger },
}));
