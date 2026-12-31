/**
 * OF Allein 25 am Gerät (lokale Supabase): GERAET=ios|android NUR=sprung,filter RUNDEN=8 AM_PLATZ=3, gestartet über geraet.sh.
 * sprung: Kachel im Profil antippen, der Feed muss an genau diesem Beitrag stehen. Zurück und die nächste, ohne Neustart der App.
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
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + String(z).replace(/\s+/g, ' ').slice(0, 2500)}`); };
const alleE = IOS ? () => {
  const aus = []; const lauf = (xs) => { for (const k of xs) { const f = k.frame || {}; if (f.width > 0 && f.height > 0) aus.push({ id: k.AXUniqueId || '', text: [k.AXLabel, k.AXValue].filter(Boolean).join(' '), typ: k.type, x: f.x + f.width / 2, y: f.y + f.height / 2, b: f.width, h: f.height }); lauf(k.children || []); } };
  lauf(JSON.parse(u.axe('describe-ui'))); return aus.filter((e) => e.y > 0 && e.y < 860 && e.typ !== 'Application');
} : () => u.elemente().map((e) => ({ ...e, text: `${e.text} ${e.info}`.trim() }));
const passt = (was) => was instanceof RegExp ? (e) => was.test(e.text) : (e) => e.id === was;
const da = (was) => { try { return alleE().some(passt(was)); } catch { return false; } };
const bis = async (f, sek = 15) => { const ende = Date.now() + sek * 1000; for (;;) { const w = await f(); if (w || Date.now() > ende) return w; await u.warte(400); } };
const xy = (x, y) => IOS ? u.axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12') : u.sh('input', 'tap', String(Math.round(x)), String(Math.round(y)));
const erlauben = () => { const k = alleE().find((e) => IOS ? e.typ === 'Button' && /^(Erlauben|Vollen Zugriff erlauben|Zugriff auf alle Fotos erlauben|Allow|OK)$/.test(e.text) : /permission_allow|android:id\/button1/.test(e.id)); if (k) xy(k.x, k.y); return !!k; };
const tipp = async (was, sek = 15, wahl = 'pop') => { const e = await bis(() => { try { const t = alleE().filter(passt(was))[wahl](); if (!t) erlauben(); return t; } catch { return null; } }, sek); if (!e) throw Error(`${was} fehlt: ${alleE().map((x) => x.id || x.text).filter(Boolean).join(' · ')}`); xy(e.x, e.y); await u.warte(800); return e; };
const rolle = async (was, n = 20, bis_ = 0.85) => { const m = IOS ? 860 : 2400; for (let i = 0; i < n; i++) { if (alleE().some((x) => passt(was)(x) && x.y > m * 0.15 && x.y < m * bis_)) return; /* zweite Hälfte wieder hinauf: das Ziel kann oberhalb liegen */ const [y1, y2] = i < n / 2 ? [0.71, 0.42] : [0.42, 0.71]; if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', String(Math.round(y1 * m)), '--end-x', '200', '--end-y', String(Math.round(y2 * m)), '--duration', '0.8'); else u.sh('input', 'swipe', '540', String(Math.round(y1 * m)), '540', String(Math.round(y2 * m)), '500'); await u.warte(600); } throw Error(`${was} nicht erblättert: ${alleE().filter((x) => x.id || x.text).map((x) => `${x.id || x.text}@${Math.round(x.y)}`).join(' · ')}`); };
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
/** Tippt die Profilzeile an: die kleinste passende Fläche, die erste kann die ganze Liste sein. */
const profilAuf = async (z) => {
  const H = IOS ? 860 : 2400; await rolle(z); await u.warte(900);
  const e = alleE().filter((x) => passt(z)(x) && x.y > H * 0.15 && x.y < H * 0.85).map((x) => ({ ...x, flaeche: (x.b ?? x.x2 - x.x1) * (x.h ?? x.y2 - x.y1) })).sort((a, b) => a.flaeche - b.flaeche)[0]; console.log('  Zeile', JSON.stringify(e));
  xy(e.x, e.y); if (!(await bis(() => da('profil-folgen')))) throw Error('Profil nicht offen: ' + text());
};
const suche = async (wort) => { await tipp('bereich-videos'); await tipp('ansicht-search'); await tipp('suche-feld'); await schreibe(wort); await tastaturZu(); };



