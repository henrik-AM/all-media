/**
 * OF Allein 15 auf dem Gerät (lokale Supabase): GERAET=ios|android, NUR=story,austragen,video,live,sofort,zuschauer,feed,storysuche,freunde.
 * Echter Upload: Metro mit EXPO_PUBLIC_WEB_URL auf den Prüfserver ohne Bunny (Dateien im lokalen Speicher).
 * iPhone-Simulator hat keine Kamera (Galerie), der Emulator nimmt mit der nachgebildeten Kamera auf.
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
const rolle = async (was, n = 20, bis_ = 0.85) => { const m = IOS ? 860 : 2400; for (let i = 0; i < n; i++) { if (alleE().some((x) => passt(was)(x) && x.y > m * 0.15 && x.y < m * bis_)) return; if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', '620', '--end-x', '200', '--end-y', '340', '--duration', '0.8'); else u.sh('input', 'swipe', '540', '1700', '540', '1000', '500'); await u.warte(600); } throw Error(`${was} nicht erblättert: ${alleE().filter((x) => x.id || x.text).map((x) => `${x.id || x.text}@${Math.round(x.y)}`).join(' · ')}`); };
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
let jwt; const partner = async (name, werte) => {
  jwt ??= (await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: K.partner, password: TESTKONTO_PASS, gotrue_meta_security: { captcha_token: 'lokal' } }) })).json()).access_token;
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: JSON.stringify(werte) });
  const roh = await r.text(), d = roh ? JSON.parse(roh) : null; if (!r.ok) throw Error(name + ' ' + JSON.stringify(d)); return d;
};
/** Tippt die Profilzeile an: die kleinste passende Fläche, die erste kann die ganze Liste sein. */
const profilAuf = async (z) => {
  const H = IOS ? 860 : 2400; await rolle(z); await u.warte(900);
  const e = alleE().filter((x) => passt(z)(x) && x.y > H * 0.15 && x.y < H * 0.85).map((x) => ({ ...x, flaeche: (x.b ?? x.x2 - x.x1) * (x.h ?? x.y2 - x.y1) })).sort((a, b) => a.flaeche - b.flaeche)[0]; console.log('  Zeile', JSON.stringify(e));
  xy(e.x, e.y); if (!(await bis(() => da('profil-folgen')))) throw Error('Profil nicht offen: ' + text());
};
const suche = async (wort) => { await tipp('bereich-videos'); await tipp('ansicht-search'); await tipp('suche-feld'); await schreibe(wort); await tastaturZu(); };

/** Android: Die Sendeuhr tickt jede Sekunde, uiautomator liefert deshalb nie eine Ansicht. Tippen nach Bild (1080x2400), Belege aus Datenbank und Bildern. */
async function liveNachBild(pid) {
  const P = JSON.parse(process.env.PUNKTE || '{"start":[540,1978],"frage":[540,1592],"a0":[540,1063],"a1":[540,1205],"senden":[540,1406],"ende":[540,2236]}'); u.bild('live-1'); if (!P.start) return;
  xy(...P.start); await u.warte(1500); u.bild('live-2'); if (!P.frage) return;
  xy(...P.frage); await schreibe('Welche Farbe'); u.bild('live-3'); if (!P.a0) return;
  xy(...P.a0); await schreibe('Rot'); u.bild('live-4'); if (!P.a1) return; xy(...P.a1); await schreibe('Blau'); u.bild('live-blatt'); if (!P.senden) return; xy(...P.senden);
  const uid = await bis(async () => (await sql(`select id from stream_umfragen where post_id='${pid}'`))[0]?.id); pruefe('Abstimmung gestartet', uid); await u.warte(1200); u.bild('live-laeuft');
  await partner('stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: 1 }); await u.warte(5000); u.bild('live-stand'); if (!P.ende) return; xy(...P.ende);
  pruefe('Mit der Sendung geschlossen', await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where id='${uid}' and beendet_am is not null`)) === 1)); await u.warte(800); u.bild('live-ende');
  await tipp(/^Als Video veröffentlichen/); pruefe('Danach gelöscht, App reagiert', await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where id='${uid}'`)) === 0) && await bis(() => da('bereich-videos')), text());
}

