/**
 * Medienadressen unterschreiben.
 *
 * Sicherheitspruefung 04.09.2026 (Fund 4).
 *
 * Der Eimer `media` war oeffentlich. Jede hochgeladene Datei — Chat-Anhaenge,
 * Storys privater Profile, Profilbilder — hing an einer rohen Adresse, die
 * ohne Anmeldung abrufbar war. Die ganze Sichtbarkeitslogik der Datenbank
 * (`sichtbar_fuer`, `beitrag_sichtbar`, `is_chat_member`) schuetzt die ZEILE.
 * Die DATEI dahinter kannte keine dieser Regeln. Wer eine Story-Adresse
 * einmal gesehen hatte, konnte sie unbegrenzt weiterreichen, und das Loeschen
 * der Story aenderte daran nichts.
 *
 * WARUM KEINE DATENWANDERUNG
 *
 * In den Zeilen stehen fertige Adressen der Form
 * `https://<projekt>.supabase.co/storage/v1/object/public/media/<pfad>` — in
 * `posts.media_url`, `posts.thumbnail_url`, `stories.media_url`,
 * `messages.attachment_url` und weiteren. Diese Spalten alle umzuschreiben
 * waere eine Wanderung ueber den gesamten Bestand, mit einem Rueckweg, den
 * niemand mehr hat.
 *
 * Stattdessen bleiben die Zeilen, wie sie sind, und die Umwandlung passiert
 * einmal zentral beim Ausliefern: jede Antwort der API wird durchlaufen, jede
 * gefundene Adresse gegen eine unterschriebene mit Ablauf getauscht. Wer die
 * Zeile nicht lesen darf, bekommt sie gar nicht erst — und damit auch keine
 * Adresse zum Unterschreiben.
 *
 * DER ABLAUF
 *
 * Vier Stunden. Kurz genug, dass eine weitergereichte Adresse wertlos wird;
 * lang genug, dass eine Sitzung nicht mitten im Blaettern auf tote Bilder
 * laeuft. Die Oberflaeche holt die Startdaten bei jedem Laden neu.
 */

// Videotypen und -grenzen (Kasten 15) — dieselbe Datei wie in App und Browser.
const Bunny = require('./bunny');
// Bereits eine teilweise gesetzte Konfiguration darf nicht still auf Supabase ausweichen.
const mitBunny = () => ['BUNNY_STORAGE_ZONE','BUNNY_STORAGE_KEY','BUNNY_STORAGE_HOST','BUNNY_PULL_HOST','BUNNY_TOKEN_KEY'].some(k => Boolean(process.env[k]));

const StoryRegeln = require('../../gemeinsam/story');
const Krypto = require('../../gemeinsam/krypto');

const OEFFENTLICH = '/storage/v1/object/public/media/';

/*
 * Zwischenspeicher fuer unterschriebene Adressen: Pfad -> { url, ablauf }.
 *
 * Ohne ihn bekam jede Anfrage eine neue Unterschrift, also eine neue
 * Adresse (der Token steht im Query-String). Fuer den Browser war das jedes
 * Mal eine „neue" Datei, der `Cache-Control`-Header beim Hochladen (siehe
 * `hochladen` unten) griff nie, und dasselbe Bild oder Video wurde bei jedem
 * Neuladen komplett neu von Supabase geladen. Das Nutzungs-Dashboard zeigte
 * 44 MB Speicher gegen 7,2 GB Egress bei 13 Testkonten — derselbe kleine
 * Bestand, hunderte Male neu heruntergeladen.
 *
 * Innerhalb der Gueltigkeit bleibt die Adresse fuer denselben Pfad jetzt
 * gleich, damit Browser und Supabase-CDN sie tatsaechlich aus dem Cache
 * bedienen koennen.
 */
const zwischenspeicher = new Map();
const PUFFER_MS = 10 * 60 * 1000;
const MAX_EINTRAEGE = 5000;

/*
 * Geschlüsselt je Nutzer UND Pfad, nicht nur je Pfad (Paket 8; Entwurf
 * 17.10.2026, OWASP 25.10.2026). Supabase unterschreibt nur Dateien, die der
 * Nutzer sehen darf (Schema 95/128). Ein gemeinsamer Speicher gab B die
 * Adresse, die für A unterschrieben wurde — die Regel lief am Server vorbei.
 * Das Konto hängt die Anmeldung in app.js an den Client (client.nutzerId).
 */
function speicherSchluessel(client, pfad) {
  return `${(client && client.nutzerId) || '-'}:${pfad}`;
}

/** Merken, abgelaufene Einträge entfernen, höchstens MAX_EINTRAEGE behalten. */
function merkeUnterschrift(client, pfad, url, ablauf) {
  const jetzt = Date.now();
  for (const [schluessel, eintrag] of zwischenspeicher) {
    if (eintrag.ablauf - PUFFER_MS <= jetzt) zwischenspeicher.delete(schluessel);
  }
  const schluessel = speicherSchluessel(client, pfad);
  zwischenspeicher.delete(schluessel);
  while (zwischenspeicher.size >= MAX_EINTRAEGE) {
    zwischenspeicher.delete(zwischenspeicher.keys().next().value);
  }
  zwischenspeicher.set(schluessel, { url, ablauf });
}

