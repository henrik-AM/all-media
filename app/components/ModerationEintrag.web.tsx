import React, { useContext, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SheetRahmen } from './SheetRahmen';
import { Druck } from './Druck';
import { Text } from './AppText';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { binModerator } from '../lib/aktionen';
import { webApi } from '../lib/webApi';
import { SUPABASE_CONFIG } from '../constants/supabase';
import { colors, spacing, themenStyles, useFarbthema } from '../constants/design';
import * as Meldung from '../../gemeinsam/meldung';
import { belegPruefen, dateiOeffnen, dokumentAuspacken } from '../../gemeinsam/krypto';
import { sichererName } from '../lib/dokument';

interface Beleg {
  medium?: boolean;
  medium_datei?: string;
  /** Alle Dateien des Beitrags beim Eingang der Meldung. */
  medium_anzahl?: number;
  titel?: string;
  beschreibung?: string;
  text?: string;
  name?: string;
  handle?: string;
  info?: string;
  bio?: string;
  thema?: string;
  link?: string;
  datei?: string;
  /** Bearbeitung einer Story (Schema 194). */
  bearbeitung?: { texte?: { text: string }[] } | null;
  klartext_gemeldet?: string;
  klartext_server?: string;
  krypto?: number;
  sitzung?: string;
  nonce?: string;
  chiffre?: string;
}

interface Meldereihe {
  id: string;
  kategorie: string;
  art: string;
  status: string;
  erstellt: string;
  massnahme?: string;
  ziel_name?: string;
  ziel_handle?: string;
  ziel_profil?: string;
  gleiches_ziel?: number;
  begruendung_meldung?: string;
  begruendung?: string;
  begruendung_entscheidung?: string;
  beleg?: Beleg;
  beleg_verborgen?: boolean;
  art18?: boolean;
  zurueckgestellt?: boolean;
  rolle?: string;
  text?: string;
  entschieden_von_mir?: boolean;
}

interface Altersfall {
  id: string;
  name?: string;
  handle?: string;
  erstellt: string;
  begruendung: string;
  antwort?: string | null;
  geprueft?: string | null;
  alter_angegeben?: number | null;
  mindestalter: number;
  entschieden_von_mir?: boolean;
}

interface Antwort {
  erlaubt?: boolean;
  fehlt?: boolean;
  erledigt?: boolean;
  grund?: string;
  zeilen?: Meldereihe[];
  zahlen?: {
    meldungen?: number;
    median_stunden?: number;
    beschwerden?: number;
    aufgehoben?: number;
    automatisiert?: number;
    je_kategorie?: Record<string, number>;
    je_massnahme?: Record<string, number>;
  };
  url?: string;
  /** Nur bei verschlossenem Foto: Kennung der gemeldeten Nachricht. */
  nachricht?: string;
  typ?: string;
}

type Rubrik = 'meldungen' | 'beschwerden' | 'alter' | 'zahlen';
const TITEL: Record<Rubrik, string> = { meldungen: 'Meldungen', beschwerden: 'Widersprüche', alter: 'Altersprüfungen', zahlen: 'Zahlen' };
const STATUS = [['eingegangen', 'Offen'], ['entschieden', 'Entschieden'], ['erledigt', 'Erledigt'], ['alle', 'Alle']] as const;
const meldungsPfad = (id: string) => `/api/moderation/meldungen/${encodeURIComponent(id)}`;
const zeilenTitel = (m: Meldereihe) => `${Meldung.kategorieName(m.kategorie)} · ${(Meldung.ART_NAME as Record<string, string>)[m.art] || m.art}`;

export function ModerationEintrag() {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const konto = user?.id;
  const [erlaubtesKonto, setErlaubtesKonto] = useState<string | null>(null);
  const [offen, setOffen] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !konto) return;
    let aktiv = true;
    void binModerator(supabase).then((erlaubt) => {
      if (aktiv) setErlaubtesKonto(erlaubt ? konto : null);
    }).catch(() => {
      if (aktiv) setErlaubtesKonto(null);
    });
    return () => { aktiv = false; };
  }, [supabase, konto]);

  if (!supabase || !konto || erlaubtesKonto !== konto) return null;
  return (
    <>
      <Druck testID="moderation-oeffnen" style={styles.eintrag} accessibilityRole="button" onPress={() => setOffen(konto)}>
        <Text style={styles.text}>Moderation</Text>
      </Druck>
      {offen === konto && <Moderation key={konto} client={supabase} onClose={() => setOffen(null)} />}
    </>
  );
}

