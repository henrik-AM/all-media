import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { Karte, ListenKnopf } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';
import { spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { ABGEBROCHEN, chatExportieren, exportFehler, exportVergessen, exportWeitergeben, type Chatexport } from '../lib/chatexport';
import type { Chat } from '../types';
import * as Medienwahl from '../../gemeinsam/medienwahl';

const Regeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');

/**
 * Chat exportieren (Messenger-Feedback Dezember 2026, Kasten 5.7 bis 5.10).
 *
 * `vorjahre`: nur Nachrichten bis zu diesem Augenblick, danach das Leeren.
 * Geleert wird NIE als Folge des Exports: Android sagt nicht, ob die Datei
 * irgendwo gelandet ist. Der Knopf erscheint erst nach dem Weitergeben und
 * verlangt eine eigene Bestätigung hier im Blatt.
 */
export const ChatexportSheet = ({ chat, vorjahre, onClose }: {
  chat: Chat;
  vorjahre?: { bis: number; leeren: (stand: Chatexport['stand']) => Promise<void> };
  onClose: () => void;
}) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { ichId, chats } = useDaten();
  const [lauf, setLauf] = useState<string | null>(null);
  const [fehler, setFehler] = useState('');
  const [datei, setDatei] = useState<Chatexport | null>(null);
  const [weitergegeben, setWeitergegeben] = useState(false);
  const [sicher, setSicher] = useState(false);
  const [geleert, setGeleert] = useState(false);
  const zu = useRef(false);
  const arbeitet = useRef(false);
  /** Ein Tipp neben das Teilen-Blatt des iPhones trifft auch dieses Blatt und schlösse es, bevor das Ergebnis dasteht. */
  const haelt = useRef(false);
  const uebergeben = useRef(false);
  const liegt = useRef<string | null>(null);
  useEffect(() => {
    zu.current = false;
    return () => {
      zu.current = true;
      // Android: Nach der Übergabe läuft die Frist schon (exportWeitergeben).
      if (liegt.current && !(Platform.OS === 'android' && uebergeben.current)) exportVergessen(liegt.current);
    };
  }, []);
  // Nach dem Umschalten mitten im offenen Blatt gilt die Sperre sofort.
  const gesperrt = (chats.find((c) => c.id === chat.id) ?? chat).datenschutz ? Regeln.DATENSCHUTZ_EXPORT : '';

  const tun = async (start: string, arbeit: () => Promise<void>) => {
    if (arbeitet.current) return;
    arbeitet.current = true;
    setLauf(start);
    setFehler('');
    try {
      await arbeit();
    } catch (e: any) {
      if (e?.message !== ABGEBROCHEN) console.warn('Chatexport:', e?.message ?? e);
      if (!zu.current) setFehler(exportFehler(e) + (vorjahre ? ' Es wurde nichts geleert.' : ''));
    } finally {
      arbeitet.current = false;
      if (!zu.current) setLauf(null);
    }
  };
  const erstellen = (medien: boolean) => tun('Nachrichten werden geladen …', async () => {
    if (!supabase || !ichId) return;
    const d = await chatExportieren({
      client: supabase, ichId, chat, medien, bis: vorjahre?.bis, abbruch: () => zu.current,
      onStand: (t) => { if (!zu.current) setLauf(t); },
    });
    if (zu.current) return exportVergessen(d.kennung);
    liegt.current = d.kennung;
    uebergeben.current = false;
    setDatei(d);
  });
  /** Die Datei passt nicht mehr zum Chat: weg damit, der Fehler bleibt stehen. */
  const verwerfen = (e: any): never => {
    if (e?.veraltet) {
      if (liegt.current) exportVergessen(liegt.current);
      liegt.current = null;
      if (!zu.current) { setDatei(null); setWeitergegeben(false); setSicher(false); }
    }
    throw e;
  };
  const sichern = () => tun('Datei wird übergeben …', async () => {
    const r = await exportWeitergeben(supabase!, ichId!, chat.id, datei!, () => {
      if (zu.current) throw new Error(ABGEBROCHEN);
      haelt.current = Platform.OS === 'ios';
      uebergeben.current = true;
    })
      .catch(verwerfen)
      .finally(() => { haelt.current = false; });
    if (zu.current) return;
    if (r === 'abgebrochen') {
      setWeitergegeben(false);
      setSicher(false);
      setFehler('Die Datei wurde nicht gesichert.' + (vorjahre ? ' Es wurde nichts geleert.' : ''));
    } else setWeitergegeben(true);
  });
  const leeren = () => tun('Vorjahre werden geleert …', async () => {
    await vorjahre!.leeren(datei!.stand).catch(verwerfen);
    if (!zu.current) setGeleert(true);
  });

  const darfLeeren = !!vorjahre && weitergegeben && !!datei?.vollstaendig;
  const text = (t: string, id?: string) => <Text key={t} style={styles.text} testID={id}>{t}</Text>;
  return (
    <SheetRahmen visible begrenzt title={vorjahre ? 'Vorjahre exportieren' : 'Chat exportieren'} onClose={() => { if (!haelt.current) onClose(); }}>
      <ScrollView contentContainerStyle={styles.inhalt} testID="chatexport">
        {gesperrt ? text(gesperrt, 'chatexport-gesperrt') : geleert ? text('Die Vorjahre sind bei dir geleert.', 'chatexport-geleert') : !datei ? (
          <>
            {text(`${vorjahre ? 'Alle Nachrichten aus Vorjahren' : 'Der ganze Verlauf'} als ZIP mit einer lesbaren Textdatei, wahlweise mit Fotos und Dateien.`)}
            {text('Die Datei entsteht nur auf diesem Gerät und ist nicht verschlüsselt. Zurückgenommene, abgelaufene und selbstlöschende Nachrichten sind nicht enthalten.')}
            <Karte>
              <ListenKnopf label="Mit Medien" icon="images-outline" disabled={!!lauf} onPress={() => void erstellen(true)} testID="chatexport-mit" />
              <ListenKnopf label="Ohne Medien" icon="document-text-outline" letzte disabled={!!lauf} onPress={() => void erstellen(false)} testID="chatexport-ohne" />
            </Karte>
          </>
        ) : (
          <>
            {text(`${datei.nachrichten.toLocaleString('de-DE')} ${datei.nachrichten === 1 ? 'Nachricht' : 'Nachrichten'}, ${datei.medien.toLocaleString('de-DE')} ${datei.medien === 1 ? 'Datei' : 'Dateien'}, ${Medienwahl.groesse(datei.bytes)}`, 'chatexport-fertig')}
            {datei.hinweise.map((h) => text(h, 'chatexport-hinweis'))}
            <Karte>
              <ListenKnopf label={weitergegeben ? 'Noch einmal sichern' : 'Datei sichern oder teilen'} icon="share-outline" letzte={!darfLeeren} disabled={!!lauf} onPress={() => void sichern()} testID="chatexport-sichern" />
              {darfLeeren && !sicher && (
                <ListenKnopf label="Datei ist gesichert, Vorjahre leeren" icon="trash-outline" gefahr letzte disabled={!!lauf} onPress={() => setSicher(true)} testID="chatexport-weiter" />
              )}
              {darfLeeren && sicher && (
                <ListenKnopf label="Jetzt endgültig leeren" icon="trash-outline" gefahr letzte disabled={!!lauf} onPress={() => void leeren()} testID="chatexport-leeren" />
              )}
            </Karte>
            {vorjahre && !datei.vollstaendig && text('Nicht alles ließ sich exportieren. Darum kannst du die Vorjahre von hier aus nicht leeren.', 'chatexport-unvollstaendig')}
            {darfLeeren && text(sicher
              ? 'Die Nachrichten verschwinden samt Fotos und Dateien nur bei dir. Das lässt sich nicht rückgängig machen, auch nicht mit der Datei.'
              : 'Sieh nach, ob die Datei wirklich dort liegt, wo du sie haben willst.')}
          </>
        )}
        {!!lauf && (
          <View style={styles.lauf}>
            <ActivityIndicator />
            <Text style={styles.text} accessibilityLiveRegion="polite" testID="chatexport-lauf">{lauf}</Text>
          </View>
        )}
        {!!fehler && <Text style={styles.fehler} accessibilityRole="alert" testID="chatexport-fehler">{fehler}</Text>}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingVertical: spacing.lg, gap: spacing.md },
  text: { ...typography.body, color: farben.text, paddingHorizontal: spacing.lg },
  lauf: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg },
  fehler: { ...typography.body, color: farben.danger, paddingHorizontal: spacing.lg },
}));
