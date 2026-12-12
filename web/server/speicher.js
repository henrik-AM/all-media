/*
 * Einstellungsfeedback 16.11., Kasten 10 (E16-10): Speicher und Größen.
 *
 * Drei Wege, für App und Website gleich (beide rufen diesen Server):
 *
 *   groessen(adressen)   Bytes je angezeigter Medienadresse — für den
 *                        Platzhalter „Video · 12 MB“ und die Größengrenze
 *                        beim automatischen Download im Mobilfunk.
 *   uebersicht()         Speicher verwalten: eigene Uploads je Bereich,
 *                        Medien je Chat, große Dateien.
 *   endgueltig(id)       Eine eigene Foto-/Videonachricht für alle löschen
 *                        und die Datei entfernen, wenn sie nirgends mehr steckt.
 *
 * Warum über den Server und ohne neues Schema: Die Bytes stehen in
 * `medien_objekte`, die nur die Dienstrolle lesen darf (Schema 115). Ob die
 * Person eine Datei sehen darf, entscheidet vorher IHRE Sitzung:
 * `medien_leseliste` (RLS-Regel des Inhalts) bzw. das Lesen der eigenen
 * Chatnachrichten. Erst danach liest die Dienstrolle die Größe — nur für
 * diese Pfade. So wird keine fremde Datei zum Größen-Orakel.
 */
const Bunny = require('./bunny');
const Medienwahl = require('../../gemeinsam/medienwahl');

const SUPABASE_FORM = /\/storage\/v1\/object\/(?:public|sign)\/media\/(.+)$/;

function dienstClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { createClient } = require('@supabase/supabase-js');
  const { supabaseUrl } = require('./supabase');
  return createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Pfad im Medienspeicher aus einer angezeigten (unterschriebenen) oder gespeicherten Adresse. */
function pfadVonAdresse(adresse) {
  if (typeof adresse !== 'string' || adresse.length > 4000) return null;
  let u;
  try { u = new URL(adresse); } catch { return null; }
  let roh = null;
  const treffer = u.pathname.match(SUPABASE_FORM);
  if (treffer) roh = treffer[1];
  else {
    const konfig = Bunny.konfigurationAus();
    if (konfig.ok) {
      const basis = new URL(konfig.auslieferung);
      const vorne = basis.pathname.replace(/\/$/, '');
      if (u.origin === basis.origin && u.pathname.startsWith(vorne + '/')) roh = u.pathname.slice(vorne.length + 1);
    }
  }
  if (!roh) return null;
  let pfad;
  try { pfad = decodeURIComponent(roh); } catch { return null; }
  const geprueft = Bunny.pfadPruefen(pfad, Bunny.ORDNER_LESEN);
  return geprueft && !geprueft.startsWith('instants/') ? geprueft : null;
}

/** Bytes je Pfad aus medien_objekte (Dienstrolle), in kleinen Stücken — keine riesigen .in()-Listen. */
async function bytesJePfad(dienst, pfade) {
  const karte = new Map();
  const liste = [...new Set(pfade)];
  for (let i = 0; i < liste.length; i += 80) {
    const { data, error } = await dienst.from('medien_objekte').select('pfad, bytes, typ').in('pfad', liste.slice(i, i + 80));
    if (error) throw error;
    for (const z of data || []) karte.set(z.pfad, { bytes: Number(z.bytes) || 0, typ: z.typ });
  }
  return karte;
}

/**
 * Größen für angezeigte Adressen. Nur Pfade, die `medien_leseliste` unter
 * der Sitzung des Aufrufers freigibt, bekommen eine Zahl; alle anderen null.
 */
async function groessen(client, adressen) {
  if (!client) return { ok: false, error: 'Nicht angemeldet' };
  if (!Array.isArray(adressen) || adressen.length > 300) return { ok: false, error: 'Ungültige Liste' };
  const dienst = dienstClient();
  if (!dienst) return { ok: false, error: 'Der Medienspeicher ist derzeit nicht vollständig eingerichtet.' };
  const pfadJeAdresse = new Map();
  for (const a of adressen) {
    const p = pfadVonAdresse(a);
    if (p) pfadJeAdresse.set(a, p);
  }
  const pfade = [...new Set(pfadJeAdresse.values())];
  const lesbar = new Set();
  for (let i = 0; i < pfade.length; i += 300) {
    const { data, error } = await client.rpc('medien_leseliste', { p_pfade: pfade.slice(i, i + 300) });
    if (error) return { ok: false, error: 'Größen konnten nicht geprüft werden.' };
    for (const z of data || []) if (z && z.pfad) lesbar.add(z.pfad);
  }
  const bytes = await bytesJePfad(dienst, [...lesbar]);
  const ergebnis = {};
  for (const a of adressen) {
    const p = pfadJeAdresse.get(a);
    ergebnis[a] = p && lesbar.has(p) && bytes.has(p) ? bytes.get(p).bytes : null;
  }
  return { ok: true, groessen: ergebnis };
}

