import { WEBSITE } from '../../gemeinsam/erstellen';

export async function einladungImBrowser() {
  const daten = { title: 'Freunde einladen', url: WEBSITE };
  if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(daten))) {
    try {
      await navigator.share(daten);
      return false;
    } catch (fehler) {
      if (fehler instanceof Error && fehler.name === 'AbortError') return false;
    }
  }
  await navigator.clipboard.writeText(WEBSITE);
  return true;
}
