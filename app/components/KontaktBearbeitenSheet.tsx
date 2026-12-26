import React, { useRef, useState } from 'react';
import { Keyboard, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { Hinweis, Karte } from './EinstellungBausteine';
import { HauptKnopf, LeiserKnopf, Meldung } from './GeheimnisFelder';
import { Schalter } from './Schalter';
import { SheetRahmen } from './SheetRahmen';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from '../lib/aktionen';
import { fotoWaehlen } from '../lib/profilbild';
import { Alert } from '../lib/rueckfrage';
import { ladeHoch } from '../lib/supabaseStorage';
import { useZumFeld } from '../lib/zumFeld';
import type { Angabe } from '../../gemeinsam/kontaktangaben';
import type { Chat, Contact } from '../types';

const Regeln = require('../../gemeinsam/kontaktangaben') as typeof import('../../gemeinsam/kontaktangaben');
const Kontaktbild = require('../../gemeinsam/kontaktbild') as typeof import('../../gemeinsam/kontaktbild');

const FELDER: { key: Angabe; label: string; platzhalter?: string; art?: 'email-address'; mehrzeilig?: boolean }[] = [
  { key: 'spitzname', label: 'Name bei dir' },
  { key: 'geburtstag', label: 'Geburtstag', platzhalter: 'TT.MM.JJJJ oder TT.MM.' },
  { key: 'email', label: 'E-Mail', art: 'email-address' },
  { key: 'adresse', label: 'Adresse', mehrzeilig: true },
  { key: 'firma', label: 'Firma' },
  { key: 'notiz', label: 'Notiz', mehrzeilig: true },
];

/**
 * Kontakt bearbeiten (Messenger-Feedback Dezember 2026, Kasten 5.2 und 5.3):
 * eigenes Bild, eigene Angaben, Favorit und Entfernen auf einer Seite. Vor
 * „Speichern“ ändert sich nichts, auch kein Foto wird hochgeladen. Danach
 * steht alles oder nichts (kontakt_speichern, Schema 191).
 */
export const KontaktBearbeitenSheet = ({ userId, name, kontakt, chat, onClose, onNotice }: {
  userId: string;
  name: string;
  /** Fehlt, wenn die Person nicht in den eigenen Kontakten steht. */
  kontakt?: Contact;
  chat?: Chat;
  onClose: () => void;
  onNotice: (text: string) => void;
}) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { ichId, kontaktBilder, neuLaden } = useDaten();
  const [werte, setWerte] = useState<Record<Angabe, string>>(() => ({
    spitzname: kontakt?.spitzname ?? '',
    geburtstag: Regeln.geburtstagAnzeige(kontakt?.geburtstag),
    email: kontakt?.email ?? '',
    adresse: kontakt?.adresse ?? '',
    firma: kontakt?.firma ?? '',
    notiz: kontakt?.notiz ?? '',
  }));
  const [favorit, setFavorit] = useState(Boolean(chat?.favorit));
  /** undefined = Bild bleibt, null = entfernen, sonst die gewählte Datei auf dem Gerät. */
  const [foto, setFoto] = useState<string | null | undefined>(undefined);
  /** Schon hochgeladen, aber noch nicht gespeichert: beim zweiten Versuch nicht noch einmal. */
  const oben = useRef<{ uri: string; url: string; bis: number } | null>(null);
  const [fehler, setFehler] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const sperre = useRef(false);
  const { rolle, feld, fokus } = useZumFeld(true);

  const hatEigenes = foto === undefined ? Boolean(kontaktBilder[userId]) : Boolean(foto);
  const waehlen = async (quelle: 'galerie' | 'kamera') => {
    setFehler('');
    const uri = await fotoWaehlen(quelle, setFehler);
    if (uri) setFoto(uri);
  };

  /** Führt genau eine Arbeit aus; ein Fehler bleibt im Blatt stehen. */
  const tun = async (arbeit: () => Promise<void>, fertig: string) => {
    if (sperre.current) return;
    if (!supabase || !ichId) return setFehler('Dafür musst du angemeldet sein.');
    Keyboard.dismiss();
    sperre.current = true;
    setArbeitet(true);
    setFehler('');
    try {
      await arbeit();
    } catch (e: any) {
      console.error('Kontakt bearbeiten:', e?.message ?? e);
      // Ohne Fehlercode kam keine Antwort der Datenbank an.
      setFehler(e?.code || e?.eigener ? e.message : 'Keine Verbindung. Es wurde nichts gespeichert. Versuch es gleich noch einmal.');
      return;
    } finally {
      sperre.current = false;
      setArbeitet(false);
    }
    onClose();
    onNotice(fertig);
    void neuLaden();
  };

  const speichern = () => {
    const mitFavorit = chat && favorit !== Boolean(chat.favorit);
    if (!kontakt) {
      return void tun(async () => {
        if (mitFavorit) await Aktion.chatEinstellung(supabase!, ichId!, chat.id, 'favorit', favorit);
      }, 'Gespeichert');
    }
    const geprueft = Regeln.pruefen({ ...werte, profilname: kontakt.profilname });
    if (geprueft.fehler) return setFehler(geprueft.fehler.text);
    void tun(async () => {
      let bild: string | null | undefined = foto;
      if (foto) {
        if (oben.current?.uri !== foto || oben.current.bis < Date.now()) {
          const hoch = await ladeHoch(supabase!, foto, 'avatars', `${ichId}-kontakt.jpg`, undefined, { kontaktbild: true });
          if (!hoch.success || !hoch.url) throw Object.assign(new Error(hoch.error ?? Kontaktbild.NICHT_GESPEICHERT), { eigener: true });
          // Bleibt das Speichern aus, räumt der Server die Datei nach einer Stunde weg.
          await Aktion.kontaktbildVormerken(supabase!, ichId!, hoch.url);
          oben.current = { uri: foto, url: hoch.url, bis: Date.now() + 30 * 60_000 };
        }
        bild = oben.current.url;
      }
      await Aktion.kontaktSpeichern(supabase!, ichId!, userId, geprueft.werte, {
        bild, ...(mitFavorit ? { chatId: chat.id, favorit } : {}),
      });
    }, 'Kontakt gespeichert');
  };

  const entfernen = () =>
    Alert.alert(`${name} aus deinen Kontakten entfernen?`, Regeln.ENTFERNEN_FRAGE, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Kontakt entfernen', style: 'destructive', onPress: () => void tun(() => Aktion.kontaktEntfernen(supabase!, ichId!, userId), 'Kontakt entfernt') },
    ]);

  const zu = () => { if (!sperre.current) onClose(); };

  return (
    <SheetRahmen
      visible
      hoch
      title="Kontakt bearbeiten"
      onClose={zu}
      fuss={
        <View style={styles.fuss}>
          {/* Hier und nicht bei den Feldern: dort läge der Fehler unter der Tastatur oder aus dem Bild. */}
          <View accessibilityLiveRegion="polite" testID="kontakt-fehler"><Meldung fehler={fehler} /></View>
          <HauptKnopf text="Speichern" onPress={speichern} arbeitet={arbeitet} kennung="kontakt-speichern" />
          <LeiserKnopf text="Abbrechen" onPress={zu} kennung="kontakt-abbrechen" />
        </View>
      }
    >
      <ScrollView ref={rolle} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.inhalt}>
        {kontakt ? (
          <>
            <View style={styles.kopf}>
              <Avatar id={foto === null ? '' : userId} name={name} size={88} bild={foto ?? undefined} />
              <View style={styles.fotoReihe}>
                {([['galerie', Kontaktbild.AUS_MEDIATHEK], ['kamera', Kontaktbild.AUFNEHMEN]] as const).map(([art, text]) => (
                  <Druck key={art} style={styles.fotoKnopf} onPress={() => void waehlen(art)} disabled={arbeitet} accessibilityRole="button" testID={`kontaktfoto-${art}`}>
                    <Text style={styles.fotoText}>{text}</Text>
                  </Druck>
                ))}
                {hatEigenes && (
                  <Druck style={styles.fotoKnopf} onPress={() => setFoto(kontaktBilder[userId] ? null : undefined)} disabled={arbeitet} accessibilityRole="button" testID="kontaktfoto-entfernen">
                    <Text style={[styles.fotoText, styles.gefahr]}>{Kontaktbild.ENTFERNEN}</Text>
                  </Druck>
                )}
              </View>
            </View>
            {FELDER.map((f) => (
              <View key={f.key} style={styles.feld} {...feld(f.key)}>
                <Text style={styles.label}>{f.label}</Text>
                <TextInput
                  style={[styles.eingabe, f.mehrzeilig && styles.mehrzeilig]}
                  value={werte[f.key]}
                  onChangeText={(t) => { setWerte((alt) => ({ ...alt, [f.key]: t })); setFehler(''); }}
                  placeholder={f.key === 'spitzname' ? kontakt.profilname ?? name : f.platzhalter}
                  placeholderTextColor={colors.text3}
                  keyboardType={f.art ?? 'default'}
                  autoCapitalize={f.key === 'email' ? 'none' : undefined}
                  autoCorrect={f.key === 'email' ? false : undefined}
                  // Das Gerät soll hier nicht die eigenen Daten vorschlagen.
                  autoComplete="off"
                  textContentType="none"
                  multiline={f.mehrzeilig}
                  maxLength={Regeln.LAENGEN[f.key]}
                  editable={!arbeitet}
                  accessibilityLabel={f.label}
                  testID={`kontakt-${f.key}`}
                  {...fokus(f.key)}
                />
              </View>
            ))}
            <Hinweis>{Regeln.NUR_DU}</Hinweis>
          </>
        ) : (
          <Hinweis>{Regeln.KEIN_KONTAKT}</Hinweis>
        )}
        {chat && (
          <View style={styles.karte}><Karte>
            <View style={styles.zeile}>
              <Text style={styles.zeileText}>Favorit</Text>
              <Schalter value={favorit} onValueChange={setFavorit} disabled={arbeitet} accessibilityLabel="Favorit" testID="kontakt-favorit" />
            </View>
          </Karte></View>
        )}
        {kontakt && (
          <Druck style={styles.entfernen} onPress={entfernen} disabled={arbeitet} accessibilityRole="button" testID="kontakt-entfernen">
            <Text style={[styles.zeileText, styles.gefahr]}>Kontakt entfernen</Text>
          </Druck>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingVertical: spacing.sm, paddingBottom: spacing.xl },
  fuss: { gap: spacing.xs },
  kopf: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  fotoReihe: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  fotoKnopf: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  fotoText: { ...typography.small, fontWeight: '600', color: colors.brand },
  gefahr: { color: colors.danger },
  feld: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  label: { ...typography.small, fontWeight: '600', color: colors.text2, marginBottom: 6 },
  eingabe: {
    minHeight: 48, borderRadius: radius.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: 10, color: colors.text, ...typography.body,
  },
  mehrzeilig: { minHeight: 76, textAlignVertical: 'top' },
  zeile: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: spacing.lg, gap: spacing.md },
  zeileText: { flex: 1, ...typography.body, color: colors.text },
  karte: { marginTop: spacing.md },
  entfernen: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, marginTop: spacing.sm },
}));
