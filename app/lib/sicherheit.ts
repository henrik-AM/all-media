/**
 * Einstellungen 16.11., Kasten 4 (E16-4): Zwei-Faktor, Geräte, Kopplung und
 * die gemeinsame Neuanmeldung mit Passwort (+ Code).
 *
 * Gegenstück der Website: web/public/sicherheit-web.js. Regeln und Sätze:
 * gemeinsam/sicherheit.js. Datenbank: SUPABASE_SCHEMA_141_sicherheit_e16_4.sql.
 *
 * Supabase-Doku (context7 /supabase/supabase, supabase-js 2.112):
 *   auth.mfa.enroll({ factorType: 'totp' }) → { id, totp: { qr_code, secret, uri } }
 *   auth.mfa.challengeAndVerify({ factorId, code }) → Sitzung wird aal2
 *   auth.mfa.getAuthenticatorAssuranceLevel() → { currentLevel, nextLevel }
 *   auth.mfa.unenroll({ factorId }) — bei bestätigtem Faktor nur mit aal2
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { captchaHolen } from './captcha';

export const Sicherheit = require('../../gemeinsam/sicherheit') as typeof import('../../gemeinsam/sicherheit');

export class SicherheitFehler extends Error {
  grund: string;
  constructor(grund: string, meldung?: string) {
    super(meldung || grund);
    this.grund = grund;
  }
}

// ---------------------------------------------------------------- Zwei-Faktor

export interface Faktor {
  id: string;
  name: string;
  bestaetigt: boolean;
  seit: string | null;
}

/** Die eigenen Authenticator-Apps (TOTP), bestätigte zuerst. */
export async function faktorenLaden(client: SupabaseClient): Promise<Faktor[]> {
  const { data, error } = await client.auth.mfa.listFactors();
  if (error) throw new SicherheitFehler('laden', Sicherheit.mfaFehler(error.message));
  const alle = ((data?.all ?? []) as any[]).filter((f) => f.factor_type === 'totp');
  return alle
    .map((f) => ({
      id: String(f.id),
      name: String(f.friendly_name || 'Authenticator-App'),
      bestaetigt: f.status === 'verified',
      seit: (f.created_at as string) || null,
    }))
    .sort((a, b) => Number(b.bestaetigt) - Number(a.bestaetigt));
}

/** Liegen unbestätigte Faktoren von abgebrochenen Einrichtungen herum? Weg damit. */
export async function unbestaetigteAufraeumen(client: SupabaseClient, faktoren: Faktor[]) {
  for (const f of faktoren.filter((x) => !x.bestaetigt)) {
    await client.auth.mfa.unenroll({ factorId: f.id }).catch(() => undefined);
  }
}

export interface Einrichtung {
  factorId: string;
  geheim: string;
  uri: string;
}