/** Speicher verwalten: echte Zahlen, nur aus Daten, die die Person sehen darf. */
async function uebersicht(client, nutzerId) {
  if (!client || !nutzerId) return { ok: false, error: 'Nicht angemeldet' };
  const dienst = dienstClient();
  if (!dienst) return { ok: false, error: 'Der Medienspeicher ist derzeit nicht vollständig eingerichtet.' };
  const Medien = require('./medien');

  // 1. Eigene Uploads je Bereich (Ordner) und Medienart.
  const eigene = [];
  for (let von = 0; von < 20000; von += 1000) {
    const { data, error } = await dienst.from('medien_objekte').select('pfad, bytes, typ').eq('owner_id', nutzerId).range(von, von + 999);
    if (error) throw error;
    eigene.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const bereiche = new Map();
  const arten = { foto: { anzahl: 0, bytes: 0 }, video: { anzahl: 0, bytes: 0 }, ton: { anzahl: 0, bytes: 0 } };
  let gesamt = 0;
  for (const z of eigene) {
    const ordner = String(z.pfad).split('/')[0];
    const b = bereiche.get(ordner) || { ordner, name: Medienwahl.bereichName(ordner), anzahl: 0, bytes: 0 };
    b.anzahl++; b.bytes += Number(z.bytes) || 0;
    bereiche.set(ordner, b);
    const art = String(z.typ).startsWith('video/') ? 'video' : String(z.typ).startsWith('audio/') ? 'ton' : 'foto';
    arten[art].anzahl++; arten[art].bytes += Number(z.bytes) || 0;
    gesamt += Number(z.bytes) || 0;
  }

  // 2. Medien in den eigenen Chats — gelesen mit der Sitzung der Person (RLS).
  const { data: zeilen, error } = await client
    .from('messages')
    .select('id, chat_id, sender_id, media_url, media_type, created_at')
    .not('media_url', 'is', null)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(3000);
  if (error) throw error;
  const mitPfad = (zeilen || []).map((z) => ({ ...z, pfad: Medien.pfadAus(z.media_url) })).filter((z) => z.pfad);
  const bytes = await bytesJePfad(dienst, mitPfad.map((z) => z.pfad));
  const chats = new Map();
  const gross = [];
  let ohneGroesse = 0;
  for (const z of mitPfad) {
    const info = bytes.get(z.pfad);
    const c = chats.get(z.chat_id) || { chatId: z.chat_id, anzahl: 0, bytes: 0, eigeneBytes: 0, fotos: 0, videos: 0 };
    c.anzahl++;
    const art = Medienwahl.art(z.media_type, z.media_url) || 'foto';
    if (art === 'video') c.videos++; else c.fotos++;
    if (info) {
      c.bytes += info.bytes;
      if (z.sender_id === nutzerId) c.eigeneBytes += info.bytes;
      if (info.bytes >= Medienwahl.GROSS_AB) {
        gross.push({ nachrichtId: z.id, chatId: z.chat_id, eigen: z.sender_id === nutzerId, art, bytes: info.bytes, wann: z.created_at, adresse: z.media_url });
      }
    } else ohneGroesse++;
    chats.set(z.chat_id, c);
  }
  gross.sort((a, b) => b.bytes - a.bytes);
  const grosseListe = gross.slice(0, 40);
  // Vorschau nur für diese höchstens 40 Dateien unterschreiben (Lesbarkeit prüft Supabase erneut).
  const signiert = await Medien.signiereMedien(client, grosseListe.map((g) => g.adresse));
  grosseListe.forEach((g, i) => { g.anzeige = signiert?.[i] || null; delete g.adresse; });

  return {
    ok: true,
    stand: new Date().toISOString(),
    eigene: { anzahl: eigene.length, bytes: gesamt, bereiche: [...bereiche.values()].sort((a, b) => b.bytes - a.bytes), arten },
    chats: [...chats.values()].sort((a, b) => b.bytes - a.bytes),
    gross: grosseListe,
    ohneGroesse,
    grossAb: Medienwahl.GROSS_AB,
  };
}

/**
 * Eine eigene Foto-/Videonachricht endgültig löschen: für alle zurücknehmen
 * (wie „Für alle löschen“) und die Datei entfernen, sofern sie nirgends mehr
 * verwendet wird (`medium_loeschrecht`, Schema 115/133). Danach gegenprüfen —
 * ein abgelehntes UPDATE meldet unter RLS keinen Fehler.
 */
async function endgueltig(client, nutzerId, nachrichtId) {
  if (!client || !nutzerId) return { ok: false, error: 'Nicht angemeldet' };
  if (typeof nachrichtId !== 'string' || !/^[0-9a-f-]{36}$/i.test(nachrichtId)) return { ok: false, error: 'Unbekannte Nachricht' };
  const { data: zeile, error } = await client
    .from('messages')
    .select('id, sender_id, media_url, deleted_at')
    .eq('id', nachrichtId)
    .maybeSingle();
  if (error) throw error;
  if (!zeile || zeile.sender_id !== nutzerId) return { ok: false, error: 'Nur eigene Medien lassen sich endgültig löschen.' };
  if (zeile.deleted_at || !zeile.media_url) return { ok: false, error: 'Diese Nachricht hat keinen Anhang mehr.' };
  const Medien = require('./medien');
  const pfad = Medien.pfadAus(zeile.media_url);
  const { data: weg, error: fehler } = await client
    .from('messages')
    .update({
      deleted_at: new Date().toISOString(), text: '', krypto: 0, chiffre: null, krypto_nonce: null,
      absender_schluessel: null, media_url: null, media_type: null, file_name: null, file_size: null,
    })
    .eq('id', nachrichtId)
    .eq('sender_id', nutzerId)
    .select('id');
  if (fehler) throw fehler;
  if (!weg || weg.length !== 1) return { ok: false, error: 'Die Nachricht ließ sich nicht löschen.' };
  let dateiGeloescht = false;
  let hinweis = '';
  if (pfad) {
    const r = await Medien.loeschen(client, nutzerId, pfad);
    dateiGeloescht = !!r?.ok;
    if (!dateiGeloescht) hinweis = 'Die Datei bleibt gespeichert, weil sie noch an anderer Stelle verwendet wird (z. B. weitergeleitet).';
  }
  return { ok: true, dateiGeloescht, hinweis };
}

module.exports = { groessen, uebersicht, endgueltig, pfadVonAdresse };
