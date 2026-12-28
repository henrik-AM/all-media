/**
 * Die All-Media-Website.
 *
 * Statische Seite aus ../public und die dazugehörige API. Dieselbe Datei
 * bedient die Fassung in der Cloud bei Render und den lokalen Server auf
 * Henriks Mac — beide teilen sich diesen Code, damit es keine zwei Stände
 * gibt.
 *
 * WAS SICH GEÄNDERT HAT
 *
 * Bis zum 31.08.2026 standen hier rund fünfhundert Zeilen Beispieldaten:
 * Anna, Bob, Clara, ihre Chats, Beiträge und Communitys. Jeder Endpunkt hat
 * darin herumgeschrieben und das Ergebnis zurückgegeben — nebenbei ging
 * derselbe Vorgang noch an Supabase, aber was der Browser sah, kam aus dem
 * Arbeitsspeicher. Zwei Folgen davon:
 *
 *   1. Nach jedem Neustart war alles wieder auf Anfang.
 *   2. Die App (Expo) las aus ihrer eigenen Kopie derselben Beispieldaten.
 *      Beide Fassungen konnten gar nicht denselben Stand haben.
 *
 * Jetzt ist die Datenbank die einzige Quelle. Es gibt keine Beispieldaten
 * mehr, auf die zurückgefallen werden könnte: was hier nicht aus Supabase
 * kommt, kommt nicht. Die Inhalte selbst stehen als echte Zeilen in der
 * Datenbank (SUPABASE_SCHEMA_6_inhalte.sql).
 *
 * Ohne Anmeldung ist nichts sichtbar. Das ist keine Härte, sondern die Regel
 * der Datenbank: Row Level Security lässt anonyme Zugriffe nicht zu. Die
 * Oberfläche zeigt in dem Fall die Anmeldung.
 */

const fs = require('node:fs');
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { anschlussAdresse } = require('./anschluss');
const supabaseApi = require('./supabase-api');
// Kasten 1.3: Grenzen und Link-Regel der Seite „Profil bearbeiten“ — gemeinsam mit der App.
const { inTeilen } = require('../../gemeinsam/inteilen');
const Profilfelder = require('../../gemeinsam/profilfelder');
// Kasten 28/7.8: eigenes Kontaktbild — Prüfung und Texte gemeinsam mit der App.
const Kontaktbild = require('../../gemeinsam/kontaktbild');
// Kästen 28/9 und 15: Beitreten oder Anfrage, Suchmuster (Schema 97).
const Beitritt = require('../../gemeinsam/beitritt');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const FolgeRegel = require('../../gemeinsam/folgen');
// Kästen 28/10.2 und 16: Community und Unterthema erstellen, Einladung (Schema 99).
const Erstellen = require('../../gemeinsam/erstellen');
const TeilenLinks = require('../../gemeinsam/teilen-links');
// Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je Bereich.
const BlockRegel = require('../../gemeinsam/blockieren');
const syncHandlers = require('./sync-handlers');
const { signiereMedien, signiereMeldebeleg, hochladen, hochladenVideo } = require('./medien');
const StoryRegeln = require('../../gemeinsam/story');
// Medienadressen nur vom eigenen Projekt (Schema 118, Codex-Review 05.11.2026).
const MedienAdresse = require('../../gemeinsam/medienadresse');
const { clientFuer, tokenAus, isConfigured, supabaseUrl, supabaseKey } = require('./supabase');
// Dieselbe Regel wie in der App — siehe gemeinsam/telefon.js.
const Telefon = require('../../gemeinsam/telefon');

// Wie ein eigener Kommentar in der Liste steht — gemeinsam mit der App.
const Kommentar = require('../../gemeinsam/kommentar');
// „Mein Verlauf" — dieselben Abfragen wie in der App (Kasten 10.1).
const Verlauf = require('../../gemeinsam/verlauf');
const SoundStellen = require('../../gemeinsam/soundstellen');
// Ringfarben und Vorschaubild von Playlists und Highlights (Kasten 12).
const Sammlungen = require('../../gemeinsam/sammlungen');
// Spendenziel: Formular, Stand, Frist (Kasten 12.3).
const Spende = require('../../gemeinsam/spende');
// „Feed steuern" (Kasten 24): Eingaben prüfen wie die App.
const Lenkung = require('../../gemeinsam/lenkung');
// Welcher Stand läuft hier? Einmal beim Start ermittelt, siehe version.js.
const VERSION = require('./version');
// Die Schreibweise des Kontakt-QR-Codes — dieselbe Datei, die auch der
// Browser laedt (gemeinsam/qr.js).
const QrKontakt = require('../../gemeinsam/qr');
// Zeichnet den Code. Dasselbe Paket benutzt die App (components/QrCode.tsx);
// zwei verschiedene Rechnungen haetten zwei verschiedene Codes ergeben.
const QRCode = require('qrcode');

const app = express();
const bunnyKonfig = require('./bunny').konfigurationAus();
const expoWeb = process.env.ALL_MEDIA_EXPO_WEB === '1';
const expoDist = path.resolve(__dirname, '../../app/dist');
const expoIndex = path.join(expoDist, 'index.html');
if (expoWeb && !fs.existsSync(expoIndex)) throw new Error('Expo-Web-Bundle fehlt: scripts/build-website-expo.sh ausführen.');
const publicDir = path.resolve(__dirname, '../public');
const bunnyQuellen = require('./medien').mitBunny() && bunnyKonfig.ok ? [bunnyKonfig.auslieferung] : [];

/*
 * Sicherheitspruefung 04.09.2026 (Fund 10).
 *
 * Die Seite ging bis heute ohne einen einzigen Sicherheits-Header online.
 * Nachgeprueft mit `curl -I`: keine Content-Security-Policy, kein
 * X-Content-Type-Options, kein HSTS, kein Schutz gegen Einbetten in einen
 * fremden Rahmen — dafuer `x-powered-by: Express`, das freundlich mitteilt,
 * womit man es zu tun hat.
 *
 * Das Escaping in public/app.js ist sauber (esc() an 311 Stellen), aber es
 * war die einzige Verteidigungslinie. Eine CSP ist die zweite: selbst wenn
 * irgendwo ein Zeichen durchrutscht, laedt der Browser kein fremdes Skript.
 *
 * ZUR CSP IM EINZELNEN
 *
 * `scriptSrc` erlaubt bewusst 'unsafe-inline' NICHT. Geprueft vor dem
 * Einschalten: index.html hat keinen einzigen Inline-Block und weder app.js
 * noch index.html ein onclick=/onload=-Attribut. Fremd geladen wird
 * nichts mehr (Leaflet liegt seit 22.10.2026 unter public/lib/).
 *
 * `styleSrc` erlaubt 'unsafe-inline', weil die Oberflaeche Farben und
 * Hintergruende ueber style-Attribute setzt (Avatare, Verlaeufe). Das ist
 * vertretbar: farbe() in public/app.js laesst nur Hex, rgb() und Verlaeufe
 * durch und weist alles mit <>"'`;\ ab, bevor es in ein Attribut geht.
 *
 * `connectSrc` und `imgSrc` brauchen Supabase — dort liegen Datenbank und
 * Medien. `frameAncestors: none` verbietet das Einbetten.
 */
const Gif = require('./gif');
app.disable('x-powered-by');
const direktiven = {
  defaultSrc: ["'self'"],
  /*
   * Keine fremde Quelle mehr fuer Code, Stil und Schrift.
   *
   * jsdelivr stand hier bis zum 04.09.2026 fuer supabase-js, cdnjs
   * (Leaflet) und Google Fonts (Inter) bis zum 22.10.2026. Alles liegt
   * jetzt unter public/lib/ und wird von uns selbst ausgeliefert: kein
   * Dritter steuert Code bei, und kein Seitenaufruf schickt die
   * IP-Adresse ohne Einwilligung an Google oder Cloudflare (TDDDG § 25).
   * Die Richtlinie verbietet es, hier wieder fremde Quellen einzutragen
   * (test:recht prueft das).
   */
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  fontSrc: ["'self'", 'data:'],
  // Kartenkacheln: OpenStreetMap und die Satellitenansicht (public/app.js).
  // Die drei Kartenansichten der Friend-Map: Standard (OpenStreetMap),
  // Satellit (ArcGIS) und Gelaende (OpenTopoMap). OpenTopoMap fehlte
  // hier bis zum 09.09.2026 — die Ansicht liess sich waehlen, blieb
  // aber leer, weil jede Kachel an der Richtlinie scheiterte.
  imgSrc: ["'self'", 'data:', 'blob:', supabaseUrl, ...bunnyQuellen,
    'https://*.tile.openstreetmap.org', 'https://server.arcgisonline.com',
    'https://*.tile.opentopomap.org'],
  mediaSrc: ["'self'", 'data:', 'blob:', supabaseUrl, ...bunnyQuellen],
  /*
   * `api.pwnedpasswords.com` kam am 13.09.2026 dazu: dort fragt
   * `gemeinsam/passwort.js` nach, ob ein gewähltes Passwort in einem
   * bekannten Datenleck steht. Verschickt werden nur die ersten fünf
   * Zeichen des SHA-1-Werts, nie das Passwort — die Begründung steht in
   * der Datei.
   *
   * `nominatim.openstreetmap.org` kam am 25.10.2026 dazu: Die Ortssuche
   * beim Standort senden (gemeinsam/ortsuche.js, Kasten 28/6.5) fragt
   * dort direkt aus dem Browser. Ohne den Eintrag blockte die CSP jede
   * Suche („Die Ortssuche antwortet gerade nicht"); der Prüflauf fing
   * die Anfrage mit page.route ab und lief ohne Supabase nie. Die
   * Datenschutzerklärung nennt die Ortssuche (gemeinsam/rechtstexte.js);
   * test:recht gleicht jede Quelle hier mit ihr ab.
   */
  // Bunny: „Auf dem Gerät sichern“ holt die Datei als Blob.
  connectSrc: ["'self'", supabaseUrl, ...bunnyQuellen, supabaseUrl.replace(/^http(s?):\/\//, 'ws$1://'),
    'https://api.pwnedpasswords.com', 'https://nominatim.openstreetmap.org'],
  frameAncestors: ["'none'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
};
app.use(
  helmet({
    contentSecurityPolicy: { directives: direktiven },
    // Render terminiert TLS davor; ein Jahr HSTS ist dort der Normalfall.
    hsts: { maxAge: 31536000, includeSubDomains: true },
    // Bilder und Medien aus dem Supabase-Speicher liegen auf einer anderen
    // Herkunft. Mit der strengen Voreinstellung laedt der Browser sie nicht.
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const vertraulicheAnfrage = (req) => req.headers.authorization !== undefined || req.headers.cookie !== undefined;
app.use((req, res, next) => {
  if (vertraulicheAnfrage(req) || /^\/api(?:\/|$)/i.test(req.path)) {
    res.set('Cache-Control', 'no-store');
  }
  next();
});
app.use(express.json({ limit: '2mb' }));

// Beide Recovery-Adressen bleiben vom normalen Anmeldefach getrennt.
app.get(['/reset-password', '/reset-password.html'], (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(publicDir, 'reset-password.html'));
});

// KLIPY nur, solange die GIF-Suche eingeschaltet ist; sonst bleibt die Seite dafür zu.
const klipy = (quelle) => (Gif.an() ? [quelle] : []);
const expoCsp = helmet.contentSecurityPolicy({ directives: {
  ...direktiven,
  scriptSrc: [...direktiven.scriptSrc, 'https://challenges.cloudflare.com'],
  // blob: für PDFs aus dem Chat (app/lib/dokument.ts setzt den Typ nach dem Inhalt, nie HTML).
  frameSrc: ["'self'", 'https://challenges.cloudflare.com', 'blob:'],
  connectSrc: [...direktiven.connectSrc, 'https://medien.all-media.app', 'blob:', 'data:', ...klipy('https://api.klipy.com'),
    // Der Chat-Export holt gesendete GIFs selbst. Auch bei ausgeschalteter Suche: Sonst bliebe er unvollständig.
    'https://static.klipy.com'],
  imgSrc: [...direktiven.imgSrc, 'https://medien.all-media.app', ...klipy('https://static.klipy.com')],
  mediaSrc: [...direktiven.mediaSrc, 'https://medien.all-media.app'],
} });

function expoSeite(req, res, next) {
  expoCsp(req, res, () => {
    res.set('Cache-Control', !vertraulicheAnfrage(req) && req.originalUrl === '/'
      ? 'public, max-age=0, s-maxage=86400' : 'no-store');
    res.sendFile(expoIndex, { cacheControl: false }, (error) => { if (error) next(error); });
  });
}

if (expoWeb) {
  app.get(['/', '/index.html'], expoSeite);
  app.get('/favicon.ico', (_req, res) => res.sendFile(path.join(expoDist, 'favicon.ico')));
  app.use('/_expo/static', express.static(path.join(expoDist, '_expo/static'), {
    index: false, redirect: false, cacheControl: false,
    setHeaders(res, datei) {
      if (!vertraulicheAnfrage(res.req)) {
        res.setHeader('Cache-Control', /-[a-f0-9]{32}\.js$/.test(datei)
          ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
      }
    },
  }));
  app.use('/assets', express.static(path.join(expoDist, 'assets'), {
    index: false, redirect: false, maxAge: 300 * 1000,
  }));
}
app.use(express.static(publicDir));

/*
 * `gemeinsam/` liegt eine Ebene ueber `web/` und faellt deshalb nicht unter
 * die Statik oben. Der Browser braucht von dort zwei Dateien: `tweetnacl.js`
 * und `krypto.js`, dieselben, die auch die App und die Pruefläufe benutzen.
 *
 * Warum nicht kopieren: eine Kopie der Kryptoschicht, die von der anderen
 * abweicht, heisst nicht „sieht anders aus", sondern „die andere Seite kann
 * es nicht mehr lesen". Deshalb wird derselbe Ordner ausgeliefert.
 *
 * Auf Render geht das auf, weil `render.yaml` kein `rootDir` setzt und das
 * ganze Verzeichnis geklont wird. Fiele das je weg, waere hier 404 — und die
 * Website koennte keine Nachricht mehr oeffnen.
 */
app.use('/gemeinsam', express.static(path.join(__dirname, '..', '..', 'gemeinsam')));

/*
 * Kasten RS 1 (24.10.2026): die Rechtstexte ohne Anmeldung. Das Impressum
 * muss „leicht erkennbar, unmittelbar erreichbar" sein (§ 5 DDG), und die
 * App-Stores verlangen eine Adresse für die Datenschutzerklärung. Text aus
 * gemeinsam/rechtstexte.js — derselbe wie im Blatt der Website und der App.
 */
const Rechtstexte = require('../../gemeinsam/rechtstexte');
const Lizenzen = require('../../gemeinsam/lizenzen');
const htmlEsc = (t) => String(t).replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z]);
const rechtSeite = (titel, inhalt) => `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEsc(titel)} · All Media</title>
<style>
  body { font: 15px/1.55 -apple-system, system-ui, sans-serif; max-width: 720px; margin: 0 auto; padding: 24px 20px 64px; color: #1b1d22; }
  h1 { font-size: 26px; } h2 { font-size: 17px; margin-top: 28px; } p { margin: 0 0 10px; color: #3a3d45; }
  nav a, a { color: #6b4eff; } nav { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 14px; margin-bottom: 24px; }
  summary { cursor: pointer; padding: 8px 0; } summary small { color: #777; } pre { white-space: pre-wrap; overflow-wrap: anywhere; font-family: inherit; font-size: 13px; }
  .stand { font-size: 13px; color: #777; margin-top: 32px; }
  @media (prefers-color-scheme: dark) { body { background: #111317; color: #eceef2; } p { color: #c4c7cf; } }
</style></head><body>
<nav>${Rechtstexte.liste().map((d) => `<a href="/recht/${d.id}">${htmlEsc(d.titel)}</a>`).join('')}<a href="/recht/lizenzen">Lizenzhinweise</a><a href="/">Zu All Media</a></nav>
${inhalt}
</body></html>`;

app.get('/recht', (_req, res) => {
  // Dazu die Seiten für die Stores (Kinderschutz, Konto löschen ohne App, Kasten RS 1b).
  const seiten = Rechtstexte.SEITEN.map((id) => ({ id, titel: Rechtstexte.dokument(id).titel }));
  res.type('html').send(rechtSeite('Rechtliches', `<h1>Rechtliches</h1>${Rechtstexte.liste().concat(seiten, { id: 'lizenzen', titel: Lizenzen.TITEL })
    .map((d) => `<p><a href="/recht/${d.id}">${htmlEsc(d.titel)}</a></p>`).join('')}`));
});
app.get(['/impressum', '/datenschutz', '/kinderschutz'], (req, res) => res.redirect(301, '/recht' + req.path));
// Diese Adresse steht in der Play Console (Kontolöschung ohne App).
app.get('/konto-loeschen', (_req, res) => res.redirect(301, '/recht/konto_loeschen'));
// Lizenzhinweise (OF Allein 24): erzeugt aus den ausgelieferten Paketen, siehe app/tools/lizenzen.js.
app.get('/recht/lizenzen', (_req, res) => {
  res.type('html').send(rechtSeite(Lizenzen.TITEL, `<h1>${htmlEsc(Lizenzen.TITEL)}</h1><p>${htmlEsc(Lizenzen.EINLEITUNG)}</p>${Lizenzen.liste()
    .map((l) => `<details><summary>${htmlEsc(l.name)} <small>${htmlEsc([l.version, l.lizenz].filter(Boolean).join(' · '))}</small></summary><p><a href="${htmlEsc(l.url)}" rel="noopener noreferrer">Quelltext: ${htmlEsc(l.url)}</a></p><pre>${htmlEsc(l.text)}</pre></details>`).join('')}`));
});
app.get('/recht/:id', (req, res) => {
  const dok = Rechtstexte.dokument(req.params.id);
  if (!dok) return res.status(404).type('html').send(rechtSeite('Nicht gefunden', '<h1>Nicht gefunden</h1>'));
  res.type('html').send(rechtSeite(dok.titel, `<h1>${htmlEsc(dok.titel)}</h1>${dok.abschnitte
    .map((a) => `<h2>${htmlEsc(a.titel)}</h2>${a.text.map((t) => `<p>${htmlEsc(t)}</p>`).join('')}`).join('')}
    <p class="stand">Stand ${htmlEsc(Rechtstexte.STAND)} · Fassung ${dok.version}</p>`));
});

/*
 * Fund 10, zweiter Teil: ohne Bremse liefen Anmeldeversuche und teure
 * Endpunkte ungehindert. Supabase bremst seine eigenen Auth-Aufrufe, die
 * Express-Routen davor aber nicht.
 *
 * 300 Anfragen je Minute und Herkunft sind fuer eine Oberflaeche, die beim
 * Start ein Buendel Endpunkte zieht, reichlich bemessen — und fuer das
 * Durchprobieren von Nummern oder Kennungen zu wenig.
 *
 * Dass die Bremse gegriffen hat, wird protokolliert. Ohne diese Zeile ist ein
 * 429 von aussen nicht von einem langsamen Server zu unterscheiden: die
 * Oberflaeche bleibt einfach leer, und ein Prueflauf meldet daraufhin
 * "waiting for locator" — also an einer Stelle, an der gar nichts kaputt ist.
 */
app.set('trust proxy', 1);
app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    keyGenerator: (req) => rateLimit.ipKeyGenerator(anschlussAdresse(req)),
    // API_BREMSE_MAX nur für Prüfläufe gegen die lokale Supabase (pruefen-lokal.sh): dort
    // antwortet die Datenbank schneller, und Läufe wie sammlungen überschreiten 300/min.
    // Nur wirksam, wenn der Server auf eine Loopback-Supabase zeigt — in Produktion bleibt es bei 300.
    max: Number(process.env.API_BREMSE_MAX) > 0 && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(supabaseUrl || '')) ? Number(process.env.API_BREMSE_MAX) : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Zu viele Anfragen. Bitte kurz warten.' },
    handler: (req, res, _next, optionen) => {
      console.warn(
        `[Bremse] ${new Date().toISOString()} — ${req.ip} hat mehr als ` +
          `${optionen.max} Anfragen in einer Minute gestellt (${req.method} /api)`
      );
      res.status(optionen.statusCode).json(optionen.message);
    },
  })
);

/*
 * Keine Antwort unter /api darf zwischengespeichert werden.
 *
 * Bis zum 21.09.2026 schickte der Server zu diesen Listen nur ein ETag und
 * kein Cache-Control. Ohne Cache-Control darf ein Browser eine Antwort nach
 * eigener Schätzung wiederverwenden — bei `/api/gespeichert` oder
 * `/api/gelikt` heißt das: ein frisch gesetzter Like taucht in der Liste
 * nicht auf, obwohl er in der Datenbank steht. Genau das Bild, das Henrik am
 * 18.09. gemeldet hat ("Likes ... unter Videos/Profil kann ich sie nicht
 * sehen") — und es wäre auch nach dem Beheben der eigentlichen Ursache
 * zeitweise zurückgekommen.
 *
 * Dazu kommt das Naheliegende: unter /api stehen persönliche Daten. Die
 * gehören in keinen Zwischenspeicher, weder im Browser noch in einem Proxy.
 * Dateien liefert keine dieser Routen aus, es geht also keine Bandbreite
 * verloren.
 */
/*
 * Anmeldung.
 *
 * Die Oberfläche reicht ihr Zugangstoken im Kopf "Authorization: Bearer ..."
 * mit; hier wird daraus ein Datenbank-Client im Namen dieses Nutzers. Ohne
 * Anmeldung bleibt req.db null.
 */
/*
 * E16-4, Gegenprüfung R1–R3: Trägt die SITZUNG noch? Jede PostgREST-Anfrage
 * läuft durch vorab.anfrage_pruefen (Schema 141) und scheitert bei
 * abgemeldetem Gerät oder fehlendem Zwei-Faktor-Code mit PT403. Die Antwort
 * selbst (`false` = Kinderkonto wartet auf Freigabe) ist KEIN Sitzungsfehler —
 * diese Konten brauchen /api/alter usw. weiter (R3 Befund 3). Fehler/Netz → nein.
 * Ohne Merkzeit: jede Anfrage fragt frisch.
 */
async function sitzungTraegt(client) {
  /*
   * Nur PT403 (sitzung_beendet / zwei_faktor_noetig) ist eine echte Absage.
   * Andere Fehler (Netz, Zeitüberschreitung) bleiben ein Nein, werden aber
   * einmal wiederholt: sonst lief eine Aktion bei einem einzelnen Aussetzer
   * still ohne Anmeldung durch (Gesamtlauf 01.12., kontaktinfo).
   */
  for (let versuch = 1; versuch <= 2; versuch += 1) {
    try {
      const { error } = await client.rpc('konto_freigegeben');
      if (!error) return true;
      if (error.code === 'PT403' || /sitzung_beendet|zwei_faktor_noetig/.test(error.message || '')) return false;
      console.warn(`sitzungTraegt: Versuch ${versuch}: ${error.code || ''} ${error.message || ''}`.trim());
    } catch (fehler) {
      console.warn(`sitzungTraegt: Versuch ${versuch}: ${fehler?.message || fehler}`);
    }
  }
  return false;
}

app.use('/api', async (req, _res, next) => {
  req.db = null;
  req.nutzerId = null;
  req.schluesselId = null;

  const token = tokenAus(req);
  if (!token) return next();

  const client = clientFuer(token);
  if (!client) return next();

  try {
    const { data, error } = await client.auth.getUser();
    /*
     * E16-4 (Schema 141): getUser() kennt weder Zwei-Faktor noch abgemeldete
     * Geräte. Routen mit Dienstschlüssel (Uploads, Instants, Videoprüfung)
     * gingen sonst mit einer reinen Passwort-Sitzung durch. Eine Anfrage
     * durch PostgREST läuft durch vorab.anfrage_pruefen.
     */
    if (!error && data?.user && !(await sitzungTraegt(client))) {
      return next();
    }
    if (!error && data?.user) {
      req.db = client;
      client.nutzerId = data.user.id;
      req.nutzerId = data.user.id;
      // Der Geraetschluessel dieses Browsers (public/anmeldung.js), fuer die
      // Kuverts in supabase-api.js. Nur eine UUID wird durchgelassen.
      const schluessel = String(req.headers['x-krypto-schluessel'] || '');
      req.schluesselId = /^[0-9a-f-]{36}$/i.test(schluessel) ? schluessel : null;
    }
  } catch {
    // Abgelaufenes oder falsches Token: weiter als nicht angemeldet.
  }
  next();
});

// Lesende POSTs: zählen nicht als Schreibaktion (Codex-Gegenprüfung Runde 1/2).
const LESENDE_POSTS = /^\/(medien\/unterschreiben|messages\/[0-9a-f-]{36}\/stand)$/i;

/*
 * Zweite Bremse: je KONTO, nur für schreibende Anfragen (Paket 8; Entwurf
 * Sicherheitsprüfung 17.10.2026).
 *
 * Die Bremse oben zählt je Anschluss. Wer ein Konto über mehrere Anschlüsse
 * steuert, kam an ihr vorbei — und jede schreibende Aktion löst Arbeit und
 * Egress in Supabase aus, deren Kontingent am 10.10. das ganze Projekt
 * gesperrt hat. 150 je Minute ist weit mehr, als ein Mensch tippt.
 * Protokolliert wird das Konto, nie die Adresse (Einladungscodes, A09-001).
 */
app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    // Dieselbe Grenze wie je Anschluss: ein Konto bekommt über viele
    // Anschlüsse nicht mehr als über einen. Lesende POSTs (Unterschreiben)
    // zählen nicht — sonst brach Teilen an viele Empfänger mit 429 ab
    // (Codex-Gegenprüfung Paket 8).
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => !req.nutzerId || ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || LESENDE_POSTS.test(req.path),
    keyGenerator: (req) => `konto:${req.nutzerId}`,
    message: { ok: false, error: 'Zu viele Aktionen. Bitte kurz warten.' },
    handler: (req, res, _next, optionen) => {
      console.warn(
        `[Bremse] ${new Date().toISOString()} — Konto ${req.nutzerId} hat mehr als ` +
          `${optionen.max} Aktionen in einer Minute ausgelöst (${req.method} /api)`
      );
      res.status(optionen.statusCode).json(optionen.message);
    },
  })
);

// ============================================================================
// Hilfsmittel
// ============================================================================

/**
 * Umschlag für jeden Endpunkt, der die Datenbank braucht.
 *
 * Nimmt drei Dinge ab, die sonst zweiundfünfzig Mal dastünden: die Prüfung
 * auf Anmeldung, das try/catch und das Protokollieren. Ein Fehler in der
 * Datenbank wird zu einer Antwort mit Grund — nicht zu einer stillen leeren
 * Liste. Genau dieses Verschlucken hat monatelang verborgen, dass gar nichts
 * ankam.
 */