/** Schritt 1 der Einrichtung: Schlüssel holen (noch nicht wirksam). */
export async function einrichtungStarten(client: SupabaseClient, name: string): Promise<Einrichtung> {
  const { data, error } = await client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `${name} ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    issuer: 'All Media',
  } as any);
  if (error || !data) throw new SicherheitFehler('enroll', Sicherheit.mfaFehler(error?.message));
  const d = data as any;
  return { factorId: d.id, geheim: d.totp?.secret ?? '', uri: d.totp?.uri ?? '' };
}

/** Schritt 2: den ersten Code bestätigen — erst danach gilt die zweite Stufe. */
export async function einrichtungBestaetigen(client: SupabaseClient, factorId: string, code: string) {
  const falsch = Sicherheit.totpPruefe(code);
  if (falsch) throw new SicherheitFehler('ungueltig', falsch);
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code: Sicherheit.totpNormal(code) });
  if (error) throw new SicherheitFehler('code', Sicherheit.mfaFehler(error.message));
}

/**
 * Zwei-Faktor abschalten (4.8: „bestätigte Deaktivierung“). Supabase verlangt
 * dafür eine aal2-Sitzung; ist die Sitzung nur aal1 (z. B. nach einer
 * Passwort-Neuanmeldung), wird erst mit dem Code bestätigt.
 */
export async function faktorEntfernen(client: SupabaseClient, factorId: string, code: string) {
  const falsch = Sicherheit.totpPruefe(code);
  if (falsch) throw new SicherheitFehler('ungueltig', falsch);
  const v = await client.auth.mfa.challengeAndVerify({ factorId, code: Sicherheit.totpNormal(code) });
  if (v.error) throw new SicherheitFehler('code', Sicherheit.mfaFehler(v.error.message));
  const { error } = await client.auth.mfa.unenroll({ factorId });
  if (error) throw new SicherheitFehler('unenroll', Sicherheit.mfaFehler(error.message));
  // Die Sitzung trägt noch aal2 aus dem entfernten Faktor — auffrischen.
  await client.auth.refreshSession().catch(() => undefined);
}

/** Braucht diese Sitzung noch den Code (bestätigter Faktor, aber erst aal1)? */
export async function brauchtZweitenFaktor(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return false;
  return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}

/** Die Anmeldung mit dem Code bestätigen (erster bestätigter Faktor). */
export async function anmeldungBestaetigen(client: SupabaseClient, code: string) {
  const falsch = Sicherheit.totpPruefe(code);
  if (falsch) throw new SicherheitFehler('ungueltig', falsch);
  const faktoren = (await faktorenLaden(client)).filter((f) => f.bestaetigt);
  if (!faktoren.length) return;
  let letzter: string | undefined;
  // Mehrere Apps (Ersatzgerät, 4.8): der Code passt zu einer davon.
  for (const f of faktoren) {
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId: f.id, code: Sicherheit.totpNormal(code) });
    if (!error) return;
    letzter = error.message;
  }
  throw new SicherheitFehler('code', Sicherheit.mfaFehler(letzter));
}

/**
 * Neu mit Passwort anmelden — für „Code vergessen“ und „Passwort ändern“.
 * Mit Zwei-Faktor ist die neue Sitzung erst aal1; ohne Code bekäme sie in
 * der Datenbank nichts (Schema 141). Darum gehört der Code hier mit dazu.
 */
export async function passwortBestaetigen(
  client: SupabaseClient,
  email: string,
  passwort: string,
  code?: string | null
) {
  if (!passwort) throw new SicherheitFehler('passwort', 'Bitte dein Passwort eingeben');
  // Captcha (Fahrplan C5) wie bei jeder Passwort-Anmeldung; undefined, solange keins eingerichtet ist.
  const captchaToken = await captchaHolen();
  const { error } = await client.auth.signInWithPassword({ email, password: passwort, options: { captchaToken } });
  if (error) throw new SicherheitFehler('passwort', 'Das Passwort stimmt nicht');
  if (await brauchtZweitenFaktor(client)) {
    if (!code) throw new SicherheitFehler('zwei_faktor', 'Bitte den Code aus deiner Authenticator-App eingeben');
    await anmeldungBestaetigen(client, code);
  }
}

// --------------------------------------------------------------------- Geräte

export interface Geraet {
  id: string;
  user_agent: string | null;
  created_at: string;
  zuletzt: string;
  aal: string;
  aktuell: boolean;
}

export async function geraeteLaden(client: SupabaseClient): Promise<Geraet[]> {
  const { data, error } = await client.rpc('meine_geraete');
  if (error) throw new SicherheitFehler('laden', fehlerText(error));
  return (data || []) as Geraet[];
}

export async function geraetAbmelden(client: SupabaseClient, id: string) {
  const { data, error } = await client.rpc('geraet_abmelden', { p_id: id });
  if (error) throw new SicherheitFehler('abmelden', fehlerText(error));
  const a = (data || {}) as { ok?: boolean; grund?: string };
  if (!a.ok) {
    throw new SicherheitFehler(
      a.grund || 'fehler',
      a.grund === 'dieses_geraet'
        ? 'Dieses Gerät meldest du über „Abmelden“ ab.'
        : a.grund === 'nicht_gefunden'
          ? 'Dieses Gerät ist schon abgemeldet.'
          : 'Das hat nicht geklappt.'
    );
  }
}

/** Alle anderen Sitzungen beenden, diese bleibt (supabase-js scope 'others'). */
export async function andereAbmelden(client: SupabaseClient) {
  const { error } = await client.auth.signOut({ scope: 'others' });
  if (error) throw new SicherheitFehler('abmelden', error.message);
}

// ------------------------------------------------------------------- Kopplung

/** Den eigenen Entsperrcode als Spenden-PIN übernehmen (Schema 141). */
export async function spendencodeAusEntsperrcode(client: SupabaseClient, code: string) {
  const { data, error } = await client.rpc('spendencode_aus_entsperrcode', { p_code: code });
  if (error) throw new SicherheitFehler('fehler', fehlerText(error));
  const a = (data || {}) as { ok?: boolean; grund?: string; meldung?: string };
  if (!a.ok) throw new SicherheitFehler(a.grund || 'fehler', a.meldung || 'Das hat nicht geklappt.');
}

// --------------------------------------------------------------- Sitzung gilt?

/**
 * Was die Datenbank zu dieser Sitzung sagt (Schema 141, vorab.anfrage_pruefen):
 *   'ok' · 'sitzung_beendet' (auf einem anderen Gerät abgemeldet)
 *   · 'zwei_faktor_noetig' (Code fehlt) · 'unbekannt' (offline o. Ä.)
 */
export async function sitzungPruefen(client: SupabaseClient, ich: string): Promise<'ok' | 'sitzung_beendet' | 'zwei_faktor_noetig' | 'unbekannt'> {
  const { error } = await client.from('profiles').select('id').eq('id', ich).limit(1);
  if (!error) return 'ok';
  const text = `${error.message || ''} ${(error as any).code || ''}`;
  if (/sitzung_beendet/.test(text)) return 'sitzung_beendet';
  if (/zwei_faktor_noetig/.test(text)) return 'zwei_faktor_noetig';
  return 'unbekannt';
}

export function fehlerText(error: { message?: string; details?: string } | null | undefined): string {
  const m = error?.message || '';
  if (/sitzung_beendet/.test(m)) return 'Dieses Gerät wurde abgemeldet. Bitte melde dich neu an.';
  if (/zwei_faktor_noetig/.test(m)) return 'Bestätige die Anmeldung mit dem Code aus deiner Authenticator-App.';
  return m || 'Das hat nicht geklappt.';
}

/**
 * Zwei-Faktor ganz ausschalten (4.8: bestätigte Deaktivierung): erst mit
 * einem gültigen Code bestätigen, dann jede Authenticator-App entfernen.
 */
export async function zweiFaktorAus(client: SupabaseClient, code: string) {
  await anmeldungBestaetigen(client, code);
  const faktoren = await faktorenLaden(client);
  for (const f of faktoren) {
    const { error } = await client.auth.mfa.unenroll({ factorId: f.id });
    if (error) throw new SicherheitFehler('unenroll', Sicherheit.mfaFehler(error.message));
  }
  await client.auth.refreshSession().catch(() => undefined);
}
