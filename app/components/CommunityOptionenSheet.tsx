/**
 * Das Mehr-Menü einer Community.
 *
 * WARUM ES DAS GIBT
 *
 * Der Name oben und das „…" daneben führten in der App bis zum 02.09.2026
 * beide auf `onNotice("Einstellungen zu ‚…'")` — ein Hinweis, der die
 * Einstellungen ankündigt und dann verschwindet. Auf der Website gab es das
 * Blatt längst (`openCommunityEinstellungen`); die App hatte es nie.
 *
 * Der Aufbau folgt deshalb genau dem der Website, damit dieselbe Community
 * auf beiden Seiten dasselbe anbietet: Mitglieder, Sichtbarkeit,
 * Benachrichtigungen, verlassen.
 *
 * Der Schalter „Benachrichtigungen" war auf der Website Zierde — er legte
 * eine CSS-Klasse um und vergaß sie beim Schließen. Er hängt jetzt auf
 * beiden Seiten an `community_members.is_muted`.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { Schalter } from './Schalter';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useAktionen } from '../lib/useAktionen';
import { useSupabase } from '../contexts/SupabaseContext';
import { stummSetzen } from '../lib/aktionen';
import { Community } from '../types';
import type { StummDauer } from '../../gemeinsam/chateinstellungen';
import { AuswahlZeile } from './EinstellungBausteine';

const ChatRegeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');


interface Props {
  community: Community;
  onClose: () => void;
  /** Verlassen läuft über denselben Weg wie der Knopf im Kopf. */
  onVerlassen: () => void;
  /** Der neue Stumm-Zustand, damit die Liste außen ihn übernimmt. */
  onStumm: (stumm: boolean, bis?: string) => void;
  /** Kasten 8.4: der neue PTT-Schalter, damit die Liste außen ihn übernimmt. */
  onPtt?: (an: boolean) => void;
  onNotice: (message: string) => void;
}

