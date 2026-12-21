/**
 * Captcha für die App — Fahrplan Mail/Captcha C6 (Entwurf 19.11.2026).
 *
 * captchaHolen() → Promise<string | undefined>
 *   - undefined: kein Captcha eingerichtet (Server meldet keinen
 *     turnstileSiteKey) — die Anmeldung läuft wie bisher.
 *   - string:    frisches Turnstile-Token für genau EINEN Auth-Aufruf.
 *   - wirft:     CaptchaAbbruch bei Abbruch oder wenn nichts angezeigt werden kann.
 *
 * Turnstile läuft nativ nicht, nur in einer Webansicht (so von Cloudflare
 * vorgesehen). Die App öffnet dafür die Seite /captcha des eigenen Servers
 * in components/CaptchaHost.tsx — dieselbe Seite, die die Website im
 * Rahmen zeigt (web/server/app.js). Gegenstück: web/public/captcha.js.
 */

import { medienServerBasis } from './medien';

export class CaptchaAbbruch extends Error {
  constructor(text = 'Sicherheitsprüfung abgebrochen.') {
    super(text);
    this.name = 'CaptchaAbbruch';
  }
}

type Anzeiger = (adresse: string, sitekey: string) => Promise<string | undefined>;
let anzeiger: Anzeiger | null = null;
let schluessel: string | null = null; // null = noch nicht gefragt, '' = aus
let eingebacken = '';

/*
 * Öffentlicher Turnstile-Sitekey (steht ohnehin in jeder ausgelieferten Seite).
 * Bis 21.12.2026 kannte die native App ihn nur über /api/konfiguration.
 * Scheiterte diese Abfrage (Netz, Render wacht auf), lief die Anmeldung ohne
 * Token los und Supabase lehnte ab: „no captcha_token found“ (Fotoordner
 * 21.12.). CaptchaHost.tsx backt ihn deshalb ein. Ist das Captcha auf dem
 * Server aus, meldet die /captcha-Seite „captcha-aus“ und es geht ohne weiter.
 * Nicht im Web-Host: dort rendert das Widget direkt, ohne „captcha-aus“-Weg.
 */
export const STANDARD_SITE_KEY = '0x4AAAAAAGmt3DcGz--Nohxc';

/** CaptchaHost meldet sich hier an, solange er eingehängt ist. */
export function captchaAnzeigerSetzen(fn: Anzeiger | null) {
  anzeiger = fn;
}

/*
 * Website aus der App (Paket B, 15.12.2026): CaptchaHost.web.tsx gibt den beim
 * Bauen eingebackenen Schlüssel (EXPO_PUBLIC_TURNSTILE_SITE_KEY) hierher. Dann
 * fragt die Anmeldung nicht erst den Render-Server (/api/konfiguration), der
 * nach 15 min Ruhe ~13 s zum Aufwachen braucht. Ohne Wert bleibt alles wie bisher.
 */
export function captchaSchluesselEinbacken(sk: string) {
  eingebacken = String(sk || '').trim();
}

async function eingerichtet(): Promise<string> {
  if (eingebacken) return eingebacken;
  if (schluessel !== null) return schluessel;
  try {
    const antwort = await fetch(`${medienServerBasis()}/api/konfiguration`);
    const konfig = await antwort.json();
    const sk: string = typeof konfig?.turnstileSiteKey === 'string' ? konfig.turnstileSiteKey : '';
    schluessel = sk;
    return sk;
  } catch {
    // Nicht merken — beim nächsten Versuch noch einmal fragen. Ohne Antwort
    // kein Token: ist das Captcha in Supabase an, meldet Supabase das selbst.
    return '';
  }
}

/** Nur für Einheitentests. */
export function _captchaZuruecksetzen() {
  schluessel = null;
  anzeiger = null;
  eingebacken = '';
}

export async function captchaHolen(): Promise<string | undefined> {
  const sk = await eingerichtet();
  if (!sk) return undefined;
  if (!anzeiger) throw new CaptchaAbbruch('Die Sicherheitsprüfung kann gerade nicht angezeigt werden.');
  const token = await anzeiger(`${medienServerBasis()}/captcha`, sk);
  if (token === undefined && !eingebacken) schluessel = ''; // Seite meldet „captcha-aus"
  return token;
}