/*
 * Eigene Adresse = eigener Host + Medienpfad, und der GANZE Wert ist eine
 * Adresse (gemeinsam/medienadresse.js, Schema 118, Codex-Review 05.11.2026).
 * Bis dahin genuegte `includes(OEFFENTLICH)`: auch
 * `https://boese.example/storage/v1/object/public/media/…` galt als unsere,
 * und scheiterte das Unterschreiben, ging sie roh an jeden Betrachter.
 */
const MedienAdresse = require('../../gemeinsam/medienadresse');
const eigeneBasis = () => require('./supabase').supabaseUrl;

/** Ist dieser Wert eine Adresse aus unserem Eimer (eigener Host)? */
function istMedienAdresse(wert) {
  return MedienAdresse.art(wert, eigeneBasis()) === 'eigen';
}

/** Medienpfad auf fremdem Host — wird nie ausgeliefert. */
function istFremdeMedienAdresse(wert) {
  return MedienAdresse.art(wert, eigeneBasis()) === 'fremd';
}

/** Aus der vollen eigenen Adresse den Pfad im Eimer holen (ohne ?t=…/#…), sonst null. */
function pfadAus(adresse) {
  return MedienAdresse.pfad(adresse, eigeneBasis());
}

/**
 * Jede Medienadresse in `daten` durch eine unterschriebene ersetzen.
 *
 * Laeuft in zwei Durchgaengen: erst alle Pfade einsammeln, dann in EINEM
 * Aufruf unterschreiben lassen, dann ersetzen. Ein Aufruf je Bild waere bei
 * zweihundert Beitraegen zweihundert Anfragen.
 *
 * Faellt das Unterschreiben aus, bleibt die urspruengliche Adresse stehen.
 * Sie fuehrt dann ins Leere (der Eimer ist nicht mehr oeffentlich) — aber ein
 * fehlendes Bild ist besser als eine Seite, die gar nicht laedt.
 *
 * Medienadressen auf FREMDEM Host werden immer zu null (Schema 118) — auch
 * wenn gar nichts zu unterschreiben ist. Sonst laedt jeder Betrachter ein
 * Bild von einem fremden Server.
 */
const STANDARD_SEKUNDEN = 4 * 60 * 60;
async function signiereMedien(client, daten, sekunden = STANDARD_SEKUNDEN) {
  if (daten == null) return daten;
  // Ohne Client wird nichts unterschrieben — fremde Hosts fallen trotzdem weg.
  if (!client) return ohneFremdeMedien(daten);
  if (mitBunny()) return signiereMitBunny(client, daten, sekunden);

  const pfade = new Set();
  sammle(daten, pfade);
  if (pfade.size === 0) return ersetze(daten, new Map());

  const karte = new Map();
  const jetzt = Date.now();
  const fehlend = [];
  for (const pfad of pfade) {
    // Kurze Links (Moderation, 5 min) nie aus dem 4-h-Speicher (Codex-Gegenprüfung).
    const eintrag = sekunden === STANDARD_SEKUNDEN ? zwischenspeicher.get(speicherSchluessel(client, pfad)) : null;
    if (eintrag && eintrag.ablauf - PUFFER_MS > jetzt) {
      karte.set(pfad, eintrag.url);
    } else {
      fehlend.push(pfad);
    }
  }

  if (fehlend.length) {
    try {
      const { data, error } = await client.storage.from('media').createSignedUrls(fehlend, sekunden);
      if (error) throw error;
      const ablauf = jetzt + sekunden * 1000;
      for (const eintrag of data || []) {
        if (eintrag?.signedUrl && !eintrag.error) {
          karte.set(eintrag.path, eintrag.signedUrl);
          if (sekunden === STANDARD_SEKUNDEN) merkeUnterschrift(client, eintrag.path, eintrag.signedUrl, ablauf);
        }
      }
    } catch (fehler) {
      // Sichtbar machen, nicht verschlucken.
      console.error('Medienadressen unterschreiben fehlgeschlagen:', fehler.message);
      if (karte.size === 0) return ersetze(daten, new Map());
    }
  }

  return ersetze(daten, karte);
}

/** Nur fremde Medienadressen entfernen, eigene unveraendert lassen (Rueckfall bei Fehlern). */
function ohneFremdeMedien(daten) {
  return ersetze(daten, new Map());
}

function sammle(wert, pfade) {
  if (istMedienAdresse(wert)) {
    const p = pfadAus(wert);
    if (p) pfade.add(p);
    return;
  }
  if (Array.isArray(wert)) {
    for (const e of wert) sammle(e, pfade);
    return;
  }
  if (wert && typeof wert === 'object') {
    for (const e of Object.values(wert)) sammle(e, pfade);
  }
}

