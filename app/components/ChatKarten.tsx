/**
 * Karten im Chat: Abstimmung, Ereignis, Standortanfrage — und das Blatt zu
 * angetippten Nummern und Terminen (Messenger-Feedback Dezember 2026, Kasten 6).
 * Format und Regeln: gemeinsam/chatkarten.js.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Abstimmung, Ereignis, Karte, Standortanfrage, Stelle } from '../../gemeinsam/chatkarten';
import type { KartenStimme } from '../lib/daten';
import { ICH } from '../lib/daten';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { Karte as Rahmen, Gruppentitel, ListenKnopf } from './EinstellungBausteine';

const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

interface KartenProps {
  stimmen: KartenStimme[] | undefined;
  /** Gruppe oder Unterthema: Namen stehen dabei. */
  gruppe: boolean;
  gesperrt: boolean;
  /** Die eigene Auswahl ist geladen. Vorher würde ein Tipp sie ersetzen statt ergänzen. */
  bereit: boolean;
  onStimmen: (auswahl: number[]) => void;
  onWer: () => void;
  onLang: () => void;
}

const Knopf = ({ text, onPress, stark, gefahr, testID }: { text: string; onPress: () => void; stark?: boolean; gefahr?: boolean; testID?: string }) => (
  <Druck style={[styles.knopf, stark && styles.knopfStark]} onPress={onPress} accessibilityRole="button" testID={testID}>
    <Text style={[styles.knopfText, gefahr && { color: colors.danger }, stark && { color: colors.white }]}>{text}</Text>
  </Druck>
);

const Wer = ({ personen, einzahl, onWer }: { personen: number; einzahl: string; onWer: () => void }) =>
  personen ? (
    <Druck onPress={onWer} accessibilityRole="button" testID="karte-wer" style={styles.wer}>
      <Text style={styles.werText}>{personen === 1 ? `1 ${einzahl}` : `${personen} ${einzahl === 'Stimme' ? 'Stimmen' : 'Antworten'}`} ansehen</Text>
    </Druck>
  ) : null;

export const AbstimmungKarte = ({ karte, stimmen, gruppe, gesperrt, bereit, onStimmen, onWer, onLang }: KartenProps & { karte: Abstimmung }) => {
  useFarbthema();
  const w = ChatKarten.werten(karte, stimmen, ICH);
  return (
    <View style={styles.karte} testID="karte-abstimmung">
      <View style={styles.kopf}>
        <Ionicons name="stats-chart" size={16} color={colors.brand} />
        <Text style={styles.titel}>{karte.frage}</Text>
      </View>
      <Text style={styles.neben}>
        {karte.mehrfach ? 'Mehrere Antworten möglich' : 'Eine Antwort möglich'}
        {gruppe ? ' · Alle hier sehen, wer wie stimmt' : ''}
      </Text>
      {karte.antworten.map((antwort, i) => {
        const an = w.meine.includes(i);
        const zahl = w.je[i].length;
        return (
          <Druck
            key={i}
            style={styles.antwort}
            disabled={gesperrt || !bereit}
            onPress={() => onStimmen(ChatKarten.tippen(karte, w.meine, i))}
            onLongPress={onLang}
            delayLongPress={450}
            accessibilityRole={karte.mehrfach ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: an, disabled: gesperrt }}
            accessibilityLabel={`${antwort}, ${zahl === 1 ? '1 Stimme' : `${zahl} Stimmen`}`}
            testID={`antwort-${i}`}
          >
            <Ionicons
              name={karte.mehrfach ? (an ? 'checkbox' : 'square-outline') : an ? 'checkmark-circle' : 'ellipse-outline'}
              size={21}
              color={an ? colors.brand : colors.text3}
            />
            <View style={styles.antwortMitte}>
              <View style={styles.antwortZeile}>
                <Text style={styles.antwortText}>{antwort}</Text>
                <Text style={styles.zahl}>{zahl}</Text>
              </View>
              <View style={styles.balken}>
                <View style={[styles.balkenVoll, { width: `${w.personen ? Math.round((zahl / w.personen) * 100) : 0}%` }]} />
              </View>
            </View>
          </Druck>
        );
      })}
      <Wer personen={w.personen} einzahl="Stimme" onWer={onWer} />
    </View>
  );
};

