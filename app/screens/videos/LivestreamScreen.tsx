import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { Schalter } from '../../components/Schalter';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useSupabase } from '../../contexts/SupabaseContext';
import { useDaten } from '../../contexts/DatenContext';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { useAktionen } from '../../lib/useAktionen';
import { ladeSpendenSumme, ladeStreamKommentare } from '../../lib/daten';
import * as Aktion from '../../lib/aktionen';
import { HilfeBlatt } from '../../components/HilfeKarte';
import { UmfrageKarte } from '../../components/UmfrageKarte';
import { KarteErstellenSheet } from '../../components/KarteErstellenSheet';
import { useLiveUmfrage } from '../../lib/liveUmfrage';
import { useLiveZuschauer } from '../../lib/liveZuschauer';
import { LiveAntwortLeiste, LiveKommentarZeile } from '../../components/LiveAntwort';

const Hilfe = require('../../../gemeinsam/hilfe') as typeof import('../../../gemeinsam/hilfe');

// Spendentexte („vorgemerkt, nicht bezahlt“) — einmal für App und Website.
const Spende = require('../../../gemeinsam/spende') as typeof import('../../../gemeinsam/spende');

interface Props {
  /** Nach dem Ende — ob die Aufzeichnung veroeffentlicht oder geloescht wurde. */
  onEnd: (veroeffentlicht: boolean) => void;
  /** Einmal beim Aufmachen — damit im eigenen Profil steht, dass gesendet wird. */
  onStart?: () => void;
  onNotice?: (text: string) => void;
}

interface Kommentar {
  id: string;
  name: string;
  text: string;
  zeit: string;
  /** Nachtrag 4.3c: Zitat des Kommentars, auf den geantwortet wurde. */
  antwortAuf?: { id: string; name: string; text: string; fehlt?: boolean };
}

const zweistellig = (n: number) => String(n).padStart(2, '0');

/**
 * Prototyp-Frame "VP + erstellen" -> Livestream.
 *
 * Ohne Streaming-Server gibt es kein echtes Bild. Was hier steht, ist alles
 * echt: die Zeit laeuft mit, gezaehlt wird, wer wirklich zusieht, und nach dem Ende
 * entscheidet der Host, ob die Aufzeichnung als Querformat-Video erscheint.
 */
