import React, { useContext } from 'react';
import { View } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StoryAvatar } from '../../components/StoryAvatar';
import { NameMitPronomen, ProfilLinks } from '../../components/ProfilAngaben';
import { AuthContext } from '../../contexts/AuthContext';
import { SwitchBar } from '../../components/SwitchBar';
import { useFarbthema, colors, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { AreaKey } from '../../constants/navigation';
import { SettingsScreen } from '../profile/SettingsScreen';
import { useProfil } from '../../contexts/ProfilContext';

interface Props {
  onSwitchArea: (area: AreaKey) => void;
  /** Oeffnet die Kontoliste (anderes eigenes Konto). */
  onSwitchAccount: () => void;
  onOpenSettings: () => void;
  /** Fuehrt zum Formular, das Name, Info und Link aendert. */
  onBearbeiten: () => void;
  onAvatarPress?: () => void;
  onNotice: (message: string) => void;
}

type AbschnittProps = Pick<React.ComponentProps<typeof SettingsScreen>, 'merk' | 'liste' | 'onListe' | 'chats' | 'onOpenChat' | 'onArchiv'>;

/**
 * Prototyp-Frame "Messenger - Profil": Leiste „Profil wechseln", Bild links
 * neben Name und Biografie, die beiden Profilverweise, dann der Abschnitt
 * Einstellungen.
 */
export const MessengerProfileScreen = ({ onSwitchArea, onSwitchAccount, onOpenSettings, onBearbeiten, onAvatarPress, onNotice, ...einstellungen }: Props & AbschnittProps) => {
  useFarbthema();
  const { user } = useContext(AuthContext);
  /*
   * Name und Info kommen aus demselben Zustand wie im Videos- und
   * Community-Profil. Vorher stand hier "user.profile.about" - das ist der
   * Begruessungstext des Kontos ("Hey, ich nutze All Media!"), nicht die
   * Info, die "Profil bearbeiten" aendert. Auf diesem Bildschirm stand
   * deshalb etwas anderes als auf den beiden anderen.
   */
  const { eigenesProfil } = useProfil();

  const kopf = (
    <View style={styles.kopf}>
      {/* Fuehrt zur Kontoliste - hier hat Henrik den Kontowechsel gesucht. */}
      <SwitchBar onPress={onSwitchAccount} />
      {/*
        * Wie bei Instagram: oben Bild und Name, darunter die Biografie ueber
        * die volle Breite, dann der Knopf (Henrik, 07.09.2026: „gequetscht“).
        */}
      <View style={styles.head}>
        {/* Kasten 11.2: die eigene Story am eigenen Profil (Messenger). */}
        <StoryAvatar
          id={user?.profile.id ?? 'me'}
          ringId="me"
          name={eigenesProfil.name}
          size={sizes.avatarXl + 6}
          bereich="messenger"
          onPressOhneStory={onAvatarPress}
        />
        <View style={styles.headText}>
          <NameMitPronomen name={eigenesProfil.name} pronomen={eigenesProfil.pronomen} style={styles.name} />
          {!!user?.profile.handle && (
            <Text style={styles.handle}>{user.profile.handle}</Text>
          )}
        </View>
      </View>

      {!!eigenesProfil.bio && <Text style={styles.bio}>{eigenesProfil.bio}</Text>}
      {/* Kasten 1.3h: Links wie in den anderen beiden Profilen. */}
      {eigenesProfil.links?.length > 0 && (
        <View style={styles.profilLinks}>
          <ProfilLinks links={eigenesProfil.links} onNotice={(t) => onNotice?.(t)} />
        </View>
      )}

      {/* Punkt 19: "Profil bearbeiten" gab es nur im Videos-Profil. Die
          Website hat den Knopf laengst an allen dreien, hier fehlte er.
          Seit dem 09.09.2026 oeffnet er ein kleines Blatt statt in die
          Einstellungen zu springen (siehe App.tsx, profilBearbeiten). */}
      <Druck style={styles.bearbeiten} onPress={onBearbeiten}>
        <Text style={styles.bearbeitenText}>Profil bearbeiten</Text>
      </Druck>

      <View style={styles.links}>
        <Druck style={styles.linkPille} onPress={() => onSwitchArea('videos')}>
          <Text style={styles.link}>@videoprofil</Text>
        </Druck>
        <Druck style={styles.linkPille} onPress={() => onSwitchArea('communities')}>
          <Text style={styles.link}>@communityprofil</Text>
        </Druck>
      </View>

      <Druck style={styles.sectionLink} onPress={onOpenSettings}>
        <Text style={styles.sectionLinkText}>Einstellungen</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.text} />
      </Druck>
    </View>
  );

  /*
   * Alle Punkte aus Einstellungen → Messenger, aus derselben Quelle: derselbe
   * Bildschirm mit demselben Abschnitt, nur mit dem Profil als Kopf. Bis zum
   * 24.12.2026 standen hier drei nachgebaute Zeilen (Messenger-Feedback Dezember 2026, Kasten 10.12).
   */
  return (
    <SettingsScreen
      {...einstellungen}
      kopf={kopf}
      nurAbschnitt="messenger"
      onNurAbschnitt={onOpenSettings}
      onSwitchAccount={onSwitchAccount}
      onLogout={onOpenSettings}
      onNotice={onNotice}
    />
  );
};

const styles = themenStyles((colors) => ({
  kopf: { backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.md },
  headText: { flex: 1 },
  name: { fontSize: 21, fontWeight: '700', color: colors.text },
  handle: { ...typography.message, color: colors.text2, marginTop: 2 },
  /* Die Biografie steht ueber die volle Breite unter dem Kopf, nicht mehr in
     der schmalen Spalte daneben. */
  bio: { ...typography.message, color: colors.text, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  // Unter der Biografie: deren unterer Abstand steht schon, nur der Rand fehlt.
  profilLinks: { paddingHorizontal: spacing.lg, marginTop: -spacing.md, paddingBottom: spacing.md },
  /* Derselbe Knopf wie in OwnProfileHead, damit die drei Profile nicht
     unterschiedlich aussehen. */
  bearbeiten: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  bearbeitenText: { fontSize: 14, fontWeight: '600', color: colors.text, letterSpacing: -0.1 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  /* Die beiden Profilverweise waren blosser fetter Text nebeneinander — dass
     man sie antippen kann, sah man ihnen nicht an. */
  linkPille: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  link: { fontSize: 14, fontWeight: '700', color: colors.text },
  sectionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 14,
    paddingBottom: spacing.sm,
  },
  sectionLinkText: { fontSize: 15, fontWeight: '700', color: colors.text },
}));