function Moderation({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const dunkel = useFarbthema();
  const [rubrik, setRubrik] = useState<Rubrik>('meldungen');
  const [status, setStatus] = useState<string>('eingegangen');
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [stand, setStand] = useState<{ antwort?: Antwort; fehler?: string } | null>(null);
  const [revision, neuLaden] = useState(0);
  const pfad = '/api/moderation/' + rubrik + (rubrik === 'meldungen' ? `?status=${status}` : '');

  useEffect(() => {
    if (rubrik === 'alter') return; // eigene Liste direkt aus der Datenbank (Alterspruefungen)
    let aktiv = true;
    setStand(null);
    void webApi<Antwort>(client, pfad).then((antwort) => {
      if (!aktiv) return;
      if (antwort.erlaubt === false) return setStand({ fehler: 'Du darfst diese Ansicht nicht öffnen.' });
      if (antwort.fehlt) return setStand({ fehler: Meldung.OHNE_SCHEMA.moderation });
      setStand({ antwort });
    }).catch((fehler: Error) => {
      if (aktiv) setStand({ fehler: fehler.message });
    });
    return () => { aktiv = false; };
  }, [client, pfad, revision]);

  const liste = [...(stand?.antwort?.zeilen ?? [])].sort((a, b) =>
    Meldung.dringlichkeit(a.kategorie) - Meldung.dringlichkeit(b.kategorie)
    || a.erstellt.localeCompare(b.erstellt));
  const meldung = liste.find((reihe) => reihe.id === auswahl);
  const aktualisieren = (zurListe = true) => {
    if (zurListe) setAuswahl(null);
    setStand(null);
    neuLaden((n) => n + 1);
  };

  return (
    <SheetRahmen visible hoch title="Moderation" onClose={onClose}>
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        <section style={{ color: colors.text, colorScheme: dunkel ? 'dark' : 'light', fontFamily: 'system-ui, sans-serif' }}>
        <nav aria-label="Moderation" style={leiste}>
          {(Object.keys(TITEL) as Rubrik[]).map((wahl) => (
            <button type="button" key={wahl} aria-pressed={wahl === rubrik} onClick={() => {
              if (wahl === rubrik && !auswahl) return;
              setAuswahl(null);
              if (wahl !== rubrik) setStand(null);
              setRubrik(wahl);
            }}>{TITEL[wahl]}</button>
          ))}
        </nav>
        {rubrik === 'meldungen' && !meldung && <nav aria-label="Meldestatus" style={leiste}>
          {STATUS.map(([wert, label]) => (
            <button type="button" key={wert} aria-pressed={status === wert} onClick={() => {
              if (wert === status) return;
              setStand(null);
              setStatus(wert);
            }}>{label}</button>
          ))}
        </nav>}
        {rubrik === 'alter' && <Alterspruefungen client={client} />}
        {rubrik !== 'alter' && !stand && <p role="status">Wird geladen …</p>}
        {rubrik !== 'alter' && stand?.fehler && <>
          <p role="alert">{stand.fehler}</p>
          <button type="button" onClick={() => aktualisieren()}>Erneut laden</button>
        </>}
        {stand?.antwort && rubrik === 'zahlen' && <Zahlen zahlen={stand.antwort.zahlen} />}
        {stand?.antwort && rubrik !== 'zahlen' && rubrik !== 'alter' && (meldung ? <>
          <button type="button" onClick={() => setAuswahl(null)}>Zur Liste</button>
          <Meldedetail key={meldung.id} client={client} meldung={meldung} onErfolg={aktualisieren} />
        </> : liste.length > 0 ? liste.map((reihe) => rubrik === 'meldungen'
          ? <button type="button" key={reihe.id} style={listenzeile} onClick={() => setAuswahl(reihe.id)}>
              <strong>{zeilenTitel(reihe)}</strong>
              <span>{reihe.ziel_name || reihe.ziel_handle || 'Ohne Konto'} · {Meldung.datum(reihe.erstellt)}</span>
              {(reihe.gleiches_ziel ?? 0) > 1 && <span>{reihe.gleiches_ziel}× gemeldet</span>}
              {Meldung.art18Pflicht(reihe.kategorie) && !reihe.art18 && <span>{Meldung.ART18.offen}</span>}
              {reihe.zurueckgestellt && <span>{Meldung.ZURUECK.liste}</span>}
            </button>
          : <Beschwerde key={reihe.id} client={client} meldung={reihe} onErfolg={aktualisieren} />)
          : <p>{rubrik === 'meldungen' ? Meldung.LEER.moderation : Meldung.LEER.beschwerden}</p>)}
        </section>
      </ScrollView>
    </SheetRahmen>
  );
}

function useEntscheidung(client: SupabaseClient) {
  const [fehler, setFehler] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const laeuft = useRef(false);
  const speichern = async (pfad: string, eingabe: unknown, fertig: () => void) => {
    if (laeuft.current) return;
    laeuft.current = true;
    setArbeitet(true);
    setFehler('');
    try {
      const antwort = await webApi<Antwort>(client, pfad, eingabe);
      if (!antwort.erledigt) return setFehler(Meldung.grundText(
        antwort.grund === 'begruendung' ? 'begruendung_entscheidung' : antwort.grund,
      ));
      fertig();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : Meldung.grundText('netz'));
    } finally {
      laeuft.current = false;
      setArbeitet(false);
    }
  };
  return { speichern, arbeitet, fehler, setFehler };
}

