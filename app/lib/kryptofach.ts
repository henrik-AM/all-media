/**
 * Wo der geheime Chat-Schlüssel liegt — App: Schlüsselkette (expo-secure-store).
 *
 * Gegenstück im Browser: kryptofach.web.ts (localStorage, dieselben Fachnamen
 * wie die alte Website web/public/krypto.js). lib/krypto.ts rechnet, dieses
 * Modul speichert nur. Getrennt, weil eine krypto.web.ts die ganze krypto.ts
 * ersetzen würde (Metro wählt pro Datei) und die Rechnung dann doppelt stünde.
 */
import * as SecureStore from 'expo-secure-store';

/** So meldet sich dieses Gerät in krypto_schluessel.art (Schema 31: 'app' | 'web'). */
export const GERAETEART: 'app' | 'web' = 'app';

export function fachLesen(name: string): Promise<string | null> {
  return SecureStore.getItemAsync(name);
}

export function fachSchreiben(name: string, wert: string): Promise<void> {
  return SecureStore.setItemAsync(name, wert);
}
