import { navigatorLock, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthUser } from '../types';
import { sitzungEintragen } from './kontenspeicher';
import { sitzungsspeicher } from './sitzungsspeicher';

const WEBSITE = process.env.EXPO_PUBLIC_WEBSITE_PAKET_D === '1';
const ALT_KONTEN = 'all-media.web.konten.v1';
const MIGRIERT = 'all-media.website-konten-uebernommen';

export function websiteAuthOptionen() {
  if (!WEBSITE) return { detectSessionInUrl: false };
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.get('type') === 'recovery') {
    // Kompatibel mit alten Links, die auf die Startseite zurückfallen.
    location.replace('/reset-password' + location.hash);
  }
  // Ein Fach für beide Websites: kein zweites Exemplar des Refresh-Tokens,
  // bestehende Tabs und die Rückkehr zur alten Website bleiben kompatibel.
  return {
    storageKey: 'all-media-sitzung',
    detectSessionInUrl: fragment.get('type') !== 'recovery',
    ...(navigator.locks ? { lock: navigatorLock } : {}),
  };
}

function konto(id: string, email: string, name?: string, handle?: string): AuthUser {
  return {
    id,
    email,
    profile: { id, name: name || email.split('@')[0], handle: handle || '@' + email.split('@')[0].replace(/[._-]+/g, '').toLowerCase(), status: 'online', about: '' },
  };
}

function tokenGehoertZu(token: string, id: string): boolean {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).sub === id;
  } catch {
    return false;
  }
}

function ausNutzer(nutzer: User): AuthUser {
  const meta = nutzer.user_metadata;
  return konto(nutzer.id, nutzer.email || '', typeof meta?.name === 'string' ? meta.name : undefined,
    typeof meta?.handle === 'string' ? meta.handle : undefined);
}

export async function websiteKontenUebernehmen(client: SupabaseClient | null, speicher: string) {
  if (!WEBSITE || !client) return null;
  const { data: { session } } = await client.auth.getSession();
  if (!session) return null;
  // Lokale Metadaten allein dürfen keinen angemeldeten Zustand herstellen.
  const { data: { user }, error } = await client.auth.getUser(session.access_token);
  if (error || user?.id !== session.user.id ||
      (await client.auth.getSession()).data.session?.access_token !== session.access_token) return null;

  const aktiv = ausNutzer(user);
  const { data: profil } = await client.from('profiles').select('name, handle').eq('id', user.id).maybeSingle();
  if (profil?.name && profil.handle) {
    aktiv.profile.name = profil.name;
    aktiv.profile.handle = profil.handle;
  }
  const konten = [aktiv];
  if (!await sitzungsspeicher.getItem(MIGRIERT)) {
    let alt: unknown = null;
    try {
      alt = JSON.parse((await sitzungsspeicher.getItem(ALT_KONTEN)) || '{}');
    } catch {
      // Ein beschädigter Zweitkontenspeicher soll die aktive Sitzung nicht blockieren.
    }
    if (alt && typeof alt === 'object' && !Array.isArray(alt)) {
      for (const [id, wert] of Object.entries(alt)) {
        if (id === user.id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
            !wert || wert.id !== id || typeof wert.access_token !== 'string' ||
            typeof wert.refresh_token !== 'string' || !wert.refresh_token ||
            !tokenGehoertZu(wert.access_token, id)) continue;
        await sitzungEintragen(id, { access_token: wert.access_token, refresh_token: wert.refresh_token });
        konten.push(konto(id, typeof wert.email === 'string' ? wert.email : '',
          typeof wert.name === 'string' ? wert.name : undefined,
          typeof wert.handle === 'string' ? wert.handle : undefined));
      }
    }
  }

  if ((await client.auth.getSession()).data.session?.access_token !== session.access_token) return null;
  await sitzungEintragen(user.id, { access_token: session.access_token, refresh_token: session.refresh_token });
  const uebernommen = { konten, aktivId: user.id };
  await sitzungsspeicher.setItem(speicher, JSON.stringify(uebernommen));
  await sitzungsspeicher.setItem(MIGRIERT, '1');
  await sitzungsspeicher.removeItem(ALT_KONTEN);
  return uebernommen;
}
