import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, sizes, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import { frischeAdresse } from '../lib/medien';
import { DOKUMENT_NIE_UEBERTRAGEN, dokumentOeffnen, dokumentWeitergeben, GeoeffnetesDokument, oeffnenMit, sichererName } from '../lib/dokument';
import { Text } from './AppText';
import { DateiInhalt } from './DateiInhalt';
import { Druck } from './Druck';
import { FarbfilterSchicht } from './Farbfilter';
import { Modal } from './SperrModal';
import { Videoflaeche } from './Videoflaeche';

export interface ChatDatei {
  /** Kennung der Nachricht — an sie ist die Verschlüsselung gebunden. */
  id: string;
  /** Unterschriebene Adresse; fehlt bei Dokumenten von vor dem 24.12.2026. */
  adresse?: string;
  sitzung?: string;
  /** Eben selbst gesendet: die eigene Datei auf diesem Gerät, bis der Server sie liefert. */
  eigene?: string;
  name: string;
}

const web = Platform.OS === 'web';
/** Safari am iPhone zeigt im Rahmen nur Seite 1, Chrome am Handy gar nichts. */
const pdfImRahmen = () => !web || (typeof matchMedia === 'function' && !matchMedia('(pointer: coarse)').matches);

/**
 * Ein Dokument aus dem Chat, formatfüllend (Messenger-Feedback Dezember 2026,
 * Kasten 3, Punkt 3.2). Was das Gerät nicht zeigen kann, geht über „Öffnen mit“
 * bzw. Speichern — nie eine leere Fläche, immer ein Weg weiter.
 */
export function DateiAnsicht({ datei, onZu }: { datei: ChatDatei | null; onZu: () => void }) {
  return (
    <Modal visible={!!datei} animationType="slide" statusBarTranslucent onRequestClose={onZu}>
      {datei ? <Inhalt key={datei.id} datei={datei} onZu={onZu} /> : null}
      {/* Kasten 21: Vollbild-Fenster — Farbfilter-Fläche als letztes Kind. */}
      <FarbfilterSchicht />
    </Modal>
  );
}