function ersetze(wert, karte) {
  if (istFremdeMedienAdresse(wert)) return null;
  if (istMedienAdresse(wert)) {
    const p = pfadAus(wert);
    return (p && karte.get(p)) || wert;
  }
  if (Array.isArray(wert)) return wert.map((e) => ersetze(e, karte));
  if (wert && typeof wert === 'object') {
    const neu = {};
    for (const [schluessel, e] of Object.entries(wert)) neu[schluessel] = ersetze(e, karte);
    return neu;
  }
  return wert;
}

/*
 * Eine Aufnahme aus dem Browser in den Eimer `media` legen.
 *
 * WARUM ES DAS ERST SEIT DEM 09.09.2026 GIBT
 *
 * Die Website hatte ueberhaupt keinen Hochladeweg. `alsStorySetzen` in
 * web/public/app.js legte die Aufnahme in den `localStorage` und meldete
 * „Deine Story ist online" — sie war es nie. Niemand ausser diesem einen
 * Browser konnte sie sehen, und beim Leeren des Speichers war sie weg.
 * Genau derselbe Fehler stand bis zum 01.09.2026 in der App (siehe
 * app/lib/supabaseStorage.ts); dort wurde er behoben, hier nicht.
 *
 * Aufgefallen ist er beim Umbau der Story-Trennung: eine Frage „auch unter
 * Videos?" ist sinnlos, solange die Story nirgends ankommt.
 *
 * WAS HEREINKOMMT
 *
 * Eine Datenadresse (`data:image/jpeg;base64,…`) — das ist die Form, die
 * `bildVerkleinern` im Browser ohnehin erzeugt. Ein Dateiupload mit
 * `multipart` braeuchte eine zusaetzliche Bibliothek fuer nichts.
 *
 * ZURUECK GEHEN ZWEI ADRESSEN, und die Unterscheidung ist der Kern von
 * Fund 4 (oben):
 *   url      die bestaendige Form fuer die DATENBANK. Nicht abrufbar.
 *   anzeige  die unterschriebene, vier Stunden gueltig — fuer das Bild, das
 *            sofort erscheinen soll.
 * Wer die unterschriebene in die Datenbank schreibt, hat dort nach vier
 * Stunden eine tote Adresse stehen.
 */
const ORDNER = ['messages', 'stories', 'avatars', 'posts', 'insights', 'ptt', 'instants'];

async function hochladen(client, nutzerId, ordner, datenadresse) {
  if (!client) return { ok: false, error: 'Nicht angemeldet' };
  if (!ORDNER.includes(ordner)) return { ok: false, error: 'Unbekannte Ablage' };

  const treffer = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(datenadresse || ''));
  if (!treffer) return { ok: false, error: 'Das ist keine lesbare Aufnahme' };

  const typ = treffer[1];
  const inhalt = Buffer.from(treffer[2], 'base64');
  if (typ.startsWith('video/')) return hochladenVideo(client, nutzerId, ordner, typ, inhalt);
  if (ordner === 'instants' && (typ !== 'image/jpeg' || inhalt.length > 250*1024 || inhalt[0] !== 0xff || inhalt[1] !== 0xd8)) return {ok:false,error:'Nur Kamera-Fotos als JPEG bis 250 KB.'};
  return ablegen(client, nutzerId, ordner, typ, inhalt);
}

/*
 * Ein Video als rohe Bytes ablegen (Kasten 15: Video-Storys der Website).
 *
 * WARUM NICHT AUCH ALS DATENADRESSE
 *
 * Eine Datenadresse ist ein Drittel größer als die Datei, und sie geht als
 * JSON durch `express.json` mit 2 MB Grenze. Ein Bild nach `bildVerkleinern`
 * passt da hinein, ein 60-s-Video (bis 50 MB) nicht. Darum kommt ein Video
 * als Körper mit seinem eigenen Inhaltstyp (express.raw in app.js) — ohne
 * Umweg über Base64 und ohne die Grenze für alle anderen Endpunkte
 * anzuheben.
 *
 * Erlaubt sind nur die Videotypen des Eimers (StoryRegeln.videoTyp); die
 * Größe prüft express.raw, die Länge der Browser vor dem Hochladen.
 */
