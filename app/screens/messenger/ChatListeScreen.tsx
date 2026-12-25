import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, TextInput } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import { FarbfilterSchicht } from '../../components/Farbfilter';
import { Chatfoto } from '../../components/Chatfoto';
import { ChatDatei, DateiAnsicht } from '../../components/DateiAnsicht';
import { Modal } from '../../components/SperrModal';
import { Motiv } from '../../components/Motiv';
import { Videoflaeche, istVideo } from '../../components/Videoflaeche';
import { colors, radius, sizes, spacing, themenStyles, typography, useFarbthema } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { useProfil } from '../../contexts/ProfilContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { ALTES_PAUSE_MS, LANGER_VERLAUF, aeltereLaden, aeltesteStelle, altesAbgleichen, kurztext, linksAus, monatVon, nachLeeren, Reiter, reiterTrifft, reiterVon, seiteLaden, treffer, type Verlaufsstand } from '../../lib/chatverlauf';
import { oeffneLink } from '../../lib/links';
import { frischeAdresse } from '../../lib/medien';
import { useMitNachrichtZu } from '../../lib/useChatVerlauf';
import { useNetz } from '../../lib/medienwahl';
import type { Merkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';
import { Chat, Message } from '../../types';
import { beiAblauf, faelligeEntfernen } from '../../../gemeinsam/nachrichtenfrist';
import * as Medienwahl from '../../../gemeinsam/medienwahl';

const Krypto = require('../../../gemeinsam/krypto') as typeof import('../../../gemeinsam/krypto');
const ChatAbgleich = require('../../../gemeinsam/chatabgleich') as typeof import('../../../gemeinsam/chatabgleich');

const NACHSEHEN_MS = 30000;

export type ListenArt = 'medien' | 'sterne' | 'suche';
/** Was die Infoseiten öffnen: eine der Listen oder „Speicher verwalten“ (ChatSpeicherScreen). */
export type ChatUnterseite = ListenArt | 'speicher';
const TITEL: Record<ListenArt, string> = { medien: 'Medien, Links, Doks', sterne: 'Mit Stern markiert', suche: 'Im Chat suchen' };
const REITER: { key: Reiter; label: string; leer: string }[] = [
  { key: 'medien', label: 'Medien', leer: 'In diesem Chat liegen noch keine Medien.' },
  { key: 'links', label: 'Links', leer: 'In diesem Chat stehen noch keine Links.' },
  { key: 'doks', label: 'Doks', leer: 'In diesem Chat liegen noch keine Dokumente.' },
];

type Reihe = { key: string; monat: string } | { key: string; kacheln: Message[] } | { key: string; m: Message; link?: string };

/**
 * Medien, Links und Doks eines Chats, seine Sterne und die Suche aus der Info
 * (Messenger-Feedback Dezember 2026, Kasten 3). Eine eigene Ansicht statt eines
 * Blatts: So führt Zurück aus dem Chat genau hierher, und iOS zeigt das
 * Vollbild (ein zweites Fenster über einem Blatt bliebe unsichtbar).
 */
export const ChatListeScreen = ({ chat, kanal, art, merk, onBack, onZurNachricht, onOpenBeitrag, onNotice }: {
  chat: Chat;
  kanal: boolean;
  art: ListenArt;
  merk?: Merkzettel;
  onBack: () => void;
  /** Den Chat an dieser Nachricht öffnen, mit `suchtext` im Suchmodus. */
  onZurNachricht: (id: string, suchtext?: string) => void;
  onOpenBeitrag: (b: { id: string; kind: 'post' | 'reel' | 'clip' }) => void;
  onNotice: (text: string) => void;
}) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const fenster = useWindowDimensions();
  // Auf der Website steht die App in einer Spalte, die schmaler ist als das Fenster.
  const [spalte, setSpalte] = useState(0);
  const width = spalte || Math.min(fenster.width, 480);
  const { supabase } = useSupabase();
  const { ichId, users } = useDaten();
  const { markierte, geleerteChats } = useProfil();
  const { an, einstellungen } = useEinstellungen();
  const netz = useNetz();
  const listeRef = useRef<FlatList<Reihe>>(null);
  const { ref: _ref, ...stelle } = useScrollstelle(merk, { liste: listeRef });

  const [reiter, setReiterRoh] = useState<Reiter>((merk?.tab as Reiter) || 'medien');
  const [suche, setSucheRoh] = useState(merk?.suche?.text ?? '');
  const setReiter = (r: Reiter) => { setReiterRoh(r); if (merk) merk.tab = r; listeRef.current?.scrollToOffset({ offset: 0, animated: false }); };
  const setSuche = (text: string) => { setSucheRoh(text); if (merk) merk.suche = text ? { text, id: null } : null; };
  const [alle, setAlle] = useState<Message[]>([]);
  const [stand, setStand] = useState<'laedt' | 'fertig' | 'fehler'>('laedt');
  const [versuch, setVersuch] = useState(0);
  const [vollbild, setVollbild] = useState<{ m: Message; uri: string } | null>(null);
  const [dokument, setDokument] = useState<{ m: Message; datei: ChatDatei } | null>(null);

  const alleRef = useRef(alle);
  alleRef.current = alle;

  // Erst das jüngste Fenster zeigen, dann der Rest des Verlaufs dazu.
  useEffect(() => {
    if (!supabase || !ichId) return;
    let ab = false;
    const ort = { chatId: chat.id, kanal };
    setStand('laedt');
    (async () => {
      const jung = await seiteLaden(supabase, ichId, ort);
      if (ab) return;
      setAlle(jung);
      if (jung.length >= ChatAbgleich.VERLAUF_FENSTER) {
        const r = await aeltereLaden(supabase, ichId, ort, aeltesteStelle(jung), () => false, () => ab);
        if (ab) return;
        setAlle([...r.nachrichten, ...jung]);
      }
      setStand('fertig');
    })().catch((e) => {
      console.warn('Verlauf für die Liste:', e?.message ?? e);
      if (!ab) setStand('fehler');
    });
    return () => { ab = true; };
  }, [supabase, ichId, chat.id, kanal, versuch]);

  // Danach auf dem Laufenden bleiben: neue, bearbeitete und zurückgenommene Nachrichten.
  useEffect(() => {
    if (!supabase || !ichId || stand !== 'fertig') return;
    let ab = false;
    let laeuft = false;
    let nochmal = false;
    let vorher: Verlaufsstand | null = null;
    let klingelDa = false;
    let ausstehend = false;
    let zuletzt = Date.now();
    let altesZuletzt = 0;
    const ort = { chatId: chat.id, kanal };
    const nachsehen = async () => {
      if (laeuft) { nochmal = true; return; }
      laeuft = true;
      ausstehend = true;
      zuletzt = Date.now();
      try {
        const jung = await seiteLaden(supabase, ichId, ort);
        if (ab) return;
        setAlle((alt) => ChatAbgleich.nachrichtenAbgleichen(alt, jung));
        const zusammen = ChatAbgleich.nachrichtenAbgleichen(alleRef.current, jung);
        // Langer Verlauf: `ausstehend` bleibt stehen, der Takt holt den alten Teil nach.
        if (zusammen.length > LANGER_VERLAUF && Date.now() - altesZuletzt < ALTES_PAUSE_MS) return;
        altesZuletzt = Date.now();
        const r = await altesAbgleichen(supabase, ichId, ort, zusammen, vorher, () => ab);
        if (ab) return;
        vorher = r.stand;
        if (r.neu) setAlle(r.neu);
        ausstehend = false;
      } catch (e: any) {
        console.warn('Liste nachsehen:', e?.message ?? e);
      } finally {
        laeuft = false;
        if (nochmal && !ab) { nochmal = false; void nachsehen(); }
      }
    };
    const klingelAus = ChatAbgleich.klingelHoeren(supabase, ChatAbgleich.klingelThema(kanal ? 'kanal' : 'chat', chat.id), () => void nachsehen(), (da) => { klingelDa = da; });
    // Ohne Klingel oder nach einem Fehler sieht die Liste selbst nach.
    const uhr = setInterval(() => {
      if (AppState.currentState === 'active' && (ausstehend || !klingelDa) && Date.now() - zuletzt >= NACHSEHEN_MS) void nachsehen();
    }, 5000);
    return () => { ab = true; clearInterval(uhr); klingelAus(); };
  }, [supabase, ichId, chat.id, kanal, stand]);

  // Selbstlöschende Nachrichten verschwinden zur Frist, auch ohne Netz.
  useEffect(() => beiAblauf(alle, () => setAlle((alt) => faelligeEntfernen(alt, Date.now()))), [alle]);

  useMitNachrichtZu(dokument?.m.id ?? vollbild?.m.id, alle, () => { setDokument(null); setVollbild(null); onNotice('Diese Nachricht gibt es nicht mehr.'); });

  const absender = (m: Message) => (m.senderId === 'me' ? 'Du' : users[m.senderId]?.name ?? '');
  const breite = Math.min(width, 900);
  const jeReihe = breite > 600 ? 5 : 3;
  const seite = Math.floor((breite - 2 * (jeReihe - 1)) / jeReihe);

  const reihen = useMemo<Reihe[]>(() => {
    const da = nachLeeren(alle, geleerteChats[chat.id]);
    const passend = art === 'suche' ? treffer(da, suche)
      : art === 'sterne' ? da.filter((m) => markierte.includes(m.id) && reiterTrifft(m, absender(m), suche)).reverse()
      : da.filter((m) => reiterVon(m).includes(reiter) && reiterTrifft(m, absender(m), suche)).reverse();
    if (art !== 'medien') return passend.map((m) => ({ key: m.id, m }));
    const aus: Reihe[] = [];
    let monat = '';
    let kacheln: Message[] = [];
    for (const m of passend) {
      const neu = monatVon(m);
      if (neu !== monat) { monat = neu; kacheln = []; aus.push({ key: `monat-${neu}`, monat: neu }); }
      if (reiter !== 'medien') {
        const links = reiter === 'links' ? linksAus(m.text) : [];
        if (links.length && !m.standort && !m.kontakt) links.forEach((link, i) => aus.push({ key: `${m.id}-${i}`, m, link }));
        else aus.push({ key: m.id, m });
      } else {
        if (kacheln.length === 0 || kacheln.length === jeReihe) { kacheln = []; aus.push({ key: `k-${m.id}`, kacheln }); }
        kacheln.push(m);
      }
    }
    return aus;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alle, art, reiter, suche, markierte, geleerteChats, users, jeReihe, chat.id]);

  const zeigen = (m: Message) => onZurNachricht(m.id, art === 'suche' ? suche.trim() : undefined);
  const laden = (m: Message, was: 'foto' | 'video') => Medienwahl.entscheiden({
    art: was, netz, werte: einstellungen, datensparen: an('datensparen'), eigen: m.senderId === 'me',
  }).laden;

  const kachel = (m: Message) => {
    const stil = { width: seite, height: seite };
    const g = m.geteilt;
    if (g) {
      const video = g.kind === 'reel' || g.kind === 'clip';
      return (
        <Druck key={m.id} style={stil} testID="liste-beitrag" accessibilityRole="button" accessibilityLabel={`${video ? 'Video' : 'Beitrag'} öffnen: ${kurztext(m)}`}
          onLongPress={() => zeigen(m)} onPress={() => (g.weg ? zeigen(m) : onOpenBeitrag({ id: g.id, kind: g.kind ?? 'post' }))}>
          <Motiv id={g.id} icon={video ? 'play-outline' : 'image-outline'} bild={g.bild} iconSize={26} style={stil} />
          <Zeichen icon={video ? 'play' : 'share-social'} />
        </Druck>
      );
    }
    const video = Medienwahl.art(m.media, m.mediaUrl) === 'video';
    // Ohne übertragene Datei (alte Nachricht, GIF, Sprachnachricht) führt die Kachel zur Nachricht.
    if (!m.mediaUrl || m.media === 'audio') {
      return (
        <Druck key={m.id} style={stil} onPress={() => zeigen(m)} testID="liste-ohne-datei" accessibilityRole="button" accessibilityLabel={`${kurztext(m)}, im Chat zeigen`}>
          <Motiv id={m.id} icon={m.media === 'audio' ? 'mic-outline' : video ? 'videocam-outline' : 'image-outline'} iconSize={26} style={stil} />
        </Druck>
      );
    }
    const oeffnen = (uri: string) => void frischeAdresse(supabase, uri).then((frisch) => {
      // Während der Anfrage zurückgenommen oder abgelaufen: nicht mehr öffnen.
      if (alleRef.current.some((x) => x.id === m.id && !x.zurueckgenommen)) setVollbild({ m, uri: frisch });
    });
    if ((Krypto.istVerschlosseneDatei(m.mediaUrl) || Krypto.istDokumentDatei(m.mediaUrl)) && laden(m, 'foto')) {
      return <Chatfoto key={m.id} id={m.id} adresse={m.mediaUrl} sitzung={m.mediaSitzung} was={m.media === 'gif' ? 'GIF' : 'Foto'} style={stil} onOeffnen={oeffnen} onLongPress={() => zeigen(m)} />;
    }
    const vorschau = laden(m, video ? 'video' : 'foto');
    return (
      <Druck key={m.id} style={stil} onPress={() => (Krypto.istVerschlosseneDatei(m.mediaUrl) || Krypto.istDokumentDatei(m.mediaUrl) ? zeigen(m) : oeffnen(m.mediaUrl!))} onLongPress={() => zeigen(m)}
        testID={video ? 'liste-video' : 'liste-foto'} accessibilityRole="imagebutton" accessibilityLabel={`${video ? 'Video' : 'Foto'} von ${absender(m)} öffnen`}>
        {vorschau
          ? <Videoflaeche id={m.id} quelle={m.mediaUrl} laeuft={false} stumm style={stil} />
          : <Motiv id={m.id} icon={video ? 'videocam-outline' : 'image-outline'} iconSize={26} style={stil} />}
        {video ? <Zeichen icon="play" /> : null}
      </Druck>
    );
  };

  const zeile = (m: Message, link?: string) => {
    const imReiter = art === 'medien';
    const datei = m.media === 'file';
    const tippen = !imReiter ? () => zeigen(m)
      : link ? () => void oeffneLink(link, onNotice)
      : datei ? () => setDokument({ m, datei: { id: m.id, adresse: m.mediaUrl, sitzung: m.mediaSitzung, name: m.datei?.name ?? m.text } })
      : () => zeigen(m);
    const icon = datei ? 'document-text-outline' : link ? 'link-outline' : m.standort ? 'location-outline' : m.kontakt ? 'person-outline'
      : m.media === 'video' ? 'videocam-outline' : m.media ? 'image-outline' : m.geteilt ? 'share-social-outline' : 'chatbubble-outline';
    const neben = [absender(m), m.time, datei && m.datei?.groesse ? Medienwahl.groesse(m.datei.groesse) : ''].filter(Boolean).join(' · ');
    return (
      <View style={styles.zeile}>
        <Druck style={styles.zeileInhalt} onPress={tippen} onLongPress={() => zeigen(m)} accessibilityRole={link ? 'link' : 'button'}
          testID={imReiter ? (datei ? 'liste-dokument' : 'liste-link') : 'liste-nachricht'}>
          <View style={styles.symbol}><Ionicons name={icon} size={20} color={colors.brand} /></View>
          <View style={styles.text}>
            <Text style={[styles.titel, link ? styles.link : null]} numberOfLines={imReiter ? 1 : 3}>{link ?? kurztext(m)}</Text>
            <Text style={styles.unter} numberOfLines={1}>{neben}</Text>
          </View>
        </Druck>
        {imReiter && (link || datei) ? (
          <Druck style={styles.imChat} onPress={() => zeigen(m)} accessibilityRole="button" accessibilityLabel="Im Chat zeigen" testID="liste-im-chat">
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.text2} />
          </Druck>
        ) : null}
      </View>
    );
  };

  const leer = stand === 'laedt' ? '' : suche.trim() ? 'Nichts gefunden.'
    : art === 'medien' ? REITER.find((r) => r.key === reiter)!.leer
    : art === 'sterne' ? 'Noch nichts markiert. Halte eine Nachricht im Chat gedrückt, um sie zu markieren.'
    : `${alle.length.toLocaleString('de-DE')} Nachrichten in diesem Chat.`;

  return (
    <View style={styles.container} onLayout={(e) => setSpalte(e.nativeEvent.layout.width)} testID={`chat-liste-${art}`}>
      <View style={[styles.kopf, { paddingTop: insets.top }]}>
        <Druck style={styles.zurueck} onPress={onBack} accessibilityRole="button" accessibilityLabel="Zurück" testID="liste-zurueck">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        <Text style={styles.kopfTitel} numberOfLines={1}>{TITEL[art]}</Text>
        <View style={styles.zurueck} />
      </View>
      {art === 'medien' ? (
        <View style={styles.reiter} accessibilityRole="tablist">
          {REITER.map((r) => (
            <Druck key={r.key} style={[styles.reiterKnopf, reiter === r.key && styles.reiterAn]} onPress={() => setReiter(r.key)}
              accessibilityRole="tab" accessibilityState={{ selected: reiter === r.key }} testID={`reiter-${r.key}`}>
              <Text style={[styles.reiterText, reiter === r.key && styles.reiterTextAn]}>{r.label}</Text>
            </Druck>
          ))}
        </View>
      ) : null}
      <View style={styles.suchzeile}>
        <Ionicons name="search-outline" size={18} color={colors.text3} />
        <TextInput
          style={styles.feld}
          value={suche}
          onChangeText={setSuche}
          placeholder={art === 'medien' ? { medien: 'Absender oder Monat', links: 'Linktext, Absender oder Monat', doks: 'Dateiname, Absender oder Monat' }[reiter] : 'Wonach suchst du?'}
          placeholderTextColor={colors.text3}
          autoFocus={art === 'suche' && !suche}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={art === 'medien' ? `${REITER.find((r) => r.key === reiter)!.label} durchsuchen` : 'Suchen'}
          testID="liste-suche"
        />
        {suche ? (
          <Druck onPress={() => setSuche('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Suche leeren">
            <Ionicons name="close-circle" size={18} color={colors.text3} />
          </Druck>
        ) : null}
      </View>
      <FlatList
        ref={listeRef}
        {...stelle}
        style={styles.flaeche}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl, width: breite, alignSelf: 'center' }}
        data={reihen}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={5}
        renderItem={({ item: r }) => ('monat' in r ? <Text style={styles.monat}>{r.monat}</Text>
          : 'kacheln' in r ? <View style={styles.kacheln}>{r.kacheln.map(kachel)}</View> : zeile(r.m, r.link))}
        ListEmptyComponent={leer ? <Text style={styles.leer} testID="liste-leer">{leer}</Text> : undefined}
        ListFooterComponent={stand === 'laedt' ? <ActivityIndicator style={styles.laden} color={colors.brand} />
          : stand === 'fehler' ? (
            <Druck style={styles.nochmal} onPress={() => setVersuch((v) => v + 1)} accessibilityRole="button" testID="liste-nochmal">
              <Text style={styles.nochmalText}>Nicht alles geladen. Tippen für neuen Versuch</Text>
            </Druck>
          ) : undefined}
      />

      <DateiAnsicht datei={dokument?.datei ?? null} onZu={() => setDokument(null)} />
      <Modal visible={!!vollbild} animationType="fade" statusBarTranslucent onRequestClose={() => setVollbild(null)}>
        <View style={styles.vollbild} testID="liste-vollbild">
          {vollbild ? <Videoflaeche id={vollbild.m.id} quelle={vollbild.uri} laeuft={istVideo(vollbild.uri)} stumm={false} schleife fuellen="contain" dunkel style={styles.flaeche} /> : null}
          <Druck style={[styles.vollKnopf, { top: insets.top + spacing.sm, left: spacing.md }]} onPress={() => setVollbild(null)} accessibilityRole="button" accessibilityLabel="Schließen" testID="liste-vollbild-zu">
            <Ionicons name="close" size={24} color={colors.white} />
          </Druck>
          <Druck style={[styles.vollKnopf, styles.vollText, { bottom: insets.bottom + spacing.lg }]}
            onPress={() => { const m = vollbild!.m; setVollbild(null); zeigen(m); }} accessibilityRole="button" testID="liste-vollbild-chat">
            <Text style={styles.vollTextInhalt}>Im Chat zeigen</Text>
          </Druck>
        </View>
        {/* Kasten 21: Vollbild-Fenster — Farbfilter-Fläche als letztes Kind. */}
        <FarbfilterSchicht />
      </Modal>
    </View>
  );
};

