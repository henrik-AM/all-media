import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { Modal } from './SperrModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useDaten } from '../contexts/DatenContext';
import { RechtstextSheet } from './RechtstextSheet';
import { AltersSheet } from './AltersSheet';
import { KontoLoeschenSheet } from './KontoLoeschenSheet';
import { DatenexportSheet } from './DatenexportSheet';
import {
  Einwilligung,
  Kontostand,
  alterAeussern,
  alterBerichtigen,
  beiKontostandAenderung,
  datumTippen,
  einwilligungenLaden,
  elternAnfragen,
  geburtsdatumNachtragen,
  kontostandLaden,
} from '../lib/registrierung';
import { sitzungsspeicher } from '../lib/sitzungsspeicher';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

import { FarbfilterSchicht } from './Farbfilter';

// Elternblatt zeigt die Texte und schickt deren Fassung mit (Codex-Fund F12).
const Zustimmung = require('../../gemeinsam/einwilligung') as typeof import('../../gemeinsam/einwilligung');
/** Wie oft nachgesehen wird, ob sich etwas getan hat. */
const WARTEN_MS = 15_000;
const ELTERN_MS = 60_000;

/**
 * Die Tür hinter der Anmeldung.
 *
 * Ein Konto unter der Altersgrenze seines Landes ist angelegt, aber gesperrt,
 * bis ein Elternteil von seinem eigenen All-Media-Konto aus zustimmt
 * (Henrik 22.09.2026). Die Sperre selbst sitzt in der Datenbank: jede Tabelle
 * hat seit Schema 52 die einschränkende Regel `nur_freigegebene`. Diese
 * Komponente sagt nur, warum die App leer bliebe — und was zu tun ist.
 *
 * Für freigegebene Konten zeichnet sie die App und fragt nebenher, ob ein Kind
 * auf die eigene Zustimmung wartet. Gleiche Tür auf der Website in
 * web/public/app.js (freigabePruefen).
 */
