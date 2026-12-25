import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { GifBild } from './GifBild';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StickerForm } from '../../gemeinsam/chatkarten';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { STICKER as EMOJIS } from '../constants/sticker';
import { ausGalerie, gifAusGalerie } from '../lib/aufnehmen';
import { browserBreite } from '../lib/browserBreite';
import { HilfeKarte } from './HilfeKarte';
import { GifTreffer, gifsSuchen, gifZugangLaden, gifZustimmen, useGifZugang } from '../lib/gifSuche';
import { frischeAdresse } from '../lib/medien';
import { Ausschnitt, EigenerSticker, stickerErstellen, stickerLaden, stickerLoeschen, stickerVorbild } from '../lib/sticker';
import { Message } from '../types';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { StickerZuschnitt, formRundung } from './StickerZuschnitt';

const Hilfe = require('../../gemeinsam/hilfe') as typeof import('../../gemeinsam/hilfe');
const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

type Reiter = 'emoji' | 'sticker' | 'gif';
const REITER: { key: Reiter; name: string }[] = [{ key: 'emoji', name: 'Emojis' }, { key: 'sticker', name: 'Sticker' }, { key: 'gif', name: 'GIF' }];

interface Props {
  visible: boolean;
  client: SupabaseClient | null;
  ichId?: string | null;
  onClose: () => void;
  /** Ein Emoji kommt in den Entwurf, gesendet wird es mit der Nachricht. */
  onEmoji: (zeichen: string) => void;
  /** Schreibt in die Datenbank; false, wenn nichts rausging. Fehler kommen über `melden` ins Blatt. */
  onAnhang: (teil: Partial<Message> & { text: string }, melden: (satz: string) => void) => Promise<boolean>;
}

/**
 * Emojis, Sticker und GIFs — der Knopf rechts im Eingabefeld.
 *
 * Kasten 28/6.3 (28.09.2026) legte das Blatt an, Messenger-Feedback (Dezember
 * 2026) Kasten 7 baute es um: Emojis haben ihren eigenen Reiter, Sticker sind
 * eigene Bilder aus der Sammlung, GIFs kommen aus der Suche über KLIPY (ab 16,
 * nach Zustimmung, lib/gifSuche.ts) oder wie bisher aus der Galerie.
 *
 * Meldungen stehen im Blatt: Der Toast der Seite läge dahinter.
 */
