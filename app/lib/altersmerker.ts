/**
 * Merkt sich auf dem Gerät, dass hier gerade ein Geburtsdatum unter der
 * Altersgrenze angegeben wurde (G15-2, A1, 23.12.2026).
 *
 * WARUM: Die Abfrage nach dem Alter muss neutral sein — der Hinweis auf die
 * Grenze kommt erst nach dem Absenden. Danach darf niemand einfach zurückgehen
 * und sich älter machen; ein neuer Versuch mit anderem Datum oder anderer
 * Landesvorwahl wird an die Eltern verwiesen.
 *
 * Gespeichert wird NUR der Ablaufzeitpunkt, kein Geburtsdatum: Vor der
 * Zustimmung der Eltern soll das Gerät nichts über das Kind festhalten.
 * 24 Stunden, weil Familien sich Geräte teilen und ein Tippfehler niemanden
 * dauerhaft aussperren darf. Wer den Speicher leert, umgeht das — die
 * verbindliche Prüfung bleibt in der Datenbank (Schema 52/58).
 */
import { useEffect, useState } from 'react';
import { sitzungsspeicher } from './sitzungsspeicher';

const SCHLUESSEL = 'all-media.eltern-noetig-bis';
const DAUER = 24 * 60 * 60 * 1000;
// Gilt auch, wenn der Gerätespeicher ausfällt, solange die App läuft.
let imSpeicher = 0;
const hoerer = new Set<(an: boolean) => void>();

export async function elternNoetigGemerkt(): Promise<boolean> {
  if (imSpeicher > Date.now() && imSpeicher <= Date.now() + DAUER) return true;
  try {
    const bis = Number(await sitzungsspeicher.getItem(SCHLUESSEL));
    // Weiter als eine Frist in der Zukunft: Uhr verstellt — nicht ewig sperren.
    return bis > Date.now() && bis <= Date.now() + DAUER;
  } catch {
    return false;
  }
}

export async function elternNoetigMerken(): Promise<void> {
  imSpeicher = Date.now() + DAUER;
  hoerer.forEach((h) => h(true));
  try {
    await sitzungsspeicher.setItem(SCHLUESSEL, String(imSpeicher));
  } catch {
    // Ohne Gerätespeicher gilt der Hinweis bis zum Beenden der App.
  }
}

/** true, sobald auf diesem Gerät ein Datum unter der Grenze abgeschickt wurde. */
export function useElternNoetig(): boolean {
  const [an, setAn] = useState(false);
  useEffect(() => {
    let da = true;
    const h = (wert: boolean) => da && setAn(wert);
    hoerer.add(h);
    void elternNoetigGemerkt().then((wert) => wert && h(true));
    return () => { da = false; hoerer.delete(h); };
  }, []);
  return an;
}