export const CommunityOptionenSheet = ({
  community,
  onClose,
  onVerlassen,
  onStumm,
  onPtt,
  onNotice,
}: Props) => {
  useFarbthema();
  const aktionen = useAktionen(onNotice);
  const { supabase } = useSupabase();
  const [stumm, setStumm] = useState({ an: Boolean(community.stumm), bis: community.stummBis });
  const [wahlOffen, setWahlOffen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [ptt, setPtt] = useState(Boolean(community.pttBenachrichtigung));
  const [pttLaeuft, setPttLaeuft] = useState(false);

  /*
   * Kasten 8.4: „Push-to-Talk-Benachrichtigung" fuer genau diese Community.
   * Gespeichert in community_members.ptt_benachrichtigung (Schema 90),
   * wirksam im Ausloeser der Datenbank. Gleiche Zeile auf der Website
   * (openCommunityEinstellungen).
   */
  const pttUmschalten = async () => {
    if (pttLaeuft) return;
    setPttLaeuft(true);
    const vorher = ptt;
    setPtt(!vorher);
    const jetzt = await aktionen.pttBenachrichtigung(community.id, !vorher);
    setPttLaeuft(false);
    if (jetzt === null) return setPtt(vorher);
    setPtt(jetzt);
    onPtt?.(jetzt);
    onNotice(jetzt ? 'Push-to-Talk-Benachrichtigung an' : 'Push-to-Talk-Benachrichtigung aus');
  };

  /* Gilt für die Community mit allen Unterthemen (Schema 187, stumm_setzen). */
  const stummWaehlen = async (dauer: StummDauer) => {
    if (laeuft || !supabase) return;
    setLaeuft(true);
    try {
      const r = await stummSetzen(supabase, 'community', community.id, dauer);
      setStumm({ an: r.stumm, bis: r.bis ?? undefined });
      onStumm(r.stumm, r.bis ?? undefined);
      setWahlOffen(false);
      onNotice(r.stumm ? 'Benachrichtigungen aus' : 'Benachrichtigungen an');
    } catch (e: any) {
      console.warn('Community stummschalten:', e?.message ?? e);
      onNotice('Das Stummschalten hat nicht geklappt');
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <SheetRahmen visible title={community.name} onClose={onClose}>
      <View>
        <View style={styles.zeile}>
          <View style={styles.symbol}>
            <Ionicons name="people-outline" size={18} color={colors.text2} />
          </View>
          <View style={styles.textBlock}>
            <Text style={styles.label}>Mitglieder</Text>
            <Text style={styles.neben}>
              {community.members.toLocaleString('de-DE')} in dieser Community
            </Text>
          </View>
        </View>

        <View style={styles.zeile}>
          <View style={styles.symbol}>
            {/* Ein Schloss neben "Öffentlich" widerspricht sich selbst. */}
            <Ionicons
              name={community.visibility === 'private' ? 'lock-closed-outline' : 'globe-outline'}
              size={18}
              color={colors.text2}
            />
          </View>
          <View style={styles.textBlock}>
            <Text style={styles.label}>Sichtbarkeit</Text>
            <Text style={styles.neben}>
              {community.visibility === 'private' ? 'Privat — nur auf Anfrage' : 'Öffentlich'}
            </Text>
          </View>
        </View>

        {/*
          Nur für Mitglieder. Wer nicht drin ist, hat keine Zeile in
          community_members — das UPDATE träfe nichts, und ein Schalter, der
          sich nicht merken lässt, ist schlimmer als keiner.
        */}
        {(community.joined || community.eigen) && (
          <>
            <Druck style={({ pressed }) => [styles.zeile, pressed && styles.gedrueckt]} onPress={() => setWahlOffen(!wahlOffen)} disabled={laeuft}
              accessibilityRole="button" accessibilityState={{ expanded: wahlOffen }} accessibilityLabel="Benachrichtigungen" testID="community-stumm">
              <View style={styles.symbol}>
                <Ionicons name="notifications-outline" size={18} color={colors.text2} />
              </View>
              <View style={styles.textBlock}>
                <Text style={styles.label}>Benachrichtigungen</Text>
                <Text style={styles.neben}>{ChatRegeln.stummAktiv(stumm.an, stumm.bis) ? `Stumm · ${ChatRegeln.stummText(true, stumm.bis)}` : 'An'} · gilt auch für alle Unterthemen</Text>
              </View>
              <Ionicons name={wahlOffen ? 'chevron-up' : 'chevron-down'} size={17} color={colors.text3} />
            </Druck>
            {wahlOffen && ChatRegeln.STUMM_WAHL.map((w, i) => (
              <AuswahlZeile key={w.dauer} label={w.label} letzte={i === 3} testID={`chatwahl-${w.dauer}`}
                gewaehlt={ChatRegeln.stummAktiv(stumm.an, stumm.bis) ? w.dauer === 'immer' && !stumm.bis : w.dauer === 'aus'}
                onPress={() => void stummWaehlen(w.dauer)} />
            ))}
          </>
        )}

        {(community.joined || community.eigen) && (
          <View style={styles.zeile}>
            <View style={styles.symbol}>
              <Ionicons name="mic-outline" size={18} color={colors.text2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.label}>Push-to-Talk-Benachrichtigung</Text>
              <Text style={styles.neben}>„Push to Talk beitreten?“, wenn hier jemand zu sprechen beginnt</Text>
            </View>
            <Schalter
              value={ptt}
              onValueChange={pttUmschalten}
              disabled={pttLaeuft}
              accessibilityLabel="Push-to-Talk-Benachrichtigung"
            />
          </View>
        )}

        {/*
          Eine eigene Community lässt sich nicht verlassen — sie stünde sonst
          ohne Besitzer da. Genau wie im Kopf des Bildschirms.
        */}
        {community.joined && !community.eigen && (
          <Druck
            style={({ pressed }) => [styles.zeile, pressed && styles.gedrueckt]}
            onPress={() => {
              onClose();
              onVerlassen();
            }}
          >
            <View style={styles.symbol}>
              <Ionicons name="close-outline" size={18} color={colors.danger} />
            </View>
            <Text style={[styles.textBlock, styles.label, styles.gefahr]}>Community verlassen</Text>
          </Druck>
        )}
      </View>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  gedrueckt: { backgroundColor: colors.surface2 },
  symbol: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: { flex: 1 },
  label: { ...typography.body, color: colors.text },
  neben: { ...typography.small, color: colors.text2, marginTop: 2 },
  gefahr: { color: colors.danger },
}));