export const EreignisKarte = ({ karte, stimmen, gesperrt, bereit, gruppe, eigene, onStimmen, onWer, onLang, onAendern, onAbsagen, onKalender }: KartenProps & {
  karte: Ereignis; eigene: boolean; onAendern: () => void; onAbsagen: () => void; onKalender: () => void;
}) => {
  useFarbthema();
  const w = ChatKarten.werten(karte, stimmen, ICH);
  return (
    <View style={styles.karte} testID="karte-ereignis">
      <View style={styles.kopf}>
        <Ionicons name="calendar" size={16} color={karte.abgesagt ? colors.danger : colors.brand} />
        <Text style={[styles.titel, karte.abgesagt && styles.gestrichen]}>{karte.name}</Text>
      </View>
      {karte.abgesagt ? <Text style={styles.abgesagt}>Abgesagt</Text> : null}
      <View style={styles.zeile}>
        <Ionicons name="time-outline" size={15} color={colors.text2} />
        <Text style={styles.zeileText}>{ChatKarten.zeitraum(karte)}</Text>
      </View>
      {karte.ort ? (
        <View style={styles.zeile}>
          <Ionicons name="location-outline" size={15} color={colors.text2} />
          <Text style={styles.zeileText}>{karte.ort}</Text>
        </View>
      ) : null}
      {karte.info ? <Text style={styles.info}>{karte.info}</Text> : null}
      {karte.abgesagt ? null : (
        <>
          {gruppe ? <Text style={styles.neben}>Alle hier sehen, wer wie antwortet</Text> : null}
          <View style={styles.zusagen}>
            {ChatKarten.ZUSAGEN.map((name, i) => {
              const an = w.meine[0] === i;
              return (
                <Druck
                  key={name}
                  style={[styles.zusage, an && styles.zusageAn]}
                  disabled={gesperrt || !bereit}
                  onPress={() => onStimmen(ChatKarten.tippen(karte, w.meine, i))}
                  onLongPress={onLang}
                  delayLongPress={450}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: an, disabled: gesperrt }}
                  accessibilityLabel={`${name}, ${w.je[i].length}`}
                  testID={`zusage-${i}`}
                >
                  <Text style={[styles.zusageText, an && { color: colors.white }]}>{name}</Text>
                  <Text style={[styles.zusageZahl, an && { color: colors.white }]}>{w.je[i].length}</Text>
                </Druck>
              );
            })}
          </View>
        </>
      )}
      <Wer personen={w.personen} einzahl="Antwort" onWer={onWer} />
      <View style={styles.knoepfe}>
        <Knopf text="In Kalender" onPress={onKalender} testID="ereignis-kalender" />
        {eigene && !karte.abgesagt && !gesperrt ? (
          <>
            <Knopf text="Ändern" onPress={onAendern} testID="ereignis-aendern" />
            <Knopf text="Absagen" gefahr onPress={onAbsagen} testID="ereignis-absagen" />
          </>
        ) : null}
      </View>
    </View>
  );
};

export const StandortanfrageKarte = ({ anfrage, vonMir, name, zeit, hervor, onAnnehmen, onSchliessen }: {
  anfrage: Standortanfrage | undefined; vonMir: boolean; name: string; zeit: string; hervor: boolean;
  /** Fehlt, wo es hier keine Freigabe geben kann. */
  onAnnehmen?: () => void;
  onSchliessen: () => void;
}) => {
  useFarbthema();
  // Eine offene Anfrage läuft ab, während sie dasteht.
  const [, neu] = useState(0);
  useEffect(() => {
    const rest = anfrage?.zustand === 'offen' ? Date.parse(anfrage.angelegt) + 864e5 - Date.now() : 0;
    if (rest <= 0) return;
    const uhr = setTimeout(() => neu((n) => n + 1), rest + 50);
    return () => clearTimeout(uhr);
  }, [anfrage?.zustand, anfrage?.angelegt]);
  const satz = ChatKarten.anfrageSatz(anfrage, vonMir, name);
  const offen = !!anfrage && ChatKarten.anfrageZustand(anfrage) === 'offen';
  return (
    <View style={[styles.anfrage, hervor && styles.hervor]} testID="karte-standortanfrage">
      <View style={styles.kopf}>
        <Ionicons name="navigate-circle-outline" size={20} color={colors.brand} />
        <Text style={styles.titel}>{satz.kopf}</Text>
      </View>
      {satz.stand ? <Text style={styles.zeileText} testID="anfrage-stand">{satz.stand}</Text> : null}
      {offen ? (
        <View style={styles.knoepfe}>
          {vonMir ? (
            <Knopf text="Zurücknehmen" gefahr onPress={onSchliessen} testID="anfrage-zuruecknehmen" />
          ) : (
            <>
              {onAnnehmen ? <Knopf text="Annehmen" stark onPress={onAnnehmen} testID="anfrage-annehmen" /> : null}
              <Knopf text="Ablehnen" onPress={onSchliessen} testID="anfrage-ablehnen" />
            </>
          )}
        </View>
      ) : null}
      <Text style={styles.neben}>{zeit}</Text>
    </View>
  );
};

