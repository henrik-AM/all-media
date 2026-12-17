import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useSupabase } from '../contexts/SupabaseContext';
import { useDaten } from '../contexts/DatenContext';
import { D, instantBild, instantSenden } from '../lib/instants';
import * as I from '../../gemeinsam/instants';
import { Person, Instant } from '../../gemeinsam/instantsdaten';
import { useFarbthema, colors, themenStyles } from '../constants/design';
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
    useEffect(() => {
        if (!visible || !supabase || !ichId)
            return;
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
   {!!fehler && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{fehler}</Text>}
   {laden && <Text style={{ color: colors.text }}>Wird geladen …</Text>}
   {daten.freunde.map(p => <Druck key={p.id} disabled={laden} style={styles.knopf} onPress={() => setzen(p.id, false)} accessibilityLabel={`${p.name} entfernen`}><Text style={{ color: colors.text }}>{p.name} · Entfernen</Text></Druck>)}
   {daten.vorschlaege.filter(p => !ids.has(p.id)).map(p => <Druck key={p.id} disabled={laden} style={styles.knopf} onPress={() => setzen(p.id, true)} accessibilityLabel={`${p.name} hinzufügen`}><Text style={{ color: colors.text }}>{p.name} · Hinzufügen</Text></Druck>)}
  </ScrollView>
 </SheetRahmen>;
}
export function InstantsBereich({ sprung, onSprungFertig }: {
    sprung?: string | null;
    onSprungFertig?: (sprung: string) => void;
}) {
  useFarbthema();
    const { supabase } = useSupabase();
    const { ichId } = useDaten();
    const [offen, setOffen] = useState(false), [freunde, setFreunde] = useState(false), [kamera, setKamera] = useState(false);
    const [postfachGeladen, setPostfachGeladen] = useState(false);
    const [mitteilungsziel, setMitteilungsziel] = useState<string | null>(null);
    const [ungeoeffnet, setUngeoeffnet] = useState<number | null>(null);
    const [mehrPostfach, setMehrPostfach] = useState(false), [mehrEigene, setMehrEigene] = useState(false);
    const [postfach, setPostfach] = useState<Instant[]>([]), [eigene, setEigene] = useState<Instant[]>([]), [anzahl, setAnzahl] = useState<number | null>(null);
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
        setPostfach([]);
        setPostfachGeladen(false);
        setMehrPostfach(false);
        setAnzahl(null);
        setAnzahlLaden(true);
        try {
        const [p, e, z] = await Promise.all([D.postfach(supabase), D.eigene(supabase, ichId), D.empfaengerzahl(supabase)]);
        if (!Number.isInteger(z) || z < 0) throw new Error('Listengröße nicht verfügbar.');
        setPostfach(p || []);
        setPostfachGeladen(true);
        setMehrPostfach(p.length === 50);
        setMehrEigene(e.length === 50);
        void standLaden();
        setEigene(e || []);
        setAnzahl(z);
        setFehler('');
    }
    catch {
        setAnzahl(null);
        setFehler('Instants konnten nicht geladen werden.');
    } finally { setAnzahlLaden(false); } };
    const standLaden = async () => {
        if (!supabase) return;
        try { const z = await D.stand(supabase); if (!Number.isInteger(z) || z < 0) throw new Error(); setUngeoeffnet(z); }
        catch { setUngeoeffnet(null); }
    };
    useEffect(() => { void standLaden(); const t = setInterval(() => { if (AppState.currentState === 'active')
        void standLaden(); }, 30000); const a = AppState.addEventListener('change', s => { if (s === 'active')
        void standLaden(); }); return () => { clearInterval(t); a.remove(); }; }, [supabase, ichId]);
    const sprungVerarbeitet = useRef<string | null>(null);
    useEffect(() => {
        if (!sprung) { sprungVerarbeitet.current = null; return; }
        if (sprungVerarbeitet.current === sprung) return;
        sprungVerarbeitet.current = sprung;
        setMitteilungsziel(sprung);
        setFehler('');
        setOffen(true);
        onSprungFertig?.(sprung);
    }, [sprung, onSprungFertig]);
    const nachladen = async (art: 'postfach' | 'eigene') => {
        if (!supabase || busy) return;
        setBusy(true);
        try {
            if (art === 'postfach') {
                const p = await D.postfach(supabase, postfach.length);
                setPostfach(v => [...v, ...p.filter(i => !v.some(a => a.id === i.id))]); setMehrPostfach(p.length === 50);
            } else {
                const p = await D.eigene(supabase, ichId, eigene.length);
                setEigene(v => [...v, ...p.filter(i => !v.some(a => a.id === i.id))]); setMehrEigene(p.length === 50);
            }
        } catch { setFehler('Weitere Instants konnten nicht geladen werden.'); }
        finally { setBusy(false); }
    };
    const schliessen = () => {
        if (bildAbruf.current) {
            bildAbruf.current = null;
            setBusy(false);
        }
        setMitteilungsziel(null);
        setKamera(false);
        setFoto(null);
        setBild(null);
        setOffen(false);
        void standLaden();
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
            if (bildAbruf.current === abruf) setFehler('Instant nicht mehr verfügbar.');
        } finally {
            if (bildAbruf.current === abruf) {
                bildAbruf.current = null;
                setBusy(false);
            }
        }
    };
    const konsumiert = useRef(new Set<string>());
    const gesehen = async () => { if (!supabase || !bild || konsumiert.current.has(bild.id))
        return; konsumiert.current.add(bild.id); try {
        if (!await D.oeffnen(supabase, bild.id))
            throw new Error();
        if (mitteilungsziel) await standLaden();
        else await laden();
    }
    catch {
        setBild(null);
        setFehler('Instant konnte nicht als geöffnet bestätigt werden.');
    } };
    const bildSchliessen = () => {
        setBild(null);
        if (!mitteilungsziel) return;
        setMitteilungsziel(null);
        void laden();
    };
    return <View style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
  <Druck style={styles.knopf} onPress={() => { setOffen(true); void laden(); }} accessibilityLabel="Instants öffnen"><Text style={{ color: colors.text }}>Instants · {ungeoeffnet === null ? 'derzeit nicht verfügbar' : `${ungeoeffnet} ungeöffnet`}</Text></Druck>
  <SheetRahmen visible={offen} title="Instants" onClose={schliessen} hoch>
   <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
    <Text style={{ color: colors.text }}>{I.HINWEIS}</Text>
    {!!fehler && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{fehler}</Text>}
    {bild ? <><Image source={{ uri: bild.uri }} style={{ height: 420, width: '100%' }} resizeMode="contain" onLoad={() => void gesehen()} onError={() => { setBild(null); setFehler('Das Foto konnte nicht geladen werden.'); }}/><Text style={{ color: colors.text }}>{bild.text}</Text><Druck style={styles.knopf} onPress={bildSchliessen}><Text style={{ color: colors.text }}>Bild schließen</Text></Druck></> : mitteilungsziel ? <>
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
     {postfach.map(i => <Druck key={i.id} disabled={busy} style={styles.knopf} onPress={() => void ansehen(i.id)}><Text style={{ color: colors.text }}>{i.name} · Einmal ansehen</Text></Druck>)}
     {mehrPostfach && <Druck disabled={busy} style={styles.knopf} onPress={() => void nachladen('postfach')}><Text style={{ color: colors.text }}>Weitere empfangene Instants</Text></Druck>}
     {postfachGeladen && !postfach.length && <Text style={{ color: colors.text }}>Keine ungeöffneten Instants.</Text>}
     {eigene.map(i => <Druck key={i.id} disabled={busy} style={styles.knopf} onPress={async () => { if (supabase) {
            try {
                await D.zurueckziehen(supabase, i.id);
                await laden();
            }
            catch {
                setFehler('Zurückziehen fehlgeschlagen.');
            }
        } }}><Text style={{ color: colors.text }}>Gesendet: {i.text || 'Foto'} · Zurückziehen</Text></Druck>)}
     {mehrEigene && <Druck disabled={busy} style={styles.knopf} onPress={() => void nachladen('eigene')}><Text style={{ color: colors.text }}>Weitere gesendete Instants</Text></Druck>}
    </>}
   </ScrollView>
  </SheetRahmen>
  <EngeFreundeSheet visible={freunde} onClose={() => { setFreunde(false); void laden(); }}/>
 </View>;
}