async function hochladenVideo(client, nutzerId, ordner, mime, inhalt, optionen) {
  if (!client) return { ok: false, error: 'Nicht angemeldet' };
  if (!ORDNER.includes(ordner)) return { ok: false, error: 'Unbekannte Ablage' };
  let typ = StoryRegeln.videoTyp(mime);
  if (!typ) return { ok: false, error: StoryRegeln.videoPruefen({ mime: String(mime || 'unbekannt') }) };
  if (!Buffer.isBuffer(inhalt)) return { ok: false, error: 'Das ist keine lesbare Aufnahme' };
  const zuGross = StoryRegeln.videoPruefen({ bytes: inhalt.length });
  if (zuGross) return { ok: false, error: zuGross };
  if (ordner === 'instants' && (typ !== 'image/jpeg' || inhalt.length > 250*1024 || inhalt[0] !== 0xff || inhalt[1] !== 0xd8)) return {ok:false,error:'Nur Kamera-Fotos als JPEG bis 250 KB.'};
  /*
   * OF Allein 1: Die iPhone-Kamera liefert QuickTime, gespeichert wird nur MP4.
   * Entscheidend ist der Inhalt, nicht die Angabe des Geräts.
   */
  if (inhalt.toString('latin1', 4, 12) === 'ftypqt  ') {
    const { movZuMp4, MovFehler } = require('./mov');
    try { inhalt = await movZuMp4(inhalt, { signal: optionen?.signal }); typ = 'video/mp4'; }
    catch (e) { if (e instanceof MovFehler) return { ok: false, error: e.message }; throw e; }
  } else if (typ === 'video/quicktime' && Bunny.inhaltPruefen(ordner, 'video/mp4', inhalt) === null) {
    typ = 'video/mp4'; // heißt nur .mov, ist aber schon MP4
  }
  return ablegen(client, nutzerId, ordner, typ, inhalt, optionen);
}

/** Der gemeinsame Teil: Datei in den Eimer, zwei Adressen zurück. */
async function ablegen(client, nutzerId, ordner, typ, inhalt, {signal,kontaktbild}={}) {
  if(signal?.aborted)return {ok:false,error:'Hochladen abgebrochen.'};
  // Instants bleiben im privaten Supabase-Eimer (60-s-Signaturen, Schema 131).
  if (mitBunny() && ordner !== 'instants') return bunnyAblegen(client, nutzerId, ordner, typ, inhalt, {signal,kontaktbild});
  if (!inhalt.length) return { ok: false, error: 'Die Aufnahme ist leer' };

  /*
   * Die Endung entscheidet in App und Website, ob abgespielt wird
   * (istVideo: .mp4/.mov/.m4v/.webm). Bis Kasten 15 hieß jedes Video .mp4 —
   * auch ein WebM aus dem Browser; der Inhaltstyp stimmte, der Name nicht.
   */
  const endung =
    typ === 'image/png' ? 'png' : typ === 'image/webp' ? 'webp' : typ === 'audio/mp4' ? 'm4a'
      : typ === Krypto.DATEI_TYP ? Krypto.behaelterEndung(inhalt).slice(1)
      : typ.startsWith('video/') ? StoryRegeln.videoEndung(typ) : 'jpg';
  /*
   * Zufallsteil im Namen — dieselbe Ueberlegung wie in
   * app/lib/supabaseStorage.ts: `<kennung>-<zeitstempel>` heisst, dass man
   * nur noch die Millisekunde raten muss.
   */
  const zufall = require('node:crypto').randomBytes(16).toString('hex');
  const pfad = ordner === 'instants' ? `instants/${nutzerId}/${Date.now()}-${zufall}.jpg` : `${ordner}/${nutzerId}-${Date.now()}-${zufall}.${endung}`;

  let sekunden, dienst;
  // Gegenprüfung R2: Beitragsdateien darf nur der Dienst löschen (Schema 134) —
  // auch beim Abbruch eines Bild-Uploads.
  if (ordner === 'posts') {
    try { dienst = require('./videopruefung').dienstclient(); }
    catch { return { ok: false, error: 'Der Medienspeicher ist derzeit nicht verfügbar.' }; }
  }
  // Vor dem Ablegen aus den empfangenen Bytes bestimmen; Clientwerte ignorieren.
  if (ordner === 'posts' && typ.startsWith('video/')) {
    const pruefung = require('./videopruefung');
    try {
      sekunden = await pruefung.pruefen(inhalt);
    } catch (e) {
      if (e instanceof pruefung.VideoFehler) return { ok: false, error: e.message };
      throw e;
    }
  }
  const { data: upload, error } = await client.storage.from('media').upload(pfad, inhalt, {
    cacheControl: ordner === 'instants' ? '0' : '3600',
    // Der Eimer kennt octet-stream nicht (Schema 23) und soll ihn auch nicht lernen:
    // Verschlossene Fotos liegen live bei Bunny, dieser Weg dient lokalen Prüfläufen.
    contentType: typ === Krypto.DATEI_TYP ? 'image/jpeg' : typ,
    upsert: false,
  });
  if (signal?.aborted && !error) {
    const {error:wegFehler}=await (dienst || client).storage.from('media').remove([pfad]);
    if(wegFehler)console.error('Abgebrochener Upload blieb liegen:', ordner);
    return {ok:false,error:'Hochladen abgebrochen.'};
  }
  if (error) {
    // Sichtbar machen, nicht verschlucken: das Verschweigen war der Grund,
    // warum der Fehler in der App ein Vierteljahr unbemerkt blieb.
    console.error('Hochladen fehlgeschlagen:', error.message);
    return { ok: false, error: 'Die Aufnahme ließ sich nicht speichern' };
  }

  if (dienst && sekunden !== undefined) {
    try {
      if (!upload?.id) throw new Error('Der Uploadbeleg fehlt.');
      const { error: belegFehler } = await dienst.from('video_upload_belege').insert({
        objekt_id: upload.id, user_id: nutzerId, pfad, sekunden,
        bytes: inhalt.length, sha256: require('node:crypto').createHash('sha256').update(inhalt).digest('hex'),
      });
      if (belegFehler) throw belegFehler;
    } catch (e) {
      await (dienst || client).storage.from('media').remove([pfad]);
      return { ok: false, error: 'Das Video konnte nicht bestätigt werden. Bitte erneut versuchen.' };
    }
  }
  // Gegenprüfung R1: Beitragsdateien sind für Clients löschgesperrt (Schema 132),
  // darum entfernt der Dienst; Fehler werden gemeldet, nicht verschluckt.
  if(signal?.aborted){
    const {error:wegFehler}=await (dienst || client).storage.from('media').remove([pfad]);
    if(wegFehler)console.error('Abgebrochener Upload blieb liegen:', pfad.split('/')[0]);
    return {ok:false,error:'Hochladen abgebrochen.'};
  }
  const { data } = client.storage.from('media').getPublicUrl(pfad);
  // Wie kontaktbild_upload_abschliessen bei Bunny: vorgemerkt, bevor die App von der Datei weiß.
  if (kontaktbild) {
    const { error: vormerkung } = await client.rpc('kontaktbild_vormerken', { p_konto: nutzerId, p_url: data.publicUrl });
    if (vormerkung) {
      const {error:wegFehler}=await client.storage.from('media').remove([pfad]);
      if(wegFehler)console.error('Nicht vorgemerktes Kontaktbild blieb liegen:', ordner);
      return { ok: false, error: 'Die Aufnahme ließ sich nicht speichern' };
    }
  }
  let anzeige = null;
  if (ordner === 'instants') return {ok:true,url:data.publicUrl,anzeige:null,pfad};
  try {
    const { data: unterschrift } = await client.storage
      .from('media')
      .createSignedUrl(pfad, 4 * 60 * 60);
    anzeige = (unterschrift && unterschrift.signedUrl) || null;
  } catch (fehler) {
    console.error('Unterschreiben nach dem Hochladen fehlgeschlagen:', fehler.message);
  }
  // Runde 3: Abbruch während des Signierens räumt ebenfalls auf.
  if (signal?.aborted) {
    const {error:wegFehler}=await (dienst || client).storage.from('media').remove([pfad]);
    if(wegFehler)console.error('Abgebrochener Upload blieb liegen:', ordner);
    return {ok:false,error:'Hochladen abgebrochen.'};
  }

  return { ok: true, url: data.publicUrl, anzeige, pfad, sekunden };
}

