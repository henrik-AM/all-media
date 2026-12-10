/**
 * Frische Prüfbrowser dürfen Cloud-Medien nicht bei jedem Lauf erneut laden.
 * Kein automatisches Nachfüllen, kein Freischalter: bis ein gemeinsames,
 * messbares Cloud-Budget existiert, bleiben diese Downloads gesperrt.
 * Lokale Medien über localhost/Loopback sind weiterhin erlaubt.
 * Keine Antworten aus einem Cache: Rechteprüfungen dürfen nie durch eine
 * früher gültige Unterschrift oder ein anderes Konto umgangen werden.
 * Schützt Browser-Medien von Supabase und Bunny. Node, Server und Simulator haben eigene Grenzen.
 *
 * Ausnahme feste Beispielmedien (06.11.2026): Die Starter-Storys (Schema 45)
 * zeigen auf `…/object/public/media/beispiel/story-*.jpg`. Seit dem Umzug
 * (Schema 116) liegen sie nur noch bei Bunny; ein lokaler Prüfserver ohne
 * BUNNY_* kann sie nicht unterschreiben und reicht die rohe, tote Adresse
 * durch. Jeder Lauf mit Startseite endete so mit Exit 2 (_aktionen, _kanal),
 * obwohl alle Prüfungen grün waren. Diese Adressen bekommen ein lokales
 * Ersatz — nur unsigniert, nur Ordner `beispiel`, nur Bild- und MP4-Dateien.
 * `beispiel` darf ohnehin jeder sehen; eine Rechteprüfung wird nicht umgangen.
 *
 * Videos (07.11.2026): bis dahin bekam jedes Beispielvideo das 4-s-Testvideo
 * (320×240) — ohne Range-Antwort. Damit fielen player und querformat:
 * Kapitel jenseits von 4 s wurden zu Recht ausgeblendet, die Länge stand auf
 * 0:04 statt 1:00, Spulen blieb bei 0,0 s (Chromium spult nur mit 206), und
 * das Vollbild maß ein 4:3-Bild. Jetzt bekommt jedes Video ein Ersatzbild
 * GLEICHER Länge und Form wie das Original (app/tools/testmedien.js:
 * reel-* 60 s hochkant, clip-01 52 s quer, übrige clip-* 60 s quer), ein
 * einfarbiges H.264 von ~7 KB aus app/test/ersatzmedien/, mit Range-Antworten.
 *
 * Eigene Uploads DIESES Laufs (07.11.2026): Story, Beitrag und Community-Bild
 * lädt der Lauf selbst hoch und bekommt sie unterschrieben zurück; die
 * Oberfläche zeigt sie danach an. Das war bei feedback/erstellen/kamera der
 * einzige verbliebene Grund für Exit 2 (alle Prüfungen grün). Ersatz gibt es
 * nur für Dateien im Namensschema der Uploadwege
 * (`<ordner>/<uuid>-<millisekunden>-<zufall>.<endung>`, web/server/medien.js
 * und app/lib/supabaseStorage.ts) mit Zeitstempel ab Start dieses Prozesses
 * — also nichts aus dem Bestand und nichts von früheren Läufen. Es wird
 * nichts aus der Cloud geladen; die Unterschrift hat der Server schon
 * ausgestellt, eine Rechteprüfung wird nicht übersprungen. Jeder Ersatz steht
 * im Log (`ersetzt (eigener Upload): …`).
 *
 * Profilbilder (03.12.2026, Henriks Ja): Echte Konten (Henrik) und
 * Testkonten aus Sichtabnahmen tragen Profilbilder im Bestand. Sie
 * erscheinen in Communitys und Chats jedes Prüfkontos; im Gesamtlauf vom
 * 30.11. brachen so 32 von 133 Läufen mit Exit 2 ab, obwohl alle
 * Prüfungen grün waren. Profilbilder (Ordner `avatars`, nur Bilder)
 * bekommen deshalb das Ersatzbild, gleich von wem. Es wird nichts
 * heruntergeladen; die Unterschrift hat der Server schon ausgestellt, eine
 * Rechteprüfung wird nicht übersprungen. Andere Ordner bleiben gesperrt.
 * Nur unterschriebene Adressen (Supabase sign/ mit token, Bunny mit
 * token+expires); alles andere bleibt gesperrt.
 *
 * Bestandsprüfung (08.12.2026): siehe quelleGeprueft — kein Ersatz ohne
 * gültige Unterschrift und ohne Datei im Bestand.
 */