function route(fn) {
  return async (req, res) => {
    if (!req.db || !req.nutzerId) {
      return res.status(401).json({ ok: false, angemeldet: false, error: 'Bitte anmelden' });
    }
    /*
     * Fund 4: der Medieneimer ist nicht mehr oeffentlich. Jede Adresse, die
     * diese API herausgibt, wird unterschrieben — an einer Stelle, statt in
     * jedem der rund fuenfzig Umformer einzeln. Was der Aufrufer nicht lesen
     * darf, steht gar nicht erst in der Antwort.
     *
     * Warum `res.json` ueberschrieben wird und nicht nur der Rueckgabewert
     * behandelt: ein Teil der Handler nimmt `res` entgegen und antwortet
     * selbst (die Community-Endpunkte etwa). Die waeren sonst uebersehen —
     * und ein uebersehener Endpunkt liefert tote Bilder.
     */
    const jsonOriginal = res.json.bind(res);
    /*
     * ACHTUNG, hier steckt eine Falle, in die diese Aenderung zuerst
     * hineingelaufen ist: das Unterschreiben ist ein Netzaufruf, `res.json`
     * antwortet also nicht mehr sofort. `res.headersSent` bleibt einen
     * Moment lang `false`, obwohl die Antwort schon unterwegs ist. Die
     * Pruefung unten haette danach ein ZWEITES Mal geantwortet — und weil
     * `res.json(...)` jetzt `res` zurueckgibt, waere das Objekt `res` selbst
     * als Antwortkoerper verschickt worden.
     *
     * Deshalb ein eigener Merker, der synchron gesetzt wird.
     */
    let schonGeantwortet = false;
    res.json = (koerper) => {
      if (schonGeantwortet) return res;
      schonGeantwortet = true;
      // Der neue App-Weg liefert einen dauerhaften DB-Schlüssel getrennt von der Anzeige.
      // Jede Upload-Antwort bringt `url` (Datenbank) und `anzeige` (unterschrieben)
      // schon getrennt mit. Bis 07.11. wurde ohne Bunny auch `url` unterschrieben:
      // die Website schrieb dann eine sign/-Adresse in die Datenbank, und der
      // CHECK `<spalte>_eigener_eimer` (Schema 95) lehnte Story/Avatar ab.
      (req.path.startsWith('/api/hochladen')
        ? Promise.resolve(koerper) : signiereMedien(req.db, koerper))
        .then(jsonOriginal)
        .catch((fehler) => {
          console.error('Antwort konnte nicht unterschrieben werden:', fehler.message);
          // Auch im Rueckfall keine Medienadresse auf fremdem Host (Schema 118).
          let sicher = koerper;
          try { sicher = require('./medien').ohneFremdeMedien(koerper); } catch {}
          jsonOriginal(sicher);
        });
      return res;
    };

    try {
      const ergebnis = await fn(req, res);
      if (!schonGeantwortet && !res.headersSent && ergebnis !== undefined) res.json(ergebnis);
    } catch (fehler) {
      /*
       * Fund 14: hier stand `error: fehler.message`. Postgres nennt in seinen
       * Meldungen Tabellen-, Spalten- und Constraint-Namen — die gehoeren ins
       * Protokoll, nicht in die Antwort. Im Protokoll steht sie weiterhin
       * vollstaendig; das Verschlucken von Fehlern war ja der urspruengliche
       * Grund fuer diesen Umschlag und bleibt ausgeschlossen.
       */
      // Nur die feste Routenschablone: Pfad/Query können Einladungscodes tragen (OWASP A09-001).
      console.error(`${req.method} ${req.route?.path || '/api'} fehlgeschlagen:`, fehler?.code || 'UNBEKANNT');
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' });
      }
    }
  };
}

/** Aus dem Ergebnis eines Schreib-Handlers wird eine Antwort. */
function antwort(ergebnis, zusatz = {}) {
  if (!ergebnis) return { ok: false, error: 'Nicht angemeldet' };
  if (ergebnis.ok === false) return { ok: false, error: ergebnis.fehler || 'Hat nicht geklappt' };
  return { ok: true, ...ergebnis, ...zusatz };
}

/** Einen Beitrag laden, nicht zweimal 500 je Like (Egress-Sperre 10.10.). */
async function beitrag(req, id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''))) return null;
  const treffer = await supabaseApi.ladeBeitraege(req.db, req.nutzerId, { limit: 1, nurIds: [id] });
  return (treffer || []).find((b) => b.id === id) || null;
}

/*
 * Genau diese Beiträge laden. Gespeichert, Reposts, Markiert und Sammlungen
 * holten je Aufruf die neuesten 500 samt Folgeabfragen und siebten danach —
 * Egress für nichts, und Älteres als die 500 fehlte still. In Hunderterblöcken,
 * damit die Adresse mit .in() nicht zu lang wird.
 */
async function beitraegeMit(req, ids) {
  const liste = [...new Set(ids)].filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || '')));
  const bloecke = [];
  for (let i = 0; i < liste.length; i += 100) bloecke.push(liste.slice(i, i + 100));
  const teile = await Promise.all(bloecke.map((block) =>
    supabaseApi.ladeBeitraege(req.db, req.nutzerId, { limit: block.length, nurIds: block })));
  return teile.flatMap((t) => t || []);
}

// ============================================================================
// Zustand und Zugangsdaten
// ============================================================================

/*
 * Zustand des Backends. Zeigt in einem Blick, ob die Website wirklich mit der
 * Datenbank spricht. Ohne diesen Endpunkt sieht "es läuft" genauso aus wie
 * "es kommt nichts an" — genau das hat lange verschleiert, dass nichts ankam.
 */
app.get('/api/zustand', async (req, res) => {
  const ergebnis = {
    zeit: new Date().toISOString(),
    supabase: {
      konfiguriert: isConfigured(),
      url: supabaseUrl,
      quelle: process.env.SUPABASE_URL ? 'Umgebungsvariable' : 'Standardwert im Code',
    },
    version: VERSION,
    anmeldung: { angemeldet: Boolean(req.nutzerId), nutzerId: req.nutzerId },
    // Es gibt keine zweite Möglichkeit mehr. Ohne Anmeldung ist die Antwort
    // leer, nicht ersatzweise gefüllt.
    daten: req.nutzerId ? 'Supabase' : 'keine (nicht angemeldet)',
    beispieldaten: false,
  };

  if (isConfigured() && req.db) {
    try {
      const { count, error } = await req.db
        .from('profiles')
        .select('*', { count: 'exact', head: true });
      ergebnis.supabase.erreichbar = !error;
      ergebnis.supabase.profile = error ? null : count;
      if (error) ergebnis.supabase.fehler = syncHandlers.fuerMenschen(error);

      const { count: beitraege } = await req.db
        .from('posts')
        .select('*', { count: 'exact', head: true });
      ergebnis.supabase.beitraege = beitraege ?? null;
    } catch (fehler) {
      ergebnis.supabase.erreichbar = false;
      ergebnis.supabase.fehler = 'Die Verbindung zur Datenbank ist fehlgeschlagen.';
    }
  } else if (isConfigured()) {
    ergebnis.supabase.erreichbar = null;
    ergebnis.supabase.hinweis =
      'Ohne Anmeldung nicht prüfbar: die Regeln der Datenbank lassen anonyme Zugriffe nicht zu.';
  }

  res.json(ergebnis);
});

/*
 * Welcher Stand läuft hier gerade — ohne Anmeldung abrufbar.
 *
 * Bewusst ein eigener Endpunkt neben /api/zustand: die Frage "ist mein
 * Commit live?" muss sich beantworten lassen, bevor man sich anmeldet, und
 * ohne dass dafür die Datenbank befragt wird. Ein Aufruf von außen genügt:
 *
 *     curl https://all-media.app/api/version
 *
 * Steht dort ein anderer Commit als `git rev-parse --short HEAD` im Ordner,
 * hinkt der Deploy hinterher — oder es wurde nie committet.
 */
app.get('/api/version', (_req, res) => {
  res.json(VERSION);
});

/*
 * Die Zugangsdaten, mit denen sich die Oberfläche selbst bei Supabase
 * anmeldet. Der Schlüssel ist der öffentliche „publishable"-Schlüssel; er
 * steckt genauso im App-Bundle. Geschützt wird die Datenbank durch ihre
 * Regeln, nicht durch Geheimhaltung dieses Schlüssels.
 */
app.get('/api/konfiguration', (_req, res) => {
  // turnstileSiteKey: öffentlicher Schlüssel des Captcha-Widgets (Fahrplan
  // C5/C6). Leer = kein Captcha, App und Website melden sich wie bisher an.
  res.json({ supabaseUrl, supabaseKey, konfiguriert: isConfigured(), turnstileSiteKey: TURNSTILE_SITE_KEY });
});

/*
 * CAPTCHA-SEITE (Fahrplan Mail/Captcha C5/C6, Entwurf 19.11.2026)
 *
 * Supabase verlangt nach dem Captcha-Schalter bei jeder Anmeldung mit
 * Passwort, jeder Registrierung und „Passwort vergessen" ein Token von
 * Cloudflare Turnstile. Turnstile ist ein Skript von challenges.cloudflare.com.
 *
 * Es liegt bewusst NICHT auf der Hauptseite: deren CSP lässt nur Skripte vom
 * eigenen Server zu (Richtlinie 7.1, test:recht), und jeder Seitenaufruf
 * würde sonst die IP an Cloudflare schicken. Stattdessen diese eine kleine
 * Seite mit eigener, enger CSP. Sie wird nur geladen, wenn sich jemand
 * anmeldet — die Website zeigt sie in einem Rahmen (web/public/captcha.js),
 * die App in einer WebView (app/components/CaptchaHost.tsx). Ein Weg, eine
 * Seite, ein Turnstile-Hostname für beide Oberflächen.
 *
 * ⚠️ Vor dem Ausliefern mit Schlüssel: Cloudflare Turnstile in die
 * Datenschutzerklärung (gemeinsam/rechtstexte.js) und in die DIENSTE-Liste
 * von test/_rechtstexte_einheit.js — erst der Text, dann der Code.
 */
const TURNSTILE_SITE_KEY = (process.env.TURNSTILE_SITE_KEY || '').trim();
const TURNSTILE_QUELLE = 'https://challenges.cloudflare.com';
app.get('/captcha', (_req, res) => {
  res.set('Content-Security-Policy', [
    "default-src 'self'",
    `script-src 'self' ${TURNSTILE_QUELLE}`,
    `frame-src ${TURNSTILE_QUELLE}`,
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self'",
    "img-src 'self' data:",
    // Die Website bettet die Seite selbst ein; fremde Seiten dürfen es nicht.
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; '));
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sicherheitsprüfung</title>
<style>
  html,body{margin:0;height:100%;font-family:-apple-system,system-ui,sans-serif;background:transparent;color:#111}
  main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;box-sizing:border-box;text-align:center}
  #hinweis{font-size:14px;color:#555;max-width:320px}
</style></head>
<body><main>
  <div id="widget"></div>
  <div id="hinweis">Kurze Sicherheitsprüfung gegen automatisch angelegte Konten.</div>
</main>
<script src="/captcha-seite.js"></script>
</body></html>`);
});

/*
 * Das eigene Konto auf den Startzustand zurücksetzen.
 *
 * Für die Prüfläufe: sie sollen wiederholbar sein und keine Testgruppen oder
 * Testkommentare hinterlassen. Vorher stellte dieser Endpunkt die Beispiel-
 * daten im Arbeitsspeicher wieder her — die gibt es nicht mehr, also räumt
 * jetzt die Datenbank auf.
 *
 * Angefasst wird ausschließlich das eigene Konto. Ein Prüflauf kann damit
 * nichts anfassen, was jemand anderem gehört.
 */
/*
 * Eine Aufnahme aus dem Browser speichern.
 *
 * Die Website hatte bis zum 09.09.2026 keinen Hochladeweg — jede Aufnahme
 * blieb im `localStorage` des einen Browsers. Begruendung und Ablauf stehen
 * bei `hochladen` in web/server/medien.js. Gegenstueck in der App:
 * app/lib/supabaseStorage.ts.
 *
 * Warum ueber den Server und nicht direkt aus dem Browser in den Eimer: der
 * Browser hat kein Supabase-SDK geladen, nur `fetch` gegen diese eigene API.
 * Hochgeladen wird trotzdem mit dem Client des angemeldeten Nutzers
 * (`req.db`) — die Regeln des Speichers gelten also unveraendert.
 */
app.post('/api/hochladen', route(async (req) => {
  const { ordner, aufnahme } = req.body || {};
  return hochladen(req.db, req.nutzerId, String(ordner || ''), aufnahme);
}));

/** Trennt sich das Gerät, bekommt der laufende Upload das Abbruchsignal. */
async function mitAbbruch(res, tun) {
  const steuerung = new AbortController();
  const stop = () => { if (!res.writableEnded) steuerung.abort(); };
  res.on('close', stop);
  try { return await tun(steuerung.signal); } finally { res.off('close', stop); }
}

/*
 * Ein Video speichern — Kasten 15, Video-Storys auf der Website.
 *
 * Der Körper ist die Datei selbst (Content-Type video/mp4, video/quicktime
 * oder video/webm), der Ordner steht in der Adresse. Begründung bei
 * `hochladenVideo` in web/server/medien.js. Die Grenze von express.raw ist
 * die des Eimers (StoryRegeln.VIDEO_BYTES_HOECHSTENS); was darüber liegt,
 * bekommt 413 und den Satz aus videoPruefen, statt am Speicher zu scheitern.
 */
app.post(
  '/api/hochladen/video',
  // Erst die Anmeldung, dann lesen: sonst nähme der Server von jedem
  // Fremden bis zu 50 MB entgegen, nur um danach „Bitte anmelden" zu sagen.
  (req, res, next) =>
    req.db && req.nutzerId ? next() : res.status(401).json({ ok: false, angemeldet: false, error: 'Bitte anmelden' }),
  express.raw({ type: 'video/*', limit: StoryRegeln.VIDEO_BYTES_HOECHSTENS }),
  route((req, res) =>
    mitAbbruch(res, (signal) =>
      hochladenVideo(req.db, req.nutzerId, String(req.query?.ordner || ''), req.headers['content-type'], req.body, { signal })
    )
  )
);

// App und Website verwenden dieselbe authentifizierte Medienstelle.
app.get('/api/medien/konfiguration', route(async () => ({ok:true,anbieter:require('./medien').mitBunny()?'bunny':'supabase'})));
app.post('/api/hochladen/datei',
  (req,res,next)=>req.db && req.nutzerId ? next() : res.status(401).json({ok:false,error:'Bitte anmelden'}),
  // application/octet-stream: verschlossene Fotos aus Zweierchats (nur ordner=messages, siehe bunny.js).
  express.raw({type:['image/*','video/*','audio/mp4','application/octet-stream'],limit:StoryRegeln.VIDEO_BYTES_HOECHSTENS}),
  route((req,res)=>mitAbbruch(res,(signal)=>
    require('./medien').hochladenDatei(req.db,req.nutzerId,String(req.query.ordner||''),req.headers['content-type'],req.body,{signal,kontaktbild:req.query.zweck==='kontaktbild'&&req.query.ordner==='avatars'}))));
app.post('/api/medien/unterschreiben',route(async req=>require('./medien').unterschreiben(req.db,req.body?.pfade)));
/*
 * Nach „Konto löschen": vorgemerkte Dateien jetzt entfernen (Schema 177).
 * Bewusst ohne Anmeldung — das Konto gibt es dann nicht mehr. Der Aufruf nimmt
 * nichts entgegen und verrät nichts; gleichzeitige Aufrufe teilen sich einen Lauf.
 */
app.post('/api/medien/aufraeumen',(_req,res)=>{void require('./loeschauftraege').aufraeumen();res.status(202).json({ok:true});});
// Kasten 7 (Dezember 2026): Schlüssel der GIF-Suche, nur ab 16 und nur wenn eingeschaltet.
app.get('/api/gif-zugang', route(async (req) => Gif.zugang(req.db, req.nutzerId, req.query.geraet)));
app.post('/api/medien/loeschen',route(async req=>require('./medien').loeschen(req.db,req.nutzerId,req.body?.pfad)));
// E16-10 (Kasten 10): Größen angezeigter Medien, Speicher verwalten, eigene Medien endgültig löschen.
app.post('/api/medien/groessen',route(async req=>require('./speicher').groessen(req.db,req.body?.adressen)));
app.post('/api/speicher',route(async req=>require('./speicher').uebersicht(req.db,req.nutzerId)));
app.post('/api/speicher/endgueltig',route(async req=>require('./speicher').endgueltig(req.db,req.nutzerId,req.body?.nachrichtId)));

app.post('/api/reset', route(async (req) => {
  /*
   * Kontenpool (Schema 138/139): Bis zu vier Prüfplätze setzen zugleich
   * zurück. zuruecksetzen() wartet auf eine gemeinsame Sperre, weil alle
   * Resets dieselben Demo-Beitragszähler anfassen. Unter Last läuft das
   * Warten in die 8-s-Zeitgrenze der Rolle (57014), selten bleibt ein
   * Deadlock (40P01). Beides ist ein Stau, kein Fehler: kurz warten, neu.
   */
  let data, error;
  for (let versuch = 1; ; versuch++) {
    ({ data, error } = await req.db.rpc('zuruecksetzen', { ziel: req.nutzerId }));
    if (!error || !['57014', '40P01'].includes(error.code) || versuch >= 5) break;
    await new Promise((r) => setTimeout(r, 500 * versuch + Math.random() * 1000));
  }
  if (error) throw error;
  // "Kein Interesse" (Schema 55) kennt zuruecksetzen() nicht. Ohne diese
  // Zeile bliebe ein einmal ausgeblendeter Beitrag fuer jeden spaeteren
  // Prueflauf aus dem Feed verschwunden.
  const { error: keinFehler } = await req.db.from('kein_interesse').delete().eq('user_id', req.nutzerId);
  if (keinFehler) throw keinFehler;
  // Dasselbe für „Feed steuern" (Kasten 24, Schema 82): Einträge und der
  // Neustart-Zeitpunkt. Fehlt das Schema noch (42P01), ist nichts zu leeren.
  for (const tabelle of ['feed_lenkung', 'feed_neustart']) {
    const { error: lenkFehler } = await req.db.from(tabelle).delete().eq('user_id', req.nutzerId);
    if (lenkFehler && lenkFehler.code !== '42P01' && lenkFehler.code !== 'PGRST205') throw lenkFehler;
  }
  /*
   * Geräteschlüssel (Schema 31): jede Anmeldung eines Prüflaufs legt einen an.
   * Bis zum 09.10.2026 hatte das Prüfkonto 2068 davon — die Leseregel mit
   * teilt_chat() lief für jeden Chatpartner in die Zeitgrenze. Nur wenn
   * zuruecksetzen() gegriffen hat (also ein Testkonto, Schema 73), und nur
   * Schlüssel ohne Kuvert: die fünf jüngsten bleiben, ältere als eine Stunde gehen.
   */
  if (data?.ok !== false) {
    const { data: alle } = await req.db.from('krypto_schluessel')
      .select('id, created_at').eq('user_id', req.nutzerId).order('created_at', { ascending: false });
    const grenze = Date.now() - 60 * 60 * 1000;
    const alt = (alle || []).slice(5).filter((k) => new Date(k.created_at).getTime() < grenze).map((k) => k.id);
    for (let i = 0; i < alt.length; i += 100) {
      const stueck = alt.slice(i, i + 100);
      const { data: mitKuvert } = await req.db.from('message_keys').select('schluessel_id').in('schluessel_id', stueck);
      const behalten = new Set((mitKuvert || []).map((z) => z.schluessel_id));
      const weg = stueck.filter((id) => !behalten.has(id));
      if (weg.length) await req.db.from('krypto_schluessel').delete().in('id', weg).eq('user_id', req.nutzerId);
    }
  }
  return { ok: data?.ok !== false, ...(data || {}) };
}));

// ============================================================================
// Startdaten
// ============================================================================

/*
 * Alles, was die Oberfläche beim Start braucht.
 *
 * Nicht angemeldet ist kein Fehler: die Antwort sagt es und die Oberfläche
 * zeigt die Anmeldung. Deshalb 200 und nicht 401 — sonst protokollierte der
 * Browser bei jedem ersten Aufruf einen Ladefehler.
 */
app.get('/api/bootstrap', async (req, res) => {
  if (!req.db || !req.nutzerId) {
    return res.json({ angemeldet: false, quelle: 'keine', hinweis: 'Bitte anmelden' });
  }
  try {
    const daten = await supabaseApi.bootstrapData(req.db, req.nutzerId, req.schluesselId);
    // Fund 4: bootstrap geht an `route()` vorbei und braucht denselben Schritt.
    res.json(await signiereMedien(req.db, { angemeldet: true, ...daten }));
  } catch (fehler) {
    // Fund 14: Grund ins Protokoll, nicht in die Antwort.
    console.error('Startdaten fehlgeschlagen:', fehler.message);
    res.status(500).json({ angemeldet: true, error: 'Die Startdaten liessen sich nicht laden.' });
  }
});

// ============================================================================
// Chats
// ============================================================================

/*
 * Diese Route ist bewusst eng gefasst. `:was` würde sonst auch /accept, /read
 * und alles andere unter /api/chats/... abfangen — Express nimmt die erste
 * passende Route. Unbekanntes geht deshalb mit next() weiter.
 */
// Kasten 6.4 (E16-6): 'blockieren' steht nicht mehr hier — die Chat-Optionen
// öffnen das Blatt „<Name> blockieren" (POST /api/blockieren/:userId).
const CHAT_AKTIONEN = ['archiv', 'stumm', 'gelesen', 'loeschen', 'sperren', 'mitteilungen', 'favorit'];

app.post('/api/chats/:chatId/:was', (req, res, next) => {
  if (!CHAT_AKTIONEN.includes(req.params.was)) return next();
  return route(async () => {
    const { chatId, was } = req.params;

    const { data: chat } = await req.db.from('chats').select('id, name').eq('id', chatId).maybeSingle();
    if (!chat) return { ok: false, error: 'Diesen Chat gibt es nicht' };

    if (was === 'loeschen') {
      const e = await syncHandlers.handleLeaveChat(req.db, req.nutzerId, chatId);
      return antwort(e, { meldung: `„${chat.name}" gelöscht` });
    }

    if (was === 'favorit') {
      return antwort(await syncHandlers.handleMarkChatFavorite(req.db, req.nutzerId, chatId));
    }

    const wert = was === 'archiv' && typeof req.body?.wert === 'boolean' ? req.body.wert : undefined;
    const e = await syncHandlers.handleChatAction(req.db, req.nutzerId, chatId, was, wert);
    const meldungen = {
      archiv: [`„${chat.name}" archiviert`, `„${chat.name}" ist wieder in der Liste`],
      stumm: [`„${chat.name}" stummgeschaltet`, `„${chat.name}" ist nicht mehr stumm`],
      gelesen: ['Als gelesen markiert', 'Als ungelesen markiert'],
      sperren: [`„${chat.name}" ist gesperrt`, `„${chat.name}" ist wieder offen`],
      mitteilungen: [`Keine Mitteilungen mehr aus „${chat.name}"`, `Mitteilungen aus „${chat.name}" wieder an`],
    };
    const an = Boolean(e?.wert);
    return antwort(e, {
      archiviert: was === 'archiv' ? an : undefined,
      muted: was === 'stumm' ? an : undefined,
      unread: was === 'gelesen' ? (an ? 0 : 1) : undefined,
      gesperrt: was === 'sperren' ? an : undefined,
      aus: was === 'mitteilungen' ? an : undefined,
      meldung: (meldungen[was] || [])[an ? 0 : 1],
    });
  })(req, res);
});

/*
 * „Chat melden" (Chat-Einstellungen). Seit Kasten RS 3 über das neue
 * Verfahren (inhalt_melden, Schema 102): mit `nachricht` die eine Nachricht
 * (art 'message', Beleg wie vom Browser gebildet), sonst die andere Person im
 * Zweierchat (art 'user'). In einer Gruppe gibt es nicht „die" andere Person —
 * dort meldet man die einzelne Nachricht; vorher traf es still das erste
 * andere Mitglied.
 */
app.post('/api/chats/:chatId/melden', route(async (req) => {
  const b = req.body || {};
  if (b.nachricht) {
    return syncHandlers.handleInhaltMelden(req.db, req.nutzerId, { ...b, art: 'message', ziel: b.nachricht });
  }
  const { data: andere } = await req.db
    .from('chat_members')
    .select('user_id')
    .eq('chat_id', req.params.chatId)
    .neq('user_id', req.nutzerId);
  const liste = andere || [];
  if (!liste.length) return { ok: true, gemeldet: false, grund: 'ziel' };
  if (liste.length > 1) {
    return { ok: true, gemeldet: false, grund: 'gruppe', error: 'In einer Gruppe meldest du die einzelne Nachricht: lange darauf drücken → Melden.' };
  }
  return syncHandlers.handleInhaltMelden(req.db, req.nutzerId, { ...b, art: 'user', ziel: liste[0].user_id });
}));

app.post('/api/chats/:chatId/leeren', route(async (req) => {
  const e = await syncHandlers.handleClearChat(req.db, req.nutzerId, req.params.chatId);
  return antwort(e, { chats: await supabaseApi.ladeChats(req.db, req.nutzerId, 'messenger', req.schluesselId) });
}));

app.post('/api/chats/:chatId/read', route(async (req) =>
  antwort(await syncHandlers.handleChatAction(req.db, req.nutzerId, req.params.chatId, 'gelesen', true))
));

/*
 * Über eine eingegangene Chat-Anfrage entscheiden. Ohne Angabe: annehmen —
 * so hieß die Route vorher, und die App ruft sie weiterhin so auf.
 */
app.post('/api/chats/:chatId/accept', route(async (req) => {
  const annehmen = req.body?.annehmen !== false;
  const e = await syncHandlers.handleAcceptRequest(req.db, req.nutzerId, req.params.chatId, annehmen);
  return antwort(e, { chatId: req.params.chatId, zustand: e?.zustand });
}));

/*
 * Die Messenger-Anfrage aus einem Community-Chat (Feedback 21.09., Kasten 3).
 * Annehmen trägt beide als Kontakt ein und öffnet den Messenger-Chat;
 * ablehnen lässt alles unter Communitys.
 */
app.post('/api/chats/:chatId/messenger-anfrage', route(async (req) => {
  const e = await syncHandlers.handleMessengerAnfragen(req.db, req.nutzerId, req.params.chatId);
  return antwort(e, { chatId: req.params.chatId });
}));

app.post('/api/chats/:chatId/messenger-antwort', route(async (req) => {
  const annehmen = req.body?.annehmen === true;
  const e = await syncHandlers.handleMessengerAnfrageBeantworten(req.db, req.nutzerId, req.params.chatId, annehmen);
  return antwort(e, { chatId: req.params.chatId });
}));

/*
 * Die beiden Anfragezustaende eines Chats, frisch aus der Datenbank.
 *
 * Der Stand aus /api/bootstrap ist der vom letzten Laden. Hatte das
 * Gegenueber inzwischen geantwortet, war die Anfrage laengst angenommen
 * (Schema 21), das Eingabefeld aber noch gesperrt (24.09.2026). openChat in
 * public/app.js fragt deshalb beim Oeffnen hier nach. Gleiche Abfrage in
 * app/lib/daten.ts (ladeChatZustand).
 */
app.get('/api/chats/:chatId/zustand', route(async (req) => {
  const { data, error } = await req.db
    .from('chats')
    .select('anfrage_zustand, anfrage_von, messenger_anfrage, messenger_anfrage_von')
    .eq('id', req.params.chatId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false };
  return {
    ok: true,
    requestState: supabaseApi.anfrageZustand(data, req.nutzerId),
    messengerAnfrage: supabaseApi.messengerAnfrageZustand(data, req.nutzerId),
  };
}));

app.get('/api/messages/:chatId', route(async (req) =>
  supabaseApi.ladeNachrichten(req.db, req.params.chatId, req.nutzerId, req.schluesselId, req.query.sicherung === '1')
));