export const GifStickerSheet = ({ visible, client, ichId, onClose, onEmoji, onAnhang }: Props) => {
  useFarbthema();
  const { width } = useWindowDimensions();
  const [reiter, setReiter] = useState<Reiter>('emoji');
  const [meldung, setMeldung] = useState('');
  /** Kennung dessen, was gerade läuft. Solange nimmt das Blatt nichts Zweites an. */
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const laeuftRef = useRef(false);
  const offen = useRef(visible);
  offen.current = visible;

  const [sticker, setSticker] = useState<EigenerSticker[] | null>(null);
  const [stickerFehler, setStickerFehler] = useState(false);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [weg, setWeg] = useState<EigenerSticker | null>(null);
  const [vorbild, setVorbild] = useState<{ uri: string; breite: number; hoehe: number } | null>(null);

  const zugang = useGifZugang(client, ichId, visible && reiter === 'gif');
  const [wort, setWort] = useState('');
  const [gesucht, setGesucht] = useState('');
  const [treffer, setTreffer] = useState<GifTreffer[]>([]);
  const [mehr, setMehr] = useState(false);
  const [seite, setSeite] = useState(1);
  const [gifStand, setGifStand] = useState<'laedt' | 'da' | 'fehler'>('laedt');
  const anfrage = useRef<AbortController | null>(null);

  const stickerHolen = useCallback(async () => {
    if (!client || !ichId) return;
    setStickerFehler(false);
    try { setSticker(await stickerLaden(client)); } catch { setStickerFehler(true); }
  }, [client, ichId]);

  useEffect(() => { setSticker(null); }, [ichId]);
  useEffect(() => { if (visible && reiter === 'sticker') void stickerHolen(); }, [visible, reiter, stickerHolen]);
  useEffect(() => { setMeldung(''); setWeg(null); setBearbeiten(false); }, [visible, reiter]);
  useEffect(() => { if (!visible) { setVorbild(null); setWort(''); } }, [visible]);

  const gifHolen = useCallback(async (q: string, s: number) => {
    anfrage.current?.abort();
    // OF Allein 17: solche Wörter gehen nicht an KLIPY; statt GIFs steht dort Hilfe.
    if (Hilfe.istKrise(q)) { setTreffer([]); setMehr(false); setGesucht(q); setSeite(1); setGifStand('da'); return; }
    const steuerung = new AbortController();
    anfrage.current = steuerung;
    setGifStand('laedt');
    if (s === 1) { setTreffer([]); setMehr(false); }
    setGesucht(q);
    setSeite(s);
    try {
      const r = await gifsSuchen(q, s, steuerung.signal);
      if (steuerung.signal.aborted) return;
      setTreffer((alt) => (s === 1 ? r.treffer : [...alt, ...r.treffer.filter((t) => !alt.some((a) => a.id === t.id))]));
      setMehr(r.mehr);
      setGifStand('da');
    } catch (e: any) {
      if (steuerung.signal.aborted) return;
      setMeldung(e?.message ?? 'KLIPY ist nicht erreichbar.');
      setGifStand('fehler');
    }
  }, []);

  // Auch während der neuen Prüfung: Die Treffer bleiben stehen, gifsSuchen wartet auf die Antwort.
  const suchbar = visible && reiter === 'gif' && (zugang.stand === 'bereit' || zugang.prueft === true) && zugang.zugestimmt;
  // Vorschläge beim Öffnen. Gesucht wird erst mit der Suchtaste, nicht bei jedem Buchstaben.
  useEffect(() => {
    if (suchbar) void gifHolen('', 1);
    return () => anfrage.current?.abort();
  }, [suchbar, gifHolen]);

  const nacheinander = async (kennung: string, was: () => Promise<void>) => {
    if (laeuftRef.current) return;
    laeuftRef.current = true;
    setLaeuft(kennung);
    setMeldung('');
    try { await was(); } catch (e: any) { setMeldung(e?.message ?? 'Das ging nicht. Bitte erneut versuchen.'); } finally { laeuftRef.current = false; setLaeuft(null); }
  };
  /** Frisch unterschrieben: Die Adresse der Anzeige läuft ab, wenn die Sammlung lange offen steht. */
  const stickerSenden = async (s: EigenerSticker) => senden(s.id, { text: ChatKarten.stickerAlsText(s.form), media: 'sticker' }, () => frischeAdresse(client, s.adresse));

  const senden = (kennung: string, teil: Partial<Message> & { text: string }, bild?: () => Promise<string>) => nacheinander(kennung, async () => {
    if (bild) teil = { ...teil, bildUri: await bild() };
    let grund = '';
    if (await onAnhang(teil, (satz) => { grund = satz; })) { if (offen.current) onClose(); } else setMeldung(grund || 'Das ging nicht raus. Bitte erneut versuchen.');
  });

  const neuerSticker = () => nacheinander('neu', async () => {
    const uri = await ausGalerie('photo', setMeldung, false);
    if (uri) setVorbild(await stickerVorbild(uri));
  });
  const speichern = (teil: Ausschnitt, form: StickerForm) => nacheinander('speichern', async () => {
    if (!client || !ichId || !vorbild) return;
    await stickerErstellen(client, ichId, vorbild.uri, teil, form);
    setVorbild(null);
    await stickerHolen();
  });
  const loeschen = (s: EigenerSticker) => nacheinander('loeschen', async () => {
    if (!client) return;
    await stickerLoeschen(client, s);
    setWeg(null);
    setSticker((alt) => alt?.filter((x) => x.id !== s.id) ?? alt);
  });
  const galerieGif = () => nacheinander('galerie', async () => {
    const gif = await gifAusGalerie(setMeldung);
    if (!gif) return;
    let grund = '';
    if (await onAnhang({ text: 'GIF', media: 'gif', bildUri: gif.uri, datei: { name: 'GIF.gif', groesse: gif.groesse ?? 0 } }, (satz) => { grund = satz; })) { if (offen.current) onClose(); } else setMeldung(grund || 'Das GIF ging nicht raus. Bitte erneut versuchen.');
  });
  // Während des Sendens nicht schließen: Der Ausgang stünde sonst nirgends.
  const zu = () => { if (!laeuftRef.current) onClose(); };

  const spalte = Math.floor((Math.min(width, browserBreite(width)) - spacing.lg * 2 - spacing.sm) / 2);
  const spalten: GifTreffer[][] = [[], []];
  const hoch = [0, 0];
  for (const t of treffer) { const k = hoch[0] <= hoch[1] ? 0 : 1; spalten[k].push(t); hoch[k] += t.hoehe / t.breite; }

  const galerieKnopf = (
    <Druck style={styles.galerie} onPress={galerieGif} disabled={!!laeuft} accessibilityRole="button" accessibilityLabel="GIF aus der Galerie wählen" testID="gif-galerie">
      {laeuft === 'galerie' ? <ActivityIndicator color={colors.brand} /> : <Ionicons name="images-outline" size={18} color={colors.brand} />}
      <Text style={styles.galerieText}>GIF aus der Galerie wählen</Text>
    </Druck>
  );

  return (
    <SheetRahmen visible={visible} title={vorbild ? 'Sticker zuschneiden' : 'Emojis, Sticker und GIFs'} onClose={vorbild ? () => { if (!laeuftRef.current) setVorbild(null); } : zu} hoch>
      {vorbild ? null : (
        <View style={styles.reiter} accessibilityRole="tablist">
          {REITER.map(({ key, name }) => {
            const an = key === reiter;
            return (
              <Druck key={key} style={[styles.reiterKnopf, an && styles.reiterKnopfAn]} onPress={() => { if (!laeuftRef.current) setReiter(key); }}
                accessibilityRole="tab" accessibilityState={{ selected: an }} accessibilityLabel={name} testID={`blatt-reiter-${key}`}>
                <Text style={[styles.reiterText, an && styles.reiterTextAn]}>{name}</Text>
              </Druck>
            );
          })}
        </View>
      )}
      {meldung ? <Text style={styles.meldung} accessibilityRole="alert" testID="blatt-meldung">{meldung}</Text> : null}

      {vorbild ? (
        <ScrollView keyboardShouldPersistTaps="handled">
          <StickerZuschnitt bild={vorbild} laeuft={laeuft === 'speichern'} onFertig={speichern} onAbbrechen={() => setVorbild(null)} />
        </ScrollView>
      ) : reiter === 'emoji' ? (
        <ScrollView contentContainerStyle={styles.raster}>
          {EMOJIS.map((e) => (
            <Druck key={e} style={({ pressed }) => [styles.emoji, pressed && styles.gedrueckt]} accessibilityRole="button" accessibilityLabel={`Emoji ${e}`}
              onPress={() => onEmoji(e)} testID="blatt-emoji">
              <Text style={styles.emojiZeichen}>{e}</Text>
            </Druck>
          ))}
        </ScrollView>
      ) : reiter === 'sticker' ? (
        <>
          {weg ? (
            <View style={styles.frage}>
              <Text style={styles.frageText}>Sticker aus deiner Sammlung löschen?</Text>
              <Druck onPress={() => setWeg(null)} disabled={!!laeuft} style={styles.frageKnopf} accessibilityRole="button"><Text style={styles.frageNein}>Abbrechen</Text></Druck>
              <Druck onPress={() => loeschen(weg)} disabled={!!laeuft} style={styles.frageKnopf} accessibilityRole="button" testID="sticker-loeschen-ja"><Text style={styles.frageJa}>Löschen</Text></Druck>
            </View>
          ) : sticker?.length ? (
            <Druck style={styles.bearbeiten} onPress={() => setBearbeiten((b) => !b)} accessibilityRole="button" testID="sticker-bearbeiten">
              <Text style={styles.bearbeitenText}>{bearbeiten ? 'Fertig' : 'Bearbeiten'}</Text>
            </Druck>
          ) : null}
          <ScrollView contentContainerStyle={styles.raster}>
            <Druck style={[styles.sticker, styles.neu]} onPress={neuerSticker} disabled={!!laeuft} accessibilityRole="button" accessibilityLabel="Sticker aus Foto erstellen" testID="sticker-neu">
              {laeuft === 'neu' ? <ActivityIndicator color={colors.brand} /> : <Ionicons name="add" size={30} color={colors.brand} />}
              <Text style={styles.neuText}>Aus Foto</Text>
            </Druck>
            {(sticker ?? []).map((s, i) => (
              <Druck key={s.id} style={styles.sticker} disabled={!!laeuft} accessibilityRole="button" testID="sticker-eigen"
                accessibilityLabel={bearbeiten ? `Sticker ${i + 1} löschen` : `Sticker ${i + 1} senden`}
                onPress={() => (bearbeiten ? setWeg(s) : stickerSenden(s))}>
                <Image source={{ uri: s.bild }} style={[styles.stickerBild, { borderRadius: formRundung(s.form, 84) }, laeuft === s.id && styles.blass]} />
                {laeuft === s.id ? <ActivityIndicator style={styles.dreher} color={colors.brand} /> : null}
                {bearbeiten ? <View style={styles.marke}><Ionicons name="close" size={14} color={colors.white} /></View> : null}
              </Druck>
            ))}
            {stickerFehler ? (
              <Druck style={styles.leer} onPress={stickerHolen} accessibilityRole="button" testID="sticker-nochmal"><Text style={styles.text}>Deine Sticker ließen sich nicht laden. Tippen für neuen Versuch</Text></Druck>
            ) : sticker && !sticker.length ? (
              <View style={styles.leer} testID="sticker-leer"><Text style={styles.text}>Noch keine Sticker. Erstelle einen aus einem Foto oder halte einen Sticker im Chat gedrückt, um ihn zu speichern.</Text></View>
            ) : !sticker ? <ActivityIndicator style={styles.leer} color={colors.brand} /> : null}
          </ScrollView>
        </>
      ) : suchbar ? (
        <>
          <View style={styles.suchzeile}>
            <Ionicons name="search-outline" size={18} color={colors.text3} />
            {/* Platzhalter wörtlich so: Vorgabe von KLIPY. */}
            <TextInput style={styles.feld} value={wort} onChangeText={setWort} placeholder="Search KLIPY" placeholderTextColor={colors.text3} maxLength={100}
              returnKeyType="search" onSubmitEditing={() => { setMeldung(''); void gifHolen(wort.trim(), 1); }} accessibilityLabel="GIFs bei KLIPY suchen" testID="gif-suche" />
            {wort ? (
              <Druck onPress={() => { setWort(''); setMeldung(''); if (gesucht) void gifHolen('', 1); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Suche leeren" testID="gif-leeren">
                <Ionicons name="close-circle" size={18} color={colors.text3} />
              </Druck>
            ) : null}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.gifInhalt} testID="gif-liste">
            {Hilfe.istKrise(gesucht) ? <HilfeKarte art="suche" /> : <Text style={styles.kopf}>{gesucht ? `Treffer für „${gesucht}“` : 'Vorschläge'}</Text>}
            <View style={styles.gifSpalten}>
              {spalten.map((liste, k) => (
                <View key={k} style={{ width: spalte, gap: spacing.sm }}>
                  {liste.map((g) => (
                    <Druck key={g.id} disabled={!!laeuft} accessibilityRole="button" accessibilityLabel={`GIF senden: ${g.titel}`} testID="gif-treffer"
                      onPress={() => senden(g.id, { text: ChatKarten.gifAlsText(g), media: 'gif' })}>
                      <GifBild uri={g.klein} style={[styles.gifBild, { width: spalte, height: Math.round(spalte * g.hoehe / g.breite) }, laeuft === g.id && styles.blass]} />
                      {laeuft === g.id ? <ActivityIndicator style={styles.dreher} color={colors.brand} /> : null}
                    </Druck>
                  ))}
                </View>
              ))}
            </View>
            {gifStand === 'laedt' ? <ActivityIndicator color={colors.brand} />
              : gifStand === 'fehler' ? <Druck onPress={() => { setMeldung(''); void gifHolen(gesucht, seite); }} style={styles.mehr} accessibilityRole="button" testID="gif-nochmal"><Text style={styles.galerieText}>Erneut versuchen</Text></Druck>
              : !treffer.length ? Hilfe.istKrise(gesucht) ? null : <Text style={styles.text}>Nichts gefunden. Versuch es mit einem anderen Wort.</Text>
              : mehr ? <Druck onPress={() => void gifHolen(gesucht, seite + 1)} style={styles.mehr} accessibilityRole="button" testID="gif-mehr"><Text style={styles.galerieText}>Mehr anzeigen</Text></Druck> : null}
            <Druck onPress={() => void gifZustimmen(false)} style={styles.mehr} accessibilityRole="button" testID="gif-widerrufen">
              <Text style={styles.klein}>KLIPY nicht mehr verwenden</Text>
            </Druck>
          </ScrollView>
          {galerieKnopf}
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.gif}>
          {zugang.stand === 'laedt' ? <ActivityIndicator color={colors.brand} />
            : zugang.stand === 'bereit' ? (
              <View style={styles.hinweis} testID="gif-zustimmung">
                <Text style={styles.titel}>GIFs suchen mit KLIPY</Text>
                <Text style={styles.text}>
                  Die Suche läuft über KLIPY (Kikliko, Inc., USA). Dein Gerät schickt dein Suchwort direkt dorthin und lädt die GIFs von dort, auch die in deinen Chats. KLIPY sieht dabei deine IP-Adresse, aber nicht deinen Namen, deine Nummer oder dein Konto. Mehr dazu in der Datenschutzerklärung.
                </Text>
                <Druck style={styles.haupt} onPress={() => void gifZustimmen(true)} accessibilityRole="button" testID="gif-zustimmen"><Text style={styles.hauptText}>Zustimmen und GIFs zeigen</Text></Druck>
              </View>
            ) : (
              <View style={styles.hinweis} testID={`gif-${zugang.stand}`}>
                <Text style={styles.titel}>{zugang.stand === 'alter' ? 'GIF-Suche ab 16' : zugang.stand === 'aus' ? 'GIF aus deiner Galerie' : 'Keine Verbindung'}</Text>
                <Text style={styles.text}>
                  {zugang.stand === 'alter' ? 'Die Suche läuft über einen fremden Dienst, der erst ab 16 erlaubt ist. GIFs aus deiner Galerie kannst du trotzdem senden.'
                    : zugang.stand === 'aus' ? 'Die GIF-Suche ist noch nicht eingeschaltet. Ein GIF aus deiner Galerie kannst du senden.'
                    : 'Ob die GIF-Suche geht, ließ sich nicht prüfen.'}
                </Text>
                {zugang.stand === 'fehler' && client && ichId ? (
                  <Druck style={styles.mehr} onPress={() => void gifZugangLaden(client, ichId, true)} accessibilityRole="button" testID="gif-zugang-nochmal"><Text style={styles.galerieText}>Erneut versuchen</Text></Druck>
                ) : null}
              </View>
            )}
          {galerieKnopf}
        </ScrollView>
      )}
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  reiter: { flexDirection: 'row', marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: 3, borderRadius: radius.soft, backgroundColor: colors.surface2 },
  reiterKnopf: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.soft - 3 },
  reiterKnopfAn: { backgroundColor: colors.surface },
  reiterText: { ...typography.name, color: colors.text2 },
  reiterTextAn: { color: colors.text },
  meldung: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, fontSize: 14, color: colors.danger },
  raster: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  emoji: { width: '20%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  gedrueckt: { backgroundColor: colors.surface2 },
  emojiZeichen: { fontSize: 40 },
  sticker: { width: '25%', height: 96, alignItems: 'center', justifyContent: 'center' },
  stickerBild: { width: 84, height: 84, backgroundColor: colors.surface3 },
  neu: { gap: 2 },
  neuText: { fontSize: 12.5, color: colors.brand },
  blass: { opacity: 0.4 },
  dreher: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  marke: { position: 'absolute', top: 2, right: 2, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger },
  bearbeiten: { alignSelf: 'flex-end', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  bearbeitenText: { fontSize: 14, color: colors.brand },
  frage: { flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  frageText: { flex: 1, fontSize: 14, color: colors.text },
  frageKnopf: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  frageNein: { fontSize: 14, color: colors.text2 },
  frageJa: { fontSize: 14, fontWeight: '600' as const, color: colors.danger },
  leer: { width: '75%', minHeight: 96, justifyContent: 'center', paddingHorizontal: spacing.md },
  text: { ...typography.message, color: colors.text2 },
  suchzeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.soft, backgroundColor: colors.surface2 },
  feld: { flex: 1, height: 44, fontSize: 16, color: colors.text },
  gifInhalt: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  gifSpalten: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  gifBild: { borderRadius: radius.sm, backgroundColor: colors.surface3 },
  kopf: { ...typography.name, color: colors.text },
  mehr: { alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  klein: { fontSize: 12.5, color: colors.text3 },
  gif: { paddingBottom: spacing.xl, gap: spacing.lg },
  hinweis: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  titel: { ...typography.name, color: colors.text },
  haupt: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: colors.brand },
  hauptText: { ...typography.name, color: colors.white },
  galerie: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: colors.brandSoft },
  galerieText: { ...typography.name, color: colors.brand },
}));
