/*
 * Die Schalter eines Chats für Kontaktinfo, Chat-Info und Gruppeninfo
 * (Messenger-Feedback Dezember 2026, Kasten 4). Eine Stelle für alle, damit
 * dieselbe Zeile überall dasselbe tut. Jeder Schalter springt erst um, wenn
 * die Datenbank (Fotos: das Gerät) ihn angenommen hat.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, View } from 'react-native';
import { useDaten } from '../contexts/DatenContext';
import { useProfil } from '../contexts/ProfilContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { colors, spacing } from '../constants/design';
import * as Aktion from '../lib/aktionen';
import { oeffnen } from '../lib/chatschloss';
import { fotosSchalten, useFotosAn } from '../lib/fotosSichern';
import type { Chat } from '../types';
import type { StummDauer } from '../../gemeinsam/chateinstellungen';
import { ChatEntsperren } from './ChatEntsperren';
import { AuswahlZeile, Hinweis, Karte } from './EinstellungBausteine';
import { HauptKnopf, LeiserKnopf, Meldung, SchrittKopf } from './GeheimnisFelder';
import { SheetRahmen } from './SheetRahmen';
import { SicherheitscodeSheet } from './SicherheitscodeSheet';

const Regeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');

type Blatt = 'stumm' | 'fotos' | 'datenschutz' | 'sperre' | 'code-fehlt' | 'code-setzen' | 'leeren';
const TITEL: Record<Exclude<Blatt, 'code-setzen'>, string> = {
  stumm: 'Benachrichtigungen', fotos: 'In Fotos speichern', datenschutz: 'Erweiterter Chat-Datenschutz',
  sperre: 'Chat sperren', 'code-fehlt': 'Chat sperren', leeren: 'Chat leeren',
};
const AN_AUS = [{ key: 'an', label: 'An' }, { key: 'aus', label: 'Aus' }];

export const HAT_GALERIE = Platform.OS !== 'web';

export function useChatEinstellungen(anfang: Chat | undefined, onNotice: (text: string) => void) {
  const daten = useDaten();
  const { supabase } = useSupabase();
  const { chatLeeren } = useProfil();
  // Der übergebene Chat ist der Stand beim Öffnen; es gilt die laufende Liste.
  const chat = anfang && ([...daten.chats, ...daten.archivierteChats, ...daten.communityChats].find((c) => c.id === anfang.id) ?? anfang);
  const id = chat?.id ?? '';
  const [blatt, setBlatt] = useState<Blatt | null>(null);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState('');
  const [umfang, setUmfang] = useState<number | null>(null);
  const fotosAn = useFotosAn(id);
  const gesperrt = Boolean(chat?.gesperrt);

  const zu = () => { setBlatt(null); setFehler(''); };
  const auf = (was: Blatt) => {
    if (!chat) return onNotice('Noch kein Chat mit dieser Person');
    setFehler('');
    setBlatt(was);
    if (was === 'leeren' && supabase) {
      setUmfang(null);
      Aktion.chatSpeicher(supabase, id, Date.now()).then((s) => setUmfang(s.nachrichten), () => setFehler('Der Umfang ließ sich nicht laden.'));
    }
  };

  /** Ausführen, Blatt zu, melden. Bei Fehlern bleibt das Blatt offen und sagt warum. */
  const tun = async (arbeit: () => Promise<Partial<Chat> | void>, danach: string) => {
    if (arbeitet) return;
    setArbeitet(true);
    setFehler('');
    try {
      const neu = await arbeit();
      if (neu) daten.chatAendern(id, neu);
      zu();
      onNotice(danach);
    } catch (e: any) {
      const text = e?.message && !/fetch|network/i.test(e.message) ? e.message : 'Das ließ sich nicht speichern. Versuch es noch einmal.';
      if (blatt) setFehler(text); else onNotice(text);
    } finally {
      setArbeitet(false);
    }
  };

  const sperreTippen = async () => {
    if (!chat) return onNotice('Noch kein Chat mit dieser Person');
    if (gesperrt) return auf('sperre');
    if (!supabase || arbeitet) return;
    setArbeitet(true);
    try {
      // Ohne Code gäbe es im Browser keinen Weg zurück in den Chat.
      const a = await Aktion.chatCodePruefen(supabase);
      auf(a.grund === 'kein_code' ? 'code-fehlt' : 'sperre');
    } catch {
      onNotice('Keine Verbindung. Versuch es gleich noch einmal.');
    } finally {
      setArbeitet(false);
    }
  };

  const favoritUmlegen = () => {
    if (!chat) return onNotice('Noch kein Chat mit dieser Person. Schreib zuerst eine Nachricht.');
    const neu = !chat.favorit;
    void tun(async () => {
      if (!supabase || !daten.ichId) throw new Error('Dafür musst du angemeldet sein');
      await Aktion.chatEinstellung(supabase, daten.ichId, id, 'favorit', neu);
      return { favorit: neu };
    }, neu ? `${chat.name} ist jetzt ein Favorit` : 'Aus den Favoriten entfernt');
  };

  const wahl = (zeilen: { key: string; label: string }[], gewaehlt: string | null, waehlen: (key: string) => void) => (
    <Karte>
      {zeilen.map((z, i) => (
        <AuswahlZeile key={z.key} label={z.label} gewaehlt={gewaehlt === z.key} onPress={() => waehlen(z.key)} letzte={i === zeilen.length - 1} testID={`chatwahl-${z.key}`} />
      ))}
    </Karte>
  );

  const inhalt = () => {
    if (!chat || !supabase) return null;
    if (blatt === 'stumm') {
      const bis = Date.parse(chat.stummBis ?? '');
      return (<>
        {wahl(Regeln.STUMM_WAHL.map((w) => ({ key: w.dauer, label: w.label })), !chat.muted ? 'aus' : Number.isFinite(bis) ? null : 'immer', (key) => void tun(async () => {
          const r = await Aktion.stummSetzen(supabase, 'chat', id, key as StummDauer);
          return { muted: r.stumm, stummBis: r.bis ?? undefined };
        }, key === 'aus' ? 'Benachrichtigungen an' : 'Chat stummgeschaltet'))}
        <Hinweis>{chat.muted ? `Stummgeschaltet: ${Regeln.stummText(true, chat.stummBis)}. ` : ''}Wie lange soll dieser Chat stumm sein? Nachrichten kommen weiter an, nur ohne Hinweis.</Hinweis>
      </>);
    }
    if (blatt === 'fotos') return (<>
      {wahl(AN_AUS, fotosAn ? 'an' : 'aus', (key) => void tun(() => fotosSchalten(id, key === 'an'), key === 'an' ? 'Neue Fotos landen in deiner Galerie' : 'Fotos bleiben nur im Chat'))}
      <Hinweis>
        {chat.datenschutz ? 'Der erweiterte Chat-Datenschutz ist an, deshalb wird gerade nichts gespeichert. ' : gesperrt ? 'Der Chat ist gesperrt, deshalb wird gerade nichts gespeichert. ' : ''}
        Speichert Fotos, die du ab jetzt in diesem Chat bekommst, auf diesem Gerät, solange All Media offen ist. Selbstlöschende Fotos bleiben im Chat.
      </Hinweis>
    </>);
    if (blatt === 'datenschutz') return (<>
      {wahl(AN_AUS, chat.datenschutz ? 'an' : 'aus', (key) => {
        if ((key === 'an') === Boolean(chat.datenschutz)) return zu();
        void tun(async () => ({ datenschutz: await Aktion.chatDatenschutzSetzen(supabase, id, key === 'an') }),
          `Erweiterter Chat-Datenschutz ${key === 'an' ? 'eingeschaltet' : 'ausgeschaltet'}`);
      })}
      <Hinweis>{Regeln.DATENSCHUTZ_INFO}</Hinweis>
    </>);
    if (blatt === 'code-fehlt') return (<>
      <SchrittKopf titel="Erst einen Entsperrcode festlegen" text="Im Browser öffnest du gesperrte Chats mit deinem Entsperrcode. Ohne ihn kämst du dort nicht mehr hinein." />
      <HauptKnopf text="Entsperrcode festlegen" onPress={() => setBlatt('code-setzen')} kennung="chatsperre-code-setzen" />
    </>);
    if (blatt === 'sperre') return (
      <ChatEntsperren
        titel={gesperrt ? 'Chatsperre aufheben' : 'Chat sperren'}
        text={gesperrt ? 'Bestätige, dass du es bist. Danach ist der Chat wieder ohne Entsperren lesbar.' : 'Bestätige, dass du es bist. Danach öffnet sich der Chat nur noch mit Face ID, Gerätecode oder im Browser mit deinem Entsperrcode.'}
        grund={gesperrt ? 'Chatsperre aufheben' : 'Chat sperren'}
        knopf={gesperrt ? 'Sperre aufheben' : 'Chat sperren'}
        onOffen={() => void tun(async () => {
          if (!daten.ichId) throw new Error('Dafür musst du angemeldet sein');
          // Wer gerade bestätigt hat, soll nicht sofort vor der eigenen Tür stehen.
          if (!gesperrt) oeffnen(id);
          await Aktion.chatEinstellung(supabase, daten.ichId, id, 'sperren', !gesperrt);
          return { gesperrt: !gesperrt };
        }, gesperrt ? 'Chatsperre aufgehoben' : 'Chat gesperrt')}
      />
    );
    return (<>
      <SchrittKopf titel="Chat leeren?" text={`${umfang === null ? 'Alle' : umfang.toLocaleString('de-DE')} ${umfang === 1 ? 'Nachricht verschwindet' : 'Nachrichten verschwinden'} samt Medien nur bei dir. Bei allen anderen im Chat bleibt alles stehen. Das lässt sich nicht rückgängig machen.`} />
      {umfang === null && !fehler && <ActivityIndicator color={colors.brand} />}
      <HauptKnopf text="Chat leeren" onPress={() => void tun(() => chatLeeren(id), 'Chat geleert')} arbeitet={arbeitet} aus={umfang === null && !fehler} kennung="chat-leeren-ja" />
      <LeiserKnopf text="Abbrechen" onPress={zu} kennung="chat-leeren-nein" />
    </>);
  };

  // Ein Blatt nach dem anderen: iOS zeigt kein zweites Fenster über einem offenen.
  const blaetter = blatt === 'code-setzen'
    ? <SicherheitscodeSheet art="entsperrcode" onNotice={onNotice} onClose={zu} />
    : blatt && (
      <SheetRahmen visible title={TITEL[blatt]} onClose={zu} begrenzt>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: spacing.xl }}>
          {inhalt()}
          {blatt !== 'leeren' && arbeitet && <ActivityIndicator color={colors.brand} />}
          <View accessibilityLiveRegion="polite"><Meldung fehler={fehler} /></View>
        </ScrollView>
      </SheetRahmen>
    );

  return {
    chat, auf, sperreTippen, favoritUmlegen, blaetter, gesperrt,
    favorit: Boolean(chat?.favorit),
    stummText: Regeln.stummText(chat?.muted, chat?.stummBis) === 'Aus' ? 'An' : `Stumm · ${Regeln.stummText(chat?.muted, chat?.stummBis)}`,
    fotosText: fotosAn ? 'An' : 'Aus',
    datenschutzText: chat?.datenschutz ? 'An' : 'Aus',
  };
}