/*
 * Kasten 27 (06.10.2026): offene Chats und die Chatliste im Takt nachsehen.
 *
 * Henrik: „A schreibt ‚cxv', bei B kommt ‚cwkdew' an." Der Browser holte den
 * Verlauf genau einmal beim Oeffnen und die Chatliste nur beim Start — B sah
 * deshalb eine aeltere Nachricht als die, die A gerade geschrieben hatte.
 * Jetzt fragt der Browser alle paar Sekunden diesen kleinen Stand und holt
 * den Verlauf nur, wenn er sich geaendert hat (gemeinsam/chatabgleich.js).
 * Dieselben Abfragen macht die App direkt (app/lib/daten.ts).
 */
const nachrichtenStandRoute = route(async (req, res) => {
  const kuvertIds = req.method === 'POST' ? (req.body?.kuvertIds ?? []) : [];
  if (!require('../../gemeinsam/kryptodaten').kuvertListeGueltig(kuvertIds)) {
    return res.status(400).json({ ok: false, error: 'Ungültige Kuvertliste (höchstens 500 UUIDs)' });
  }
  return { ok: true, stand: await supabaseApi.ladeChatStand(req.db, req.params.chatId, false,
    req.schluesselId, kuvertIds) };
});
// GET bleibt für bestehende Clients; POST trägt begrenzte Pending-IDs im Körper.
app.get('/api/messages/:chatId/stand', nachrichtenStandRoute);
app.post('/api/messages/:chatId/stand', nachrichtenStandRoute);

app.get('/api/chatstand', route(async (req) => ({
  ok: true,
  stand: await supabaseApi.ladeChatlistenStand(req.db, req.nutzerId),
})));

/** Beide Chatlisten frisch — nur, wenn sich der Stand oben geaendert hat. */
app.get('/api/chats', route(async (req) => {
  const [chats, communityChats] = await Promise.all([
    supabaseApi.ladeChats(req.db, req.nutzerId, 'messenger', req.schluesselId),
    supabaseApi.ladeChats(req.db, req.nutzerId, 'community', req.schluesselId),
  ]);
  return { ok: true, chats, communityChats };
}));

/*
 * Den Geraetschluessel dieses Browsers anmelden.
 *
 * Es kommt nur der oeffentliche Teil an. Kaeme hier je der geheime an, waere
 * die ganze Verschluesselung wertlos — deshalb steht es auch so in
 * `web/public/krypto.js` und in Schema 31.
 */