export const LivestreamScreen = ({ onEnd, onStart, onNotice }: Props) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { supabase } = useSupabase();
  const { ichId } = useDaten();
  const aktionen = useAktionen(onNotice);
  const einstellungen = useEinstellungen();
  const [sekunden, setSekunden] = useState(0);
  /** Gesendet ist, jetzt steht die Wahl: veroeffentlichen oder loeschen. */
  const [vorbei, setVorbei] = useState(false);
  const [schliesst, setSchliesst] = useState(false);

  /*
   * Die Live-Kommentarspalte aus dem Handbuch.
   *
   * Damit Kommentare und Spenden irgendwo hingehoeren koennen, wird der
   * Stream beim Start als Beitrag angelegt und nicht erst am Ende. Vorher
   * gab es waehrend der Sendung nichts, worauf sich etwas beziehen konnte —
   * und deshalb auch keine Kommentare und keine Spenden, obwohl der
   * Spendencode in den Einstellungen genau dafuer da ist.
   *
   * Am Ende bleibt derselbe Beitrag als Aufzeichnung stehen. Ein zweiter
   * waere ein Duplikat, und die Kommentare haetten am falschen geklebt.
   */
  const [postId, setPostId] = useState<string | null>(null);
  /** Das laufende Anlegen: Wer sofort beendet, wartet darauf, sonst bliebe der Beitrag live. */
  const anlegen = useRef<Promise<string | null>>(Promise.resolve(null));
  /** Über den eigenen Knopf abgeschlossen. */
  const fertig = useRef(false);
  const [kommentare, setKommentare] = useState<Kommentar[]>([]);
  const [spenden, setSpenden] = useState(0);
  const [entwurf, setEntwurf] = useState('');
  /** Nachtrag 4.3c: der Live-Kommentar, auf den gerade geantwortet wird. */
  const [antwortAn, setAntwortAn] = useState<Kommentar | null>(null);
  const feldRef = useRef<TextInputInstance>(null);

  // Einmal beim Aufmachen: ab jetzt steht im eigenen Profil, dass gesendet
  // wird. Vorher wusste das nur dieser Bildschirm.
  useEffect(() => {
    onStart?.();

    if (!supabase || !ichId) return;
    let abgebrochen = false;
    anlegen.current = Aktion.beitragAnlegen(supabase, ichId, {
      art: 'clip',
      titel: 'Livestream',
      beschreibung: 'Läuft gerade',
      format: 'live',
    })
      .then((id) => {
        if (!abgebrochen) setPostId(id);
        return id;
      })
      .catch((e: any) => {
        // Nicht am Senden hindern. Ohne Beitrag gibt es nur keine
        // Kommentarspalte — das ist schlechter, aber kein Grund, den Stream
        // gar nicht erst anzufangen.
        console.error('Livestream-Beitrag anlegen fehlgeschlagen:', e?.message ?? e);
        onNotice?.('Die Kommentarspalte konnte nicht geöffnet werden');
        return null;
      });

    return () => {
      abgebrochen = true;
      // Verlassen ohne „Beenden“ (Browser, Abmeldung), auch bevor der Beitrag da war: Sonst bliebe er ohne Lebenszeichen für immer live.
      if (!fertig.current) void anlegen.current?.then((id) => (id ? Aktion.streamBeenden(supabase, id) : null)).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * Die Spalte alle vier Sekunden nachladen.
   *
   * Ein Live-Abo ueber Supabase Realtime waere schoener, braeuchte aber eine
   * eigene Verbindung, die beim Abbruch wieder sauber zugehen muss. Vier
   * Sekunden sind bei einer Kommentarspalte nicht zu bemerken.
   */
  const fehlschlaege = useRef(0);
  // Eine überholte Antwort darf eine neuere nicht zurückdrehen.
  const abruf = useRef({ nummer: 0, gezeigt: 0 });
  const holen = useCallback(async () => {
    if (!supabase || !postId) return;
    const nummer = ++abruf.current.nummer;
    try {
      const [neue, summe] = await Promise.all([
        ladeStreamKommentare(supabase, postId),
        ladeSpendenSumme(supabase, postId),
      ]);
      if (nummer < abruf.current.gezeigt) return;
      abruf.current.gezeigt = nummer;
      setKommentare(neue);
      if (summe !== null) setSpenden(summe);
      fehlschlaege.current = 0;
    } catch (e: any) {
      /* Ein Aussetzer im Vier-Sekunden-Takt holt die naechste Runde nach -
         als Fehler gemeldet, deckte die LogBox die Spalte zu (28.09.2026).
         Erst drei hintereinander sind eine Stoerung. Gleiche Regel im
         ClipPlayerScreen und in web/public/app.js. */
      fehlschlaege.current += 1;
      if (fehlschlaege.current === 3) console.warn('Streamkommentare laden fehlgeschlagen:', e?.message ?? e);
    }
  }, [supabase, postId]);

  useEffect(() => {
    if (!postId) return;
    holen();
    const uhr = setInterval(holen, 4000);
    return () => clearInterval(uhr);
  }, [postId, holen]);

  const [hilfe, setHilfe] = useState(false);
  /** Solange der Wortfilter antwortet: kein zweites Senden. */
  const prueft = useRef(false);
  const { zahl: zuschauer, stufe } = useLiveZuschauer(supabase, vorbei ? null : postId);

  // OF Allein 15: Abstimmung während der Sendung.
  const live = useLiveUmfrage(supabase, postId);
  const { umfrage } = live;
  const [umfrageBlatt, setUmfrageBlatt] = useState(false);
  const umfrageBeenden = async () => {
    if (!umfrage || umfrage.beendet) return;
    const grund = await live.beenden(umfrage.id);
    if (grund) onNotice?.(grund);
  };

  const senden = async () => {
    const text = entwurf.trim();
    if (!text || !postId || prueft.current) return;
    prueft.current = true;
    const treffer = await aktionen.wortfilter(text).finally(() => { prueft.current = false; });
    if (treffer) return onNotice?.(Aktion.wortfilterText(treffer.wort));
    setEntwurf((d) => (d.trim() === text ? '' : d));
    const bezug = antwortAn?.id ?? null;
    setAntwortAn(null);
    const id = await aktionen.streamKommentar(postId, text, bezug);
    if (!id) return;
    if (Hilfe.istKrise(text)) { Keyboard.dismiss(); setHilfe(true); }
    holen();
  };

  // Der Endstand muss auch dann stimmen, wenn der Knopf gedrueckt wird,
  // bevor React den letzten Zustand durchgereicht hat.
  const stand = useRef({ sekunden: 0, vorbei: false });

  useEffect(() => {
    const uhr = setInterval(() => {
      if (stand.current.vorbei) return;
      stand.current.sekunden += 1;
      setSekunden(stand.current.sekunden);
    }, 1000);
    return () => clearInterval(uhr);
  }, []);

  /*
   * Henrik am 28.09.2026: erst nach dem Ende entscheidet der Host, ob die
   * Aufzeichnung als normales Querformat-Video erscheint — oder er stellt
   * vorher ein, dass das ohne Rueckfrage geschieht. Gleicher Ablauf auf der
   * Website (openLivestream).
   */
  const auto = einstellungen.an('liveAutoVeroeffentlichen');

  const abschliessen = async (veroeffentlichen: boolean) => {
    if (schliesst) return;
    setSchliesst(true);
    try {
      const id = await anlegen.current;
      if (supabase && ichId && id) {
        // Erst das Ende bestätigen lassen: Sonst zählten Stimmen weiter, solange das Speichern dauert.
        if (!(await Aktion.streamBeenden(supabase, id))) throw new Error('Keine Verbindung. Versuch es bitte noch einmal.');
        await Aktion.liveBeenden(supabase, ichId, id, {
          veroeffentlichen,
          sekunden: stand.current.sekunden,
        });
      } else if (supabase && ichId) {
        // Ohne Beitrag gibt es nichts zu entscheiden, nur das Profil zu leeren.
        await Aktion.livestreamSetzen(supabase, ichId, null);
      }
      fertig.current = true;
      onEnd(veroeffentlichen && !!id);
    } catch (e: any) {
      // Auch beim automatischen Veröffentlichen: Die Sendung ist zu Ende, jetzt steht die Wahl da.
      setSchliesst(false);
      onNotice?.(e?.message ?? 'Das ging nicht durch');
    }
  };

  /*
   * Schon mit dem Ende der Sendung zu, nicht erst nach der Wahl zur Aufzeichnung:
   * Abstimmung beendet, Zuschauer gelöscht, Profil nicht mehr live. Ein Aussetzer im
   * Netz darf sie nicht offen lassen: alle drei Sekunden noch einmal. Bricht die App
   * vorher ab, gilt die Sendung nach einer Minute als unterbrochen, nach fünf als beendet.
   */
  useEffect(() => {
    if (!vorbei || !supabase || !postId) return;
    let uhr: ReturnType<typeof setTimeout> | undefined;
    let weg = false;
    const los = async () => {
      if (!(await Aktion.streamBeenden(supabase, postId).catch(() => false)) && !weg) uhr = setTimeout(los, 3000);
    };
    void los();
    return () => { weg = true; clearTimeout(uhr); };
  }, [vorbei, supabase, postId]);

  const beenden = () => {
    stand.current.vorbei = true;
    stand.current.sekunden = Math.max(1, stand.current.sekunden);
    setUmfrageBlatt(false);
    // Auch beim automatischen Veröffentlichen sofort: Ab hier kein Lebenszeichen mehr.
    setVorbei(true);
    if (auto) void abschliessen(true);
  };

  // Zu lange ohne Verbindung: Die Datenbank hat die Sendung beendet, dann nicht weiter „LIVE“ zeigen.
  useEffect(() => {
    if (stufe !== 'beendet' || stand.current.vorbei) return;
    onNotice?.('Die Verbindung war zu lange weg. Der Livestream ist beendet.');
    beenden();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stufe]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.stage}>
        <Ionicons name="videocam-outline" size={84} color="#3A3A44" />

        <View style={styles.marke}>
          {vorbei ? null : <View style={styles.punkt} />}
          <Text style={styles.markeText}>{vorbei ? 'BEENDET' : 'LIVE'}</Text>
        </View>

        <View style={styles.zeitFeld}>
          <Text style={styles.zeit}>
            {zweistellig(Math.floor(sekunden / 60))}:{zweistellig(sekunden % 60)}
          </Text>
        </View>
      </View>

      {umfrage ? (
        <ScrollView style={styles.umfrage} testID="live-umfrage">
          <UmfrageKarte umfrage={umfrage} onStimme={() => {}} nurStand />
        </ScrollView>
      ) : null}

      {/*
        * Die Live-Kommentarspalte. Sie steht ueber der Leiste und nicht in
        * einem Blatt: waehrend einer Sendung ist sie das Gegenueber, und
        * etwas, das man erst aufklappen muss, liest niemand.
        */}
      <View style={styles.spalte}>
        <FlatList
          data={kommentare}
          keyExtractor={(k) => k.id}
          inverted
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            // Nachtrag 4.3c: nach rechts ziehen → antworten, mit Zitat.
            <LiveKommentarZeile
              k={item}
              aktiv={!vorbei}
              onAntworten={(k) => {
                setAntwortAn(k as Kommentar);
                setTimeout(() => feldRef.current?.focus(), 50);
              }}
              nameStil={styles.kommentarName}
              textStil={styles.kommentarText}
              zitatFarbe="#9CA3AF"
            />
          )}
          ListEmptyComponent={
            <Text style={styles.spalteLeer}>
              {postId ? 'Noch keine Kommentare.' : 'Kommentarspalte wird geöffnet …'}
            </Text>
          }
        />
      </View>

      {!vorbei && antwortAn ? (
        <LiveAntwortLeiste
          an={antwortAn}
          onAbbrechen={() => setAntwortAn(null)}
          farbe="#D6D9E0"
          hintergrund="rgba(255,255,255,0.08)"
        />
      ) : null}
      {!vorbei && (
      <View style={styles.eingabe}>
        <TextInput
          ref={feldRef}
          style={styles.feld}
          value={entwurf}
          onChangeText={setEntwurf}
          placeholder="Etwas sagen …"
          placeholderTextColor="#6B7280"
          editable={!!postId}
          onSubmitEditing={senden}
          returnKeyType="send"
        />
        <Druck style={styles.senden} onPress={senden} disabled={!entwurf.trim() || !postId} accessibilityLabel="Senden">
          <Ionicons name="send" size={16} color={colors.white} />
        </Druck>
      </View>
      )}

      <View style={[styles.leiste, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.zahlen}>
          {/* Echte Zahl oder gar keine (Henrik, 26.12.2026). */}
          {zuschauer !== null && <Text style={styles.zuschauer} testID="live-zuschauer">{zuschauer} Zuschauer</Text>}
          {/* Spenden waehrend des Streams — das Handbuch nennt sie
              ausdruecklich ("Geld senden/spenden -> bei Spendenlinks und
              Livestreams"). Der Betrag steht in Euro, gerechnet wird in Cent.
              Ohne Zahlungsdienst nur vorgemerkt, nie als echtes Geld. */}
          {spenden > 0 && (
            <Text style={styles.spenden}>{Spende.liveText(spenden)}</Text>
          )}
        </View>
        {vorbei ? (
          <>
            <Text style={styles.endeText}>
              Livestream beendet · {zweistellig(Math.floor(sekunden / 60))}:{zweistellig(sekunden % 60)}
            </Text>
            <Druck style={styles.stop} onPress={() => abschliessen(true)} disabled={schliesst}>
              <Text style={styles.stopText}>Als Video veröffentlichen</Text>
            </Druck>
            <Druck style={styles.zweit} onPress={() => abschliessen(false)} disabled={schliesst}>
              <Text style={styles.stopText}>Aufzeichnung löschen</Text>
            </Druck>
          </>
        ) : (
          <>
            <Druck
              style={styles.zweit}
              onPress={() => (umfrage && !umfrage.beendet ? void umfrageBeenden() : setUmfrageBlatt(true))}
              disabled={!postId}
              accessibilityRole="button"
              testID="live-umfrage-knopf"
            >
              <Text style={styles.stopText}>{umfrage && !umfrage.beendet ? 'Abstimmung beenden' : 'Abstimmung starten'}</Text>
            </Druck>
            <View style={styles.auto}>
              <Text style={styles.autoText}>Aufzeichnung automatisch veröffentlichen</Text>
              <Schalter
                value={auto}
                onValueChange={(an) => void einstellungen.setzen('liveAutoVeroeffentlichen', an ? 'an' : 'aus')}
                accessibilityLabel="Aufzeichnung automatisch veröffentlichen"
              />
            </View>
            <Druck style={styles.stop} onPress={beenden} disabled={schliesst}>
              <Text style={styles.stopText}>Livestream beenden</Text>
            </Druck>
          </>
        )}
      </View>
      {hilfe ? <HilfeBlatt onClose={() => setHilfe(false)} /> : null}
      {umfrageBlatt ? (
        <KarteErstellenSheet
          art="abstimmung"
          onAbstimmung={async (frage, antworten) => {
            const grund = await live.starten(frage, antworten);
            if (!grund) setUmfrageBlatt(false);
            return grund;
          }}
          onClose={() => setUmfrageBlatt(false)}
        />
      ) : null}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  umfrage: { flexGrow: 0, flexShrink: 1, maxHeight: 230 },
  spalte: { maxHeight: 190, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  spalteLeer: { ...typography.small, color: '#6B7280', paddingVertical: spacing.sm },
  kommentar: { flexDirection: 'row', gap: 6, paddingVertical: 3 },
  kommentarName: { ...typography.small, color: colors.brand2, fontWeight: '700' },
  kommentarText: { flex: 1, ...typography.small, color: '#D6D9E0' },
  eingabe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  feld: {
    flex: 1,
    height: 38,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    color: colors.white,
  },
  senden: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zahlen: { alignItems: 'center', gap: 3 },
  spenden: { ...typography.small, color: '#7CE38B' },

  screen: { flex: 1, backgroundColor: colors.black },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101014' },
  marke: {
    position: 'absolute',
    top: spacing.lg,
    left: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
  },
  punkt: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.white },
  markeText: { ...typography.small, color: colors.white, fontWeight: '700', letterSpacing: 0.6 },
  zeitFeld: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.lg,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  zeit: { ...typography.preview, color: colors.white, fontVariant: ['tabular-nums'] },
  leiste: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  zuschauer: { ...typography.message, color: '#B9BDC6', textAlign: 'center' },
  stop: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopText: { ...typography.name, color: colors.white },
  zweit: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  endeText: { ...typography.message, color: colors.white, textAlign: 'center' },
  auto: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  autoText: { flex: 1, ...typography.small, color: '#B9BDC6' },
}));
