import { useEffect, useRef } from 'react';
import { NAV, defaultSub } from '../constants/navigation';
import { codeAus } from '../../gemeinsam/erstellen';
import { zielAus } from '../../gemeinsam/teilen-links';
import type { BrowserAnsicht, BrowserZiel } from './browserNavigation';

export function browserTab() {
  const params = new URLSearchParams(location.search);
  const bereich = NAV.find(({ key }) => key === params.get('bereich'));
  if (!bereich || location.pathname !== '/') return null;
  const sub = bereich.subs.find(({ key }) => key === params.get('ansicht'));
  return { area: bereich.key, sub: sub?.key ?? defaultSub[bereich.key] };
}

export function browserZiel(): BrowserZiel | null {
  const teilen = zielAus(location.pathname, location.search);
  if (teilen) return teilen;
  if (location.pathname !== '/') return null;
  const params = new URLSearchParams(location.search);
  const legacyCode = params.get('code');
  const einladung = codeAus(location.search) ?? (legacyCode && /^[a-z2-9]{16,32}$/i.test(legacyCode) ? legacyCode.toLowerCase() : null);
  if (einladung) return { art: 'einladung', id: einladung };
  const id = params.get('beitrag');
  return id && /^[\w-]{1,100}$/.test(id) ? { art: 'beitrag', id } : null;
}

export function browserZielEntfernen(ziel: BrowserZiel) {
  if (ziel.art !== 'einladung') return;
  const url = new URL(location.href);
  url.searchParams.delete(ziel.art);
  url.searchParams.delete('code');
  // Einladungen werden serverseitig eingelöst. Beim Neuladen nicht erneut annehmen.
  history.replaceState(history.state, '', url);
}

function ansichtPfad<T>({ area, sub }: BrowserAnsicht<T>) {
  const url = new URL(location.href);
  url.pathname = '/';
  for (const art of ['profil', 'story', 'beitrag', 'einladung']) url.searchParams.delete(art);
  url.searchParams.set('bereich', area);
  url.searchParams.set('ansicht', sub);
  return url.pathname + url.search + url.hash;
}

interface Eintrag<T> {
  stand: BrowserAnsicht<T>;
  /** Nummer des Eintrags, von dem aus dieser geöffnet wurde. */
  vorher: number;
}

const schluesselVon = <T,>(a: BrowserAnsicht<T>) => `${a.area}/${a.sub}/${a.overlaySchluessel}`;

/** So lange warten wir höchstens darauf, dass der Browser einen Schritt zurückgeht. */
const ZURUECK_FRIST = 1000;

/**
 * Hält den Verlauf des Browsers und die offene Ansicht zusammen.
 *
 * Kasten M23-1: der Zurück-Pfeil der App geht im Verlauf wirklich einen
 * Schritt zurück. Vorher legte er einen neuen Eintrag an; das Zurück des
 * Browsers führte danach wieder in die Ansicht, die man gerade verlassen hatte.
 */
export function useBrowserNavigation<T>(
  ansicht: BrowserAnsicht<T>,
  anwenden: (ansicht: BrowserAnsicht<T>) => void,
) {
  // Persönliche Inhalte bleiben im Arbeitsspeicher dieser Sitzung.
  const durchlauf = useRef(Math.random().toString(36));
  const eintraege = useRef(new Map<number, Eintrag<T>>());
  const nummer = useRef(0);
  /** Der Eintrag, auf dem wir stehen. */
  const stelle = useRef(0);
  /** Läuft gerade ein von uns ausgelöster Schritt zurück? */
  const unterwegs = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aktuell = useRef(ansicht);
  const anwendenRef = useRef(anwenden);
  const schluessel = schluesselVon(ansicht);
  aktuell.current = ansicht;
  anwendenRef.current = anwenden;

  const abgleichen = useRef(() => {
    if (unterwegs.current) return; // danach noch einmal, siehe `angekommen`
    const stand = aktuell.current;
    const hier = eintraege.current.get(stelle.current);
    if (hier && schluesselVon(hier.stand) === schluesselVon(stand)) {
      hier.stand = stand;
      return;
    }
    const davor = hier && eintraege.current.get(hier.vorher);
    if (hier && davor && schluesselVon(davor.stand) === schluesselVon(stand)) {
      davor.stand = stand;
      stelle.current = hier.vorher;
      unterwegs.current = setTimeout(angekommen.current, ZURUECK_FRIST);
      history.back();
      return;
    }
    const erster = nummer.current === 0;
    const link = browserZiel();
    const nr = ++nummer.current;
    eintraege.current.set(nr, { stand, vorher: stelle.current });
    if (eintraege.current.size > 200) eintraege.current.delete(nr - 200);
    stelle.current = nr;
    const zustand = { allMedia: durchlauf.current, nr };
    if (erster) {
      history.replaceState(zustand, '', link ? location.href : ansichtPfad(stand));
    } else {
      history.pushState(zustand, '', ansichtPfad(stand));
    }
  });
  const angekommen = useRef(() => {
    if (unterwegs.current) clearTimeout(unterwegs.current);
    unterwegs.current = null;
    // Inzwischen kann weitergetippt worden sein.
    abgleichen.current();
  });

  useEffect(() => {
    const zurueck = (event: PopStateEvent) => {
      // Unser eigener Schritt: die Ansicht steht schon.
      if (unterwegs.current) return angekommen.current();
      const eigen = event.state?.allMedia === durchlauf.current;
      const nr: number = eigen ? event.state.nr : 0;
      const eintrag = eigen ? eintraege.current.get(nr) : null;
      const tab = browserTab();
      const ziel = eintrag?.stand ?? {
        ...(tab ?? { area: 'messenger' as const, sub: defaultSub.messenger }),
        overlay: null as T,
        overlaySchluessel: '',
        beitrag: null,
        davor: null,
        settingsVon: null,
      };
      if (!eintrag) eintraege.current.set(nr, { stand: ziel, vorher: -1 });
      stelle.current = nr;
      anwendenRef.current(ziel);
    };
    window.addEventListener('popstate', zurueck);
    return () => {
      window.removeEventListener('popstate', zurueck);
      if (unterwegs.current) clearTimeout(unterwegs.current);
    };
  }, []);

  // Ohne Abhängigkeiten: auch wenn sich nur der Inhalt der offenen Ansicht
  // ändert (Anfrage angenommen), soll der Verlauf den neuen Stand kennen.
  useEffect(() => abgleichen.current());
}