function Inhalt({ datei, onZu }: { datei: ChatDatei; onZu: () => void }) {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { supabase } = useSupabase();
  const [offen, setOffen] = useState<GeoeffnetesDokument | null>(null);
  const [fehler, setFehler] = useState('');
  const [hinweis, setHinweis] = useState('');
  const [versuch, setVersuch] = useState(0);
  const [unzeigbar, setUnzeigbar] = useState(false);
  const { id, sitzung, name } = datei;
  const adresse = datei.adresse ?? datei.eigene;

  // Nur beim Öffnen und bei „Erneut versuchen“: Die Adresse wechselt alle paar Stunden die Unterschrift.
  useEffect(() => {
    if (!adresse) return;
    let weg = false;
    setFehler('');
    (async () => {
      const frisch = datei.adresse ? await frischeAdresse(supabase, datei.adresse) : adresse;
      // Inzwischen zu (auch durch Kontowechsel): gar nicht erst laden und nichts ablegen.
      return weg ? null : dokumentOeffnen(id, frisch, sitzung, name, !datei.adresse);
    })().then(
      (d) => { if (!weg && d) setOffen(d); },
      (e: any) => { if (!weg) setFehler(e?.message || 'Die Datei ließ sich nicht öffnen.'); }
    );
    return () => { weg = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, versuch]);

  const weitergeben = async () => {
    if (!offen) return;
    setHinweis('');
    try { await dokumentWeitergeben(offen); } catch (e: any) { setHinweis(e?.message || 'Das ging nicht. Bitte erneut versuchen.'); }
  };
  const mitApp = async () => {
    if (!offen) return;
    setHinweis('');
    if (!(await oeffnenMit(offen))) setHinweis('Auf diesem Gerät ist keine App für dieses Format. Du kannst die Datei speichern oder teilen.');
  };

  const zeigbar = !!offen && !unzeigbar && (offen.art === 'text' || offen.art === 'bild'
    || (offen.art === 'pdf' && Platform.OS !== 'android' && pdfImRahmen())
    || (offen.art === 'office' && Platform.OS === 'ios'));
  const teilenText = web ? 'Herunterladen' : 'Teilen oder speichern';

  return (
    <View style={[styles.seite, { paddingTop: insets.top }]} testID="datei-ansicht">
      <View style={styles.kopf}>
        <Druck style={styles.knopf} onPress={onZu} accessibilityRole="button" accessibilityLabel="Schließen" testID="datei-zu">
          <Ionicons name="close" size={24} color={colors.text} />
        </Druck>
        <Text style={styles.titel} numberOfLines={1}>{sichererName(name)}</Text>
        {offen ? (
          <Druck style={styles.knopf} onPress={() => void weitergeben()} accessibilityRole="button" accessibilityLabel={teilenText} testID="datei-teilen">
            <Ionicons name={web ? 'download-outline' : 'share-outline'} size={22} color={colors.brand} />
          </Druck>
        ) : <View style={styles.knopf} />}
      </View>
      {hinweis ? <Text style={styles.hinweis} accessibilityRole="alert">{hinweis}</Text> : null}
      {!adresse || fehler ? (
        <View style={styles.mitte} testID="datei-fehler">
          <Ionicons name="alert-circle-outline" size={40} color={colors.text3} />
          <Text style={styles.satz}>{adresse ? fehler : DOKUMENT_NIE_UEBERTRAGEN}</Text>
          {adresse ? (
            <Druck style={styles.taste} onPress={() => setVersuch((v) => v + 1)} accessibilityRole="button" testID="datei-nochmal">
              <Text style={styles.tasteText}>Erneut versuchen</Text>
            </Druck>
          ) : null}
        </View>
      ) : !offen ? (
        <View style={styles.mitte}><ActivityIndicator color={colors.brand} /><Text style={styles.satz}>Datei wird geöffnet …</Text></View>
      ) : !zeigbar ? (
        <View style={styles.mitte} testID="datei-extern">
          <Ionicons name="document-text-outline" size={48} color={colors.text3} />
          <Text style={styles.satz}>{Platform.OS === 'android' ? 'Diese Datei öffnet sich in einer anderen App.' : 'Dieses Format lässt sich hier nicht anzeigen.'}</Text>
          {Platform.OS === 'android' ? (
            <Druck style={styles.taste} onPress={() => void mitApp()} accessibilityRole="button" testID="datei-oeffnen-mit">
              <Text style={styles.tasteText}>Öffnen mit …</Text>
            </Druck>
          ) : null}
          <Druck style={styles.taste} onPress={() => void weitergeben()} accessibilityRole="button" testID="datei-speichern">
            <Text style={styles.tasteText}>{teilenText}</Text>
          </Druck>
        </View>
      ) : offen.art === 'text' ? (
        <ScrollView style={styles.flaeche} contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} testID="datei-inhalt">
          <Text style={styles.text} selectable>{offen.text || 'Die Datei enthält keinen Text.'}</Text>
          {offen.gekuerzt ? <Text style={styles.satz}>Hier endet die Vorschau. Die ganze Datei bekommst du über „{teilenText}“.</Text> : null}
        </ScrollView>
      ) : offen.art === 'bild' ? (
        <Videoflaeche id={id} quelle={offen.uri} fuellen="contain" style={styles.flaeche} />
      ) : (
        <DateiInhalt datei={offen} onFehler={() => setUnzeigbar(true)} />
      )}
    </View>
  );
}

const styles = themenStyles((farben) => ({
  seite: { flex: 1, backgroundColor: farben.surface },
  kopf: { flexDirection: 'row', alignItems: 'center', minHeight: sizes.topBar, borderBottomWidth: 0.5, borderBottomColor: farben.border },
  knopf: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titel: { ...typography.name, color: farben.text, flex: 1, textAlign: 'center' },
  flaeche: { flex: 1 },
  mitte: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  satz: { ...typography.body, color: farben.text2, textAlign: 'center' },
  text: { ...typography.body, color: farben.text },
  hinweis: { ...typography.small, color: farben.danger, padding: spacing.md, textAlign: 'center' },
  taste: { paddingHorizontal: spacing.xl, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: farben.brand },
  tasteText: { ...typography.body, fontWeight: '600', color: farben.white },
}));