const net = require('node:net');
let gesperrt = false;
process.on('exit', () => { if (gesperrt) process.exitCode = 2; });

function bunnyHost(host) {
  const normalisiert = host.toLowerCase().replace(/\.$/, '');
  const pullHost = process.env.BUNNY_PULL_HOST?.trim();
  const konfiguriert = pullHost && URL.parse(
    pullHost.includes('://') ? pullHost : `https://${pullHost}`
  )?.hostname.toLowerCase().replace(/\.$/, '');
  // Eigener Medien-Host seit 10.12.2026 (Welle 3): Render liefert über ihn aus,
  // auch wenn der Prüfprozess BUNNY_PULL_HOST nicht in der Umgebung hat.
  return normalisiert.endsWith('.b-cdn.net') || normalisiert === 'medien.all-media.app' || normalisiert === konfiguriert;
}

function cloudMedium(adresse) {
  const url = new URL(adresse);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const lokal = host === 'localhost' || host === '::1' ||
    (net.isIP(host) === 4 && host.startsWith('127.'));
  return !lokal && (bunnyHost(host) ||
    /^\/storage\/v1\/(?:object|render\/image)(?:\/|$)/.test(url.pathname));
}

// Kleinstes gültiges PNG (1×1, grau) als lokales Ersatzbild.
const ERSATZBILD = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4BwAAzgDNGzVPuAAAAABJRU5ErkJggg==',
  'base64');

// Ersatzvideos gleicher Länge und Form wie die Originale; erst bei Bedarf gelesen.
const ERSATZ_ORDNER = require('node:path').join(__dirname, 'ersatzmedien');
const ersatzvideos = new Map();
function ersatzvideoName(datei) {
  if (/^reel-/i.test(datei)) return 'hoch-60.mp4';
  if (/^clip-01\./i.test(datei)) return 'quer-52.mp4';
  return 'quer-60.mp4';
}

function bunnySigniert(url) {
  return bunnyHost(url.hostname) && !url.hash && url.searchParams.size === 2 &&
    /^HS256-[A-Za-z0-9_-]+$/.test(url.searchParams.get('token') || '') &&
    /^\d+$/.test(url.searchParams.get('expires') || '');
}

/** Festes Beispielmedium (Schema 43/45), mit lokalem Ersatz. */
function festesBeispiel(adresse) {
  const url = new URL(adresse);
  const prefix = '/storage/v1/object/public/media';
  const pfad = bunnySigniert(url) ? url.pathname
    : !url.search && !url.hash && url.pathname.startsWith(prefix + '/') && url.pathname.slice(prefix.length);
  if (!pfad) return null;
  const treffer = /^\/beispiel\/[A-Za-z0-9_-]+\.(jpe?g|png|webp|mp4)$/i.exec(pfad);
  if (!treffer) return null;
  return treffer[1].toLowerCase() === 'mp4' ? 'video' : 'bild';
}

const LAUFSTART = Date.now() - 60 * 1000; // eine Minute Spiel für Uhrabweichung zum Server

/** Vom laufenden Prüflauf selbst hochgeladene Datei? 'bild', 'video' oder null. */
function eigenerUploadDiesesLaufs(adresse, ab = LAUFSTART) {
  const url = new URL(adresse);
  const pfad = bunnySigniert(url)
    ? url.pathname
    : /^\/storage\/v1\/object\/(?:sign|public)\/media(\/.*)$/.exec(url.pathname)?.[1];
  if (!pfad) return null;
  const treffer = /^\/(?:messages|stories|avatars|posts|insights)\/[0-9a-f-]{36}-(\d{13})-(?:[a-z0-9]{4,12}|[a-f0-9]{32})\.(jpe?g|png|webp|mp4|mov|webm)$/i.exec(pfad);
  if (!treffer || Number(treffer[1]) < ab) return null;
  return /^(mp4|mov|webm)$/i.test(treffer[2]) ? 'video' : 'bild';
}

