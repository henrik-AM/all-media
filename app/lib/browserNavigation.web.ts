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

export function useBrowserNavigation<T>(
  ansicht: BrowserAnsicht<T>,
  anwenden: (ansicht: BrowserAnsicht<T>) => void,
) {
  // Persönliche Inhalte bleiben im Arbeitsspeicher dieser Sitzung.
  const durchlauf = useRef(Math.random().toString(36));
  const eintraege = useRef(new Map<number, BrowserAnsicht<T>>());
  const nummer = useRef(0);
  const aktuell = useRef(ansicht);
  const anwendenRef = useRef(anwenden);
  const ausVerlauf = useRef<string | null>(null);
  const schluessel = `${ansicht.area}/${ansicht.sub}/${ansicht.overlaySchluessel}`;
  aktuell.current = ansicht;
  anwendenRef.current = anwenden;

  useEffect(() => {
    const zurueck = (event: PopStateEvent) => {
      const stand = event.state?.allMedia === durchlauf.current
        ? eintraege.current.get(event.state.nr)
        : null;
      const tab = browserTab();
      const ziel = stand ?? {
        ...(tab ?? { area: 'messenger' as const, sub: defaultSub.messenger }),
        overlay: null as T,
        overlaySchluessel: '',
        beitrag: null,
      };
      ausVerlauf.current = `${ziel.area}/${ziel.sub}/${ziel.overlaySchluessel}`;
      anwendenRef.current(ziel);
    };
    window.addEventListener('popstate', zurueck);
    return () => window.removeEventListener('popstate', zurueck);
  }, []);

  useEffect(() => {
    const erster = nummer.current === 0;
    const ausHistorie = ausVerlauf.current === schluessel;
    ausVerlauf.current = null;
    if (!erster && ausHistorie) return;
    const stand = aktuell.current;
    const link = browserZiel();
    const nr = ++nummer.current;
    eintraege.current.set(nr, stand);
    if (eintraege.current.size > 200) eintraege.current.delete(nr - 200);
    const zustand = { allMedia: durchlauf.current, nr };
    if (erster) {
      history.replaceState(zustand, '', link ? location.href : ansichtPfad(stand));
    } else {
      history.pushState(zustand, '', ansichtPfad(stand));
    }
  }, [schluessel]);
}
