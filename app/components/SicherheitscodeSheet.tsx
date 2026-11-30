/**
 * Einstellungen 16.11., Kasten 4.1–4.4 und 4.8 (E16-4): Spenden-PIN,
 * Sicherheits-/Entsperrcode und Passwort nach EINEM Schema.
 *
 * Henrik (Q12): „eine ganz klare Struktur, wo man seinen Spenden PIN angeben
 * muss, den PIN wiederholen muss“. (Q14): kein Dauerfeld „bisheriger eigener
 * Code“ mehr; „Code ändern“ fragt in Schritt 1 den bisherigen Code, in
 * Schritt 2 den neuen mit Wiederholung; wer die Spenden-PIN als Code nutzt,
 * kann sie gleich mit ändern. (Q21): „Passwort ändern“ genauso.
 *
 * Ablauf (gemeinsam/sicherheit.js → schritte()):
 *   uebersicht  Stand + Kopplung + Aktionen
 *   bisher      Schritt 1: bisheriger Code / bisheriges Passwort (+ 2FA-Code)
 *   passwort    Schritt 1 bei „vergessen“: Passwort (+ 2FA-Code)
 *   neu         Schritt 2: neu + Wiederholung, Regeln live abgehakt
 *   uebernehmen Entsperrcode als Spenden-PIN übernehmen (Kopplung umgekehrt)
 *   fertig      Bestätigung
 *
 * Gegenstück: openSicherheitscode() in web/public/sicherheit-web.js.
 */
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SheetRahmen } from './SheetRahmen';
import { Karte, Gruppentitel, Hinweis } from './EinstellungBausteine';
import { AktionsZeile, GeheimFeld, HauptKnopf, LeiserKnopf, Meldung, Pruefliste, SchrittKopf, StatusKarte } from './GeheimnisFelder';
import { colors, spacing } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import { AuthContext } from '../contexts/AuthContext';
import { useBildschirmzeit } from '../contexts/BildschirmzeitContext';
import * as A from '../lib/aktionen';
import { bzMeldung, entsperrcodeSetzen } from '../lib/bildschirmzeit';
import { passwortVollPruefen } from '../lib/supabaseAuth';
import { Sicherheit, faktorenLaden, passwortBestaetigen, spendencodeAusEntsperrcode } from '../lib/sicherheit';

export type GeheimnisArt = 'spendenpin' | 'entsperrcode' | 'passwort';

type Ansicht = 'laden' | 'uebersicht' | 'bisher' | 'passwort' | 'neu' | 'uebernehmen' | 'fertig';

/*
 * Was der Ablauf am Ende tut. Die Art des Geheimnisses allein reicht nicht:
 * „Entsperrcode ändern“ bei Kopplung ändert in Wahrheit die Spenden-PIN.
 */
type Ziel =
  | 'pin_setzen'
  | 'pin_aendern'
  | 'pin_vergessen'
  | 'code_setzen'
  | 'code_aendern'
  | 'code_vergessen'
  | 'code_koppeln'
  | 'passwort_aendern';

const ZIEL_ART: Record<Ziel, GeheimnisArt> = {
  pin_setzen: 'spendenpin',
  pin_aendern: 'spendenpin',
  pin_vergessen: 'spendenpin',
  code_setzen: 'entsperrcode',
  code_aendern: 'entsperrcode',
  code_vergessen: 'entsperrcode',
  code_koppeln: 'entsperrcode',
  passwort_aendern: 'passwort',
};

const TITEL: Record<GeheimnisArt, string> = {
  spendenpin: 'Spenden-PIN',
  entsperrcode: 'Sicherheits-/Entsperrcode',
  passwort: 'Passwort ändern',
};

interface Props {
  art: GeheimnisArt;
  onClose: () => void;
  onNotice?: (text: string) => void;
}