const { randomUUID } = require('node:crypto'), { execFileSync } = require('node:child_process');
const FARBE = path.join(__dirname, 'medien/farbe');
const messe = (datei, ...teil) => JSON.parse(execFileSync('python3', [path.join(__dirname, 'farbe.py'), datei, ...teil.map(String)], { encoding: 'utf8' }));
const aufBild = (name, ...teil) => { u.bild(name); return messe(path.join(__dirname, IOS ? 'ios' : 'android', name + '.png'), ...teil); };
const lade = async (art, wer) => { const D = process.env.SUPABASE_SERVICE_ROLE_KEY, pfad = `stories/${wer}-of25-${randomUUID()}.${art === 'video' ? 'mp4' : 'png'}`, kopf = { apikey: D, Authorization: 'Bearer ' + D }, url = `${URL_}/storage/v1/object/media/${pfad}`;
  const r = await fetch(url, { method: 'POST', headers: { ...kopf, 'Content-Type': art === 'video' ? 'video/mp4' : 'image/png' }, body: fs.readFileSync(art === 'quer' ? path.join(__dirname, 'medien/quer.png') : `${FARBE}.${art === 'video' ? 'mp4' : 'png'}`) }); if (!r.ok) throw Error(await r.text());
  return { url: `${URL_}/storage/v1/object/public/media/${pfad}`, weg: () => fetch(url, { method: 'DELETE', headers: kopf }) }; };
