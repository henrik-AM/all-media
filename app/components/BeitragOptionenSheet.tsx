import * as TeilenLinks from '../../gemeinsam/teilen-links';
import React, { useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import type { ActionSheetItem } from './ActionSheet';
import { OptionenKacheln } from './OptionenKacheln';
import { SammlungZuordnen } from './SammlungZuordnen';
import { MeldenSheet } from './MeldenSheet';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { GESICHERT, useAktionen } from '../lib/useAktionen';
import * as Aktion from '../lib/aktionen';

const KiKennzeichnung = require('../../gemeinsam/kikennzeichnung') as typeof import('../../gemeinsam/kikennzeichnung');

/** Was das Menue ueber den Beitrag wissen muss. */
export interface OptionenBeitrag {
  id: string;
  userId: string;
  mediaUri?: string;
  /** Fuer den Dateinamen beim Herunterladen. */
  video?: boolean;
  /**
   * Ein laufender Livestream. Herunterladen und „Zu Story“ gibt es dann
   * nicht — Henrik am 28.09.2026: „die sind ja gerade live, die kann man
   * nicht herunterladen“. Nach dem Ende ist es ein normales Video.
   */
  live?: boolean;
}

interface Props {
  beitrag: OptionenBeitrag | null;
  onClose: () => void;
  onNotice: (message: string) => void;
}

/**
 * Die Adresse eines Beitrags. Sie fuehrt auf die Website, die ihn dort
 * oeffnet (`?beitrag=` in web/public/app.js, bootstrap) — vorher kopierte die
 * App "all-media.app/...", eine Adresse, die es nicht gibt.
 */
export const beitragLink = (id: string) => TeilenLinks.beitragLink(id);

/**
 * Drei-Punkte-Menue am Beitrag — Henrik am 21.09.2026: "Link kopieren,
 * herunterladen, zu Story hinzufügen, melden, kein Interesse ... Vorbild
 * TikTok. Kein 'an WhatsApp senden' oder 'Snapchat' — genau die soll All
 * Media ersetzen." Deshalb steht hier kein Systemblatt zum Weiterschicken:
 * Senden geht ueber den Teilen-Knopf an Leute in All Media.
 *
 * Gegenstueck auf der Website: openBeitragOptionen in web/public/app.js.
 */
export const BeitragOptionenSheet = ({ beitrag, onClose, onNotice }: Props) => {
  const { ichId, keinInteresseMerken, neuLaden } = useDaten();
  const { supabase } = useSupabase();
  const aktion = useAktionen(onNotice);
  /*
   * Kasten RS 3: Melden öffnet das Melden-Blatt (Kategorie, Begründung,
   * Häkchen, Eingangsbestätigung) statt einer Grundliste ohne Begründung.
   * Das Optionen-Blatt bleibt so lange stehen — erst danach geht es zu,
   * sonst nähme der Aufrufer `beitrag` weg und das Melden-Blatt mit.
   */
  const [melden, setMelden] = useState(false);
  // Kasten 17.3: zweiter Schritt „Zu Playlist hinzufügen".
  const [playlistSchritt, setPlaylistSchritt] = useState(false);
  const [darfSichern, setDarfSichern] = useState(false);
  /*
   * G15-5: Stand der KI-Kennzeichnung am eigenen Beitrag, frisch aus der
   * Datenbank — die Listen der Aufrufer kennen ki_von nicht überall.
   */
  const [ki, setKi] = useState<{ an: boolean; von: 'autor' | 'moderation' | null } | null>(null);
  // Gegenprüfung R1/5: Moderatoren berichtigen das Label an fremden Beiträgen.
  const [kiModeration, setKiModeration] = useState(false);

  const eigener = beitrag?.userId === 'me' || beitrag?.userId === ichId;

  /*
   * Herunterladen nur, wenn die Person es zulaesst ("Downloadeinstellungen").
   * Gefragt wird vor dem Zeichnen - ein Knopf, der beim Antippen "darfst du
   * nicht" sagt, ist schlechter als keiner. Gleiche Regel wie bei Storys.
   */
  useEffect(() => {
    setMelden(false);
    setPlaylistSchritt(false);
    setKi(null);
    setKiModeration(false);
    if (!beitrag) return;
    if (eigener) {
      setDarfSichern(true);
      if (!supabase) return;
      let weg = false;
      Aktion.kiKennzeichnungLesen(supabase, beitrag.id)
        .then((stand) => !weg && setKi(stand))
        .catch(() => !weg && setKi(null));
      return () => {
        weg = true;
      };
    }
    setDarfSichern(false);
    if (!supabase || !ichId) return;
    let abgebrochen = false;
    Aktion.darfHerunterladen(supabase, beitrag.userId, ichId)
      .then((ja) => !abgebrochen && setDarfSichern(ja))
      .catch(() => !abgebrochen && setDarfSichern(false));
    if (!beitrag.live) {
      Aktion.binModerator(supabase)
        .then(async (mod) => {
          if (!mod || abgebrochen) return;
          const stand = await Aktion.kiKennzeichnungLesen(supabase, beitrag.id);
          if (abgebrochen) return;
          setKi(stand);
          setKiModeration(true);
        })
        .catch(() => undefined);
    }
    return () => {
      abgebrochen = true;
    };
  }, [beitrag, eigener, supabase, ichId]);

  if (!beitrag) return null;

  const punkte: ActionSheetItem[] = [
        { key: 'link', label: 'Link kopieren', icon: 'link-outline' },
        ...(darfSichern && beitrag.mediaUri && !beitrag.live
          ? [{ key: 'sichern', label: 'Herunterladen', icon: 'download-outline' } as ActionSheetItem]
          : []),
        ...(beitrag.live
          ? []
          : [{ key: 'story', label: 'Zu Story hinzufügen', icon: 'add-circle-outline' } as ActionSheetItem]),
        /*
         * Kasten 17.3 (Henrik 01.10.2026): „Der Nutzer des Accounts muss
         * dann jedes Video selbst einordnen." Nur am eigenen Beitrag — in
         * eine Playlist kommt nur, was einem selbst gehört (Prüfung in
         * sammlung_inhalte_anlegen, Schema 46: die SAMMLUNG muss einem
         * gehören; dass der Beitrag es auch tut, sagt diese Bedingung).
         * Nicht beim laufenden Stream: er ist noch kein fertiges Video.
         */
        ...(eigener && !beitrag.live
          ? [{ key: 'playlist', label: 'Zu Playlist hinzufügen', icon: 'albums-outline' } as ActionSheetItem]
          : []),
        /*
         * G15-5: Herkunft berichtigen. Nur am eigenen Beitrag; ein Label der
         * Moderation lässt sich nicht selbst entfernen (Schema 171).
         */
        ...(eigener && !beitrag.live && ki
          ? [{ key: 'ki', label: KiKennzeichnung.optionText(ki.an), icon: 'sparkles-outline' } as ActionSheetItem]
          : []),
        /*
         * Gegenprüfung R2/4: Ein Label der Autorin/des Autors kann die
         * Moderation bestätigen — danach lässt es sich nicht mehr selbst
         * entfernen.
         */
        ...(!eigener && kiModeration && ki && ki.an && ki.von === 'autor'
          ? [{ key: 'kimod_ja', label: KiKennzeichnung.MODERATION_BESTAETIGEN, icon: 'shield-checkmark-outline' } as ActionSheetItem]
          : []),
        ...(!eigener && kiModeration && ki
          ? [{ key: 'kimod', label: KiKennzeichnung.moderationText(ki.an), icon: 'shield-outline' } as ActionSheetItem]
          : []),
        ...(eigener
          ? []
          : ([
              { key: 'kein', label: 'Kein Interesse', icon: 'eye-off-outline' },
              { key: 'melden', label: 'Melden', icon: 'flag-outline', gefahr: true },
            ] as ActionSheetItem[])),
      ];

  const waehlen = async (key: string) => {
    if (key === 'melden') return setMelden(true);
    if (key === 'playlist') return setPlaylistSchritt(true);
    onClose();

    if (key === 'ki' && ki) {
      if (ki.an && ki.von === 'moderation') return onNotice(KiKennzeichnung.VON_MODERATION);
      if (!supabase) return onNotice('Bitte erneut anmelden.');
      try {
        const neu = await Aktion.kiKennzeichnungSetzen(supabase, beitrag.id, !ki.an);
        await neuLaden();
        return onNotice(neu ? 'Als KI-generiert gekennzeichnet' : 'KI-Kennzeichnung entfernt');
      } catch (e: any) {
        return onNotice(e?.message || 'Die Kennzeichnung ließ sich nicht ändern');
      }
    }

    if ((key === 'kimod' || key === 'kimod_ja') && ki) {
      if (!supabase) return onNotice('Bitte erneut anmelden.');
      try {
        const neu = await Aktion.kiKennzeichnungModerieren(supabase, beitrag.id, key === 'kimod_ja' ? true : !ki.an);
        await neuLaden();
        return onNotice(neu ? 'KI-Label gesetzt (Moderation)' : 'KI-Label entfernt (Moderation)');
      } catch (e: any) {
        return onNotice(e?.message || 'Die Kennzeichnung ließ sich nicht ändern');
      }
    }

    if (key === 'link') {
      await Clipboard.setStringAsync(beitragLink(beitrag.id));
      return onNotice('Link kopiert');
    }
    if (key === 'sichern') {
      const ok = await aktion.medienSichern(
        beitrag.mediaUri ?? '',
        `all-media-${beitrag.id}.${beitrag.video ? 'mp4' : 'jpg'}`
      );
      if (ok) onNotice(GESICHERT);
      return;
    }
    if (key === 'story') {
      const id = await aktion.beitragInStory(beitrag.id);
      if (id) onNotice('Zu deiner Story hinzugefügt');
      return;
    }
    if (key === 'kein') {
      const ok = await aktion.keinInteresse(beitrag.id);
      if (ok) {
        keinInteresseMerken(beitrag.id);
        onNotice('Du siehst diesen Beitrag nicht mehr im Feed');
      }
    }
  };

  if (melden) {
    return (
      <MeldenSheet
        ziel={{ art: 'post', id: beitrag.id }}
        onClose={() => {
          setMelden(false);
          onClose();
        }}
      />
    );
  }

  // Kasten 8.3: TikTok-Kacheln statt Liste (components/OptionenKacheln.tsx).
  return (
    <OptionenKacheln
      visible
      liste={
        playlistSchritt ? { titel: 'Zu Playlist hinzufügen' } : null
      }
      inhalt={
        playlistSchritt ? (
          <SammlungZuordnen art="playlist" stueck={{ postId: beitrag.id }} onNotice={onNotice} />
        ) : undefined
      }
      items={punkte}
      onSelect={waehlen}
      onClose={onClose}
    />
  );
};
