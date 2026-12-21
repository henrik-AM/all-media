import React, { useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from '../../components/Druck';
import { Avatar } from '../../components/Avatar';
import { ActionSheet } from '../../components/ActionSheet';
import { useProfilbild } from '../../components/ProfilbildWahl';
import { AuthContext } from '../../contexts/AuthContext';
import { useProfil } from '../../contexts/ProfilContext';
import { useDaten } from '../../contexts/DatenContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { namensZeile, useNamensStand } from '../../lib/registrierung';
import * as Aktion from '../../lib/aktionen';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';

// Grenzen, Link-Regel und Texte — dieselbe Datei liest die Website.
const Profilfelder = require('../../../gemeinsam/profilfelder') as typeof import('../../../gemeinsam/profilfelder');
const Benutzername = require('../../../gemeinsam/benutzername') as typeof import('../../../gemeinsam/benutzername');
const T = Profilfelder.TEXTE;
const G = Profilfelder.GRENZEN;

type Feld = 'name' | 'benutzername' | 'pronomen' | 'bio' | 'links';

interface Props {
  onBack: () => void;
  onNotice: (text: string) => void;
}

/**
 * Die Seite „Profil bearbeiten“ (Kasten 1.3, Nachtrag 10.10.2026).
 *
 * Henrik: „deutlich mehr Freiraum“ als das kleine Blatt, „orientiere dich an
 * Instagram und entscheide selbst“. Also wie dort: oben das große Bild mit
 * „Bild bearbeiten“, darunter Zeilen — Beschriftung links, Wert rechts. Jede
 * Zeile öffnet eine eigene Unterseite mit großem Eingabefeld und
 * Abbrechen/Fertig. Fehler stehen auf der Seite, nicht in einer Meldung
 * hinter ihr.
 *
 * Erreichbar über den Hinweis „Weitere Bearbeitungen unter Einstellungen“ im
 * kleinen Blatt (alle drei Profile) und Einstellungen → Konto → „Profil
 * bearbeiten“. Gegenstück auf der Website: renderProfilSeite() in
 * web/public/app.js — gleiche Texte aus gemeinsam/profilfelder.js.
 *
 * Bewusst nicht: Geschlecht (Datensparsamkeit, Kinderkonten).
 */
export const ProfilBearbeitenScreen = ({ onBack, onNotice }: Props) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { eigenesProfil } = useProfil();
  const daten = useDaten();
  const { user } = useContext(AuthContext);
  const [feld, setFeld] = useState<Feld | null>(null);
  const [bildOffen, setBildOffen] = useState(false);
  // Meldungen zum Bild stehen unter dem Bild, nicht hinter der Seite.
  const [bildMeldung, setBildMeldung] = useState<string | null>(null);
  const bild = useProfilbild((text) => setBildMeldung(text));

  const handle = daten.users?.me?.handle ?? '';
  const links = eigenesProfil.links?.length
    ? eigenesProfil.links
    : Profilfelder.linksAus({ link: eigenesProfil.link });

  if (feld) {
    return (
      <FeldSeite
        feld={feld}
        handle={handle}
        onFertig={(meldung) => {
          setFeld(null);
          if (meldung) onNotice(meldung);
        }}
      />
    );
  }

  const zeilen: { feld: Feld; label: string; wert: string; leer: string }[] = [
    { feld: 'name', label: T.name, wert: eigenesProfil.name, leer: T.leer.name },
    { feld: 'benutzername', label: T.benutzername, wert: handle, leer: T.leer.benutzername },
    { feld: 'pronomen', label: T.pronomen, wert: eigenesProfil.pronomen ?? '', leer: T.leer.pronomen },
    { feld: 'bio', label: T.bio, wert: eigenesProfil.bio, leer: T.leer.bio },
    { feld: 'links', label: T.links, wert: Profilfelder.linksZeile(links), leer: T.leer.links },
  ];

  return (
    <View style={[styles.seite, { paddingTop: insets.top }]} testID="profilseite">
      <View style={styles.kopf}>
        <Druck onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel={T.zurueck} testID="profilseite-zurueck">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        {/* Kasten E16-1.4: Oberthema über dem Titel, wie bei jeder Einstellungs-Unterseite. */}
        <View style={styles.kopfMitte}>
          <Text style={styles.kopfOber} testID="profilseite-oberthema">Konto</Text>
          <Text style={styles.kopfTitel} accessibilityRole="header">{T.seite}</Text>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl + insets.bottom }}>
        <View style={styles.kontenkarte}>
          <View style={styles.kontozeile}>
            <Ionicons name="person-circle-outline" size={26} color={colors.brand} />
            <View style={styles.kontotext}>
              <Text style={styles.kontotitel}>Dein All-Media-Konto</Text>
              <Text style={styles.kontountertitel} numberOfLines={1}>{user?.email || handle}</Text>
            </View>
          </View>
          <Druck style={[styles.kontozeile, styles.profilzweig]}
            onPress={() => setFeld('name')}
            accessibilityRole="button"
            accessibilityLabel={`Profil ${eigenesProfil.name} bearbeiten`}
            testID="profilseite-kontoprofil"
          >
            <Avatar id="me" name={eigenesProfil.name} size={32} bild={bild.vorschau} />
            <View style={styles.kontotext}>
              <Text style={styles.kontotitel} numberOfLines={1}>{eigenesProfil.name}</Text>
              <Text style={styles.kontountertitel} numberOfLines={1}>{handle || 'Profil'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.text3} />
          </Druck>
        </View>
        <View style={styles.bildBlock}>
          <View>
            <Avatar id="me" name={eigenesProfil.name} size={96} bild={bild.vorschau} />
            {bild.laedt && (
              <View style={styles.bildLaedt}>
                <ActivityIndicator color={colors.white} />
              </View>
            )}
          </View>
          <Druck
            onPress={() => {
              setBildMeldung(null);
              setBildOffen(true);
            }}
            disabled={bild.laedt}
            accessibilityRole="button"
            accessibilityLabel={T.bildBearbeiten}
            testID="profilseite-bild"
          >
            <Text style={styles.bildKnopf}>{T.bildBearbeiten}</Text>
          </Druck>
          {!!bildMeldung && <Text style={styles.bildMeldung}>{bildMeldung}</Text>}
        </View>

        <View style={styles.liste}>
          {zeilen.map((z) => (
            <Druck
              key={z.feld}
              style={styles.zeile}
              onPress={() => setFeld(z.feld)}
              accessibilityRole="button"
              accessibilityLabel={`${z.label} bearbeiten`}
              testID={`profilseite-${z.feld}`}
            >
              <Text style={styles.zeileLabel}>{z.label}</Text>
              <Text style={[styles.zeileWert, !z.wert && styles.zeileLeer]} numberOfLines={1}>
                {z.wert || z.leer}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.text3} />
            </Druck>
          ))}
        </View>
      </ScrollView>

      <ActionSheet
        visible={bildOffen}
        title={T.bildBearbeiten}
        items={[
          { key: 'galerie', label: T.bildWaehlen, icon: 'images-outline' },
          { key: 'kamera', label: T.bildAufnehmen, icon: 'camera-outline' },
          ...(bild.hatBild ? [{ key: 'entfernen', label: T.bildEntfernen, icon: 'trash-outline' as const, gefahr: true }] : []),
        ]}
        onSelect={(key) => {
          setBildOffen(false);
          void bild.aendern(key as 'galerie' | 'kamera' | 'entfernen');
        }}
        onClose={() => setBildOffen(false)}
      />
    </View>
  );
};

