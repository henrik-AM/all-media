import { createClient } from 'npm:@supabase/supabase-js@2.112.4';
import {
  ORDNER_LESEN,
  pfadPruefen,
  signierteMedienAdresse,
} from '../_shared/bunny-signatur.mjs';

const WEBSITE = 'https://all-media.app';
const erlaubteHerkunft = new Set([WEBSITE, Deno.env.get('MEDIEN_WEB_TEST_ORIGIN')].filter(Boolean));
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const pullHost = 'https://medien.all-media.app';
const bunnyKey = Deno.env.get('BUNNY_TOKEN_KEY')?.trim();
const storageSekunden = 4 * 60 * 60;
const maxBytes = 256 * 1024;

async function anfrageLesen(req: Request) {
  if (!req.body) return null;
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Vary': 'Origin' });
  const json = (daten: unknown, status = 200) => Response.json(daten, { headers, status });
  const fehler = (status: number, error: string) => json({ ok: false, error }, status);
  if (origin && !erlaubteHerkunft.has(origin)) return fehler(403, 'Unbekannte Herkunft');
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  if (req.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== 'POST') return fehler(405, 'Methode nicht erlaubt');

  const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fehler(401, 'Nicht angemeldet');

  let pfade: unknown[];
  try {
    const body = await anfrageLesen(req);
    if (!Array.isArray(body?.pfade) || body.pfade.length > 500) throw new Error();
    pfade = body.pfade;
  } catch {
    return fehler(400, 'Ungültige Medienliste');
  }

  try {
    // Ein öffentlicher Projektschlüssel und die Nutzersitzung. PostgREST
    // prüft auch Sitzungswiderruf und MFA über denselben Weg wie Express.
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const nutzer = await client.auth.getUser(token);
    if (nutzer.error || !nutzer.data.user) return fehler(401, 'Nicht angemeldet');
    const sitzung = await client.rpc('konto_freigegeben');
    if (sitzung.error?.code === 'PT403') return fehler(403, 'Sitzung nicht freigegeben');
    if (sitzung.error) return fehler(502, 'Sitzung konnte nicht geprüft werden.');

    const liste = [...new Set(pfade.filter((pfad): pfad is string =>
      typeof pfad === 'string' && !pfad.startsWith('instants/') && !!pfadPruefen(pfad, ORDNER_LESEN)))];
    const angefragt = new Set(liste);
    const dateien = new Map<string, { url: string; ablauf: number }>();
    if (liste.length) {
      const rechte = await client.rpc('medien_leseliste', { p_pfade: liste });
      if (rechte.error) return fehler(502, 'Leserechte konnten nicht geprüft werden.');
      const alt: string[] = [];
      for (const { pfad, anbieter } of rechte.data ?? []) {
        if (!angefragt.has(pfad)) continue;
        if (anbieter === 'supabase') alt.push(pfad);
        if (anbieter !== 'bunny') continue;
        if (!bunnyKey) return fehler(503, 'Medienspeicher ist nicht eingerichtet.');
        const url = signierteMedienAdresse(pullHost, bunnyKey, pfad);
        if (url) dateien.set(pfad, { url, ablauf: Number(new URL(url).searchParams.get('expires')) * 1000 });
      }

      if (alt.length) {
        const { data, error } = await client.storage.from('media').createSignedUrls(alt, storageSekunden);
        if (error) return fehler(502, 'Medien konnten nicht unterschrieben werden.');
        const altPfade = new Set(alt);
        const ablauf = Date.now() + storageSekunden * 1000;
        for (const zeile of data ?? []) {
          if (zeile.path && altPfade.has(zeile.path) && !zeile.error && zeile.signedUrl) {
            dateien.set(zeile.path, { url: zeile.signedUrl, ablauf });
          }
        }
      }
    }

    return json({
      ok: true,
      dateien: pfade.map((wert) => {
        const pfad = typeof wert === 'string' ? wert : null;
        return { pfad, ...(pfad && dateien.get(pfad) || { url: null, ablauf: null }) };
      }),
    });
  } catch {
    return fehler(502, 'Medien konnten nicht unterschrieben werden.');
  }
});
