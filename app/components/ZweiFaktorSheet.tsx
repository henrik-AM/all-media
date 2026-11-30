/**
 * Einstellungen 16.11., Kasten 4.5 und 4.8 (E16-4): Zwei-Faktor-Anmeldung.
 *
 * Henrik (Q22): „Die Seite ‚zwei Faktor Anmeldung‘ ist noch nicht
 * verfügbar/gebaut, behebe das.“ Bis hierher stand an der Stelle „Noch nicht
 * verfügbar“. Jetzt: einrichten (Schlüssel + erster Code), bei jeder
 * Anmeldung abgefragt (AuthContext → ZweiFaktorSperre), in der Datenbank
 * durchgesetzt (Schema 141), ausschalten nur mit gültigem Code.
 *
 * Wiederherstellung (4.8): Supabase kennt keine Ersatzcodes. Der Weg ist eine
 * zweite Authenticator-App (Tablet, Passwortmanager mit Sicherung) — bis zu
 * zehn sind möglich, jede gilt allein.
 *
 * Nur TOTP: SMS kostet Geld und ist bei Supabase ausgeschaltet.
 * Gegenstück: openZweiFaktor() in web/public/sicherheit-web.js.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import * as Clipboard from 'expo-clipboard';
import { SheetRahmen } from './SheetRahmen';
import { QrCode } from './QrCode';
import { Karte, Gruppentitel, Hinweis } from './EinstellungBausteine';
import { AktionsZeile, GeheimFeld, HauptKnopf, LeiserKnopf, Meldung, SchrittKopf, StatusKarte } from './GeheimnisFelder';
import { colors, spacing, themenStyles, typography } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import {
  Einrichtung,
  Faktor,
  Sicherheit,
  einrichtungBestaetigen,
  einrichtungStarten,
  faktorEntfernen,
  faktorenLaden,
  unbestaetigteAufraeumen,
  zweiFaktorAus,
} from '../lib/sicherheit';

type Ansicht = 'laden' | 'uebersicht' | 'verbinden' | 'bestaetigen' | 'aus' | 'fertig';

export const ZweiFaktorSheet = ({ onClose }: { onClose: () => void }) => {
  const { supabase } = useSupabase();
  const [ansicht, setAnsicht] = useState<Ansicht>('laden');
  const [faktoren, setFaktoren] = useState<Faktor[]>([]);
  const [einrichtung, setEinrichtung] = useState<Einrichtung | null>(null);
  const [entfernen, setEntfernen] = useState<Faktor | 'alle' | null>(null);
  const [code, setCode] = useState('');
  const [fehler, setFehler] = useState('');
  const [erfolg, setErfolg] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const [kopiert, setKopiert] = useState(false);

  const aktiv = faktoren.filter((f) => f.bestaetigt);

  const laden = useCallback(async () => {
    if (!supabase) return;
    setFehler('');
    try {
      const alle = await faktorenLaden(supabase);
      // Abgebrochene Einrichtungen (unbestätigt) blockieren sonst den Namen.
      await unbestaetigteAufraeumen(supabase, alle);
      setFaktoren(alle.filter((f) => f.bestaetigt));
    } catch (e: any) {
      setFehler(e?.message || 'Laden hat nicht geklappt');
    }
    setAnsicht('uebersicht');
  }, [supabase]);

  useEffect(() => {
    void laden();
  }, [laden]);

  const schliessen = () => {
    // Eine halb eingerichtete App bleibt nicht liegen.
    if (supabase && einrichtung && ansicht !== 'fertig') {
      void supabase.auth.mfa.unenroll({ factorId: einrichtung.factorId }).catch(() => undefined);
    }
    onClose();
  };

  const starten = async () => {
    if (!supabase) return;
    setArbeitet(true);
    setFehler('');
    try {
      const e = await einrichtungStarten(supabase, aktiv.length ? 'Ersatz-App' : 'Authenticator-App');
      setEinrichtung(e);
      setKopiert(false);
      setCode('');
      setAnsicht('verbinden');
    } catch (e: any) {
      setFehler(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  const bestaetigen = async () => {
    if (!supabase || !einrichtung) return;
    setArbeitet(true);
    setFehler('');
    try {
      await einrichtungBestaetigen(supabase, einrichtung.factorId, code);
      setEinrichtung(null);
      setCode('');
      setErfolg(
        aktiv.length
          ? 'Ersatz-App verbunden. Jede deiner Apps erzeugt jetzt gültige Codes.'
          : 'Zwei-Faktor-Anmeldung ist an. Ab jetzt fragt jede neue Anmeldung nach dem Code.'
      );
      setFaktoren(await faktorenLaden(supabase).then((l) => l.filter((f) => f.bestaetigt)));
      setAnsicht('fertig');
    } catch (e: any) {
      setCode('');
      setFehler(e?.message || 'Der Code stimmt nicht');
    } finally {
      setArbeitet(false);
    }
  };

  const ausschalten = async () => {
    if (!supabase || !entfernen) return;
    setArbeitet(true);
    setFehler('');
    try {
      if (entfernen === 'alle' || aktiv.length <= 1) {
        await zweiFaktorAus(supabase, code);
        setErfolg('Zwei-Faktor-Anmeldung ist aus. Dein Konto ist jetzt nur durch dein Passwort geschützt.');
      } else {
        await faktorEntfernen(supabase, entfernen.id, code);
        setErfolg(`„${entfernen.name}“ entfernt.`);
      }
      setCode('');
      setEntfernen(null);
      setFaktoren(await faktorenLaden(supabase).then((l) => l.filter((f) => f.bestaetigt)));
      setAnsicht('fertig');
    } catch (e: any) {
      setCode('');
      setFehler(e?.message || 'Der Code stimmt nicht');
    } finally {
      setArbeitet(false);
    }
  };

  let inhalt: React.ReactNode = null;
  // Der Hauptknopf steht im festen Fuß — sonst liegt er bei offener Tastatur verdeckt.
  let haupt: React.ReactNode = null;

  if (ansicht === 'laden') inhalt = <ActivityIndicator style={{ margin: spacing.xl }} color={colors.brand} />;

  if (ansicht === 'uebersicht') {
    inhalt = (
      <View>
        <Karte>
          <StatusKarte
            icon={aktiv.length ? 'shield-checkmark' : 'shield-outline'}
            an={aktiv.length > 0}
            titel={aktiv.length ? 'Zwei-Faktor-Anmeldung ist an' : 'Zwei-Faktor-Anmeldung ist aus'}
            text={
              aktiv.length
                ? `Jede neue Anmeldung braucht den Code aus ${aktiv.length === 1 ? 'deiner Authenticator-App' : `einer deiner ${aktiv.length} Apps`}.`
                : 'Schütze dein Konto zusätzlich mit einem Code aus einer Authenticator-App.'
            }
          />
        </Karte>
        <Hinweis>{Sicherheit.INFO.zweiFaktor}</Hinweis>
        {aktiv.length > 0 && (
          <>
            <Gruppentitel>Verbundene Apps</Gruppentitel>
            <Karte>
              {aktiv.map((f, i) => (
                <AktionsZeile
                  key={f.id}
                  icon="phone-portrait-outline"
                  text={f.name.replace(/ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, '')}
                  hinweis={`verbunden ${Sicherheit.zeitText(f.seit).replace('gerade aktiv', 'gerade eben')} · antippen zum Entfernen`}
                  onPress={() => {
                    setEntfernen(f);
                    setCode('');
                    setFehler('');
                    setAnsicht('aus');
                  }}
                  letzte={i === aktiv.length - 1}
                  kennung={`zf-app-${i}`}
                />
              ))}
            </Karte>
          </>
        )}
        <Gruppentitel>{aktiv.length ? 'Verwalten' : 'Einrichten'}</Gruppentitel>
        <Karte>
          <AktionsZeile
            icon="add-circle-outline"
            text={aktiv.length ? 'Ersatz-App hinzufügen' : 'Zwei-Faktor einrichten'}
            hinweis={aktiv.length ? 'Für den Fall, dass dein Handy verloren geht' : 'Dauert etwa eine Minute'}
            onPress={starten}
            letzte={!aktiv.length}
            kennung="zf-einrichten"
          />
          {aktiv.length > 0 && (
            <AktionsZeile
              icon="close-circle-outline"
              text="Zwei-Faktor ausschalten"
              hinweis="Nur mit einem gültigen Code"
              gefahr
              onPress={() => {
                setEntfernen('alle');
                setCode('');
                setFehler('');
                setAnsicht('aus');
              }}
              letzte
              kennung="zf-aus"
            />
          )}
        </Karte>
        {aktiv.length === 1 && (
          <Hinweis>
            Tipp: Verbinde eine Ersatz-App (z. B. auf einem Tablet oder in einem Passwortmanager mit Sicherung). Ohne sie und ohne dein
            Handy kommst du nur noch über die Kontakt-E-Mail aus dem Impressum an dein Konto.
          </Hinweis>
        )}
        <Meldung fehler={fehler} />
      </View>
    );
  }

  if (ansicht === 'verbinden' && einrichtung) {
    haupt = <HauptKnopf text="Weiter" onPress={() => setAnsicht('bestaetigen')} kennung="zf-weiter" />;
    inhalt = (
      <View>
        <SchrittKopf
          schritt="Schritt 1 von 2"
          titel="Authenticator-App verbinden"
          text="Scanne den Code mit deiner Authenticator-App. Auf diesem Handy: „In App öffnen“ oder den Schlüssel kopieren und dort einfügen."
        />
        <View style={styles.qr}>
          <QrCode text={einrichtung.uri} groesse={190} />
        </View>
        <Karte>
          <AktionsZeile
            icon="open-outline"
            text="In Authenticator-App öffnen"
            onPress={() => void Linking.openURL(einrichtung.uri).catch(() => setFehler('Keine Authenticator-App gefunden. Kopiere den Schlüssel.'))}
            kennung="zf-oeffnen"
          />
          <AktionsZeile
            icon="copy-outline"
            text={kopiert ? 'Schlüssel kopiert' : 'Schlüssel kopieren'}
            hinweis={Sicherheit.schluesselGruppen(einrichtung.geheim)}
            onPress={() => {
              void Clipboard.setStringAsync(einrichtung.geheim);
              setKopiert(true);
            }}
            letzte
            kennung="zf-kopieren"
          />
        </Karte>
        <Text style={styles.schluessel} selectable testID="zf-schluessel">
          {Sicherheit.schluesselGruppen(einrichtung.geheim)}
        </Text>
        <LeiserKnopf text="Abbrechen" onPress={() => { if (supabase) void supabase.auth.mfa.unenroll({ factorId: einrichtung.factorId }).catch(() => undefined); setEinrichtung(null); setAnsicht('uebersicht'); }} kennung="zf-abbrechen" />
      </View>
    );
  }

  if (ansicht === 'bestaetigen') {
    haupt = <HauptKnopf text="Bestätigen und einschalten" onPress={bestaetigen} arbeitet={arbeitet} aus={Boolean(Sicherheit.totpPruefe(code))} kennung="zf-bestaetigen" />;
    inhalt = (
      <View>
        <SchrittKopf schritt="Schritt 2 von 2" titel="Code eingeben" text="Gib den 6-stelligen Code ein, den deine Authenticator-App jetzt zeigt." />
        <GeheimFeld label="Code" wert={code} setzen={(t) => setCode(Sicherheit.totpNormal(t))} kennung="zf-code" ziffern laenge={6} offen autoFokus onFertig={bestaetigen} />
        <Meldung fehler={fehler} />
        <LeiserKnopf text="Zurück" onPress={() => { setFehler(''); setAnsicht('verbinden'); }} kennung="zf-zurueck" />
      </View>
    );
  }

  if (ansicht === 'aus' && entfernen) {
    const alle = entfernen === 'alle' || aktiv.length <= 1;
    haupt = <HauptKnopf text={alle ? 'Ausschalten' : 'Entfernen'} onPress={ausschalten} arbeitet={arbeitet} aus={Boolean(Sicherheit.totpPruefe(code))} kennung="zf-aus-ok" />;
    inhalt = (
      <View>
        <SchrittKopf
          titel={alle ? 'Zwei-Faktor ausschalten' : 'App entfernen'}
          text={
            alle
              ? 'Bestätige mit dem aktuellen Code aus deiner Authenticator-App. Danach reicht zum Anmelden wieder dein Passwort.'
              : 'Bestätige mit dem aktuellen Code aus einer deiner Authenticator-Apps.'
          }
        />
        <GeheimFeld label="Code" wert={code} setzen={(t) => setCode(Sicherheit.totpNormal(t))} kennung="zf-aus-code" ziffern laenge={6} offen autoFokus onFertig={ausschalten} />
        <Meldung fehler={fehler} />
        <LeiserKnopf text="Zurück" onPress={() => { setEntfernen(null); setFehler(''); setAnsicht('uebersicht'); }} kennung="zf-zurueck" />
      </View>
    );
  }

  if (ansicht === 'fertig') {
    haupt = <HauptKnopf text="Zur Übersicht" onPress={() => { setErfolg(''); setAnsicht('uebersicht'); }} kennung="zf-fertig" />;
    inhalt = (
      <View>
        <Karte>
          <StatusKarte icon="checkmark" an titel="Erledigt" text={erfolg} />
        </Karte>
      </View>
    );
  }

  return (
    <SheetRahmen visible title="Zwei-Faktor-Anmeldung" onClose={schliessen} hoch fuss={haupt}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xl }} testID="zwei-faktor">
        {inhalt}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  qr: { alignItems: 'center', paddingVertical: spacing.md },
  schluessel: {
    ...typography.small,
    color: colors.text2,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
}));