export const KontoFreigabe = ({ children }: { children: React.ReactNode }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const { neuLaden } = useDaten();
  const [stand, setStand] = useState<Kontostand | null>(null);
  const warFrei = useRef(true);
  const aktiv = useRef(user?.id);
  aktiv.current = user?.id;
  const laeuft = useRef<{ id: string; nochmal: boolean; fertig: Promise<void> } | null>(null);

  // Je Konto läuft höchstens eine Abfrage; wer währenddessen fragt, bekommt danach eine frische.
  // Späte Aufrufe und Antworten eines anderen Kontos zählen nicht (Codex 2.2, 3.1, 3.2).
  const pruefen = useCallback(async () => {
    if (!supabase || !user) return;
    const ich = user.id;
    const gilt = () => aktiv.current === ich;
    if (!gilt()) return;
    if (laeuft.current?.id === ich) {
      laeuft.current.nochmal = true;
      return laeuft.current.fertig;
    }
    const merk = `all-media.kontostand.${ich}`;
    const einmal = async () => {
      // Der gemerkte Sperrstand gilt sofort: Ohne Netz dauert die Antwort lange, auch nach einem Kaltstart.
      let gemerkt: Kontostand | null = null;
      try { gemerkt = JSON.parse((await sitzungsspeicher.getItem(merk)) || 'null'); } catch { /* unlesbar: wie nicht gemerkt */ }
      if (gemerkt && gilt()) setStand((alt) => alt ?? gemerkt);
      const neu = await kontostandLaden(supabase);
      // Ohne Antwort nicht nach der Sitzung fragen: Offline wartet das auf eine Erneuerung.
      const sitzung = neu ? (await supabase.auth.getSession()).data.session : null;
      if (!gilt() || (sitzung && sitzung.user.id !== ich)) return;
      if (neu) {
        setStand(neu);
        // Nur der Sperrstand; kein Datum, keine Begründung, kein Elternname aufs Gerät.
        const rest = { stand: neu.stand, land: neu.land, mindestalter: neu.mindestalter };
        const sperrt = neu.stand !== 'frei' && neu.stand !== 'abgemeldet';
        await (sperrt ? sitzungsspeicher.setItem(merk, JSON.stringify(rest)) : sitzungsspeicher.removeItem(merk)).catch(() => {});
        return;
      }
      // Ein Netzfehler sperrt niemanden aus; die Datenbank tut es ohnehin.
      // Der letzte bekannte Stand bleibt stehen, sonst öffnete ein Funkloch die leere App.
      if (gilt()) setStand((alt) => alt ?? { stand: 'frei' });
    };
    const lauf = { id: ich, nochmal: false, fertig: Promise.resolve() };
    laeuft.current = lauf;
    lauf.fertig = (async () => {
      try {
        do {
          lauf.nochmal = false;
          await einmal();
        } while (lauf.nochmal && gilt());
      } finally {
        if (laeuft.current === lauf) laeuft.current = null;
      }
    })();
    return lauf.fertig;
  }, [supabase, user?.id]);

  useEffect(() => {
    setStand(null);
    void pruefen();
    return beiKontostandAenderung(() => void pruefen());
  }, [pruefen]);

  const frei = !supabase || stand?.stand === 'frei' || stand?.stand === 'abgemeldet';

  // Gerade freigegeben: alles, was während der Sperre leer geladen wurde, neu holen.
  useEffect(() => {
    if (stand && frei && !warFrei.current) void neuLaden();
    if (stand) warFrei.current = frei;
  }, [stand, frei]);

  useEffect(() => {
    // Auch freie Konten beim Zurückkehren prüfen: Eltern oder die Moderation
    // können das Konto pausiert haben, sonst bliebe die App nur leer.
    const uhr = frei ? undefined : setInterval(pruefen, WARTEN_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && pruefen());
    return () => {
      if (uhr) clearInterval(uhr);
      sub.remove();
    };
  }, [frei, pruefen]);

  if (supabase && !stand) return <View style={{ flex: 1, backgroundColor: colors.surface }} />;
  if (stand?.stand === 'alter_pruefen') return <Alterspruefung stand={stand} pruefen={pruefen} />;
  if (!frei && stand) return <Wartebildschirm stand={stand} pruefen={pruefen} />;

  return (
    <>
      {children}
      {supabase && user && <Elternfrage />}
    </>
  );
};

// ------------------------------------------------------------ Kind wartet --

