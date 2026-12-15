import React, { useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { LinearGradient } from 'expo-linear-gradient';
import {
  MAX_FOTO, MOTIVE, SCHLUESSEL, normalisieren, type ChatHintergrund,
} from '../../gemeinsam/chat-hintergrund';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { useFarbthema, spacing, themenStyles, typography } from '../constants/design';
import { Text } from './AppText';
import { Druck } from './Druck';
import { AuswahlZeile, Karte } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';

export function ChatHintergrundBild({ wert }: { wert: ChatHintergrund }) {
  if (wert.motiv === 'System') return null;
  if (wert.motiv === 'Farbverlauf') {
    return <LinearGradient colors={['#DBE8FF', '#D6EBDE', '#F3E4F9']} style={StyleSheet.absoluteFill} />;
  }
  if (wert.motiv === 'Foto') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#222631' }]}>
        <Image source={{ uri: wert.foto }} style={StyleSheet.absoluteFill} resizeMode={wert.zuschnitt} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'black', opacity: wert.abdunkeln }]} />
      </View>
    );
  }
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: wert.motiv === 'Dunkel' ? '#232632' : '#EDF2F9' }]} />;
}

export function ChatHintergrundSheet({ onClose }: { onClose: () => void }) {
  useFarbthema();
  const { wert, setzen } = useEinstellungen();
  const [entwurf, setEntwurf] = useState(() => normalisieren(wert(SCHLUESSEL)));
  const [fehler, setFehler] = useState('');
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  const fotoWahlen = async () => {
    setFehler('');
    setBeschaeftigt(true);
    try {
      const auswahl = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, quality: 0.9,
      });
      if (auswahl.canceled) return;
      const foto = auswahl.assets[0];
      const kontext = ImageManipulator.manipulate(foto.uri);
      const faktor = Math.min(1, 720 / Math.max(foto.width, foto.height));
      kontext.resize({
        width: Math.max(1, Math.round(foto.width * faktor)),
        height: Math.max(1, Math.round(foto.height * faktor)),
      });
      const bild = await kontext.renderAsync();
      const komprimiert = await bild.saveAsync({ format: SaveFormat.JPEG, compress: 0.55, base64: true });
      // Im Browser ist das Ergebnis eine blob:-Adresse ohne Datei dahinter (Paket B Teil 2).
      if (Platform.OS !== 'web') {
        const datei = new File(komprimiert.uri);
        if (datei.exists) datei.delete();
      }
      const uri = 'data:image/jpeg;base64,' + (komprimiert.base64 || '');
      if (!komprimiert.base64 || uri.length > MAX_FOTO) {
        setFehler('Dieses Foto ist zu groß. Wähle einen kleineren Ausschnitt oder ein anderes Foto.');
        return;
      }
      setEntwurf((alt) => ({ ...alt, motiv: 'Foto', foto: uri }));
    } catch {
      setFehler('Das Foto konnte nicht geöffnet werden.');
    } finally {
      setBeschaeftigt(false);
    }
  };

  const speichern = async () => {
    setBeschaeftigt(true);
    setFehler('');
    try {
      if (await setzen(SCHLUESSEL, JSON.stringify(normalisieren(entwurf)))) onClose();
      else setFehler('Der Hintergrund konnte nicht gespeichert werden.');
    } finally {
      setBeschaeftigt(false);
    }
  };

  return (
    <SheetRahmen visible title="Chat-Hintergrund" onClose={onClose} hoch
      fuss={<Druck style={styles.knopf} disabled={beschaeftigt} onPress={() => void speichern()}
        accessibilityRole="button"><Text style={styles.knopfText}>Speichern</Text></Druck>}
    >
      <ScrollView contentContainerStyle={styles.inhalt}>
        <View style={styles.vorschau} accessibilityLabel="Vorschau des Chat-Hintergrunds">
          <ChatHintergrundBild wert={entwurf} />
          <Text style={styles.blase}>So sieht dein Chat aus.</Text>
        </View>
        <Text style={styles.hinweis}>Der Hintergrund gilt für deine Messenger-Chats.</Text>
        {!!fehler && <Text style={styles.fehler} accessibilityRole="alert">{fehler}</Text>}
        <Karte>
          {MOTIVE.map((motiv) => <AuswahlZeile key={motiv} label={motiv === 'Foto' ? 'Eigenes Foto wählen' : motiv}
            gewaehlt={entwurf.motiv === motiv} letzte={motiv === 'Foto'}
            onPress={() => {
              if (beschaeftigt) return;
              if (motiv === 'Foto') void fotoWahlen();
              else setEntwurf((alt) => ({ ...alt, motiv }));
            }} />)}
        </Karte>
        {entwurf.motiv === 'Foto' && <>
          <Karte>
            <AuswahlZeile label="Rahmen füllen" gewaehlt={entwurf.zuschnitt === 'cover'}
              onPress={() => setEntwurf((alt) => ({ ...alt, zuschnitt: 'cover' }))} />
            <AuswahlZeile label="Ganzes Foto" gewaehlt={entwurf.zuschnitt === 'contain'} letzte
              onPress={() => setEntwurf((alt) => ({ ...alt, zuschnitt: 'contain' }))} />
          </Karte>
          <Karte>
            {([0, 0.25, 0.5] as const).map((abdunkeln) => <AuswahlZeile key={abdunkeln}
              label={abdunkeln ? `Abdunkeln: ${abdunkeln * 100} %` : 'Ohne Abdunklung'}
              gewaehlt={entwurf.abdunkeln === abdunkeln} letzte={abdunkeln === 0.5}
              onPress={() => setEntwurf((alt) => ({ ...alt, abdunkeln }))} />)}
          </Karte>
        </>}
      </ScrollView>
    </SheetRahmen>
  );
}

const styles = themenStyles((farben) => ({
  inhalt: { padding: spacing.lg, gap: spacing.md },
  vorschau: { backgroundColor: farben.surface2, minHeight: 112, borderRadius: 12, overflow: 'hidden', padding: 14, justifyContent: 'center' },
  blase: { alignSelf: 'flex-start', color: farben.text, backgroundColor: farben.surface, borderRadius: 10, padding: 8 },
  hinweis: { ...typography.preview, color: farben.text2 },
  fehler: { ...typography.preview, color: farben.danger },
  knopf: { alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 10, backgroundColor: farben.brand },
  knopfText: { ...typography.name, color: farben.white },
}));
