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
/** Tippt die Profilzeile an: die kleinste passende Fläche, die erste kann die ganze Liste sein. */
const profilAuf = async (z) => {
  const H = IOS ? 860 : 2400; await rolle(z); await u.warte(900);
  const e = alleE().filter((x) => passt(z)(x) && x.y > H * 0.15 && x.y < H * 0.85).map((x) => ({ ...x, flaeche: (x.b ?? x.x2 - x.x1) * (x.h ?? x.y2 - x.y1) })).sort((a, b) => a.flaeche - b.flaeche)[0]; console.log('  Zeile', JSON.stringify(e));
  xy(e.x, e.y); if (!(await bis(() => da('profil-folgen')))) throw Error('Profil nicht offen: ' + text());
};
const suche = async (wort) => { await tipp('bereich-videos'); await tipp('ansicht-search'); await tipp('suche-feld'); await schreibe(wort); await tastaturZu(); };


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
        for (let v = 0; v < 3; v++) { await rolle('profil-kachel-' + id, 20, 0.94); await u.warte(700); await tipp('profil-kachel-' + id); if (!da('profil-kachel-' + id)) break; console.log('     Tipp ging daneben, noch einmal'); }
        await u.warte(3200); const a = alleE(), oben = a.filter((x) => /^beitrag-mehr-/.test(x.id)).map((x) => `${ids.indexOf(x.id.slice(13)) + 1}@${Math.round(x.y)}`).join(' '), e = a.find((x) => x.id === 'beitrag-mehr-' + id);
        const gut2 = e && e.y > H * 0.05 && e.y < H * 0.4; pruefe(`Runde ${r}, Kachel ${n + 1}`, gut2, oben || text().slice(0, 300)); if (gut2) console.log('     ' + oben); else { u.bild('sprung-rot-' + r); console.log('ZEIT', Date.now() % 1e6); }
        await WEG_ZURUECK(); if (!(await bis(() => da('profil-folgen') || alleE().some((x) => /^profil-kachel-/.test(x.id)), 10))) throw Error('nicht zurück im Profil: ' + text());
      }
    } finally { await weg(); await sql(alt.length ? `update user_settings set wert='${alt[0].wert}' where user_id='${ICH}' and schluessel='kontakteAbgleich' returning wert` : `delete from user_settings where user_id='${ICH}' and schluessel='kontakteAbgleich' returning wert`); }
  },
};
(async () => {
  try {
    await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); }
    for (const n of (process.env.NUR || Object.keys(G).join(',')).split(',')) { console.log(n); try { await G[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { u.bild('abbruch-' + n); } catch {} await los(); } }
  } catch (e) { pruefe('Start', false, e.message); try { u.bild('abbruch'); } catch {} }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