function Meldedetail({ client, meldung: m, onErfolg }: {
  client: SupabaseClient; meldung: Meldereihe; onErfolg: (zurListe?: boolean) => void;
}) {
  const { speichern, arbeitet, fehler, setFehler } = useEntscheidung(client);
  const problem = m.art === 'problem';
  const sonderfall = m.kategorie === 'kindesmissbrauch';
  const offen = m.status === 'eingegangen';
  const [art18, art18Setzen] = useState(Boolean(m.art18));
  const [massnahme, setMassnahme] = useState(sonderfall ? 'entfernen' : 'keine');
  const [grundlage, setGrundlage] = useState(sonderfall || Meldung.kategorie(m.kategorie)?.grundlage === 'gesetz' ? 'gesetz' : 'regeln');
  const [begruendung, setBegruendung] = useState(problem ? '' : Meldung.vorlageFuer(m.kategorie, massnahme));
  const sperrt = Meldung.sperrt(massnahme);
  const alterPruefen = massnahme === 'alter_pruefen';
  const mitGrundlage = !problem && massnahme !== 'keine' && !alterPruefen;
  const pfad = meldungsPfad(m.id);

  function entscheiden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formular = new FormData(event.currentTarget);
    const roh = {
      art: m.art, kategorie: m.kategorie, massnahme: problem ? 'keine' : massnahme,
      grundlage: problem ? null : alterPruefen ? 'regeln' : grundlage,
      begruendung, norm: String(formular.get('norm') ?? ''),
      klausel: String(formular.get('klausel') ?? '') || null,
      zielProfil: m.ziel_profil, art18,
      bestaetigt: String(formular.get('bestaetigt') ?? ''),
      sperreTage: sperrt ? String(formular.get('sperre') ?? '') || null : null,
    };
    if (!problem && !sonderfall && Meldung.btrim(roh.begruendung) === Meldung.btrim(Meldung.vorlage(m.kategorie))) {
      return setFehler('Bitte ergänze die Vorlage um die Tatsachen.');
    }
    const grund = Meldung.entscheidungPruefen(roh);
    if (grund) return setFehler(Meldung.grundText(grund));
    void speichern(pfad, {
      massnahme: roh.massnahme, grundlage: roh.grundlage,
      begruendung: Meldung.begruendungMitGrundlage(roh),
      sperreTage: roh.sperreTage,
      bestaetigt: sonderfall && sperrt ? roh.bestaetigt : undefined,
      zurueckstellen: mitGrundlage && formular.has('zurueckstellen'),
    }, onErfolg);
  }

  return (
    <article>
      <h3>{zeilenTitel(m)}</h3>
      <p>{Meldung.datum(m.erstellt)}{m.ziel_name ? ` · ${m.ziel_name}` : ''}</p>
      {m.begruendung_meldung && <p>Begründung der Meldung · {m.begruendung_meldung}</p>}
      <BelegAnsicht meldung={m} client={client} mediumErlaubt />
      {Meldung.art18Pflicht(m.kategorie) && (art18 ? <p>{Meldung.ART18.vermerkt}</p> :
        <form onSubmit={(event) => {
          event.preventDefault();
          const vermerk = String(new FormData(event.currentTarget).get('vermerk') ?? '');
          if (Meldung.zeichen(Meldung.btrim(vermerk)) < Meldung.MIN_VERMERK) return setFehler(Meldung.grundText('vermerk'));
          void speichern('/api/moderation/art18', { meldung: m.id, vermerk }, () => art18Setzen(true));
        }}>
          <fieldset disabled={arbeitet} style={feldgruppe}>
            <legend>{Meldung.ART18.titel}</legend>
            <ul>{Meldung.ART18.punkte.map((punkt) => <li key={punkt}>{punkt}</li>)}</ul>
            <a href={Meldung.ART18.link} rel="noreferrer" target="_blank">u-entrance öffnen</a>
            <a href="tel:110">110 anrufen</a>
            <label>{Meldung.ART18.label}<input name="vermerk" maxLength={500} required /></label>
            <button type="submit">{Meldung.ART18.knopf}</button>
          </fieldset>
        </form>)}
      {offen ? <form onSubmit={entscheiden}>
        <fieldset disabled={arbeitet} style={feldgruppe}>
          <legend>Entscheidung</legend>
          {!problem && <label>Maßnahme <select value={massnahme} onChange={(event) => {
            const neu = event.target.value;
            if (!begruendung || begruendung === Meldung.vorlageFuer(m.kategorie, massnahme)) {
              setBegruendung(Meldung.vorlageFuer(m.kategorie, neu));
            }
            setMassnahme(neu);
          }}>{Meldung.massnahmenFuer(m.art).map(({ key, name }) => <option key={key} value={key}>{name}</option>)}</select></label>}
          {mitGrundlage && <>
            <label>Grundlage <select value={grundlage} onChange={(event) => setGrundlage(event.target.value)}>
              <option value="gesetz">Gesetz</option>
              {!sonderfall && <option value="regeln">Community-Richtlinien</option>}
            </select></label>
            {grundlage === 'gesetz'
              ? <label>{Meldung.NORM.label} <input name="norm" maxLength={120} defaultValue={sonderfall ? Meldung.NORM_VORSCHLAG.kindesmissbrauch : ''} placeholder={Meldung.NORM.platzhalter(m.kategorie)} /></label>
              : <label>Abschnitt der Community-Richtlinien <select name="klausel" defaultValue={Meldung.klauselFuer(m.kategorie)?.nr ?? ''}>
                <option value="">Bitte auswählen</option>
                {Meldung.KLAUSELN.map(({ nr, titel }) => <option key={nr} value={nr}>{nr} · {titel}</option>)}
              </select></label>}
          </>}
          {alterPruefen && <p>Das Konto ruht, bis das Alter geklärt ist. Die Person sieht deine Begründung und kann Stellung nehmen oder ihr Geburtsdatum berichtigen.</p>}
          {sperrt && <Sperrdauer kategorie={m.kategorie} />}
          {sonderfall && sperrt && <Bestaetigung />}
          <label style={feldgruppe}>{problem ? 'Antwort an die meldende Person (freiwillig)' : 'Begründung'}
            <textarea name="begruendung" aria-label={problem ? 'Antwort an die meldende Person (freiwillig)' : 'Begründung'}
              rows={4} maxLength={Meldung.MAX_BEGRUENDUNG} value={begruendung} onChange={(e) => setBegruendung(e.target.value)} />
          </label>
          {mitGrundlage && <label><input type="checkbox" name="zurueckstellen" /> {Meldung.ZURUECK.label}</label>}
          <button type="submit">Entscheidung speichern</button>
        </fieldset>
      </form> : <>
        <p>{Meldung.massnahmeName(m.massnahme)}{m.begruendung && ` · ${m.begruendung}`}</p>
        {sonderfall && m.massnahme === 'entfernen' && m.ziel_profil && <form onSubmit={(event) => {
          event.preventDefault();
          const werte = new FormData(event.currentTarget);
          const bestaetigt = String(werte.get('bestaetigt') ?? '');
          const begruendung = String(werte.get('begruendung') ?? '');
          if (Meldung.zeichen(Meldung.btrim(bestaetigt)) < Meldung.MIN_BESTAETIGUNG) return setFehler(Meldung.grundText('bestaetigung'));
          if (!/(§|Art\.)/.test(begruendung)) return setFehler(Meldung.grundText('norm'));
          if (Meldung.zeichen(Meldung.btrim(begruendung)) < Meldung.MIN_ENTSCHEIDUNG) return setFehler(Meldung.grundText('begruendung_entscheidung'));
          void speichern(pfad + '/sperre', { bestaetigt, sperreTage: werte.get('sperre') || null, begruendung }, onErfolg);
        }}>
          <fieldset disabled={arbeitet} style={feldgruppe}>
            <legend>{Meldung.NACHTRAG.titel}</legend>
            <Bestaetigung />
            <Sperrdauer kategorie={m.kategorie} />
            <label style={feldgruppe}>{Meldung.NACHTRAG.begruendung}
              <textarea name="begruendung" rows={3} minLength={Meldung.MIN_ENTSCHEIDUNG} maxLength={Meldung.MAX_BEGRUENDUNG} required />
            </label>
            <button type="submit">{Meldung.NACHTRAG.knopf}</button>
          </fieldset>
        </form>}
        {m.zurueckgestellt && <button type="button" disabled={arbeitet} onClick={() =>
          void speichern(pfad + '/nachsenden', {}, onErfolg)}>{Meldung.ZURUECK.knopf}</button>}
      </>}
      {fehler && <p role="alert">{fehler}</p>}
    </article>
  );
}

