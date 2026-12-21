import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '../types';

export function websiteAuthOptionen() {
  return { detectSessionInUrl: false };
}

export async function websiteKontenUebernehmen(
  _client: SupabaseClient | null,
  _speicher: string
): Promise<{ konten: AuthUser[]; aktivId: string } | null> {
  return null;
}
