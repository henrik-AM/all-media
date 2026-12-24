// Antwortfeld im echten Safari des Simulators: node safari.cjs <port> <name>
const u = require('./ios-ui.cjs'); const a = require('./aufbau.cjs'); const [port, name] = process.argv.slice(2);
const K = a.sql(`select name from profiles where id='${a.T}'`).split(' ')[0]; const mitte = (e) => ({ x: e.f.x + e.f.width / 2, y: e.f.y + e.f.height / 2 });
const alles = () => { try { return u.elemente(); } catch { return []; } }; const druck = (e) => { const m = mitte(e); u.axe('touch', '-x', String(Math.round(m.x)), '-y', String(Math.round(m.y)), '--down', '--up', '--delay', '0.1'); };
const bis = async (f, n = 40) => { for (let i = 0; i < n; i++) { const w = f(); if (w) return w; await u.warte(300); } };
const feld = () => alles().find((e) => /TextField|TextArea/.test(e.typ) && /Antwort|Hallo/i.test(e.text || ''));
(async () => { a.weg(a.T); await a.story(a.T, 'eins', { vor: 900 }); await a.story(a.T, 'zwei', { vor: 800 });
  u.xcrun('openurl', `http://127.0.0.1:${port}/an?konto=pruef`); await u.warte(5000);
  for (let i = 0; i < 6; i++) { const k = alles().find((e) => e.typ === 'Button' && /^(Fortfahren|Weiter|Schließen|Nicht jetzt|Akzeptieren|Verstanden|Einverstanden)/.test(e.text || '')); if (k) { druck(k); await u.warte(900); } }
  const kachel = await bis(() => alles().find((e) => new RegExp(`(^|, ?|Story von )${K}( |,|$)`).test(e.text || '') && e.f.y > 40 && e.f.y < 260)); if (!kachel) { u.bild(name + '-abbruch'); throw new Error('Kachel fehlt ' + u.liste().slice(0, 900)); }
  druck(kachel); const f = await bis(feld); if (!f) { u.bild(name + '-abbruch'); throw new Error('Feld fehlt ' + u.liste().slice(0, 700)); } const y0 = mitte(f).y; druck(f); await u.warte(2500); u.bild(name); const g = feld(); const t = alles().find((e) => /^(Leerzeichen|space)$/i.test(e.text || ''));
  console.log(t && g && mitte(g).y < t.f.y - 150 && mitte(g).y > 0 ? 'OK  ' : 'FEHL', `Feld ${y0} → ${g && mitte(g).y}, Leertaste ${t?.f.y}`);
  u.axe('touch', '-x', '200', '-y', '230', '--down', '--up', '--delay', '0.1'); await u.warte(1500); const z = alles(); console.log(!z.some((e) => /^(Leerzeichen|space)$/i.test(e.text || '')) && z.some((e) => /Kasten 2 eins/.test(e.text || '')) ? 'OK   Tippen aufs Bild schließt, gleiche Story' : 'FEHL Tippen aufs Bild'); u.bild(name + '-zu');
})().catch((e) => console.log(e.message)).finally(() => a.weg(a.T));