const Wartebildschirm = ({ stand, pruefen }: { stand: Kontostand; pruefen: () => Promise<void> }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user, logout } = useContext(AuthContext);
  const [eingabe, setEingabe] = useState('');
  const [meldung, setMeldung] = useState<string | null>(null);
  const [arbeitet, setArbeitet] = useState(false);

  const ohneDatum = stand.stand === 'ohne_datum';
  const abgelehnt = stand.stand === 'abgelehnt';
  const ohneEltern = stand.stand === 'wartet' && !stand.eltern;

  const titel = ohneDatum
    ? 'Geburtsdatum fehlt'
    : abgelehnt
    ? 'Nicht bestätigt'
    : ohneEltern
    ? 'Zustimmung nötig'
    : 'Warte auf Zustimmung';

  const text = ohneDatum
    ? 'Jedes Konto braucht ein Geburtsdatum, weil jedes Land eine eigene Altersgrenze hat. Bitte trag deines einmal nach. Danach geht es sofort weiter.'
    : abgelehnt
    ? `${stand.eltern ?? 'Dein Elternteil'} hat dein Konto nicht bestätigt. Du kannst einen anderen Elternteil fragen.`
    : ohneEltern
    ? `In ${stand.land ?? 'deinem Land'} brauchst du unter ${stand.mindestalter} Jahren die Zustimmung eines Elternteils. Gib die Telefonnummer ein, mit der dein Elternteil bei All Media ist.`
    : `${stand.eltern} muss dein Konto bestätigen. Dafür öffnet dein Elternteil All Media im eigenen Konto — die Anfrage erscheint dort von selbst.`;

  const absenden = async () => {
    if (!supabase || !eingabe.trim()) return;
    setArbeitet(true);
    setMeldung(null);
    const antwort = ohneDatum
      ? await geburtsdatumNachtragen(supabase, eingabe)
      : await elternAnfragen(supabase, eingabe);
    setArbeitet(false);
    if (!antwort.ok) return setMeldung(antwort.meldung || 'Das hat nicht geklappt.');
    setEingabe('');
    await pruefen();
  };

  // Wer schon auf jemanden wartet, kann trotzdem umschwenken.
  const [anderer, setAnderer] = useState(false);
  const mitFeld = ohneDatum || abgelehnt || ohneEltern || anderer;
  // Fund A10: Auch wer wartet oder abgelehnt ist, darf sein Konto löschen und
  // vorher seine Daten holen (Art. 17 und 20 DSGVO). Nie zwei Blätter zugleich.
  const [blatt, setBlatt] = useState<'loeschen' | 'daten' | null>(null);

  return (
    <SafeAreaView style={styles.fill}>
      {/* iPhone: sonst liegt der Knopf unter der Tastatur, ein mehrzeiliges Feld hat kein „Fertig“. */}
      <KeyboardAvoidingView style={styles.voll} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.mitte} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.zeichen}>
          <Ionicons name={ohneDatum ? 'calendar-outline' : 'people-outline'} size={32} color={colors.brand} />
        </View>
        <Text style={styles.titel}>{titel}</Text>
        <Text style={styles.text}>{text}</Text>
        {user && <Text style={styles.klein}>Angemeldet als {user.profile.handle}</Text>}

        {mitFeld && (
          <View style={styles.feld}>
            <TextInput
              style={styles.input}
              value={eingabe}
              onChangeText={(t) => setEingabe(ohneDatum ? datumTippen(t) : t)}
              placeholder={ohneDatum ? 'Geburtsdatum (TT.MM.JJJJ)' : 'Telefonnummer deines Elternteils'}
              placeholderTextColor={colors.text3}
              keyboardType={ohneDatum ? 'number-pad' : 'phone-pad'}
              maxLength={ohneDatum ? 10 : 24}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!arbeitet}
              accessibilityLabel={ohneDatum ? 'Geburtsdatum' : 'Telefonnummer deines Elternteils'}
            />
          </View>
        )}
        {meldung ? <Text style={styles.fehler}>{meldung}</Text> : null}

        {mitFeld ? (
          <Druck style={[styles.knopf, arbeitet && { opacity: 0.6 }]} onPress={absenden} disabled={arbeitet}>
            <Text style={styles.knopfText}>{ohneDatum ? 'Speichern' : 'Anfrage senden'}</Text>
          </Druck>
        ) : (
          <>
            <Druck style={styles.knopf} onPress={pruefen}>
              <Text style={styles.knopfText}>Erneut prüfen</Text>
            </Druck>
            <Druck style={styles.leise} onPress={() => setAnderer(true)}>
              <Text style={styles.leiseText}>Anderen Elternteil fragen</Text>
            </Druck>
          </>
        )}

        <Druck style={styles.leise} onPress={logout}>
          <Text style={[styles.leiseText, { color: colors.text2 }]}>Abmelden</Text>
        </Druck>
        <Druck style={styles.leise} onPress={() => setBlatt('loeschen')} accessibilityRole="button" testID="warten-konto-loeschen">
          <Text style={[styles.leiseText, { color: colors.danger }]}>Konto löschen</Text>
        </Druck>
      </ScrollView>
      </KeyboardAvoidingView>
      <KontoLoeschenSheet
        visible={blatt === 'loeschen'}
        onClose={() => setBlatt(null)}
        onDatenauskunft={() => setBlatt('daten')}
        onGeloescht={() => setBlatt(null)}
      />
      {blatt === 'daten' && <DatenexportSheet onClose={() => setBlatt('loeschen')} />}
    </SafeAreaView>
  );
};

// -------------------------------------------------------- Alter wird geprüft --