/** Grau heißt: kein Kanal weicht nennenswert ab, und die drei Farbstreifen bleiben als Helligkeiten zu unterscheiden. */
const grau = (m) => m.abstand <= 12 && m.toene.length >= 2;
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
  const f = path.join(require('node:os').tmpdir(), `of16-${process.env.GERAET}-` + b.media_url.split('/').pop()); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); return [b, f, null];
};
const WEG_ZURUECK = async () => { if (!IOS) u.sh('input', 'keyevent', '4'); else await tipp('feed-zurueck'); };
const G = {
  async sprung() {
    const wort = 'OF25 Sprung ' + process.env.GERAET; const weg = () => sql(`delete from posts where user_id='${DU}' and description like '${wort}%' returning id`);
    const H = IOS ? 860 : 2400, kacheln = (process.env.KACHELN || '2,9,5,2,12,2').split(',').map(Number);
    // Beantwortete Kontaktfrage: Die Vorschläge fehlen, bis sie geladen sind, und schieben dann alles darunter weg.
    const alt = await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='kontakteAbgleich'`);
    try {
      await sql(`insert into user_settings(user_id,schluessel,wert) values('${ICH}','kontakteAbgleich','aus') on conflict (user_id,schluessel) do update set wert='aus' returning wert`);
      await weg(); const ids = (await sql(`with n as (insert into posts(user_id,kind,description,created_at) select '${DU}','post','${wort} '||i||repeat(' und noch ein Satz dazu', (i*7)%12), now()-(i||' minutes')::interval from generate_series(1,18) i returning id, created_at) select id from n order by created_at desc`)).map((x) => x.id);
      const [{ handle }] = await sql(`select handle from profiles where id='${DU}'`);
      await los(); await suche(handle.slice(1)); await profilAuf(new RegExp('(^|\\s)' + handle + '(\\s|$)')); await u.warte(1200);
      for (let r = 1; r <= Number(process.env.RUNDEN || 8); r++) {
        const n = kacheln[(r - 1) % kacheln.length], id = ids[n];
        for (let v = 0; v < 3; v++) { await rolle('profil-kachel-' + id, 14, 0.94); await u.warte(700); await tipp('profil-kachel-' + id); if (!da('profil-kachel-' + id)) break; console.log('     Tipp ging daneben, noch einmal'); }
        await u.warte(3200); const a = alleE(), oben = a.filter((x) => /^beitrag-mehr-/.test(x.id)).map((x) => `${ids.indexOf(x.id.slice(13)) + 1}@${Math.round(x.y)}`).join(' '), e = a.find((x) => x.id === 'beitrag-mehr-' + id);
        const gut2 = e && e.y > H * 0.05 && e.y < H * 0.4; pruefe(`Runde ${r}, Kachel ${n + 1}`, gut2, oben || text().slice(0, 300)); if (gut2) console.log('     ' + oben); else { u.bild('sprung-rot-' + r); console.log('ZEIT', Date.now() % 1e6); }
        await WEG_ZURUECK(); if (!(await bis(() => da('profil-folgen') || alleE().some((x) => /^profil-kachel-/.test(x.id)), 10))) throw Error('nicht zurück im Profil: ' + text());
      }
    } finally { await weg(); await sql(alt.length ? `update user_settings set wert='${alt[0].wert}' where user_id='${ICH}' and schluessel='kontakteAbgleich' returning wert` : `delete from user_settings where user_id='${ICH}' and schluessel='kontakteAbgleich' returning wert`); }
  },
  /** Story mit S/W: Foto und Video im Betrachter ohne Farbe, ohne Filter bunt (Gegenprobe). */
  async filter() {
    for (const [art, filter] of (process.env.QUER ? [['quer', 'sw']] : [['image', 'sw'], ['video', 'sw'], ['image', 'keiner'], ['quer', 'sw']])) {
      const sid = randomUUID(), m = await lade(art, ICH), andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`);
      try {
        if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
        await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,overlays,created_at,expires_at) values('${sid}','${ICH}','${m.url}','${art === 'quer' ? 'image' : art}','',true,false,'${JSON.stringify({ filter, texte: [], markiert: [] })}',now(),now()+interval '20 hours') returning id`);
        await los(); await tipp('bereich-videos'); await tipp('ansicht-home'); await tipp('story-' + sid, 25); await u.warte(1500);
        const f = aufBild(`story-${art}-${filter}`); if (art === 'quer') { const rand = messe(path.join(__dirname, IOS ? 'ios' : 'android', 'story-quer-sw.png'), 0.3, 0.24, 0.7, 0.3); pruefe('Querformat mit S/W: Der freie Rand bleibt schwarz', rand.toene.every((t) => t < 20), JSON.stringify(rand)); } const n = `Story ${art} ${filter}: ${filter === 'sw' ? 'keine Farbe, Helligkeiten bleiben' : 'bunt'}`; pruefe(n, filter === 'sw' ? grau(f) : f.abstand > 100, JSON.stringify(f)); console.log('     ' + JSON.stringify(f));
      } finally { await sql(`delete from stories where id='${sid}' returning id`); await m.weg(); for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`); }
    }
  },
  /** Editor und gespeichertes Bild: Vorschau und hochgeladene Datei ohne Farbe. farbe.png ist das neueste Bild der Galerie. */
  async brennen() {
    const wort = 'OF25 Foto ' + (IOS ? 'Eins' : 'Zwei'), weg = () => sql(`delete from posts where user_id='${ICH}' and description='${wort}' returning id`); await weg();
    try {
      if (!IOS) { u.sh('am', 'force-stop', 'com.google.android.photopicker'); u.sh('input', 'keyevent', '3'); } await los(); await oeffnen('post'); await tipp('kamera-galerie', 25); await u.warte(3000); if (erlauben()) await u.warte(2500); u.bild('auswahl');
      if (IOS) xy(66, 360); else { const e = alleE().filter((x) => /^(Photo taken|Foto)/.test(x.info)).sort((a, b) => a.y - b.y || a.x - b.x)[0]; if (!e) throw Error('Auswahl: ' + u.liste()); xy(e.x, e.y); }
      await u.warte(2000); if (!IOS) { const k = alleE().find((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text)); if (k) { xy(k.x, k.y); await u.warte(1500); } }
      await tipp('medium-bearbeiten', 25); await bis(() => da('editor-bild'), 20); await u.warte(1200); const e0 = aufBild('editor-vorher', 0.35, 0.25, 0.65, 0.6); pruefe('Editor vorher bunt', e0.abstand > 100, JSON.stringify(e0));
      await tipp('editor-filter-sw'); await u.warte(500); const e1 = aufBild('editor-sw', 0.35, 0.25, 0.65, 0.6); pruefe('Editor S/W: Vorschau ohne Farbe', grau(e1), JSON.stringify(e1));
      await tipp('editor-fertig'); pruefe('Übernommen', await bis(() => da('medium-weiter') && !da('editor-bild'), 40), text()); await u.warte(800); const e2 = aufBild('ergebnis', 0.35, 0.25, 0.65, 0.6); pruefe('Ergebnis ohne Farbe', grau(e2), JSON.stringify(e2));
      await tipp('medium-weiter'); await tipp(/Weiter zur Beschreibung/, 20); await formular(wort); const [, f] = await fertigStellen(wort), g = messe(f, 0.3, 0.05, 0.7, 0.95); pruefe('Gespeicherte Datei ohne Farbe, Helligkeiten bleiben', grau(g), JSON.stringify(g)); console.log('     ' + JSON.stringify([e1, e2, g]));
    } finally { await weg(); }
  },
  /** Reels teilen den Sprung mit dem Feed: jede Zeile füllt das Bild. */
  async reel() {
    const wort = 'OF25 Reel ' + (IOS ? 'Eins' : 'Zwei'), weg = () => sql(`delete from posts where user_id='${DU}' and description like '${wort}%' returning id`), H = IOS ? 860 : 2400; await weg();
    try {
      const ids = (await sql(`with n as (insert into posts(user_id,kind,description,created_at) select '${DU}','reel','${wort} '||i, now()-(i||' minutes')::interval from generate_series(1,18) i returning id, created_at) select id from n order by created_at desc`)).map((x) => x.id), [{ handle }] = await sql(`select handle from profiles where id='${DU}'`);
      await los(); await suche(handle.slice(1)); await profilAuf(new RegExp('(^|\\s)' + handle + '(\\s|$)')); await u.warte(1200);
      for (const n of [2, 9, 16]) {
        const id = ids[n]; for (let v = 0; v < 3; v++) { await rolle('profil-kachel-' + id, 14, 0.94); await u.warte(700); await tipp('profil-kachel-' + id); if (!da('profil-kachel-' + id)) break; }
        await u.warte(2500); const e = alleE().find((x) => x.id === 'video-mehr-' + id); pruefe(`Reel ${n + 1} steht im Bild`, e && e.y > H * 0.3 && e.y < H, text().slice(0, 300)); if (n === 9) u.bild('reel'); await WEG_ZURUECK(); await bis(() => da('profil-folgen') || alleE().some((x) => /^profil-kachel-/.test(x.id)), 10);
      }
    } finally { await weg(); }
  },
  /** Insight mit S/W beim Empfänger, Foto und Video. */
  async insight() {
    const alt = (await sql(`select public.zweierchat('${ICH}','${DU}','messenger') c`))[0].c, chat = alt ?? randomUUID();
    try {
      if (!alt) { await sql(`insert into chats(id,name,created_by,bereich) values('${chat}','OF25','${DU}','messenger') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${chat}','${ICH}'),('${chat}','${DU}') returning chat_id`); await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${DU}','Hallo') returning id`); }
      for (const art of ['image', 'video']) {
        const iid = randomUUID(), m = await lade(art, DU);
        try {
          await sql(`insert into insights(id,sender_id,media_url,media_type,filter,einmal,created_at,ablauf_at) values('${iid}','${DU}','${m.url}','${art}','sw',false,now(),now()+interval '1 hour') returning id`); await sql(`insert into insight_recipients(insight_id,user_id) values('${iid}','${ICH}') returning insight_id`);
          await los(); await tipp('bereich-messenger'); await rolle('insight-' + chat); await tipp('insight-' + chat); await u.warte(2500);
          const f = aufBild('insight-' + art); pruefe(`Insight ${art} S/W: keine Farbe, Helligkeiten bleiben`, grau(f), JSON.stringify(f)); console.log('     ' + JSON.stringify(f));
        } finally { await sql(`delete from insights where id='${iid}' returning id`); await m.weg(); }
      }
    } finally { if (!alt) await sql(`delete from chats where id='${chat}' returning id`); }
  },
  /** Laufender Sucher: Dort bleibt die Tönung, das Bild darf nicht hinter einer deckenden Fläche verschwinden. */
  async sucher() {
    if (IOS) { console.log('  der Simulator hat keine Kamera'); return; }
    await los(); await tipp('bereich-messenger'); await tipp('ansicht-camera'); await bis(() => da('kamera-ausloeser'), 25); await u.warte(2500); const vor = aufBild('sucher-ohne', 0.1, 0.25, 0.9, 0.6);
    await tipp('kamera-einstellungen'); await tipp('kamera-stil-sw'); await tipp('kamera-feld-zu'); await u.warte(800); const mit = aufBild('sucher-sw', 0.1, 0.25, 0.9, 0.6); pruefe('Sucher mit S/W: Bild bleibt zu sehen', mit.toene.length >= 2, JSON.stringify([vor, mit]));
    // Fotos der Emulatorkamera sind auch am Basisstand und ohne Filter schwarz; die Vorschau danach prüft „galerie“.
  },
  /** Kamera im Messenger mit S/W, Bild aus der Galerie: dieselbe Vorschau wie nach einer Aufnahme, hier liegt der Filter noch lebend darüber. */
  async galerie() {
    if (!IOS) { u.sh('am', 'force-stop', 'com.google.android.photopicker'); u.sh('input', 'keyevent', '3'); }
    for (const stil of ['keiner', 'sw']) {
      await los(); await tipp('bereich-messenger'); await tipp('ansicht-camera'); await u.warte(2500); if (erlauben()) await u.warte(1500);
      await tipp('kamera-einstellungen'); await tipp('kamera-stil-' + stil); await tipp('kamera-feld-zu'); await u.warte(500);
      await tipp('kamera-galerie', 25); await u.warte(3000); if (erlauben()) await u.warte(2500);
      if (IOS) xy(66, 360); else { const e = alleE().filter((x) => /^(Photo taken|Foto)/.test(x.info)).sort((a, b) => a.y - b.y || a.x - b.x)[0]; if (!e) throw Error('Auswahl: ' + u.liste()); xy(e.x, e.y); }
      await u.warte(2000); if (!IOS) { const k = alleE().find((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text)); if (k) { xy(k.x, k.y); await u.warte(1500); } }
      if (!(await bis(() => da('medium-weiter'), 25))) throw Error('keine Vorschau: ' + text()); await u.warte(2000);
      const f = aufBild('galerie-' + stil, 0.35, 0.3, 0.65, 0.6); pruefe(`Vorschau ${stil}: ${stil === 'sw' ? 'keine Farbe, Helligkeiten bleiben' : 'bunt'}`, stil === 'sw' ? grau(f) : f.abstand > 100, JSON.stringify(f)); console.log('     ' + JSON.stringify(f)); await tipp('medium-verwerfen');
    }
  },
  /** S/W-Video aus der Galerie als Insight: Der Sendedialog zeigt es, ohne Farbe. farbe.mp4 ist das neueste Medium. */
  async dialog() {
    if (!IOS) { u.sh('am', 'force-stop', 'com.google.android.photopicker'); u.sh('input', 'keyevent', '3'); }
    await los(); await tipp('bereich-messenger'); await tipp('ansicht-camera'); await u.warte(2500); if (erlauben()) await u.warte(1500);
    await tipp('kamera-modus'); await tipp('kamera-modus-video'); await u.warte(500); await tipp('kamera-einstellungen'); await tipp('kamera-stil-sw'); await tipp('kamera-feld-zu'); await u.warte(500); await tipp('kamera-galerie', 25); await u.warte(3000); if (erlauben()) await u.warte(2500); u.bild('dialog-auswahl');
    if (IOS) xy(66, 360); else { const e = alleE().filter((x) => /^Video taken/.test(x.info)).sort((a, b) => a.y - b.y || a.x - b.x)[Number(process.env.PLATZ_IM_RASTER || 0)]; if (!e) throw Error('Auswahl: ' + u.liste()); xy(e.x, e.y); }
    await u.warte(2000); if (!IOS) { const k = alleE().find((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text)); if (k) { xy(k.x, k.y); await u.warte(1500); } }
    if (!(await bis(() => da('medium-weiter'), 40))) throw Error('keine Vorschau: ' + text()); await tipp('medium-weiter'); await tipp('ziel-insight'); await u.warte(3000); u.bild('dialog'); console.log('     ' + text().slice(0, 300));
  },
  /** Unterthema öffnen: keine leere Fläche, danach der Verlauf am Ende. Ein Bild kurz nach dem Tipp, eins danach. */
  async verlauf() {
    const C = randomUUID(), K = randomUUID();
    try {
      await sql(`insert into communities(id,name,created_by) values('${C}','OF25 Lang','${DU}') returning id`); await sql(`insert into community_members(community_id,user_id) values('${C}','${ICH}'),('${C}','${DU}') on conflict do nothing returning user_id`); await sql(`insert into community_channels(id,community_id,name,slug) values('${K}','${C}','runde','runde') returning id`);
      const [z] = await sql(`with n as (insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${K}','${DU}','Z'||i||repeat(' Wort', (i*37)%60), now()-(i||' minutes')::interval from generate_series(1,300) i returning id, created_at) select id from n order by created_at desc limit 1`);
      await los(); await tipp('bereich-communities'); await tipp('suche-feld'); await u.warte(900); if (IOS) require('./ios-tippen.cjs').tippen('OF25'); else u.text('OF25'); await u.warte(1500); if (!IOS && /mInputShown=true/.test(u.sh('dumpsys', 'input_method'))) u.sh('input', 'keyevent', '4'); await u.warte(700); u.bild('verlauf-suche'); await tipp('community-' + C); await u.warte(800); if (!da('unterthema-' + K) && da('community-' + C)) await tipp('community-' + C); await bis(() => da('unterthema-' + K), 20); await tipp('unterthema-' + K); u.bild('verlauf-frueh'); await u.warte(5000); u.bild('verlauf');
      const e = alleE().find((x) => x.id === 'nachricht-' + z.id); pruefe('Verlauf steht am Ende', !!e || /Z1( |$)/.test(text()), text().slice(-300)); pruefe('Ladeanzeige ist weg', !da('verlauf-laedt'));
    } finally { await sql(`delete from communities where id='${C}' returning id`); }
  },
};
(async () => {
  try {
    await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); }
    for (const n of (process.env.NUR || Object.keys(G).join(',')).split(',')) { console.log(n); try { await G[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { u.bild('abbruch-' + n); } catch {} await los(); } }
  } catch (e) { pruefe('Start', false, e.message); try { u.bild('abbruch'); } catch {} }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
