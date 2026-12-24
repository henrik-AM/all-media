import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { SearchBar } from './SearchBar';
import { SheetRahmen } from './SheetRahmen';
import { BlockierenSheet } from './BlockierenSheet';
import { colors, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { useProfil } from '../contexts/ProfilContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { communityStumm, stummschalten, stummSetzen } from '../lib/aktionen';
import { stummAktiv } from '../../gemeinsam/chateinstellungen';
import { BEREICHE, stummIds, stummSchluessel } from '../../gemeinsam/mitteilungseinstellungen';
import type { MitteilungsBereich, StummArt } from '../../gemeinsam/mitteilungseinstellungen';

export type StummlisteArt = MitteilungsBereich | 'alle' | 'kanaele' | 'profile';
type Ziel = { id: string; name: string };
type Gruppe = { titel: string; art: StummArt; kandidaten: Ziel[]; stumm: string[] };

interface Props {
  titel: string;
  art: StummlisteArt;
  onClose: () => void;
  onNotice: (text: string) => void;
}

export const StummlisteSheet = ({ titel, art, onClose, onNotice }: Props) => {
  useFarbthema();
  const { users, contacts, chats, archivierteChats, communityChats, ichId, stummgeschaltet, neuLaden, chatAendern } = useDaten();
  const { communities, kanalStummSetzen } = useProfil();
  const { einstellungen, setzen } = useEinstellungen();
  const { supabase } = useSupabase();
  const [bereich, setBereich] = useState<MitteilungsBereich>('messenger');
  const [suche, setSuche] = useState('');
  const [hinzufuegen, setHinzufuegen] = useState(false);
  const [blockZiel, setBlockZiel] = useState<Ziel | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState('');

  const auswahl = art === 'alle' ? bereich : art;
  const profile = Object.values(users).filter((u) => u.id !== ichId && u.id !== 'me');
  const gruppen: Gruppe[] = [];
  if (auswahl === 'kanaele') {
    gruppen.push({
      titel: 'Communitys', art: 'c', kandidaten: communities.filter((c) => c.joined),
      stumm: communities.filter((c) => c.stumm).map((c) => c.id),
    });
  } else if (auswahl === 'profile') {
    gruppen.push({ titel: 'Profile', art: 'p', kandidaten: profile, stumm: stummgeschaltet });
  } else {
    gruppen.push({
      titel: auswahl === 'messenger' ? 'Kontakte' : 'Profile', art: 'p',
      kandidaten: auswahl === 'messenger' ? contacts : profile,
      stumm: stummIds(einstellungen, auswahl, 'p'),
    });
    if (auswahl !== 'videos') {
      const chatgruppen = (auswahl === 'messenger' ? [...chats, ...archivierteChats] : communityChats).filter((c) => c.isGroup);
      // Dieselbe Quelle wie „Benachrichtigungen“ in der Chatinfo; alte Einträge der Liste zählen weiter mit.
      const inChatinfo = chatgruppen.filter((c) => stummAktiv(c.muted, c.stummBis)).map((c) => c.id);
      gruppen.push({
        titel: 'Gruppenchats', art: 'g', kandidaten: chatgruppen,
        stumm: [...new Set([...inChatinfo, ...stummIds(einstellungen, auswahl, 'g')])],
      });
    }
    if (auswahl === 'communities') {
      gruppen.push({
        titel: 'Communitys', art: 'c', kandidaten: communities.filter((c) => c.joined),
        stumm: stummIds(einstellungen, auswahl, 'c'),
      });
    }
  }

  const speichern = async (gruppe: Gruppe, ziel: Ziel) => {
    if (speichert || !supabase || !ichId) return;
    setSpeichert(true);
    setFehler('');
    try {
      if (auswahl === 'kanaele') {
        kanalStummSetzen(ziel.id, await communityStumm(supabase, ichId, ziel.id, hinzufuegen));
      } else if (auswahl === 'profile') {
        await stummschalten(supabase, ichId, ziel.id, hinzufuegen);
        await neuLaden();
      } else {
        const wert = hinzufuegen ? 'an' : 'aus';
        if (gruppe.art === 'g') {
          const { stumm, bis } = await stummSetzen(supabase, 'chat', ziel.id, hinzufuegen ? 'immer' : 'aus');
          chatAendern(ziel.id, { muted: stumm, stummBis: bis ?? undefined });
          if (hinzufuegen || !stummIds(einstellungen, auswahl, 'g').includes(ziel.id)) return;
        }
        if (!await setzen(stummSchluessel(auswahl, gruppe.art, ziel.id), wert)) throw new Error();
      }
    } catch {
      setFehler('Die Änderung konnte nicht gespeichert werden.');
    } finally {
      setSpeichert(false);
    }
  };

  if (blockZiel) {
    return <BlockierenSheet userId={blockZiel.id} name={blockZiel.name} einstieg="messenger"
      onNotice={onNotice} onClose={() => setBlockZiel(null)} />;
  }

  return (
    <SheetRahmen visible title={titel} onClose={onClose} hoch>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        {art === 'alle' && <View style={styles.auswahl}>
          {(Object.keys(BEREICHE) as MitteilungsBereich[]).map((b) => (
            <Druck key={b} accessibilityRole="tab" accessibilityState={{ selected: b === bereich }}
              disabled={speichert} onPress={() => { setBereich(b); setSuche(''); setFehler(''); }}>
              <Text style={b === bereich ? styles.aktiv : styles.aktion}>{BEREICHE[b]}</Text>
            </Druck>
          ))}
        </View>}
        {auswahl !== 'profile' && auswahl !== 'kanaele' && (
          <Hinweis>Stummschalten unterdrückt Hinweise in diesem Bereich. Nachrichten und Profile bleiben zugänglich.</Hinweis>
        )}
        <Druck style={styles.knopf} accessibilityRole="button" disabled={speichert}
          onPress={() => { setHinzufuegen(!hinzufuegen); setSuche(''); }}>
          <Text style={styles.aktiv}>{hinzufuegen ? 'Stummliste anzeigen' : 'Hinzufügen'}</Text>
        </Druck>
        {hinzufuegen && <View style={styles.suche}>
          <SearchBar value={suche} onChangeText={setSuche} placeholder="Name suchen …" />
        </View>}
        {!!fehler && <Text accessibilityRole="alert" style={styles.fehler}>{fehler}</Text>}
        {gruppen.map((gruppe) => {
          const kandidaten = new Map(gruppe.kandidaten.map((ziel) => [ziel.id, ziel]));
          const zeilen = hinzufuegen
            ? gruppe.kandidaten.filter((ziel) => !gruppe.stumm.includes(ziel.id) && ziel.name.toLowerCase().includes(suche.trim().toLowerCase()))
            : gruppe.stumm.map((id) => kandidaten.get(id) ?? { id, name: users[id]?.name || 'Eintrag nicht verfügbar' });
          return <View key={gruppe.art}>
            <Gruppentitel>{gruppe.titel}</Gruppentitel>
            {zeilen.length === 0 ? <Hinweis>{hinzufuegen ? 'Keine passenden Einträge.' : 'Keine stummgeschalteten Einträge.'}</Hinweis> :
              <Karte>{zeilen.slice(0, hinzufuegen ? 50 : undefined).map((ziel) => (
                <View key={ziel.id} style={styles.zeile}>
                  <Text style={styles.name}>{ziel.name}</Text>
                  <View style={styles.aktionen}>
                    <Druck accessibilityRole="button" accessibilityLabel={`${ziel.name} ${hinzufuegen ? 'stummschalten' : 'entstummen'}`}
                      disabled={speichert} onPress={() => void speichern(gruppe, ziel)}>
                      <Text style={styles.aktion}>{hinzufuegen ? 'Stummschalten' : 'Entstummen'}</Text>
                    </Druck>
                    {auswahl === 'messenger' && gruppe.art === 'p' && (
                      <Druck accessibilityRole="button" accessibilityLabel={`${ziel.name} blockieren`}
                        disabled={speichert} onPress={() => setBlockZiel(ziel)}>
                        <Text style={styles.aktion}>Blockieren …</Text>
                      </Druck>
                    )}
                  </View>
                </View>
              ))}</Karte>}
          </View>;
        })}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingBottom: spacing.xl },
  auswahl: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.lg },
  knopf: { alignSelf: 'flex-start', marginHorizontal: spacing.lg, paddingVertical: spacing.md },
  suche: { marginHorizontal: spacing.lg },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  name: { flex: 1, ...typography.body, color: farben.text },
  aktionen: { alignItems: 'flex-end', gap: spacing.sm },
  aktion: { ...typography.small, color: farben.brand },
  aktiv: { ...typography.body, color: farben.brand, fontWeight: '700' },
  fehler: { ...typography.small, color: colors.danger, marginHorizontal: spacing.lg },
}));