/**
 * G15-2 A12 (Schema 178): Die Moderation hat das Konto pausiert, bis das Alter
 * geklärt ist. Mitteilungen und Kontostatus sind in dieser Zeit gesperrt,
 * darum stehen Grund und Widerspruch hier. Zwei Wege: Stellung nehmen, oder
 * das richtige, jüngere Geburtsdatum angeben — dann entscheidet ein Elternteil.
 */
const Alterspruefung = ({ stand, pruefen }: { stand: Kontostand; pruefen: () => Promise<void> }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user, logout } = useContext(AuthContext);
  const [weg, setWeg] = useState<'text' | 'datum'>('text');
  const [text, setText] = useState('');
  const [datum, setDatum] = useState('');
  const [eltern, setEltern] = useState('');
  const [meldung, setMeldung] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const [blatt, setBlatt] = useState<'loeschen' | 'daten' | null>(null);
  const p = stand.pruefung;
  const wartet = Boolean(p?.antwort) && !p?.geprueft;

  const absenden = async () => {
    if (!supabase || arbeitet) return;
    setArbeitet(true);
    setMeldung('');
    const r = weg === 'text' ? await alterAeussern(supabase, text) : await alterBerichtigen(supabase, datum, eltern);
    setArbeitet(false);
    if (!r.ok) return setMeldung(r.meldung || 'Das hat nicht geklappt.');
    setText('');
    await pruefen();
  };

  return (
    <SafeAreaView style={styles.fill} testID="alterspruefung">
      {/* iPhone: sonst liegt der Knopf unter der Tastatur, ein mehrzeiliges Feld hat kein „Fertig“. */}
      <KeyboardAvoidingView style={styles.voll} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.mitte} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.zeichen}>
          <Ionicons name="hourglass-outline" size={32} color={colors.brand} />
        </View>
        <Text style={styles.titel}>Wir prüfen dein Alter</Text>
        <Text style={styles.text}>Dein Konto ruht, bis dein Alter geklärt ist. Diese Entscheidung hat ein Mensch getroffen.</Text>
        {!!p?.begruendung && <Text style={styles.text} testID="alter-grund">Grund: {p.begruendung}</Text>}
        {!!p?.geprueft && <Text style={styles.text} testID="alter-ergebnis">Deine Stellungnahme wurde geprüft, das Konto ruht weiter: {p.geprueft}</Text>}
        {user && <Text style={styles.klein}>Angemeldet als {user.profile.handle}</Text>}

        {weg === 'text' ? (
          wartet ? (
            <Text style={styles.text} testID="alter-wartet">Deine Stellungnahme ist angekommen. Wir prüfen sie.</Text>
          ) : (
            <View style={[styles.feld, styles.hoch]}>
              <TextInput
                style={[styles.input, styles.mehrzeilig]}
                value={text}
                onChangeText={setText}
                placeholder="Warum stimmt dein Alter?"
                placeholderTextColor={colors.text3}
                multiline
                maxLength={2000}
                editable={!arbeitet}
                accessibilityLabel="Stellungnahme"
                testID="alter-stellungnahme"
              />
            </View>
          )
        ) : (
          <>
            <View style={styles.feld}>
              <TextInput
                style={styles.input}
                value={datum}
                onChangeText={(t) => setDatum(datumTippen(t))}
                placeholder="Richtiges Geburtsdatum (TT.MM.JJJJ)"
                placeholderTextColor={colors.text3}
                keyboardType="number-pad"
                maxLength={10}
                editable={!arbeitet}
                accessibilityLabel="Richtiges Geburtsdatum"
                testID="alter-neues-datum"
              />
            </View>
            <View style={styles.feld}>
              <TextInput
                style={styles.input}
                value={eltern}
                onChangeText={setEltern}
                placeholder="Telefonnummer deines Elternteils"
                placeholderTextColor={colors.text3}
                keyboardType="phone-pad"
                maxLength={24}
                editable={!arbeitet}
                accessibilityLabel="Telefonnummer deines Elternteils"
                testID="alter-eltern"
              />
            </View>
          </>
        )}
        {meldung ? <Text style={styles.fehler} accessibilityRole="alert" testID="alter-meldung">{meldung}</Text> : null}
        {(weg === 'datum' || !wartet) && (
          <Druck style={[styles.knopf, arbeitet && { opacity: 0.6 }]} onPress={absenden} disabled={arbeitet} accessibilityRole="button" testID="alter-absenden">
            <Text style={styles.knopfText}>{weg === 'text' ? 'Stellungnahme senden' : 'Elternteil fragen'}</Text>
          </Druck>
        )}
        <Druck
          style={styles.leise}
          onPress={() => { setMeldung(''); setWeg(weg === 'text' ? 'datum' : 'text'); }}
          accessibilityRole="button"
          testID="alter-weg"
        >
          <Text style={styles.leiseText}>{weg === 'text' ? 'Mein Geburtsdatum war falsch' : 'Zurück zur Stellungnahme'}</Text>
        </Druck>
        <Text style={styles.klein}>
          Du kannst dich außerdem an eine zertifizierte außergerichtliche Streitbeilegungsstelle oder an ein Gericht wenden.
        </Text>
        <Druck style={styles.leise} onPress={logout} accessibilityRole="button">
          <Text style={[styles.leiseText, { color: colors.text2 }]}>Abmelden</Text>
        </Druck>
        <Druck style={styles.leise} onPress={() => setBlatt('loeschen')} accessibilityRole="button" testID="alter-konto-loeschen">
          <Text style={[styles.leiseText, { color: colors.danger }]}>Konto löschen</Text>
        </Druck>
      </ScrollView>
      </KeyboardAvoidingView>
      <KontoLoeschenSheet
        visible={blatt === 'loeschen'}
        onClose={() => setBlatt(null)}
        onDatenauskunft={() => setBlatt('daten')}
        onGeloescht={() => setBlatt(null)}
      />
      {blatt === 'daten' && <DatenexportSheet onClose={() => setBlatt('loeschen')} />}
    </SafeAreaView>
  );
};

