/**
 * OF Allein 19 auf dem Gerät (lokale Supabase): GERAET=ios|android.
 * Auszeit: Beginn auf die Stunde des Endes drehen → Absage mit Grund, die Auszeit bleibt an.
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
const DICHTE = IOS ? 1 : Number(u.sh('wm', 'density').match(/\d+/g).pop()) / 160;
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
const auszeit = async () => (await sql(`select regeln->'auszeit' a from bildschirmzeit_regeln where user_id='${ICH}'`))[0]?.a;
/** Vor dem ersten Schreiben: Ist auf dem Gerät noch ein anderes Konto angemeldet, änderte der Lauf dessen Auszeit. */
const richtigesKonto = async () => {
  await los(); await kontoPruefen();
};
const kontoPruefen = async () => {
  for (let i = 0; i < 5 && !da('einstellungen-konto'); i++) { await tipp('bereich-settings'); await bis(() => da('einstellungen-konto'), 5); }
  const e = alleE().find((x) => x.id === 'einstellungen-konto');
  if (!e?.text.includes(K.pruef)) throw Error(`Auf dem Gerät ist nicht ${K.pruef} angemeldet: ${e?.text}. Nichts geändert.`);
};
const G = {
  async auszeit() {
    await richtigesKonto();
    const [alt] = await sql(`select regeln from bildschirmzeit_regeln where user_id='${ICH}'`);
    const h = new Date().getHours(), b = h >= 3 && h < 16 ? 20 : 9; const zwei = (n) => String(n).padStart(2, '0'); const von = `${zwei(IOS ? b - 1 : b)}:00`, bisUhr = `${zwei(b + 1)}:00`;
    try {
      const regeln = JSON.stringify({ auszeit: { an: true, von, bis: bisUhr } });
      await sql(`insert into bildschirmzeit_regeln(user_id,regeln) values('${ICH}','${regeln}') on conflict(user_id) do update set regeln=excluded.regeln returning user_id`);
      // Nach jedem Neustart noch einmal: Die App könnte ein anderes gemerktes Konto geöffnet haben.
      await los(); await kontoPruefen();
      // Der erste Tipp nach dem Start geht manchmal verloren.
      for (let i = 0; i < 5 && !da(/^Vibration/); i++) { await tipp('bereich-settings'); await bis(() => da(/^Vibration/), 5); }
      for (let i = 0; i < 4 && !da('bz-feld-av'); i++) { await rolle(/^Auszeit/, 40); await u.warte(1200); await tipp(/^Auszeit/); await bis(() => da('bz-feld-av'), 5); }
      await tipp('bz-feld-av'); await u.warte(1200); u.bild('walze');
      // Eine Zeile tiefer antippen: die Walze ist EIN Bedienelement, ihre Zahlen haben keine eigene Kennung.
      // Die gewählte Zeile liegt 135 Punkte über der Mitte des Speichern-Knopfs (Mitte der Bedienhilfe liegt daneben).
      const zeile = async (n) => { const e = alleE(), w = e.find((x) => x.id === 'bz-walze-av-std'), k = e.find((x) => x.id === 'bz-speichern-av'); if (!w || !k) throw Error('Walze fehlt: ' + text()); xy(w.x, k.y + (n * 40 - 135) * DICHTE); await u.warte(1200); };
      // iPhone: Die Walze springt auf main zwei Zeilen je Tipp (behoben in Messenger-Feedback (Dezember 2026) Kasten 14).
      // Darum tippen, bis der Zielwert steht; die Abstände sind gerade und gehen mit einem wie mit zwei Schritten auf.
      const nachher = IOS ? b - 3 : b - 1;
      const auf = async (ziel, richtung) => {
        if (!IOS) { for (let i = 0; i < (richtung > 0 ? 1 : 2); i++) await zeile(richtung); return; }
        const steht = () => new RegExp(`\\b${zwei(ziel)}$`).test((alleE().find((e) => e.id === 'bz-walze-av-std')?.text || '').trim());
        for (let i = 0; i < 6 && !steht(); i++) await zeile(richtung);
        if (!steht()) throw Error('Walze steht nicht auf ' + ziel + ': ' + alleE().find((e) => e.id === 'bz-walze-av-std')?.text);
      };
      await auf(b + 1, 1); await tipp('bz-speichern-av');
      pruefe('Beginn = Ende: Absage mit Grund', await bis(() => da(/Beginn und Ende der Auszeit sind gleich/)), text()); u.bild('gleich');
      let a = await auszeit(); pruefe('Auszeit bleibt an und unverändert', a?.an === true && a.von === von && a.bis === bisUhr, JSON.stringify(a));
      await auf(nachher, -1); await tipp('bz-speichern-av');
      pruefe('Danach gültiger Beginn gespeichert', await bis(async () => { a = await auszeit(); return a?.an === true && a.von === `${zwei(nachher)}:00`; }), JSON.stringify(a)); u.bild('gespeichert');
    } finally {
      if (alt) await sql(`update bildschirmzeit_regeln set regeln='${JSON.stringify(alt.regeln).replace(/'/g, "''")}' where user_id='${ICH}' returning user_id`);
      else await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`);
    }
  },
};
(async () => {
  try {
    await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); }
    for (const n of (process.env.NUR || Object.keys(G).join(',')).split(',')) { console.log(n); try { await G[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); try { u.bild('abbruch-' + n); } catch {} await los(); } }
  } catch (e) { pruefe('Start', false, e.message); try { u.bild('abbruch'); } catch {} }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})();