// Nur eigene, bereits vorhandene Zuordnung; niemals ein Altpaar hier registrieren.
app.get('/api/krypto/altbestand', route(async (req) => {
  const oeffentlich = String(req.query.oeffentlich || '');
  const { data, error } = await req.db.from('krypto_schluessel').select('id, geraet')
    .eq('user_id', req.nutzerId).eq('oeffentlich', oeffentlich)
    .order('id', { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return { kontoId: req.nutzerId, id: data?.id || null, geraet: data?.geraet || null };
}));

app.post('/api/krypto/schluessel', route(async (req) => {
  const oeffentlich = String(req.body?.oeffentlich || '').trim();
  const geraet = String(req.body?.geraet || '').trim();
  if (!oeffentlich || !geraet) return { ok: false, error: 'Schlüssel unvollständig' };

  const { data, error } = await req.db
    .from('krypto_schluessel')
    .upsert(
      { user_id: req.nutzerId, geraet, art: 'web', oeffentlich },
      { onConflict: 'user_id,geraet' }
    )
    .select('id')
    .single();
  if (error) throw error;
  return { id: data.id };
}));

/*
 * Die Fakten fuer den Browser — er entscheidet mit `Krypto.sendeweg` selbst,
 * wie seine Nachricht hinausgeht (web/public/krypto.js), und verschliesst sie,
 * bevor sie diesen Server erreicht.
 *
 * Die eigenen Geraete sind in `schluessel` dabei und muessen es sein: ohne
 * sie koennte man seine eigene Nachricht am zweiten Geraet nicht mehr lesen.
 */
app.get('/api/krypto/empfaenger/:chatId', route(async (req) =>
  syncHandlers.kryptoFakten(req.db, req.params.chatId, req.nutzerId)
));

/*
 * Die oeffentlichen Schluessel eines Gegenuebers — fuer das Kontaktprofil.
 *
 * Die Zeile "Verschluesselung" dort soll nachsehen statt behaupten, genau wie
 * in der App. Bis zum 16.10.2026 ging hier nur der NEUESTE Schluessel hinaus,
 * und die Sicherheitsnummer zeigte nur ihn — ein untergeschobenes zweites
 * Geraet blieb unsichtbar (AR-04). Jetzt kommen alle; der Browser rechnet
 * daraus mit `Krypto.sicherheitsnummer` dieselbe Nummer wie die App.
 *
 * Neueste zuerst wie in der App: PostgREST gibt hoechstens 1000 Zeilen
 * heraus, und beide Seiten muessen dieselben hashen. Die Sicherheitsregel in
 * Schema 31 gibt fremde Schluessel ohnehin nur heraus, wenn man einen Chat
 * teilt — hier steht deshalb kein zweiter Filter im Code.
 */
app.get('/api/krypto/kontakt/:userId', route(async (req) => {
  const data = await require('../../gemeinsam/kryptodaten').schluesselHolen(req.db, [req.params.userId]);
  return { schluessel: data.map((k) => k.oeffentlich) };
}));

/*
 * Welche dieser Paare aus Konto und Absenderschluessel gibt es wirklich?
 * (AR-04, 16.10.2026)
 *
 * Der Browser prueft damit, ob eine verschluesselte Nachricht mit einem
 * Schluessel verschlossen wurde, den ihr Absender angemeldet hat
 * (KryptoWeb.absenderPruefen, gemeinsam/krypto.js `absenderPruefer`).
 * Gefragt wird gezielt nach den Paaren — klein, und ohne die
 * 1000-Zeilen-Grenze. Die Leseregel aus Schema 31 gibt fremde Schluessel nur
 * bei gemeinsamem Chat heraus; ein Paar, das man nicht sehen darf, gilt als
 * unbekannt. POST, weil die Liste in keine Adresse passt.
 */
app.post('/api/krypto/absender', route(async (req) => {
  const paare = (Array.isArray(req.body?.paare) ? req.body.paare : []).slice(0, 200);
  const konten = [...new Set(paare.map((p) => String(p?.userId || '')).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  const schluessel = [
    ...new Set(paare.map((p) => String(p?.schluessel || '')).filter((k) => /^[A-Za-z0-9+/=]{20,100}$/.test(k))),
  ];
  if (!konten.length || !schluessel.length) return { gefunden: [] };
  const data = await require('../../gemeinsam/kryptodaten').schluesselHolen(req.db, konten, schluessel);
  return { gefunden: data };
}));

app.post('/api/messages/:chatId', route(async (req) => {
  /*
   * Zwei Formen, je nachdem ob der Browser verschliessen konnte.
   *
   * Verschluesselt kommt hier gar kein Text mehr an — nur Chiffre, Nonce,
   * Absenderschluessel und die Kuverts. Das ist der Punkt der Sache: dieser
   * Server steht bei Render und soll nicht mitlesen koennen.
   */
  const krypto = Number(req.body?.krypto || 0);
  const text = String(req.body?.text || '').trim();
  if (!krypto && !text) return { ok: false, error: 'Text erforderlich' };
  if (krypto && !req.body?.chiffre) return { ok: false, error: 'Chiffre erforderlich' };

  const sperre = await chatGesperrt(req, req.params.chatId);
  if (sperre) return { ok: false, error: sperre };

  const e = await syncHandlers.handleSendMessage(req.db, req.nutzerId, req.params.chatId, text, {
    // Waechter gegen den stillen Klartext (AR-05) — siehe handleSendMessage.
    klartextPruefen: true,
    antwortAuf: req.body?.antwortAuf || null,
    zitatVon: req.body?.zitatVon || null,
    krypto,
    chiffre: req.body?.chiffre || null,
    nachrichtId: req.body?.nachrichtId || null, gesendetAm: req.body?.gesendetAm || null,
    kryptoNonce: req.body?.kryptoNonce || null,
    absenderSchluessel: req.body?.absenderSchluessel || null,
    kuverts: req.body?.kuverts || [],
  });
  if (!e || e.ok === false) return antwort(e);

  return {
    id: e.nachricht.id,
    from: 'me',
    // Bei einer verschluesselten Nachricht ist `text` hier leer; den Klartext
    // haelt der Browser ohnehin noch in der Hand und setzt ihn selbst ein.
    text,
    krypto,
    time: supabaseApi.chatZeit(e.nachricht.created_at),
    zeitpunkt: e.nachricht.created_at,
  };
}));

/**
 * Chat geöffnet — was drinsteht, gilt als gelesen.
 *
 * Ob daraus eine Lesebestätigung wird, entscheidet `chat_gelesen` in der
 * Datenbank anhand des Schalters des Lesers. Die App ruft dieselbe Funktion
 * auf; deshalb steht die Regel nirgends zweimal.
 */
app.post('/api/messages/:chatId/gelesen', route(async (req) => {
  const e = await syncHandlers.handleMarkChatAsRead(req.db, req.nutzerId, req.params.chatId);
  return antwort(e);
}));

/**
 * Darf in diesem Chat geschrieben werden?
 *
 * Zwei Gründe sprechen dagegen: die Kontaktanfrage läuft noch (bei einem
 * privaten Profil), oder die Person ist blockiert. Beides steht in der
 * Datenbank, nicht im Browser — eine Regel, die nur im Markup steht, ist
 * keine.
 */
async function chatGesperrt(req, chatId) {
  const { data: andere } = await req.db
    .from('chat_members')
    .select('user_id')
    .eq('chat_id', chatId)
    .neq('user_id', req.nutzerId);
  const ziel = (andere || [])[0]?.user_id;
  if (!ziel) return null;

  // Kasten 6.4 (E16-6): es zählt die Sperre im Bereich des Chats —
  // Community-Chat → communitys, sonst messenger (wie intern.darf_schreiben).
  const { data: chatZeile } = await req.db.from('chats').select('bereich').eq('id', chatId).maybeSingle();
  const blockBereich = chatZeile?.bereich === 'community' ? 'communitys' : 'messenger';
  const [{ data: kontakt }, { count: blockiert }] = await Promise.all([
    req.db
      .from('contacts')
      .select('status')
      .eq('user_id', req.nutzerId)
      .eq('contact_id', ziel)
      .maybeSingle(),
    req.db
      .from('blocks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', req.nutzerId)
      .eq('blocked_user_id', ziel)
      .eq('bereich', blockBereich),
  ]);

  if (blockiert > 0) return 'Diese Person ist blockiert';
  if (kontakt?.status === 'pending') {
    // Genau die erste Nachricht des anfragenden Kontos ist erlaubt, wie
    // beim direkten App-Schreibweg. Weitere bleiben bis zur Annahme zu.
    const [chatAntwort, nachrichtenAntwort] = await Promise.all([
      req.db.from('chats').select('is_group, created_by, anfrage_zustand, anfrage_von').eq('id', chatId).maybeSingle(),
      req.db.from('messages').select('id', { count: 'exact', head: true }).eq('chat_id', chatId),
    ]);
    const chat = chatAntwort.data;
    const erste = !chatAntwort.error && !nachrichtenAntwort.error && chat && chat.is_group === false
      && chat.created_by === req.nutzerId && chat.anfrage_zustand === 'wartet'
      && chat.anfrage_von === req.nutzerId && nachrichtenAntwort.count === 0;
    const frei = !chatAntwort.error && !nachrichtenAntwort.error && chat && chat.is_group === false
      && ['offen', 'angenommen'].includes(chat.anfrage_zustand);
    if (!erste && !frei) return 'Warte, bis die Anfrage angenommen wurde';
  }
  return null;
}

/**
 * Aus „art" wird Text und Medienbezug.
 *
 * Stand bis zum 04.09.2026 ausgeschrieben in der Chat-Route. Seit die
 * Community-Kanaele dieselben Anhaenge annehmen (Schema 25), brauchen zwei
 * Routen dieselbe Uebersetzung — und zwei Abschriften davon liefen
 * garantiert irgendwann auseinander: der Kanal zeigte dann ein Gif mit
 * Abspielknopf, der Chat ohne.
 *
 * Gibt entweder { text, medien } zurueck oder { error }.
 */
async function anhangDeuten(req, art) {
  let text;
  let medien = {};

  if (art === 'foto') {
    text = 'Foto';
    medien = { typ: 'image' };
  } else if (art === 'standort') {
    const standorte = await supabaseApi.ladeStandorte(req.db);
    const platz = standorte.find((p) => p.id === req.body?.id) || standorte[0];
    if (!platz) return { ok: false, error: 'Diesen Standort gibt es nicht' };
    text = `Standort: ${platz.name}`;
    medien = { standortId: platz.id };
  } else if (art === 'kontakt') {
    const person = await supabaseApi.ladeProfil(req.db, req.body?.id);
    if (!person) return { ok: false, error: 'Diese Person gibt es nicht' };
    text = `Kontakt: ${person.name}`;
    medien = { kontaktId: person.id };
  } else if (art === 'gif') {
    // Gif und Sticker sind eigene Typen, keine Bilder: ein Gif darf nicht mit
    // Abspielknopf erscheinen, ein Sticker nicht in einer Blase.
    text = 'Gif';
    medien = { typ: 'gif' };
  } else if (art === 'sticker') {
    const zeichen = String(req.body?.zeichen || '').slice(0, 8);
    if (!zeichen) return { ok: false, error: 'Kein Sticker gewählt' };
    text = zeichen;
    medien = { typ: 'sticker' };
  } else if (art === 'datei') {
    // Ohne Name und Größe stünde im Chat nur ein graues Kästchen.
    const name = String(req.body?.name || '').slice(0, 200);
    if (!name) return { ok: false, error: 'Kein Dateiname' };
    text = name;
    medien = {
      typ: 'file',
      dateiName: name,
      dateiGroesse: Number(req.body?.groesse) || 0,
    };
  } else {
    return { error: 'Unbekannter Anhang' };
  }

  return { text, medien };
}

app.post('/api/messages/:chatId/anhang/vorbereiten', route(async (req) => {
  const sperre = await chatGesperrt(req, req.params.chatId);
  if (sperre) return { ok: false, error: sperre };
  const gedeutet = await anhangDeuten(req, req.body?.art);
  return gedeutet.error ? { ok: false, error: gedeutet.error } : { ok: true, text: gedeutet.text };
}));

app.post('/api/messages/:chatId/anhang', route(async (req) => {
  const sperre = await chatGesperrt(req, req.params.chatId);
  if (sperre) return { ok: false, error: sperre };

  const gedeutet = await anhangDeuten(req, req.body?.art);
  if (gedeutet.error) return { ok: false, error: gedeutet.error };
  const { text, medien } = gedeutet;
  const paket = req.body?.paket || {};
  for (const k of ['nachrichtId', 'gesendetAm', 'krypto', 'chiffre', 'kryptoNonce', 'absenderSchluessel', 'kuverts']) medien[k] = paket[k];
  // Kasten 4.3a: ein Anhang kann eine Antwort oder ein Zitat sein — wie Text.
  medien.antwortAuf = req.body?.antwortAuf || null;
  medien.zitatVon = req.body?.zitatVon || null;

  const e = await syncHandlers.handleSendMessage(req.db, req.nutzerId, req.params.chatId, Number(paket.krypto) > 0 ? '' : text, medien);
  if (!e || e.ok === false) return antwort(e);

  /*
   * Der Chat wird sofort neu gezeichnet, ohne die Nachrichten noch einmal zu
   * holen. Die Karte muss deshalb schon hier fertig sein — sonst steht bis
   * zum naechsten Laden nur der Satz da.
   */
  // Gespeichert ist sie schon. Scheitert nur das Nachladen, wäre ein Sendefehler falsch: Wer es dann
  // noch einmal versucht, schickt den Anhang doppelt.
  const frisch = await supabaseApi.ladeNachrichten(req.db, req.params.chatId, req.nutzerId, req.schluesselId)
    .catch((e2) => { console.warn('Anhang gespeichert, Nachladen gescheitert:', e2?.message || e2); return null; });
  const angelegt = (frisch || []).find((m) => m.id === e.nachricht.id);

  return {
    ok: true,
    message: angelegt || {
      id: e.nachricht.id,
      from: 'me',
      text,
      media: medien.typ,
      time: supabaseApi.chatZeit(e.nachricht.created_at),
    },
  };
}));

app.post('/api/messages/:chatId/:messageId/stern', route(async (req) => {
  const e = await syncHandlers.handleStarMessage(req.db, req.nutzerId, req.params.messageId);
  return antwort(e, { id: req.params.messageId });
}));

/** Alles, was in diesem Chat an Medien und Markiertem liegt. */
app.get('/api/chats/:chatId/medien', route(async (req) => {
  const alle = await supabaseApi.ladeNachrichten(req.db, req.params.chatId, req.nutzerId, req.schluesselId);
  const { data: sterne } = await req.db
    .from('message_stars')
    .select('message_id')
    .eq('user_id', req.nutzerId);
  const markiert = new Set((sterne || []).map((s) => s.message_id));

  return {
    medien: alle.filter((m) => m.media),
    markiert: alle.filter((m) => markiert.has(m.id)),
    gesamt: alle.length,
  };
}));

app.post('/api/groups', route(async (req) => {
  const name = String(req.body?.name || '').trim();
  const mitglieder = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  if (!name) return { ok: false, error: 'Name erforderlich' };
  if (mitglieder.length === 0) return { ok: false, error: 'Mindestens ein Mitglied erforderlich' };

  const e = await syncHandlers.handleCreateGroup(req.db, req.nutzerId, name, mitglieder, req.body?.bereich);
  if (!e || e.ok === false) return antwort(e);

  const info = String(req.body?.info || '').trim();
  if (info) await syncHandlers.handleSendMessage(req.db, req.nutzerId, e.chat.id, info);

  return {
    id: e.chat.id,
    name: e.chat.name,
    isGroup: true,
    members: mitglieder,
    preview: info || 'Gruppe erstellt',
    time: supabaseApi.chatZeit(e.chat.created_at),
    unread: 0,
    muted: false,
  };
}));

// ============================================================================
// Kontakte
// ============================================================================

app.post('/api/personen/suche', route(async (req) => {
  const e = await syncHandlers.handleFindPerson(req.db, req.nutzerId, req.body?.eingabe || '');
  return { person: e?.person || null };
}));

/*
 * Der eigene QR-Code als Bild.
 *
 * Henrik am 07.09.2026: „Kontakt hinzufügen nur über Telefonnummer/QR-Code,
 * nicht Username." Im Code steht die eigene Telefonnummer — was genau und
 * warum, steht in gemeinsam/qr.js.
 *
 * WARUM DER SERVER UND NICHT DER BROWSER
 *
 * Weil die Nummer sonst zweimal ueber die Leitung muesste: einmal, damit der
 * Browser sie kennt, und einmal in den Code. Sie kommt hier aus
 * `mein_profil()` — dieselbe Quelle, aus der auch die Kontaktinfo liest —
 * und verlaesst den Server nur als Bild. Ein Aufrufer ohne Anmeldung bekommt
 * gar nichts; `route()` prueft das vorher.
 *
 * Kein Zwischenspeicher: wer seine Nummer aendert, soll nicht noch eine
 * Stunde lang den alten Code zeigen.
 */
app.get('/api/qr.svg', route(async (req, res) => {
  const { data: ich } = await req.db.rpc('mein_profil');
  const nummer = (ich && ich.phone) || '';
  if (!nummer) return { ok: false, error: 'Für deinen Code brauchst du erst eine eigene Telefonnummer' };

  const svg = await QRCode.toString(QrKontakt.link(nummer), {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 220,
    color: { dark: '#000000', light: '#ffffff' },
  });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  // `res.send` statt eines Rueckgabewerts: die Antwort ist ein Bild, kein
  // JSON. `route()` sieht an `headersSent`, dass hier schon geantwortet wurde.
  res.send(svg);
}));

/*
 * "Nicht gefunden" und "schon vorhanden" sind hier normale Ergebnisse einer
 * Suche, keine Fehler der Anfrage. Deshalb 200 mit ok-Feld statt 404/409 —
 * sonst protokolliert der Browser bei jeder Fehleingabe einen Ladefehler.
 */
app.post('/api/contacts', route(async (req) => {
  const eingabe = String(req.body?.handle || '').trim();
  if (!eingabe) return { ok: false, error: 'Bitte eine Telefonnummer eingeben' };

  /*
   * Henrik am 07.09.2026: „Kontakt hinzufügen nur über Telefonnummer/QR-Code,
   * nicht Username."
   *
   * Der Riegel steht hier und nicht nur im Eingabefeld. Ein ausgeblendetes
   * Feld ist keine Regel — die Anfrage laesst sich von Hand stellen, und
   * `handleFindPerson` nimmt einen Benutzernamen weiterhin an (die
   * Personensuche im Explorer braucht ihn). Wer ueber diesen Weg einen
   * Kontakt anlegen will, muss die Nummer kennen.
   *
   * Ein gescannter QR-Code landet ebenfalls hier: der Browser holt die Nummer
   * mit `QrKontakt.nummerAus` heraus und schickt genau sie.
   */
  const grund = Telefon.pruefe(eingabe);
  if (grund) return { ok: false, error: grund };

  const gefunden = await syncHandlers.handleFindPerson(req.db, req.nutzerId, eingabe);
  const person = gefunden?.person;
  if (!person) return { ok: false, error: 'Zu dieser Nummer gibt es noch kein Konto' };

  const privat = Boolean(person.privat);
  const e = await syncHandlers.handleAddContact(
    req.db, req.nutzerId, person.id, privat, String(req.body?.nachricht || ''), req.body?.paket || {}
  );
  if (e?.fehler === 'schon-vorhanden') {
    return { ok: false, error: `${person.name} ist bereits in deinen Kontakten` };
  }
  if (!e || e.ok === false) return antwort(e);

  return {
    ok: true,
    privat,
    contact: {
      id: person.id,
      name: person.name,
      status: e.status,
      about: privat ? 'Anfrage gesendet' : 'Kontakt',
      // Fund 1: die Suche gibt keine Nummer mehr heraus. Wer ueber eine
      // Nummer gesucht hat, kennt sie ohnehin — die Oberflaeche setzt sie
      // aus der Eingabe. Sonst bleibt sie leer, bis beide Seiten Kontakt sind.
      phone: person.phone || '',
    },
    /*
     * Der Chat wird gleich geoeffnet, ohne dass die Seite die Chatliste neu
     * holt. "requestState" muss deshalb schon hier stehen — sonst bleibt das
     * Eingabefeld offen, obwohl die Anfrage noch laeuft, und der Nutzer kann
     * jemandem schreiben, der ihn noch gar nicht angenommen hat.
     *
     * Gefragt wird der Chat selbst, nicht `contacts.status`. Seit Schema 21
     * entscheidet ein Auslöser in der Datenbank, ob dieser Chat eine Anfrage
     * ist — und der sagt bei einer Figur aus dem Testbestand ausdrücklich
     * nein. Stünde hier weiterhin die Vermutung aus dem Kontaktstatus, sperrte
     * die Seite ein Eingabefeld, das die Datenbank längst freigegeben hat.
     */
    chat: {
      id: e.chatId,
      userId: person.id,
      name: person.name,
      isGroup: false,
      requestState: await anfrageZustandVon(req.db, e.chatId, req.nutzerId),
    },
  };
}));

/** Den Anfragezustand eines einzelnen Chats holen — siehe supabase-api.js. */
async function anfrageZustandVon(client, chatId, nutzerId) {
  const { data } = await client
    .from('chats')
    .select('anfrage_zustand, anfrage_von')
    .eq('id', chatId)
    .maybeSingle();
  return data ? supabaseApi.anfrageZustand(data, nutzerId) : 'accepted';
}

/*
 * Der Eintrag zu einem beendeten Anruf (Henrik 7.9.). In der App macht das
 * CallScreen.tsx beim Auflegen über dieselbe Regel.
 */
app.post('/api/kontakte/:userId/anruf', route(async (req) => {
  const e = await syncHandlers.handleAnrufNotieren(req.db, req.nutzerId, req.params.userId, req.body || {});
  return antwort(e);
}));

/*
 * Kasten 5.2: der Anruf beim Start, im Chat oder Unterthema, aus dem
 * angerufen wird — { art, chatId? | kanalId? | zielId? }. Gegenstück in der
 * App: CallScreen.tsx → anrufStarten.
 */
app.post('/api/anruf', route(async (req) =>
  antwort(await syncHandlers.handleAnrufStarten(req.db, req.nutzerId, req.body || {}))
));

/*
 * Den Chat mit einer Person holen — und ihn anlegen, wenn es noch keinen gibt.
 * Für den Sprung „Nachricht" aus der Kontaktinfo (Henrik 7.9.). In der App
 * macht das onMessage in ContactProfileScreen.tsx über dieselbe chatMit-Regel.
 */
app.post('/api/kontakte/:userId/chat', route(async (req) => {
  /*
   * Hier stand 'messenger' fest im Code. Wer aus dem Bereich Communitys
   * heraus auf „Nachricht" ging, landete deshalb im Messenger — und der
   * Chat, der dabei entstand, gehoerte fuer immer in die falsche Liste.
   * Der Browser schickt den Bereich jetzt mit; alles ausser 'community'
   * gilt als Messenger.
   */
  const bereich = req.body?.bereich === 'community' ? 'community' : 'messenger';
  const e = await syncHandlers.handleChatMit(req.db, req.nutzerId, req.params.userId, bereich);
  return antwort(e, { bereich });
}));

/*
 * Selbst vergebener Name und Notiz zu einem Kontakt (Henrik 7.9.).
 * Der Name schlägt auf Chatliste, Chatkopf und Profil durch, deshalb lädt die
 * Oberfläche danach neu — siehe openContactProfile in web/public/app.js.
 */
app.post('/api/kontakte/:userId/bearbeiten', route(async (req) => {
  const e = await syncHandlers.handleContactEdit(req.db, req.nutzerId, req.params.userId, req.body || {});
  return antwort(e, { contacts: await supabaseApi.ladeKontakte(req.db, req.nutzerId) });
}));

app.post('/api/kontakte/:userId/favorit', route(async (req) => {
  const e = await syncHandlers.handleContactFavorite(req.db, req.nutzerId, req.params.userId);
  return antwort(e, { contacts: await supabaseApi.ladeKontakte(req.db, req.nutzerId) });
}));

// ============================================================================
// Profile
// ============================================================================

// Erst hier (hinter Auth-Middleware) auflösen, ausschließlich mit req.db/RLS.
app.get('/api/teilen/profil/:handle', route(async (req) => {
  if (!TeilenLinks.handleGueltig(req.params.handle)) return { id: null };
  const { data, error } = await req.db.from('profiles').select('id')
    .eq('handle', '@' + require('../../gemeinsam/benutzername').normal(req.params.handle)).maybeSingle();
  return { id: error ? null : data?.id || null };
}));
app.get('/api/teilen/story/:id', route(async (req) => {
  if (!TeilenLinks.storyIdGueltig(req.params.id)) return { story: null };
  // Dieselbe RLS-Abfrage und Abbildung wie die Highlight-Wiedergabe.
  const { data, error } = await req.db.from('stories')
    .select('id, user_id, media_url, media_type, caption, created_at, overlays, profiles!stories_user_id_fkey(name)')
    .eq('id', req.params.id).maybeSingle();
  return { story: error || !data ? null : Sammlungen.alsHighlightStory(data, { ichId: req.nutzerId, ichKennung: 'me' }) };
}));

app.get('/api/profile/:userId', route(async (req, res) => {
  const id = req.params.userId === 'me' ? req.nutzerId : req.params.userId;
  const profil = await supabaseApi.ladeProfil(req.db, id);
  if (!profil) return res.status(404).json({ error: 'Nicht gefunden' });
  // Kasten 6.4 (E16-6): aus welchem Bereich das Profil geöffnet wurde (videos/communitys).
  const profilBereich = BlockRegel.istBereich(req.query.bereich) ? req.query.bereich : null;

  const [{ data: zahlen }, { data: folgeZeile }, beitraege, { count: istStumm }, { data: sperren }, { data: profilbanner }] =
    await Promise.all([
      req.db.from('profile_zahlen').select('*').eq('id', id).maybeSingle(),
      // Kasten 6.7 (E16-6): `angenommen` mitlesen — eine offene Anfrage ist kein „Gefolgt".
      req.db
        .from('follows')
        .select('angenommen')
        .eq('follower_id', req.nutzerId)
        .eq('followee_id', id)
        .maybeSingle(),
      supabaseApi.ladeBeitraege(req.db, req.nutzerId, { limit: 200 }),
      /*
       * Stumm und blockiert gehoeren auf die Profilseite: dort steht der Satz
       * "… ist stummgeschaltet", und der Nachricht-Knopf ist gesperrt.
       *
       * Beides fehlte in dieser Antwort. Das Umschalten funktionierte, die
       * Datenbank merkte es sich — nur sah man davon nichts, weil die
       * Profilseite gar nicht danach fragte.
       */
      req.db
        .from('mutes')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', req.nutzerId)
        .eq('muted_user_id', id),
      req.db
        .from('blocks')
        .select('bereich')
        .eq('user_id', req.nutzerId)
        .eq('blocked_user_id', id),
      profilBereich === 'videos' || req.params.userId === 'me'
        ? req.db.rpc('videos_profilbanner', { profil: id })
        : { data: null },
    ]);
  const blockiertIn = BlockRegel.bereinigen((sperren || []).map((z) => z.bereich || 'messenger'));

  const eigene = beitraege.filter((b) => b.userId === id || (id === req.nutzerId && b.userId === 'me'));
  const folgeZustand = FolgeRegel.ausZeile(folgeZeile);
  const folgeIch = folgeZustand === 'gefolgt' ? 1 : 0;

  res.json({
    ...profil,
    userId: id,
    profilbanner: profilbanner ?? null,
    followers: Number(zahlen?.followers || 0),
    following: Number(zahlen?.following || 0),
    posts: Number(zahlen?.beitraege || 0),
    isFollowing: folgeIch > 0,
    following_me: folgeIch > 0,
    // Kasten 6.7 (E16-6): drei Zustände und ob Beiträge sichtbar sind (privat).
    folgeZustand,
    inhaltSichtbar: FolgeRegel.inhaltSichtbar(profil.privat, id === req.nutzerId, folgeZustand),
    muted: istStumm > 0,
    // Mit Bereich: dort blockiert; ohne: in irgendeinem Bereich (wie bisher).
    blocked: profilBereich ? blockiertIn.includes(profilBereich) : blockiertIn.length > 0,
    blockiertIn,
    // Das Raster zeigt, was diese Person veröffentlicht hat — nicht mehr eine
    // erfundene Kachelfolge.
    grid: eigene.map((b) => ({
      id: b.id,
      kind: b.kind === 'post' ? 'image' : 'video',
      // posts.kind (post, reel, clip) — wohin ein Klick auf die Kachel führt (Kasten 12.1).
      art: b.kind,
      eigen: id === req.nutzerId,
      // Ohne die Adresse zeigt jede Kachel die Ersatzflaeche, auch wenn ein
      // Bild da ist. Bei einem Video steht in mediaUrl eine .mp4 — dann
      // braucht die Kachel das Standbild dazu.
      medien: b.medien,
      mediaUrl: b.mediaUrl,
      thumbnail: b.thumbnail,
    })),
  });
}));

app.post('/api/profile/:userId/:was', (req, res, next) => {
  // Kasten 6.4 (E16-6): 'block' ist weg — Blockieren geht über POST /api/blockieren/:userId.
  if (!['stumm', 'melden'].includes(req.params.was)) return next();
  return route(async () => {
    const { userId, was } = req.params;

    if (was === 'stumm') {
      const e = await syncHandlers.handleMuteUser(req.db, req.nutzerId, userId, req.body?.an);
      return antwort(e, { muted: e?.stumm });
    }
    // Kasten RS 3: Kategorie, Begründung, Häkchen — inhalt_melden (Schema 102).
    return syncHandlers.handleInhaltMelden(req.db, req.nutzerId, { ...(req.body || {}), art: 'user', ziel: userId });
  })(req, res);
});

/*
 * Blockieren je Bereich — Einstellungsfeedback 11.26, Kasten 6.4 (E16-6),
 * Schema 149. Gegenstück zu BlockierenSheet/BlockierteListeSheet der App.
 *
 *   GET  /api/blockieren/:userId   Stand und Beziehungen fürs Blatt
 *   POST /api/blockieren/:userId   { bereiche: [...] } — genau diese setzen
 *   GET  /api/blockiert            alle Sperren mit Namen (Einstellungen)
 *   GET  /api/blockieren-suche?q=  Profilsuche für „Person blockieren"
 */
const UUID_MUSTER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

app.get('/api/blockieren/:userId', route(async (req) => {
  if (!UUID_MUSTER.test(req.params.userId)) return { ok: false, error: 'Diese Person gibt es nicht' };
  return antwort(await syncHandlers.handleBlockBeziehungen(req.db, req.nutzerId, req.params.userId));
}));

app.post('/api/blockieren/:userId', route(async (req) => {
  const userId = req.params.userId;
  if (!UUID_MUSTER.test(userId)) return { ok: false, error: 'Diese Person gibt es nicht' };
  const bereiche = req.body?.bereiche;
  if (!Array.isArray(bereiche) || bereiche.length > 3 || bereiche.some((b) => !BlockRegel.istBereich(b))) {
    return { ok: false, error: 'Unbekannter Bereich' };
  }
  const e = await syncHandlers.handleBlockSetzen(req.db, req.nutzerId, userId, bereiche);
  if (!e || e.ok === false) return antwort(e);
  const [blockiertIn, contacts] = await Promise.all([
    supabaseApi.ladeBlockiert(req.db, req.nutzerId),
    supabaseApi.ladeKontakte(req.db, req.nutzerId),
  ]);
  return antwort(e, {
    blockiertIn,
    blockiert: Object.keys(blockiertIn),
    contacts,
    meldung: BlockRegel.meldung(req.body?.name, e.vorher, e.bereiche),
  });
}));

app.get('/api/blockiert', route(async (req) => {
  const blockiertIn = await supabaseApi.ladeBlockiert(req.db, req.nutzerId);
  const ids = Object.keys(blockiertIn);
  // Getrennte Abfrage statt Einbettung: blocks hat zwei Fremdschlüssel auf profiles.
  const namen = {};
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await req.db.from('profiles').select('id, name, handle').in('id', ids.slice(i, i + 150));
    if (error) throw error;
    for (const p of data || []) namen[p.id] = { name: p.name || '', handle: p.handle || '' };
  }
  return { ok: true, blockiertIn, blockiert: ids, namen };
}));

app.get('/api/blockieren-suche', route(async (req) => {
  const e = await syncHandlers.handlePersonenSuchen(req.db, req.nutzerId, String(req.query.q || ''));
  if (!e || e.ok === false) return { ok: false, error: 'Die Suche hat gerade nicht geklappt. Bitte versuch es noch einmal.' };
  return { ok: true, personen: e.personen || [] };
}));

const folgen = route(async (req) => {
  const e = await syncHandlers.handleFollowUser(req.db, req.nutzerId, req.params.userId, req.body?.entfolgen === true);
  if (!e || e.ok === false) return antwort(e);

  const { data: zahlen } = await req.db
    .from('profile_zahlen')
    .select('followers')
    .eq('id', req.params.userId)
    .maybeSingle();

  // Kasten 6.7 (E16-6): `zustand` ('folgen' | 'angefragt' | 'gefolgt') aus der
  // Datenbank; `following` nur bei angenommen, `vorher` für den Hinweis.
  return {
    ok: true,
    following: e.folgt,
    following_me: e.folgt,
    zustand: e.zustand,
    vorher: e.vorher,
    followers: Number(zahlen?.followers || 0),
  };
});

app.post('/api/autoren/:userId/follow', folgen);
app.post('/api/profile/:userId/follow', folgen);

/*
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgeanfragen an mein
 * privates Profil — Liste, Annehmen (folgeanfrage_annehmen), Ablehnen (Zeile
 * löschen). Gegenstück: FolgeanfragenSheet in der App.
 */
app.get('/api/folgeanfragen', route(async (req) => {
  const ids = await supabaseApi.ladeFolgeanfragen(req.db, req.nutzerId);
  return { ok: true, ids, personen: await supabaseApi.ladePersonenKurz(req.db, req.nutzerId, ids) };
}));

app.post('/api/folgeanfragen/:userId/:was', (req, res, next) => {
  if (!['annehmen', 'ablehnen'].includes(req.params.was)) return next();
  return route(async () => {
    const e =
      req.params.was === 'annehmen'
        ? await syncHandlers.handleFolgeanfrageAnnehmen(req.db, req.nutzerId, req.params.userId)
        : await syncHandlers.handleFolgeanfrageAblehnen(req.db, req.nutzerId, req.params.userId);
    return antwort(e, { folgeanfragen: await supabaseApi.ladeFolgeanfragen(req.db, req.nutzerId) });
  })(req, res);
});

/*
 * Kasten 23: „Personen, die du kennen könntest" — nur unter Videos und
 * Communitys. Gerechnet wird in Supabase (personen_vorschlaege), dieselbe
 * Funktion, die die App direkt ruft (app/lib/vorschlaege.ts). Der Server
 * reicht nur durch: keine Nummer, kein Kontaktname, kein Geburtsdatum —
 * die Funktion liefert sie gar nicht erst.
 *
 * Ohne eingespieltes Schema: leere Liste, die Seite blendet den Abschnitt
 * dann aus.
 */
app.get('/api/vorschlaege/:bereich', route(async (req) => {
  const bereich = req.params.bereich === 'communitys' ? 'communitys' : 'videos';
  const { data, error } = await req.db.rpc('personen_vorschlaege', {
    p_bereich: bereich,
    p_anzahl: 12,
  });
  if (error) {
    console.warn('Vorschläge nicht geladen:', error.message);
    return { ok: true, vorschlaege: [] };
  }
  return {
    ok: true,
    vorschlaege: (data || []).map((z) => ({
      id: z.id,
      name: z.name || '',
      handle: z.handle || '',
      color: z.color || null,
      grund: z.grund || '',
      punkte: Number(z.punkte || 0),
    })),
  };
}));

// „Entfernen" (×) — dauerhaft, nur die eigene Zeile (RLS auf vorschlag_entfernt).
app.post('/api/vorschlaege/:userId/entfernen', route(async (req) => {
  const ziel = req.params.userId;
  if (!ziel || ziel === req.nutzerId) return { ok: false, error: 'Ungültige Person' };
  const { error } = await req.db
    .from('vorschlag_entfernt')
    .upsert({ user_id: req.nutzerId, ziel_id: ziel }, { onConflict: 'user_id,ziel_id', ignoreDuplicates: true });
  if (error) throw error;
  // Gegenprobe: ein abgewiesenes Schreiben meldet unter RLS nicht immer etwas.
  const { count } = await req.db
    .from('vorschlag_entfernt')
    .select('ziel_id', { count: 'exact', head: true })
    .eq('user_id', req.nutzerId)
    .eq('ziel_id', ziel);
  return count ? { ok: true } : { ok: false, error: 'Entfernen hat nicht geklappt' };
}));

/*
 * Die Namen hinter den Zahlen "Follower" und "Gefolgt". Die Zahlen kamen
 * schon immer aus `profile_zahlen`; die Listen darunter kamen aus dem
 * Nichts — auf der Website aus einer nie gesetzten Eigenschaft, in der App
 * aus fuenf fest eingetragenen Kennungen. Beide lesen jetzt `follows`.
 */
/*
 * Die Statistik hinter dem Einstellungspunkt "Insights". Bewusst nicht unter
 * /api/insights — dort liegt das Snapchat-Aequivalent, ein voellig anderes
 * Ding mit demselben Namen im Handbuch.
 */
app.get('/api/kontoanalysen', route(async (req) => {
  const { data, error } = await req.db.rpc('meine_kontoanalysen');
  if (error) throw error;
  return data;
}));

const Profilglocke = require('../../gemeinsam/profilglocke');

app.get('/api/profilglocken', route(async (req) => {
  const ids = await Profilglocke.laden(req.db, req.nutzerId);
  const personen = await supabaseApi.ladePersonenKurz(req.db, req.nutzerId, ids);
  return { ok: true, ids, personen };
}));

app.post('/api/profilglocken/:id', route(async (req, res) => {
  const id = req.params.id.toLowerCase();
  if (!UUID_MUSTER.test(id) || id === req.nutzerId || typeof req.body?.an !== 'boolean') {
    return res.status(400).json({ ok: false, error: 'Wähle ein anderes Profil.' });
  }
  await Profilglocke.setzen(req.db, req.nutzerId, id, req.body.an);
  return { ok: true };
}));

app.get('/api/inhalts-insights', route(async (req) => {
  const { data, error } = await req.db.rpc('meine_inhalts_insights');
  if (error) throw error;
  return { ok: true, insights: data };
}));

app.get('/api/statistik', route(async (req) => ({
  ok: true,
  statistik: await supabaseApi.ladeStatistik(req.db, req.nutzerId),
})));

/*
 * Schalter und Auswahlen aus den Einstellungen. Bis zum 03.09.2026 lagen sie
 * im Browser bzw. im Bildschirmzustand der App und waren beim naechsten
 * Start wieder weg — darunter "Privates Profil".
 */
/*
 * Die Datenauskunft nach Artikel 15 DSGVO. Die Zusammenstellung macht die
 * Datenbank (`meine_daten()`), damit an einer Stelle steht, was „meine
 * Daten" sind — und nicht zweimal, hier und in der App.
 */
app.get('/api/meine-daten/groesse', route(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { data, error } = await req.db.rpc('meine_daten_groesse');
  if (error) throw error;
  return data;
}));

app.get('/api/meine-daten', route(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { data, error } = await req.db.rpc('meine_daten');
  if (error) throw error;
  if (req.query.ansicht === '1') {
    const D = require('../../gemeinsam/datenexport');
    const adressen = D.medienAdressen(data);
    const medien = D.medienLinks(adressen, await signiereMedien(req.db, adressen));
    // Nur Medienlinks signieren, maschinenlesbare Quelldaten unverändert lassen.
    return res.type('json').send(JSON.stringify({ daten: data, medien }));
  }
  // Als Anhang, nicht als Seite: der Browser soll sie sichern, nicht anzeigen.
  const name = `all-media-daten-${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(JSON.stringify(data, null, 2));
}));

app.get('/api/einstellungen', route(async (req) => ({
  ok: true,
  einstellungen: await supabaseApi.ladeEinstellungen(req.db, req.nutzerId),
})));

app.post('/api/einstellungen/:schluessel', route(async (req) =>
  antwort(
    await syncHandlers.handleEinstellung(
      req.db, req.nutzerId, req.params.schluessel, req.body?.wert
    )
  )
));

/*
 * Eigene Bildschirmzeit (Kasten 22). Alles läuft über die Funktionen aus dem
 * Schema „bildschirmzeit" — der Server reicht nur durch. Gezählt wird mit
 * Obergrenze in der Datenbank; ob ein Kind die Limits seiner Eltern lockern
 * darf, entscheidet ebenfalls sie. Gegenstück in der App: lib/bildschirmzeit.ts.
 */
const Bildschirmzeit = require('../../gemeinsam/bildschirmzeit');

async function bzRpc(req, fn, args) {
  const { data, error } = await req.db.rpc(fn, args);
  if (error) {
    console.error(`${fn} fehlgeschlagen:`, error.message);
    return { ok: false, error: 'Die Bildschirmzeit ist gerade nicht erreichbar.' };
  }
  return data || { ok: false };
}

app.get('/api/bildschirmzeit', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_stand', { p_ziel: req.query.kind ? String(req.query.kind) : null })
));

// E16-8 (Q34): gemessene Tage für die Analyse, bis 60 Tage — eigenes Konto oder eigenes Kind.
app.get('/api/bildschirmzeit/verlauf', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_verlauf', {
    p_tage: Math.max(1, Math.min(Bildschirmzeit.VERLAUF_TAGE_MAX, Number(req.query.tage) || Bildschirmzeit.VERLAUF_TAGE_MAX)),
    p_ziel: req.query.kind ? String(req.query.kind) : null,
  })
));

app.post('/api/bildschirmzeit/regeln', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_setzen', {
    p_regeln: Bildschirmzeit.normalisieren(req.body?.regeln),
    p_zeitzone: req.body?.zeitzone ? String(req.body.zeitzone).slice(0, 64) : null,
    p_ziel: req.body?.kind || null,
  })
));

app.post('/api/bildschirmzeit/zaehlen', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_zaehlen', {
    p_stuecke: Array.isArray(req.body?.stuecke) ? req.body.stuecke.slice(0, 20) : [],
  })
));

app.post('/api/bildschirmzeit/mehr', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_mehr', { p_ziel: String(req.body?.ziel || '') })
));

app.post('/api/bildschirmzeit/entsperren', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_entsperren', {
    p_ziel: String(req.body?.ziel || ''),
    p_code: String(req.body?.code || ''),
    p_minuten: req.body?.minuten == null ? null : Number(req.body.minuten),
  })
));

app.post('/api/bildschirmzeit/elternkontrolle-beenden', route(async (req) =>
  bzRpc(req, 'bildschirmzeit_elternkontrolle_beenden', { p_kind: req.body?.kind || null })
));

/*
 * Der Sicherheits-/Entsperrcode. Bis Kasten 22 legte die Website ihn im
 * Klartext in user_settings und im localStorage ab; jetzt nur als Hash.
 */
app.post('/api/entsperrcode', route(async (req) =>
  bzRpc(req, 'entsperrcode_setzen', {
    p_neu: String(req.body?.neu || ''),
    p_bisher: req.body?.bisher ? String(req.body.bisher) : null,
  })
));

// Schema 87: Schalter „Kontakte abgleichen" aus — die Nummern aus dem
// Adressbuch des Handys löschen. Einschalten geht nur in der App.
app.post('/api/kontakte/entfernen', route(async (req) => {
  const { data, error } = await req.db.rpc('kontakte_entfernen');
  if (error) {
    console.error('kontakte_entfernen fehlgeschlagen:', error.message);
    return { ok: false, error: 'Die abgeglichenen Kontakte ließen sich nicht löschen.' };
  }
  return data || { ok: false };
}));

// Schema 87: eigenen Code zurücknehmen — danach entsperrt die Spenden-PIN.
app.post('/api/entsperrcode/entfernen', route(async (req) =>
  bzRpc(req, 'entsperrcode_entfernen', {
    p_bisher: req.body?.bisher ? String(req.body.bisher) : null,
  })
));

/*
 * Ein Aufruf eines fremden Profils. Ohne das bleibt die Profilstatistik
 * dauerhaft bei null: sie kann nur zaehlen, was jemand aufschreibt.
 */
app.post('/api/profile/:userId/aufruf', route(async (req) =>
  antwort(await syncHandlers.handleProfilAufruf(req.db, req.nutzerId, req.params.userId))
));

/*
 * Anwesenheit — "zuletzt online".
 *
 * Bis zum 03.09.2026 stand im Chatkopf fest das Wort "Online", bei jedem
 * Menschen, zu jeder Zeit. Es gab keine Spalte, die das haette wissen
 * koennen. Jetzt gibt es `presence`, und wer den Status verbirgt, hat dort
 * keine fuer andere lesbare Zeile: die Antwort ist dann `null` — ununter-
 * scheidbar von "war noch nie da". Das ist Absicht, ein "verborgen" waere
 * selbst eine Auskunft.
 */
app.post('/api/praesenz', route(async (req) => {
  const { error } = await req.db.rpc('hier_bin_ich');
  return error ? { ok: false, error: syncHandlers.fuerMenschen(error) } : { ok: true };
}));

/*
 * Darf ich die Inhalte dieser Person auf mein Geraet holen?
 *
 * Die Einstellung "Downloadeinstellungen" gab es seit dem 01.09.2026 in den
 * Einstellungen; gefragt hat sie nie jemand — es gab ueberhaupt keinen Weg,
 * einen fremden Inhalt zu sichern. Beides ist jetzt da: der Weg und die
 * Frage davor.
 *
 * Was das nicht kann: ein Bildschirmfoto verhindern. Wer etwas sehen darf,
 * hat es geladen. Die Einstellung nimmt den Knopf weg — mehr verspricht sie
 * nicht.
 */
app.get('/api/download-erlaubt/:userId', route(async (req) => {
  const { data, error } = await req.db.rpc('darf_herunterladen', {
    inhaber: req.params.userId,
    wer: req.nutzerId,
  });
  // E16-10, Gegenprüfung R1: im Zweifel nein (Fehler, null) — wie die App (aktionen.ts).
  return { ok: true, erlaubt: !error && data === true };
}));

/*
 * Das Drei-Punkte-Menue am Beitrag — Henrik am 21.09.2026: "Link kopieren,
 * herunterladen, zu Story hinzufügen, melden, kein Interesse ... Vorbild
 * TikTok." Dieselben Schreibwege wie in app/lib/aktionen.ts (beitragInStory,
 * keinInteresse, melden).
 */
app.post('/api/beitraege/:id/story', route(async (req) => {
  const { data: beitrag, error } = await req.db
    .from('posts')
    .select('media_url, kind')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) throw error;
  if (!beitrag?.media_url) return { ok: false, error: 'Dieser Beitrag hat kein Bild und kein Video' };
  // Die Adresse aus der Datenbank, nicht die unterschriebene aus der
  // Anzeige - die liefe nach einer Stunde ab.
  const video = beitrag.kind !== 'post' || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(beitrag.media_url);
  const e = await syncHandlers.handleCreateStory(req.db, req.nutzerId, {
    mediaUrl: beitrag.media_url,
    mediaTyp: video ? 'video' : 'image',
    text: '',
    inVideos: true,
  });
  if (!e || e.ok === false) return antwort(e);
  const listen = await supabaseApi.ladeStorys(req.db, req.nutzerId);
  return { ok: true, stories: listen.messenger, storiesVideos: listen.videos, storiesVideosAlle: listen.videosAlle };
}));

app.post('/api/beitraege/:id/kein-interesse', route(async (req) => {
  const { error } = await req.db
    .from('kein_interesse')
    .upsert({ user_id: req.nutzerId, post_id: req.params.id }, { onConflict: 'user_id,post_id', ignoreDuplicates: true });
  if (error) throw error;
  return { ok: true };
}));

/*
 * „Feed steuern" — Einstellungen → Videos (Kasten 24, Schema 82).
 *
 * Dieselben Schreibwege wie app/lib/lenkung.ts: Einträge in feed_lenkung,
 * „Kein Interesse" zurücknehmen, „Feed zurücksetzen" über die Funktion
 * feed_zuruecksetzen(). Gewichtet wird beim nächsten Laden des Feeds in
 * supabase-api.js (gemeinsam/lenkung.js + rang.js). Jede Antwort bringt
 * den frischen Stand mit, damit die Seite nicht raten muss.
 */
app.get('/api/lenkung', route(async (req) => ({
  ok: true,
  ...(await supabaseApi.lenkungStand(req.db, req.nutzerId)),
})));

app.post('/api/lenkung', route(async (req) => {
  const art = String(req.body?.art || '');
  const richtung = String(req.body?.richtung || '');
  const wert = Lenkung.normalisieren(art, req.body?.wert);
  if (!wert) return { ok: false, error: `Diese Eingabe lässt sich nicht als ${Lenkung.artName(art)} verwenden` };
  if (!Lenkung.RICHTUNGEN.includes(richtung)) return { ok: false, error: 'Unbekannte Richtung' };
  const { error } = await req.db.from('feed_lenkung').upsert(
    {
      user_id: req.nutzerId,
      art,
      wert,
      anzeige: String(req.body?.anzeige || wert).slice(0, 120),
      richtung,
    },
    { onConflict: 'user_id,art,wert' }
  );
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  return { ok: true, ...(await supabaseApi.lenkungStand(req.db, req.nutzerId)) };
}));

// Ein abgelehntes DELETE meldet unter RLS Erfolg mit null Zeilen — gezählt
// wird deshalb, was wirklich weg ist.
app.post('/api/lenkung/:id/entfernen', route(async (req) => {
  const { data, error } = await req.db
    .from('feed_lenkung')
    .delete()
    .eq('user_id', req.nutzerId)
    .eq('id', req.params.id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) return { ok: false, error: 'Der Eintrag ließ sich nicht entfernen' };
  return { ok: true, ...(await supabaseApi.lenkungStand(req.db, req.nutzerId)) };
}));

app.post('/api/beitraege/:id/kein-interesse/zuruecknehmen', route(async (req) => {
  const { data, error } = await req.db
    .from('kein_interesse')
    .delete()
    .eq('user_id', req.nutzerId)
    .eq('post_id', req.params.id)
    .select('post_id');
  if (error) throw error;
  if (!data || data.length === 0) return { ok: false, error: '„Kein Interesse" ließ sich nicht zurücknehmen' };
  return { ok: true, ...(await supabaseApi.lenkungStand(req.db, req.nutzerId)) };
}));

app.post('/api/feed-zuruecksetzen', route(async (req) => {
  const { data, error } = await req.db.rpc('feed_zuruecksetzen');
  if (error) throw error;
  return { ok: true, ergebnis: data, ...(await supabaseApi.lenkungStand(req.db, req.nutzerId)) };
}));

app.post('/api/beitraege/:id/melden', route(async (req) =>
  // Kasten RS 3: über das neue Verfahren (inhalt_melden, Schema 102).
  syncHandlers.handleInhaltMelden(req.db, req.nutzerId, { ...(req.body || {}), art: 'post', ziel: req.params.id })
));

// ============================================================================
// Melden und Moderation (Kasten RS 3, DSA Art. 16/17/20, Schema 102)
// ============================================================================

/*
 * Ein Weg für alles: Beitrag, Kommentar, Story, Profil, Nachricht, Community,
 * Nachricht im Unterthema, Problem. Antwort `{ ok, gemeldet, id?, grund?,
 * alterWeg? }` — den Satz zu `grund` bildet die Oberfläche (gemeinsam/meldung.js).
 * Gegenstück in der App: lib/aktionen.ts, inhaltMelden.
 */
app.post('/api/melden', route(async (req) => syncHandlers.handleInhaltMelden(req.db, req.nutzerId, req.body || {})));

app.get('/api/meldungen/meine', route(async (req) => syncHandlers.handleMeineMeldungen(req.db)));
app.get('/api/meldungen/kontostatus', route(async (req) => syncHandlers.handleKontostatus(req.db)));
app.post('/api/meldungen/:id/widersprechen', route(async (req) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return { ok: true, erledigt: false, grund: 'meldung' };
  return syncHandlers.handleWidersprechen(req.db, req.nutzerId, req.params.id, req.body?.text);
}));

/*
 * Moderation. Ob jemand Moderator ist, prüft die Datenbank in jeder Funktion
 * (ist_moderator → sonst 42501). Kein Lesezugriff auf Chats: Moderatoren
 * sehen nur den Beleg, den der Meldende freigegeben hat.
 */
const MELDE_ID = /^[0-9a-f-]{36}$/i;
app.get('/api/moderation/meldungen', route(async (req) =>
  syncHandlers.handleModerationMeldungen(req.db, req.nutzerId, String(req.query.status || 'eingegangen'))
));
app.post('/api/moderation/meldungen/:id', route(async (req) => {
  if (!MELDE_ID.test(req.params.id)) return { ok: true, erledigt: false, grund: 'meldung' };
  return syncHandlers.handleMeldungEntscheiden(req.db, req.nutzerId, req.params.id, req.body || {});
}));
/*
 * Gate 2, Fund 7: das gemeldete Foto/Video hinter einem Klick. Die Adresse
 * wird mit der Sitzung des Moderators unterschrieben und gilt nur fünf
 * Minuten. Prüfung und Protokollierung sind an die Meldung gebunden.
 * Beim Supabase-Speicher greift zusätzlich gemeldetes_medium().
 */
const MEDIUM_SEKUNDEN = 300;
app.get('/api/moderation/meldungen/:id/medium', route(async (req) => {
  if (!MELDE_ID.test(req.params.id)) return { ok: true, grund: 'medium' };
  // ?nr=1 … n: die weiteren Bilder eines Karussells.
  const nr = req.query.nr === undefined ? 0 : /^\d{1,6}$/.test(String(req.query.nr)) ? Number(req.query.nr) : -1;
  const r = await syncHandlers.handleModerationMedium(req.db, req.nutzerId, req.params.id, nr);
  if (!r || r.ok === false || !r.adresse) return r ? { ok: r.ok, grund: r.grund, fehler: r.fehler } : r;
  // Erst ins Protokoll, dann die Adresse — ohne Eintrag keine Ansicht.
  const vermerk = await syncHandlers.handleMediumVermerken(req.db, req.nutzerId, req.params.id);
  if (!vermerk || vermerk.ok === false || !vermerk.erledigt) return { ok: true, grund: (vermerk && vermerk.grund) || 'medium' };
  const url = await signiereMeldebeleg(req.db, r.adresse, MEDIUM_SEKUNDEN);
  if (!url) return { ok: true, grund: 'medium' };
  return { ok: true, url, typ: r.typ, nachricht: r.nachricht, sekunden: MEDIUM_SEKUNDEN };
}));
app.post('/api/moderation/meldungen/:id/nachsenden', route(async (req) => {
  if (!MELDE_ID.test(req.params.id)) return { ok: true, erledigt: false, grund: 'meldung' };
  return syncHandlers.handleBegruendungNachsenden(req.db, req.nutzerId, req.params.id);
}));
app.post('/api/moderation/meldungen/:id/sperre', route(async (req) => {
  if (!MELDE_ID.test(req.params.id)) return { ok: true, erledigt: false, grund: 'meldung' };
  return syncHandlers.handleSperreNachtragen(req.db, req.nutzerId, req.params.id, req.body || {});
}));
/* Art. 18 DSA: BKA informiert (Fund 6) → art18_vermerken (Schema 102). */
app.post('/api/moderation/art18', route(async (req) => {
  const id = String(req.body?.meldung || '');
  if (!MELDE_ID.test(id)) return { ok: true, erledigt: false, grund: 'meldung' };
  return syncHandlers.handleArt18Vermerken(req.db, req.nutzerId, id, req.body?.vermerk);
}));
app.get('/api/moderation/beschwerden', route(async (req) =>
  syncHandlers.handleModerationBeschwerden(req.db, req.nutzerId, String(req.query.status || 'offen'))
));
app.post('/api/moderation/beschwerden/:id', route(async (req) => {
  if (!MELDE_ID.test(req.params.id)) return { ok: true, erledigt: false, grund: 'beschwerde' };
  return syncHandlers.handleBeschwerdeEntscheiden(req.db, req.nutzerId, req.params.id, req.body || {});
}));
app.get('/api/moderation/zahlen', route(async (req) => {
  const bis = new Date(String(req.query.bis || '')).getTime() || Date.now();
  const von = new Date(String(req.query.von || '')).getTime() || bis - 30 * 864e5;
  return syncHandlers.handleModerationZahlen(req.db, req.nutzerId, new Date(von).toISOString(), new Date(bis).toISOString());
}));

/**
 * Darf ich dieser Person schreiben? — "Nachrichten senden deaktivieren".
 *
 * Der Sichtbarkeitsbereich `dm`. Seit Schema 19 weist die Datenbank die
 * Nachricht ab, seit Schema 22 schon den Chat. Diese Auskunft steht davor,
 * damit der Knopf "Nachricht" gar nicht erst anklickbar ist.
 *
 * Gegenstueck in der App: Aktion.darfAngeschriebenWerden().
 */
app.get('/api/dm-erlaubt/:userId', route(async (req) => {
  const { data } = await req.db.rpc('darf_angeschrieben_werden', {
    inhaber: req.params.userId,
    wer: req.nutzerId,
  });
  return { ok: true, erlaubt: data !== false };
}));

app.get('/api/praesenz/:userId', route(async (req) => {
  const { data, error } = await req.db.rpc('praesenz_mit_status', { profil: req.params.userId }).maybeSingle();
  if (error) throw error;
  return { ok: true, zuletzt: data?.zuletzt ?? null, status: data?.status ?? null };
}));

app.get('/api/profile/:userId/folge/:art', route(async (req) => {
  const ids = await supabaseApi.ladeFolgeListe(
    req.db,
    req.nutzerId,
    req.params.userId,
    req.params.art === 'follower' ? 'follower' : 'gefolgt'
  );
  // Codex-Fund Runde 2: die Personen gleich mit — die Oberfläche kennt nur
  // die ersten 500. Fehlt eine (RLS), bleibt sie aus der Liste.
  return { ok: true, ids, personen: await supabaseApi.ladePersonenKurz(req.db, req.nutzerId, ids) };
}));

// ============================================================================
// Eigenes Profil und eigene Inhalte
// ============================================================================

/*
 * Das eigene Profilbild setzen oder entfernen (Kasten 12.5).
 *
 * Bis hierher lag das Bild nur im localStorage des Browsers — niemand sonst
 * sah es, und die App kannte gar keins. Jetzt: der Browser lädt über
 * /api/hochladen in den Ordner `avatars` und schickt die beständige Adresse
 * hierher; sie landet in `profiles.avatar_url`
 * (SUPABASE_SCHEMA_69_profilbild.sql). Dieselbe Prüfung macht die Datenbank
 * mit dem Check `profiles_avatar_url_eimer`.
 *
 * Eigene Route statt eines Felds in /api/eigene/profil: dort liest die
 * Antwort PROFIL_RUECKGABE_SPALTEN, und eine noch fehlende Spalte ließe dann
 * jedes Speichern des Namens scheitern. Gegenstück in der App:
 * profilbildSetzen() in app/lib/aktionen.ts.
 */
app.post('/api/eigene/profilbild', route(async (req) => {
  const url = req.body?.url ? String(req.body.url) : null;
  // Eigener Host + Ordner avatars, kein ?/# (Schema 118, gemeinsam/medienadresse.js).
  if (url && !MedienAdresse.gespeichert(url, 'avatars', supabaseUrl)) {
    return { ok: false, error: 'Dieses Bild kommt nicht aus dem eigenen Upload' };
  }
  const { data, error } = await req.db
    .from('profiles')
    .update({ avatar_url: url })
    .eq('id', req.nutzerId)
    .select('id');
  if (error) {
    if (error.code === '42501') return { ok: false, error: syncHandlers.fuerMenschen(error) };
    if (['42703', 'PGRST204'].includes(error.code)) {
      return { ok: false, error: 'Profilbilder gehen erst, wenn das Datenbank-Update eingespielt ist' };
    }
    return { ok: false, error: syncHandlers.fuerMenschen(error) };
  }
  // RLS: ein abgelehntes UPDATE ändert null Zeilen und meldet keinen Fehler.
  if (!data?.length) return { ok: false, error: 'Das Profilbild ließ sich nicht speichern' };
  return { ok: true, url };
}));

/*
 * Kasten 28/7.8 (Schema 94): mein eigenes Bild für einen Messenger-Kontakt
 * setzen ({ kontaktId, url }) oder entfernen ({ kontaktId, url: null }).
 * Hochgeladen hat der Browser vorher über /api/hochladen (Ordner avatars) —
 * keine eigene Medienstelle. Nur ich sehe es (RLS nur Eigentümer).
 * Gegenstück: kontaktBildSetzen() in app/lib/aktionen.ts.
 */
app.post('/api/kontaktbild', route(async (req) => {
  const kontaktId = String(req.body?.kontaktId || '');
  const url = req.body?.url ? String(req.body.url) : null;
  if (!/^[0-9a-f-]{36}$/i.test(kontaktId)) return { ok: false, error: Kontaktbild.NICHT_GESPEICHERT };
  if (url && !Kontaktbild.adresseGueltig(url)) {
    return { ok: false, error: 'Dieses Bild kommt nicht aus dem eigenen Upload' };
  }
  const fehltSchema = (e) =>
    ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(String(e?.code || ''));
  if (!url) {
    const { error } = await req.db
      .from('kontakt_bilder')
      .delete()
      .eq('owner_id', req.nutzerId)
      .eq('kontakt_id', kontaktId);
    if (error) return { ok: false, error: fehltSchema(error) ? Kontaktbild.FEHLT_SCHEMA : syncHandlers.fuerMenschen(error) };
    // RLS: ein abgelehntes DELETE meldet Erfolg mit null Zeilen — nachsehen.
    const { data: rest, error: nachFehler } = await req.db
      .from('kontakt_bilder')
      .select('kontakt_id')
      .eq('owner_id', req.nutzerId)
      .eq('kontakt_id', kontaktId);
    // Fehlgeschlagene Kontrolle ist kein Erfolg (OWASP 25.10.2026).
    if (nachFehler) return { ok: false, error: syncHandlers.fuerMenschen(nachFehler) };
    if (rest?.length) return { ok: false, error: Kontaktbild.NICHT_GESPEICHERT };
    return { ok: true, url: null };
  }
  const { data, error } = await req.db
    .from('kontakt_bilder')
    .upsert({ owner_id: req.nutzerId, kontakt_id: kontaktId, media_url: url }, { onConflict: 'owner_id,kontakt_id' })
    .select('kontakt_id');
  if (error) {
    if (fehltSchema(error)) return { ok: false, error: Kontaktbild.FEHLT_SCHEMA };
    if (error.code === '42501') return { ok: false, error: 'Ein eigenes Foto geht nur für Messenger-Kontakte' };
    return { ok: false, error: syncHandlers.fuerMenschen(error) };
  }
  if (!data?.length) return { ok: false, error: Kontaktbild.NICHT_GESPEICHERT };
  return { ok: true, url };
}));

app.post('/api/eigene/profil', route(async (req) => {
  const { name, bio, link, color, pronomen, links } = req.body || {};
  const aenderungen = {};

  if (name !== undefined) {
    const sauber = String(name).trim();
    // Kasten 1.3: Grenzen aus gemeinsam/profilfelder.js, wie in der App.
    const grund = Profilfelder.namePruefen(sauber);
    if (grund) return { ok: false, error: grund };
    aenderungen.name = sauber;
    // Kürzel aus den Anfangsbuchstaben, höchstens zwei.
    aenderungen.initials = sauber.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  }

  if (bio !== undefined) {
    const sauber = String(bio).trim();
    const grund = Profilfelder.bioPruefen(sauber);
    if (grund) return { ok: false, error: grund };
    aenderungen.bio = sauber;
  }

  if (link !== undefined) aenderungen.link = String(link).trim();

  /*
   * Kasten 1.3 (Nachtrag 10.10.2026, Schema 88): Pronomen und bis zu fünf
   * Links. Dieselbe Prüfung wie in der App (gemeinsam/profilfelder.js); die
   * Datenbank prüft sie mit profil_links_gueltig() ein drittes Mal. `link`
   * wandert als erster Link mit — alte Leser sehen ihn weiter.
   */
  if (pronomen !== undefined) {
    const sauber = String(pronomen ?? '').trim();
    const grund = Profilfelder.pronomenPruefen(sauber);
    if (grund) return { ok: false, error: grund };
    aenderungen.pronomen = sauber;
  }
  if (links !== undefined) {
    const geprueft = Profilfelder.linksPruefen(Array.isArray(links) ? links : []);
    if (geprueft.fehler) return { ok: false, error: geprueft.fehler };
    aenderungen.links = geprueft.links;
    aenderungen.link = geprueft.links[0]?.url || '';
  }

  /*
   * Erlaubt ist eine einzelne Farbe oder ein Zwei-Ton-Verlauf. Der Wert landet
   * ungefiltert in einem style-Attribut, deshalb wird er hier eng geprüft und
   * nicht nur auf Länge.
   */
  const istFarbe = /^#[0-9a-fA-F]{6}$/.test(String(color));
  const istVerlauf = /^linear-gradient\(135deg,#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}\)$/.test(String(color));
  if (color !== undefined && (istFarbe || istVerlauf)) aenderungen.color = color;

  if (Object.keys(aenderungen).length === 0) return { ok: false, error: 'Nichts zu ändern' };

  const e = await syncHandlers.handleUpdateProfile(req.db, req.nutzerId, aenderungen);
  if (!e || e.ok === false) return antwort(e);

  const profil = await supabaseApi.ladeProfil(req.db, req.nutzerId);
  return { ok: true, profil };
}));

/*
 * Die eigene Telefonnummer.
 *
 * Gegenstueck zu telefonAendern() in app/lib/aktionen.ts. Bis zum 07.09.2026
 * meldete das Formular „Wir haben dir einen Bestätigungscode geschickt" und
 * tat nichts — kein Code, kein Schreibvorgang. Ein Code bleibt aus, solange
 * kein SMS-Versand eingerichtet ist; gespeichert wird die Nummer jetzt.
 *
 * Die Regel steht in gemeinsam/telefon.js, damit sie hier und in der App
 * dieselbe ist. Warum die Dopplung ueber `finde_per_nummer` geprueft wird und
 * nicht ueber den Eindeutigkeits-Index allein, steht bei telefonAendern() in
 * app/lib/aktionen.ts.
 */
app.post('/api/eigene/telefon', route(async (req) => {
  const grund = Telefon.pruefe(String(req.body?.nummer ?? ''));
  if (grund) return { ok: false, error: grund };

  const sauber = Telefon.speicherform(String(req.body.nummer));

  /*
   * Der Fehlerwert wird ausgewertet, nicht weggeworfen — Begruendung bei
   * telefonAendern() in app/lib/aktionen.ts: seit Schema 38 bremst
   * `finde_per_nummer`, und ein uebersehener Fehler haette die
   * Dopplungspruefung still uebersprungen.
   *
   * 54000 ist der Code der Bremse; deren Text ist fuer Menschen geschrieben
   * und darf raus. Jede andere Datenbankmeldung bleibt drin.
   */
  const { data: schonDa, error: pruefFehler } = await req.db.rpc('finde_per_nummer', {
    nummer: sauber,
  });
  if (pruefFehler) {
    return {
      ok: false,
      error:
        pruefFehler.code === '54000'
          ? pruefFehler.message
          : 'Die Nummer ließ sich gerade nicht prüfen',
    };
  }
  if (schonDa) return { ok: false, error: 'Diese Nummer gehört schon zu einem anderen Konto' };

  const { error } = await req.db
    .from('profiles')
    .update({ phone: sauber, updated_at: new Date().toISOString() })
    .eq('id', req.nutzerId);

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Diese Nummer gehört schon zu einem anderen Konto' };
    }
    return { ok: false, error: 'Die Nummer ließ sich nicht speichern' };
  }
  return { ok: true, nummer: sauber };
}));

app.post('/api/eigene/highlight', route(async (req) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return { ok: false, error: 'Bitte einen Namen eingeben' };
  return antwort(await syncHandlers.handleProfilListe(req.db, req.nutzerId, 'highlights', name));
}));

app.post('/api/eigene/playlist', route(async (req) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return { ok: false, error: 'Bitte einen Namen eingeben' };
  return antwort(await syncHandlers.handleProfilListe(req.db, req.nutzerId, 'playlists', name));
}));

/*
 * Gegenstueck zu den beiden Routen darueber. DELETE und nicht POST, weil es
 * genau das ist — und die Gattung steht im Pfad, nicht im Rumpf: ein DELETE
 * mit Rumpf wird von manchem Zwischenstueck stillschweigend abgeschnitten.
 */
app.delete('/api/eigene/sammlung/:art/:name', route(async (req) => {
  const name = String(req.params.name || '').trim();
  if (!name) return { ok: false, error: 'Bitte einen Namen angeben' };
  return antwort(
    await syncHandlers.handleSammlungLoeschen(req.db, req.nutzerId, req.params.art, name)
  );
}));

/*
 * Wie weit ein Spendenziel ist (Kasten 12.3): Summe in Cent und Zahl der
 * Spender seit `seit` (dem Anlegen des Ziels).
 *
 * Über die Funktion spendenstand() (SUPABASE_SCHEMA_71_spendenziel.sql):
 * `donations` darf jeder nur für die eigenen Buchungen lesen, der Stand
 * eines fremden Ziels ginge sonst nicht. Scheitert sie, heißt es „nicht
 * verfügbar“, auch fürs eigene Konto. Gleiche Regel wie
 * spendenstand() in app/lib/aktionen.ts.
 */
app.get('/api/spendenstand/:userId', route(async (req) => {
  const empfaenger = req.params.userId === 'me' ? req.nutzerId : req.params.userId;
  const seit = req.query.seit ? String(req.query.seit) : null;
  if (seit && Number.isNaN(Date.parse(seit))) return { ok: false, error: 'Ungültiger Zeitpunkt' };

  const { data, error } = await req.db.rpc('spendenstand', { p_empfaenger: empfaenger, p_seit: seit });
  // Kein eigenes Nachrechnen: Den Zeitraum kennt nur die Datenbank (Schema 199).
  if (error) {
    console.error('[spendenstand]', error.message);
    return { ok: false, error: 'Stand nicht verfügbar' };
  }
  const z = Array.isArray(data) ? data[0] : data;
  if (!z) return { ok: true, stand: null }; // Ziel für dieses Konto nicht sichtbar (Schema 184)
  return { ok: true, stand: { summe_cent: Number(z.summe_cent || 0), spender: Number(z.spender || 0) } };
}));

app.post('/api/eigene/spende', route(async (req) => {
  /*
   * Kasten 12.3: dieselbe Regel wie in der App (gemeinsam/spende.js).
   * Das Ziel ist freiwillig — nicht jede Sammlung läuft auf einen Betrag zu —,
   * Text oder eine negative Zahl werden aber abgelehnt. Neu sind Frist und
   * `seit`: ab da zählen die Spenden für den erreichten Betrag.
   */
  const e = Spende.ausFormular(req.body || {});
  if (!e.ok) return { ok: false, error: e.fehler };
  return antwort(await syncHandlers.handleSpende(req.db, req.nutzerId, e.spende));
}));

const musikAus = (body) => String(body?.music || '').trim() || 'Originalton';
// Kasten 7.5: ab welcher Sekunde der Beitrag den Sound nutzt (posts.sound_ab, Schema 67).
const soundAbAus = (body) => SoundStellen.abAus(body?.soundAb, musikAus(body));

app.get('/api/beitraege/:id',route(async req=>{const b=await beitrag(req,req.params.id);return b?{ok:true,beitrag:b}:{ok:false,error:'Dieser Beitrag ist nicht verfügbar.'};}));

app.post('/api/eigene/beitrag', route(async (req) => {
  const beschreibung = String(req.body?.beschreibung || '').trim();
  if (!beschreibung) return { ok: false, error: 'Bitte eine Beschreibung eingeben' };

  const e = await syncHandlers.handleCreatePost(req.db, req.nutzerId, {
    art: 'post',
    mediaUrl: req.body?.mediaUrl,
    medien: req.body?.medien,
    beschreibung,
    ort: String(req.body?.ort || '').trim(),
    musik: musikAus(req.body),
    soundAb: soundAbAus(req.body),
    geplantAb: req.body?.geplantAb || null,
    mediaUrl: req.body?.mediaUrl || null,
  });
  if (!e || e.ok === false) return antwort(e);

  /*
   * Ein geplanter Beitrag ist noch nicht sichtbar — `beitrag()` fände ihn
   * nicht, weil ladeBeitraege ihn ausfiltert. Deshalb hier nur die Kennung.
   */
  if (req.body?.geplantAb) return { ok: true, beitrag: { id: e.beitrag.id }, geplant: true };

  return { ok: true, beitrag: await beitrag(req, e.beitrag.id) };
}));

app.post('/api/eigene/video', route(async (req) => {
  const beschreibung = String(req.body?.beschreibung || '').trim();
  if (!beschreibung) return { ok: false, error: 'Bitte eine Beschreibung eingeben' };
  const quer = req.body?.format === 'quer';
  // Gegenprüfung R1: ein Video-Beitrag braucht eine hochgeladene Datei.
  if (!req.body?.mediaUrl) return { ok: false, error: 'Bitte ein Video auswählen.' };
  const dauerFehler = require('../../gemeinsam/reel').pruefen(req.body?.sekunden);
  if (dauerFehler) return { ok: false, error: dauerFehler };

  const e = await syncHandlers.handleCreatePost(req.db, req.nutzerId, {
    // Querformat ist 'clip', Hochformat 'reel'. Eine eigene Tabelle für
    // Videos gibt es nicht.
    art: quer ? 'clip' : 'reel',
    titel: quer ? beschreibung : '',
    beschreibung,
    ort: String(req.body?.ort || '').trim(),
    musik: musikAus(req.body),
    soundAb: soundAbAus(req.body),
    dauer: require('../../gemeinsam/reel').zeit(req.body.sekunden),
    sekunden: req.body.sekunden,
    mediaUrl: req.body.mediaUrl,
    // „Später posten": ein Zeitpunkt in der Zukunft hält den Beitrag zurück.
    geplantAb: req.body?.geplantAb || null,
    mediaUrl: req.body?.mediaUrl || null,
  });
  if (!e || e.ok === false) return antwort(e);

  const frisch = await beitrag(req, e.beitrag.id);
  return quer ? { ok: true, clip: frisch } : { ok: true, video: frisch };
}));

app.post('/api/eigene/livestream', route(async (req) => {
  if (req.body?.aktion === 'start') {
    const e = await syncHandlers.handleLivestream(req.db, req.nutzerId, {
      seit: Date.now(),
      zuschauer: 0,
    });
    return antwort(e, { live: true });
  }

  /*
   * Bis zum 28.09.2026 legte das Beenden hier einen zweiten Beitrag
   * "Livestream-Aufzeichnung" an — neben dem, der schon beim Start entstanden
   * war. Was mit der Aufzeichnung geschieht, entscheidet jetzt
   * /api/stream/:postId/ende; hier geht nur die Anzeige im Profil aus.
   */
  const e = await syncHandlers.handleLivestream(req.db, req.nutzerId, null);
  return antwort(e, { live: false });
}));

app.post('/api/eigene/:id/loeschen', route(async (req) => {
  const eigener = await beitrag(req, req.params.id);
  if (!eigener) return { ok: false, error: 'Das gibt es nicht mehr' };
  if (eigener.userId !== 'me') return { ok: false, error: 'Das ist nicht dein Beitrag' };

  const e = await syncHandlers.handleDeleteContent(req.db, req.nutzerId, req.params.id, 'post');
  return antwort(e, { meldung: 'Gelöscht' });
}));

app.post('/api/eigene/:id/sammlung', route(async (req) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return { ok: false, error: 'Bitte eine Sammlung wählen' };

  const eigener = await beitrag(req, req.params.id);
  if (!eigener) return { ok: false, error: 'Das gibt es nicht mehr' };

  /*
   * Bis zum 01.09.2026 gab dieser Endpunkt "Sammlungen sind noch nicht
   * angelegt" zurueck — ehrlich, aber eben auch: die Funktion gab es nicht.
   * Danach schrieb er nach public.sammlung_beitraege.
   *
   * Seit dem 20.09.2026 steht die Zuordnung in sammlungen /
   * sammlung_inhalte (Schema 46). Der Unterschied ist nicht kosmetisch:
   *
   *   - sammlung_beitraege kannte nur Beitraege, keine Storys — ein
   *     Highlight liess sich also gar nicht fuellen, obwohl das Blatt es
   *     anbot.
   *   - Die Sammlung stand dort als Text. Wurde sie umbenannt, waren ihre
   *     Beitraege verwaist, und niemand haette es gemerkt.
   *   - Die App kannte die Tabelle nicht. Website und App haetten dieselbe
   *     Playlist verschieden gefuellt.
   *
   * Die alte Tabelle war beim Umstellen leer — es ist nichts umgezogen und
   * nichts verloren gegangen.
   */
  /*
   * `art` gehoert in die Abfrage, nicht nur der Name. Eine Playlist und ein
   * Highlight duerfen denselben Namen tragen (Schema 46: unique ueber
   * user_id, art, name). Ohne `art` fand maybeSingle beide Zeilen und warf
   * "multiple rows returned" — die Seite bekam einen Fehler 500, und der
   * Pruefsatz "In ein Highlight kommt kein Beitrag" war trotzdem gruen,
   * weil auch ein Absturz keine Aufnahme ist.
   */
  const art = req.body?.art === 'highlight' ? 'highlight' : 'playlist';

  if (art !== 'playlist') {
    return { ok: false, error: `In „${name}" gehören Storys, keine Beiträge` };
  }

  const { data: sammlung, error: suchfehler } = await req.db
    .from('sammlungen')
    .select('id')
    .eq('user_id', req.nutzerId)
    .eq('name', name)
    .eq('art', art)
    .maybeSingle();
  if (suchfehler) throw suchfehler;
  if (!sammlung) return { ok: false, error: `„${name}" gibt es nicht mehr` };

  const { data: schon } = await req.db
    .from('sammlung_inhalte')
    .select('id')
    .eq('sammlung_id', sammlung.id)
    .eq('post_id', req.params.id)
    .maybeSingle();

  if (schon) return { ok: false, error: `„${name}" enthält das schon` };

  const { error } = await req.db
    .from('sammlung_inhalte')
    .insert({ sammlung_id: sammlung.id, post_id: req.params.id });
  if (error) throw error;

  return { ok: true, meldung: `Zu „${name}" hinzugefügt` };
}));

