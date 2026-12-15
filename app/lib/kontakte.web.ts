/**
 * Kontakte abgleichen im Browser (Paket B Teil 2, 15.12.2026): geht nicht —
 * ein Browser kann das Adressbuch nicht lesen. Verhalten wie auf der alten
 * Website (web/public/app.js, Schalter kontakteAbgleich):
 *  - Einschalten meldet „geht nur in der App" und schreibt nichts.
 *  - Ausschalten löscht die abgeglichenen Nummern in Supabase wie in der App.
 *  - Die Vorschläge aus einem Abgleich auf dem Handy bleiben sichtbar (liegen im Konto).
 * Gegenstück mit expo-contacts: kontakte.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SupabaseClient } from '@supabase/supabase-js';

export const KONTAKTE_SCHLUESSEL = 'kontakteAbgleich';
const ZULETZT = 'all-media.kontakte.zuletzt';

export type KontakteErgebnis = { ok: true } | { ok: false; meldung: string };

export const KONTAKTE_NUR_APP = 'Kontakte abgleichen geht nur in der App — ein Browser kann das Adressbuch nicht lesen';

export async function kontakteAbgleichen(_supabase: SupabaseClient): Promise<KontakteErgebnis> {
  return { ok: false, meldung: KONTAKTE_NUR_APP };
}

export async function kontakteErlauben(_supabase: SupabaseClient): Promise<KontakteErgebnis> {
  return { ok: false, meldung: KONTAKTE_NUR_APP };
}

export async function kontakteAbgleichenWennFaellig(_supabase: SupabaseClient): Promise<boolean> {
  return false;
}

export async function kontakteEntfernen(supabase: SupabaseClient): Promise<boolean> {
  await AsyncStorage.removeItem(ZULETZT);
  const { data, error } = await supabase.rpc('kontakte_entfernen');
  return !error && !!data?.ok;
}
