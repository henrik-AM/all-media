/**
 * Wo der geheime Chat-Schlüssel liegt — Browser: localStorage.
 *
 * Dieselben Fächer wie die alte Website (web/public/krypto.js):
 *   allmedia.krypto.geheim.<konto> / allmedia.krypto.geraet.<konto>
 *   und das Altfach ohne Konto. Wert jeweils der rohe Text.
 * So liest die Web-App auf all-media.app die Chats, die ein Nutzer vorher
 * in der alten Website verschlüsselt hat — dieselbe Herkunft, derselbe Speicher.
 *
 * expo-secure-store ist im Browser leer; ohne diese Datei meldete krypto.ts
 * „Gerätschlüssel nicht verfügbar“ und jeder verschlüsselte Chat bliebe zu.
 *
 * Schwächer als die Schlüsselkette — wie auf der alten Website auch
 * (Begründung dort im Kopf von web/public/krypto.js).
 */

/** Wie die alte Website: art 'web' (upsert auf user_id+geraet behält die Zeile). */
export const GERAETEART: 'app' | 'web' = 'web';

export async function fachLesen(name: string): Promise<string | null> {
  return window.localStorage.getItem(name);
}

export async function fachSchreiben(name: string, wert: string): Promise<void> {
  window.localStorage.setItem(name, wert);
}