function Sperrdauer({ kategorie }: { kategorie: string }) {
  return <label>Sperrdauer <select name="sperre">
    {Meldung.sperrdauernFuer(kategorie).map(({ tage, name }) => <option key={name} value={tage ?? ''}>{name}</option>)}
  </select></label>;
}

function Bestaetigung() {
  return <label>{Meldung.BESTAETIGUNG.label} <input name="bestaetigt" maxLength={500}
    minLength={Meldung.MIN_BESTAETIGUNG} placeholder={Meldung.BESTAETIGUNG.platzhalter} required /></label>;
}

function BelegAnsicht({ meldung: m, client, mediumErlaubt = false }: {
  meldung: Meldereihe; client: SupabaseClient; mediumErlaubt?: boolean;
}) {
  const [medium, setMedium] = useState<Antwort | null>(null);
  const [nr, setNr] = useState(0);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState('');
  if (m.beleg_verborgen || m.kategorie === 'kindesmissbrauch') {
    return <section aria-label="Beleg verborgen">
      <strong>Beleg verborgen</strong>
      <ul>{Meldung.ABLAUF_VERBORGEN.map((punkt) => <li key={punkt}>{punkt}</li>)}</ul>
    </section>;
  }
  const b = m.beleg;
  if (!b) return <p>Kein Inhalt gesichert.</p>;
  const felder = [
    ['Titel', b.titel], ['Beschreibung', b.beschreibung], ['Text', b.text],
    ['Text in der Story', (b.bearbeitung?.texte ?? []).map((t) => t.text).join(' · ')],
    ['Name', b.name], ['Benutzername', b.handle], ['Info', b.info || b.bio],
    ['Thema', b.thema], ['Link', b.link], ['Datei', b.datei],
    ['Gemeldeter Text', b.klartext_gemeldet], ['Text (unverschlüsselt)', b.klartext_server],
  ].filter(([, wert]) => Boolean(wert));
  const urteil = m.art !== 'message' || b.krypto === undefined ? null
    : !Number(b.krypto) ? 'ohne' : !b.sitzung ? 'keinSchluessel'
    : belegPruefen({ chiffre: b.chiffre, nonce: b.nonce }, b.sitzung, b.klartext_gemeldet) ? 'echt' : 'falsch';
  const anzahl = b.medium_anzahl ?? 1;
  const zeigen = async (welches: number) => {
    setLaedt(true);
    setFehler('');
    setMedium(null);
    setNr(welches);
    try {
      const antwort = await webApi<Antwort>(client, meldungsPfad(m.id) + '/medium' + (welches ? `?nr=${welches}` : ''));
      const lokal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_CONFIG.url);
      if (antwort.url && (/^https:\/\//.test(antwort.url)
        || (lokal && antwort.url.startsWith(SUPABASE_CONFIG.url + '/storage/v1/object/sign/')))) {
        if (antwort.typ === 'dokument') {
          // Ein Dokument (Kasten 3, Dezember 2026) wird hier nie angezeigt, nur zum Herunterladen angeboten.
          if (antwort.nachricht && !b.sitzung) setFehler(Meldung.MEDIUM.ohneSchluessel);
          else {
            const datei = await fetch(antwort.url);
            if (!datei.ok) throw new Error('Medium nicht abrufbar');
            const roh = new Uint8Array(await datei.arrayBuffer());
            const klar = antwort.nachricht ? dateiOeffnen(roh, b.sitzung!, antwort.nachricht) : dokumentAuspacken(roh);
            if (!klar) setFehler(Meldung.MEDIUM.falscherSchluessel);
            else {
              const url = URL.createObjectURL(new Blob([klar as unknown as BlobPart], { type: 'application/octet-stream' }));
              setMedium({ ...antwort, url });
              setTimeout(() => { URL.revokeObjectURL(url); setMedium(null); }, Meldung.MEDIUM.sekunden * 1000);
            }
          }
        } else if (!antwort.nachricht) setMedium(antwort);
        // Foto aus einem Zweierchat: öffnen mit dem Schlüssel, den die meldende Person freigegeben hat.
        else if (!b.sitzung) setFehler(Meldung.MEDIUM.ohneSchluessel);
        else {
          const datei = await fetch(antwort.url);
          if (!datei.ok) throw new Error('Medium nicht abrufbar');
          const klar = dateiOeffnen(new Uint8Array(await datei.arrayBuffer()), b.sitzung, antwort.nachricht);
          if (klar) {
            const url = URL.createObjectURL(new Blob([klar as unknown as BlobPart], { type: 'image/jpeg' }));
            setMedium({ ...antwort, url });
            // Gleiche Frist wie die unterschriebene Adresse.
            setTimeout(() => { URL.revokeObjectURL(url); setMedium(null); }, Meldung.MEDIUM.sekunden * 1000);
          } else setFehler(Meldung.MEDIUM.falscherSchluessel);
        }
      }
      else setFehler(Meldung.grundText(antwort.grund ?? 'medium'));
    } catch { setFehler(Meldung.grundText('netz')); }
    finally { setLaedt(false); }
  };
  return <section aria-label="Beleg">
    {felder.length > 0 && <dl>{felder.map(([label, wert]) => <React.Fragment key={label}>
      <dt>{label}</dt><dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{wert}</dd>
    </React.Fragment>)}</dl>}
    {urteil && <p>{Meldung.BELEG[urteil]}</p>}
    {b.medium && nr === 0 && <p>{b.medium_datei || 'Gemeldetes Medium'}</p>}
    {!felder.length && !b.medium && <p>Kein Inhalt gesichert.</p>}
    {mediumErlaubt && Meldung.mediumZeigbar(m) && !medium?.url && <>
      <p>{Meldung.MEDIUM.hinweis}</p>
      <button type="button" disabled={laedt} onClick={() => void zeigen(nr)}>{Meldung.MEDIUM.knopf}</button>
    </>}
    {mediumErlaubt && Meldung.mediumZeigbar(m) && anzahl > 1 && <nav aria-label="Dateien der Meldung" style={leiste}>
      <button type="button" disabled={laedt || nr === 0} onClick={() => void zeigen(nr - 1)}>Zurück</button>
      <span>Datei {nr + 1} von {anzahl}</span>
      <button type="button" disabled={laedt || nr >= anzahl - 1} onClick={() => void zeigen(nr + 1)}>Weiter</button>
    </nav>}
    {fehler && <p role="alert">{fehler}</p>}
    {medium?.url && (medium.typ === 'dokument'
      ? <p><a href={medium.url} download={sichererName(b.datei)}>Dokument „{sichererName(b.datei)}“ herunterladen</a><br />{Meldung.MEDIUM.dokument}</p>
      : medium.typ === 'video'
      ? <video src={medium.url} controls playsInline controlsList="nodownload" preload="metadata" style={medienstil} />
      : <img src={medium.url} alt="Gemeldetes Bild" referrerPolicy="no-referrer" style={medienstil} />)}
  </section>;
}

