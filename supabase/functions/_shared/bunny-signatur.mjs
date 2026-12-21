// Geprüfte Bunny-Pfad- und Token-Regeln für Express und die Edge Function.
import crypto from 'node:crypto';

/*
 * Die Ablagen. Dieselbe Liste wie ORDNER in medien.js und Ordner in
 * app/lib/supabaseStorage.ts; `beispiel` sind die festen Testmedien
 * (Schema 43/45), die nur der Umzug kopiert und jeder sehen darf.
 */
const ORDNER = ['messages', 'stories', 'avatars', 'posts', 'insights', 'ptt', 'instants'];
const ORDNER_LESEN = [...ORDNER, 'beispiel', '_probe'];

/*
 * Feste Viertelstundenfenster halten identische Adressen im Browsercache.
 * Ohne Purge-Schlüssel höchstens eine Stunde gültig, einschließlich Rundung.
 * 45 Minuten Basis + maximal 15 Minuten Rundung. Kürzere Probetoken bleiben kurz.
 */
const FENSTER_S = 15 * 60;
const STANDARD_SEKUNDEN = 45 * 60;

/*
 * Pfade. Dieselbe Regel wie `pfadAus` in medien.js: genau `ordner/datei`,
 * Datei nur aus [A-Za-z0-9._-], kein `..`. Wichtig vor allem beim Löschen:
 * Bunny löscht ein VERZEICHNIS samt Inhalt. `loeschen('posts/')` darf nie
 * beim Speicher ankommen.
 */
function pfadPruefen(pfad, ordnerListe = ORDNER) {
  if (typeof pfad !== 'string') return null;
  if (pfad.startsWith('instants/')) return ordnerListe.includes('instants') && /^instants\/[0-9a-f-]{36}\/[A-Za-z0-9_-]+\.jpg$/.test(pfad) ? pfad : null;
  if (!/^(?:[a-z]+|_probe)\/[A-Za-z0-9._-]+$/.test(pfad) || pfad.includes('..')) return null;
  const [ordner, datei] = pfad.split('/');
  if (!ordnerListe.includes(ordner)) return null;
  if (datei.startsWith('.')) return null;
  return pfad;
}

/* ------------------------------------------------------------------ */
/* Token-Rechnung (Advanced Token Authentication, HMAC-SHA256)         */
/* ------------------------------------------------------------------ */

/*
 * Nach der offiziellen Doku:
 *
 *   token = "HS256-" + Base64URL(HMAC-SHA256(token_schluessel,
 *             signatur_pfad + expires + signierdaten))
 *
 * signatur_pfad  der Pfad der Adresse, oder token_path, wenn gesetzt
 * signierdaten   alle weiteren Parameter alphabetisch, `k=v` mit `&`,
 *                ohne `token` und `expires`, Werte ROH (in der Adresse
 *                stehen sie URL-kodiert)
 *
 * Keine IP-Bindung: mobile Netze wechseln die Adresse, die Doku warnt
 * selbst davor, und die Pull Zone müsste dafür auf eine Adressfamilie
 * festgelegt werden. Darum fehlt hier der Teil `user_ip` und das Kennzeichen
 * `1-`.
 *
 * Eigene Umsetzung, geprüft gegen die Prüfwerte des offiziellen
 * Bunny-Repos (app/test/_bunny_einheit.js).
 */
function tokenRechnen({ schluessel, pfad, ablauf, parameter = {}, tokenPfad = '' }) {
  const alle = { ...parameter };
  if (tokenPfad) alle.token_path = tokenPfad;
  const sortiert = Object.entries(alle).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const signierdaten = sortiert.map(([k, v]) => `${k}=${v}`).join('&');
  const hmac = crypto.createHmac('sha256', schluessel);
  hmac.update(tokenPfad || pfad);
  hmac.update(String(ablauf));
  hmac.update(signierdaten);
  const token = 'HS256-' + hmac.digest('base64url');
  const angehaengt = sortiert.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return { token, angehaengt };
}

/**
 * Die ganze unterschriebene Adresse.
 *
 * `verzeichnis: true` legt den Token in den Pfad (`/bcdn_token=…/pfad`).
 * Den braucht nur HLS (Bunny Stream, der Rückfall aus Henriks Festlegung):
 * der Spieler löst die Segmente relativ zur Liste auf und trägt den Token
 * so automatisch mit. Für eine MP4-Datei genügt die Query-Form.
 */
function adresseBauen({ basis, schluessel, pfad, ablauf, parameter = {}, tokenPfad = '', verzeichnis = false }) {
  const { token, angehaengt } = tokenRechnen({ schluessel, pfad, ablauf, parameter, tokenPfad });
  const rest = angehaengt ? `&${angehaengt}` : '';
  return verzeichnis
    ? `${basis}/bcdn_token=${token}${rest}&expires=${ablauf}${pfad}`
    : `${basis}${pfad}?token=${token}${rest}&expires=${ablauf}`;
}

/** Ablauf auf das nächste volle Fenster aufgerundet (siehe FENSTER_S). */
function ablaufFuer(sekunden, jetztMs = Date.now()) {
  const ziel = Math.floor(jetztMs / 1000) + sekunden;
  return Math.ceil(ziel / FENSTER_S) * FENSTER_S;
}

function signierteMedienAdresse(basis, schluessel, pfad, sekunden = STANDARD_SEKUNDEN, { genauerAblauf = false, jetzt = Date.now() } = {}) {
  const geprueft = pfadPruefen(pfad, ORDNER_LESEN);
  if (!geprueft) return null;
  const dauer = Number.isFinite(sekunden) && sekunden > 0 ? Math.min(Math.floor(sekunden), STANDARD_SEKUNDEN) : STANDARD_SEKUNDEN;
  return adresseBauen({
    basis,
    schluessel,
    pfad: `/${geprueft}`,
    ablauf: genauerAblauf || dauer <= 60 ? Math.floor(jetzt / 1000) + dauer : ablaufFuer(dauer, jetzt),
  });
}

export { ORDNER, ORDNER_LESEN, FENSTER_S, pfadPruefen, tokenRechnen, adresseBauen, ablaufFuer, signierteMedienAdresse };