/** Profilbild aus dem Bestand (Ordner avatars, nur Bild)? 'bild' oder null.
 *  Nur die Bunny-Form mit token+expires: nur deren Unterschrift lässt sich
 *  lokal nachrechnen (Supabase-Form kam in keinem Lauf vor, bleibt gesperrt). */
function profilbild(adresse) {
  const url = new URL(adresse);
  if (!bunnySigniert(url)) return null;
  return /^\/avatars\/[A-Za-z0-9_-]+\.(jpe?g|png|webp)$/i.test(url.pathname) ? 'bild' : null;
}

/*
 * Bestandsprüfung vor jedem Ersatz (Henrik 08.12.2026): Ersatz darf keinen
 * echten Fehler verdecken. Ohne Download aus der Cloud:
 *  - Bunny-Unterschrift mit BUNNY_TOKEN_KEY nachrechnen (wie der Server,
 *    web/server/bunny.js) und Ablauf gegen die Uhr prüfen;
 *  - Bestand (beispiel/, avatars/) gegen die Verzeichnisliste des
 *    Bunny-Speichers prüfen (nur Namen, je Ordner einmal pro Prozess, bei
 *    Fehltreffer einmal neu).
 * Schlüssel aus der Umgebung oder web/.env.local (wie lokal.js; im Worktree
 * ohne eigene Datei die des Hauptordners, web/server/env-lokal.js), ohne
 * process.env zu verändern. Fehlt die Konfiguration, gibt es keinen Ersatz:
 * der Lauf endet mit Exit 2 und nennt den Grund. Supabase-Unterschriften
 * lassen sich lokal nicht nachrechnen und bekommen darum keinen Ersatz.
 */
let pruefer = null;
function bestandspruefungSetzen(neu) { pruefer = neu; listen.clear(); }
function standardPruefer() {
  const fs = require('node:fs');
  const path = require('node:path');
  const umgebung = { ...process.env };
  const datei = require('../../web/server/env-lokal.js').envLokalPfad(path.join(__dirname, '..', '..'));
  if (datei) {
    for (const [k, v] of Object.entries(require('node:util').parseEnv(fs.readFileSync(datei, 'utf8')))) {
      if (umgebung[k] === undefined) umgebung[k] = v;
    }
  }
  const bunny = require('../../web/server/bunny.js');
  const konfig = bunny.konfigurationAus(umgebung);
  if (!konfig.ok) return { fehlt: 'Bunny-Konfiguration fehlt (web/.env.local)' };
  const adapter = bunny.erstelleBunny(konfig);
  return { jetzt: () => Date.now(), schluessel: konfig.tokenSchluessel, auflisten: (o) => adapter.auflisten(o) };
}
const listen = new Map();
async function ordnerListe(p, ordner, neu) {
  if (neu || !listen.has(ordner)) {
    listen.set(ordner, Promise.resolve(p.auflisten(ordner))
      .then((r) => (r && r.ok ? new Set(r.dateien.map((d) => d.name)) : null), () => null));
  }
  return listen.get(ordner);
}
/** null = geprüft; sonst der Grund, warum es keinen Ersatz gibt. */
async function quelleGeprueft(adresse, { bestand }) {
  if (!pruefer) pruefer = standardPruefer();
  const p = pruefer;
  if (p.fehlt) return p.fehlt;
  const url = new URL(adresse);
  if (bunnySigniert(url)) {
    const ablauf = url.searchParams.get('expires');
    if (Number(ablauf) * 1000 <= p.jetzt()) return 'Unterschrift abgelaufen';
    const { token } = require('../../web/server/bunny.js').tokenRechnen({ schluessel: p.schluessel, pfad: url.pathname, ablauf });
    const da = Buffer.from(url.searchParams.get('token'));
    const soll = Buffer.from(token);
    if (da.length !== soll.length || !require('node:crypto').timingSafeEqual(da, soll)) return 'Unterschrift ungültig';
  } else if (url.searchParams.size || !/^\/storage\/v1\/object\/public\/media\/beispiel\//.test(url.pathname)) {
    return 'Unterschrift lokal nicht prüfbar';
  }
  if (!bestand) return null;
  const teile = (bunnySigniert(url) ? url.pathname : url.pathname.slice('/storage/v1/object/public/media'.length)).split('/');
  const [ordner, name] = [teile[1], teile[2]];
  let liste = await ordnerListe(p, ordner, false);
  if (liste && liste.has(name)) return null;
  liste = await ordnerListe(p, ordner, true);
  if (!liste) return 'Bestand nicht lesbar';
  return liste.has(name) ? null : 'Datei fehlt im Bestand';
}

