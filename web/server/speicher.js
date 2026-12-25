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
const Krypto = require('../../gemeinsam/krypto');

const SUPABASE_FORM = /^\/storage\/v1\/object\/(?:public|sign)\/media\/(.+)$/;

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
  let supabaseUrsprung = null;
  try { supabaseUrsprung = new URL(require('./supabase').supabaseUrl).origin; } catch { /* ohne Konfiguration keine Supabase-Form */ }
  if (treffer && u.origin === supabaseUrsprung) roh = treffer[1];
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
    const { data, error } = await dienst.from('medien_objekte').select('pfad, bytes, typ').in('pfad', liste.slice(i, i + 80)).is('geloescht_am', null);
    if (error) throw error;
    for (const z of data || []) karte.set(z.pfad, { bytes: Number(z.bytes) || 0, typ: z.typ });
  }
  return karte;
}

/** Welche dieser Pfade darf die Person lesen? (`medien_leseliste`, ihre Sitzung) */
async function lesbarePfade(client, pfade) {
  const lesbar = new Set();
  const liste = [...new Set(pfade)];
  for (let i = 0; i < liste.length; i += 300) {
    const { data, error } = await client.rpc('medien_leseliste', { p_pfade: liste.slice(i, i + 300) });
    if (error) throw new Error('Leserechte konnten nicht geprüft werden.');
    for (const z of data || []) if (z && z.pfad) lesbar.add(z.pfad);
  }
  return lesbar;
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
    if (typeof a !== 'string') continue;
    const p = pfadVonAdresse(a);
    if (p) pfadJeAdresse.set(a, p);
  }
  let lesbar;
  try { lesbar = await lesbarePfade(client, [...pfadJeAdresse.values()]); } catch { return { ok: false, error: 'Größen konnten nicht geprüft werden.' }; }
  const bytes = await bytesJePfad(dienst, [...lesbar]);
  const ergebnis = {};
  for (const a of adressen) {
    if (typeof a !== 'string') continue;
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
    // Löschmarken umgezogener Altmedien (Schema 116) zählen nicht mehr als Belegung.
    const { data, error } = await dienst.from('medien_objekte').select('pfad, bytes, typ').eq('owner_id', nutzerId).is('geloescht_am', null).order('pfad').range(von, von + 999);
    if (error) throw error;
    eigene.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const bereiche = new Map();
  const arten = { foto: { anzahl: 0, bytes: 0 }, video: { anzahl: 0, bytes: 0 }, ton: { anzahl: 0, bytes: 0 }, dokument: { anzahl: 0, bytes: 0 } };
  let gesamt = 0;
  for (const z of eigene) {
    const ordner = String(z.pfad).split('/')[0];
    const b = bereiche.get(ordner) || { ordner, name: Medienwahl.bereichName(ordner), anzahl: 0, bytes: 0 };
    b.anzahl++; b.bytes += Number(z.bytes) || 0;
    bereiche.set(ordner, b);
    gesamt += Number(z.bytes) || 0;
  }

  // 2. Medien in den eigenen Chats und Unterthemen — gelesen mit der Sitzung
  //    der Person (RLS), danach nur, was medien_leseliste freigibt (Gegenprüfung R1).
  const GRENZE = 3000;
  // PostgREST liefert je Anfrage höchstens 1000 Zeilen (max-rows): seitenweise
  // holen, stabil sortiert, bis GRENZE. Gekürzt wird je Quelle getrennt gemeldet.
  const seitenweise = async (abfrage) => {
    const raus = [];
    for (let von = 0; von < GRENZE; von += 1000) {
      const { data, error } = await abfrage().range(von, Math.min(von + 999, GRENZE - 1));
      if (error) throw error;
      raus.push(...(data || []));
      if (!data || data.length < Math.min(1000, GRENZE - von)) return { zeilen: raus, gekuerzt: false };
    }
    return { zeilen: raus, gekuerzt: true };
  };
  const chatTeil = await seitenweise(() => client
    .from('messages')
    .select('id, chat_id, sender_id, media_url, media_type, created_at')
    .not('media_url', 'is', null)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true }));
  const zeilen = chatTeil.zeilen;
  // Was jemand geleert hat, führt nirgends mehr hin: nicht auflisten (Kasten 3, Dezember 2026).
  const { data: mitgliedschaften, error: fehlerStrich } = await client.from('chat_members').select('chat_id, geleert_bis').eq('user_id', nutzerId).not('geleert_bis', 'is', null);
  if (fehlerStrich) throw fehlerStrich;
  const strich = new Map((mitgliedschaften || []).map((m) => [m.chat_id, Date.parse(m.geleert_bis)]));
  const geleert = (z) => z.quelle === 'chat' && strich.has(z.ort) && Date.parse(z.created_at) <= strich.get(z.ort);
  let kanalTeil = { zeilen: [], gekuerzt: false };
  const { data: mitglied } = await client.from('community_members').select('community_id').eq('user_id', nutzerId);
  const gemeinschaften = (mitglied || []).map((m) => m.community_id).filter(Boolean);
  if (gemeinschaften.length) {
    const { data: kanaele } = await client.from('community_channels').select('id').in('community_id', gemeinschaften.slice(0, 200));
    const kanalIds = (kanaele || []).map((k) => k.id);
    if (kanalIds.length) {
      kanalTeil = await seitenweise(() => client
        .from('community_channel_messages')
        .select('id, channel_id, sender_id, media_url, media_type, created_at')
        .in('channel_id', kanalIds.slice(0, 300))
        .not('media_url', 'is', null)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }));
    }
  }
  const kanalZeilen = kanalTeil.zeilen;
  const alle = [
    ...(zeilen || []).map((z) => ({ ...z, quelle: 'chat', ort: z.chat_id })),
    ...kanalZeilen.map((z) => ({ ...z, quelle: 'kanal', ort: z.channel_id })),
  ].map((z) => ({ ...z, pfad: Medien.pfadAus(z.media_url) })).filter((z) => z.pfad);
  // Verschlossene Dateien sehen beim Speicher alle gleich aus: Ob Foto oder Dokument, sagt die Nachricht.
  const dokumente = new Set(alle.filter((z) => z.media_type === 'file').map((z) => z.pfad));
  // Ein GIF aus der Galerie liegt im Behälter der Dokumente (Kasten 7), ist aber ein Bild.
  const gifs = new Set(alle.filter((z) => z.media_type === 'gif').map((z) => z.pfad));
  const eigeneArt = (z) => (String(z.typ).startsWith('video/') ? 'video' : String(z.typ).startsWith('audio/') ? 'ton'
    : !gifs.has(z.pfad) && (dokumente.has(z.pfad) || Krypto.istDokumentDatei(z.pfad)) ? 'dokument' : 'foto');
  for (const z of eigene) {
    const a = arten[eigeneArt(z)];
    a.anzahl++; a.bytes += Number(z.bytes) || 0;
  }
  const lesbar = await lesbarePfade(client, alle.map((z) => z.pfad));
  const sichtbar = alle.filter((z) => lesbar.has(z.pfad) && !geleert(z));
  const bytes = await bytesJePfad(dienst, sichtbar.map((z) => z.pfad));
  const chats = new Map();
  const dateien = [];
  let ohneGroesse = 0;
  for (const z of sichtbar) {
    const info = bytes.get(z.pfad);
    const c = chats.get(z.ort) || { chatId: z.ort, quelle: z.quelle, anzahl: 0, bytes: 0, eigeneBytes: 0, fotos: 0, videos: 0, dokumente: 0, _pfade: new Set() };
    // Dieselbe Datei (weitergeleitet) zählt je Chat nur einmal.
    if (c._pfade.has(z.pfad)) continue;
    c._pfade.add(z.pfad);
    c.anzahl++;
    const art = Medienwahl.art(z.media_type, z.media_url) || 'foto';
    if (art === 'video') c.videos++; else if (art === 'dokument') c.dokumente++; else c.fotos++;
    if (info) {
      c.bytes += info.bytes;
      if (z.sender_id === nutzerId) c.eigeneBytes += info.bytes;
      const eigen = z.sender_id === nutzerId;
      dateien.push({ nachrichtId: z.id, chatId: z.ort, quelle: z.quelle, eigen, loeschbar: eigen && z.quelle === 'chat', art, bytes: info.bytes, wann: z.created_at, adresse: z.media_url });
    } else ohneGroesse++;
    chats.set(z.ort, c);
  }
  dateien.sort((a, b) => b.bytes - a.bytes);
  // Gegenprüfung R2/R3: nicht global kappen. Je Chat und Medienart die 60
  // größten, dazu alle großen Dateien — so verdrängen Fotos keine Videos.
  const jeOrt = new Map();
  const liste = [];
  for (const d of dateien) {
    const k = d.chatId + '|' + d.art;
    const n = jeOrt.get(k) || 0;
    if (n < 60 || d.bytes >= Medienwahl.GROSS_AB) liste.push(d);
    jeOrt.set(k, n + 1);
  }

  // 3. Eigene Chat-Uploads, die nirgends mehr stecken (z. B. nach einem
  //    abgebrochenen endgültigen Löschen) — zum erneuten Löschen anbieten.
  //    Was in einer lesbaren Nachricht steckt, ist sicher noch verwendet;
  //    den Rest prüft medium_loeschrecht (stabil, ohne Nebenwirkung).
  const verwendet = new Set(alle.map((z) => z.pfad));
  const kandidaten = eigene
    .filter((z) => String(z.pfad).startsWith('messages/') && !verwendet.has(z.pfad))
    .sort((a, b) => (Number(b.bytes) || 0) - (Number(a.bytes) || 0))
    .slice(0, 40);
  const unbenutzt = [];
  for (const z of kandidaten) {
    const { data: frei, error: fe } = await client.rpc('medium_loeschrecht', { p_pfad: z.pfad });
    if (!fe && frei) unbenutzt.push({ pfad: z.pfad, bytes: Number(z.bytes) || 0, art: eigeneArt(z) });
  }

  // Vorschau nur für Fotos der Liste unterschreiben (Lesbarkeit prüft Supabase erneut).
  // Verschlossene Fotos aus Zweierchats hätten hier keine Vorschau: der Server hat keinen Schlüssel.
  // Ein GIF im Behälter der Dokumente ist keine Bilddatei, die sich direkt zeigen ließe.
  const fotos = liste.filter((d) => d.art === 'foto' && !Krypto.istVerschlosseneDatei(d.adresse) && !Krypto.istDokumentDatei(d.adresse));
  const signiert = await Medien.signiereMedien(client, fotos.map((d) => d.adresse));
  fotos.forEach((d, i) => { d.anzeige = signiert?.[i] || null; });
  liste.forEach((d) => { if (!('anzeige' in d)) d.anzeige = null; delete d.adresse; });

  return {
    ok: true,
    stand: new Date().toISOString(),
    eigene: { anzahl: eigene.length, bytes: gesamt, bereiche: [...bereiche.values()].sort((a, b) => b.bytes - a.bytes), arten },
    chats: [...chats.values()].map(({ _pfade, ...c }) => c).sort((a, b) => b.bytes - a.bytes),
    dateien: liste,
    gross: liste.filter((d) => d.bytes >= Medienwahl.GROSS_AB).slice(0, 40),
    unbenutzt,
    ohneGroesse,
    begrenzt: chatTeil.gekuerzt || kanalTeil.gekuerzt,
    begrenztChats: chatTeil.gekuerzt,
    begrenztUnterthemen: kanalTeil.gekuerzt,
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
    .eq('media_url', zeile.media_url)
    .is('deleted_at', null)
    .select('id');
  if (fehler) throw fehler;
  if (!weg || weg.length !== 1) return { ok: false, error: 'Die Nachricht ließ sich nicht löschen.' };
  let dateiGeloescht = false;
  let hinweis = '';
  let erneut = null;
  let altbestand = false;
  if (pfad) {
    const dienst = dienstClient();
    if (dienst) {
      const { data: obj } = await dienst.from('medien_objekte').select('migriert_am').eq('pfad', pfad).maybeSingle();
      altbestand = !!obj?.migriert_am;
    }
    const r = await Medien.loeschen(client, nutzerId, pfad);
    dateiGeloescht = !!r?.ok;
    if (!dateiGeloescht) {
      // Warum nicht? Ist die Datei frei, war es ein technischer Fehler: dann
      // erneut anbieten (taucht auch unter „Nicht mehr verwendet“ auf).
      const { data: frei } = await client.rpc('medium_loeschrecht', { p_pfad: pfad });
      if (frei) {
        erneut = pfad;
        hinweis = 'Die Nachricht ist gelöscht, die Datei noch nicht: ' + (r?.error || 'Fehler beim Speicher') + ' Unter „Nicht mehr verwendet“ erneut löschen.';
      } else hinweis = 'Die Nachricht ist gelöscht. Die Datei bleibt, weil sie noch an anderer Stelle steckt (z. B. weitergeleitet).';
    }
  }
  // Umgezogene Altmedien (Schema 116): Die abrufbare Kopie ist weg, die
  // gesperrte Sicherung beim alten Speicher bleibt (bunny_ursprung_frei = false).
  if (dateiGeloescht && altbestand) hinweis = 'Gelöscht — für niemanden mehr abrufbar. Eine gesperrte Sicherungskopie beim früheren Speicher bleibt bestehen; niemand kann sie öffnen.';
  return { ok: true, dateiGeloescht, hinweis, erneut, altbestand };
}

module.exports = { groessen, uebersicht, endgueltig, pfadVonAdresse, lesbarePfade };
