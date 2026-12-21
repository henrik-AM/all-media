import type { SupabaseClient } from '@supabase/supabase-js';
import { medienServerBasis } from './medien';

export async function webApi<T>(client: SupabaseClient, pfad: string, body?: unknown): Promise<T> {
  const { data: { session } } = await client.auth.getSession();
  if (!session) throw new Error('Bitte erneut anmelden.');
  const antwort = await fetch(medienServerBasis() + pfad, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  });
  const result = await antwort.json();
  const { data } = await client.auth.getSession();
  if (data.session?.user.id !== session.user.id) throw new Error('Das Konto wurde gewechselt.');
  if (!antwort.ok || result.ok === false) throw new Error(result.error || 'Der Server ist nicht erreichbar.');
  return result;
}