/**
 * Antwort für ein Beispielmedium. Videos mit Range-Unterstützung: ohne
 * 206/Content-Range lässt Chromium nicht spulen (currentTime bleibt 0).
 */
function ersatzFuer(art, adresse, bereich) {
  if (art === 'bild') return { status: 200, contentType: 'image/png', body: ERSATZBILD };
  const name = ersatzvideoName(new URL(adresse).pathname.split('/').pop());
  if (!ersatzvideos.has(name)) {
    ersatzvideos.set(name, require('node:fs').readFileSync(require('node:path').join(ERSATZ_ORDNER, name)));
  }
  const ganz = ersatzvideos.get(name);
  const t = /^bytes=(\d*)-(\d*)$/.exec(String(bereich || '').trim());
  if (!t || (t[1] === '' && t[2] === '')) {
    return { status: 200, contentType: 'video/mp4', headers: { 'Accept-Ranges': 'bytes' }, body: ganz };
  }
  let von = t[1] === '' ? Math.max(0, ganz.length - Number(t[2])) : Number(t[1]);
  let bis = t[1] === '' || t[2] === '' ? ganz.length - 1 : Math.min(Number(t[2]), ganz.length - 1);
  if (von >= ganz.length || von > bis) {
    return { status: 416, headers: { 'Content-Range': `bytes */${ganz.length}` }, body: '' };
  }
  return {
    status: 206,
    contentType: 'video/mp4',
    headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${von}-${bis}/${ganz.length}` },
    body: ganz.subarray(von, bis + 1),
  };
}

const ersetzteProfilbilder = new Set();
async function medienEgressSchuetzen(ziel) {
  if (ziel.__medienEgressSchutz) return ziel;
  ziel.__medienEgressSchutz = true;
  await ziel.route((url) => cloudMedium(url.href), async (route) => {
    const anfrage = route.request?.();
    const adresse = anfrage?.url();
    const art = adresse && festesBeispiel(adresse);
    const eigen = !art && adresse && eigenerUploadDiesesLaufs(adresse);
    const avatar = !art && !eigen && adresse && profilbild(adresse);
    let grund = null;
    if (art || eigen || avatar) {
      grund = await quelleGeprueft(adresse, { bestand: !eigen }).catch((f) => 'Prüfung gescheitert: ' + f.message);
    }
    if (!grund && art) return route.fulfill(ersatzFuer(art, adresse, anfrage.headers?.()?.range));
    if (!grund && eigen) {
      console.log('  ersetzt (eigener Upload): ' + new URL(adresse).pathname);
      return route.fulfill(ersatzFuer(eigen, adresse, anfrage.headers?.()?.range));
    }
    if (!grund && avatar) {
      const pfad = new URL(adresse).pathname;
      if (!ersetzteProfilbilder.has(pfad)) console.log('  ersetzt (Profilbild): ' + pfad);
      ersetzteProfilbilder.add(pfad);
      return route.fulfill(ersatzFuer('bild', adresse));
    }
    // Auch ein funktionaler Test darf mit fehlenden Medien nicht grün enden.
    process.exitCode = 2;
    if (!gesperrt) console.error('ABBRUCH: Cloud-Medium im Prüflauf gesperrt; lokale Testmedien verwenden.');
    // Pfad ohne Unterschrift/Abfrage nennen, damit die Quelle auffindbar ist.
    if (adresse) console.error('  gesperrt' + (grund ? ` (${grund})` : '') + ': ' + new URL(adresse).pathname.replace(/^\/bcdn_token=[^/]*/, ''));
    gesperrt = true;
    await route.abort('blockedbyclient');
  });
  return ziel;
}

module.exports = { cloudMedium, festesBeispiel, eigenerUploadDiesesLaufs, profilbild, quelleGeprueft, bestandspruefungSetzen, ersatzFuer, ersatzvideoName, medienEgressSchuetzen };