// ============================================================================
// Beiträge, Videos, Clips
// ============================================================================

/*
 * Ein Endpunkt für alle drei. Vorher gab es /posts, /videos und /clips mit je
 * eigener Fassung derselben Aktionen — bei /videos fehlte "save" in Supabase,
 * bei /clips fehlte alles. Jetzt laufen alle drei durch dieselbe Stelle und
 * können gar nicht mehr auseinander liegen.
 */
async function inhaltsAktion(req) {
  const { id, action } = req.params;
  const vorher = await beitrag(req, id);
  if (!vorher) return { fehlt: true };

  const handler = {
    dislike: async () => {
      const { error } = await req.db.rpc('beitrag_reaktion', { p_post: id, p_art: 'dislike' });
      if (error) throw error;
      return { ok: true };
    },
    like: () => syncHandlers.handleLikeContent(req.db, req.nutzerId, id),
    save: () => syncHandlers.handleSaveContent(req.db, req.nutzerId, id),
    repost: () => syncHandlers.handleRepostContent(req.db, req.nutzerId, id),
    notify: () => syncHandlers.handleNotifyPost(req.db, req.nutzerId, id, req.body?.an),
    share: () => syncHandlers.handleShareContent(req.db, req.nutzerId, id, req.body?.empfaenger || []),
    follow: async () => {
      const autor = vorher.userId === 'me' ? req.nutzerId : vorher.userId;
      return syncHandlers.handleFollowUser(req.db, req.nutzerId, autor);
    },
  }[action];

  if (!handler) return { unbekannt: true };
  const e = await handler();
  if (e && e.ok === false) return { fehler: e.fehler };

  const nachher = await beitrag(req, id);
  // Bei "notify" und "follow" ändert sich am Beitrag selbst nichts — der
  // Zustand kommt aus dem Handler.
  if (action === 'notify') return { ...nachher, notify: e?.notify };
  // Kasten 6.7 (E16-6): `following` nur bei angenommen, dazu der Zustand.
  if (action === 'follow') return { ...nachher, following: e?.folgt, folgeZustand: e?.zustand, folgeVorher: e?.vorher };
  return nachher;
}