export const SicherheitscodeSheet = ({ art, onClose, onNotice }: Props) => {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const bz = useBildschirmzeit();

  const [ansicht, setAnsicht] = useState<Ansicht>('laden');
  const [ziel, setZiel] = useState<Ziel | null>(null);
  const [pin, setPin] = useState<{ gesetzt: boolean; gesperrt: boolean } | null>(null);
  const [hat2fa, setHat2fa] = useState(false);
  const [fehler, setFehler] = useState('');
  const [erfolg, setErfolg] = useState('');
  const [arbeitet, setArbeitet] = useState(false);

  const [bisher, setBisher] = useState('');
  const [passwort, setPasswort] = useState('');
  const [code2fa, setCode2fa] = useState('');
  const [neu, setNeu] = useState('');
  const [wdh, setWdh] = useState('');

  const eigenerCode = Boolean(bz.stand?.eigener_code);
  const kinder = bz.stand?.kinder?.length ?? 0;
  const kopplung = Sicherheit.kopplung({ pinGesetzt: Boolean(pin?.gesetzt), eigenerCode });

  const laden = useCallback(async () => {
    if (!supabase) return setFehler('Nicht angemeldet');
    setFehler('');
    try {
      const [st, faktoren] = await Promise.all([
        art === 'passwort' ? Promise.resolve(null) : A.spendenStatus(supabase),
        faktorenLaden(supabase).catch(() => []),
        bz.neuLaden(),
      ]);
      if (st) setPin({ gesetzt: st.gesetzt, gesperrt: st.gesperrt });
      setHat2fa(faktoren.some((f) => f.bestaetigt));
      if (art === 'passwort') {
        starten('passwort_aendern');
      } else {
        setAnsicht('uebersicht');
      }
    } catch (e: any) {
      setFehler(e?.message || 'Laden hat nicht geklappt');
      setAnsicht('uebersicht');
    }
  }, [supabase, art]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void laden();
  }, [laden]);

  const leeren = () => {
    setBisher('');
    setPasswort('');
    setCode2fa('');
    setNeu('');
    setWdh('');
    setFehler('');
  };

  /** Den Ablauf für ein Ziel beginnen — mit Schritt 1, wenn es einen gibt. */
  const starten = (z: Ziel) => {
    leeren();
    setErfolg('');
    setZiel(z);
    if (z === 'pin_aendern' || z === 'code_aendern' || z === 'code_koppeln' || z === 'passwort_aendern') return setAnsicht('bisher');
    if (z === 'pin_vergessen' || z === 'code_vergessen') return setAnsicht('passwort');
    setAnsicht('neu');
  };

  const schritte = ziel
    ? ziel === 'code_koppeln'
      ? ['bisher']
      : Sicherheit.schritte(!(ziel === 'pin_setzen' || ziel === 'code_setzen'), ziel.endsWith('vergessen'))
    : [];
  const schrittText = (welcher: string) => Sicherheit.schrittText(Math.max(0, schritte.indexOf(welcher)), schritte.length);

  const zielArt: GeheimnisArt = ziel ? ZIEL_ART[ziel] : art;
  const regeln = Sicherheit.ARTEN[zielArt];
  // Wer die Spenden-PIN als Entsperrcode nutzt, ändert eine PIN — deren Regel gilt.
  const neuFehler = Sicherheit.neuPruefe(zielArt, neu, wdh);

  // ------------------------------------------------------------------ Aktionen

  const weiterNachSchritt1 = () => {
    setFehler('');
    if (ansicht === 'bisher' && !bisher) return setFehler(`Bitte ${regeln.bisher} eingeben`);
    if (ansicht === 'passwort' && !passwort) return setFehler('Bitte dein Passwort eingeben');
    if (hat2fa && (ansicht === 'passwort' || ziel === 'passwort_aendern')) {
      const f = Sicherheit.totpPruefe(code2fa);
      if (f) return setFehler(f);
    }
    if (ziel === 'code_koppeln') return void abschliessen();
    setAnsicht('neu');
  };

  const fertig = (text: string) => {
    leeren();
    setErfolg(text);
    setAnsicht('fertig');
    void bz.neuLaden();
    if (supabase && art !== 'passwort') {
      void A.spendenStatus(supabase).then((st) => setPin({ gesetzt: st.gesetzt, gesperrt: st.gesperrt })).catch(() => undefined);
    }
  };

  /** Fehler aus dem Server: falscher bisheriger Code → zurück zu Schritt 1. */
  const zurueckZuSchritt1 = (text: string) => {
    setBisher('');
    setPasswort('');
    setCode2fa('');
    setFehler(text);
    setAnsicht(ziel?.endsWith('vergessen') ? 'passwort' : 'bisher');
  };

  const abschliessen = async () => {
    if (!supabase || !ziel) return;
    if (ziel !== 'code_koppeln') {
      const f = Sicherheit.neuPruefe(zielArt, neu, wdh);
      if (f) return setFehler(f);
    }
    setArbeitet(true);
    setFehler('');
    try {
      switch (ziel) {
        case 'pin_setzen':
          await A.spendencodeSetzen(supabase, neu, null);
          fertig(eigenerCode ? 'Spenden-PIN festgelegt.' : 'Spenden-PIN festgelegt. Sie entsperrt auch die Bildschirmzeit.');
          break;
        case 'pin_aendern':
          try {
            await A.spendencodeSetzen(supabase, neu, bisher);
          } catch (e: any) {
            if (e?.grund === 'bisher_falsch' || e?.grund === 'gesperrt') return zurueckZuSchritt1(e.message);
            throw e;
          }
          fertig(kopplung === 'gekoppelt' ? 'Spenden-PIN geändert — auch als Entsperrcode.' : 'Spenden-PIN geändert.');
          break;
        case 'pin_vergessen':
          if (!user?.email) throw new Error('Nicht angemeldet');
          try {
            await passwortBestaetigen(supabase, user.email, passwort, code2fa);
          } catch (e: any) {
            return zurueckZuSchritt1(e?.message || 'Das Passwort stimmt nicht');
          }
          await A.spendencodeSetzen(supabase, neu, null);
          fertig('Neue Spenden-PIN gespeichert.');
          break;
        case 'code_setzen':
        case 'code_aendern':
        case 'code_vergessen': {
          if (ziel === 'code_vergessen') {
            if (!user?.email) throw new Error('Nicht angemeldet');
            try {
              await passwortBestaetigen(supabase, user.email, passwort, code2fa);
            } catch (e: any) {
              return zurueckZuSchritt1(e?.message || 'Das Passwort stimmt nicht');
            }
          }
          const a = await entsperrcodeSetzen(supabase, neu, ziel === 'code_aendern' ? bisher : undefined);
          if (!a.ok) {
            if (a.grund === 'bisher_falsch' || a.grund === 'bisher_fehlt') return zurueckZuSchritt1(bzMeldung(a));
            throw new Error(bzMeldung(a));
          }
          fertig(ziel === 'code_setzen' ? 'Eigener Entsperrcode festgelegt. Die Spenden-PIN ist davon getrennt.' : 'Entsperrcode geändert.');
          break;
        }
        case 'code_koppeln': {
          // R2 Befund 7: PIN-Bestand und Code in einer Transaktion (Schema 146).
          const { data, error } = await supabase.rpc('entsperrcode_koppeln', { p_bisher: bisher });
          if (error) throw new Error(error.message);
          const a = (data || { ok: false }) as { ok: boolean; grund?: string; meldung?: string };
          if (!a.ok) {
            if (a.grund === 'bisher_falsch' || a.grund === 'bisher_fehlt') return zurueckZuSchritt1(bzMeldung(a));
            throw new Error(bzMeldung(a));
          }
          fertig('Gekoppelt: Deine Spenden-PIN ist jetzt auch dein Entsperrcode.');
          break;
        }
        case 'passwort_aendern': {
          if (!user?.email) throw new Error('Nicht angemeldet');
          if (neu === bisher) return setFehler('Das ist dein bisheriges Passwort.');
          const leck = await passwortVollPruefen(neu);
          if (leck) return setFehler(leck);
          try {
            await passwortBestaetigen(supabase, user.email, bisher, code2fa);
          } catch (e: any) {
            return zurueckZuSchritt1(e?.grund === 'passwort' ? 'Das bisherige Passwort stimmt nicht.' : e?.message);
          }
          const { error } = await supabase.auth.updateUser({ password: neu });
          if (error) throw new Error(Sicherheit.mfaFehler(error.message));
          // Richtlinie 8.4: alle anderen Sitzungen beenden, diese bleibt.
          await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
          fertig('Passwort geändert. Auf deinen anderen Geräten bist du jetzt abgemeldet.');
          break;
        }
      }
    } catch (e: any) {
      setFehler(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  const uebernehmen = async () => {
    if (!supabase) return;
    if (!bisher) return setFehler('Bitte deinen Entsperrcode eingeben');
    setArbeitet(true);
    setFehler('');
    try {
      await spendencodeAusEntsperrcode(supabase, bisher);
      fertig('Dein Entsperrcode ist jetzt auch deine Spenden-PIN. Beide sind gekoppelt.');
    } catch (e: any) {
      setBisher('');
      setFehler(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(false);
    }
  };

  // ------------------------------------------------------------------ Ansichten

  const kopplungsText = Sicherheit.KOPPLUNG_TEXT[kopplung];
  let inhalt: React.ReactNode = null;
  // Der Hauptknopf steht im festen Fuß — sonst liegt er bei offener Tastatur verdeckt.
  let haupt: React.ReactNode = null;

  if (ansicht === 'laden') inhalt = <ActivityIndicator style={{ margin: spacing.xl }} color={colors.brand} />;

  if (ansicht === 'uebersicht' && art === 'spendenpin') {
    inhalt = (
      <View>
        <Karte>
          <StatusKarte
            icon={pin?.gesetzt ? 'lock-closed' : 'lock-open-outline'}
            an={Boolean(pin?.gesetzt)}
            titel={pin?.gesetzt ? 'Spenden-PIN festgelegt' : 'Noch keine Spenden-PIN'}
            text="Gibt deine Zahlungsmethode bei jeder Spende frei. Nur du kennst sie."
          />
        </Karte>
        <Hinweis>{kopplungsText}</Hinweis>
        {kinder > 0 && kopplung === 'gekoppelt' && <Hinweis>{Sicherheit.KOPPLUNG_TEXT.eltern}</Hinweis>}
        <Gruppentitel>Aktionen</Gruppentitel>
        <Karte>
          {!pin?.gesetzt ? (
            <>
              <AktionsZeile
                icon="add-circle-outline"
                text="Spenden-PIN festlegen"
                hinweis={eigenerCode ? 'Neue PIN, getrennt von deinem Entsperrcode' : 'Wird auch dein Entsperrcode'}
                onPress={() => starten('pin_setzen')}
                letzte={!eigenerCode}
                kennung="pin-festlegen"
              />
              {eigenerCode && (
                <AktionsZeile
                  icon="link-outline"
                  text="Entsperrcode als Spenden-PIN verwenden"
                  hinweis="Ein Code für beides — danach gekoppelt"
                  onPress={() => {
                    leeren();
                    setAnsicht('uebernehmen');
                  }}
                  letzte
                  kennung="pin-uebernehmen"
                />
              )}
            </>
          ) : (
            <>
              <AktionsZeile icon="create-outline" text="Spenden-PIN ändern" hinweis="Erst die bisherige, dann die neue PIN" onPress={() => starten('pin_aendern')} kennung="pin-aendern" />
              <AktionsZeile icon="help-circle-outline" text="PIN vergessen?" hinweis="Mit deinem Passwort eine neue festlegen" onPress={() => starten('pin_vergessen')} letzte kennung="pin-vergessen" />
            </>
          )}
        </Karte>
      </View>
    );
  }

  if (ansicht === 'uebersicht' && art === 'entsperrcode') {
    inhalt = (
      <View>
        <Karte>
          <StatusKarte
            icon={kopplung === 'keiner' ? 'lock-open-outline' : kopplung === 'gekoppelt' ? 'link' : 'lock-closed'}
            an={kopplung !== 'keiner'}
            titel={kopplung === 'gekoppelt' ? 'Gekoppelt mit der Spenden-PIN' : kopplung === 'eigen' ? 'Eigener Entsperrcode' : 'Noch kein Code'}
            text="Entsperrt die Bildschirmzeit, wenn ein Limit erreicht ist."
          />
        </Karte>
        <Hinweis>{kopplungsText}</Hinweis>
        {kinder > 0 && kopplung !== 'keiner' && <Hinweis>{Sicherheit.KOPPLUNG_TEXT.eltern}</Hinweis>}
        <Gruppentitel>Aktionen</Gruppentitel>
        <Karte>
          {kopplung === 'keiner' && (
            <>
              <AktionsZeile icon="add-circle-outline" text="Spenden-PIN festlegen und als Code nutzen" hinweis="Ein Code für Spenden und Bildschirmzeit" onPress={() => starten('pin_setzen')} kennung="code-pin-festlegen" />
              <AktionsZeile icon="key-outline" text="Eigenen Entsperrcode festlegen" hinweis="Getrennt von der Spenden-PIN" onPress={() => starten('code_setzen')} letzte kennung="code-festlegen" />
            </>
          )}
          {kopplung === 'gekoppelt' && (
            <>
              <AktionsZeile icon="create-outline" text="Code ändern — Spenden-PIN mit ändern" hinweis="Bleibt gekoppelt: ein neuer Code für beides" onPress={() => starten('pin_aendern')} kennung="code-pin-aendern" />
              <AktionsZeile icon="git-branch-outline" text="Eigenen Entsperrcode festlegen" hinweis="Löst die Kopplung; die Spenden-PIN bleibt" onPress={() => starten('code_setzen')} kennung="code-festlegen" />
              <AktionsZeile icon="help-circle-outline" text="Code vergessen?" hinweis="Mit deinem Passwort eine neue Spenden-PIN festlegen" onPress={() => starten('pin_vergessen')} letzte kennung="code-vergessen" />
            </>
          )}
          {kopplung === 'eigen' && (
            <>
              <AktionsZeile icon="create-outline" text="Code ändern" hinweis="Erst der bisherige, dann der neue Code" onPress={() => starten('code_aendern')} kennung="code-aendern" />
              <AktionsZeile icon="help-circle-outline" text="Code vergessen?" hinweis="Mit deinem Passwort einen neuen festlegen" onPress={() => starten('code_vergessen')} kennung="code-vergessen" />
              {pin?.gesetzt ? (
                <AktionsZeile icon="link-outline" text="Mit der Spenden-PIN koppeln" hinweis="Dein eigener Code wird gelöscht; die Spenden-PIN entsperrt" onPress={() => starten('code_koppeln')} letzte kennung="code-koppeln" />
              ) : (
                <AktionsZeile
                  icon="link-outline"
                  text="Als Spenden-PIN verwenden"
                  hinweis="Dein Code wird auch deine Spenden-PIN"
                  onPress={() => {
                    leeren();
                    setAnsicht('uebernehmen');
                  }}
                  letzte
                  kennung="code-uebernehmen"
                />
              )}
            </>
          )}
        </Karte>
      </View>
    );
  }

  if (ansicht === 'bisher' || ansicht === 'passwort') {
    const vergessen = ansicht === 'passwort';
    const istPasswort = zielArt === 'passwort';
    const titel = vergessen
      ? 'Bestätige dein Passwort'
      : ziel === 'code_koppeln'
        ? 'Bisherigen Entsperrcode bestätigen'
        : `${regeln.bisher} eingeben`;
    const text = vergessen
      ? `Dann legst du ${zielArt === 'spendenpin' ? 'eine neue Spenden-PIN' : 'einen neuen Entsperrcode'} fest.`
      : ziel === 'code_koppeln'
        ? 'Danach entsperrt deine Spenden-PIN die Bildschirmzeit.'
        : istPasswort
          ? 'Zur Sicherheit erst dein jetziges Passwort.'
          : 'Zur Sicherheit erst der bisherige Code.';
    haupt = <HauptKnopf text={ziel === 'code_koppeln' ? 'Koppeln' : 'Weiter'} onPress={weiterNachSchritt1} arbeitet={arbeitet} kennung="geheim-weiter" />;
    inhalt = (
      <View>
        <SchrittKopf schritt={schrittText(ansicht)} titel={titel} text={text} />
        {vergessen ? (
          <GeheimFeld label="Passwort" wert={passwort} setzen={setPasswort} kennung="geheim-passwort" inhalt="password" autoFokus onFertig={weiterNachSchritt1} />
        ) : (
          <GeheimFeld
            label={ziel === 'code_koppeln' ? 'Bisheriger Entsperrcode' : regeln.bisher}
            wert={bisher}
            setzen={setBisher}
            laenge={regeln.laenge}
            kennung="geheim-bisher"
            inhalt={zielArt === 'passwort' ? 'password' : undefined}
            autoFokus
            onFertig={weiterNachSchritt1}
          />
        )}
        {hat2fa && (vergessen || istPasswort) && (
          <GeheimFeld label="Code aus deiner Authenticator-App" wert={code2fa} setzen={setCode2fa} kennung="geheim-2fa" ziffern laenge={6} offen />
        )}
        <Meldung fehler={fehler} />
        {!vergessen && ziel !== 'passwort_aendern' && (
          <LeiserKnopf
            text={zielArt === 'spendenpin' ? 'PIN vergessen?' : 'Code vergessen?'}
            onPress={() => starten(zielArt === 'spendenpin' ? 'pin_vergessen' : 'code_vergessen')}
            kennung="geheim-vergessen"
          />
        )}
        {art !== 'passwort' && <LeiserKnopf text="Zurück" onPress={() => { leeren(); setAnsicht('uebersicht'); }} kennung="geheim-zurueck" />}
      </View>
    );
  }

  if (ansicht === 'neu') {
    const titel =
      ziel === 'pin_setzen' ? 'Spenden-PIN festlegen' : ziel === 'code_setzen' ? 'Eigenen Entsperrcode festlegen' : `${regeln.neu} festlegen`;
    const regelOk = Boolean(neu) && !regeln.pruefe(neu);
    haupt = <HauptKnopf text="Speichern" onPress={abschliessen} arbeitet={arbeitet} aus={Boolean(neuFehler)} kennung="geheim-speichern" />;
    inhalt = (
      <View>
        <SchrittKopf
          schritt={schrittText('neu')}
          titel={titel}
          text={
            ziel === 'pin_setzen' && !eigenerCode
              ? 'Deine Spenden-PIN entsperrt auch die Bildschirmzeit — du kannst später einen eigenen Code wählen.'
              : 'Zweimal eingeben, damit sich kein Tippfehler einschleicht.'
          }
        />
        <GeheimFeld label={regeln.neu} wert={neu} setzen={(t) => { setNeu(t); setFehler(''); }} laenge={regeln.laenge} kennung="geheim-neu" inhalt={zielArt === 'passwort' ? 'newPassword' : undefined} autoFokus />
        <GeheimFeld label={regeln.wdh} wert={wdh} setzen={(t) => { setWdh(t); setFehler(''); }} laenge={regeln.laenge} kennung="geheim-wdh" inhalt={zielArt === 'passwort' ? 'newPassword' : undefined} onFertig={abschliessen} />
        <Pruefliste
          punkte={[
            { text: regeln.regel, ok: regelOk },
            { text: 'Beide Eingaben stimmen überein', ok: Boolean(neu) && regeln.gleich(neu, wdh) },
          ]}
        />
        <Meldung fehler={fehler} />
        <LeiserKnopf
          text="Zurück"
          onPress={() => {
            setNeu('');
            setWdh('');
            setFehler('');
            setAnsicht(schritte.length > 1 ? (ziel?.endsWith('vergessen') ? 'passwort' : 'bisher') : art === 'passwort' ? 'bisher' : 'uebersicht');
          }}
          kennung="geheim-zurueck"
        />
      </View>
    );
  }

  if (ansicht === 'uebernehmen') {
    haupt = <HauptKnopf text="Übernehmen" onPress={uebernehmen} arbeitet={arbeitet} kennung="geheim-uebernehmen-ok" />;
    inhalt = (
      <View>
        <SchrittKopf
          titel="Entsperrcode als Spenden-PIN"
          text="Gib deinen Entsperrcode ein. Er wird deine Spenden-PIN, und beide sind danach gekoppelt. Er braucht 6 bis 16 Buchstaben oder Ziffern."
        />
        <GeheimFeld label="Dein Entsperrcode" wert={bisher} setzen={setBisher} laenge={64} kennung="geheim-uebernehmen" autoFokus onFertig={uebernehmen} />
        <Meldung fehler={fehler} />
        <LeiserKnopf text="Zurück" onPress={() => { leeren(); setAnsicht('uebersicht'); }} kennung="geheim-zurueck" />
      </View>
    );
  }

  if (ansicht === 'fertig') {
    haupt = <HauptKnopf
          text={art === 'passwort' ? 'Fertig' : 'Zur Übersicht'}
          onPress={() => {
            if (art === 'passwort') {
              onNotice?.(erfolg);
              return onClose();
            }
            setErfolg('');
            setZiel(null);
            setAnsicht('uebersicht');
          }}
          kennung="geheim-fertig"
        />;
    inhalt = (
      <View>
        <Karte>
          <StatusKarte icon="checkmark" an titel="Gespeichert" text={erfolg} />
        </Karte>
      </View>
    );
  }

  return (
    <SheetRahmen visible title={TITEL[art]} onClose={onClose} hoch fuss={haupt}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xl }} testID={`geheim-${art}`}>
        {inhalt}
        {ansicht === 'uebersicht' && <Meldung fehler={fehler} />}
      </ScrollView>
    </SheetRahmen>
  );
};
