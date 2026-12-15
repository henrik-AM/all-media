import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Modal } from './SperrModal';
import { Druck } from './Druck';
import { CaptchaAbbruch, captchaAnzeigerSetzen, captchaSchluesselEinbacken } from '../lib/captcha';
import { colors, radius, spacing, typography } from '../constants/design';

/*
 * Browser-Fassung von CaptchaHost.tsx (Website aus der App, Paket B, 15.12.2026).
 *
 * In der App läuft Turnstile in einer WebView mit der Seite /captcha des
 * Render-Servers. Im Browser gibt es keine WebView (react-native-webview:
 * „does not support platform“) — und eine braucht es auch nicht: das Widget
 * kommt hier direkt in die Seite, so wie Cloudflare es vorsieht.
 *
 * Schlüssel: EXPO_PUBLIC_TURNSTILE_SITE_KEY, beim Bauen eingebacken
 * (Henriks Entscheidung 4, 14.12.2026). Ohne Wert fragt lib/captcha.ts wie
 * bisher /api/konfiguration. Der Schlüssel ist öffentlich (steht in jeder Seite).
 * Turnstile prüft die Adresse: er gilt nur auf den bei Cloudflare
 * eingetragenen Hostnamen (all-media.app).
 *
 * Für die Seite heißt das: Content-Security-Policy muss
 * https://challenges.cloudflare.com als script-src und frame-src erlauben.
 *
 * Die Zustandslogik (Host an der Wurzel, Schicht im obersten Blatt) ist
 * dieselbe wie in CaptchaHost.tsx, damit Blätter unverändert bleiben.
 */
const SCHLUESSEL = (process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
const SKRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Offen = { adresse: string; sitekey: string; fertig: (t: string | undefined) => void; fehler: (e: Error) => void };

let aktuell: Offen | null = null;
const hoerer = new Set<() => void>();
let ebenen: number[] = [];
let naechsteEbene = 1;
const melden = () => hoerer.forEach((f) => f());

function setzen(o: Offen | null) {
  aktuell = o;
  melden();
}

captchaSchluesselEinbacken(SCHLUESSEL);
captchaAnzeigerSetzen(
  (adresse, sitekey) =>
    new Promise<string | undefined>((fertig, fehler) => {
      aktuell?.fehler(new CaptchaAbbruch());
      setzen({ adresse, sitekey, fertig, fehler });
    })
);

function useStand() {
  const [, neu] = useState(0);
  useEffect(() => {
    const f = () => neu((n) => n + 1);
    hoerer.add(f);
    return () => {
      hoerer.delete(f);
    };
  }, []);
  return { offen: aktuell, ebenen };
}

/** Gleiche Prüfung wie in CaptchaHost.tsx — hier ohne Nutzen, aber dieselbe Schnittstelle. */
export function nachrichtVonCaptchaSeite(url: string, herkunft: string): boolean {
  if (url === herkunft) return true;
  return url === herkunft + '/captcha' || url.startsWith(herkunft + '/captcha?') || url.startsWith(herkunft + '/captcha#');
}

type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let skriptLaeuft: Promise<Turnstile> | null = null;
function turnstileLaden(): Promise<Turnstile> {
  const w = window as unknown as { turnstile?: Turnstile };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  if (skriptLaeuft) return skriptLaeuft;
  skriptLaeuft = new Promise<Turnstile>((fertig, fehler) => {
    const el = document.createElement('script');
    el.src = SKRIPT;
    el.async = true;
    el.onload = () => (w.turnstile ? fertig(w.turnstile) : fehler(new Error('Turnstile fehlt')));
    el.onerror = () => fehler(new Error('Turnstile nicht erreichbar'));
    document.head.appendChild(el);
  });
  // Ein Fehlschlag (offline) darf den nächsten Versuch nicht blockieren.
  skriptLaeuft.catch(() => {
    skriptLaeuft = null;
  });
  return skriptLaeuft;
}

function Pruefung({ offen }: { offen: Offen }) {
  const flaeche = useRef<any>(null); // react-native-web: DOM-Element
  const [hinweis, setHinweis] = useState('');

  const schliessen = () => {
    if (aktuell === offen) setzen(null);
  };
  const abbrechen = () => {
    offen.fehler(new CaptchaAbbruch());
    schliessen();
  };

  useEffect(() => {
    let weg = false;
    let widget: string | null = null;
    let ts: Turnstile | null = null;
    turnstileLaden()
      .then((t) => {
        if (weg) return;
        ts = t;
        // react-native-web: die Ref einer View ist das DOM-Element.
        const el = flaeche.current as unknown as HTMLElement | null;
        if (!el) return;
        widget = t.render(el, {
          sitekey: offen.sitekey, // eingebacken oder (ohne Build-Wert) von /api/konfiguration
          language: 'de',
          callback: (token: string) => {
            if (weg || !token) return;
            offen.fertig(token);
            schliessen();
          },
          'error-callback': () => {
            // Offen lassen: das Widget bietet selbst einen neuen Versuch an.
            setHinweis('Die Sicherheitsprüfung hat nicht geklappt. Bitte noch einmal versuchen.');
          },
          'expired-callback': () => setHinweis('Abgelaufen – bitte noch einmal bestätigen.'),
        });
      })
      .catch(() => {
        if (!weg) setHinweis('Die Sicherheitsprüfung lädt gerade nicht. Bitte prüfe deine Verbindung.');
      });
    return () => {
      weg = true;
      if (ts && widget) {
        try {
          ts.remove(widget);
        } catch {}
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen]);

  return (
    <View style={styles.huelle} testID="captcha-pruefung">
      <View style={styles.karte}>
        <Text style={styles.titel}>Sicherheitsprüfung</Text>
        <View ref={flaeche} style={styles.widget} testID="captcha-widget" />
        {hinweis ? <Text style={styles.hinweis}>{hinweis}</Text> : null}
        <Druck onPress={abbrechen} style={styles.knopf} accessibilityRole="button" accessibilityLabel="Abbrechen">
          <Text style={styles.knopfText}>Abbrechen</Text>
        </Druck>
      </View>
    </View>
  );
}

/** Einmal an der App-Wurzel: zeigt die Prüfung, solange kein Blatt offen ist. */
export function CaptchaHost() {
  const { offen, ebenen: offeneBlaetter } = useStand();
  if (!offen || offeneBlaetter.length > 0) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { offen.fehler(new CaptchaAbbruch()); setzen(null); }}>
      <Pruefung offen={offen} />
    </Modal>
  );
}

/** In jedem Blatt: zeigt die Prüfung, wenn dieses Blatt oben liegt. */
export function CaptchaSchicht() {
  const [id] = useState(() => naechsteEbene++);
  useEffect(() => {
    ebenen = [...ebenen, id];
    melden();
    return () => {
      ebenen = ebenen.filter((e) => e !== id);
      melden();
    };
  }, [id]);
  const { offen, ebenen: liste } = useStand();
  if (!offen || liste[liste.length - 1] !== id) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.schicht]}>
      <Pruefung offen={offen} />
    </View>
  );
}

const styles = StyleSheet.create({
  huelle: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  karte: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  titel: { ...typography.body, fontWeight: '600', textAlign: 'center', color: '#111' },
  widget: { minHeight: 70, alignItems: 'center', justifyContent: 'center' },
  hinweis: { ...typography.body, color: '#555', textAlign: 'center' },
  knopf: { alignItems: 'center', paddingVertical: spacing.sm },
  knopfText: { ...typography.body, color: '#555' },
  schicht: { zIndex: 100, elevation: 100 },
});