function Beschwerde({ client, meldung: m, onErfolg }: {
  client: SupabaseClient; meldung: Meldereihe; onErfolg: () => void;
}) {
  const { speichern, arbeitet, fehler, setFehler } = useEntscheidung(client);
  return (
    <article>
      <h3>{zeilenTitel(m)}</h3>
      <p>{m.rolle === 'betroffen' ? 'Widerspruch der betroffenen Person' : 'Widerspruch der meldenden Person'}</p>
      <p>{Meldung.massnahmeName(m.massnahme)}{m.begruendung_entscheidung && ` · ${m.begruendung_entscheidung}`}</p>
      {m.text && <blockquote>{m.text}</blockquote>}
      {m.entschieden_von_mir && <p>Du hast die Entscheidung selbst getroffen. Lass den Widerspruch möglichst von jemand anderem prüfen.</p>}
      <BelegAnsicht meldung={m} client={client} />
      <form onSubmit={(event) => {
        event.preventDefault();
        const eingabe = new FormData(event.currentTarget);
        const ergebnis = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        const begruendung = String(eingabe.get('begruendung') ?? '');
        if (ergebnis !== 'aufgehoben' && ergebnis !== 'bestaetigt') return;
        if (Meldung.zeichen(Meldung.btrim(begruendung)) < Meldung.MIN_ENTSCHEIDUNG) {
          return setFehler(Meldung.grundText('begruendung_entscheidung'));
        }
        void speichern(`/api/moderation/beschwerden/${encodeURIComponent(m.id)}`, { ergebnis, begruendung }, onErfolg);
      }}>
        <fieldset disabled={arbeitet} style={feldgruppe}>
          <label style={feldgruppe}>Begründung<textarea name="begruendung" rows={3} maxLength={Meldung.MAX_BEGRUENDUNG} required /></label>
          <div style={leiste}>
            <button type="submit" value="aufgehoben">Aufheben</button>
            <button type="submit" value="bestaetigt">Bestätigen</button>
          </div>
        </fieldset>
      </form>
      {fehler && <p role="alert">{fehler}</p>}
    </article>
  );
}