const G = {
  async story() {
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`); let sid;
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      await los(); await tipp('bereich-videos'); await tipp('ansicht-home'); await tipp('story-neu');
      if (IOS) { await bis(() => da('kamera-galerie') || da(/Galerie/), 20); await tipp(da('kamera-galerie') ? 'kamera-galerie' : /Galerie/); await u.warte(3000); if (erlauben()) await u.warte(2500); xy(66, 360); await u.warte(2500); }
      else { await tipp('kamera-ausloeser', 30); await u.warte(2500); }
      // Der Android-Weg (und die Galerie) zeigt die Aufnahme erst zum Ansehen.
      await bis(() => da('medium-weiter') || da('story-ziel-videos'), 25); if (da('medium-weiter')) await tipp('medium-weiter');
      await bis(() => da('story-ziel-videos'), 25); u.bild('story-neu'); await tipp('story-ziel-videos');
      const s = await bis(async () => (await sql(`select id, media_url, media_type, expires_at::text ablauf from stories where user_id='${ICH}' and created_at > now()-interval '2 minutes' and expires_at > now()`))[0], 40);
      if (!s) throw Error('Story nicht gespeichert: ' + text()); sid = s.id;
      const pfad = s.media_url.split('/media/')[1]; pruefe('Echter Upload: Datei liegt im Speicher', (await zahl(`select count(*)::int n from storage.objects where bucket_id='media' and name='${pfad}'`)) === 1, s.media_url);
      await u.warte(2500); await tipp('story-' + sid, 25); await u.warte(1500);
      // Android: Solange der Zeitbalken läuft, liefert uiautomator keine Ansicht. „Mehr“ sitzt oben rechts (Bild story-tipp), das Menü hält an.
      if (!IOS) { u.bild('story-tipp'); xy(1016, 251); await u.warte(900); }
      if (IOS) await tipp(/^Mehr$/); pruefe('Punkt „Story bearbeiten“', await bis(() => da('story-option-bearbeiten')), text()); u.bild('story-menue'); await tipp('story-option-bearbeiten');
      await bis(() => da('story-speichern')); await tipp(/^Text hinzufügen/); await bis(() => da(/^Story-Text/)); await schreibe('Nachgetragen'); await u.warte(2500); u.bild('story-text'); await tipp(/^Fertig$/);
      await tipp(/^Filter$/); await tipp(/^Filter Warm/); await tipp(/^Filter$/); u.bild('story-editor');
      if (IOS) await tipp('story-zurueck'); else { u.sh('input', 'keyevent', '4'); await u.warte(900); }
      pruefe(IOS ? 'Zurück mit Änderung fragt nach' : 'Android-Zurück mit Änderung fragt nach', await bis(() => da('aktion-weg') || da(/verwerfen/i)), text()); u.bild('story-frage');
      if (IOS) { const h = alleE().find((e) => /Abbrechen|Weiter bearbeiten/.test(e.text)); if (h) xy(h.x, h.y); else xy(200, 120); } else u.sh('input', 'keyevent', '4'); await u.warte(900);
      await tipp('story-speichern');
      // „Bearbeitet“ steckt im Autorenknopf (eine Bedienhilfe-Einheit), darum Beleg per Bild.
      await u.warte(300); u.bild('story-danach'); console.log('     Betrachter danach: Bild story-danach ansehen');
      const n = await bis(async () => { const [x] = await sql(`select overlays, media_url, expires_at::text ablauf, bearbeitet_am from stories where id='${sid}'`); return x.bearbeitet_am && x; }, 20);
      pruefe('Gespeichert: Text und Filter, Medium und Ablauf gleich', n && n.overlays.texte?.[0]?.text === 'Nachgetragen' && n.overlays.filter === 'warm' && n.media_url === s.media_url && n.ablauf === s.ablauf, JSON.stringify(n));
      // Die Story liefe sonst in die der anderen weiter.
      await los();
    } finally { if (sid) await sql(`delete from stories where id='${sid}' returning id`); for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`); }
  },
  /** Fremde Story mit eigenem Schild: „Meine Markierung entfernen“ (Android: Punkt „Mehr“ nach Bild, wie in story). */
  async austragen() {
    const sid = require('node:crypto').randomUUID(), pfad = `stories/${DU}-of15-${sid}.png`, D = process.env.SUPABASE_SERVICE_ROLE_KEY, kopf = { apikey: D, Authorization: 'Bearer ' + D };
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${DU}' and expires_at > now()`), folge = await sql(`select angenommen from follows where follower_id='${ICH}' and followee_id='${DU}'`);
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      await sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
      const r = await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, '../../app/assets/icon.png')) }); if (!r.ok) throw Error(await r.text());
      await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${sid}','${DU}','${URL_}/storage/v1/object/public/media/${pfad}','image','',true,false,now(),now()+interval '20 hours') returning id`);
      await partner('story_bearbeiten', { p_story: sid, p_overlays: { filter: 'keiner', texte: [{ text: 'Mit dir', x: 0.5, y: 0.3, farbe: '#FFFFFF', schrift: 'klassisch', groesse: 28, hintergrund: false }], markiert: [{ userId: ICH, name: 'x', x: 0.5, y: 0.6 }] }, p_stand: null });
      const stand = async () => (await sql(`select (select count(*)::int from story_tags where story_id='${sid}' and user_id='${ICH}') tags, jsonb_array_length(coalesce(overlays->'markiert','[]')) schilder, overlays->'texte'->0->>'text' satz from stories where id='${sid}'`))[0];
      const vorher = await stand(); pruefe('Vorher markiert', vorher.tags === 1 && vorher.schilder === 1, JSON.stringify(vorher));
      await los(); await tipp('bereich-videos'); await tipp('ansicht-home'); await tipp('story-' + sid, 25); await u.warte(1500); u.bild('austragen-vorher');
      if (IOS) await tipp(/^Mehr$/); else { xy(1016, 251); await u.warte(900); }
      pruefe('Punkt „Meine Markierung entfernen“', await bis(() => da('story-option-austragen')), text()); u.bild('austragen-menue'); await tipp('story-option-austragen');
      const n = await bis(async () => { const x = await stand(); return !x.tags && !x.schilder && x; }, 15); pruefe('Schild und Markierung weg, der Text bleibt', n && n.satz === 'Mit dir', JSON.stringify(await stand()));
      u.bild('austragen-danach'); await los();
    } finally {
      await sql(`delete from notifications where target_id='${sid}' returning id`); await sql(`delete from stories where id='${sid}' returning id`); await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: kopf });
      if (!folge.length) await sql(`delete from follows where follower_id='${ICH}' and followee_id='${DU}' returning follower_id`); else await sql(`update follows set angenommen=${folge[0].angenommen} where follower_id='${ICH}' and followee_id='${DU}' returning follower_id`);
      for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`);
    }
  },
  /** Video-Story mit vorhandenem Text: Editor zeigt Video und Text, Speichern lässt Medium und Ablauf gleich. */
  async video() {
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`); const sid = require('node:crypto').randomUUID(), pfad = `stories/${ICH}-of15-${sid}.mp4`; const D = process.env.SUPABASE_SERVICE_ROLE_KEY, kopf = { apikey: D, Authorization: 'Bearer ' + D };
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      const r = await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'video/mp4' }, body: fs.readFileSync(path.join(__dirname, '../../app/test/_testvideo.mp4')) }); if (!r.ok) throw Error(await r.text());
      const o = { filter: 'kino', texte: [{ text: 'Schon da', x: 0.5, y: 0.3, farbe: '#FFFFFF', schrift: 'klassisch', groesse: 28, hintergrund: false }], markiert: [] };
      const [a] = await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,overlays,created_at,expires_at) values('${sid}','${ICH}','${URL_}/storage/v1/object/public/media/${pfad}','video','',true,false,'${JSON.stringify(o)}',now(),now()+interval '20 hours') returning media_url, expires_at::text ablauf`);
      await los(); await tipp('bereich-videos'); await tipp('ansicht-home'); await tipp('story-' + sid, 25); await u.warte(1500); if (IOS) await tipp(/^Mehr$/); else { xy(1016, 251); await u.warte(900); }
      await tipp('story-option-bearbeiten'); await u.warte(2500); u.bild('video-editor-1'); await u.warte(700); u.bild('video-editor-2'); console.log('     Video im Editor: Bilder video-editor-1/-2 vergleichen');
      if (IOS) { pruefe('Text ist vorausgefüllt', await bis(() => da(/Schon da/)), text()); await tipp(/^Filter$/); await tipp(/^Filter Warm/); await tipp('story-speichern'); }
      // Android: Im Editor läuft das Video, uiautomator liefert keine Ansicht. Punkte aus Bild story-editor.
      else { xy(870, 206); await u.warte(900); u.bild('video-filter'); const f = await bis(() => alleE().find(passt(/^Filter Warm/)), 25); if (f) xy(f.x, f.y); else throw Error('Filterleiste nicht lesbar'); await u.warte(500); await tipp('story-speichern', 25); }
      const n = await bis(async () => { const [x] = await sql(`select overlays o, media_url, expires_at::text ablauf, bearbeitet_am from stories where id='${sid}'`); return x.bearbeitet_am && x; }, 20);
      pruefe('Video-Story gespeichert: Text bleibt, Filter neu, Medium und Ablauf gleich', n && n.o.texte?.[0]?.text === 'Schon da' && n.o.filter === 'warm' && n.media_url === a.media_url && n.ablauf === a.ablauf, JSON.stringify(n)); await los();
    } finally { await sql(`delete from stories where id='${sid}' returning id`); await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: kopf }); for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`); }
  },
  async live() {
    const weg = () => sql(`delete from posts where user_id='${ICH}' and title in ('Livestream','Livestream-Aufzeichnung') returning id`);
    try {
      await weg(); await tipp('bereich-videos'); await tipp('ansicht-profile'); await tipp('profil-erstellen'); await tipp('erstellen-punkt-livestream');
      const pid = await bis(async () => (await sql(`select id from posts where user_id='${ICH}' and title='Livestream' and format='live'`))[0]?.id, 25); await u.warte(1200);
      if (!IOS) return await liveNachBild(pid);
      await tipp('live-umfrage-knopf'); await tipp('abstimmung-frage'); await schreibe('Welche Farbe'); await tipp('abstimmung-antwort-0'); await schreibe('Rot'); await tipp('abstimmung-antwort-1'); await schreibe('Blau'); u.bild('live-blatt'); await tastaturZu(); await tipp('karte-senden');
      const uid = await bis(async () => (await sql(`select id from stream_umfragen where post_id='${pid}'`))[0]?.id); pruefe('Abstimmung gestartet', uid && await bis(() => da(/Abstimmung beenden/)), text());
      await partner('stream_umfrage_stimmen', { p_umfrage: uid, p_antwort: 1 }); pruefe('Stimme erscheint ohne Neuladen', await bis(() => da(/1 Stimme/)), text()); u.bild('live-stand');
      await tipp(/^Livestream beenden$/); pruefe('Mit der Sendung geschlossen', await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where id='${uid}' and beendet_am is not null`)) === 1)); u.bild('live-ende');
      await tipp(/^Als Video veröffentlichen/); pruefe('Danach gelöscht, App reagiert', await bis(async () => (await zahl(`select count(*)::int n from stream_umfragen where id='${uid}'`)) === 0) && await bis(() => da('bereich-videos')), text());
    } finally { await weg(); await sql(`update profiles set live=null where id='${ICH}' returning id`); }
  },
  /** Livestream gestartet und die App gleich beendet bzw. sofort „Beenden“: Es bleibt keine Sendung stehen. */
  async sofort() {
    const weg = () => sql(`delete from posts where user_id='${ICH}' and title in ('Livestream','Livestream-Aufzeichnung') returning id`), offen = () => zahl(`select count(*)::int n from posts where user_id='${ICH}' and format='live' and title='Livestream'`);
    try {
      await weg(); await los(); await tipp('bereich-videos'); await tipp('ansicht-profile'); await tipp('profil-erstellen');
      const e = await bis(() => alleE().find(passt('erstellen-punkt-livestream'))); xy(e.x, e.y);
      // Ohne Wartezeit: iPhone nach Kennung, Android nach Bild (Sendeuhr, siehe liveNachBild).
      // Der Bildschirm schiebt sich erst herein: tippen, bis er reagiert.
      if (IOS) { for (let i = 0; i < 6 && !da(/^Aufzeichnung löschen/); i++) { const k = await bis(() => alleE().find(passt(/^Livestream beenden$/)), 15); if (k) xy(k.x, k.y); await u.warte(400); } } else { await u.warte(900); xy(540, 2236); }
      await u.warte(1200); u.bild('sofort-ende'); await tipp(/^Aufzeichnung löschen/, 20);
      pruefe('Sofort beendet: keine Sendung bleibt', await bis(async () => (await offen()) === 0, 15) && (await zahl(`select count(*)::int n from profiles where id='${ICH}' and live is not null`)) === 0, `${await offen()} offen`);
      pruefe('Danach nimmt die App Tipps an', await bis(() => da('bereich-videos')), text()); u.bild('sofort-danach');
    } finally { await weg(); await sql(`update profiles set live=null where id='${ICH}' returning id`); }
  },
  async zuschauer() {
    const wort = 'Radio' + (IOS ? 'i' : 'a') + Date.now() % 10000; let pid;
    try {
      pid = (await sql(`insert into posts(user_id,kind,format,title) values('${DU}','clip','live','${wort}') returning id`))[0].id; const um = await partner('stream_umfrage_starten', { p_post: pid, p_frage: 'Tee oder Kaffee?', p_antworten: ['Tee', 'Kaffee'] });
      await los(); await suche(wort); await tipp(new RegExp(wort + '.*'), 15, 'pop'); if (!(await bis(() => da('umfrage-antwort-1'), 10))) await rolle('umfrage-antwort-1');
      pruefe('Zuschauer: Frage ohne Prozente', await fehltNeben(/\d %/, /Tee oder Kaffee/), text()); await tipp('umfrage-antwort-1');
      pruefe('Stimme gezählt, Ergebnis da', await bis(async () => (await zahl(`select count(*)::int n from stream_umfrage_stimmen where umfrage_id='${um.id}' and user_id='${ICH}' and antwort=1`)) === 1) && await bis(() => da(/100 %/)), text()); u.bild('zuschauer');
      await partner('stream_umfrage_beenden', { p_umfrage: um.id }); pruefe('„beendet“ ohne Neuladen', await bis(() => da(/beendet/)), text()); u.bild('zuschauer-ende');
      pruefe('Vor dem Ende steht LIVE', await bis(() => da(/^LIVE$/)), text()); await partner('stream_beenden', { p_post: pid });
      pruefe('Sendung zu Ende: BEENDET statt LIVE, ohne Neuladen', await bis(() => da(/^BEENDET$/) && !da(/^LIVE$/), 25), text()); u.bild('zuschauer-beendet');
      await rolle(/Kommentieren geht nicht mehr/, 20, 0.98); pruefe('Danach kein Kommentar mehr möglich', da(/Kommentieren geht nicht mehr/) && !da(/^Kommentieren (…|\.\.\.)/), text()); u.bild('zuschauer-beendet-unten');
    } finally { if (pid) await sql(`delete from posts where id='${pid}' returning id`); }
  },
  /** Derselbe Sprung RUNDEN-mal, mit der Stelle über die Zeit. KACHEL = Nummer ab 0 (PLATZ belegt das Geräteskript). */
  async sprung() {
    const wort = 'OF22 Sprung ' + process.env.GERAET; const weg = () => sql(`delete from posts where user_id='${DU}' and description like '${wort}%' returning id`);
    try {
      await weg(); const ids = (await sql(`with n as (insert into posts(user_id,kind,description,created_at) select '${DU}','post','${wort} '||i||repeat(' und noch ein Satz dazu', (i*7)%12), now()-(i||' minutes')::interval from generate_series(1,18) i returning id, created_at) select id from n order by created_at desc`)).map((x) => x.id);
      const [{ handle }] = await sql(`select handle from profiles where id='${DU}'`), H = IOS ? 860 : 2400;
      for (let r = 1; r <= Number(process.env.RUNDEN || 6); r++) {
        const n = Number(process.env.KACHEL ?? 2), id = ids[n]; await los(); await suche(handle.slice(1)); await profilAuf(new RegExp('(^|\\s)' + handle + '(\\s|$)')); await u.warte(1500);
        await rolle('profil-kachel-' + id, 20, 0.94); await tipp('profil-kachel-' + id); const ab = Date.now(), spur = []; let e;
        while (Date.now() - ab < 14000) { const a = alleE(); e = a.find((x) => x.id === 'beitrag-mehr-' + id); spur.push(`${((Date.now() - ab) / 1000).toFixed(1)}s:${e ? Math.round(e.y) : a.length ? 'weg' : '?'}`); await u.warte(300); }
        const gut = e && e.y > H * 0.05 && e.y < H * 0.4; pruefe(`Runde ${r}, Kachel ${n + 1}: steht oben`, gut, spur.join(' ')); console.log('    ' + spur.join(' ')); u.bild('sprung-' + r);
      }
    } finally { await weg(); }
  },
  /** Sprung im Feed (OF Allein 22): Kachel eines weit unten liegenden Beitrags, unterschiedlich hohe Zeilen. */
  async feed() {
    const wort = 'OF22 Sprung ' + process.env.GERAET; const weg = () => sql(`delete from posts where user_id='${DU}' and description like '${wort}%' returning id`);
    try {
      await weg(); const ids = (await sql(`with n as (insert into posts(user_id,kind,description,created_at) select '${DU}','post','${wort} '||i||repeat(' und noch ein Satz dazu', (i*7)%12), now()-(i||' minutes')::interval from generate_series(1,18) i returning id, created_at) select id from n order by created_at desc`)).map((x) => x.id);
      const [{ handle }] = await sql(`select handle from profiles where id='${DU}'`); const oben = (id) => alleE().find((e) => e.id === 'beitrag-mehr-' + id), H = IOS ? 860 : 2400;
      for (const n of [17, 9, 2]) {
        const id = ids[n]; await los(); await suche(handle.slice(1)); const z = new RegExp('(^|\\s)' + handle + '(\\s|$)'); await profilAuf(z); await u.warte(1500);
        await rolle('profil-kachel-' + id, 20, 0.94); /* Die letzte Reihe kommt nie höher. */ await tipp('profil-kachel-' + id); const da1 = await bis(() => { const e = oben(id); return e && e.y > H * 0.05 && e.y < H * 0.4; }, 12); if (n === 17) u.bild('feed-sprung');
        await u.warte(4000); const e = oben(id); pruefe(`Kachel ${n + 1} von 18: Der Beitrag steht oben im Feed und bleibt dort`, da1 && e && e.y > H * 0.05 && e.y < H * 0.4, `y ${e?.y} · ${text()}`);
      }
      // Wer selbst zieht, wird nicht zurückgeschoben.
      if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', '350', '--end-x', '200', '--end-y', '700', '--duration', '0.6'); else u.sh('input', 'swipe', '540', '900', '540', '1900', '500'); await u.warte(1200); const v = oben(ids[2])?.y ?? null; await u.warte(3000); const nach = oben(ids[2])?.y ?? null;
      pruefe('Selbst gezogen: kein Zurückspringen', (v === null) === (nach === null) && Math.abs((v ?? 0) - (nach ?? 0)) < H * 0.02 && (v === null || v > H * 0.2), `${v} → ${nach}`); u.bild('feed-gezogen');
    } finally { await weg(); }
  },
  /** Personensuche im Story-Editor (OF Allein 17): Hilfe statt Treffer, das Suchfeld bleibt voll hoch (Bild). */
  async storysuche() {
    const sid = require('node:crypto').randomUUID(), pfad = `stories/${ICH}-of17-${sid}.png`, D = process.env.SUPABASE_SERVICE_ROLE_KEY, kopf = { apikey: D, Authorization: 'Bearer ' + D };
    const andere = await sql(`select id, expires_at::text bis from stories where user_id='${ICH}' and expires_at > now()`);
    try {
      if (andere.length) await sql(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
      const r = await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, '../../app/assets/icon.png')) }); if (!r.ok) throw Error(await r.text());
      await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${sid}','${ICH}','${URL_}/storage/v1/object/public/media/${pfad}','image','',true,false,now(),now()+interval '20 hours') returning id`);
      await los(); await tipp('bereich-videos'); await tipp('ansicht-home'); await tipp('story-' + sid, 25); await u.warte(1500); if (IOS) await tipp(/^Mehr$/); else { xy(1016, 251); await u.warte(900); }
      await tipp('story-option-bearbeiten'); await bis(() => da('story-speichern')); await tipp(/^Personen markieren/); await tipp(/Person suchen/); await schreibe('suizid');
      pruefe('Story-Editor: Hilfe statt Personen', await bis(() => da('hilfe-seelsorge')), text()); await u.warte(800); u.bild('story-suche-hilfe'); await los();
    } finally { await sql(`delete from stories where id='${sid}' returning id`); await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: kopf }); for (const x of andere) await sql(`update stories set expires_at='${x.bis}' where id='${x.id}' returning id`); }
  },
  async freunde() {
    const drei = `('${ICH}','${DU}','${FREUND}')`; const alt = await sql(`select follower_id,followee_id,angenommen from follows where follower_id in ${drei} and followee_id in ${drei}`);
    const weg = () => sql(`delete from follows where follower_id in ${drei} and followee_id in ${drei} returning follower_id`); const schalterWeg = () => sql(`delete from user_settings where schluessel='gemeinsameFreunde' and user_id='${ICH}' returning user_id`);
    try {
      await weg(); await schalterWeg(); for (const [x, y] of [[ICH, FREUND], [FREUND, ICH], [DU, FREUND], [FREUND, DU], [ICH, DU]]) await sql(`insert into follows(follower_id,followee_id,angenommen) values('${x}','${y}',true) returning follower_id`);
      const [{ handle }] = await sql(`select handle from profiles where id='${DU}'`); const profil = async () => { await suche(handle.slice(1)); const z = new RegExp('(^|\\s)' + handle + '(\\s|$)'); await profilAuf(z); await u.warte(1500); };
      await los(); await profil(); pruefe('Gemeinsame Freunde im Profil', await bis(() => da('gemeinsame-freunde')), text()); u.bild('freunde');
      await tipp('gemeinsame-freunde'); pruefe('Liste offen', await bis(() => da('gemeinsamer-freund-' + FREUND)), text()); u.bild('freunde-blatt'); await tipp('gemeinsamer-freund-' + FREUND); pruefe('Profil geöffnet', await fehltNeben('gemeinsamer-freund-' + FREUND, 'profil-folgen'), text());
      await los(); await tipp('bereich-settings'); await rolle('einstellung-videos-gemeinsameFreunde', 40); u.bild('freunde-schalter'); const e = alleE().find((x) => x.id === 'einstellung-videos-gemeinsameFreunde'); const schalter = alleE().filter((x) => (IOS ? /Switch|CheckBox/.test(x.typ) : x.art === 'Switch') && Math.abs(x.y - e.y) < (IOS ? 25 : 70)).pop(); xy(schalter?.x ?? (IOS ? 355 : 960), e.y);
      pruefe('Schalter aus: gespeichert', await bis(async () => (await zahl(`select count(*)::int n from user_settings where user_id='${ICH}' and schluessel='gemeinsameFreunde' and wert='aus'`)) === 1), text());
      await profil(); pruefe('… und im Profil verschwunden', await fehltNeben('gemeinsame-freunde', 'profil-folgen'), text());
    } finally { await weg(); await schalterWeg(); for (const f of alt) await sql(`insert into follows(follower_id,followee_id,angenommen) values('${f.follower_id}','${f.followee_id}',${f.angenommen}) on conflict do nothing returning follower_id`); }
  },
};
(async () => {
  try {
    await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); }
    for (const n of (process.env.NUR || Object.keys(G).join(',')).split(',')) { console.log(n); try { await G[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { u.bild('abbruch-' + n); } catch {} await los(); } }
  } catch (e) { pruefe('Start', false, e.message); try { u.bild('abbruch'); } catch {} }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