for (const pfad of ['/api/posts/:id/:action', '/api/videos/:id/:action', '/api/clips/:id/:action']) {
  app.post(pfad, route(async (req, res) => {
    const ergebnis = await inhaltsAktion(req);
    if (ergebnis?.fehlt) return res.status(404).json({ error: 'Nicht gefunden' });
    if (ergebnis?.unbekannt) return res.status(400).json({ error: 'Unbekannte Aktion' });
    if (ergebnis?.fehler) return res.status(500).json({ error: ergebnis.fehler });
    res.json(ergebnis);
  }));
}

app.post('/api/teilen', route(async (req) => {
  const empfaenger = Array.isArray(req.body?.empfaenger) ? req.body.empfaenger : [];
  // Ganze Communitys (Henrik, 26.09.2026) — allein oder zusammen mit Personen.
  const communitys = Array.isArray(req.body?.communitys) ? req.body.communitys.map(String) : [];
  // Gewähltes Unterthema je Community (29.09.2026); fehlt es, gilt das erste.
  const kanaele = {};
  for (const id of communitys) {
    if (typeof req.body?.kanaele?.[id] === 'string') kanaele[id] = req.body.kanaele[id];
  }
  if (empfaenger.length === 0 && communitys.length === 0) {
    return { ok: false, error: 'Bitte mindestens eine Person oder Community auswählen' };
  }

  const eintrag = await beitrag(req, req.body?.id);
  if (!eintrag) return { ok: false, error: 'Diesen Beitrag gibt es nicht mehr' };

  const vorschau = eintrag.kind === 'post' ? 'Beitrag geteilt' : 'Video geteilt';

  /*
   * Aus welchem Bereich heraus geteilt wurde. Der Browser schickt ihn mit;
   * alles ausser 'community' gilt als Messenger, damit ein fremder Aufruf
   * keine dritte Liste erfinden kann.
   *
   * Ohne diesen Wert landete jeder geteilte Beitrag im Messenger — auch der
   * aus dem Bereich Communitys. Siehe handleShareToChats.
   */
  const bereich = req.body?.bereich === 'community' ? 'community' : 'messenger';

  /*
   * Seit dem Senden-Knopf (Feedback 21.09., Kasten 4) kann eine Auswahl
   * beides enthalten: Kontakte für den Messenger, Fremde für Communitys.
   * `bereiche` sagt es je Person; fehlt sie dort, gilt `bereich`.
   */
  const bereiche = {};
  for (const id of empfaenger) {
    bereiche[id] = req.body?.bereiche?.[id] === 'community' ? 'community' : bereich;
  }
  const [personen, inCommunitys] = await Promise.all([
    empfaenger.length
      ? syncHandlers.handleShareToChats(req.db, req.nutzerId, eintrag.id, empfaenger, vorschau, bereiche, Array.isArray(req.body?.ziele) ? req.body.ziele : [])
      : { ok: true, gesendet: [], fehlgeschlagen: [] },
    communitys.length
      ? syncHandlers.handleShareToCommunities(req.db, req.nutzerId, eintrag.id, communitys, vorschau, kanaele)
      : { ok: true, gesendet: [], fehlgeschlagen: [] },
  ]);
  if (!personen?.ok) return antwort(personen, {});
  if (!inCommunitys?.ok) return antwort(inCommunitys, {});
  const e = personen;

  // Beide Listen zurück: in welche geschrieben wurde, entscheidet je Person
  // erst `chatMit` (Schema 57 schiebt Fremde nach Communitys).
  const [chats, communityChats] = await Promise.all([
    supabaseApi.ladeChats(req.db, req.nutzerId, 'messenger', req.schluesselId),
    supabaseApi.ladeChats(req.db, req.nutzerId, 'community', req.schluesselId),
  ]);
  return antwort(e, {
    bereich,
    chats,
    communityChats,
    gesendet: e.gesendet,
    fehlgeschlagen: e.fehlgeschlagen,
    gesendetCommunitys: inCommunitys.gesendet,
    fehlgeschlagenCommunitys: inCommunitys.fehlgeschlagen,
  });
}));

/** Ein Profil über den genauen Nutzernamen — Fremde im Teilen-Blatt. */
app.post('/api/personen/nutzername', route(async (req) => {
  const e = await syncHandlers.handlePersonPerNutzername(req.db, req.nutzerId, req.body?.eingabe || '');
  return { person: e?.person || null };
}));

/*
 * Der Reiter "Reposts".
 *
 * Ohne `?user=` die eigenen. Mit `?user=` die einer anderen Person — der
 * Reiter im fremden Profil stand bis zum 03.09.2026 fest auf "Keine
 * Reposts", ganz gleich, wie viele es waren.
 *
 * Die Repost-Sichtbarkeit steht nicht hier, sondern als Leseregel auf
 * `reposts` (Schema 20): wer sie verbirgt, liefert keine Zeilen. Der Reiter
 * ist dann leer, und die Oberflaeche verraet nichts ueber die Einstellung.
 */
/*
 * Die gespeicherten Beitraege — der Reiter mit dem Lesezeichen.
 *
 * Henrik am 18.09.2026: „Gespeicherte Beitraege werden nicht synchronisiert
 * (unter Videos/Profil kann ich sie nicht sehen)." Der Reiter stand in
 * PROFILE_TABS und hatte nie eine Quelle; `saves` wurde einzig gelesen, um
 * das Lesezeichen im Feed auszufuellen.
 *
 * Absichtlich OHNE `?user=` — anders als Reposts und Markierungen. Was jemand
 * speichert, geht niemanden sonst etwas an. Gleiche Regel in
 * app/lib/aktionen.ts (gespeicherteVon).
 */
/*
 * Sammlungen — Playlists und Highlights (Schema 46).
 *
 * Bis zum 20.09.2026 standen die Namen in `profiles.playlists` und
 * `profiles.highlights`, also in zwei Textlisten. Ein Kreis im Profil hatte
 * deshalb nie ein Vorschaubild, und Antippen konnte nichts zeigen: es gab
 * keine Zuordnung, was darin liegt.
 *
 * Mit `?user=` auch fuer fremde Profile — eine Playlist im fremden Profil
 * ist Teil dieses Profils. Anders als /api/gespeichert und /api/gelikt, die
 * absichtlich nur das eigene Konto kennen.
 */
app.get('/api/sammlungen', route(async (req) => {
  const art = req.query.art === 'highlight' ? 'highlight' : 'playlist';
  const wessen = req.query.user || req.nutzerId;

  const { data, error } = await req.db
    .from('sammlungen')
    .select(`id, art, name, created_at,
             sammlung_inhalte ( created_at, post_id, story_id,
               posts!post_id (thumbnail_url, media_url),
               stories!story_id (media_url) )`)
    .eq('user_id', wessen)
    .eq('art', art)
    .order('created_at', { ascending: true });
  if (error) throw error;

  // Das gewaehlte Titelbild (Kasten 12.7/12.8) — eigene, nachsichtige
  // Abfrage, siehe titelWahlen().
  const wahl = await titelWahlen(req.db, (data || []).map((s) => s.id));

  /*
   * Unterschreiben, bevor gerechnet wird. Der Eimer ist seit Schema 23
   * nicht mehr oeffentlich; eine rohe media_url fuehrt ins Leere, und zwar
   * ohne Fehlermeldung — der Kreis bliebe einfach grau, und niemand wuesste
   * warum.
   */
  const signiert = await signiereMedien(
    req.db,
    (data || []).map((s) => ({ ...s, ...(wahl.get(s.id) || {}) }))
  );

  return signiert.map((s) => {
    const inhalte = s.sammlung_inhalte || [];
    return {
      id: s.id,
      art: s.art,
      name: s.name,
      anzahl: inhalte.length,
      // Welches Bild im Kreis steht, entscheidet gemeinsam/sammlungen.js —
      // dieselbe Regel wie in app/lib/aktionen.ts (sammlungenVon). Leer ist
      // ein gueltiger Zustand: eine gerade angelegte Sammlung hat kein Bild.
      bild: Sammlungen.vorschaubild(s, inhalte),
      titelPostId: s.titel_post_id || null,
      titelStoryId: s.titel_story_id || null,
      eigenesTitelbild: Boolean(s.titelbild_url),
    };
  });
}));

/*
 * Die Titelbild-Wahl je Sammlung — oder nichts.
 *
 * Die drei Spalten kommen erst mit SUPABASE_SCHEMA_70_titelbild.sql. Stuenden
 * sie in der Abfrage oben, fiele bis zum Einspielen JEDE Sammlungsreihe
 * aus. So faellt nur die Wahl aus, und der Kreis zeigt wie bisher das
 * neueste Stueck.
 */
async function titelWahlen(db, ids) {
  const karte = new Map();
  if (!ids.length) return karte;
  const { data, error } = await db
    .from('sammlungen')
    .select('id, titel_post_id, titel_story_id, titelbild_url')
    .in('id', ids);
  if (error) return karte;
  for (const z of data || []) karte.set(z.id, z);
  return karte;
}

/*
 * Das Titelbild einer eigenen Sammlung setzen (Kasten 12.7 und 12.8).
 *
 *   { postId }   Playlist: ein enthaltener Beitrag
 *   { storyId }  Highlight: eine enthaltene Story
 *   { bildUrl }  Highlight: ein eigenes Foto, vorher ueber /api/hochladen
 *   {}           zurueck zur Regel „das neueste Stueck"
 *
 * Ob das Stueck wirklich in der Sammlung liegt und zur Gattung passt,
 * prueft der Ausloeser sammlung_titel_pruefen in der Datenbank — sonst
 * gaebe es zwei Regeln, die auseinanderlaufen. Wem die Sammlung gehoert,
 * prueft die Regel sammlungen_aendern (Schema 46).
 */
app.post('/api/eigene/sammlung/:id/titelbild', route(async (req) => {
  const { postId, storyId, bildUrl } = req.body || {};
  const zeile = {
    titel_post_id: postId || null,
    titel_story_id: storyId || null,
    titelbild_url: bildUrl || null,
  };
  if ([zeile.titel_post_id, zeile.titel_story_id, zeile.titelbild_url].filter(Boolean).length > 1) {
    return { ok: false, error: 'Bitte nur ein Titelbild wählen' };
  }
  // Eigener Host + Ordner stories/posts, kein ?/# (Schema 118).
  if (zeile.titelbild_url && !MedienAdresse.gespeichert(zeile.titelbild_url, ['stories', 'posts'], supabaseUrl)) {
    return { ok: false, error: 'Dieses Bild kommt nicht aus dem eigenen Upload' };
  }

  const { data, error } = await req.db
    .from('sammlungen')
    .update(zeile)
    .eq('id', req.params.id)
    .eq('user_id', req.nutzerId)
    .select('id');
  if (error) {
    // 42703: Spalte fehlt — der Schema-Entwurf ist noch nicht eingespielt.
    if (error.code === '42703' || error.code === 'PGRST204') {
      return { ok: false, error: 'Titelbilder gehen erst, wenn das Datenbank-Update eingespielt ist' };
    }
    return { ok: false, error: syncHandlers.fuerMenschen(error) };
  }
  // RLS: ein abgelehntes UPDATE aendert null Zeilen und meldet keinen Fehler.
  if (!data?.length) return { ok: false, error: 'Diese Sammlung gehört nicht dir' };
  return { ok: true, meldung: zeile.titel_post_id || zeile.titel_story_id || zeile.titelbild_url ? 'Titelbild gespeichert' : 'Titelbild zurückgesetzt' };
}));

/*
 * Was in einer Sammlung liegt.
 *
 * Die Beitraege kommen bewusst durch `ladeBeitraege` und nicht direkt aus
 * der Tabelle: dort werden die Medienadressen unterschrieben und in
 * dieselben Feldnamen gebracht, die /api/gespeichert und /api/reposts schon
 * liefern (mediaUrl, thumbnail). Direkt gelesen hiessen sie media_url und
 * thumbnail_url — die Kacheln blieben dann leer, und zwar lautlos.
 */
app.get('/api/sammlung/:id', route(async (req) => {
  const { data, error } = await req.db
    .from('sammlung_inhalte')
    .select('post_id, story_id, position, created_at')
    .eq('sammlung_id', req.params.id)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;

  const zeilen = data || [];
  if (!zeilen.length) return [];

  const postIds = zeilen.filter((z) => z.post_id).map((z) => z.post_id);
  const storyIds = zeilen.filter((z) => z.story_id).map((z) => z.story_id);

  const beitraege = new Map();
  if (postIds.length) {
    for (const b of await beitraegeMit(req, postIds)) beitraege.set(b.id, b);
  }

  const storys = new Map();
  if (storyIds.length) {
    const { data: roh, error: storyFehler } = await inTeilen(storyIds, (teil) => req.db
      .from('stories')
      .select('id, media_url, created_at')
      .in('id', teil));
    if (storyFehler) throw storyFehler;
    for (const s of await signiereMedien(req.db, roh || [])) {
      storys.set(s.id, { id: s.id, mediaUrl: s.media_url, thumbnail: null, kind: 'story' });
    }
  }

  // Die Reihenfolge der Sammlung gewinnt, nicht die der Nachfrage.
  return zeilen
    .map((z) => {
      if (z.post_id) {
        const b = beitraege.get(z.post_id);
        return b
          ? { art: b.kind === 'post' ? 'post' : b.kind === 'clip' ? 'clip' : 'video', eintrag: b }
          : null;
      }
      const s = storys.get(z.story_id);
      return s ? { art: 'story', eintrag: s } : null;
    })
    .filter(Boolean);
}));

/*
 * Die Storys eines Highlights für den Story-Betrachter (Kasten 17.1).
 *
 * Henrik am 01.10.2026: „Die Highlights kannst du einfach komplett von
 * Instagram übernehmen." Ein Highlight spielt seine Storys ab, statt ein
 * Raster zu zeigen — dafür braucht der Betrachter mehr als eine Kachel:
 * Urheber, Medientyp, Bearbeitung, Zeitpunkt. Die Form legt
 * gemeinsam/sammlungen.js fest (alsHighlightStory), dieselbe wie in
 * app/lib/aktionen.ts (highlightStorys).
 *
 * Lesen darf jeder Angemeldete, der die Story sehen darf: die Regel
 * stories_im_highlight (Schema 48) hebt den Ablauf auf, nicht die
 * Sichtbarkeit. Was die Datenbank nicht herausgibt, fällt heraus.
 */
app.get('/api/sammlung/:id/storys', route(async (req) => {
  const abfrage = (spalten) =>
    req.db
      .from('sammlung_inhalte')
      .select(`position, created_at, stories!story_id (${spalten})`)
      .eq('sammlung_id', req.params.id)
      .not('story_id', 'is', null)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });
  const basis = 'id, user_id, media_url, media_type, caption, created_at, profiles!stories_user_id_fkey(name)';
  let { data, error } = await abfrage(`${basis}, overlays`);
  // Ohne das Story-Schema (Kasten 11) fehlt `overlays`.
  if (error && (error.code === '42703' || error.code === 'PGRST204' || /overlays/.test(String(error.message || '')))) {
    ({ data, error } = await abfrage(basis));
  }
  if (error) throw error;

  const zeilen = (data || []).map((z) => z.stories).filter(Boolean);
  if (!zeilen.length) return [];

  const { data: likes } = await inTeilen(zeilen.map((z) => z.id), (teil) => req.db
    .from('story_likes')
    .select('story_id')
    .eq('user_id', req.nutzerId)
    .in('story_id', teil));
  const gemocht = new Set((likes || []).map((l) => l.story_id));

  // Die Website kennt zusätzlich `mediaUrl` und `zeit` (wie ladeStorys).
  return zeilen.map((z) => {
    const s = Sammlungen.alsHighlightStory(z, { ichId: req.nutzerId, ichKennung: 'me', gemocht });
    return { ...s, mediaUrl: s.mediaUri || null, mediaUri: s.mediaUri || null, zeit: s.aufgenommen || null };
  });
}));

/*
 * Kasten 17.3: einen eigenen Beitrag einer Playlist zuordnen bzw. eine
 * eigene Story einem Highlight — und wieder herausnehmen.
 *
 * Henrik am 01.10.2026: „Der Nutzer des Accounts muss dann jedes Video
 * selbst einordnen." Bis dahin ging das auf der Website nur über langes
 * Drücken im eigenen Raster, nur hinein (nie heraus), und die Liste bot
 * auch Highlights an — die einen Beitrag gar nicht nehmen.
 *
 * Dass die Sammlung einem gehört, prüft die Datenbank
 * (sammlung_inhalte_anlegen / _loeschen, Schema 46). Dass auch das Stück
 * einem gehört, prüft bis zum Schema-Entwurf 80 (SUPABASE_SCHEMA_80_sammlung_nur_eigenes.sql) nur diese Stelle (und die
 * App, die den Punkt nur am eigenen Beitrag zeigt).
 */
async function eigenesStueck(req, stueck) {
  if (stueck.postId) {
    const { data } = await req.db.from('posts').select('id').eq('id', stueck.postId).eq('user_id', req.nutzerId).maybeSingle();
    return Boolean(data);
  }
  if (stueck.storyId) {
    const { data } = await req.db.from('stories').select('id').eq('id', stueck.storyId).eq('user_id', req.nutzerId).maybeSingle();
    return Boolean(data);
  }
  return false;
}

/** Aus Rumpf oder Abfrage: { postId } oder { storyId }, nie beides. */
function stueckAus(quelle) {
  const postId = quelle?.postId || quelle?.post || null;
  const storyId = quelle?.storyId || quelle?.story || null;
  if (Boolean(postId) === Boolean(storyId)) return null;
  return postId ? { postId: String(postId) } : { storyId: String(storyId) };
}

/*
 * Die eigenen Playlists (bei ?post=) bzw. Highlights (bei ?story=), jede mit
 * `enthalten`: liegt das Stück schon darin? Gegenstück zu
 * sammlungenFuerStueck in app/lib/aktionen.ts.
 */
app.get('/api/eigene/zuordnung', route(async (req) => {
  const stueck = stueckAus(req.query);
  if (!stueck) return { ok: false, error: 'Bitte einen Beitrag oder eine Story angeben' };
  const art = stueck.postId ? 'playlist' : 'highlight';

  const { data, error } = await req.db
    .from('sammlungen')
    .select('id, name')
    .eq('user_id', req.nutzerId)
    .eq('art', art)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const liste = data || [];
  if (!liste.length) return { ok: true, art, sammlungen: [] };

  let frage = req.db.from('sammlung_inhalte').select('sammlung_id').in('sammlung_id', liste.map((s) => s.id));
  frage = stueck.postId ? frage.eq('post_id', stueck.postId) : frage.eq('story_id', stueck.storyId);
  const { data: drin, error: fehler } = await frage;
  if (fehler) throw fehler;
  const enthalten = new Set((drin || []).map((z) => z.sammlung_id));
  return { ok: true, art, sammlungen: liste.map((s) => ({ id: s.id, name: s.name, enthalten: enthalten.has(s.id) })) };
}));

/*
 * Eigener Pfad statt /api/eigene/sammlung/:id/inhalt: DELETE
 * /api/eigene/sammlung/:art/:name steht weiter oben und hätte „inhalt" als
 * Namen einer Sammlung gelesen — Express nimmt die erste passende Route.
 */
app.post('/api/eigene/sammlungsinhalt/:id', route(async (req) => {
  const stueck = stueckAus(req.body);
  if (!stueck) return { ok: false, error: 'Bitte einen Beitrag oder eine Story angeben' };
  if (!(await eigenesStueck(req, stueck))) return { ok: false, error: 'Einordnen kannst du nur Eigenes' };

  const { error } = await req.db.from('sammlung_inhalte').insert({
    sammlung_id: req.params.id,
    post_id: stueck.postId || null,
    story_id: stueck.storyId || null,
  });
  if (error) {
    if (error.code === '23505') return { ok: false, error: 'Das liegt schon darin' };
    // 42501: Row Level Security — die Sammlung gehört jemand anderem.
    if (error.code === '42501') return { ok: false, error: 'Diese Sammlung gehört nicht dir' };
    // P0001: der Auslöser sammlung_inhalt_pruefen (falsche Gattung).
    if (error.code === 'P0001') return { ok: false, error: syncHandlers.fuerMenschen(error) };
    throw error;
  }
  return { ok: true, meldung: 'Hinzugefügt' };
}));

app.delete('/api/eigene/sammlungsinhalt/:id', route(async (req) => {
  const stueck = stueckAus(req.query);
  if (!stueck) return { ok: false, error: 'Bitte einen Beitrag oder eine Story angeben' };
  let frage = req.db.from('sammlung_inhalte').delete().eq('sammlung_id', req.params.id);
  frage = stueck.postId ? frage.eq('post_id', stueck.postId) : frage.eq('story_id', stueck.storyId);
  // RLS: ein abgelehntes DELETE löscht null Zeilen ohne Fehler — zählen.
  const { data, error } = await frage.select('id');
  if (error) throw error;
  if (!data?.length) return { ok: false, error: 'Das ließ sich nicht herausnehmen' };
  return { ok: true, meldung: 'Entfernt' };
}));

/*
 * „Neue Playlist" bzw. „Neues Highlight" im Zuordnen-Blatt: anlegen und das
 * Stück gleich hineinlegen. Angelegt wird über handleProfilListe — derselbe
 * Weg wie das Plus oben rechts, damit Namensliste und Zeile zusammen
 * entstehen. Gegenstück: neueSammlungMit in app/lib/aktionen.ts.
 */
app.post('/api/eigene/sammlung-neu', route(async (req) => {
  const stueck = stueckAus(req.body);
  if (!stueck) return { ok: false, error: 'Bitte einen Beitrag oder eine Story angeben' };
  const name = String(req.body?.name || '').trim();
  if (!name) return { ok: false, error: 'Bitte einen Namen eingeben' };
  if (!(await eigenesStueck(req, stueck))) return { ok: false, error: 'Einordnen kannst du nur Eigenes' };
  const art = stueck.postId ? 'playlist' : 'highlight';

  const angelegt = await syncHandlers.handleProfilListe(req.db, req.nutzerId, art === 'playlist' ? 'playlists' : 'highlights', name);
  // „gibt es schon" in der Namensliste heilt sich unten, wenn die Zeile fehlt.
  if (angelegt && angelegt.ok === false && !/gibt es schon/.test(angelegt.fehler || '')) {
    return { ok: false, error: angelegt.fehler };
  }

  const { data: sammlung, error } = await req.db
    .from('sammlungen')
    .select('id, name')
    .eq('user_id', req.nutzerId)
    .eq('art', art)
    .eq('name', name)
    .maybeSingle();
  if (error) throw error;
  if (!sammlung) return { ok: false, error: 'Das ließ sich nicht anlegen' };

  const { error: rein } = await req.db.from('sammlung_inhalte').insert({
    sammlung_id: sammlung.id,
    post_id: stueck.postId || null,
    story_id: stueck.storyId || null,
  });
  if (rein && rein.code !== '23505') throw rein;
  return { ok: true, sammlung: { id: sammlung.id, name: sammlung.name, enthalten: true }, meldung: `„${name}" angelegt und hinzugefügt` };
}));

