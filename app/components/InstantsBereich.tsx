import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useSupabase } from '../contexts/SupabaseContext';
import { useDaten } from '../contexts/DatenContext';
import { D, instantBild, instantSenden } from '../lib/instants';
import { HilfeKarte } from './HilfeKarte';
import * as I from '../../gemeinsam/instants';
import { Person, Instant } from '../../gemeinsam/instantsdaten';
import { useFarbthema, colors, themenStyles } from '../constants/design';
const Hilfe = require('../../gemeinsam/hilfe') as typeof import('../../gemeinsam/hilfe');
const styles = themenStyles((farben) => ({
  feld: { borderWidth: 1, borderColor: farben.border, borderRadius: 8, padding: 12, marginVertical: 8, color: farben.text },
  knopf: { padding: 12, backgroundColor: farben.surface2, borderRadius: 8, marginVertical: 4 },
}));
export function EngeFreundeSheet({ visible, onClose }: {
    visible: boolean;
    onClose: () => void;
}) {
  useFarbthema();
    const { supabase } = useSupabase();
    const { ichId } = useDaten();
    const [suche, setSuche] = useState('');
    const [daten, setDaten] = useState<{
        freunde: Person[];
        vorschlaege: Person[];
    }>({ freunde: [], vorschlaege: [] });
    const [fehler, setFehler] = useState('');
    const [laden, setLaden] = useState(true);
    const [geladen, setGeladen] = useState(false);
    const [version, setVersion] = useState(0);
    const krise = Hilfe.istKrise(suche);
    useEffect(() => {
        if (!visible || !supabase || !ichId)
            return;
        // Die Anfrage geht gar nicht erst hinaus (gemeinsam/hilfe.js).
        if (krise) { setLaden(false); return; }
        let aktiv = true;
        setLaden(true);
        const t = setTimeout(() => { D.freunde(supabase, ichId, suche).then(d => { if (aktiv) {
            setDaten(d);
            setGeladen(true);
            setFehler('');
        } }, () => { if (aktiv) {
            setGeladen(false);
            setFehler('Enge Freunde konnten nicht geladen werden.'); } }).finally(() => { if (aktiv)
            setLaden(false); }); }, 200);
        return () => { aktiv = false; clearTimeout(t); };
    }, [visible, supabase, ichId, suche, version]);
    const setzen = async (id: string, an: boolean) => { if (!supabase || laden)
        return; setLaden(true); try {
        await D.freund(supabase, ichId, id, an);
        setVersion(v => v + 1);
    }
    catch {
        setFehler('Die Liste konnte nicht gespeichert werden.');
        setLaden(false);
    } };
    const ids = new Set(daten.freunde.map(p => p.id));
    return <SheetRahmen visible={visible} title="Enge Freunde" onClose={onClose} hoch>
  <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
   <Text style={{ color: colors.text }}>Deine Liste ist privat · {laden ? 'Wird geladen …' : geladen ? `${daten.freunde.length} Personen` : 'derzeit nicht verfügbar'}</Text>
   <Text style={{ color: colors.text }}>{I.FREUNDE_HINWEIS}</Text>
   <TextInput style={styles.feld} value={suche} onChangeText={setSuche} placeholder="Nach Namen suchen (mindestens 2 Zeichen)" accessibilityLabel="Enge Freunde suchen"/>
   {krise && <HilfeKarte art="suche" />}
   {!!fehler && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{fehler}</Text>}
   {laden && <Text style={{ color: colors.text }}>Wird geladen …</Text>}
   {daten.freunde.map(p => <Druck key={p.id} disabled={laden} style={styles.knopf} onPress={() => setzen(p.id, false)} accessibilityLabel={`${p.name} entfernen`}><Text style={{ color: colors.text }}>{p.name} · Entfernen</Text></Druck>)}
   {!krise && daten.vorschlaege.filter(p => !ids.has(p.id)).map(p => <Druck key={p.id} disabled={laden} style={styles.knopf} onPress={() => setzen(p.id, true)} accessibilityLabel={`${p.name} hinzufügen`}><Text style={{ color: colors.text }}>{p.name} · Hinzufügen</Text></Druck>)}
  </ScrollView>
 </SheetRahmen>;
}
export function useOffeneInstants(listeSichtbar: boolean) {
    const { supabase } = useSupabase();
    const { ichId } = useDaten();
    const [stand, setStand] = useState<{ konto: string; anzahl: number | null; liste: Instant[] | null; fehler: boolean }>();
    const lauf = useRef(0);
    const listeAnzeigen = useRef(listeSichtbar);
    listeAnzeigen.current = listeSichtbar;

    const auffrischen = useCallback(async (mitListe = false) => {
        if (!supabase || !ichId) return;
        const nummer = ++lauf.current;
        if (mitListe) setStand(v => v?.konto === ichId ? { ...v, liste: null, fehler: false } : v);
        try {
            const anzahl = await D.stand(supabase);
            if (!Number.isSafeInteger(anzahl) || anzahl < 0) throw new Error('Zähler nicht verfügbar');
            if (nummer !== lauf.current) return;
            if (!anzahl || !(mitListe || listeAnzeigen.current)) {
                setStand({ konto: ichId, anzahl, liste: anzahl ? null : [], fehler: false });
                return;
            }
            const liste = new Map<string, Instant>();
            for (let ab = 0; ab < anzahl && ab < 100000; ab += 50) {
                const seite = await D.postfach(supabase, ab);
                if (nummer !== lauf.current) return;
                seite.forEach(instant => liste.set(instant.id, instant));
                if (seite.length < 50) break;
            }
            setStand({ konto: ichId, anzahl: liste.size, liste: [...liste.values()], fehler: false });
        } catch {
            if (nummer === lauf.current)
                setStand(v => ({
                    konto: ichId,
                    anzahl: v?.konto === ichId ? v.anzahl : null,
                    liste: null,
                    fehler: true,
                }));
        }
    }, [supabase, ichId]);

    useEffect(() => {
        void auffrischen();
        const a = AppState.addEventListener('change', s => { if (s === 'active') void auffrischen(); });
        const t = setInterval(() => { if (AppState.currentState === 'active') void auffrischen(); }, 30000);
        return () => { ++lauf.current; a.remove(); clearInterval(t); };
    }, [auffrischen]);
    useEffect(() => {
        if (listeSichtbar) void auffrischen(true);
    }, [listeSichtbar, auffrischen]);

    const entfernt = (id: string) => {
        ++lauf.current; // Ein älterer Abruf darf die geöffnete Zeile nicht wieder einblenden.
        setStand(v => {
            if (v?.konto !== ichId) return v;
            const liste = v.liste?.filter(i => i.id !== id) ?? null;
            const anzahl = liste?.length ?? (v.anzahl === null ? null : Math.max(0, v.anzahl - 1));
            return { ...v, anzahl, liste };
        });
        void auffrischen();
    };
    return {
        anzahl: stand?.konto === ichId ? stand.anzahl : null,
        liste: stand?.konto === ichId ? stand.liste : null,
        fehler: stand?.konto === ichId && stand.fehler,
        auffrischen,
        entfernt,
    };
}

