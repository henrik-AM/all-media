/** Typen zu konto-loeschen.js. */
export const WORT: string;
export const GRUENDE: Record<string, string>;
export const HINWEIS: string;
export function fehltFunktion(fehler: { code?: string; message?: string } | null | undefined): boolean;
export function grundText(grund: string): string;
/** Braucht das Blatt nach diesem Grund das Feld für den Zwei-Faktor-Code? */
export function brauchtCode(grund: string): boolean;
export interface LoeschSchritte {
  /** Ein Text ist der Grund: 'captcha', 'zwei_faktor', 'zwei_faktor_falsch', 'netz'. */
  passwortPruefen(passwort: string, code?: string): Promise<boolean | string>;
  probe(): Promise<{ data: { ok: boolean; grund?: string } | null; error: any }>;
  loeschen(wort: string): Promise<{ data: { ok: boolean; grund?: string } | null; error: any }>;
  /** Stößt den Server an, vorgemerkte Dateien zu entfernen (Schema 177). Wird nicht abgewartet. */
  aufraeumen?(): Promise<unknown> | void;
  abmelden(): Promise<void>;
}
/** Die Schritte mit einem supabase-js-Client (App und Website). `abmelden` nimmt das Konto auch aus der Kontoliste. */
export function schritteFuer(
  client: any,
  email: string | null | undefined,
  abmelden: () => Promise<void>,
  /** Fahrplan C5/C6: Captcha-Token holen; undefined = keins eingerichtet, wirft bei Abbruch. */
  captchaHolen?: () => Promise<string | undefined>,
  aufraeumen?: () => Promise<unknown> | void
): LoeschSchritte;
export function ablauf(
  passwort: string,
  schritte: LoeschSchritte,
  /** Zwei-Faktor-Code, nötig nach grund 'zwei_faktor'. */
  code?: string
): Promise<{ ok: true } | { ok: false; grund: string; text: string }>;