/** G15-2 A12 (Schema 178): ruhende Konten, deren Alter geprüft wird. */
function Alterspruefungen({ client }: { client: SupabaseClient }) {
  const [liste, setListe] = useState<Altersfall[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [revision, neuLaden] = useState(0);
  useEffect(() => {
    let aktiv = true;
    setFehler('');
    void client.rpc('alter_pruefungen_liste').then(({ data, error }) => {
      if (!aktiv) return;
      if (error) return setFehler(Meldung.grundText(Meldung.fehltFunktion(error, 'alter_pruefungen_liste') ? 'update' : 'netz'));
      setListe((data as Altersfall[]) ?? []);
    });
    return () => { aktiv = false; };
  }, [client, revision]);
  if (fehler) return <><p role="alert">{fehler}</p><button type="button" onClick={() => neuLaden((n) => n + 1)}>Erneut laden</button></>;
  if (!liste) return <p role="status">Wird geladen …</p>;
  if (!liste.length) return <p>{Meldung.LEER.alter}</p>;
  return <>{liste.map((fall) => <Altersentscheid key={fall.id} client={client} fall={fall} onErfolg={() => neuLaden((n) => n + 1)} />)}</>;
}

function Altersentscheid({ client, fall, onErfolg }: { client: SupabaseClient; fall: Altersfall; onErfolg: () => void }) {
  const [fehler, setFehler] = useState('');
  const [arbeitet, setArbeitet] = useState(false);
  const laeuft = useRef(false);
  const offen = Boolean(fall.antwort) && !fall.geprueft;
  return (
    <article data-testid="altersfall">
      <h3>{fall.name || fall.handle || 'Konto'}</h3>
      <p>Ruht seit {Meldung.datum(fall.erstellt)} · angegebenes Alter: {fall.alter_angegeben ?? 'unbekannt'} · Grenze: {fall.mindestalter}</p>
      <p>Grund · {fall.begruendung}</p>
      {fall.antwort ? <blockquote>{fall.antwort}</blockquote> : <p>Noch keine Stellungnahme.</p>}
      {fall.geprueft && <p>Schon geprüft · {fall.geprueft}</p>}
      {offen && fall.entschieden_von_mir && <p>Du hast das Konto selbst pausiert. Dass es ruhen bleibt, muss jemand anderes entscheiden.</p>}
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (laeuft.current) return;
        const ergebnis = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        const begruendung = String(new FormData(event.currentTarget).get('begruendung') ?? '');
        if (ergebnis !== 'bestaetigt' && ergebnis !== 'bleibt') return;
        if (Meldung.zeichen(Meldung.btrim(begruendung)) < Meldung.MIN_ENTSCHEIDUNG) return setFehler(Meldung.grundText('begruendung_entscheidung'));
        laeuft.current = true;
        setArbeitet(true);
        setFehler('');
        const { data, error } = await client.rpc('alter_pruefung_entscheiden', { p_id: fall.id, p_ergebnis: ergebnis, p_begruendung: begruendung });
        laeuft.current = false;
        setArbeitet(false);
        if (error) return setFehler(Meldung.grundText('netz'));
        if (!data?.ok) return setFehler(Meldung.grundText(data?.grund === 'begruendung' ? 'begruendung_entscheidung' : data?.grund));
        onErfolg();
      }}>
        <fieldset disabled={arbeitet} style={feldgruppe}>
          <label style={feldgruppe}>Begründung (sieht die Person)<textarea name="begruendung" rows={3} maxLength={2000} required /></label>
          <div style={leiste}>
            <button type="submit" value="bestaetigt">Alter bestätigt, Konto öffnen</button>
            {offen && !fall.entschieden_von_mir && <button type="submit" value="bleibt">Konto ruht weiter</button>}
          </div>
        </fieldset>
      </form>
      {fehler && <p role="alert">{fehler}</p>}
    </article>
  );
}

