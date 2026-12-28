/**
 * OF Allein 16 auf dem Gerät (lokale Supabase): GERAET=ios|android, NUR=foto,gross,video.
 * Metro 8171 mit EXPO_PUBLIC_WEB_URL auf den Prüfserver 3200 ohne Bunny. Die Medien aus
 * app/test/_of16_medien.cjs liegen vorher in der Galerie des Geräts.
 */
const fs = require('node:fs'), path = require('node:path');
const IOS = process.env.GERAET === 'ios';
const u = require(IOS ? './ios-ui.cjs' : './android-ui.cjs');
fs.mkdirSync(path.join(__dirname, IOS ? 'ios' : 'android'), { recursive: true });
const { konten, PLAETZE } = require('../../app/test/_kontenpool'); const { frage } = require('../../app/test/_aufraeumen');
const { TESTKONTO_PASS } = require('../../app/test/_testpasswoerter');
const K = konten(), ICH = K.pruefId, DU = K.partnerId, FREUND = PLAETZE[((Number(process.env.AM_PLATZ || 1) + 1) % 4) + 1].pruefId;
const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_ANON_KEY;
const sql = async (s) => { const r = await frage(s); if (!Array.isArray(r)) throw Error('SQL ' + JSON.stringify(r).slice(0, 200)); return r; };
const zahl = async (s) => Number((await sql(s))[0].n);
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + String(z).replace(/\s+/g, ' ').slice(0, 500)}`); };
const alleE = IOS ? () => {
  const aus = []; const lauf = (xs) => { for (const k of xs) { const f = k.frame || {}; if (f.width > 0 && f.height > 0) aus.push({ id: k.AXUniqueId || '', text: [k.AXLabel, k.AXValue].filter(Boolean).join(' '), typ: k.type, x: f.x + f.width / 2, y: f.y + f.height / 2 }); lauf(k.children || []); } };
  lauf(JSON.parse(u.axe('describe-ui'))); return aus.filter((e) => e.y > 0 && e.y < 860 && e.typ !== 'Application');
} : () => u.elemente().map((e) => ({ ...e, text: `${e.text} ${e.info}`.trim() }));
const passt = (was) => was instanceof RegExp ? (e) => was.test(e.text) : (e) => e.id === was;
const da = (was) => { try { return alleE().some(passt(was)); } catch { return false; } };
const bis = async (f, sek = 15) => { const ende = Date.now() + sek * 1000; for (;;) { const w = await f(); if (w || Date.now() > ende) return w; await u.warte(400); } };
const xy = (x, y) => IOS ? u.axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12') : u.sh('input', 'tap', String(Math.round(x)), String(Math.round(y)));
const erlauben = () => { const k = alleE().find((e) => IOS ? e.typ === 'Button' && /^(Erlauben|Vollen Zugriff erlauben|Zugriff auf alle Fotos erlauben|Allow|OK)$/.test(e.text) : /permission_allow|android:id\/button1/.test(e.id)); if (k) xy(k.x, k.y); return !!k; };
const tipp = async (was, sek = 15, wahl = 'pop') => { const e = await bis(() => { try { const t = alleE().filter(passt(was))[wahl](); if (!t) erlauben(); return t; } catch { return null; } }, sek); if (!e) throw Error(`${was} fehlt: ${alleE().map((x) => x.id || x.text).filter(Boolean).join(' · ')}`); xy(e.x, e.y); await u.warte(800); return e; };
const rolle = async (was, n = 20) => { const m = IOS ? 860 : 2400; for (let i = 0; i < n; i++) { if (alleE().some((x) => passt(was)(x) && x.y > m * 0.15 && x.y < m * 0.85)) return; if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', '620', '--end-x', '200', '--end-y', '340', '--duration', '0.8'); else u.sh('input', 'swipe', '540', '1700', '540', '1000', '500'); await u.warte(600); } throw Error(`${was} nicht erblättert`); };
const schreibe = async (t) => { await u.warte(900); if (IOS) await require('./ios-tippen.cjs').tippen(t); else await u.text(t); await u.warte(500); };
const tastaturZu = async () => { if (IOS) { const k = alleE().find((e) => e.typ === 'Button' && /^(Suchen|search|Search)$/.test(e.text) && e.y > 500); if (k) { xy(k.x, k.y); await u.warte(900); } } if (!IOS && /mInputShown=true/.test(u.sh('dumpsys', 'input_method'))) { u.sh('input', 'keyevent', '4'); await u.warte(700); } };
/** Fehlt etwas wirklich? Nur gültig, wenn der Anker in derselben Ansicht steht. */
const fehltNeben = (was, anker) => bis(() => { const e = alleE(); return e.some(passt(anker)) && !e.some(passt(was)); }, 8);
const text = () => alleE().map((e) => e.text || e.id).filter(Boolean).join(' · ');
const los = async () => {
  try { IOS ? u.xcrun('terminate', 'host.exp.Exponent') : u.beenden(); } catch {}
  await u.warte(800); await (IOS ? require('./auf.cjs')() : u.starten());
  await bis(() => { for (const w of ['Continue', 'Close']) { const k = !IOS && alleE().find((e) => e.text === w); if (k) xy(k.x, k.y); } return da('bereich-messenger') || da('anmelden-weg-email') || (IOS && da(/E-Mail/)); }, 100); await u.warte(2000);
  if (IOS) { const z = alleE().find((e) => e.text === 'gearshape.fill' && e.y < 200); if (z) { u.axe('swipe', '--start-x', String(z.x), '--start-y', String(z.y), '--end-x', '40', '--end-y', '600', '--duration', '1.2'); await u.warte(600); } }
};
const { lesen, ecken } = require('../../app/test/_of16_medien.cjs');
const POS = JSON.parse(process.env.POS || '{}');
const los16 = async () => { if (!IOS) { u.sh('am', 'force-stop', 'com.google.android.photopicker'); u.sh('input', 'keyevent', '3'); } await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); } };
/** Das Medium in der Systemauswahl; die Auswahl gehört dem System, Lage je Gerät in POS. */
const galerie = async (name) => {
  await tipp('kamera-galerie', 25); await u.warte(3000); if (erlauben()) await u.warte(2500); u.bild('auswahl-' + name);
  const p = POS[name]; if (!p) throw Error('Lage in der Auswahl fehlt: ' + name); xy(...p); await u.warte(2000);
  if (!IOS) { const k = alleE().find((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text)); if (k) { xy(k.x, k.y); await u.warte(1500); } }
};
const oeffnen = async (punkt) => { await tipp('bereich-videos'); await tipp('ansicht-profile'); await tipp('profil-erstellen'); await tipp('erstellen-punkt-' + punkt); await bis(() => da('kamera-galerie'), 25); };
const frei = async (was) => { const e = await bis(() => alleE().find(passt(was)), 15); if (!e) throw Error(was + ' fehlt: ' + text()); return e; };
const NEIN = /^(radio button, )?Nein( |$)/;
const formular = async (wort) => {
  await tipp('formular-beschreibung', 20); await schreibe(wort); if (!IOS) await tastaturZu();
  // Die KI-Frage steht am Ende des Blatts, knapp über Tastatur und Knopf.
  for (let i = 0; i < 12 && !alleE().some((e) => NEIN.test(e.text) && e.y > (IOS ? 150 : 400) && e.y < (IOS ? 440 : 1950)); i++) {
    if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', '380', '--end-x', '200', '--end-y', '160', '--duration', '0.4'); else u.sh('input', 'swipe', '540', '1600', '540', '900', '400'); await u.warte(500);
  }
  await tipp(NEIN); u.bild('formular');
};
const fertigStellen = async (wort) => {
  await tipp('formular-absenden'); const b = await bis(async () => (await sql(`select id, media_url, medien, duration, ki_generiert from posts where user_id='${ICH}' and description='${wort}'`))[0], 60);
  if (!b) throw Error('nicht gespeichert: ' + text());
  const D = process.env.SUPABASE_SERVICE_ROLE_KEY, r = await fetch(`${URL_}/storage/v1/object/media/${b.media_url.split('/media/')[1]}`, { headers: { apikey: D, Authorization: 'Bearer ' + D } });
  const f = path.join(require('node:os').tmpdir(), `of16-${process.env.GERAET}-` + b.media_url.split('/').pop()); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); return [b, f, lesen(f)];
};
const weg = (wort) => sql(`delete from posts where user_id='${ICH}' and description='${wort}' returning id`);
const zieh = async (id, anteil) => { const a = await frei('editor-von'), e = await frei('editor-bis'), g = id === 'editor-von' ? a : e, x2 = g.x + (e.x - a.x) * anteil;
  if (IOS) u.axe('swipe', '--start-x', String(Math.round(g.x)), '--start-y', String(Math.round(g.y)), '--end-x', String(Math.round(x2)), '--end-y', String(Math.round(g.y)), '--duration', '1.2'); else u.sh('input', 'swipe', ...[g.x, g.y, x2, g.y, 1200].map((n) => String(Math.round(n)))); await u.warte(700); };

const G = {
  async foto() {
    const wort = 'OF16 Foto ' + process.env.GERAET; await weg(wort); await oeffnen('post'); await galerie('foto'); await bis(() => da('medium-bearbeiten'), 25); u.bild('foto-aufnahme');
    await tipp('medium-bearbeiten'); await bis(() => da('editor-bild'), 20); await u.warte(1200); u.bild('foto-editor');
    await tipp('editor-drehen'); await tipp('editor-abbrechen'); pruefe('Abbrechen führt zur Aufnahme', await bis(() => da('medium-weiter') && !da('editor-bild')), text());
    await tipp('medium-bearbeiten'); await tipp('editor-drehen', 20); await tipp('editor-format-1:1'); await tipp('editor-filter-warm'); await u.warte(500); u.bild('foto-bearbeitet'); await tipp('editor-fertig');
    pruefe('Übernommen', await bis(() => da('medium-weiter') && !da('editor-bild'), 40), text()); await u.warte(800); u.bild('foto-ergebnis');
    await tipp('medium-weiter'); await bis(() => da('medium-bearbeiten-1'), 15); u.bild('foto-karussell'); pruefe('Karussell kennt die Bearbeitung', da('medium-bearbeitet-1'), text());
    await tipp('medium-bearbeiten-1'); await bis(() => da('editor-bild'), 20); await u.warte(1000); u.bild('foto-karussell-editor');
    if (!IOS) { u.sh('input', 'keyevent', '4'); await u.warte(900); pruefe('Zurück-Taste schließt nur den Editor', da('medium-bearbeiten-1') && !da('editor-bild'), text()); } else await tipp('editor-abbrechen');
    await tipp(/Weiter zur Beschreibung/); await formular(wort); const [b, f, x] = await fertigStellen(wort); const e = ecken(f);
    pruefe('Gespeichert: quadratisch', x.w === x.h && x.w > 600, JSON.stringify(x)); pruefe('Kein Ort im Bild', !x.ort, JSON.stringify(x));
    pruefe('Gedreht: gelb rot blau grün', e === 'gelb rot blau gruen', e); await weg(wort);
  },
  /** Härtester Fall: 48 Megapixel, Filter, Medienqualität „Original“. Die Einstellung kommt danach zurück. */
  async gross() {
    const vorher = (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='medienqualitaet'`))[0]?.wert;
    const setzen = (w) => sql(w == null ? `delete from user_settings where user_id='${ICH}' and schluessel='medienqualitaet' returning 1` : `insert into user_settings(user_id,schluessel,wert) values('${ICH}','medienqualitaet','${w}') on conflict (user_id,schluessel) do update set wert=excluded.wert returning 1`);
    try { await setzen('Original'); await los16(); await G.grossLauf(); } finally { await setzen(vorher); }
  },
  async grossLauf() {
    const wort = 'OF16 Gross ' + process.env.GERAET; await weg(wort); await oeffnen('post'); await galerie('gross'); await tipp('medium-bearbeiten', 40); await tipp('editor-filter-sepia', 40); await tipp('editor-fertig');
    pruefe('48 Megapixel: Filter eingerechnet', await bis(() => da('medium-weiter') && !da('editor-bild'), 60), text()); await u.warte(800); u.bild('gross-ergebnis');
    await tipp('medium-weiter'); await tipp(/Weiter zur Beschreibung/); await formular(wort); const [, , x] = await fertigStellen(wort); pruefe('Gespeichert: 4:3, über 10 Megapixel, nicht leer', x.w * x.h > 10e6 && Math.abs(x.w / x.h - 4 / 3) < 0.02 && x.bytes > 20000, JSON.stringify(x)); await weg(wort);
  },
  /** Rückweg aus dem Formular ohne Verlust; ein unbearbeitetes Video kommt Byte für Byte an. */
  async zurueck() {
    const wort = 'OF16 Rueck ' + process.env.GERAET; await weg(wort); await oeffnen('post'); await galerie('foto'); await tipp('medium-bearbeiten', 30); await tipp('editor-format-1:1', 20); await tipp('editor-fertig'); await bis(() => da('medium-weiter') && !da('editor-bild'), 40);
    await tipp('medium-weiter'); await tipp(/Weiter zur Beschreibung/, 20); await tipp('formular-beschreibung', 20); await schreibe('bleibt stehen');
    if (IOS) await tipp(/^(Zurück|Schließen)$/); else { await tastaturZu(); u.sh('input', 'keyevent', '4'); }
    await u.warte(1200); pruefe('Zurück im Karussell, Bearbeitung noch da', await bis(() => da('medium-bearbeitet-1')), text()); u.bild('zurueck-karussell');
    await tipp(/Weiter zur Beschreibung/); await bis(() => da('formular-beschreibung')); await u.warte(800); u.bild('zurueck-formular'); pruefe('Eingabe noch da', da(/bleibt stehen/), text());
  },
  async original() {
    const wort = 'OF16 Orig ' + process.env.GERAET; await weg(wort); await oeffnen('reels'); await galerie('video'); await tipp('medium-weiter', 40); await formular(wort); const [, f, x] = await fertigStellen(wort);
    // Der Server packt MOV seit jeher in MP4 um (web/server/mov.js); gleich bleiben müssen die kodierten Spuren.
    const h = (d) => ['v', 'a'].map((k) => require('node:child_process').execFileSync('ffmpeg', ['-v', 'error', '-i', d, '-map', '0:' + k, '-c', 'copy', '-f', 'md5', '-']).toString().trim()).join(); pruefe('Unbearbeitet: Bild- und Tonspur unverändert', h(f) === h(process.env.MEDIEN + '/reel.mov'), h(f) + ' ' + h(process.env.MEDIEN + '/reel.mov')); await weg(wort);
  },
  /** Querformat mit einem Video über 50 MB: erst abgelehnt, gekürzt geht es durch. Danach ist das nächste Formular leer. */
  async quer() {
    const wort = 'OF16 Quer ' + process.env.GERAET; await weg(wort); await oeffnen('landscape'); await galerie('schwer'); await tipp('medium-weiter', 60); u.bild('quer-meldung');
    let gemeldet = false; // Android liest die Oberfläche bei laufendem Video langsam, der Hinweis steht nur kurz: bis zu dreimal auslösen.
    for (let i = 0; i < 3 && !gemeldet; i++) { if (i) await tipp('medium-weiter', 20); gemeldet = !!(await bis(() => da(/zu groß \(63 MB[^]*Bearbeiten/), 4)); }
    pruefe('Meldung nennt Größe und Ausweg', gemeldet, text()); await u.warte(1000);
    pruefe('Über 50 MB: kein Formular', !da('formular-beschreibung') && da('medium-weiter'), text()); u.bild('quer-zu-gross');
    await tipp('medium-bearbeiten'); if (!IOS) { await u.warte(6000); xy(540, 900); await u.warte(800); } await bis(() => da('editor-von'), 40); const zeiten = () => alleE().find(passt('editor-zeiten'))?.text; pruefe('Länge gelesen (40 s)', /0:00,0 – 0:40,0/.test(await bis(zeiten)), zeiten());
    await zieh('editor-bis', -0.85); const z = await bis(zeiten); u.bild('quer-schnitt'); const t = Date.now(); await tipp('editor-fertig'); pruefe('63 MB geschnitten', await bis(() => da('medium-weiter') && !da('editor-von'), 90), text()); console.log('       ', z, Date.now() - t, 'ms');
    await tipp('medium-weiter'); await formular(wort); const [b, , x] = await fertigStellen(wort); const ende = z.match(/\d+:\d+,\d/g)[1].split(':'), soll = ende[0] * 60 + Number(ende[1].replace(',', '.'));
    pruefe('Gespeichert: Querformat, gewählte Länge, mit Ton', x.w > x.h && Math.abs(x.sekunden - soll) < 0.3 && x.ton && x.bytes < 50e6, JSON.stringify([z, x, b.duration])); await weg(wort);
    await u.warte(2500); await oeffnen('reels'); await galerie('video'); await tipp('medium-weiter', 40); await bis(() => da('formular-beschreibung')); await u.warte(800); u.bild('quer-naechstes'); pruefe('Nächstes Formular ist leer', !da(new RegExp(wort)), text());
  },
  /** Mehrere Medien am Gerät: je Medium bearbeitet, umgeordnet, veröffentlicht; gemessen an den gespeicherten Dateien. */
  async mehrere() {
    const wort = 'OF16 Mehr ' + process.env.GERAET; await weg(wort); await oeffnen('post'); await galerie('foto'); await tipp('medium-weiter', 30); await tipp(/Bilder und Videos hinzufügen/, 20); await u.warte(3000); u.bild('auswahl-mehr');
    if (!POS.mehr) throw Error('Lage fehlt: mehr'); for (const q of POS.mehr) { xy(...q); await u.warte(700); } u.bild('auswahl-mehr-2');
    if (IOS) xy(...POS.fertig); else { const k = alleE().find((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text)); xy(k.x, k.y); }
    await bis(() => da('medium-bearbeiten-3'), 40); u.bild('mehr-liste');
    await tipp('medium-bearbeiten-1'); await tipp('editor-format-1:1', 20); await tipp('editor-fertig'); await bis(() => da('medium-bearbeitet-1') && !da('editor-bild'), 40);
    const vid = [2, 3].find((n) => da(new RegExp(`^${n}\\. Video`))); if (!vid) throw Error('kein Video in der Liste: ' + text());
    await tipp('medium-bearbeiten-' + vid); if (!IOS) { await u.warte(6000); xy(540, 900); await u.warte(800); } await tipp('editor-ton', 30); await tipp('editor-fertig'); await bis(() => da('medium-bearbeitet-' + vid) && !da('editor-ton'), 60);
    // Medium 1 (quadratisch) nach hinten: Die Bearbeitung muss mitwandern.
    await tipp(/^Medium 1 nach hinten/); await u.warte(500); pruefe('Bearbeitung wandert mit', da('medium-bearbeitet-2'), text()); u.bild('mehr-umgeordnet');
    await tipp(/Weiter zur Beschreibung/); await formular(wort); const [b] = await fertigStellen(wort); const D = process.env.SUPABASE_SERVICE_ROLE_KEY, x = [];
    for (const m of b.medien) { const r = await fetch(`${URL_}/storage/v1/object/media/${m.url.split('/media/')[1]}`, { headers: { apikey: D, Authorization: 'Bearer ' + D } }), f = path.join(require('node:os').tmpdir(), `of16-${process.env.GERAET}-${m.url.split('/').pop()}`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); x.push({ typ: m.typ, ...lesen(f) }); }
    const v = x.filter((m) => m.typ === 'video'); pruefe('Drei Medien, das quadratische an zweiter Stelle', x.length === 3 && x[1].typ === 'image' && x[1].w === x[1].h && !x.some((m, i) => i !== 1 && m.w === m.h), JSON.stringify(x)); pruefe('Video ohne Tonspur, nichts mit Ort', v.length === 1 && !v[0].ton && !x.some((m) => m.ort), JSON.stringify(x)); await weg(wort);
  },
  /** Anzeige eines Karussells aus Bild, Bild, Video im eigenen Profil; Beleg per Bild (karussell-1 bis -3). */
  async karussell() {
    const wort = 'OF16 Schau ' + process.env.GERAET, D = process.env.SUPABASE_SERVICE_ROLE_KEY, kopf = { apikey: D, Authorization: 'Bearer ' + D }, dateien = []; await weg(wort);
    const lege = async (f, typ) => { const n = `posts/${ICH}-of16-${require('node:crypto').randomUUID()}${path.extname(f)}`; const r = await fetch(`${URL_}/storage/v1/object/media/${n}`, { method: 'POST', headers: { ...kopf, 'Content-Type': typ }, body: fs.readFileSync(f) }); if (!r.ok) throw Error(await r.text()); dateien.push(n); return `${URL_}/storage/v1/object/public/media/${n}`; };
    try {
      const M = process.env.MEDIEN, a = await lege(M + '/hoch.jpg', 'image/jpeg'), q = await lege(M + '/quer.jpg', 'image/jpeg'), v = await lege(path.join(__dirname, '../../app/test/_testvideo.mp4'), 'video/mp4');
      await sql(`insert into posts(user_id,kind,description,media_url,medien) values('${ICH}','post','${wort}','${a}','${JSON.stringify([{ url: a, typ: 'image' }, { url: q, typ: 'image' }, { url: v, typ: 'video' }])}'::jsonb) returning id`);
      await los16(); await tipp('bereich-videos'); await tipp('ansicht-profile'); await u.warte(2500); u.bild('karussell-profil');
      if (!POS.kachel) throw Error('Lage der ersten Kachel fehlt'); xy(...POS.kachel); await u.warte(2500);
      pruefe('Karussell offen', await bis(() => da(/Nächstes Medium/)), text()); u.bild('karussell-1');
      await tipp(/Nächstes Medium/); await u.warte(1200); u.bild('karussell-2'); await tipp(/Nächstes Medium/); await u.warte(1800); u.bild('karussell-3'); pruefe('Drittes Medium: Video mit Abspielen', da(/Video abspielen/), text());
    } finally { await weg(wort); if (dateien.length) await fetch(`${URL_}/storage/v1/object/media`, { method: 'DELETE', headers: { ...kopf, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: dateien }) }); }
  },
  async video() {
    const wort = 'OF16 Reel ' + process.env.GERAET; await weg(wort); await oeffnen('reels'); await galerie('video'); await tipp('medium-bearbeiten', 30); if (!IOS) { await u.warte(6000); xy(540, 900); await u.warte(800); } await bis(() => da('editor-von') && !da(/^0:00,0 – 0:00,0/), 30); await u.warte(1500); u.bild('video-editor');
    const zeiten = () => alleE().find(passt('editor-zeiten'))?.text; const anfang = await bis(zeiten); pruefe('Länge gelesen (12 s)', /0:00,0 – 0:12,0/.test(anfang), anfang);
    await zieh('editor-von', 0.27); await zieh('editor-bis', -0.4); const z = await bis(zeiten); pruefe('Anfang rastet auf eine volle Sekunde ein', /^0:0[2-4],0 – /.test(z), z);
    await tipp('editor-ton'); await u.warte(500); u.bild('video-schnitt'); await tipp('editor-fertig'); pruefe('Geschnitten', await bis(() => da('medium-weiter') && !da('editor-von'), 60), text()); await u.warte(1500); u.bild('video-ergebnis');
    await tipp('medium-weiter'); await formular(wort); const [b, , x] = await fertigStellen(wort); const [a, e] = z.match(/\d+:\d+,\d/g).map((t) => { const [m, s] = t.split(':'); return m * 60 + Number(s.replace(',', '.')); });
    pruefe('Gespeichert: gewählte Länge, ohne Ton, hochkant, ohne Ort', Math.abs(x.sekunden - (e - a)) < 0.3 && !x.ton && x.h > x.w && !x.ort, JSON.stringify([z, x])); pruefe('Länge am Beitrag', b.duration === `0:0${Math.floor(x.sekunden)}`, b.duration + ' ' + x.sekunden);
    if (!IOS) await u.warte(1500); u.bild('video-veroeffentlicht'); await weg(wort);
  },
};
(async () => {
  for (const n of (process.env.NUR || 'foto,gross,video').split(',')) { console.log('\n' + n); const t = Date.now(); try { await los16(); await G[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); u.bild('abbruch-' + n); } console.log(`  (${Math.round((Date.now() - t) / 1000)} s)`); }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
