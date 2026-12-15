/*
 * Dateien im Browser weitergeben (Paket B Teil 2, 15.12.2026).
 *
 * In der App schreiben ChatSicherungSheet, DatenexportSheet und
 * useAktionen.medienSichern eine Datei in den Cache (expo-file-system) und
 * oeffnen das Teilen-Blatt (expo-sharing). Im Browser gibt es beides nicht:
 * expo-file-system ist dort leer, expo-sharing teilt nur eine Adresse, keine
 * Datei, und fehlt im Desktop-Chrome ganz. Die Aufrufer zweigen deshalb mit
 * `Platform.OS === 'web'` hierher ab; der App-Weg bleibt unberuehrt.
 *
 * Verhalten:
 *  - Handy-Browser (grober Zeiger) mit Datei-Teilen: Teilen-Blatt mit der
 *    Datei — dort gibt es „In Dateien sichern".
 *  - sonst, oder wenn der Browser das Teilen ablehnt (die Nutzergeste ist
 *    nach den awaits oft verfallen → NotAllowedError): Download per
 *    <a download>, wie ueberall auf der alten Website.
 *  - Abbruch im Teilen-Blatt: nichts weiter.
 */
export type Weitergabe = 'geteilt' | 'geladen' | 'abgebrochen';

function herunterladen(datei: Blob, name: string) {
  const adresse = URL.createObjectURL(datei);
  const a = document.createElement('a');
  a.href = adresse;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Erst nach dem Klick freigeben, sonst bricht der Download in manchen Browsern ab.
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
}

export async function dateiWeitergeben(
  inhalt: BlobPart,
  name: string,
  typ = 'application/octet-stream'
): Promise<Weitergabe> {
  const blob = new Blob([inhalt], { type: typ });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const handy = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (handy && typeof nav.share === 'function' && typeof File === 'function') {
    const datei = new File([blob], name, { type: typ });
    if (nav.canShare?.({ files: [datei] })) {
      try {
        await nav.share({ files: [datei] });
        return 'geteilt';
      } catch (e: any) {
        if (e?.name === 'AbortError') return 'abgebrochen';
        // NotAllowedError, TypeError …: herunterladen geht immer.
      }
    }
  }
  herunterladen(blob, name);
  return 'geladen';
}