async function hochladenDatei(client, nutzerId, ordner, mime, inhalt, optionen) {
  if (!client || !nutzerId) return {ok:false,error:'Nicht angemeldet'};
  if (!ORDNER.includes(ordner) || !Buffer.isBuffer(inhalt)) return {ok:false,error:'Unbekannte Aufnahme'};
  const typ=String(mime || '').split(';')[0].toLowerCase();
  if (typ.startsWith('video/')) return hochladenVideo(client,nutzerId,ordner,typ,inhalt,optionen);
  if (ordner === 'instants' && (typ !== 'image/jpeg' || inhalt.length > 250*1024 || inhalt[0] !== 0xff || inhalt[1] !== 0xd8)) return {ok:false,error:'Nur Kamera-Fotos als JPEG bis 250 KB.'};
  if (typ === Krypto.DATEI_TYP) {
    // Verschlossene Datei aus einem Zweierchat oder Dokument im Behälter: Typ, Kopf und Größe prüft dieselbe Regel wie bei Bunny.
    const grund = Bunny.inhaltPruefen(ordner, typ, inhalt);
    if (grund) return {ok:false,error:grund};
    return ablegen(client,nutzerId,ordner,typ,inhalt,optionen);
  }
  if (!['image/jpeg','image/png','image/webp','audio/mp4'].includes(typ)) return {ok:false,error:'Dieses Dateiformat wird nicht unterstützt.'};
  if (inhalt.length>10*1024*1024 && typ.startsWith('image/')) return {ok:false,error:'Das Bild darf höchstens 10 MB groß sein.'};
  return ablegen(client,nutzerId,ordner,typ,inhalt,optionen);
}
async function signiereMitBunny(client,daten,sekunden) {
  const pfade=new Set();sammle(daten,pfade);const karte=new Map();
  const liste=[...pfade].filter(p=>!p.startsWith('instants/'));
  for(let i=0;i<liste.length;i+=500) {
    const {data,error}=await client.rpc('medien_leseliste',{p_pfade:liste.slice(i,i+500)});
    if(error) {
      if (error.code === 'PGRST202') {
        const {data:alt,error:e}=await client.storage.from('media').createSignedUrls(liste.slice(i,i+500),sekunden);
        if(!e)for(const z of alt || [])if(z.signedUrl&&!z.error)karte.set(z.path,z.signedUrl);
      }
      continue;
    }
    const alt=[];
    for(const z of data || []) {
      if(!pfade.has(z.pfad))continue;
      if(z.anbieter==='bunny') {const url=Bunny.signierteAdresse(z.pfad,sekunden);if(url)karte.set(z.pfad,url);}
      else if(z.anbieter==='supabase') {
        // Rechte wurden gerade erneut geprüft; nur die Signatur wiederverwenden.
        alt.push(z.pfad);
      }
    }
    if(alt.length) {
      const {data:signiert,error:e}=await client.storage.from('media').createSignedUrls(alt,sekunden);
      if(!e)for(const z of signiert || [])if(z.signedUrl&&!z.error) {
        karte.set(z.path,z.signedUrl);
        if (sekunden === STANDARD_SEKUNDEN) merkeUnterschrift(client,z.path,z.signedUrl,Date.now()+sekunden*1000);
      }
    }
  }
  return ersetze(daten,karte);
}
// Nur die Moderationsroute ruft dies nach der Prüfung und dem Vermerk der Meldung auf.
async function signiereMeldebeleg(client, adresse, sekunden) {
  if (!MedienAdresse.gespeichert(adresse, Bunny.ORDNER_LESEN, eigeneBasis())) return null;
  const pfad = Bunny.pfadPruefen(pfadAus(adresse), Bunny.ORDNER_LESEN);
  if (!pfad || pfad.startsWith('instants/')) return null;
  if (mitBunny()) {
    const { data: anbieter, error } = await client.rpc('bunny_medium_anbieter', { p_pfad: pfad });
    if (error && error.code !== 'PGRST202') return null;
    if (anbieter === 'bunny') return Bunny.signierteAdresse(pfad, sekunden, { genauerAblauf: true });
    if (!error && anbieter !== 'supabase') return null;
  }
  // Für Bestandsdateien prüft die Storage-Policy gemeldetes_medium mit der Moderationssitzung.
  const { data, error } = await client.storage.from('media').createSignedUrl(pfad, sekunden);
  return error ? null : data?.signedUrl || null;
}