/* ------------------------------------------------------------------------ */
/* Unterseite je Feld                                                        */
/* ------------------------------------------------------------------------ */

const FeldSeite = ({
  feld,
  handle,
  onFertig,
}: {
  feld: Feld;
  handle: string;
  /** Zurück zur Hauptseite; mit Text nach erfolgreichem Speichern. */
  onFertig: (meldung?: string) => void;
}) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { eigenesProfil, profilSpeichernWarten } = useProfil();
  const daten = useDaten();
  const { supabase } = useSupabase();

  const anfang =
    feld === 'name'
      ? eigenesProfil.name
      : feld === 'benutzername'
      ? Benutzername.normal(handle)
      : feld === 'pronomen'
      ? eigenesProfil.pronomen ?? ''
      : feld === 'bio'
      ? eigenesProfil.bio
      : '';
  const [wert, setWert] = useState(anfang);
  const [links, setLinks] = useState<{ url: string; titel: string }[]>(() => {
    const l = eigenesProfil.links?.length ? eigenesProfil.links : Profilfelder.linksAus({ link: eigenesProfil.link });
    return l.map((x) => ({ ...x }));
  });
  const [fehler, setFehler] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);

  // Benutzername: live wie bei der Registrierung — nur fragen, wenn er sich geändert hat.
  const eigenerName = feld === 'benutzername' && Benutzername.normal(wert) === Benutzername.normal(handle);
  // Ändert sich die eigene Reservierung (laden, Ablauf, anderes Gerät), den Namen neu prüfen (R2/4).
  const [namensRunde, setNamensRunde] = useState(0);
  // R3/2: Bei Rückkehr in die App auch den eingegebenen Namen neu prüfen
  // (der Block lädt die eigene Reservierung selbst nach).
  useEffect(() => {
    if (feld !== 'benutzername') return;
    const abo = AppState.addEventListener('change', (z) => {
      if (z === 'active') setNamensRunde((n) => n + 1);
    });
    return () => abo.remove();
  }, [feld]);
  const namensStand = useNamensStand(supabase, feld === 'benutzername' && !eigenerName ? wert : '', namensRunde);
  // Eigene Reservierung (aus dem Block unten): nach dem Reservieren gilt der
  // Name nicht mehr als „frei“, sondern als „für dich reserviert“.
  const [reserviertFuerMich, setReserviertFuerMichRoh] = useState<string[]>([]);
  // Nur bei echter Änderung der Liste (sonst prüft jede Ladung den Namen neu).
  const setReserviertFuerMich = useCallback((liste: string[]) => {
    setReserviertFuerMichRoh((alt) => (alt.join('|') === liste.join('|') ? alt : liste));
  }, []);
  const ersteReservierung = React.useRef(true);
  useEffect(() => {
    if (ersteReservierung.current) {
      ersteReservierung.current = false;
      return;
    }
    setNamensRunde((n) => n + 1);
  }, [reserviertFuerMich]);
  const namensHinweis = eigenerName
    ? { text: T.eigenerName, gut: true }
    : reserviertFuerMich.includes('@' + Benutzername.normal(wert)) && namensStand.stand === 'frei'
    ? { text: `@${Benutzername.normal(wert)} ist für dich reserviert`, gut: true }
    : namensStand.stand === 'frei' && namensStand.eigeneReservierung
    ? // Die Prüfung stammt von vor der eigenen Freigabe/dem Ablauf (R1/7).
      { text: `${namensStand.handle} ist frei`, gut: true }
    : namensZeile(namensStand);

  const titel: Record<Feld, string> = {
    name: T.name,
    benutzername: T.benutzername,
    pronomen: T.pronomen,
    bio: T.bio,
    links: T.links,
  };

  const fertig = async () => {
    setFehler(null);
    if (feld === 'benutzername') {
      if (eigenerName) return onFertig();
      const form = Benutzername.pruefe(wert);
      if (form) return setFehler(form);
      if (namensStand.stand === 'vergeben') return setFehler(namensStand.meldung);
      if (!supabase) return setFehler('Dafür musst du angemeldet sein');
      setSpeichert(true);
      const ergebnis = await Aktion.benutzernameAendern(supabase, Benutzername.normal(wert));
      setSpeichert(false);
      if (!ergebnis.ok) return setFehler(ergebnis.meldung);
      void daten.neuLaden();
      return onFertig(T.gespeichert);
    }

    let aenderung: Record<string, unknown>;
    if (feld === 'name') {
      const grund = Profilfelder.namePruefen(wert);
      if (grund) return setFehler(grund);
      aenderung = { name: wert.trim() };
    } else if (feld === 'pronomen') {
      const grund = Profilfelder.pronomenPruefen(wert);
      if (grund) return setFehler(grund);
      aenderung = { pronomen: wert.trim() };
    } else if (feld === 'bio') {
      const grund = Profilfelder.bioPruefen(wert);
      if (grund) return setFehler(grund);
      aenderung = { bio: wert.trim() };
    } else {
      const geprueft = Profilfelder.linksPruefen(links);
      if (geprueft.fehler !== undefined) return setFehler(geprueft.fehler);
      aenderung = { links: geprueft.links };
    }

    setSpeichert(true);
    const grund = await profilSpeichernWarten(aenderung);
    setSpeichert(false);
    if (grund) return setFehler(grund);
    onFertig(T.gespeichert);
  };

  const grenze = feld === 'name' ? G.name : feld === 'pronomen' ? G.pronomen : feld === 'bio' ? G.bio : undefined;
  const erklaerung = T.erklaerung[feld];

  return (
    <KeyboardAvoidingView
      style={[styles.seite, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID={`profilseite-feld-${feld}`}
    >
      <View style={styles.kopf}>
        <Druck onPress={() => onFertig()} hitSlop={10} accessibilityRole="button" accessibilityLabel={T.abbrechen} testID="profilseite-abbrechen">
          <Text style={styles.kopfKnopf}>{T.abbrechen}</Text>
        </Druck>
        <Text style={styles.kopfTitel}>{titel[feld]}</Text>
        <Druck
          onPress={() => void fertig()}
          disabled={speichert}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={T.fertig}
          testID="profilseite-fertig"
        >
          {speichert ? (
            <ActivityIndicator color={colors.brand} />
          ) : (
            <Text style={[styles.kopfKnopf, styles.kopfFertig]}>{T.fertig}</Text>
          )}
        </Druck>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.feldInhalt}>
        {feld !== 'links' ? (
          <>
            <Text style={styles.feldLabel}>{titel[feld]}</Text>
            <View style={styles.eingabeZeile}>
              {feld === 'benutzername' && <Text style={styles.at}>@</Text>}
              <TextInput
                style={[styles.eingabe, feld === 'bio' && styles.eingabeGross]}
                value={wert}
                onChangeText={(t) => {
                  setWert(t);
                  setFehler(null);
                }}
                autoFocus
                multiline={feld === 'bio'}
                maxLength={grenze}
                autoCapitalize={feld === 'benutzername' ? 'none' : 'sentences'}
                autoCorrect={feld !== 'benutzername'}
                placeholder={T.leer[feld]}
                placeholderTextColor={colors.text3}
                accessibilityLabel={`${titel[feld]} eingeben`}
                testID="profilseite-eingabe"
              />
            </View>
            {grenze !== undefined && (
              <Text style={styles.zaehler} testID="profilseite-zaehler">
                {Profilfelder.zaehler(wert, grenze)}
              </Text>
            )}
            {feld === 'benutzername' && !!namensHinweis.text && namensHinweis.text !== fehler && (
              <Text
                style={[styles.hinweis, namensHinweis.gut ? styles.hinweisGut : styles.hinweisFehler]}
                testID="profilseite-namensstand"
              >
                {namensHinweis.text}
              </Text>
            )}
          </>
        ) : (
          <>
            {links.length === 0 && <Text style={styles.erklaerung}>{T.keineLinks}</Text>}
            {links.map((l, i) => (
              <View key={i} style={styles.linkKarte} testID={`profilseite-link-${i + 1}`}>
                <View style={styles.linkKopf}>
                  <Text style={styles.feldLabel}>Link {i + 1}</Text>
                  <Druck
                    onPress={() => {
                      setLinks((vorher) => vorher.filter((_, j) => j !== i));
                      setFehler(null);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`${T.linkLoeschen} ${i + 1}`}
                  >
                    <Ionicons name="trash-outline" size={19} color={colors.danger} />
                  </Druck>
                </View>
                <TextInput
                  style={styles.eingabe}
                  value={l.url}
                  onChangeText={(t) => {
                    setLinks((vorher) => vorher.map((x, j) => (j === i ? { ...x, url: t } : x)));
                    setFehler(null);
                  }}
                  autoFocus={i === links.length - 1 && !l.url}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={G.adresse}
                  placeholder={T.adresseBeispiel}
                  placeholderTextColor={colors.text3}
                  accessibilityLabel={`${T.adresse} ${i + 1}`}
                />
                <TextInput
                  style={[styles.eingabe, styles.eingabeTitel]}
                  value={l.titel}
                  onChangeText={(t) => setLinks((vorher) => vorher.map((x, j) => (j === i ? { ...x, titel: t } : x)))}
                  maxLength={G.titel}
                  placeholder={T.titel}
                  placeholderTextColor={colors.text3}
                  accessibilityLabel={`${T.titel} ${i + 1}`}
                />
              </View>
            ))}
            {links.length < G.links ? (
              <Druck
                style={styles.linkNeu}
                onPress={() => setLinks((vorher) => [...vorher, { url: '', titel: '' }])}
                accessibilityRole="button"
                accessibilityLabel={T.linkHinzufuegen}
                testID="profilseite-link-neu"
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.brand} />
                <Text style={styles.linkNeuText}>{T.linkHinzufuegen}</Text>
              </Druck>
            ) : (
              <Text style={styles.erklaerung}>{T.linksVoll}</Text>
            )}
          </>
        )}

        {!!fehler && (
          <Text style={[styles.hinweis, styles.hinweisFehler]} testID="profilseite-fehler" accessibilityLiveRegion="polite">
            {fehler}
          </Text>
        )}
        <Text style={styles.erklaerung}>{erklaerung}</Text>

        {feld === 'benutzername' && (
          <NamensReservierungBlock
            wunsch={Benutzername.normal(wert)}
            kannReservieren={
              !eigenerName &&
              namensStand.stand === 'frei' &&
              // Eigene Reservierung nur, solange sie wirklich noch besteht (nach Freigabe wieder reservierbar).
              !(namensStand.eigeneReservierung && reserviertFuerMich.includes(namensStand.handle))
            }
            onReservierung={setReserviertFuerMich}
            onUebernommen={() => {
              void daten.neuLaden();
              onFertig(T.gespeichert);
            }}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

/* ------------------------------------------------------------------------ */
/* Wunschnamen reservieren (Kasten G15-7, Schema 173)                        */
/* ------------------------------------------------------------------------ */

/** 2027-01-18T… → „18.01.2027, 14:05 Uhr“, ohne Intl-Abhängigkeit (Hermes). */
function datum(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const z = (n: number) => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())} Uhr`;
}

type ReservierungsStand =
  | { art: 'laedt' }
  | { art: 'fehler'; meldung: string }
  | { art: 'da'; kontingent: Aktion.NamensKontingent };

/** 499 → „4,99 €“ */
function euro(cent: number): string {
  return `${Math.floor(cent / 100)},${String(cent % 100).padStart(2, '0')} €`;
}

/**
 * Henrik 15.12. und 21.12.2026: Wunschnamen festhalten, bevor man sie nimmt.
 * Normale Konten bis zu 5, jede Reservierung kostet einen Betrag (Preis folgt —
 * bis dahin nicht möglich); All Media Plus enthält 8, mehr gibt es nicht.
 * 30 Tage je Name; nur das eigene Konto kann übernehmen, Freigabe jederzeit.
 * Die Regeln stehen in der Datenbank (Schema 173/174) — die App zeigt nur an.
 */
const NamensReservierungBlock = ({
  wunsch,
  kannReservieren,
  onReservierung,
  onUebernommen,
}: {
  /** Der oben eingegebene Name, normalisiert, ohne @. */
  wunsch: string;
  /** Oben steht ein freier, fremder Name (nicht der eigene, nicht schon reserviert). */
  kannReservieren: boolean;
  /** Meldet die eigenen reservierten Namen (`@name`) nach oben. */
  onReservierung: (handles: string[]) => void;
  onUebernommen: () => void;
}) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const [stand, setStand] = useState<ReservierungsStand>({ art: 'laedt' });
  const [meldung, setMeldung] = useState<{ text: string; gut: boolean } | null>(null);
  const [arbeitet, setArbeitet] = useState(false);
  const [etappe, setEtappe] = useState(0);

  const laden = useCallback(async () => {
    if (!supabase) return setStand({ art: 'fehler', meldung: 'Dafür musst du angemeldet sein' });
    const r = await Aktion.meineNamensReservierungen(supabase);
    setStand('fehler' in r ? { art: 'fehler', meldung: r.fehler } : { art: 'da', kontingent: r.kontingent });
  }, [supabase]);

  useEffect(() => {
    void laden();
  }, [laden]);

  // Stand nachziehen, wenn die App zurückkommt (anderes Gerät, Ablauf, Plus).
  useEffect(() => {
    const abo = AppState.addEventListener('change', (z) => {
      if (z === 'active') void laden();
    });
    return () => abo.remove();
  }, [laden]);

  const liste = stand.art === 'da' ? stand.kontingent.reservierungen : [];
  // … und beim nächsten Ablauf einer angezeigten Reservierung.
  const naechsterAblauf = liste.map((r) => r.giltBis).sort()[0];
  useEffect(() => {
    if (!naechsterAblauf) return;
    const rest = new Date(naechsterAblauf).getTime() - Date.now();
    if (!(rest > 0)) return;
    // Timer tragen höchstens ~24,8 Tage: in Etappen von höchstens einem Tag.
    const TAG = 24 * 60 * 60 * 1000;
    const uhr = setTimeout(() => (rest > TAG ? setEtappe((n) => n + 1) : void laden()), Math.min(rest + 1000, TAG));
    return () => clearTimeout(uhr);
  }, [naechsterAblauf, laden, etappe]);

  // Neue Eingabe oben: alte Meldung („freigegeben“, Fehler) gilt nicht mehr.
  useEffect(() => {
    setMeldung(null);
  }, [wunsch]);

  const namen = liste.map((r) => r.handle).join('|');
  useEffect(() => {
    onReservierung(namen ? namen.split('|') : []);
  }, [namen, onReservierung]);

  const reservieren = async () => {
    if (!supabase || !kannReservieren) return;
    setMeldung(null);
    setArbeitet(true);
    const r = await Aktion.benutzernameReservieren(supabase, wunsch);
    setArbeitet(false);
    if (!r.ok) {
      setMeldung({ text: r.meldung, gut: false });
      return void laden();
    }
    setMeldung({ text: `${r.reservierung.handle} ist jetzt für dich reserviert`, gut: true });
    void laden();
  };

  const freigeben = async (res: Aktion.NamensReservierung) => {
    if (!supabase) return;
    setMeldung(null);
    setArbeitet(true);
    const r = await Aktion.namensReservierungFreigeben(supabase, res);
    setArbeitet(false);
    if (!r.ok) {
      setMeldung({ text: r.meldung, gut: false });
      if (r.geaendert) void laden();
      return;
    }
    setMeldung({ text: `${res.handle} freigegeben`, gut: true });
    void laden();
  };

  const uebernehmen = async (res: Aktion.NamensReservierung) => {
    if (!supabase) return;
    setMeldung(null);
    setArbeitet(true);
    const r = await Aktion.namensReservierungUebernehmen(supabase, res);
    setArbeitet(false);
    if (!r.ok) {
      setMeldung({ text: r.meldung, gut: false });
      return void laden();
    }
    onUebernommen();
  };

  const k = stand.art === 'da' ? stand.kontingent : null;
  const voll = !!k && liste.length >= k.grenze;
  // Ohne Plus kostet jede Reservierung; solange kein Preis (und kein Bezahlweg)
  // feststeht, geht es nicht. Die Datenbank prüft dasselbe noch einmal.
  const ohneKosten = !!k && liste.length < k.kostenlos;
  const darfNeu = !!k && !voll && ohneKosten;
  const knopfAn = darfNeu && kannReservieren;
  const knopfText = !k
    ? ''
    : voll
    ? `Maximum erreicht (${liste.length} von ${k.grenze})`
    : !ohneKosten
    ? 'Reservieren – Preis folgt'
    : kannReservieren
    ? `@${wunsch} reservieren`
    : 'Oben einen freien Namen eingeben';

  return (
    <View style={styles.reservierung} testID="reservierung-block">
      <Text style={styles.reservierungTitel}>Wunschnamen reservieren</Text>
      {stand.art === 'laedt' && <ActivityIndicator color={colors.brand} />}
      {stand.art === 'fehler' && (
        <>
          <Text style={[styles.hinweis, styles.hinweisFehler]} testID="reservierung-ladefehler">{stand.meldung}</Text>
          <Druck onPress={() => void laden()} accessibilityRole="button" testID="reservierung-neu-laden">
            <Text style={styles.linkNeuText}>Erneut laden</Text>
          </Druck>
        </>
      )}
      {k && (
        <>
          <Text style={styles.erklaerung}>
            Halte freie Namen 30 Tage lang für dich fest. In dieser Zeit kann nur dein Konto sie übernehmen. Danach
            oder nach einer Freigabe sind sie wieder für alle frei.
          </Text>
          <Text style={styles.erklaerung} testID="reservierung-kontingent">
            {k.plus
              ? `All Media Plus: ${liste.length} von ${k.grenze} Reservierungen genutzt, alle enthalten.`
              : k.preisCent == null
              ? `Bis zu ${k.grenze} Namen. Jede Reservierung kostet einen kleinen Betrag – der Preis steht noch nicht fest. Mit All Media Plus sind 8 Reservierungen enthalten.`
              : `Bis zu ${k.grenze} Namen, je ${euro(k.preisCent)}. Mit All Media Plus sind 8 Reservierungen enthalten.`}
          </Text>
          {liste.map((res) => (
            <View key={res.id} style={styles.linkKarte} testID="reservierung-aktuell">
              <Text style={styles.kontotitel} testID="reservierung-name">{res.handle}</Text>
              <Text style={styles.kontountertitel} testID="reservierung-bis">
                Für dich reserviert bis {datum(res.giltBis)}
              </Text>
              <View style={styles.reservierungKnoepfe}>
                <Druck
                  onPress={() => void uebernehmen(res)}
                  disabled={arbeitet}
                  accessibilityRole="button"
                  accessibilityLabel={`${res.handle} jetzt übernehmen`}
                  testID="reservierung-uebernehmen"
                >
                  <Text style={styles.linkNeuText}>Jetzt übernehmen</Text>
                </Druck>
                <Druck
                  onPress={() => void freigeben(res)}
                  disabled={arbeitet}
                  accessibilityRole="button"
                  accessibilityLabel={`${res.handle} freigeben`}
                  testID="reservierung-freigeben"
                >
                  <Text style={[styles.linkNeuText, styles.reservierungGefahr]}>Freigeben</Text>
                </Druck>
              </View>
            </View>
          ))}
          <Druck
            style={[styles.linkNeu, !knopfAn && styles.reservierungAus]}
            onPress={() => void reservieren()}
            disabled={!knopfAn || arbeitet}
            accessibilityRole="button"
            accessibilityState={{ disabled: !knopfAn || arbeitet }}
            accessibilityLabel={knopfText}
            testID="reservierung-reservieren"
          >
            <Ionicons name="bookmark-outline" size={19} color={colors.brand} />
            <Text style={styles.linkNeuText}>{knopfText}</Text>
          </Druck>
        </>
      )}
      {arbeitet && <ActivityIndicator color={colors.brand} />}
      {!!meldung && (
        <Text
          style={[styles.hinweis, meldung.gut ? styles.hinweisGut : styles.hinweisFehler]}
          testID="reservierung-meldung"
          accessibilityLiveRegion="polite"
        >
          {meldung.text}
        </Text>
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  reservierung: { marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.sm },
  reservierungTitel: { ...typography.body, color: colors.text, fontWeight: '700' },
  reservierungKnoepfe: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.sm },
  reservierungGefahr: { color: colors.danger },
  reservierungAus: { opacity: 0.5 },
  kopfMitte: { alignItems: 'center' },
  kopfOber: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.brand },
  seite: { flex: 1, backgroundColor: colors.surface },
  kopf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    minHeight: 50,
  },
  kopfTitel: { ...typography.name, color: colors.text },
  kopfKnopf: { ...typography.body, color: colors.text },
  kopfFertig: { color: colors.brand, fontWeight: '700' },

  kontenkarte: { margin: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface2 },
  kontozeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm },
  profilzweig: { marginLeft: spacing.lg, borderLeftWidth: 1, borderLeftColor: colors.border },
  kontotext: { flex: 1 },
  kontotitel: { ...typography.body, color: colors.text, fontWeight: '600' },
  kontountertitel: { ...typography.small, color: colors.text2 },
  bildBlock: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  bildLaedt: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 48,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bildKnopf: { ...typography.body, color: colors.brand, fontWeight: '600', paddingVertical: 4 },
  bildMeldung: { ...typography.small, color: colors.text2, textAlign: 'center', paddingHorizontal: spacing.xl },

  liste: { borderTopWidth: 1, borderTopColor: colors.border },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  zeileLabel: { ...typography.body, color: colors.text, width: 120 },
  zeileWert: { ...typography.body, color: colors.text, flex: 1, textAlign: 'right' },
  zeileLeer: { color: colors.text3 },

  feldInhalt: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  feldLabel: { ...typography.small, color: colors.text2 },
  eingabeZeile: { flexDirection: 'row', alignItems: 'center' },
  at: { fontSize: 18, color: colors.text2, marginRight: 2 },
  eingabe: {
    flex: 1,
    fontSize: 18,
    color: colors.text,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  eingabeGross: { minHeight: 140, textAlignVertical: 'top' },
  eingabeTitel: { fontSize: 15 },
  zaehler: { ...typography.small, color: colors.text3, textAlign: 'right' },
  hinweis: { ...typography.small, marginTop: spacing.xs },
  hinweisGut: { color: colors.success },
  hinweisFehler: { color: colors.danger },
  erklaerung: { ...typography.small, color: colors.text2, marginTop: spacing.sm },

  linkKarte: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  linkKopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkNeu: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  linkNeuText: { ...typography.body, color: colors.brand, fontWeight: '600' },
}));
