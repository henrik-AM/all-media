/**
 * Typen zu krypto.js — die Rechenschicht der Ende-zu-Ende-Verschlüsselung.
 *
 * Bisher holte die App die Datei untypisiert mit `require` (app/lib/krypto.ts);
 * das bleibt so. Diese Datei beschreibt die Schnittstelle für Aufrufer, die
 * `typeof import('…/gemeinsam/krypto')` benutzen — seit Kasten RS 3 vor allem
 * `meldebeleg` und `belegPruefen`.
 */

export interface Verschluesselt {
  version: number;
  chiffre: string;
  nonce: string;
  absender: string;
  kuverts: { schluesselId: string; nonce: string; chiffre: string }[];
}

/** Kopf einer verschlüsselten Nachricht, wie ihn entschluesseln() braucht. */
export interface NachrichtKopf {
  version: number | string;
  kontext?: Nachrichtenkontext;
  chiffre?: string | null;
  nonce?: string | null;
  absender?: string | null;
}

export interface Nachrichtenkontext {
  id: string; chatId: string; senderId: string; zeit: string; empfangenAm?: string;
  antwortAuf?: string | null; zitatVon?: string | null;
}
export function kontextAusZeile(z: Record<string, any>): Nachrichtenkontext;

export interface Kuvert {
  nonce: string;
  chiffre: string;
}

export const VERSION: number;
export const MELDUNG_NICHT_VERSCHLUESSELT: string;
export const MELDUNG_NUR_ZU_ZWEIT: string;

export function zufallsquelleSetzen(fn: (x: Uint8Array, n: number) => void): void;
export function zufallBereit(): boolean;
export function schluesselpaarErzeugen(): { oeffentlich: string; geheim: string };
export function fingerabdruck(oeffentlich: string): string;
export function sicherheitsnummer(oeffentliche: string[]): { nummer: string; geraete: number } | null;
export function vergleichstext(paar: { nummer: string; geraete: number }, lokal: string, eigene: string[], fremde: string[]): string;
export function paarSicherheitsnummer(kontoA: string, a: string[], kontoB: string, b: string[]): { nummer: string; geraete: number } | null;
export function verschluesseln(
  text: string,
  meinGeheim: string,
  empfaenger: { id: string; oeffentlich: string }[],
  kontext?: Nachrichtenkontext,
  /** Sitzungsschlüssel aus sitzungErzeugen(), mit dem schon das Foto verschlossen ist. */
  vorgabe?: string
): Verschluesselt;

/** Kuvert für ein weiteres Gerät; null, wenn dieses Gerät die Nachricht nicht verschlossen hat. */
export function kuvertNachlegen(kuvert: Kuvert, absender: string, meinGeheim: string, oeffentlich: string): { nonce: string; chiffre: string } | null;

/** Verschlossene Chat-Fotos (22.12.2026): Datei mit dem Sitzungsschlüssel ihrer Nachricht. */
export const DATEI_ENDUNG: string;
export const DATEI_TYP: string;
export const DATEI_ZUSCHLAG: number;
export function sitzungErzeugen(): string;
export function sitzungHolen(nachricht: NachrichtKopf, kuvert: Kuvert, meinGeheim: string): string | null;
export function dateiVerschliessen(bytes: Uint8Array, sitzung: string, nachrichtId: string): Uint8Array;
export function dateiOeffnen(bytes: Uint8Array, sitzung: string, nachrichtId: string): Uint8Array | null;
export function istVerschlosseneBytes(bytes: Uint8Array): boolean;
export function istVerschlosseneDatei(adresse: string | null | undefined): boolean;
/** Dokumente in Gruppen und Unterthemen: offen, aber im Behälter AMD1. */
export const DOKUMENT_ENDUNG: string;
export function dokumentEinpacken(bytes: Uint8Array): Uint8Array;
export function dokumentAuspacken(bytes: Uint8Array): Uint8Array | null;
export function istDokumentBytes(bytes: Uint8Array): boolean;
export function istDokumentDatei(adresse: string | null | undefined): boolean;
export function behaelterEndung(bytes: Uint8Array): string;
export function entschluesseln(nachricht: NachrichtKopf, kuvert: Kuvert, meinGeheim: string): string | null;
export function umschliessen(
  text: string,
  nachricht: NachrichtKopf,
  kuvert: Kuvert,
  meinGeheim: string
): { chiffre: string; nonce: string } | null;

/**
 * Kasten RS 3: Beleg einer gemeldeten Nachricht — Klartext und der
 * Sitzungsschlüssel NUR dieser Nachricht (Base64), nie der Gerätschlüssel.
 */
export function meldebeleg(
  nachricht: NachrichtKopf,
  kuvert: Kuvert,
  meinGeheim: string
): { text: string; sitzung: string } | null;
/** Stimmt der gemeldete Text mit der Chiffre überein? */
export function belegPruefen(
  verschlossen: { chiffre?: string | null; nonce?: string | null } | null | undefined,
  sitzung: string | null | undefined,
  text: string | null | undefined
): boolean;

export function absenderPruefer(
  holen: (paare: { userId: string; schluessel: string }[]) => Promise<{ user_id: string; oeffentlich: string }[]>,
  optionen?: { nachladenMs?: number }
): { pruefen: (paare: { userId: string; schluessel: string }[]) => Promise<(boolean | null)[]> };
export function zuVieleMitglieder(fakten: { istGruppe?: boolean; mitglieder?: string[] }): boolean;
export function sendeweg(fakten: any): { art: 'offen' | 'ablehnen' | 'verschliessen'; meldung?: string; empfaenger?: { id: string; oeffentlich: string }[] };
export function zuBase64(bytes: Uint8Array): string;
export function ausBase64(text: string): Uint8Array;

export const MELDUNG_SENDEZEIT: string;
export function sendezeitFehler(fehler: { code?: string; message?: string } | null): boolean;
