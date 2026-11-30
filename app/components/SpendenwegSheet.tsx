/**
 * Das Blatt zum Spendenweg (Kasten 13.2/13.3). Gesteuert von
 * SpendenwegContext — siehe dort, warum jede Spende hier durchläuft.
 *
 * Ansichten:
 *   laden        Status und Methoden holen
 *   methode      neue Zahlungsmethode anlegen
 *   code         Spenden-PIN festlegen (erstes Mal)
 *   aendern      Spenden-PIN ändern (bisherige PIN nötig)
 *   vergessen    Spenden-PIN neu setzen nach Passwort
 *   bestaetigen  Spende: Methode wählen, PIN eingeben, absenden
 *   uebersicht   aus den Einstellungen: Spenden-PIN verwalten
 *   methoden     aus den Einstellungen: Seite „Zahlungsmethoden“ (E16-5)
 *   detail       Einzelheiten einer Methode: Standard, Name, Entfernen
 *
 * E16-5 (Einstellungsfeedback 16.11., Q13): die Seite „Zahlungsmethoden“
 * zeigt zuerst die hinterlegten Methoden als Karten mit ihren Angaben,
 * darunter „Zahlungsmethode hinzufügen“. Fehlt die Spenden-PIN, steht nur
 * ein Hinweis mit „Jetzt anlegen“ und „Später“ darüber — kein PIN-Abschnitt.
 * Texte und Regeln dazu: gemeinsam/zahlung.js, wie auf der Website.
 *
 * Die Spenden-PIN (Henrik 01.10.2026) ist geheim und selbst gewählt wie ein
 * Entsperrcode; sie muss nicht eindeutig sein. Die Zahlungsmethode wird
 * einmal hinterlegt, jede weitere Spende fragt nur noch die PIN ab.
 *
 * Gespeichert werden nie Kartennummer oder CVC (Vorbehalt 13.2 vom
 * 24.09.2026): gefragt wird nur nach den letzten vier Ziffern und dem
 * Ablaufdatum, bei PayPal nach der Adresse, die sofort maskiert wird.
 */
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import { AuthContext } from '../contexts/AuthContext';
import * as A from '../lib/aktionen';
import type { SpendenAnfrage, Verwaltung } from '../contexts/SpendenwegContext';

const Zahlung = require('../../gemeinsam/zahlung') as typeof import('../../gemeinsam/zahlung');
type Umgebung = import('../../gemeinsam/zahlung').Umgebung;
type AnbieterId = import('../../gemeinsam/zahlung').AnbieterId;

type Ansicht = 'laden' | 'ladefehler' | 'methode' | 'code' | 'aendern' | 'vergessen' | 'bestaetigen' | 'uebersicht' | 'methoden' | 'detail';

const ANBIETER_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  karte: 'card-outline',
  paypal: 'logo-paypal',
  apple_pay: 'logo-apple',
  google_pay: 'logo-google',
};

/** Wo läuft die App? Apple Pay nur auf iOS/Safari, Google Pay nur auf Android/Chrome. */
function umgebung(): Umgebung {
  if (Platform.OS === 'ios') return { os: 'ios' };
  if (Platform.OS === 'android') return { os: 'android' };
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  return { os: 'web', browser: Zahlung.browserErkennen(ua) };
}

/*
 * Außerhalb des Blatts, sonst wäre es bei jedem Tastendruck eine neue
 * Komponente — und das Eingabefeld verlöre nach jedem Buchstaben den Fokus.
 */
const Feld = (p: {
  label: string;
  wert: string;
  setzen: (t: string) => void;
  geheim?: boolean;
  platzhalter?: string;
  tastatur?: 'default' | 'number-pad' | 'email-address';
  laenge?: number;
  kennung: string;
}) => {
  useFarbthema();
  return (
    <View style={styles.feld}>
      <Text style={styles.label}>{p.label}</Text>
      <TextInput
        style={styles.input}
        value={p.wert}
        onChangeText={p.setzen}
        placeholder={p.platzhalter}
        placeholderTextColor={colors.text3}
        secureTextEntry={p.geheim}
        // E16-5: iOS schlägt sonst ein „starkes Passwort“ vor und füllt das PIN-Feld selbst.
        autoComplete={p.geheim ? 'off' : undefined}
        textContentType={p.geheim ? 'none' : undefined}
        autoCapitalize={p.geheim || p.tastatur === 'email-address' ? 'none' : 'sentences'}
        autoCorrect={false}
        keyboardType={p.tastatur || 'default'}
        maxLength={p.laenge}
        accessibilityLabel={p.label}
        testID={p.kennung}
      />
    </View>
  );
};


interface Props {
  visible: boolean;
  anfrage?: SpendenAnfrage;
  bereich?: Verwaltung;
  onFertig: (ok: boolean) => void;
}