export function InstantsBereich({
    sprung, onSprungFertig, direkt, onDirektFertig, postfach, gefiltert, onFilter, onBlattOffen,
}: {
    sprung?: string | null;
    onSprungFertig?: (sprung: string) => void;
    direkt: string | null;
    onDirektFertig: () => void;
    postfach: ReturnType<typeof useOffeneInstants>;
    gefiltert: boolean;
    onFilter: () => void;
    onBlattOffen: (offen: boolean) => void;
}) {
  useFarbthema();
    const { supabase } = useSupabase();
    const { ichId } = useDaten();
    const [offen, setOffen] = useState(false), [freunde, setFreunde] = useState(false), [kamera, setKamera] = useState(false);
    const [mitteilungsziel, setMitteilungsziel] = useState<string | null>(null);
    const [ausChatliste, setAusChatliste] = useState(false);
    const ungeoeffnet = postfach.anzahl;
    useEffect(() => onBlattOffen(offen), [offen, onBlattOffen]);
    const [mehrEigene, setMehrEigene] = useState(false);
    const [eigene, setEigene] = useState<Instant[]>([]), [anzahl, setAnzahl] = useState<number | null>(null);
    const [anzahlLaden, setAnzahlLaden] = useState(true);
    const [foto, setFoto] = useState<string | null>(null), [text, setText] = useState(''), [fehler, setFehler] = useState(''), [busy, setBusy] = useState(false);
    const [bild, setBild] = useState<{
        id: string;
        uri: string;
        text: string;
    } | null>(null);
    const [permission, anfragen] = useCameraPermissions();
    const bildAbruf = useRef<object | null>(null);
    const cam = useRef<CameraView>(null);
    const [groesse, setGroesse] = useState<string | null>(null);
    const laden = async () => { if (!supabase || !ichId)
        return;
        setAnzahl(null);
        setAnzahlLaden(true);
        try {
        const [e, z] = await Promise.all([D.eigene(supabase, ichId), D.empfaengerzahl(supabase), postfach.auffrischen(true)]);
        if (!Number.isInteger(z) || z < 0) throw new Error('Listengröße nicht verfügbar.');
        setMehrEigene(e.length === 50);
        setEigene(e || []);
        setAnzahl(z);
        setFehler('');
    }
    catch {
        setAnzahl(null);
        setFehler('Instants konnten nicht geladen werden.');
    } finally { setAnzahlLaden(false); } };
    const sprungVerarbeitet = useRef<string | null>(null);
    useEffect(() => {
        if (!sprung) { sprungVerarbeitet.current = null; return; }
        if (sprungVerarbeitet.current === sprung) return;
        sprungVerarbeitet.current = sprung;
        setAusChatliste(false);
        setMitteilungsziel(sprung);
        setFehler('');
        setOffen(true);
        onSprungFertig?.(sprung);
    }, [sprung, onSprungFertig]);
    const eigeneNachladen = async () => {
        if (!supabase || busy) return;
        setBusy(true);
        try {
            const p = await D.eigene(supabase, ichId, eigene.length);
            setEigene(v => [...v, ...p.filter(i => !v.some(a => a.id === i.id))]);
            setMehrEigene(p.length === 50);
        } catch { setFehler('Weitere Instants konnten nicht geladen werden.'); }
        finally { setBusy(false); }
    };
    const schliessen = () => {
        if (bildAbruf.current) {
            bildAbruf.current = null;
            setBusy(false);
        }
        setMitteilungsziel(null);
        setAusChatliste(false);
        setKamera(false);
        setFoto(null);
        setBild(null);
        setOffen(false);
    };
    const aufnehmen = async () => { if (!permission?.granted) {
        const p = await anfragen();
        if (!p.granted) {
            setFehler('Kamerazugriff wurde nicht erlaubt.');
            return;
        }
    } setFoto(null); setGroesse(null); setKamera(true); };
    const knipsen = async () => { if (!cam.current || !groesse)
        return; setBusy(true); try {
        const f = await cam.current.takePictureAsync({ quality: .7, skipProcessing: false, imageType: 'jpg' }); // imageType nur Web: Ordner instants nimmt nur image/jpeg
        if (!f || Math.max(f.width, f.height) > I.SEITE_MAX)
            throw new Error('Kameraauflösung nicht unterstützt.');
        setFoto(f.uri);
        setKamera(false);
    }
    catch (e: any) {
        setFehler(e.message || 'Aufnahme fehlgeschlagen.');
    }
    finally {
        setBusy(false);
    } };
    const senden = async () => { if (!supabase || !foto || anzahl === null)
        return; setBusy(true); try {
        await instantSenden(supabase, ichId, foto, text, anzahl);
        setFoto(null);
        setText('');
        await laden();
    }
    catch (e: any) {
        setFehler(e.message || 'Senden fehlgeschlagen.');
    }
    finally {
        setBusy(false);
    } };
    const ansehen = async (id: string) => {
        if (!supabase || busy) return;
        const abruf = {};
        bildAbruf.current = abruf;
        setBusy(true);
        setFehler('');
        try {
            const b = await instantBild(supabase, id);
            if (bildAbruf.current === abruf) setBild({ id, ...b });
        } catch {
            if (bildAbruf.current === abruf) {
                setFehler('Instant nicht mehr verfügbar.');
                void postfach.auffrischen(true);
            }
        } finally {
            if (bildAbruf.current === abruf) {
                bildAbruf.current = null;
                setBusy(false);
            }
        }
    };
    useEffect(() => {
        if (!direkt || busy) return;
        setAusChatliste(true);
        setMitteilungsziel(direkt);
        setOffen(true);
        onDirektFertig();
        void ansehen(direkt);
        // Der Auftrag wird verbraucht, bevor der Abruf seinen Zustand ändert.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [direkt, busy]);
    const konsumiert = useRef(new Set<string>());
    const gesehen = async () => { if (!supabase || !bild || konsumiert.current.has(bild.id))
        return; konsumiert.current.add(bild.id); try {
        if (!await D.oeffnen(supabase, bild.id))
            throw new Error();
        postfach.entfernt(bild.id);
    }
    catch {
        konsumiert.current.delete(bild.id);
        void postfach.auffrischen();
        setBild(null);
        setFehler('Instant konnte nicht als geöffnet bestätigt werden.');
    } };
    const bildSchliessen = () => {
        if (ausChatliste) { schliessen(); return; }
        setBild(null);
        if (!mitteilungsziel) return;
        setMitteilungsziel(null);
        void laden();
    };
    const filterText = ungeoeffnet === null
        ? (postfach.fehler ? 'Ungeöffnete Instants nicht verfügbar' : 'Ungeöffnete Instants werden geladen …')
        : ungeoeffnet === 1 ? '1 ungeöffnetes Instant' : `${ungeoeffnet} ungeöffnete Instants`;
    const filterGesperrt = !ungeoeffnet;
    return <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 6 }}>
  <Druck testID="instants-filter" accessibilityRole="button"
    accessibilityState={{ selected: gefiltert, disabled: filterGesperrt }}
    accessibilityHint={gefiltert ? 'Alle Chats anzeigen' : 'Nur Absender ungeöffneter Instants anzeigen'}
    disabled={filterGesperrt} style={[styles.knopf, gefiltert && { backgroundColor: colors.brand }, { flex: 1 }]}
    onPress={onFilter}><Text style={{ color: gefiltert ? colors.white : colors.text }}>{filterText}</Text></Druck>
  <Druck testID="instants-postfach" accessibilityRole="button" style={styles.knopf}
    onPress={() => { setOffen(true); void laden(); }}><Text style={{ color: colors.text }}>Instants öffnen</Text></Druck>
  <SheetRahmen visible={offen} title="Instants" onClose={schliessen} hoch>
   <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
    <Text style={{ color: colors.text }}>{I.HINWEIS}</Text>
    {!!fehler && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{fehler}</Text>}
    {postfach.fehler && <Text accessibilityRole="alert" style={{ color: colors.danger }}>Empfangene Instants konnten nicht geladen werden.</Text>}
    {bild ? <><Image source={{ uri: bild.uri }} style={{ height: 420, width: '100%' }} resizeMode="contain" onLoad={() => void gesehen()} onError={() => { setBild(null); setFehler('Das Foto konnte nicht geladen werden.'); }}/><Text style={{ color: colors.text }}>{bild.text}</Text><Druck testID="instant-bild-schliessen" style={styles.knopf} onPress={bildSchliessen}><Text style={{ color: colors.text }}>Bild schließen</Text></Druck></> : mitteilungsziel ? <>
     <Druck style={styles.knopf} disabled={busy} onPress={() => void ansehen(mitteilungsziel)}>
      <Text style={{ color: colors.text }}>Diesen Instant einmal ansehen</Text>
     </Druck>
     <Druck style={styles.knopf} disabled={busy} onPress={() => { setMitteilungsziel(null); void laden(); }}>
      <Text style={{ color: colors.text }}>Alle Instants</Text>
     </Druck>
    </> : <>
     <Druck style={styles.knopf} onPress={() => setFreunde(true)}><Text style={{ color: colors.text }}>Enge Freunde bearbeiten · {anzahl === null ? (anzahlLaden ? 'Wird geladen …' : 'derzeit nicht verfügbar') : anzahl}</Text></Druck>
     <Text style={{ color: colors.text }}>An deine Liste · {anzahl === null ? (anzahlLaden ? 'Wird geladen …' : 'derzeit nicht verfügbar') : `${anzahl} ${anzahl === 1 ? 'Person' : 'Personen'}`}</Text>
     {kamera ? <><CameraView ref={cam} style={{ height: 320 }} pictureSize={groesse || undefined} onCameraReady={async () => { const g = I.kameragroesse(await cam.current?.getAvailablePictureSizesAsync() || []); setGroesse(g); if (!g)
            setFehler('Keine Kameraauflösung bis 1080 Pixel verfügbar.'); }}/><Druck disabled={busy || !groesse} style={styles.knopf} onPress={() => void knipsen()}><Text style={{ color: colors.text }}>Foto aufnehmen</Text></Druck></> : foto ? <><Image source={{ uri: foto }} style={{ height: 240, width: '100%' }} resizeMode="contain"/><TextInput style={styles.feld} value={text} onChangeText={setText} maxLength={I.TEXT_MAX} placeholder="Bildunterschrift (freiwillig)"/><Druck disabled={busy} style={styles.knopf} onPress={() => void senden()}><Text style={{ color: colors.text }}>Instant senden</Text></Druck><Druck style={styles.knopf} onPress={() => void aufnehmen()}><Text style={{ color: colors.text }}>Neu aufnehmen</Text></Druck></> : <Druck disabled={anzahl === null || anzahl < 1 || busy} style={styles.knopf} onPress={() => void aufnehmen()}><Text style={{ color: colors.text }}>Instant aufnehmen</Text></Druck>}
     {postfach.liste?.map(i => <Druck key={i.id} disabled={busy} style={styles.knopf} onPress={() => void ansehen(i.id)}><Text style={{ color: colors.text }}>{i.name} · Einmal ansehen</Text></Druck>)}
     {postfach.liste?.length === 0 && <Text style={{ color: colors.text }}>Keine ungeöffneten Instants.</Text>}
     {eigene.map(i => <Druck key={i.id} disabled={busy} style={styles.knopf} onPress={async () => { if (supabase) {
            try {
                await D.zurueckziehen(supabase, i.id);
                await laden();
            }
            catch {
                setFehler('Zurückziehen fehlgeschlagen.');
            }
        } }}><Text style={{ color: colors.text }}>Gesendet: {i.text || 'Foto'} · Zurückziehen</Text></Druck>)}
     {mehrEigene && <Druck disabled={busy} style={styles.knopf} onPress={() => void eigeneNachladen()}><Text style={{ color: colors.text }}>Weitere gesendete Instants</Text></Druck>}
    </>}
   </ScrollView>
  </SheetRahmen>
  <EngeFreundeSheet visible={freunde} onClose={() => { setFreunde(false); void laden(); }}/>
 </View>;
}