function Zahlen({ zahlen }: { zahlen: Antwort['zahlen'] }) {
  const zeilen = [
    ['Meldungen', zahlen?.meldungen ?? 0],
    ['Mittlere Bearbeitungszeit', zahlen?.median_stunden == null ? '—' : `${zahlen.median_stunden} Std.`],
    ['Widersprüche', zahlen?.beschwerden ?? 0],
    ['Davon aufgehoben', zahlen?.aufgehoben ?? 0],
    ['Automatisiert entschieden', zahlen?.automatisiert ?? 0],
  ] as const;
  return <>
    <h3>Letzte 30 Tage</h3>
    <dl>{zeilen.map(([label, wert]) => <React.Fragment key={label}><dt>{label}</dt><dd>{wert}</dd></React.Fragment>)}</dl>
    <h4>Je Kategorie</h4>
    <dl>{Object.entries(zahlen?.je_kategorie ?? {}).map(([key, wert]) =>
      <React.Fragment key={key}><dt>{Meldung.kategorieName(key)}</dt><dd>{wert}</dd></React.Fragment>)}</dl>
    <h4>Je Maßnahme</h4>
    <dl>{Object.entries(zahlen?.je_massnahme ?? {}).map(([key, wert]) =>
      <React.Fragment key={key}><dt>{Meldung.massnahmeName(key)}</dt><dd>{wert}</dd></React.Fragment>)}</dl>
  </>;
}

const leiste: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 };
const listenzeile: React.CSSProperties = { display: 'grid', gap: 4, padding: 10, textAlign: 'left' };
const feldgruppe: React.CSSProperties = { display: 'grid', gap: 10, minWidth: 0 };
const medienstil: React.CSSProperties = { display: 'block', maxWidth: '100%', maxHeight: 360 };

const styles = themenStyles(() => ({
  eintrag: { padding: spacing.md },
  text: { color: colors.text },
  inhalt: { padding: spacing.lg, gap: spacing.sm },
}));