async function unterschreiben(client,pfade) {
  if(!Array.isArray(pfade)||pfade.length>500)return {ok:false,error:'Ungültige Medienliste'};
  const gueltig=p=>!!Bunny.pfadPruefen(p,Bunny.ORDNER_LESEN)&&!p.startsWith('instants/');
  const basis=require('./supabase').supabaseUrl + OEFFENTLICH;
  const liste=pfade.filter(gueltig);
  // Frei angefragte Pfade nie aus dem bestehenden globalen Antwortcache bedienen.
  // Supabase muss für diesen Nutzer jedes Mal selbst unter RLS entscheiden.
  let daten;
  if (mitBunny()) daten=await signiereMitBunny(client,liste.map(p=>basis+p),4*60*60);
  else {
    const {data,error}=await client.storage.from('media').createSignedUrls(liste,4*60*60);
    if(error)return {ok:false,error:'Medien konnten nicht unterschrieben werden.'};
    const karte=new Map((data||[]).filter(z=>z.signedUrl&&!z.error).map(z=>[z.path,z.signedUrl]));
    daten=liste.map(p=>karte.get(p)||basis+p);
  }
  const signiert=new Map(liste.map((p,i)=>[p,daten[i]!==basis+p?daten[i]:null]));
  return {ok:true,dateien:pfade.map(p=>{
    const pfad=typeof p==='string'?p:null;
    const url=gueltig(p)?signiert.get(p):null;
    const eintrag=zwischenspeicher.get(speicherSchluessel(client,pfad));
    const tokenAblauf=url?Number(new URL(url).searchParams.get('expires'))*1000:0;
    return {pfad,url,ablauf:url?(eintrag?.url===url?eintrag.ablauf:tokenAblauf||Date.now()+4*60*60*1000):null};
  })};
}