const Zeichen = ({ icon }: { icon: 'play' | 'share-social' }) => (
  <View style={styles.zeichen} pointerEvents="none"><Ionicons name={icon} size={13} color={colors.white} /></View>
);

const styles = themenStyles((farben) => ({
  container: { flex: 1, backgroundColor: farben.surface },
  flaeche: { flex: 1 },
  kopf: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderBottomColor: farben.border },
  zurueck: { width: 52, height: sizes.topBar, alignItems: 'center', justifyContent: 'center' },
  kopfTitel: { ...typography.h3, color: farben.text, flex: 1, textAlign: 'center' },
  reiter: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: farben.border },
  reiterKnopf: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  reiterAn: { borderBottomColor: farben.brand },
  reiterText: { ...typography.body, color: farben.text2 },
  reiterTextAn: { color: farben.brand, fontWeight: '600' },
  suchzeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: farben.surface2 },
  feld: { ...typography.body, flex: 1, minWidth: 0, height: 42, color: farben.text },
  monat: { ...typography.small, fontWeight: '600', color: farben.text2, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  kacheln: { flexDirection: 'row', gap: 2, marginBottom: 2 },
  zeichen: { position: 'absolute', left: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  zeile: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderBottomColor: farben.border },
  zeileInhalt: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingVertical: 11 },
  symbol: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: farben.brandSoft },
  text: { flex: 1, minWidth: 0 },
  titel: { ...typography.body, color: farben.text },
  link: { color: farben.brand },
  unter: { ...typography.small, fontWeight: '400', color: farben.text3, marginTop: 2 },
  imChat: { width: 52, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  leer: { ...typography.body, color: farben.text2, padding: spacing.xl, textAlign: 'center' },
  laden: { margin: spacing.xl },
  nochmal: { alignSelf: 'center', minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg },
  nochmalText: { ...typography.small, fontWeight: '600', color: farben.brand },
  vollbild: { flex: 1, backgroundColor: '#000' },
  vollKnopf: { position: 'absolute', minWidth: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  vollText: { alignSelf: 'center', paddingHorizontal: spacing.lg },
  vollTextInhalt: { ...typography.body, fontWeight: '600', color: '#fff' },
}));