export const SpendenwegSheet = ({ visible, anfrage, bereich, onFertig }: Props) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const [ansicht, setAnsicht] = useState<Ansicht>('laden');
  const [status, setStatus] = useState<A.SpendenStatus | null>(null);
  const [methoden, setMethoden] = useState<A.Zahlungsmethode[]>([]);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [meldung, setMeldung] = useState('');
  const [erfolg, setErfolg] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const [loeschFrage, setLoeschFrage] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [umbenennen, setUmbenennen] = useState('');
  const [spaeterBis, setSpaeterBis] = useState<number | null>(null);
  /** Wohin „Zurück“ und „fertig“ führen, wenn keine Spende läuft. */
  const start: Ansicht = bereich === 'methoden' ? 'methoden' : 'uebersicht';
  const spaeterSchluessel = Zahlung.PIN_SPAETER_SCHLUESSEL + (user?.id || 'ohne');

  // Eingaben
  const [code, setCode] = useState('');
  const [neu, setNeu] = useState('');
  const [neu2, setNeu2] = useState('');
  const [bisher, setBisher] = useState('');
  const [passwort, setPasswort] = useState('');
  const [anbieter, setAnbieter] = useState<AnbieterId | null>(null);
  const [name, setName] = useState('');
  const [mail, setMail] = useState('');
  const [letzte4, setLetzte4] = useState('');
  const [ablauf, setAblauf] = useState('');

  const umg = useMemo(umgebung, []);
  const auswahl = useMemo(() => Zahlung.anbieterAuswahl(umg), [umg]);

  /** Nach dem Laden: was fehlt als Nächstes? */
  const weiter = useCallback(
    (st: A.SpendenStatus, liste: A.Zahlungsmethode[]) => {
      if (!anfrage) {
        setAnsicht(bereich === 'methoden' ? 'methoden' : 'uebersicht');
        return;
      }
      if (liste.length === 0) setAnsicht('methode');
      else if (!st.gesetzt) setAnsicht('code');
      else setAnsicht('bestaetigen');
    },
    [anfrage, bereich]
  );

  const laden = useCallback(
    async (danach = true) => {
      if (!supabase) {
        setMeldung(Zahlung.grundText('nicht_angemeldet'));
        return false;
      }
      try {
        const [st, liste] = await Promise.all([A.spendenStatus(supabase), A.zahlungsmethoden(supabase)]);
        setStatus(st);
        setMethoden(liste);
        // E16-5: eine abgelaufene Karte wird nie vorgewählt.
        setGewaehlt((alt) => (alt && liste.some((m) => m.id === alt) ? alt : Zahlung.vorwahl(liste)));
        if (danach) weiter(st, liste);
        return true;
      } catch (e: any) {
        // E16-5: kein endloses Drehen mit rohem Serverfehler mehr.
        if (danach) setAnsicht('ladefehler');
        setMeldung(Zahlung.ladeFehlerText(e));
        return false;
      }
    },
    [supabase, weiter]
  );

  useEffect(() => {
    if (!visible) return;
    setAnsicht('laden');
    setDetailId(null);
    AsyncStorage.getItem(spaeterSchluessel)
      .then((w) => setSpaeterBis(w ? Number(w) : null))
      .catch(() => setSpaeterBis(null));
    laden(true);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const zu = (ansichtNeu: Ansicht) => {
    setMeldung('');
    setErfolg('');
    setLoeschFrage(null);
    setAnsicht(ansichtNeu);
  };

  // ------------------------------------------------------------- Aktionen --

  const methodeSpeichern = async () => {
    if (!supabase || !anbieter) return setMeldung('Bitte eine Zahlungsart wählen');
    const vorab = Zahlung.methodeBauen(anbieter, { anzeigename: name, email: mail, letzte4, ablauf }, umg);
    if (!vorab.zeile) return setMeldung(vorab.fehler || 'Angaben unvollständig');
    setArbeitet(true);
    setMeldung('');
    try {
      const m = await A.zahlungsmethodeAnlegen(
        supabase,
        anbieter,
        { anzeigename: name, email: mail, letzte4, ablauf },
        umg,
        methoden.length === 0
      );
      // Die volle PayPal-Adresse wird nicht aufbewahrt.
      setMail('');
      setLetzte4('');
      setAblauf('');
      setName('');
      setAnbieter(null);
      setGewaehlt(m.id);
      const neu = await laden(false);
      if (anfrage && !neu) {
        // R3: gespeichert, aber die Liste fehlt — nicht still weiter, sondern neu laden lassen.
        setAnsicht('ladefehler');
        setMeldung(Zahlung.NACHLADEN_TEXT);
        return;
      }
      if (anfrage) {
        const st = status ?? (await A.spendenStatus(supabase));
        zu(st.gesetzt ? 'bestaetigen' : 'code');
      } else {
        zu(start);
        setErfolg(`${Zahlung.methodeText(m)} hinterlegt`);
        if (!neu) setMeldung(Zahlung.NACHLADEN_TEXT);
      }
    } catch (e: any) {
      setMeldung(Zahlung.speicherFehlerText(e));
      // R3: bei Zeitüberschreitung die Liste neu holen — vielleicht ist sie doch angekommen.
      if (/timeout|fetch|Network/i.test(String(e?.message || ''))) laden(false);
    } finally {
      setArbeitet(false);
    }
  };

  const codeFestlegen = async (mitBisher: boolean) => {
    if (!supabase) return;
    const regel = Zahlung.codePruefe(neu);
    if (regel) return setMeldung(regel);
    if (Zahlung.codeNormal(neu) !== Zahlung.codeNormal(neu2)) return setMeldung('Die beiden PINs sind nicht gleich');
    setArbeitet(true);
    setMeldung('');
    try {
      await A.spendencodeSetzen(supabase, neu, mitBisher ? bisher : null);
      const gesetzt = neu;
      setNeu('');
      setNeu2('');
      setBisher('');
      if (!(await laden(false))) {
        // E16-5 Runde 2: PIN steht in der Datenbank, nur das Nachladen scheiterte.
        setStatus((s) => (s ? { ...s, gesetzt: true } : s));
      }
      if (anfrage) {
        // Gleich weiter mit der Spende — die PIN steht schon drin.
        setCode(gesetzt);
        zu('bestaetigen');
      } else {
        zu(start);
        setErfolg('Spenden-PIN gespeichert');
      }
    } catch (e: any) {
      setMeldung(e?.message || 'Speichern hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  const codeMitPasswort = async () => {
    if (!supabase || !user?.email) return setMeldung(Zahlung.grundText('nicht_angemeldet'));
    const regel = Zahlung.codePruefe(neu);
    if (regel) return setMeldung(regel);
    if (Zahlung.codeNormal(neu) !== Zahlung.codeNormal(neu2)) return setMeldung('Die beiden PINs sind nicht gleich');
    if (!passwort) return setMeldung('Bitte dein Passwort eingeben');
    setArbeitet(true);
    setMeldung('');
    try {
      await A.spendencodeMitPasswort(supabase, user.email, passwort, neu);
      const gesetzt = neu;
      setPasswort('');
      setNeu('');
      setNeu2('');
      if (!(await laden(false))) setStatus((s) => (s ? { ...s, gesetzt: true } : s));
      if (anfrage) {
        setCode(gesetzt);
        zu('bestaetigen');
      } else {
        zu(start);
        setErfolg('Neue Spenden-PIN gespeichert');
      }
    } catch (e: any) {
      setMeldung(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  const codeEntfernen = async () => {
    if (!supabase) return;
    if (!bisher) return setMeldung('Bitte deine bisherige Spenden-PIN eingeben');
    setArbeitet(true);
    try {
      await A.spendencodeEntfernen(supabase, bisher);
      setBisher('');
      if (!(await laden(false))) setStatus((s) => (s ? { ...s, gesetzt: false } : s));
      zu(start);
      setErfolg('Spenden-PIN entfernt');
    } catch (e: any) {
      setMeldung(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  const standardSetzen = async (id: string) => {
    if (!supabase) return;
    // E16-5 Runde 2: auch aus der PIN-Übersicht keine abgelaufene Karte als Standard.
    if (!Zahlung.nutzbar(methoden.find((m) => m.id === id))) return setMeldung('Abgelaufene Karten können nicht Standard werden');
    try {
      await A.zahlungsmethodeStandard(supabase, id);
      const neu = await laden(false);
      setErfolg('Als Standard festgelegt');
      if (!neu) setMeldung(Zahlung.NACHLADEN_TEXT);
    } catch (e: any) {
      setMeldung(e?.message || 'Das hat nicht geklappt');
    }
  };

  const loeschen = async (id: string) => {
    if (!supabase) return;
    if (loeschFrage !== id) {
      setLoeschFrage(id);
      return;
    }
    setLoeschFrage(null);
    try {
      // R3: sonst macht der Auslöser evtl. eine abgelaufene Karte zum Standard.
      const vorher = Zahlung.vorherUmstellen(methoden.find((m) => m.id === id), methoden);
      if (vorher) await A.zahlungsmethodeStandard(supabase, vorher);
      await A.zahlungsmethodeLoeschen(supabase, id);
      const neu = await laden(false);
      if (ansicht === 'detail') zu(start);
      setErfolg('Zahlungsmethode entfernt');
      if (!neu) setMeldung(Zahlung.NACHLADEN_TEXT);
    } catch (e: any) {
      setMeldung(e?.message || 'Löschen hat nicht geklappt');
    }
  };

  const namenSpeichern = async (m: A.Zahlungsmethode) => {
    if (!supabase) return;
    const neuName = umbenennen.trim() || Zahlung.anbieterName(m.anbieter);
    const regel = Zahlung.anzeigenamePruefe(neuName);
    if (regel) return setMeldung(regel);
    setArbeitet(true);
    setMeldung('');
    try {
      await A.zahlungsmethodeUmbenennen(supabase, m.id, neuName);
      const neu = await laden(false);
      setErfolg('Name gespeichert');
      if (!neu) setMeldung(Zahlung.NACHLADEN_TEXT);
    } catch (e: any) {
      setMeldung(Zahlung.speicherFehlerText(e));
    } finally {
      setArbeitet(false);
    }
  };

  const pinSpaeter = () => {
    const bis = Zahlung.pinSpaeterBis();
    setSpaeterBis(bis);
    AsyncStorage.setItem(spaeterSchluessel, String(bis)).catch(() => {});
  };

  /** Eingaben des Hinzufügens leeren — die volle PayPal-Adresse bleibt nicht liegen. */
  const formularLeeren = () => {
    setAnbieter(null);
    setMail('');
    setLetzte4('');
    setAblauf('');
    setName('');
  };

  const detailOeffnen = (m: A.Zahlungsmethode) => {
    setDetailId(m.id);
    setUmbenennen(m.anzeigename || '');
    zu('detail');
  };

  const absenden = async () => {
    if (!anfrage) return;
    if (!code.trim()) return setMeldung('Bitte deine Spenden-PIN eingeben');
    setArbeitet(true);
    setMeldung('');
    try {
      await anfrage.ausfuehren({ code, methodeId: gewaehlt });
      setCode('');
      onFertig(true);
    } catch (e: any) {
      const grund = e?.grund as string | undefined;
      setCode('');
      if (grund === 'kein_code') {
        await laden(false);
        zu('code');
      } else if (grund === 'keine_zahlungsmethode' || grund === 'methode_unbekannt') {
        await laden(false);
        zu('methode');
      }
      setMeldung(e?.message || 'Die Spende hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  // --------------------------------------------------------------- Teile --

  const Knopf = ({ text, onPress, kennung, leise }: { text: string; onPress: () => void; kennung: string; leise?: boolean }) => (
    <Druck
      style={[leise ? styles.knopfLeise : styles.knopf, arbeitet && !leise && styles.knopfAus]}
      onPress={arbeitet ? undefined : onPress}
      accessibilityLabel={text}
      testID={kennung}
    >
      {arbeitet && !leise ? (
        <ActivityIndicator color={colors.white} />
      ) : (
        <Text style={leise ? styles.knopfLeiseText : styles.knopfText}>{text}</Text>
      )}
    </Druck>
  );

  const Methodenliste = ({ waehlen }: { waehlen: boolean }) => (
    <View>
      {methoden.map((m) => {
        const aktiv = waehlen ? gewaehlt === m.id : m.standard;
        const alt = m.anbieter === 'karte' && m.ablauf_monat && m.ablauf_jahr && Zahlung.abgelaufen(m.ablauf_monat, m.ablauf_jahr);
        return (
          <View key={m.id} style={styles.zeile}>
            <Druck
              style={styles.zeileHaupt}
              onPress={() => (waehlen ? setGewaehlt(m.id) : standardSetzen(m.id))}
              accessibilityLabel={`${Zahlung.methodeText(m)}${aktiv ? ', gewählt' : ''}`}
              testID={`methode-${m.id}`}
            >
              <Ionicons name={aktiv ? 'radio-button-on' : 'radio-button-off'} size={20} color={aktiv ? colors.brand : colors.text3} />
              <View style={styles.zeileText}>
                <Text style={styles.zeileName} numberOfLines={1}>{Zahlung.methodeText(m)}</Text>
                <Text style={[styles.zeileSub, alt ? styles.warnung : null]}>
                  {alt ? 'Abgelaufen' : m.standard ? 'Standard' : waehlen ? '' : 'Tippen, um Standard zu machen'}
                </Text>
              </View>
            </Druck>
            {!waehlen && (
              <Druck
                onPress={() => loeschen(m.id)}
                hitSlop={8}
                accessibilityLabel={loeschFrage === m.id ? 'Wirklich löschen' : `${Zahlung.methodeText(m)} löschen`}
                testID={`methode-loeschen-${m.id}`}
              >
                {loeschFrage === m.id ? (
                  <Text style={styles.warnung}>Wirklich löschen?</Text>
                ) : (
                  <Ionicons name="trash-outline" size={20} color={colors.text3} />
                )}
              </Druck>
            )}
          </View>
        );
      })}
    </View>
  );

  // ------------------------------------------------------------ Ansichten --

  const betragText = anfrage ? Zahlung.euro(anfrage.betragCent) : '';
  const titel = anfrage
    ? `${betragText} an ${anfrage.empfaengerName || 'dieses Profil'}`
    : bereich === 'methoden'
      ? 'Zahlungsmethoden'
      : 'Spenden-PIN';

  let inhalt: React.ReactNode = null;

  if (ansicht === 'laden') {
    inhalt = <ActivityIndicator style={{ margin: spacing.xl }} color={colors.brand} />;
  }

  if (ansicht === 'ladefehler') {
    inhalt = (
      <View style={styles.leer} testID="spendenweg-ladefehler">
        <Ionicons name="cloud-offline-outline" size={36} color={colors.text3} />
        <View style={[styles.fuss, { alignSelf: 'stretch' }]}>
          <Knopf
            text="Erneut versuchen"
            onPress={() => {
              setMeldung('');
              setAnsicht('laden');
              laden(true);
            }}
            kennung="spendenweg-erneut"
          />
        </View>
      </View>
    );
  }

  if (ansicht === 'methode') {
    inhalt = (
      <View>
        <Text style={styles.text}>
          {anfrage && methoden.length === 0
            ? 'Für deine erste Spende brauchst du eine Zahlungsmethode.'
            : 'Neue Zahlungsmethode'}
        </Text>
        <Text style={styles.gruppe}>ZAHLUNGSART WÄHLEN</Text>
        {auswahl.map((a) => {
          const an = anbieter === a.id;
          return (
            <Druck
              key={a.id}
              style={[styles.art, an && styles.artAn, !a.verfuegbar && styles.artAus]}
              onPress={a.verfuegbar ? () => { setAnbieter(a.id); setMeldung(''); } : undefined}
              accessibilityLabel={a.verfuegbar ? a.name : `${a.name}, nicht verfügbar: ${a.grund}`}
              accessibilityState={{ selected: an, disabled: !a.verfuegbar }}
              testID={`anbieter-${a.id}`}
            >
              <Ionicons name={ANBIETER_ICON[a.id] || 'card-outline'} size={22} color={a.verfuegbar ? colors.text : colors.text3} />
              <View style={styles.zeileText}>
                <Text style={[styles.zeileName, !a.verfuegbar && { color: colors.text3 }]}>{a.name}</Text>
                {!a.verfuegbar && <Text style={styles.zeileSub}>{a.grund}</Text>}
              </View>
              {a.verfuegbar && <Ionicons name={an ? 'radio-button-on' : 'radio-button-off'} size={20} color={an ? colors.brand : colors.text3} />}
            </Druck>
          );
        })}
        {anbieter === 'paypal' && (
          <Feld label="E-Mail deines PayPal-Kontos" wert={mail} setzen={setMail} tastatur="email-address" platzhalter="name@beispiel.de" kennung="methode-mail" geheim={false} />
        )}
        {anbieter === 'karte' && (
          <>
            <Feld label="Letzte vier Ziffern der Karte" wert={letzte4} setzen={(t) => setLetzte4(t.replace(/\D/g, ''))} tastatur="number-pad" laenge={4} platzhalter="4242" kennung="methode-letzte4" />
            <Feld label="Gültig bis (MM/JJ)" wert={ablauf} setzen={setAblauf} platzhalter="08/28" laenge={7} kennung="methode-ablauf" />
          </>
        )}
        {anbieter && (
          <Feld label="Name (freiwillig)" wert={name} setzen={setName} platzhalter="z. B. Privatkonto" laenge={40} kennung="methode-name" />
        )}
        <Text style={styles.hinweis}>
          Gespeichert werden nur Art{anbieter === 'karte' || anbieter === 'paypal' ? ', Name' : ' und Name'}{anbieter === 'karte' ? ', die letzten vier Ziffern und das Ablaufdatum' : ''}
          {anbieter === 'paypal' ? ' und die gekürzte Adresse' : ''}. Keine Kartennummer, kein Prüfcode.
        </Text>
        <View style={styles.fuss}>
          <Knopf text="Speichern" onPress={methodeSpeichern} kennung="methode-speichern" />
          {(methoden.length > 0 || !anfrage) && (
            <Knopf leise text={anfrage ? 'Zurück' : 'Abbrechen'} onPress={() => { formularLeeren(); zu(anfrage ? 'bestaetigen' : start); }} kennung="methode-zurueck" />
          )}
        </View>
      </View>
    );
  }

  if (ansicht === 'code') {
    inhalt = (
      <View>
        <Text style={styles.text}>Leg deine Spenden-PIN fest.</Text>
        <Text style={styles.text}>{Zahlung.PIN_ERKLAERUNG}</Text>
        <Feld label="Spenden-PIN" wert={neu} setzen={setNeu} geheim laenge={24} kennung="code-neu" />
        <Feld label="Spenden-PIN wiederholen" wert={neu2} setzen={setNeu2} geheim laenge={24} kennung="code-neu2" />
        <Text style={styles.hinweis}>{Zahlung.CODE_REGEL_TEXT}</Text>
        <View style={styles.fuss}>
          <Knopf text={anfrage ? 'Festlegen und weiter' : 'Festlegen'} onPress={() => codeFestlegen(false)} kennung="code-festlegen" />
          {!anfrage && <Knopf leise text="Zurück" onPress={() => zu(start)} kennung="code-zurueck" />}
        </View>
      </View>
    );
  }

  if (ansicht === 'aendern') {
    inhalt = (
      <View>
        <Feld label="Bisherige Spenden-PIN" wert={bisher} setzen={setBisher} geheim laenge={24} kennung="code-bisher" />
        <Feld label="Neue Spenden-PIN" wert={neu} setzen={setNeu} geheim laenge={24} kennung="code-neu" />
        <Feld label="Neue Spenden-PIN wiederholen" wert={neu2} setzen={setNeu2} geheim laenge={24} kennung="code-neu2" />
        <Text style={styles.hinweis}>{Zahlung.CODE_REGEL_TEXT}</Text>
        <View style={styles.fuss}>
          <Knopf text="Ändern" onPress={() => codeFestlegen(true)} kennung="code-aendern" />
          <Knopf leise text="PIN vergessen?" onPress={() => zu('vergessen')} kennung="code-vergessen" />
          <Knopf leise text="PIN entfernen" onPress={codeEntfernen} kennung="code-entfernen" />
          <Knopf leise text="Zurück" onPress={() => zu(start)} kennung="code-zurueck" />
        </View>
      </View>
    );
  }

  if (ansicht === 'vergessen') {
    inhalt = (
      <View>
        <Text style={styles.text}>Bestätige dein Passwort, dann kannst du eine neue Spenden-PIN festlegen.</Text>
        <Feld label="Passwort" wert={passwort} setzen={setPasswort} geheim kennung="code-passwort" />
        <Feld label="Neue Spenden-PIN" wert={neu} setzen={setNeu} geheim laenge={24} kennung="code-neu" />
        <Feld label="Neue Spenden-PIN wiederholen" wert={neu2} setzen={setNeu2} geheim laenge={24} kennung="code-neu2" />
        <Text style={styles.hinweis}>{Zahlung.CODE_REGEL_TEXT}</Text>
        <View style={styles.fuss}>
          <Knopf text="Neue PIN speichern" onPress={codeMitPasswort} kennung="code-mit-passwort" />
          <Knopf leise text="Zurück" onPress={() => zu(anfrage ? 'bestaetigen' : start)} kennung="code-zurueck" />
        </View>
      </View>
    );
  }

  if (ansicht === 'bestaetigen' && anfrage) {
    inhalt = (
      <View>
        <Text style={styles.gruppe}>BEZAHLEN MIT</Text>
        <Methodenliste waehlen />
        <Druck style={styles.zeile} onPress={() => zu('methode')} accessibilityLabel="Zahlungsmethode hinzufügen" testID="methode-neu">
          <Ionicons name="add-circle-outline" size={20} color={colors.brand} />
          <Text style={styles.link}>Zahlungsmethode hinzufügen</Text>
        </Druck>
        {status?.gesperrt ? (
          <Text style={styles.fehler}>{Zahlung.grundText('gesperrt')}</Text>
        ) : (
          <Feld label="Deine Spenden-PIN" wert={code} setzen={setCode} geheim laenge={24} kennung="spende-code" />
        )}
        <Text style={styles.hinweis}>
          Die Spende wird vorgemerkt. Abgebucht wird erst, sobald ein Zahlungsdienst angeschlossen ist.
        </Text>
        <View style={styles.fuss}>
          <Knopf text={`${betragText} spenden`} onPress={absenden} kennung="spende-senden" />
          <Knopf leise text="PIN vergessen?" onPress={() => zu('vergessen')} kennung="code-vergessen" />
        </View>
      </View>
    );
  }

  if (ansicht === 'uebersicht') {
    inhalt = (
      <View>
        <Text style={styles.gruppe}>SPENDEN-PIN</Text>
        <View style={styles.zeile}>
          <Ionicons name={status?.gesetzt ? 'lock-closed' : 'lock-open-outline'} size={20} color={colors.text2} />
          <View style={styles.zeileText}>
            <Text style={styles.zeileName}>{status?.gesetzt ? 'Festgelegt' : 'Noch nicht festgelegt'}</Text>
            <Text style={styles.zeileSub}>Geheim, nur du kennst sie. Gibt deine gespeicherte Zahlungsmethode bei jeder Spende frei — bei Spendenzielen und im Livestream.</Text>
          </View>
        </View>
        <View style={styles.fussEng}>
          <Knopf
            leise
            text={status?.gesetzt ? 'Spenden-PIN ändern' : 'Spenden-PIN festlegen'}
            onPress={() => zu(status?.gesetzt ? 'aendern' : 'code')}
            kennung="code-bearbeiten"
          />
        </View>

        <Text style={styles.gruppe}>ZAHLUNGSMETHODEN</Text>
        {methoden.length === 0 && <Text style={styles.text}>Noch keine Zahlungsmethode hinterlegt.</Text>}
        <Methodenliste waehlen={false} />
        <Druck style={styles.zeile} onPress={() => zu('methode')} accessibilityLabel="Zahlungsmethode hinzufügen" testID="methode-neu">
          <Ionicons name="add-circle-outline" size={20} color={colors.brand} />
          <Text style={styles.link}>Zahlungsmethode hinzufügen</Text>
        </Druck>
      </View>
    );
  }

  if (ansicht === 'methoden') {
    const hinweis = Zahlung.pinHinweisZeigen(status, spaeterBis);
    inhalt = (
      <View testID="zahlungsmethoden-seite">
        {hinweis && (
          <View style={styles.hinweisKarte} testID="pin-hinweis" accessibilityRole="alert">
            <View style={styles.hinweisKopf}>
              <Ionicons name="information-circle-outline" size={20} color={colors.brand} />
              <Text style={styles.zeileName}>{Zahlung.PIN_HINWEIS_TITEL}</Text>
            </View>
            <Text style={styles.zeileSub}>{Zahlung.PIN_HINWEIS_TEXT}</Text>
            <View style={styles.hinweisKnoepfe}>
              <Druck style={styles.kleinKnopf} onPress={() => zu('code')} accessibilityLabel="Spenden-PIN jetzt anlegen" testID="pin-hinweis-jetzt">
                <Text style={styles.kleinKnopfText}>Jetzt anlegen</Text>
              </Druck>
              <Druck style={styles.kleinKnopfLeise} onPress={pinSpaeter} accessibilityLabel="Später" testID="pin-hinweis-spaeter">
                <Text style={styles.knopfLeiseText}>Später</Text>
              </Druck>
            </View>
          </View>
        )}

        <Text style={styles.gruppe}>HINTERLEGT</Text>
        {methoden.length === 0 ? (
          <View style={styles.leer} testID="zahlungsmethoden-leer">
            <Ionicons name="wallet-outline" size={36} color={colors.text3} />
            <Text style={styles.zeileName}>Noch keine Zahlungsmethode</Text>
            <Text style={[styles.zeileSub, { textAlign: 'center' }]}>
              Hinterlege eine Methode, damit du an Spendenziele und im Livestream spenden kannst.
            </Text>
          </View>
        ) : (
          methoden.map((m) => {
            const ab = Zahlung.ablaufStand(m);
            return (
              <Druck
                key={m.id}
                style={styles.karte}
                onPress={() => detailOeffnen(m)}
                accessibilityLabel={`${Zahlung.methodeTitel(m)}, ${Zahlung.methodeKurz(m)}${m.standard ? ', Standard' : ''}${ab ? `, ${Zahlung.ABLAUF_TEXT[ab]}` : ''}`}
                testID={`methode-${m.id}`}
              >
                <View style={styles.kartenIcon}>
                  <Ionicons name={ANBIETER_ICON[m.anbieter] || 'card-outline'} size={22} color={colors.text} />
                </View>
                <View style={styles.zeileText}>
                  <View style={styles.titelZeile}>
                    <Text style={[styles.zeileName, { flexShrink: 1 }]} numberOfLines={1}>{Zahlung.methodeTitel(m)}</Text>
                    {m.standard && (
                      <View style={styles.marke}><Text style={styles.markeText}>Standard</Text></View>
                    )}
                  </View>
                  <Text style={styles.zeileSub} numberOfLines={1}>{Zahlung.methodeKurz(m)}</Text>
                  {!!ab && <Text style={ab === 'abgelaufen' ? styles.warnung : styles.zeileSub}>{Zahlung.ABLAUF_TEXT[ab]}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text3} />
              </Druck>
            );
          })
        )}
        <View style={styles.fuss}>
          <Knopf text="Zahlungsmethode hinzufügen" onPress={() => { formularLeeren(); zu('methode'); }} kennung="methode-neu" />
        </View>
        <Text style={styles.hinweis}>{Zahlung.ANBINDUNG_TEXT}</Text>
      </View>
    );
  }

  const detail = ansicht === 'detail' ? methoden.find((m) => m.id === detailId) : undefined;
  if (ansicht === 'detail') {
    inhalt = !detail ? (
      <Text style={styles.text}>Diese Zahlungsmethode gibt es nicht mehr.</Text>
    ) : (
      <View testID="methode-detail">
        <View style={styles.detailKopf}>
          <View style={styles.kartenIconGross}>
            <Ionicons name={ANBIETER_ICON[detail.anbieter] || 'card-outline'} size={28} color={colors.text} />
          </View>
          <Text style={styles.detailTitel}>{Zahlung.methodeTitel(detail)}</Text>
          <Text style={styles.zeileSub}>{Zahlung.methodeKurz(detail)}</Text>
        </View>
        <Text style={styles.gruppe}>ANGABEN</Text>
        {Zahlung.methodeDetails(detail).map((z) => (
          <View key={z.label} style={styles.detailZeile}>
            <Text style={styles.detailLabel}>{z.label}</Text>
            <Text style={styles.detailWert}>{z.wert}</Text>
          </View>
        ))}
        <Feld label="Name ändern" wert={umbenennen} setzen={setUmbenennen} platzhalter={Zahlung.anbieterName(detail.anbieter)} laenge={40} kennung="methode-umbenennen" />
        <View style={styles.fuss}>
          <Knopf leise text="Namen speichern" onPress={() => namenSpeichern(detail)} kennung="methode-namen-speichern" />
          {!detail.standard && Zahlung.nutzbar(detail) && (
            <Knopf text="Als Standard verwenden" onPress={() => standardSetzen(detail.id)} kennung="methode-standard" />
          )}
          {!detail.standard && !Zahlung.nutzbar(detail) && (
            <Text style={styles.hinweis} testID="methode-abgelaufen">Abgelaufene Karten können nicht Standard werden. Leg die neue Karte als eigene Methode an.</Text>
          )}
        </View>
        <Text style={styles.gruppe}>ENTFERNEN</Text>
        <Text style={styles.text}>{Zahlung.entfernenFolge(detail, methoden)}</Text>
        <View style={styles.fuss}>
          <Druck
            style={styles.knopfGefahr}
            onPress={() => loeschen(detail.id)}
            accessibilityLabel={loeschFrage === detail.id ? 'Wirklich entfernen' : 'Zahlungsmethode entfernen'}
            testID={`methode-loeschen-${detail.id}`}
          >
            <Text style={styles.knopfGefahrText}>{loeschFrage === detail.id ? 'Wirklich entfernen?' : 'Zahlungsmethode entfernen'}</Text>
          </Druck>
          <Knopf leise text="Zurück" onPress={() => zu(start)} kennung="detail-zurueck" />
        </View>
      </View>
    );
  }

  return (
    <SheetRahmen visible={visible} title={titel} onClose={() => onFertig(false)} hoch={ansicht === 'uebersicht' || ansicht === 'methoden' || ansicht === 'detail' || (!anfrage && ansicht === 'methode')}>
      {/* E16-5: Meldungen über dem Inhalt — unten lagen sie unter der Tastatur bzw. außer Sicht. */}
      {!!meldung && <Text style={[styles.fehler, styles.meldungOben]} testID="spendenweg-meldung" accessibilityLiveRegion="polite">{meldung}</Text>}
      {!!erfolg && <Text style={[styles.erfolg, styles.meldungOben]} testID="spendenweg-erfolg" accessibilityLiveRegion="polite">{erfolg}</Text>}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        {inhalt}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.lg },
  meldungOben: { marginTop: 0, paddingTop: spacing.sm, paddingBottom: spacing.xs, paddingHorizontal: spacing.lg },
  text: { color: colors.text2, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, ...typography.preview },
  gruppe: {
    ...typography.overline,
    color: colors.text3,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  zeileHaupt: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  zeileText: { flex: 1, minWidth: 0 },
  zeileName: { color: colors.text, ...typography.name },
  zeileSub: { color: colors.text3, marginTop: 2, ...typography.small },
  link: { color: colors.brand, ...typography.name },
  warnung: { color: colors.danger, ...typography.small },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
  },
  chipAn: { backgroundColor: colors.brand },
  chipText: { color: colors.text, ...typography.small },
  chipTextAn: { color: colors.white },
  feld: { paddingTop: spacing.md, paddingHorizontal: spacing.lg },
  label: { color: colors.text2, marginBottom: 6, ...typography.small },
  input: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface3,
    color: colors.text,
    ...typography.body,
  },
  hinweis: { color: colors.text3, paddingHorizontal: spacing.lg, marginTop: spacing.sm, ...typography.small },
  fehler: { color: colors.danger, textAlign: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.lg, ...typography.small },
  erfolg: { color: colors.brand, textAlign: 'center', marginTop: spacing.sm, ...typography.small },
  fuss: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.sm },
  fussEng: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  knopf: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knopfAus: { opacity: 0.6 },
  knopfText: { color: colors.white, ...typography.h3 },
  knopfLeise: { height: 40, alignItems: 'center', justifyContent: 'center' },
  art: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  artAn: { borderColor: colors.brand },
  artAus: { opacity: 0.55 },
  karte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  kartenIcon: {
    width: 44,
    height: 32,
    borderRadius: 6,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kartenIconGross: {
    width: 64,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  titelZeile: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  marke: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.brand },
  markeText: { color: colors.white, ...typography.small },
  leer: { alignItems: 'center', gap: 6, paddingHorizontal: spacing.xl, paddingVertical: spacing.lg },
  hinweisKarte: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface3,
    gap: 6,
  },
  hinweisKopf: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hinweisKnoepfe: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  kleinKnopf: { paddingHorizontal: 14, height: 36, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  kleinKnopfText: { color: colors.white, ...typography.name },
  kleinKnopfLeise: { paddingHorizontal: 14, height: 36, alignItems: 'center', justifyContent: 'center' },
  detailKopf: { alignItems: 'center', paddingTop: spacing.md, paddingHorizontal: spacing.lg },
  detailTitel: { color: colors.text, ...typography.h3 },
  detailZeile: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
  },
  detailLabel: { color: colors.text3, ...typography.small },
  detailWert: { color: colors.text, flexShrink: 1, textAlign: 'right', ...typography.small },
  knopfGefahr: { height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  knopfGefahrText: { color: colors.danger, ...typography.name },
  knopfLeiseText: { color: colors.brand, ...typography.name },
}));