/** Bunny braucht einen dauerhaften Eigentumsbeleg. Ohne Schema 113 geschlossen bleiben. */
async function bunnyAblegen(client,nutzerId,ordner,typ,inhalt,{signal,kontaktbild}={}) {
  const {data:frei,error}=await client.rpc('medium_upload_erlaubt');
  if(error?.code==='PGRST202')return {ok:false,error:'Der Medienspeicher ist noch nicht freigeschaltet. Bitte später erneut versuchen.'};
  if(error || frei!==true)return {ok:false,error:'Dieses Konto darf derzeit keine Medien hochladen.'};
  if(!process.env.SUPABASE_SERVICE_ROLE_KEY)return {ok:false,error:'Der Medienspeicher ist derzeit nicht vollständig eingerichtet.'};
  const {createClient}=require('@supabase/supabase-js');
  const {supabaseUrl}=require('./supabase');
  const dienst=createClient(supabaseUrl,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  // Auch den Metadatenvertrag vor dem ersten Datei-Byte prüfen.
  const {error:bereit}=await dienst.from('medien_objekte').select('pfad').limit(0);
  if(bereit)return {ok:false,error:'Der Medienspeicher ist noch nicht freigeschaltet. Bitte später erneut versuchen.'};
  /*
   * AF5 (Schema 132): Videos für Beiträge misst der Server aus den Bytes
   * (ffprobe, höchstens 20 Minuten). Die Sekunden stehen im Beleg; die
   * Datenbank nimmt die Dauer eines Video-Beitrags nur von dort.
   */
  let sekunden;
  if(ordner==='posts' && String(typ).startsWith('video/')) {
    const pruefung=require('./videopruefung');
    try { sekunden=await pruefung.pruefen(inhalt); }
    catch(e) { if(e instanceof pruefung.VideoFehler)return {ok:false,error:e.message}; throw e; }
  }
  if(signal?.aborted)return {ok:false,error:'Hochladen abgebrochen.'};
  /*
   * Den Pfad VOR dem Upload vormerken. Endet der Server zwischen Upload und
   * Zeile, entfernt der Aufräumlauf (loeschauftraege.js) die Datei nach einer
   * Stunde. Kommt die Zeile an, nimmt die Datenbank die Vormerkung in derselben
   * Transaktion zurück. In allen Fehlerfällen unten darf sie deshalb stehen bleiben.
   */
  const vormerken=async(pfad)=>{
    const {data,error:e}=await dienst.rpc('medien_upload_vormerken',{p_pfad:pfad});
    if(e)console.error('Upload vormerken fehlgeschlagen:',e.code || e.name || 'UNBEKANNT');
    return !e && data===true;
  };
  const beginn=Date.now();
  const hoch=await Bunny.ablegen(nutzerId,ordner,typ,inhalt,{signal,vormerken});
  if(!hoch.ok)return hoch;
  // Weit vor dem Ende der Vormerkung aufhören (angehaltener Server): Danach könnte die Datei schon weggeräumt sein.
  if(Date.now()-beginn>30*60*1000){
    // Der Aufräumlauf kann den Pfad schon als erledigt abgehakt haben, bevor die Datei ankam.
    await dienst.rpc('medien_loeschauftrag_nachtragen',{p_pfad:hoch.pfad});
    return {ok:false,error:'Hochladen hat zu lange gedauert. Bitte erneut versuchen.'};
  }
  const {data:da,error:beleg}=await dienst.rpc(kontaktbild?'kontaktbild_upload_abschliessen':'medien_upload_abschliessen',{p_pfad:hoch.pfad,p_owner:nutzerId,p_typ:typ,p_bytes:inhalt.length,
    p_sha256:require('crypto').createHash('sha256').update(inhalt).digest('hex'),p_sekunden:sekunden??null});
  if(beleg||da!==true){
    /*
     * Sicher ohne Zeile ist die Datei nur bei „false", wenn es das Konto nicht
     * mehr gibt (23503) und wenn bunny_objekt_vorgaben ablehnt (42501, nicht
     * freigegeben oder Tagesgrenze): gleich löschen. Bei jedem anderen Fehler kann die Zeile
     * noch ankommen; dann entscheidet die Vormerkung.
     */
    if(!beleg||['42501','23503'].includes(beleg.code)){
      const weg=await Bunny.loeschen(hoch.pfad);
      if(!weg.ok&&!weg.fehlt)await dienst.rpc('medien_loeschauftrag_nachtragen',{p_pfad:hoch.pfad});
    }
    return {ok:false,error:'Die Aufnahme konnte nicht bestätigt werden.'};
  }
  if(signal?.aborted){
    const weg=await Bunny.loeschen(hoch.pfad);
    // Ohne Zeile findet niemand mehr die Datei: erst weg, dann die Zeile.
    if(weg.ok||weg.fehlt)await dienst.from('medien_objekte').delete().eq('pfad',hoch.pfad).eq('owner_id',nutzerId);
    else console.error('Abgebrochener Upload blieb liegen:', ordner);
    return {ok:false,error:'Hochladen abgebrochen.'};
  }
  return sekunden!==undefined?{...hoch,sekunden}:hoch;
}
async function loeschen(client,nutzerId,pfad) {
  if(!Bunny.pfadPruefen(pfad,Bunny.ORDNER_LESEN))return {ok:false,error:'Ungültige Datei'};
  // Paket 9 (B1): Besitz und „nirgends verwendet" prüft die Datenbank immer,
  // auch ohne Bunny-Schalter (medium_loeschrecht, Schema 115/133).
  const {data:anbieter,error}=await client.rpc('medium_loeschrecht',{p_pfad:pfad});
  if(error || !anbieter)return {ok:false,error:'Diese Datei darfst du nicht löschen oder die Datenbankfreigabe fehlt.'};
  {
    if(anbieter==='bunny') {
      if(!process.env.SUPABASE_SERVICE_ROLE_KEY)return {ok:false,error:'Der Medienspeicher ist derzeit nicht vollständig eingerichtet.'};
      const {createClient}=require('@supabase/supabase-js');
      const dienst=createClient(require('./supabase').supabaseUrl,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
      // Erst markieren (Schema 180): Ab jetzt liest die Datei niemand mehr, auch nicht über einen neuen Beitrag.
      const {data:marke,error:gesperrt}=await dienst.rpc('medien_loeschen_beginnen',{p_pfad:pfad,p_owner:nutzerId});
      if(gesperrt)return {ok:false,error:'Datei nicht gelöscht. Bitte erneut versuchen.'};
      if(!marke)return {ok:false,error:'Diese Datei darfst du nicht löschen oder sie wird gerade verwendet.'};
      const weg=await Bunny.loeschen(pfad);
      if(!weg.ok&&!weg.fehlt){
        if(marke==='neu')await dienst.rpc('medien_loeschen_abbrechen',{p_pfad:pfad,p_owner:nutzerId});
        return weg;
      }
      const {error:e}=await dienst.from('medien_objekte').delete().eq('pfad',pfad).eq('owner_id',nutzerId);
      return e?{ok:false,error:'Löschung muss erneut bestätigt werden.'}:{ok:true};
    }
    if(anbieter!=='supabase')return {ok:false,error:'Unbekannte Ablage'};
  }
  // Beitragsdateien sind für Clients löschgesperrt (Schema 132); nach der
  // Prüfung oben entfernt sie der Dienst.
  let speicher=client;
  if(pfad.startsWith('posts/')) {
    const pruefung=require('./videopruefung');
    try { speicher=pruefung.dienstclient(); }
    catch { return {ok:false,error:'Der Medienspeicher ist derzeit nicht vollständig eingerichtet.'}; }
  }
  const {error:weg}=await speicher.storage.from('media').remove([pfad]);
  return weg?{ok:false,error:'Datei nicht gelöscht'}:{ok:true};
}
async function instantUnterschrift(client,pfad,dienst) {
  if(!/^instants\/[0-9a-f-]{36}\/[A-Za-z0-9_-]+\.jpg$/.test(pfad))throw new Error('Ungültiger Instant-Pfad');
  // Zuerst RLS im Namen des Nutzers, erst danach privilegiert signieren.
  const {data:zeile,error:leseFehler}=await client.from('instants').select('bild_pfad').eq('bild_pfad',pfad).single();
  if(leseFehler || zeile?.bild_pfad!==pfad)throw new Error('Instant nicht mehr verfügbar');
  if(!dienst){
    if(!process.env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Instants sind derzeit nicht verfügbar.');
    const {createClient}=require('@supabase/supabase-js');
    const {supabaseUrl}=require('./supabase');
    dienst=createClient(supabaseUrl,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  }
  /*
   * Paket 9, Gegenprüfung R1: keine signierte Adresse mehr. Ein 60-s-Link
   * ist ein Inhaberlink — weitergegeben, nach Öffnen, Blockieren oder
   * Zurückziehen noch abrufbar. Der Server lädt die (≤ 250 KB) JPEG-Datei
   * nach der RLS-Prüfung selbst und liefert sie nur an dieses Konto aus.
   */
  const {data,error}=await dienst.storage.from('media').download(pfad);
  if(error||!data)throw new Error('Instant nicht mehr verfügbar');
  const bytes=Buffer.from(await data.arrayBuffer());
  if(bytes.length>256000||bytes[0]!==0xff||bytes[1]!==0xd8)throw new Error('Instant nicht mehr verfügbar');
  return 'data:image/jpeg;base64,'+bytes.toString('base64');
}
async function instantsAufraeumen(client) {
  const {data,error}=await client.rpc('instant_loeschkandidaten');if(error)throw error;
  const zeilen=data||[];if(!zeilen.length)return 0;
  const {error:loeschFehler}=await client.storage.from('media').remove(zeilen.map(z=>z.bild_pfad));
  if(loeschFehler)throw loeschFehler;
  const {error:bestaetigung}=await client.rpc('instant_loeschbestaetigen',{p_ids:zeilen.map(z=>z.id).filter(Boolean)});
  if(bestaetigung)throw bestaetigung;return zeilen.length;
}
module.exports = { instantUnterschrift, instantsAufraeumen, mitBunny, hochladenDatei, unterschreiben, loeschen, signiereMedien, signiereMeldebeleg, istMedienAdresse, istFremdeMedienAdresse, ohneFremdeMedien, pfadAus, hochladen, hochladenVideo };