app.get('/api/gespeichert', route(async (req) => {
  const { data, error } = await req.db
    .from('saves')
    .select('post_id, created_at')
    .eq('user_id', req.nutzerId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const ids = new Set((data || []).map((z) => z.post_id));
  if (ids.size === 0) return [];

  const alle = await beitraegeMit(req, [...ids]);
  return alle
    .filter((b) => ids.has(b.id))
    .map((b) => ({ art: b.kind === 'post' ? 'post' : b.kind === 'clip' ? 'clip' : 'video', eintrag: b }));
}));

/*
 * Die gelikten Beitraege — die Liste in den Einstellungen unter „Videos".
 *
 * Henrik am 18.09.2026: „Likes ... werden nicht synchronisiert (unter
 * Videos/Profil kann ich sie nicht sehen)." Synchronisiert waren sie;
 * `post_likes` wurde nur gelesen, um das Herz im Feed rot zu faerben.
 *
 * KEIN fuenfter Profilreiter: der Prototyp zeigt dort genau vier. Deshalb
 * auch nur Text und kein Raster — der Einstellungsbereich kennt Zeilen.
 *
 * Wie bei /api/gespeichert absichtlich ohne `?user=`. Gleiche Regel in
 * app/lib/aktionen.ts (gelikteVon), gleiche Ersatztexte.
 */
app.get('/api/gelikt', route(async (req) => {
  const { data, error } = await req.db
    .from('post_likes')
    .select('post_id, created_at, posts!post_id(id, kind, title, description)')
    .eq('user_id', req.nutzerId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const ART = { post: 'Foto', reel: 'Video (Hochformat)', clip: 'Video' };
  return (data || [])
    .filter((z) => z.posts)
    .map((z) => {
      const b = z.posts;
      const text = (b.title || b.description || '').trim();
      return { id: b.id, kind: b.kind, titel: text || ART[b.kind] || 'Beitrag', wann: z.created_at };
    });
}));

/*
 * Die eigenen Kommentare — die Liste in den Einstellungen unter „Videos".
 *
 * Die vierte Gattung aus Henriks Meldung vom 18.09.2026 („Likes, Kommentare,
 * Reposts, Gespeicherte ... unter Videos/Profil kann ich sie nicht sehen").
 * Die anderen drei haben an dem Tag ihren Ort bekommen, diese hier erst am
 * 21.09.2026 — es gab für sie nirgends eine Ansicht.
 *
 * Der Zeilentext kommt aus gemeinsam/kommentar.js, damit die App daneben
 * nicht ihre eigene Fassung baut. Wie /api/gelikt absichtlich ohne `?user=`:
 * fremde Kommentarlisten gehen niemanden etwas an.
 */
app.get('/api/kommentiert', route(async (req) => {
  const { data, error } = await req.db
    .from('comments')
    .select('id, text, created_at, post_id, posts!post_id(id, kind, title, description)')
    .eq('user_id', req.nutzerId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  // E16-6 (Gegenprüfung R3-6): ohne lesbaren Beitrag bleibt der eigene Kommentar stehen.
  return (data || [])
    .map((z) => {
      const k = {
        id: z.id,
        beitragId: z.posts?.id || '',
        kind: z.posts?.kind,
        text: (z.text || '').trim(),
        beitrag: z.posts ? Kommentar.beitragsName(z.posts) : Kommentar.NICHT_SICHTBAR,
        wann: z.created_at,
      };
      // Fertig gerechnet, damit der Browser die Regel nicht nachbaut.
      return { ...k, zeile: Kommentar.zeile(k) };
    });
}));

/*
 * „Mein Verlauf" — Like, Kommentar, Teilen, Repost und Speichern in
 * zeitlicher Folge (Henrik, Feedback 21.09.2026, Kasten 10.1).
 *
 * Abfragen und Zusammenführung stehen in gemeinsam/verlauf.js; die App stellt
 * mit ihrem eigenen Client wörtlich dieselben. Die Zeile wird hier fertig
 * mitgeliefert, die UHRZEIT nicht: der Server läuft auf Render in UTC, der
 * Browser rechnet sie mit Verlauf.zeit() in der Zeitzone des Nutzers — wie
 * die App auf dem Gerät.
 *
 * Wie /api/gelikt absichtlich ohne `?user=`.
 */
app.get('/api/verlauf', route(async (req) => {
  const liste = await Verlauf.laden(req.db, req.nutzerId);
  return liste.map((e) => ({ ...e, zeile: Verlauf.zeile(e) }));
}));

app.get('/api/reposts', route(async (req) => {
  const wessen = req.query.user ? String(req.query.user) : req.nutzerId;
  const { data, error } = await req.db.from('reposts').select('post_id').eq('user_id', wessen);
  if (error) throw error;

  const ids = new Set((data || []).map((r) => r.post_id));
  if (ids.size === 0) return [];
  const alle = await beitraegeMit(req, [...ids]);
  return alle
    .filter((b) => ids.has(b.id))
    .map((b) => ({ art: b.kind === 'post' ? 'post' : b.kind === 'clip' ? 'clip' : 'video', eintrag: b }));
}));

/*
 * Der Reiter "Markiert" im Profil.
 *
 * Er war bei jedem Menschen leer — nicht, weil niemand markiert war, sondern
 * weil es Markierungen gar nicht gab. Seit dem 03.09.2026 gibt es
 * `post_tags`; markiert wird ueber die @-Namen in der Beschreibung.
 */
app.get('/api/markierungen', route(async (req) => {
  // Wie bei den Reposts: ohne `?user=` die eigenen Markierungen.
  const wessen = req.query.user ? String(req.query.user) : req.nutzerId;
  const { data, error } = await req.db
    .from('post_tags')
    .select('post_id, created_at')
    .eq('user_id', wessen)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const ids = new Set((data || []).map((z) => z.post_id));
  if (ids.size === 0) return [];

  const alle = await beitraegeMit(req, [...ids]);
  return alle
    .filter((b) => ids.has(b.id))
    .map((b) => ({ art: b.kind === 'post' ? 'post' : b.kind === 'clip' ? 'clip' : 'video', eintrag: b }));
}));

// ============================================================================
// Kommentare
// ============================================================================

app.post('/api/kommentare/:id/loeschen', route(async (req) =>
  antwort(await syncHandlers.handleDeleteComment(req.db, req.nutzerId, req.params.id))
));

app.get('/api/comments/:targetId', route(async (req) =>
  supabaseApi.ladeKommentare(req.db, req.nutzerId, req.params.targetId)
));

// Nachtrag 4.3: Mitteilung zu einem Kommentar → unter welchem Beitrag er steht.
app.get('/api/kommentar/:id/ort', route(async (req) => {
  const ort = await supabaseApi.kommentarOrt(req.db, req.params.id);
  return ort ? { ok: true, ...ort } : { ok: false, error: 'Diesen Kommentar gibt es nicht mehr' };
}));

app.post('/api/comments/:targetId', route(async (req) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return { ok: false, error: 'Text erforderlich' };

  // Nachtrag 4.3b: Antwort auf einen Kommentar (Wurzel + angesprochener Kommentar).
  const bezug = req.body?.antwortAuf
    ? { antwortAuf: String(req.body.antwortAuf), antwortAn: req.body?.antwortAn ? String(req.body.antwortAn) : null }
    : null;
  const e = await syncHandlers.handleCreateComment(req.db, req.nutzerId, req.params.targetId, text, bezug);
  if (!e || e.ok === false) return antwort(e);

  return {
    id: e.kommentar.id,
    userId: 'me',
    text,
    time: supabaseApi.chatZeit(e.kommentar.created_at),
    likes: 0,
    liked: false,
    antwortAuf: e.kommentar.reply_to || null,
    antwortAn: e.kommentar.antwort_an || null,
    ohneFaden: Boolean(e.ohneFaden),
  };
}));

app.post('/api/comments/:targetId/:commentId/like', route(async (req) => {
  const e = await syncHandlers.handleLikeComment(req.db, req.nutzerId, req.params.commentId);
  if (!e || e.ok === false) return antwort(e);

  const alle = await supabaseApi.ladeKommentare(req.db, req.nutzerId, req.params.targetId);
  return alle.find((k) => k.id === req.params.commentId) || { ok: true };
}));

// ============================================================================
// Storys
// ============================================================================

/*
 * Eine eigene Story anlegen.
 *
 * Diese Route fehlte bis zum 09.09.2026 vollstaendig. `handleCreateStory`
 * stand seit Langem in sync-handlers.js, aber niemand rief ihn auf: die
 * Website legte die Aufnahme in den `localStorage` und meldete „Deine Story
 * ist online". Sie war es nie — kein anderes Geraet und kein anderes Konto
 * hat je eine Story von der Website gesehen.
 *
 * Aufgefallen beim Umbau der Story-Trennung (Henrik, 07.09.2026): die Frage
 * „auch unter Videos?" ist sinnlos, solange die Story nirgends ankommt.
 *
 * Zurueck geht die frisch geladene Leiste, damit die Oberflaeche nicht raten
 * muss, wie ihre eigene Kachel jetzt aussieht.
 */
app.post('/api/stories', route(async (req) => {
  // Kasten 11.5/11.6: Ziel (inMessenger/inVideos), Bearbeitung (overlays)
  // und markierte Personen — dieselbe Regel wie storyAnlegen() der App.
  const e = await syncHandlers.handleCreateStoryBearbeitet(req.db, req.nutzerId, {
    mediaUrl: req.body?.mediaUrl || null,
    mediaTyp: req.body?.mediaTyp || 'image',
    text: req.body?.text || '',
    inVideos: Boolean(req.body?.inVideos),
    inMessenger: req.body?.inMessenger === undefined ? undefined : Boolean(req.body.inMessenger),
    overlays: req.body?.overlays || null,
    markiert: Array.isArray(req.body?.markiert) ? req.body.markiert : [],
  });
  if (!e || e.ok === false) return antwort(e);

  const listen = await supabaseApi.ladeStorys(req.db, req.nutzerId);
  return {
    ok: true,
    id: e.story?.id,
    nichtMarkiert: e.nichtMarkiert || [],
    stories: listen.messenger,
    storiesVideos: listen.videos,
    storiesVideosAlle: listen.videosAlle,
  };
}));

/*
 * Wen darf ich in einer Story markieren? (Kasten 11.6)
 *
 * Die Liste kommt aus der Datenbank (story_markierbar), weil dort die
 * Einstellung „Wer darf mich markieren" der ANDEREN Person steht. Dieselbe
 * Funktion ruft die App (storyMarkierbar in app/lib/aktionen.ts).
 */
app.get('/api/story-markierbar', route(async (req) => {
  const suche = String(req.query?.suche || '').trim().slice(0, 60);
  const { data, error } = await req.db.rpc('story_markierbar', { suche: suche || null });
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  return { ok: true, personen: data || [] };
}));

// ============================================================================
// @-Markierungen (Kasten 25)
// ============================================================================
//
// Markiert wird von der Datenbank selbst (Auslöser markierung_text, Schema
// XX). Hier nur, was der Browser dafür braucht — dieselben Funktionen ruft die
// App direkt (app/lib/aktionen.ts).

const UUID = /^[0-9a-f-]{36}$/i;

/** Vorschläge beim Tippen von @ (markierung_vorschlaege). */
app.get('/api/markierung/vorschlaege', route(async (req) => {
  const suche = String(req.query?.q || '').trim().slice(0, 30);
  const chat = UUID.test(String(req.query?.chat || '')) ? String(req.query.chat) : null;
  const kanal = UUID.test(String(req.query?.kanal || '')) ? String(req.query.kanal) : null;
  const { data, error } = await req.db.rpc('markierung_vorschlaege', {
    p_suche: suche || null, p_chat: chat, p_kanal: kanal,
  });
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  return { ok: true, personen: data || [] };
}));

/** Zu @-Namen die Profile — nur, was es gibt, wird zum Link. */
app.get('/api/markierung/profile', route(async (req) => {
  const namen = [...new Set(String(req.query?.h || '').split(',')
    .map((h) => h.trim().replace(/^@+/, '').toLowerCase())
    .filter((h) => /^[a-z0-9._]{3,24}$/.test(h)))].slice(0, 100);
  if (!namen.length) return { ok: true, profile: [] };
  const { data, error } = await req.db
    .from('profiles')
    .select('id, handle, name')
    .in('handle', namen.map((h) => '@' + h));
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  return { ok: true, profile: data || [] };
}));

/**
 * Verschlüsselter Zweierchat (25.6): Der Browser meldet, wen er meint — der
 * Server sieht den Text so wenig wie die Datenbank.
 */
app.post('/api/markierungen/melden', route(async (req) => {
  const nachricht = String(req.body?.nachricht || '');
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(String).filter((k) => UUID.test(k)).slice(0, 20);
  if (!UUID.test(nachricht)) return { ok: false, error: 'Keine Nachricht' };
  const { data, error } = await req.db.rpc('markierungen_melden', { p_nachricht: nachricht, p_ids: ids });
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  return { ok: true, anzahl: Number(data || 0) };
}));

/** Chats mit ungelesener Erwähnung — das „@" in der Chatliste. */
app.get('/api/markierung/chats', route(async (req) => {
  const { data, error } = await req.db.rpc('meine_chat_erwaehnungen');
  if (error) return { ok: false, chats: [] };
  return { ok: true, chats: (data || []).map((z) => z.chat_id) };
}));

/*
 * Story loeschen.
 *
 * Vorher strich die Website die eigene Story nur aus dem Browserspeicher —
 * in der Datenbank blieb sie stehen und war beim naechsten Laden wieder da.
 * Seit die Website ihre Storys wirklich anlegt (siehe oben), muss sie sie
 * auch wirklich loeschen koennen.
 *
 * Geprueft wird ueber die geloeschte Zeile: unter RLS meldet ein
 * abgelehntes DELETE keinen Fehler, es trifft nur nichts.
 */
app.post('/api/stories/:id/loeschen', route(async (req) => {
  const { data, error } = await req.db
    .from('stories')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.nutzerId)
    .select('id');
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  if (!data || data.length === 0) return { ok: false, error: 'Das ist nicht deine Story' };

  const listen = await supabaseApi.ladeStorys(req.db, req.nutzerId);
  return { ok: true, stories: listen.messenger, storiesVideos: listen.videos, storiesVideosAlle: listen.videosAlle };
}));

/*
 * Wer hat meine Story gesehen?
 *
 * Vorher erfand die Oberflaeche die Liste: sie nahm die ersten n Kontakte,
 * n aus der Aufnahmezeit gerechnet. Die Zahl stimmte nie und die Namen
 * schon gar nicht. Die Wahrheit steht in public.story_views (Schema 2);
 * lesen darf sie laut RLS nur, wem die Story gehoert.
 */
app.get('/api/stories/:id/ansichten', route(async (req) => {
  const { data: eigene } = await req.db
    .from('stories')
    .select('id')
    .eq('id', req.params.id)
    .eq('user_id', req.nutzerId)
    .maybeSingle();
  if (!eigene) return { ok: false, error: 'Das ist nicht deine Story' };

  const profil = 'profiles!user_id(id, name, handle, initials, color)';
  const [ansichten, likes] = await Promise.all([
    req.db.from('story_views').select(`user_id, viewed_at, ${profil}`).eq('story_id', req.params.id).order('viewed_at', { ascending: false }),
    req.db.from('story_likes').select(`user_id, ${profil}`).eq('story_id', req.params.id),
  ]);
  const error = ansichten.error || likes.error;
  if (error) return { ok: false, error: syncHandlers.fuerMenschen(error) };
  const nach = new Map([...ansichten.data, ...likes.data].map((z) => [z.user_id, z.profiles || {}]));
  return {
    ok: true,
    seher: StoryRegeln.ansichtenListe(ansichten.data, likes.data, req.nutzerId).map((v) => ({
      ...v,
      initials: nach.get(v.id)?.initials || '',
      color: nach.get(v.id)?.color || '',
    })),
  };
}));

/** Eigener Like-Stand einer Story, die in keiner Leiste steht (aus einer Chat-Karte geöffnet). */
app.get('/api/stories/:id/geliked', route(async (req) => {
  const { data, error } = await req.db.from('story_likes').select('story_id')
    .eq('story_id', req.params.id).eq('user_id', req.nutzerId).maybeSingle();
  if (error) throw error;
  return { ok: true, geliked: !!data };
}));

app.post('/api/stories/:id/like', route(async (req) => {
  const an = typeof req.body?.an === 'boolean' ? req.body.an : undefined;
  const e = await syncHandlers.handleLikeStory(req.db, req.nutzerId, req.params.id, an);
  if (!e || e.ok === false) return antwort(e);
  // `liked` liest ein Browser mit älterem Stand.
  return { ok: true, geliked: e.geliked, liked: e.geliked };
}));

/*
 * In welchen Chat eine Antwort auf diese Story geht — damit der Browser sie
 * vorher fuer dessen Geraete verschliessen kann (AR-05, handleStoryChat).
 */
app.post('/api/stories/:id/chat', route(async (req) =>
  antwort(await syncHandlers.handleStoryChat(req.db, req.nutzerId, req.params.id))
));

app.post('/api/stories/:id/seen', route(async (req) =>
  antwort(await syncHandlers.handleViewStory(req.db, req.nutzerId, req.params.id))
));

app.post('/api/stories/:id/reply', route(async (req) => {
  /*
   * Zwei Formen wie bei POST /api/messages: verschlossen (krypto, chiffre,
   * kuverts, dazu der Chat, fuer den verschlossen wurde) oder offen (text).
   * Verschlossen kommt hier kein Text an — dieser Server soll ihn nicht sehen.
   */
  const krypto = Number(req.body?.krypto || 0);
  const text = String(req.body?.text || '').trim();
  if (!krypto && !text) return { ok: false, error: 'Bitte etwas schreiben' };
  if (krypto && !req.body?.chiffre) return { ok: false, error: 'Chiffre erforderlich' };

  const e = await syncHandlers.handleStoryReply(req.db, req.nutzerId, req.params.id, text, {
    chatId: req.body?.chatId || null,
    krypto,
    chiffre: req.body?.chiffre || null,
    nachrichtId: req.body?.nachrichtId || null, gesendetAm: req.body?.gesendetAm || null,
    kryptoNonce: req.body?.kryptoNonce || null,
    absenderSchluessel: req.body?.absenderSchluessel || null,
    kuverts: req.body?.kuverts || [],
  });
  if (!e || e.ok === false) return antwort(e);

  return {
    ok: true,
    chatId: e.chatId,
    message: {
      id: e.nachricht.id,
      from: 'me',
      text,
      time: supabaseApi.chatZeit(e.nachricht.created_at),
    },
  };
}));

// ============================================================================
// Communitys
// ============================================================================

app.get('/api/communities', route(async (req) => {
  const alle = await supabaseApi.ladeCommunities(req.db, req.nutzerId);
  const filter = req.query.filter || 'joined';
  return alle.filter((c) => (filter === 'discover' ? !c.joined : c.joined));
}));

app.get('/api/communities/:id', route(async (req, res) => {
  // Genau diese eine — auch jenseits der ersten 100 (Kasten 28/15.5).
  const [community] = (await supabaseApi.ladeCommunities(req.db, req.nutzerId, { id: req.params.id })) || [];
  if (!community) return res.status(404).json({ error: 'Nicht gefunden' });
  res.json(community);
}));

/*
 * Kasten 28/15.5 (Henrik 28.09.2026): „…so dass ich wirklich alle suchen
 * kann." Communitys und Personen aus der ganzen Datenbank, nicht nur aus
 * den geladenen 100 bzw. 500. Kein /api/communities/suche — das finge die
 * Route /api/communities/:id ab.
 */
app.get('/api/community-suche', route(async (req) => {
  const eingabe = String(req.query.q || '');
  const [communities, personen] = await Promise.all([
    supabaseApi.ladeCommunities(req.db, req.nutzerId, { suche: eingabe }),
    syncHandlers.handlePersonenSuchen(req.db, req.nutzerId, eingabe),
  ]);
  return {
    communities: Beitritt.suchmuster(eingabe) ? communities || [] : [],
    personen: personen && personen.ok ? personen.personen : [],
  };
}));

/*
 * Kasten 28/9: Mitglieder einer Community, für den Ersteller mit den offenen
 * Beitrittsanfragen. Wer was sieht, entscheidet die Regel „Mitglieder lesen"
 * (Schema 97) — bei privaten sieht nur der Ersteller die Liste.
 */
app.get('/api/communities/:id/mitglieder', route(async (req) =>
  antwort(await syncHandlers.handleMitglieder(req.db, req.nutzerId, req.params.id))
));

/** Kasten 28/15.2: der Ersteller nimmt eine Anfrage an oder lehnt sie ab. */
app.post('/api/communities/:id/anfragen/:userId', route(async (req) =>
  antwort(
    await syncHandlers.handleBeitrittsanfrageEntscheiden(
      req.db, req.nutzerId, req.params.id, req.params.userId, req.body?.annehmen === true
    )
  )
));

/*
 * Kasten 28/15.4 (Schema 98): Befreunden unter Communitys. `vorher` ist der
 * Zustand, den der Knopf zeigte — daraus folgt anfragen, zurückziehen oder
 * annehmen (Freundschaft.schritt). Zurück kommt der Zustand danach.
 */
app.get('/api/freunde', route(async (req) => ({
  freunde: await syncHandlers.freundschaftenLaden(req.db, req.nutzerId),
})));

app.post('/api/freunde/:id', route(async (req) =>
  antwort(
    await syncHandlers.handleFreundschaftSchritt(
      req.db, req.nutzerId, req.params.id, String(req.body?.vorher || 'keine')
    )
  )
));

app.post('/api/freunde/:id/ablehnen', route(async (req) =>
  antwort(await syncHandlers.handleFreundschaftAblehnen(req.db, req.nutzerId, req.params.id))
));

app.post('/api/communities', route(async (req) => {
  /*
   * Kasten 28/16 (Feedback 28.09.): Community nach Figma „CP + Kanal
   * erstellen" — Name*, Bild*, Biografie, Link, Unterthemen, privat,
   * Einladungscode. Prüfregel aus gemeinsam/erstellen.js, dieselbe wie in
   * der App (ErstellenScreen). Das Bild ist Pflicht auf der Seite (Stern im
   * Prototyp), nicht hier: Prüfläufe legen ihre Prüfcommunity ohne Bild an
   * (_teilen.js, k28-anhaenge.js), und ein fehlendes Bild betrifft niemanden.
   */
  const k = req.body || {};
  const bildUrl = k.bild ? String(k.bild) : null;
  // Vollständiger Vertrag (eigener Host + avatars/), derselbe wie die App und
  // communities_bild_url_check in Schema 99 — nicht nur das Pfadende.
  if (bildUrl && !Erstellen.bildAdresseGueltig(bildUrl, supabaseUrl)) {
    return { ok: false, error: Erstellen.FEHLER.bildFremd };
  }
  const geprueft = Erstellen.pruefeCommunity({
    name: k.name,
    bild: true,
    bio: k.bio,
    link: k.link,
    unterthemen: Array.isArray(k.unterthemen) ? k.unterthemen.map(String) : [],
    privat: k.sichtbarkeit === 'private' || k.privat === true,
  });
  if (geprueft.fehler) return { ok: false, error: geprueft.fehler };
  const w = geprueft.werte;

  const { count } = await req.db
    .from('communities')
    .select('*', { count: 'exact', head: true })
    .ilike('name', w.name);
  if (count > 0) return { ok: false, error: 'Diese Community gibt es schon' };

  const e = await syncHandlers.handleCreateCommunity(req.db, req.nutzerId, w.name, w.bio, w.privat, {
    bio: w.bio,
    link: w.link,
    bildUrl,
  });
  if (!e || e.ok === false) return antwort(e);

  // Eine Community ohne Kanal hat keine Seite, auf der etwas stehen könnte.
  // Danach die Unterthemen aus der Erstellen-Seite, dann die Einladung.
  // Was davon scheitert, lässt die Community stehen und steht im Hinweis.
  const fehlt = [];
  for (const name of ['Allgemein', ...w.unterthemen]) {
    const kanal = await syncHandlers.handleCreateChannel(req.db, req.nutzerId, e.community.id, name);
    if (!kanal || kanal.ok === false) fehlt.push(name);
  }
  let ohneEinladung = false;
  if (k.code) {
    const ein = await syncHandlers.handleEinladungSpeichern(req.db, req.nutzerId, String(k.code), e.community.id);
    ohneEinladung = !ein || ein.ok === false;
  }
  const hinweis = [
    e.ohneBild ? Erstellen.FEHLT_SCHEMA : '',
    fehlt.length ? `Nicht angelegt: ${fehlt.join(', ')}` : '',
    ohneEinladung ? 'Der Einladungslink gilt noch nicht' : '',
  ].filter(Boolean).join(' · ');

  // Paket 3: ladeCommunities kennt auf main keine Auswahl nach id (kam erst
  // mit Kasten 28/14) — darum wie bisher alle laden und die neue heraussuchen.
  const alle = (await supabaseApi.ladeCommunities(req.db, req.nutzerId)) || [];
  return { ok: true, community: alle.find((c) => c.id === e.community.id), hinweis: hinweis || null };
}));

app.post('/api/communities/:id/join', route(async (req, res) => {
  const [community] = (await supabaseApi.ladeCommunities(req.db, req.nutzerId, { id: req.params.id })) || [];
  if (!community) return res.status(404).json({ error: 'Nicht gefunden' });

  /*
   * Aus der eigenen Community kann man nicht austreten. Die Oberfläche zeigt
   * dort keinen Knopf — der Server sagt trotzdem nein, denn eine Regel, die
   * nur im Markup steht, ist keine.
   */
  if (community.eigen) {
    return res.status(409).json({ error: 'Die eigene Community lässt sich nicht verlassen' });
  }

  /*
   * Kasten 28/15.1: bei einer privaten Community wird aus Beitreten eine
   * Anfrage (bzw. aus „Angefragt" das Zurückziehen). Mitglied macht erst der
   * Ersteller (beitrittsanfrage_annehmen). `meldung` sagt, was wirklich
   * passiert ist; `fehler`, warum nicht. Gleiche Regel in der App
   * (ProfilContext.kanalBeitreten).
   */
  const vorher = Beitritt.zustand(community);
  const e =
    vorher === 'anfragen' || vorher === 'angefragt'
      ? await syncHandlers.handleBeitrittAnfrage(req.db, req.nutzerId, req.params.id, vorher === 'anfragen')
      : await syncHandlers.handleJoinCommunity(req.db, req.nutzerId, req.params.id);
  const [frisch] = (await supabaseApi.ladeCommunities(req.db, req.nutzerId, { id: req.params.id })) || [];
  const fehler = !e ? 'Nicht angemeldet' : e.ok === false ? e.fehler : null;
  res.json({ ...(frisch || community), fehler, meldung: fehler || Beitritt.meldung(vorher, community.name) });
}));

/*
 * Eine Community stummschalten. Der Schalter „Benachrichtigungen" im
 * Community-Blatt legte bis zum 02.09.2026 nur eine CSS-Klasse um.
 */
app.post('/api/communities/:id/ptt-benachrichtigung', route(async (req) =>
  antwort(await syncHandlers.handlePttBenachrichtigung(req.db, req.nutzerId, req.params.id, req.body?.an))
));

app.post('/api/communities/:id/stumm', route(async (req) =>
  antwort(await syncHandlers.handleCommunityStumm(req.db, req.nutzerId, req.params.id, req.body?.an))
));

app.post('/api/communities/:id/channels', route(async (req) => {
  // Kasten 28/10.2: Unterthema nach Figma „CC + Unterthema erstellen" —
  // Name*, Biografie, Link, privat, Einladungscode.
  const k = req.body || {};
  const geprueft = Erstellen.pruefeUnterthema({ name: k.name, bio: k.bio, link: k.link, privat: k.privat === true });
  if (geprueft.fehler) return { ok: false, error: geprueft.fehler };
  const w = geprueft.werte;
  const e = await syncHandlers.handleCreateChannel(req.db, req.nutzerId, req.params.id, w.name, w);
  if (!e || e.ok === false) return antwort(e);
  let hinweis = null;
  if (k.code) {
    const ein = await syncHandlers.handleEinladungSpeichern(req.db, req.nutzerId, String(k.code), req.params.id, e.kanal.id);
    if (!ein || ein.ok === false) hinweis = 'Der Einladungslink gilt noch nicht';
  }
  return { ok: true, id: e.kanal.id, name: e.kanal.name, hinweis };
}));

/*
 * Kästen 28/10.2 und 16: eine Einladung (Link ?einladung=… oder QR-Code)
 * annehmen. Mitglied macht die Datenbank (einladung_annehmen, Schema 99).
 */
app.get('/api/einladung/:code', route(async (req) => {
  const code = Erstellen.codeAus(String(req.params.code || ''));
  if (!code) return { ok: false, error: 'Diese Einladung gibt es nicht mehr' };
  return antwort(await syncHandlers.handleEinladungAnsehen(req.db, req.nutzerId, code));
}));

app.post('/api/einladung/:code', route(async (req) => {
  const code = Erstellen.codeAus(String(req.params.code || ''));
  if (!code) return { ok: false, error: 'Diese Einladung gibt es nicht mehr' };
  return antwort(await syncHandlers.handleEinladungAnnehmen(req.db, req.nutzerId, code, req.body?.konto));
}));

/*
 * Der QR-Code auf der Erstellen-Seite. Der Code entsteht im Browser
 * (gemeinsam/erstellen.js, neuerCode); hier wird nur gezeichnet — mit
 * demselben Paket wie /api/qr.svg und die App (QrCode.tsx).
 */
app.get('/api/einladung-qr.svg', route(async (req, res) => {
  const code = String(req.query.code || '');
  if (!Erstellen.istCode(code)) return { ok: false, error: 'Der Einladungscode ist ungültig' };
  const basis = `${req.protocol}://${req.get('host')}`;
  const svg = await QRCode.toString(Erstellen.link(code, basis), {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 220,
    color: { dark: '#000000', light: '#ffffff' },
  });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(svg);
}));

app.get('/api/communities/:id/channels/:chId', route(async (req, res) => {
  const alle = await supabaseApi.ladeCommunities(req.db, req.nutzerId);
  const community = alle.find((c) => c.id === req.params.id);
  const kanal = community?.channels.find((k) => k.id === req.params.chId || k.slug === req.params.chId);
  if (!community || !kanal) return res.status(404).json({ error: 'Nicht gefunden' });

  res.json({
    community: community.name,
    channel: kanal.name,
    topics: kanal.topics,
    messages: await supabaseApi.ladeKanalNachrichten(req.db, req.nutzerId, kanal.id),
  });
}));

/*
 * Kasten 27: der Stand eines Unterthemas, wie /api/messages/:chatId/stand.
 * Nur mit der Kennung des Kanals — ein Kurzname liefe ueber die schwere
 * Community-Abfrage, und der Browser kennt die Kennung ohnehin.
 */
app.get('/api/communities/:id/channels/:chId/stand', route(async (req) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.chId)) return { ok: true, stand: null };
  return { ok: true, stand: await supabaseApi.ladeChatStand(req.db, req.params.chId, true) };
}));