/** Wer hat wie gestimmt oder geantwortet. */
export const WerSheet = ({ karte, stimmen, nameVon, onClose }: {
  karte: Karte; stimmen: KartenStimme[] | undefined; nameVon: (id: string) => string; onClose: () => void;
}) => {
  const w = ChatKarten.werten(karte, stimmen, ICH);
  const namen = karte.art === 'ereignis' ? ChatKarten.ZUSAGEN : karte.antworten;
  return (
    <SheetRahmen visible title={karte.art === 'ereignis' ? 'Antworten' : 'Stimmen'} onClose={onClose} begrenzt>
      <ScrollView contentContainerStyle={styles.wahl}>
        {namen.map((n, i) => (
          <View key={i}>
            <Gruppentitel>{`${n} · ${w.je[i].length}`}</Gruppentitel>
            {w.je[i].length ? (
              <Rahmen>
                {w.je[i].map((id, k) => (
                  <View key={id} style={[styles.person, k > 0 && styles.trenner]}>
                    <Text style={styles.personText}>{nameVon(id)}</Text>
                  </View>
                ))}
              </Rahmen>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </SheetRahmen>
  );
};

/** Was man mit einer angetippten Nummer oder einem Termin tun kann. */
export const StelleSheet = ({ stelle, onAnrufen, onKontakt, onEreignis, onKopieren, onClose }: {
  stelle: Stelle; onAnrufen: () => void; onKontakt?: () => void; onEreignis?: () => void; onKopieren: () => void; onClose: () => void;
}) => (
  <SheetRahmen visible title={stelle.text} onClose={onClose}>
    <View style={styles.wahl}>
      <Rahmen>
        {stelle.art === 'telefon' ? <ListenKnopf label="Anrufen" icon="call-outline" onPress={onAnrufen} testID="stelle-anrufen" /> : null}
        {stelle.art === 'telefon' && onKontakt ? <ListenKnopf label="Kontakt anlegen" icon="person-add-outline" onPress={onKontakt} testID="stelle-kontakt" /> : null}
        {stelle.art === 'termin' && onEreignis ? <ListenKnopf label="Ereignis erstellen" icon="calendar-outline" onPress={onEreignis} testID="stelle-ereignis" /> : null}
        <ListenKnopf label="Kopieren" icon="copy-outline" onPress={onKopieren} letzte testID="stelle-kopieren" />
      </Rahmen>
    </View>
  </SheetRahmen>
);

const styles = themenStyles((farben) => ({
  karte: { width: 252, maxWidth: '100%', padding: spacing.md, borderRadius: 12, backgroundColor: farben.surface, gap: 6, marginBottom: 4 },
  anfrage: { alignSelf: 'center', width: 280, maxWidth: '90%', marginVertical: 6, padding: spacing.md, borderRadius: radius.lg, backgroundColor: farben.surface3, gap: 6 },
  hervor: { borderWidth: 2, borderColor: farben.brand },
  kopf: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  titel: { flex: 1, ...typography.name, color: farben.text },
  gestrichen: { textDecorationLine: 'line-through', color: farben.text2 },
  abgesagt: { ...typography.name, color: farben.danger },
  neben: { ...typography.tiny, color: farben.text2 },
  antwort: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  antwortMitte: { flex: 1, gap: 5 },
  antwortZeile: { flexDirection: 'row', gap: 8 },
  antwortText: { flex: 1, ...typography.message, color: farben.text },
  zahl: { ...typography.message, color: farben.text2, fontVariant: ['tabular-nums'] },
  balken: { height: 5, borderRadius: 3, backgroundColor: farben.surface3, overflow: 'hidden' },
  balkenVoll: { height: 5, borderRadius: 3, backgroundColor: farben.brand },
  wer: { minHeight: 32, justifyContent: 'center' },
  werText: { ...typography.small, fontWeight: '600', color: farben.brand },
  zeile: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  zeileText: { flexShrink: 1, ...typography.small, color: farben.text },
  info: { ...typography.small, color: farben.text2 },
  zusagen: { flexDirection: 'row', gap: 5 },
  zusage: { flex: 1, minHeight: 46, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: farben.surface3 },
  zusageAn: { backgroundColor: farben.brand },
  zusageText: { ...typography.tiny, fontWeight: '600', color: farben.text, textAlign: 'center' },
  zusageZahl: { ...typography.tiny, color: farben.text2 },
  knoepfe: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  knopf: { minHeight: 36, paddingHorizontal: 11, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: farben.border },
  knopfStark: { backgroundColor: farben.brand, borderColor: farben.brand },
  knopfText: { ...typography.small, fontWeight: '600', color: farben.text },
  wahl: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  person: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  personText: { ...typography.body, color: farben.text },
  trenner: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farben.border },
}));