// ---------------------------------------------------- Elternteil stimmt zu --

const Elternfrage = () => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const [offen, setOffen] = useState<Einwilligung[]>([]);
  const [arbeitet, setArbeitet] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [lesen, setLesen] = useState<string | null>(null);
  // Das Blatt überdeckt die App: ohne eigenen Weg käme ein Elternteil ohne Datum nie in die Einstellungen.
  const [datumFehlt, setDatumFehlt] = useState(false);
  const [datumOffen, setDatumOffen] = useState(false);
  // Doppeltippen: der Zustand ist erst nach dem nächsten Zeichnen gesetzt.
  const laeuft = useRef(false);

  const laden = useCallback(async () => {
    if (!supabase) return;
    setOffen(await einwilligungenLaden(supabase));
  }, [supabase, user?.id]);

  useEffect(() => {
    setOffen([]);
    void laden();
    const uhr = setInterval(laden, ELTERN_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && laden());
    return () => {
      clearInterval(uhr);
      sub.remove();
    };
  }, [laden]);

  const kind = offen[0];
  if (!kind) return null;

  const entscheiden = async (zustimmen: boolean) => {
    if (!supabase || laeuft.current) return;
    laeuft.current = true;
    setArbeitet(true);
    setMeldung(null);
    const antwort = await Zustimmung.elternEntscheiden(supabase, kind.kind, zustimmen);
    laeuft.current = false;
    setArbeitet(false);
    setDatumFehlt(!antwort.ok && antwort.grund === 'eltern_datum');
    if (!antwort.ok) return setMeldung(antwort.text || 'Das hat nicht geklappt.');
    setOffen((v) => v.slice(1));
  };

  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.schleier}>
        <View style={styles.karte}>
          <View style={styles.zeichen}>
            <Ionicons name="shield-checkmark-outline" size={30} color={colors.brand} />
          </View>
          <Text style={styles.titel}>Zustimmung als Elternteil</Text>
          <Text style={styles.text}>
            {kind.name} ({kind.handle}, {kind.alter} Jahre) hat dich als Elternteil angegeben. In {kind.land} braucht
            ein Konto unter {kind.mindestalter} Jahren die Zustimmung eines Elternteils.
          </Text>
          {kind.telefon ? <Text style={styles.klein}>Telefonnummer des Kontos: {kind.telefon}</Text> : null}
          <Text style={styles.klein}>{Zustimmung.elternHinweis(kind)}</Text>
          <View style={styles.liste} testID="elternblatt-texte">
            {Zustimmung.elternZeilen().map((z) => (
              <Druck
                key={z.dokument}
                style={styles.zeile}
                onPress={() => setLesen(z.dokument)}
                accessibilityRole="link"
                testID={`elternblatt-${z.dokument}`}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.zeileTitel}>{z.titel}</Text>
                  <Text style={styles.zeileKlein}>
                    Fassung {z.version}
                    {z.kenntnis ? ` · ${Zustimmung.KENNTNIS_ZUSATZ}` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text3} />
              </Druck>
            ))}
          </View>
          <Text style={styles.klein}>Lehnst du ab, bleibt das Konto gesperrt.</Text>
          {meldung ? (
            <Text style={styles.fehler} accessibilityRole="alert" testID="elternblatt-fehler">
              {meldung}
            </Text>
          ) : null}
          {datumFehlt ? (
            <Druck style={styles.leise} onPress={() => setDatumOffen(true)} accessibilityRole="button" testID="elternblatt-datum">
              <Text style={styles.leiseText}>Mein Geburtsdatum eintragen</Text>
            </Druck>
          ) : null}
          <Druck
            style={[styles.knopf, arbeitet && { opacity: 0.6 }]}
            onPress={() => entscheiden(true)}
            disabled={arbeitet}
            testID="elternblatt-ja"
          >
            <Text style={styles.knopfText}>Zustimmen</Text>
          </Druck>
          <Druck style={styles.leise} onPress={() => entscheiden(false)} disabled={arbeitet}>
            <Text style={[styles.leiseText, { color: colors.danger }]}>Ablehnen</Text>
          </Druck>
          {/* Kasten 21: Farbfilter auch in diesem Fenster (eigenes Fenster = eigene Fläche). */}
          <FarbfilterSchicht rundum={radius.xl} />
        </View>
      </View>
      {/* Im Modal gerendert: iOS präsentiert das Blatt vom offenen Elternblatt aus. */}
      {lesen && <RechtstextSheet id={lesen} onClose={() => setLesen(null)} />}
      {datumOffen && <AltersSheet onClose={() => { setDatumOffen(false); setMeldung(null); setDatumFehlt(false); }} />}
    </Modal>
  );
};

