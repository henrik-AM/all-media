import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Die Anmeldung genau dieses Kontos, oder null, wenn inzwischen ein anderes angemeldet ist.
 *
 * Eine Zustimmung oder ein Beitritt gehört dem Konto, das gefragt wurde. Fragte man nur
 * vorher nach dem Konto, könnte es bis zum Aufruf wechseln (Abmelden, anderer Tab), und
 * supabase-js nähme dann die neue Anmeldung. Mit `.setHeader('Authorization', …)` trägt
 * der Aufruf die geprüfte selbst; die Datenbank sieht über auth.uid() dasselbe Konto.
 */
export async function kontoToken(client: SupabaseClient, konto: string): Promise<string | null> {
  const { data } = await client.auth.getSession();
  return data.session?.user.id === konto ? data.session.access_token : null;
}