app.post('/api/communities/:id/channels/:chId/nachricht', route(async (req) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return { ok: false, error: 'Text erforderlich' };
  // Kasten 4.2: die Nachricht, auf die geantwortet wird (Schema XX).
  const antwortAuf = /^[0-9a-f-]{36}$/i.test(String(req.body?.antwortAuf || '')) ? req.body.antwortAuf : null;
  const e = await syncHandlers.handleSendChannelMessage(
    req.db, req.nutzerId, req.params.chId, text, {}, antwortAuf
  );
  if (!e || e.ok === false) return antwort(e);
  return {
    ok: true,
    ohneBezug: Boolean(e.ohneBezug),
    message: {
      id: e.nachricht.id,
      from: 'me',
      text,
      time: supabaseApi.chatZeit(e.nachricht.created_at),
    },
  };
}));

/**
 * Ein Anhang im Unterthema — Handbuch-Abgleich 01.09.2026, letzter Punkt
 * („Sticker innerhalb von Community-Kanaelen"; im Privatchat gibt es sie).
 *
 * Dieselbe Uebersetzung wie im Chat (anhangDeuten), nur die Ablage ist eine
 * andere. Die Spalten dafuer stehen seit SUPABASE_SCHEMA_25_kanal_anhang.sql.
 *
 * „Standort anfragen" fehlt hier mit Absicht: die Anfrage richtet sich an
 * eine bestimmte Person, und ein Kanal hat kein Gegenueber. Im Handbuch
 * steht sie ausdruecklich unter „im Privatchat".
 */
app.post('/api/communities/:id/channels/:chId/anhang', route(async (req) => {
  const gedeutet = await anhangDeuten(req, req.body?.art);
  if (gedeutet.error) return { ok: false, error: gedeutet.error };
  const { text, medien } = gedeutet;

  // Kasten 4.3a: die Antwort im Unterthema gilt auch für den Anhang (Schema 91).
  const e = await syncHandlers.handleSendChannelMessage(
    req.db, req.nutzerId, req.params.chId, text, medien, req.body?.antwortAuf || null
  );
  if (!e || e.ok === false) return antwort(e);

  /*
   * Die fertige Karte zurueckgeben, nicht nur den Satz: die Seite zeichnet
   * sofort neu, ohne den Kanal noch einmal zu holen. Ohne diesen Schritt
   * stuende bis zum naechsten Laden „Standort: Zugspitze" statt der Karte.
   */
  const frisch = await supabaseApi.ladeKanalNachrichten(req.db, req.nutzerId, req.params.chId);
  const angelegt = (frisch || []).find((m) => m.id === e.nachricht.id);

  return {
    ok: true,
    ohneBezug: Boolean(e.ohneBezug),
    message: angelegt || {
      id: e.nachricht.id,
      from: 'me',
      text,
      media: medien.typ,
      time: supabaseApi.chatZeit(e.nachricht.created_at),
    },
  };
}));

// ============================================================================
// Mitteilungen
// ============================================================================

/**
 * Woran ein Herz hängen kann. Seit Schema 49 gibt es auch Herzen an
 * Kommentaren — ohne diese Liste hieße es dort "gefällt dein Beitrag".
 */
const GEGENSTAND = { video: 'Video', comment: 'Kommentar', post: 'Beitrag' };

/**
 * Der Satz entsteht erst hier, gespeichert ist nur, was passiert ist. Sonst
 * müsste bei jeder Textänderung der ganze Bestand mitwandern.
 */
function mitteilungText(m, namen, communityNamen, kanalCommunity = new Map()) {
  const name = namen.get(m.userId) || 'Jemand';
  const community = communityNamen.get(m.ziel?.id) || 'einer Community';
  return {
    // Kasten 2.7: ohne Messenger-Kontakt kommt das Story-Like hier an.
    like: m.ziel?.art === 'story' ? `${name} gefällt deine Story.` : `${name} gefällt dein ${GEGENSTAND[m.ziel?.art] || 'Beitrag'}.`,
    follow: `${name} folgt dir jetzt.`,
    profil_beitrag: `${name} hat ${m.ziel?.art === 'post' ? 'einen neuen Beitrag' : 'ein neues Video'} veröffentlicht.`,
    // Nachtrag 4.3d (Schema 92): Ziel 'comment' = Antwort auf einen Kommentar.
    comment: m.ziel?.art === 'comment' ? Kommentar.mitteilungAntwort(name) : `${name} hat deinen Beitrag kommentiert.`,
    repost: `${name} hat dein Video repostet.`,
    // Kasten 11.6: Markierung in einer Story — derselbe Satz wie in der App.
    mention: m.ziel?.art === 'story'
      ? `${name} hat dich in einer Story markiert.`
      // Kasten 25: @ im Community-Chat und im Unterthema — Satz wie in der App.
      : m.ziel?.art === 'chat'
        ? `${name} hat dich in einem Chat erwähnt.`
      : m.ziel?.art === 'community'
        ? `${name} hat dich in „${community}" erwähnt.`
      : m.ziel?.art === 'post'
        ? `${name} hat dich in einem Beitrag markiert.`
        : `${name} hat dich in einem Kommentar erwähnt.`,
    anfrage: `${name} möchte mit dir schreiben.`,
    anfrage_ok: `${name} hat deine Anfrage angenommen.`,
    messenger_anfrage: `${name} möchte mit dir in den Messenger wechseln.`,
    messenger_ok: `${name} ist jetzt in deinem Messenger.`,
    story: `${name} hat auf deine Story geantwortet.`,
    kanal: `${name} hat einen neuen Kanal in „${community}" erstellt.`,
    beitritt: `${name} ist „${community}" beigetreten.`,
    // Kasten 28/15.2 (Schema 97) — derselbe Satz wie in der App (ProfilContext).
    beitritt_anfrage: `${name} möchte „${community}" beitreten.`,
    beitritt_ok: `${name} hat deine Anfrage für „${community}" angenommen.`,
    // Kasten 28/15.4 (Schema 98) — derselbe Satz wie in der App (ProfilContext).
    freund_anfrage: `${name} möchte mit dir befreundet sein.`,
    instant: `${name} hat dir ein Instant gesendet.`,
    freund_ok: `Du und ${name} seid jetzt befreundet.`,
    // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6, Schema 150) — Satz aus gemeinsam/folgen.js.
    folge_anfrage: FolgeRegel.mitteilungText('folge_anfrage', name),
    folge_ok: FolgeRegel.mitteilungText('folge_ok', name),
    nachricht: `Neue Nachrichten in „${community}".`,
    einladung: `${name} hat dich zu „${community}" eingeladen.`,
    // Kasten 8.3 (Schema 90): Ziel ist das Unterthema — Satz wie in der App.
    ptt: `${name} spricht in „${kanalCommunity.get(m.ziel?.id) || 'einer Community'}" – Push to Talk beitreten?`,
    share: `${name} hat etwas mit dir geteilt.`,
    message: `${name} hat dir geschrieben.`,
    system: m.text || 'Es gibt Neuigkeiten.',
  }[m.art] || m.text || '';
}

app.get('/api/mitteilungen-hinweise', route(async (req) => {
  const jetzt = Date.now();
  const seit = Date.parse(String(req.query.seit || ''));
  const abfrage = req.db.from('notifications')
    .select('id, actor_id, art, bereich, target_type, target_id, created_at')
    .eq('user_id', req.nutzerId)
    .in('bereich', ['videos', 'communities'])
    .is('read_at', null)
    .order('created_at', { ascending: false })
    .limit(50);
  if (Number.isFinite(seit)) {
    abfrage.gte('created_at', new Date(Math.min(jetzt, Math.max(jetzt - 3600000, seit))).toISOString());
  }
  const { data, error } = await abfrage;
  if (error) throw error;
  return { eintraege: data || [] };
}));

app.get('/api/mitteilungen/:bereich', route(async (req) => {
  const [eintraege, nutzer, communities] = await Promise.all([
    supabaseApi.ladeBenachrichtigungen(req.db, req.nutzerId, req.params.bereich),
    supabaseApi.ladeNutzer(req.db, req.nutzerId),
    supabaseApi.ladeCommunities(req.db, req.nutzerId),
  ]);

  const namen = new Map(Object.values(nutzer).map((u) => [u.id, u.name]));
  const communityNamen = new Map(communities.map((c) => [c.id, c.name]));
  // Kasten 8.3: Unterthema → Name seiner Community („… spricht in X").
  const kanalCommunity = new Map(communities.flatMap((c) => (c.channels || []).map((k) => [k.id, c.name])));

  const fertig = eintraege.map((m) => ({
    ...m,
    // Kasten RS 3: Rechtsmitteilung (Schema 102) — Ziel ist die Meldung.
    ziel: m.art === 'system' ? { art: 'meldung', id: m.ziel?.id || null } : m.ziel,
    text: m.text || mitteilungText(m, namen, communityNamen, kanalCommunity),
  }));
  return { eintraege: fertig, ungelesen: fertig.filter((m) => !m.gelesen).length };
}));

app.post('/api/mitteilungen/:id/gelesen', route(async (req) => {
  const e = await syncHandlers.handleMarkNotificationRead(req.db, req.nutzerId, req.params.id);
  if (!e || e.ok === false) return antwort(e);

  const { count } = await req.db
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', req.nutzerId)
    .is('read_at', null);
  return { ok: true, ungelesen: count ?? 0 };
}));

app.post('/api/mitteilungen/:bereich/alle-gelesen', route(async (req) =>
  antwort(
    await syncHandlers.handleMarkAllNotificationsRead(req.db, req.nutzerId, req.params.bereich),
    { ungelesen: 0 }
  )
));

// ============================================================================
// Explorer: was hinter einem Hashtag, Standort oder Sound steckt
// ============================================================================

app.get('/api/explorer/:art/:wert', route(async (req) => {
  const { art } = req.params;
  const wert = decodeURIComponent(req.params.wert);
  const beitraege = await supabaseApi.ladeBeitraege(req.db, req.nutzerId, { limit: 500 });

  let passt;
  let kopf;

  if (art === 'hashtag') {
    const tag = wert.startsWith('#') ? wert : `#${wert}`;
    const alle = await supabaseApi.ladeHashtags(req.db);
    passt = (e) => (e.tags || []).includes(tag);
    kopf = { art, titel: tag, anzahl: alle.find((h) => h.tag === tag)?.posts || 0 };
  } else if (art === 'standort') {
    /*
     * Auch nach `ort` suchen, nicht nur nach Kennung und Name: an einem
     * Beitrag steht "Hamburg", der Standort heißt aber "Hamburger Hafen" und
     * trägt "Hamburg" nur im Feld `ort`.
     */
    const standorte = await supabaseApi.ladeStandorte(req.db);
    const platz =
      standorte.find((p) => p.id === wert || p.name === wert) || standorte.find((p) => p.ort === wert);
    if (!platz) return { ok: false, error: 'Diesen Standort gibt es nicht' };
    passt = (e) => e.location === platz.ort;
    kopf = {
      art, id: platz.id, titel: platz.name, anzahl: platz.posts,
      adresse: platz.adresse, koordinaten: platz.koordinaten, x: platz.x, y: platz.y,
      // Fuer die grosse Karte: alle Orte, damit man von dort weiterspringen kann.
      // Adresse fuer die Liste unter der Karte (wie "In deiner Naehe" in der Friend-Map).
      orte: standorte.map((o) => ({ id: o.id, name: o.name, adresse: o.adresse, koordinaten: o.koordinaten })),
    };
  } else if (art === 'sound') {
    /*
     * An einem Beitrag steht "Golden Hour – Lys", der Sound heißt aber nur
     * "Golden Hour" — der Teil hinter dem Gedankenstrich ist der Interpret.
     * "Originalton" ist kein Eintrag und fällt bewusst in die Fehlermeldung:
     * dahinter steckt keine Seite.
     */
    const titelTeil = wert.split(/\s+[–—-]\s+/)[0].trim();
    const sounds = await supabaseApi.ladeSounds(req.db);
    const sound =
      sounds.find((s) => s.id === wert || s.title === wert) || sounds.find((s) => s.title === titelTeil);
    if (!sound) {
      return {
        ok: false,
        error: wert === 'Originalton' ? 'Originalton hat keine eigene Seite' : 'Diesen Sound gibt es nicht',
      };
    }
    passt = (e) => typeof e.music === 'string' && e.music.startsWith(sound.title);
    kopf = {
      art, titel: sound.title, produzent: sound.artist,
      anzahl: sound.uses, dauer: sound.dauer, lyrics: sound.lyrics,
      songwriter: sound.songwriter, cover: sound.cover, audio: sound.audio,
      // Schema 63: wann welche Zeile gesungen wird (gemeinsam/liedtext.js).
      zeiten: sound.lyricsZeiten || null,
      // Schema 67: Wellenform, Länge der Hörprobe, meist verwendete Stellen
      // aus echten Beiträgen (gemeinsam/soundstellen.js) und woher das Cover ist.
      wellenform: sound.wellenform, hoerprobeSek: sound.hoerprobeSek,
      stellen: await supabaseApi.ladeSoundStellen(req.db, sound.id),
      coverQuelle: sound.coverQuelle, coverLink: sound.coverLink,
    };
  } else {
    return { ok: false, error: 'Unbekannter Bereich' };
  }

  return {
    ok: true,
    kopf,
    reels: beitraege.filter((b) => b.kind === 'reel' && passt(b)),
    clips: beitraege.filter((b) => b.kind === 'clip' && passt(b)),
    beitraege: beitraege.filter((b) => b.kind === 'post' && passt(b)),
  };
}));


// ============================================================================
// Was das Handbuch verlangt — nachgetragen am 01.09.2026
//
// Die Gegenstücke in der App stehen in app/lib/useAktionen.ts.
// ============================================================================

// ------------------------------------------------------------- Insights --
//
//  Ein *Insight* ist ein Foto oder Video an ausgewählte Personen — das
//  Snapchat-Äquivalent. Die *Insight Time* zählt die Tage in Folge, an denen
//  sich beide Seiten gegenseitig einen geschickt haben. Nicht zu verwechseln
//  mit den „Insights" im Einstellungsmenü: das ist Statistik zum Profil.

app.get('/api/insights', route(async (req) => ({
  ok: true,
  insights: await supabaseApi.ladeInsights(req.db, req.nutzerId),
  streaks: await supabaseApi.ladeInsightStreaks(req.db, req.nutzerId),
  ziele: await supabaseApi.ladeInsightZiele(req.db, req.nutzerId),
})));

app.post('/api/insights', route(async (req) => {
  const { empfaenger, ...felder } = req.body || {};
  return antwort(await syncHandlers.handleInsightSenden(req.db, req.nutzerId, empfaenger, felder));
}));

app.post('/api/insights/:id/gesehen', route(async (req) =>
  antwort(await syncHandlers.handleInsightGesehen(req.db, req.nutzerId, req.params.id))
));

app.post('/api/insights/:id/speichern', route(async (req) =>
  antwort(
    await syncHandlers.handleInsightSpeichern(
      req.db, req.nutzerId, req.params.id, req.body?.behalten
    )
  )
));

app.post('/api/insights/:id/wiederholen', route(async (req) =>
  antwort(
    await syncHandlers.handleInsightWiederholen(
      req.db, req.nutzerId, req.params.id, req.body?.empfaenger || []
    )
  )
));

app.post('/api/insights/ziele/:userId', route(async (req) =>
  antwort(await syncHandlers.handleInsightZiel(req.db, req.nutzerId, req.params.userId))
));

// ------------------------------------------------ Nachrichten-Werkzeuge --

app.post('/api/messages/:chatId/:messageId/bearbeiten', route(async (req) =>
  antwort(
    await syncHandlers.handleNachrichtBearbeiten(
      req.db, req.nutzerId, req.params.messageId, req.body?.text || '',
      // Kasten 27: bei einer verschluesselten Nachricht die neue Chiffre.
      {
        krypto: req.body?.krypto,
        chiffre: req.body?.chiffre || null,
        nachrichtId: req.body?.nachrichtId || null, gesendetAm: req.body?.gesendetAm || null,
    kryptoNonce: req.body?.kryptoNonce || null,
      }
    )
  )
));

app.post('/api/messages/:chatId/:messageId/zuruecknehmen', route(async (req) =>
  antwort(
    await syncHandlers.handleNachrichtZuruecknehmen(req.db, req.nutzerId, req.params.messageId)
  )
));

app.post('/api/messages/:chatId/:messageId/weiterleiten', route(async (req) =>
  antwort(
    await syncHandlers.handleNachrichtWeiterleiten(
      req.db, req.nutzerId, req.params.messageId, req.body?.chatIds || [],
      // Je Ziel, was der Browser verschlossen hat (AR-05) — siehe Handler.
      Array.isArray(req.body?.ziele) ? req.body.ziele : []
    )
  )
));

app.post('/api/messages/:chatId/:messageId/reaktion', route(async (req) =>
  antwort(
    await syncHandlers.handleNachrichtReaktion(
      req.db, req.nutzerId, req.params.messageId, req.body?.emoji || '👍'
    )
  )
));

// -------------------------------------------------------------- Umfragen --

app.get('/api/umfragen/:art', route(async (req) => ({
  ok: true,
  umfragen: await supabaseApi.ladeUmfragen(
    req.db, req.nutzerId, req.params.art, (req.query.ids || '').split(',').filter(Boolean)
  ),
})));

app.post('/api/umfragen/:art/:traegerId', route(async (req) =>
  antwort(
    await syncHandlers.handleUmfrageAnlegen(
      req.db, req.nutzerId, req.params.art, req.params.traegerId, req.body || {}
    )
  )
));

app.post('/api/umfragen/:pollId/stimme/:optionId', route(async (req) =>
  antwort(
    await syncHandlers.handleUmfrageStimmen(
      req.db, req.nutzerId, req.params.pollId, req.params.optionId
    )
  )
));

// ---------------------------------------------------- Sichtbarkeit (4x) --
//
//  Vier Stufen mit Ausnahmelisten. Vorher standen hier drei, und „Alle bis
//  auf meinen Chef" ließ sich nicht ausdrücken.

app.get('/api/sichtbarkeit', route(async (req) => ({
  ok: true,
  sichtbarkeit: await supabaseApi.ladeSichtbarkeit(req.db, req.nutzerId),
})));

app.post('/api/sichtbarkeit/:bereich', route(async (req) =>
  antwort(
    await syncHandlers.handleSichtbarkeit(
      req.db, req.nutzerId, req.params.bereich, req.body?.stufe
    )
  )
));

/*
 * Der Zusatz „Story auch in Videos teilen". Eigene Route und kein Bereich
 * unter /api/sichtbarkeit/: er ist keine Stufe, sondern ein Ja/Nein, und die
 * Bereichsroute prueft gegen die Liste der zehn Bereiche.
 */
app.post('/api/story-in-videos', route(async (req) =>
  antwort(await syncHandlers.handleStoryInVideos(req.db, req.nutzerId, req.body?.an))
));

app.post('/api/sichtbarkeit/:bereich/ausnahme/:userId', route(async (req) =>
  antwort(
    await syncHandlers.handleSichtbarkeitAusnahme(
      req.db, req.nutzerId, req.params.bereich, req.params.userId, req.body?.liste
    )
  )
));

// ------------------------------------------------------- Altersschutz --

app.post('/api/alter', route(async (req) =>
  antwort(
    await syncHandlers.handleAltersangabe(
      req.db, req.nutzerId, req.body?.geburtsdatum, req.body?.guardian
    )
  )
));

// --------------------------------------------------------- Wortfilter --

app.post('/api/wortfilter', route(async (req) =>
  antwort(await syncHandlers.handleWortfilter(req.db, req.nutzerId, req.body?.text || '', req.body?.wo))
));

app.get('/api/banne', route(async (req) => ({
  ok: true,
  banne: await supabaseApi.ladeBanne(req.db, req.nutzerId),
})));

// ------------------------------------------------------- Push-to-Talk --

// Kasten 8.6: der Verlauf hinter einer Zeile „Push to Talk" (Schema 90).
app.get('/api/ptt/sitzung/:id', route(async (req) => ({
  ok: true,
  eintraege: await supabaseApi.ladePttSitzung(req.db, req.params.id),
})));

app.get('/api/communities/:id/ptt', route(async (req) => ({
  ok: true,
  ptt: await supabaseApi.ladePtt(req.db, req.params.id),
})));

app.post('/api/communities/:id/ptt', route(async (req) =>
  antwort(
    await syncHandlers.handlePtt(
      req.db, req.nutzerId, req.params.id,
      req.body?.audioUrl, req.body?.dauer, req.body?.kanalId
    )
  )
));

// ------------------------------------------- Livestream: Kommentare, Spenden

/*
 * Einen laufenden Stream als Beitrag anlegen.
 *
 * Er entsteht beim Start und nicht erst am Ende, weil Kommentare und Spenden
 * etwas brauchen, worauf sie sich beziehen können. Am Ende bleibt derselbe
 * Beitrag als Aufzeichnung stehen — ein zweiter wäre ein Duplikat, und die
 * Kommentare klebten am falschen.
 */
app.post('/api/stream/start', route(async (req) => {
  const e = await syncHandlers.handleCreatePost(req.db, req.nutzerId, {
    art: 'clip',
    titel: 'Livestream',
    beschreibung: 'Läuft gerade',
    format: 'live',
  });
  if (!e || e.ok === false) return antwort(e);
  return { ok: true, id: e.beitrag.id };
}));

/* Beenden: veroeffentlichen oder loeschen — siehe handleStreamEnde. */
app.post('/api/stream/:postId/ende', route(async (req) =>
  antwort(
    await syncHandlers.handleStreamEnde(req.db, req.nutzerId, req.params.postId, {
      veroeffentlichen: req.body?.veroeffentlichen === true,
      sekunden: req.body?.sekunden,
    })
  )
));

/* Mit den Kommentaren kommt nur die vorgemerkte Summe des sichtbaren Streams. */
app.get('/api/stream/:postId/kommentare', route(async (req) => {
  const [kommentare, spendenCent] = await Promise.all([
    supabaseApi.ladeStreamKommentare(req.db, req.params.postId),
    req.db.rpc('stream_spendenstand', { p_post: req.params.postId })
      .then(({ data, error }) => (error || data == null ? null : Number(data)), () => null),
  ]);
  return { ok: true, kommentare, spendenCent };
}));

app.post('/api/stream/:postId/kommentare', route(async (req) =>
  antwort(
    await syncHandlers.handleStreamKommentar(
      // Nachtrag 4.3c: Antwort auf einen Live-Kommentar (reply_to, Schema 92).
      req.db, req.nutzerId, req.params.postId, req.body?.text || '', req.body?.antwortAuf || null
    )
  )
));

/*
 * Kasten 13: Code und Zahlungsmethode kommen aus dem Spendenblatt mit.
 * `grund` wird durchgereicht — das Blatt fragt dann nach dem, was fehlt.
 * Der Code selbst landet in keinem Protokoll.
 */
app.post('/api/spenden/:userId', route(async (req) => {
  const ergebnis = await syncHandlers.handleSpende2(
    req.db, req.nutzerId, req.params.userId,
    req.body?.betragCent, req.body?.postId, req.body?.nachricht,
    req.body?.code, req.body?.methodeId
  );
  // antwort() lässt Zusätze bei Fehlern weg — hier braucht das Blatt aber
  // `grund`, um nach Code oder Methode zu fragen. Deshalb eigens.
  if (ergebnis && ergebnis.ok === false) {
    return { ok: false, error: ergebnis.fehler || 'Hat nicht geklappt', grund: ergebnis.grund, verbleibend: ergebnis.verbleibend };
  }
  return antwort(ergebnis);
}));

// Live-Standort: Die RPCs prüfen Chat, Empfänger und Sichtbarkeit bei jedem Zugriff.
app.get('/api/chats/:chatId/live-standort', route(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { data, error } = await req.db.rpc('live_standort_lesen', { p_chat: req.params.chatId });
  if (error) throw error;
  return { ok: true, standort: data[0] ?? null };
}));

app.post('/api/chats/:chatId/live-standort', route(async (req) => {
  const { data, error } = await req.db.rpc('live_standort_start', {
    p_chat: req.params.chatId, p_empfaenger: req.body?.empfaenger, p_minuten: req.body?.minuten,
  });
  if (error) return { ok: false, error: 'Standortfreigabe für diesen Kontakt nicht möglich.' };
  return { ok: true, id: data };
}));

app.post('/api/live-standort/:id/position', route(async (req) => {
  const { data, error } = await req.db.rpc('live_standort_schreiben', {
    p_id: req.params.id, p_lat: req.body?.lat, p_lng: req.body?.lng,
  });
  if (error) throw error;
  return { ok: true, aktiv: data === true };
}));

app.post('/api/live-standort/:id/beenden', route(async (req) => {
  const { error } = await req.db.rpc('live_standort_beenden', { p_id: req.params.id });
  if (error) throw error;
  return { ok: true };
}));

// ------------------------------------------------------ Standortanfrage --

app.get('/api/chats/:chatId/standortanfragen', route(async (req) => ({
  ok: true,
  anfragen: await supabaseApi.ladeStandortanfragen(req.db, req.params.chatId),
})));

app.post('/api/chats/:chatId/standortanfrage', route(async (req) =>
  antwort(
    await syncHandlers.handleStandortAnfrage(
      req.db, req.nutzerId, req.params.chatId
    )
  )
));

app.post('/api/standortanfragen/:id/antwort', route(async (req) =>
  antwort(
    await syncHandlers.handleStandortAntwort(
      req.db, req.nutzerId, req.params.id,
      req.body?.annehmen !== false
    )
  )
));

/*
 * Gesehene Beitraege — gebuendelt, nicht einzeln.
 *
 * Wer zwei Minuten durch den Feed scrollt, hat zwanzig Sichtungen
 * gesammelt; zwanzig Anfragen dafuer waeren zwanzig Gelegenheiten zu
 * scheitern. Die Seite sammelt und schickt einmal — siehe
 * web/public/impressionen.js und, wortgleich, app/lib/impressionen.ts.
 */
app.post('/api/impressionen', route(async (req) =>
  antwort(await syncHandlers.handleImpressionen(req.db, req.nutzerId, req.body?.eintraege))
));

/*
 * Zu große Körper als JSON beantworten (Kasten 15).
 *
 * Ohne das schickte Express bei einem zu großen Video eine HTML-Fehlerseite
 * mit 413; `res.json()` im Browser scheiterte daran, und die Meldung lautete
 * nur „Keine Verbindung". Jetzt steht dort der Grund.
 */
require("./instants").einhaengen(app,route);

// Letzte GET-Route: Statik, Recht, Recovery und API behalten Vorrang.
// Keine Datenbankabfrage, kein Existenzsignal; identische Datei für jedes Ziel.
app.use((req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) || !TeilenLinks.zielAus(req.path)) return next();
  if (expoWeb) return expoSeite(req, res, next);
  res.sendFile(path.join(publicDir, 'index.html'));
});

// eslint-disable-next-line no-unused-vars
app.use((fehler, req, res, next) => {
  if (fehler && (fehler.type === 'entity.too.large' || fehler.status === 413)) {
    const video = ['/api/hochladen/video','/api/hochladen/datei'].includes(req.path);
    return res.status(413).json({
      ok: false,
      error: video
        ? StoryRegeln.videoPruefen({ bytes: Number(fehler.length) || StoryRegeln.VIDEO_BYTES_HOECHSTENS + 1 })
        : 'Die Daten sind zu groß.',
    });
  }
  console.error(`${req.method} ${req.route?.path || '/api'} fehlgeschlagen:`, fehler?.code || 'UNBEKANNT');
  if (res.headersSent) return next(fehler);
  return res.status(fehler && fehler.status ? fehler.status : 500).json({ ok: false, error: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' });
});

module.exports = app;