const styles = themenStyles((colors) => ({
  fill: { flex: 1, backgroundColor: colors.surface },
  voll: { flex: 1 },
  mitte: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  zeichen: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  titel: { textAlign: 'center', color: colors.text, ...typography.h2 },
  text: { textAlign: 'center', color: colors.text2, ...typography.body, lineHeight: 21 },
  klein: { textAlign: 'center', color: colors.text3, ...typography.small },
  feld: {
    height: 52,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.soft,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.sm,
  },
  hoch: { height: 120, justifyContent: 'flex-start', paddingVertical: spacing.sm },
  mehrzeilig: { flex: 1, textAlignVertical: 'top' },
  input: { color: colors.text, ...typography.body },
  fehler: { textAlign: 'center', color: colors.danger, ...typography.preview },
  knopf: {
    height: 50,
    borderRadius: radius.soft,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  knopfText: { color: colors.white, ...typography.h3 },
  leise: { alignItems: 'center', paddingVertical: spacing.sm },
  leiseText: { color: colors.brand, ...typography.body },
  liste: { borderRadius: radius.soft, backgroundColor: colors.surface2, overflow: 'hidden' },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  zeileTitel: { color: colors.text, ...typography.body, fontWeight: '600' },
  zeileKlein: { color: colors.text3, ...typography.small },

  schleier: {
    flex: 1,
    backgroundColor: 'rgba(6,8,12,0.52)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  karte: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
  },
}));
