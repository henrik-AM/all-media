import React, { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GifBild } from './GifBild';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GifVerweis } from '../../gemeinsam/chatkarten';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { gifZugangLaden, gifZustimmen, useGifZugang } from '../lib/gifSuche';
import { Text } from './AppText';
import { Druck } from './Druck';

const BREITE = 220;
const HOEHE = 260;

/**
 * Ein GIF aus der Suche in der Chatblase (Kasten 7).
 *
 * Das Bild liegt bei KLIPY, und mit jedem Laden sieht KLIPY die IP-Adresse.
 * Darum gilt fürs Ansehen dasselbe wie fürs Suchen: ab 16, eingeschaltet und
 * zugestimmt. Sonst steht hier der Grund, und es geht kein Aufruf hinaus.
 */
export function KlipyGif({ gif, client, ichId, laden, onLongPress }: {
  gif: GifVerweis;
  client: SupabaseClient | null;
  ichId?: string | null;
  /** false: Der automatische Download ist für dieses Netz aus. */
  laden: boolean;
  onLongPress?: () => void;
}) {
  useFarbthema();
  const { stand, zugestimmt, prueft } = useGifZugang(client, ichId);
  const gezeigt = useRef(false);
  const [frei, setFrei] = useState(false);
  const [fehler, setFehler] = useState(false);
  const faktor = Math.min(BREITE / gif.breite, HOEHE / gif.hoehe);
  const groesse = { width: Math.max(80, Math.round(gif.breite * faktor)), height: Math.max(60, Math.round(gif.hoehe * faktor)) };

  // Während die Freigabe neu geprüft wird, bleibt nur stehen, was schon geladen ist.
  gezeigt.current = (stand === 'bereit' || (prueft === true && gezeigt.current)) && zugestimmt && (laden || frei) && !fehler;
  if (gezeigt.current) {
    return (
      <Druck onLongPress={onLongPress} delayLongPress={450} accessibilityRole="image" accessibilityLabel={`GIF: ${gif.titel}`} testID="klipy-gif">
        <GifBild uri={gif.url} style={[styles.bild, groesse]} onError={() => setFehler(true)} />
      </Druck>
    );
  }
  const nochmal = () => { setFehler(false); setFrei(true); if (stand === 'fehler' && client && ichId) void gifZugangLaden(client, ichId, true); };
  const [text, knopf, tun] = stand === 'laedt' ? ['', '', undefined]
    : stand === 'alter' ? ['GIFs aus der Suche gibt es erst ab 16.', '', undefined]
    : stand === 'aus' ? ['Die GIF-Suche ist gerade ausgeschaltet.', '', undefined]
    : stand === 'fehler' || fehler ? ['GIF nicht geladen.', 'Erneut versuchen', nochmal]
    : !zugestimmt ? ['Dieses GIF liegt bei KLIPY (USA). Beim Laden sieht KLIPY deine IP-Adresse, beim Suchen auch dein Suchwort.', 'Zustimmen und laden', () => { setFrei(true); void gifZustimmen(true); }]
    : ['', 'GIF laden', () => setFrei(true)];
  return (
    <Druck style={styles.karte} onPress={tun} onLongPress={onLongPress} delayLongPress={450} accessibilityRole={tun ? 'button' : undefined}
      accessibilityLabel={`GIF: ${gif.titel}. ${text} ${knopf}`} testID={`klipy-gif-${stand === 'bereit' ? (fehler ? 'fehler' : zugestimmt ? 'tippen' : 'zustimmen') : stand}`}>
      {stand === 'laedt' ? <ActivityIndicator color={colors.text2} /> : (
        <>
          <Text style={styles.titel} numberOfLines={2}>GIF: {gif.titel}</Text>
          {text ? <Text style={styles.text}>{text}</Text> : null}
          {knopf ? <View style={styles.knopf}><Text style={styles.knopfText}>{knopf}</Text></View> : null}
        </>
      )}
    </Druck>
  );
}

const styles = themenStyles((colors) => ({
  bild: { borderRadius: radius.md, backgroundColor: colors.surface3 },
  karte: { width: BREITE, minHeight: 90, padding: spacing.md, gap: spacing.xs, borderRadius: radius.md, justifyContent: 'center', backgroundColor: colors.surface3 },
  titel: { ...typography.name, color: colors.text },
  text: { fontSize: 13, lineHeight: 18, color: colors.text2 },
  knopf: { alignSelf: 'flex-start', marginTop: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.brand },
  knopfText: { fontSize: 13, fontWeight: '600' as const, color: colors.white },
}));
