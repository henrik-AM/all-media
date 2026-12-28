import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Motiv } from '../../components/Motiv';
import { useFarbthema, colors, markenVerlauf, radius, spacing, themenStyles, typography } from '../../constants/design';
import { Community, Unterthema } from '../../types';

import { CommunityOptionenSheet } from '../../components/CommunityOptionenSheet';
import { useProfil } from '../../contexts/ProfilContext';
import { MeldenSheet } from '../../components/MeldenSheet';
import { ladePtt } from '../../lib/daten';
import { useSupabase } from '../../contexts/SupabaseContext';
import { useDaten } from '../../contexts/DatenContext';
import { useGescheiterteKanaele } from '../../lib/geplant';
import { CommunityMitgliederScreen } from './CommunityMitgliederScreen';
import type { MitgliedZeile } from '../../lib/aktionen';
import type { Merkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';

// Kästen 28/9 und 15: Mitgliederliste, Beitritt oder Anfrage — wie die Website.
const Beitritt = require('../../../gemeinsam/beitritt') as typeof import('../../../gemeinsam/beitritt');

const Erstellen = require('../../../gemeinsam/erstellen') as typeof import('../../../gemeinsam/erstellen');

interface Props {
  community: Community;
  /** Kasten M23-1: Mitgliederliste und Scrollstelle fürs Zurückkommen. */
  merk?: Merkzettel;
  onBack: () => void;
  /** Oeffnet den Chat eines Unterthemas. */
  onOpenUnterthema: (unterthema: Unterthema) => void;
  /**
   * Der Name und das "..." fuehren beide hierhin.
   *
   * Bis zum 02.09.2026 gab das nur einen Hinweistext aus, der die
   * Einstellungen ankuendigte und dann verschwand. Jetzt oeffnet der
   * Bildschirm sein eigenes Blatt — dasselbe, das die Website unter
   * openCommunityEinstellungen zeigt. Die Weiche nach aussen bleibt
   * trotzdem, damit App.tsx den Aufruf mitbekommt.
   */
  onEinstellungen: () => void;
  onBeitreten: () => void;
  onNeuesUnterthema: () => void;
  onNotice: (message: string) => void;
  /**
   * Das Mehr-Menue gleich beim Aufbau offen.
   *
   * Nur der Pruefschalter aus App.tsx setzt das, damit sich das Blatt
   * fotografieren laesst. Sonst liegt es hinter zwei Tipps und kommt in
   * keinem Bild vor.
   */
  optionenOffenStart?: boolean;
  /** Kasten 28/9: die Mitgliederseite gleich offen (Prüfschalter, Mitteilung „möchte beitreten"). */
  /** Die Mitgliederliste ist ein eigener Schritt im Rückweg (Kasten M23-1). */
  mitgliederOffen?: boolean;
  onMitglieder: () => void;
  onOpenProfile: (userId: string) => void;
  mitgliederLaden: (
    communityId: string
  ) => Promise<{ mitglieder: MitgliedZeile[]; anfragen: MitgliedZeile[]; fehler?: string }>;
  anfrageEntscheiden: (communityId: string, userId: string, annehmen: boolean) => Promise<string | null>;
  onMitgliederGeaendert: () => void;
}

/**
 * Die Unterthemen samt Schloss, Biografie und Link. Fiel deren Abfrage beim Laden der Communitys aus,
 * fehlt `privat`; ein privates Unterthema sähe offen aus. Dann hier für diese Community nachholen.
 */
const useUnterthemen = (community: Community): Unterthema[] => {
  const { supabase: client } = useSupabase();
  const { ichId } = useDaten();
  const [nach, setNach] = useState<{ id: string; zusatz: Awaited<ReturnType<typeof Erstellen.zusatzLaden>> } | null>(null);
  const alle = community.unterthemen ?? [];
  // Was schon nachgeholt ist, zählt nicht mehr als offen; kommt ein neues ohne Felder dazu, geht es von vorn los.
  const offene = alle.filter((u) => u.privat === undefined && !(nach?.id === community.id && nach.zusatz.kanal[u.id])).map((u) => u.id);
  const offeneRef = useRef(offene);
  offeneRef.current = offene;
  const fehlt = offene.join();
  useEffect(() => {
    if (!client || !fehlt) return;
    let aus = false, uhr: ReturnType<typeof setTimeout> | undefined;
    const holen = async (versuch: number) => {
      const zusatz = await Erstellen.zusatzLaden(client, [community.id]);
      if (aus) return;
      // `zusatz` kennt nach einem Ausfall auch Unterthemen anderer Communitys: Es zählen nur die von hier.
      const offen = offeneRef.current.filter((id) => !zusatz.kanal[id]);
      if (offen.length < offeneRef.current.length) setNach({ id: community.id, zusatz });
      if (offen.length && versuch < 5) uhr = setTimeout(() => void holen(versuch + 1), 4000);
    };
    void holen(1);
    return () => { aus = true; if (uhr) clearTimeout(uhr); };
  }, [client, community.id, fehlt]);
  return nach?.id === community.id
    ? alle.map((u) => (u.privat === undefined ? { ...u, ...Erstellen.kanalFelder(nach.zusatz, u.id, ichId) } : u))
    : alle;
};

/**
 * Die Seite einer Community — Prototyp-Frame "CH + Kanal".
 *
 * Diesen Bildschirm gab es in der App bis zum 26.08.2026 gar nicht: eine
 * Community oeffnete direkt einen Gruppenchat. Henrik hat das als "Design ist
 * völlig falsch, geht am Prototyp vorbei" gemeldet.
 *
 * Der Frame gibt von oben nach unten vor:
 *
 *   ←                                   Zurueck-Pfeil, frei auf dem Bild
 *   [ grosses Kopfbild, 344x258 ]       also 4:3 bei fast voller Breite
 *   Name / Mitgliederzahl    [Knopf] …
 *   Biografie
 *   Link
 *   (+) neues Unterthema erstellen
 *   # Unterthema                        Zeilen ueber die volle Breite
 *   # Unterthema
 *
 * Dieselbe Seite gibt es in der Website unter renderCommunityChannels — beide
 * folgen demselben Frame, damit sie nicht wieder auseinanderlaufen.
 */
export const CommunityDetailScreen = ({
  community,
  onBack,
  onOpenUnterthema,
  onEinstellungen,
  onBeitreten,
  onNeuesUnterthema,
  onNotice,
  optionenOffenStart,
  mitgliederOffen,
  onMitglieder,
  onOpenProfile,
  mitgliederLaden,
  anfrageEntscheiden,
  onMitgliederGeaendert,
  merk,
}: Props) => {
  useFarbthema();
  const scrollstelle = useScrollstelle(merk);
  const insets = useSafeAreaInsets();
  const unterthemen = useUnterthemen(community);
  // OF Allein 14: Eine geplante Nachricht ging nicht hinaus. Das Unterthema zeigt, welche.
  const geplantOffen = useGescheiterteKanaele(useDaten().ichId);
  const { kanalStummSetzen, kanalPttSetzen } = useProfil();
  const [optionenOffen, setOptionenOffen] = useState(Boolean(optionenOffenStart));
  // Kasten RS 3: eine fremde Community melden (art 'community', Schema 102).
  const [melden, setMelden] = useState(false);
  const zustand = Beitritt.zustand(community);
  const inhaltSichtbar = Beitritt.inhaltSichtbar(community);

  const einstellungenOeffnen = () => {
    setOptionenOffen(true);
    onEinstellungen();
  };

  const linkOeffnen = async () => {
    const ziel = /^https?:\/\//i.test(community.link ?? '') ? community.link! : `https://${community.link}`;
    const geht = await Linking.canOpenURL(ziel);
    if (geht) Linking.openURL(ziel);
    else onNotice(community.link ?? '');
  };

  /*
   * Kasten 8.1 (Henrik 28.09.2026): „Auf der Home-Seite einer Community soll
   * nicht der Push-to-Talk-Button direkt sein, sondern in einem Thema mit #."
   * Der Knopf und die Liste der letzten Wortmeldungen standen bis zum
   * 10.10.2026 hier; jetzt sitzen sie im Chat jedes Unterthemas
   * (ChatDetailScreen, PushToTalk mit kanalId). Gleiche Aenderung auf der
   * Website (renderCommunityChannels).
   */

  /*
   * Kasten 28/9 (Henrik 28.09.2026): „wenn man auf der Homeseite der
   * Community auf den Namen drückt", sieht man die Mitglieder — bei privaten
   * nur die Anzahl. Vorher führte der Name in die Einstellungen; die
   * erreicht man weiter über „…".
   */
  if (mitgliederOffen) {
    return (
      <CommunityMitgliederScreen
        community={community}
        onBack={onBack}
        merk={merk}
        onOpenProfile={onOpenProfile}
        laden={mitgliederLaden}
        entscheiden={anfrageEntscheiden}
        onGeaendert={onMitgliederGeaendert}
      />
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} {...scrollstelle}>
        <View style={styles.bild}>
          {/* Kasten 28/16: das Bild aus „Community erstellen“ (Schema 99); ohne Bild das Motiv. */}
          {community.bild ? (
            <Image
              source={{ uri: community.bild }}
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              accessibilityLabel={`Bild von ${community.name}`}
              testID="community-bild"
            />
          ) : (
            <Motiv
              id={`community-${community.id}`}
              icon="people-outline"
              iconSize={44}
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            />
          )}
          {/* Der Pfeil liegt auf dem Bild, nicht darueber - so steht er im
              Frame. Der dunkle Kreis haelt ihn auf hellen Motiven lesbar. */}
          <Druck testID="community-zurueck" style={styles.zurueck} onPress={onBack} accessibilityLabel="Zurück" hitSlop={8}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Druck>
        </View>

        <View style={styles.kopfzeile}>
          {/*
            Name und Mitgliederzahl untereinander. Im Frame stehen sie
            nebeneinander - dort ist der Name aber der Platzhalter "Name".
            Echte Namen wie "Design Systeme" wurden nebeneinander
            abgeschnitten, und das ist schlimmer als eine zweite Zeile.
          */}
          <Druck
            style={styles.titel}
            onPress={onMitglieder}
            accessibilityRole="button"
            accessibilityLabel="Mitglieder anzeigen"
            testID="community-mitglieder"
          >
            <View style={styles.nameZeile}>
              <Text style={styles.name} numberOfLines={1}>
                {community.name}
              </Text>
              {community.visibility === 'private' && (
                <Ionicons name="lock-closed" size={14} color={colors.text3} />
              )}
            </View>
            <Text style={styles.mitglieder}>{Beitritt.anzahlText(community.members)}</Text>
          </Druck>

          {zustand === 'eigen' ? (
            // Eine eigene Community laesst sich nicht verlassen - vorher
            // konnte Henrik sich aus seiner eigenen Community entfernen.
            <View style={styles.eigen}>
              <Text style={styles.eigenText}>{Beitritt.knopfText(community)}</Text>
            </View>
          ) : zustand === 'verlassen' || zustand === 'angefragt' ? (
            // Kasten 28/15.1: „Angefragt" ist leise wie „Verlassen" — Antippen
            // zieht die Anfrage zurück.
            <Druck style={styles.knopfLeise} onPress={onBeitreten}>
              <Text style={styles.knopfLeiseText}>{Beitritt.knopfText(community)}</Text>
            </Druck>
          ) : (
            <Druck onPress={onBeitreten}>
              <LinearGradient
                colors={markenVerlauf()}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.knopf}
              >
                <Text style={styles.knopfText}>{Beitritt.knopfText(community)}</Text>
              </LinearGradient>
            </Druck>
          )}

          <Druck testID="community-mehr" style={styles.mehr} onPress={einstellungenOeffnen} accessibilityLabel="Mehr" hitSlop={8}>
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.text3} />
          </Druck>
        </View>

        {!!community.bio && <Text style={styles.bio}>{community.bio}</Text>}
        {!!community.link && (
          <Druck onPress={linkOeffnen}>
            <Text style={styles.link}>{community.link}</Text>
          </Druck>
        )}


        {/* Kasten 28/15.2: wer die Community angelegt hat, sieht wartende Anfragen gleich hier. */}
        {community.eigen && (community.offeneAnfragen ?? 0) > 0 && (
          <Druck style={styles.anfragen} onPress={onMitglieder} accessibilityRole="button">
            <Ionicons name="person-add-outline" size={18} color={colors.brand} />
            <Text style={styles.anfragenText}>
              {Beitritt.ANFRAGEN} ({community.offeneAnfragen})
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.text3} />
          </Druck>
        )}

        {!inhaltSichtbar && <Text style={styles.privatInhalt}>{Beitritt.PRIVAT_INHALT}</Text>}

        {/* Neue Unterthemen nur in beigetretenen Communitys (Handbuch; Regel „Kanal anlegen"). */}
        {(community.joined || community.eigen) && (
          <Druck testID="unterthema-neu" style={styles.neu} onPress={onNeuesUnterthema}>
            <LinearGradient
              colors={markenVerlauf()}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.neuKreis}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
            </LinearGradient>
            <Text style={styles.neuText}>neues Unterthema erstellen</Text>
          </Druck>
        )}

        <View>
          {unterthemen.map((ut) => (
            <Druck
              key={ut.id}
              testID={`unterthema-${ut.id}`}
              style={({ pressed }) => [styles.thema, pressed && styles.themaPressed]}
              onPress={() => onOpenUnterthema(ut)}
            >
              <View style={styles.nameZeile}>
                <Text style={styles.themaName}># {ut.name}</Text>
                {/* Kasten 28/10.2: privates Unterthema (nur mit Einladung). */}
                {ut.privat && <Ionicons name="lock-closed" size={13} color={colors.text3} accessibilityLabel="Privat" />}
                {geplantOffen.has(ut.id) && <Ionicons name="alert-circle-outline" size={15} color={colors.danger} accessibilityLabel="Geplante Nachricht nicht gesendet" testID="unterthema-geplant-offen" />}
              </View>
              <Text style={styles.themaSub} numberOfLines={1}>
                {[ut.bio, ut.link].filter(Boolean).join(' · ') || (ut.themen.length ? ut.themen.join(' · ') : 'Noch keine Themen')}
              </Text>
            </Druck>
          ))}
        </View>

        {/*
          Kasten RS 3: „Community melden" — nicht bei der eigenen. Unten auf
          der Homeseite statt im „…"-Blatt: CommunityOptionenSheet gehört
          nicht zu diesem Kasten (Eintrag dort steht im Bericht). Gleiche
          Stelle auf der Website (renderCommunityChannels, #commMelden).
        */}
        {!community.eigen && (
          <Druck
            style={styles.melden}
            onPress={() => setMelden(true)}
            accessibilityRole="button"
            testID="community-melden"
          >
            <Ionicons name="flag-outline" size={15} color={colors.danger} />
            <Text style={styles.meldenText}>Community melden</Text>
          </Druck>
        )}
      </ScrollView>
      <MeldenSheet ziel={melden ? { art: 'community', id: community.id } : null} onClose={() => setMelden(false)} />

      {optionenOffen && (
        <CommunityOptionenSheet
          community={community}
          onClose={() => setOptionenOffen(false)}
          onVerlassen={onBeitreten}
          onStumm={(stumm, bis) => kanalStummSetzen(community.id, stumm, bis)}
          onPtt={(an) => kanalPttSetzen(community.id, an)}
          onNotice={onNotice}
        />
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({

  screen: { flex: 1, backgroundColor: colors.surface },

  /* 4:3 wie im Frame (344 zu 258), mit Rand ringsum. */
  bild: {
    marginHorizontal: '7.2%',
    marginTop: spacing.md,
    aspectRatio: 344 / 258,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.surface3,
  },
  zurueck: {
    position: 'absolute',
    left: 10,
    top: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },

  kopfzeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: '7.2%',
    paddingTop: spacing.lg,
  },
  titel: { flex: 1, minWidth: 0, gap: 2 },
  nameZeile: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { ...typography.h2, color: colors.text, flexShrink: 1 },
  mitglieder: { ...typography.small, color: colors.text3 },

  knopf: { paddingHorizontal: 16, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  knopfText: { color: colors.white, fontSize: 14, fontWeight: '600' },
  knopfLeise: {
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  knopfLeiseText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  melden: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    marginTop: spacing.xl,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  meldenText: { ...typography.small, fontWeight: '700', color: colors.danger },
  eigen: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  eigenText: { color: colors.brand, fontSize: 12, fontWeight: '600' },
  mehr: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },

  bio: {
    paddingHorizontal: '7.2%',
    paddingTop: spacing.md,
    color: colors.text2,
    fontSize: 14,
    lineHeight: 20,
  },
  link: { paddingHorizontal: '7.2%', paddingTop: 6, color: colors.brand, fontSize: 14 },

  anfragen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: '7.2%',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  anfragenText: { flex: 1, color: colors.text, fontSize: 14.5, fontWeight: '600' },
  privatInhalt: {
    paddingHorizontal: '7.2%',
    paddingTop: spacing.xl,
    color: colors.text3,
    fontSize: 14,
    lineHeight: 20,
  },

  neu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: '7.2%',
    paddingTop: spacing.xl,
    paddingBottom: 18,
  },
  neuKreis: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  neuText: { color: colors.text, fontSize: 14.5 },

  /* Die Unterthemen: breite Zeilen ueber die volle Breite, 68px hoch. */
  thema: {
    minHeight: 68,
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: '7.2%',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  themaPressed: { backgroundColor: colors.surface2 },
  themaName: { ...typography.name, color: colors.text },
  themaSub: { ...typography.small, color: colors.text3 },
}));
