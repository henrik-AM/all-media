import React, { useMemo } from 'react';
import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { randomUUID } from 'expo-crypto';
import { Karte, ListenKnopf } from './EinstellungBausteine';
import { TeilenSheet, type TeilenBereich, type TeilenErgebnis } from './TeilenSheet';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from '../lib/aktionen';
import * as TeilenLinks from '../../gemeinsam/teilen-links';

/**
 * Kontakt teilen (Messenger-Feedback Dezember 2026, Kasten 5.5 und 5.6):
 * Kontaktkarte an Personen und Gruppen, daneben Link kopieren und das
 * Teilen-Blatt des Geräts.
 */
export const KontaktTeilenSheet = ({ userId, bereichFuer, onClose, onNotice }: {
  userId: string;
  bereichFuer?: (userId: string) => TeilenBereich;
  onClose: () => void;
  onNotice: (text: string) => void;
}) => {
  const { supabase } = useSupabase();
  const { ichId, contacts, users, chatsNeuLaden } = useDaten();
  const person = users[userId];
  const versuche = useMemo(() => Aktion.kartenversuche(ichId ?? '', userId, randomUUID), [ichId, userId]);
  const link = TeilenLinks.profilLink(person?.handle);
  // Meldungen liegen auf dem iPhone hinter dem Blatt: erst schließen, dann sagen.
  const fertig = (text: string) => { onClose(); onNotice(text); };

  const senden = async (arbeit: () => Promise<TeilenErgebnis>, anzahl: number): Promise<TeilenErgebnis> => {
    try {
      const e = await arbeit();
      if (e.gesendet.length) void chatsNeuLaden();
      if (e.gesendet.length === anzahl) onNotice('Kontakt gesendet');
      return e;
    } catch (e: any) {
      console.error('Kontakt teilen:', e?.message ?? e);
      return { gesendet: [], fehlgeschlagen: [], grund: 'Das Senden hat nicht geklappt' };
    }
  };

  const kopieren = () => Clipboard.setStringAsync(link).then(
    (ok) => fertig(ok === false ? link : TeilenLinks.TEXTE.kopiert),
    () => fertig(link),
  );
  const weitergeben = async () => {
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator.share !== 'function') return void kopieren();
        await navigator.share({ url: link });
      } else {
        await Share.share(Platform.OS === 'ios' ? { url: link } : { message: link });
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') void kopieren();
    }
  };

  return (
    <TeilenSheet
      ziel={{ art: 'kontakt', id: userId, titel: person?.name ?? '', autor: '' }}
      contacts={contacts}
      bereichFuer={bereichFuer}
      onClose={onClose}
      onSenden={(ids, _ziel, bereiche) => senden(() => Aktion.kontaktTeilen(supabase!, ichId!, userId, ids, bereiche, versuche), ids.length)}
      onGruppen={(ids) => senden(() => Aktion.kontaktInGruppen(supabase!, ichId!, userId, ids, versuche), ids.length)}
      oben={link ? (
        <Karte>
          <ListenKnopf label="Link kopieren" icon="link-outline" onPress={() => void kopieren()} testID="kontakt-link" />
          <ListenKnopf label="Teilen …" icon="share-outline" onPress={() => void weitergeben()} letzte testID="kontakt-teilen-geraet" />
        </Karte>
      ) : undefined}
    />
  );
};
