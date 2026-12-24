// Kasten 9 im Android-Emulator (Kamera „emulated“): Foto und Video, hinten und vorne, jede Blitzstufe; Rückwege.
const u = require('./android-ui.cjs');
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const da = (id) => u.elemente().some((e) => e.id === id);
const taste = (n) => u.sh('input', 'keyevent', String(n));
const setze = async (f, w) => { if (!da('kamera-feld')) await u.tipp('kamera-einstellungen'); await u.tipp(`kamera-${f}-${w}`); await u.tipp('kamera-feld-zu'); };
const modus = async (m) => { if (!da('kamera-modus-' + m)) await u.tipp('kamera-modus'); if (da('kamera-modus-' + m)) await u.tipp('kamera-modus-' + m); await u.warte(1500); };
const weg = async () => { await u.tipp('medium-verwerfen'); await u.finde('kamera-ausloeser'); await u.warte(1500); };
const foto = async () => { await u.tipp('kamera-ausloeser'); return u.finde('medium-bild', 25).catch(() => null); };
(async () => {
  await u.tipp('bereich-messenger'); await u.tipp('ansicht-camera'); await u.finde('kamera-ausloeser'); await u.warte(3000); u.bild('kamera');
  const b = await u.finde('kamera-bild'), l = await u.finde('ansicht-camera');
  pruefe('Vorschau hinter der Leiste, ab oberem Rand', b.y1 <= 2 && l.y1 > b.y1, JSON.stringify(b));
  for (const seite of ['hinten', 'vorne']) {
    if (seite === 'vorne') { await modus('photo'); await u.tipp('kamera-drehen'); await u.warte(2500); }
    for (const bl of seite === 'hinten' ? ['off', 'on', 'auto'] : ['off', 'on']) {
      await setze('blitz', bl); const m = await foto(); pruefe(`Foto ${seite}, Blitz ${bl}`, !!m); if (!m) { u.bild(`fehler-${seite}-${bl}`); continue; }
      u.bild(`foto-${seite}-${bl}`); if (bl === 'off') { pruefe(`Foto ${seite} hat das Verhältnis der Vorschau`, Math.abs((m.x2 - m.x1) / (m.y2 - m.y1) / ((b.x2 - b.x1) / (b.y2 - b.y1)) - 1) < 0.03, JSON.stringify([m, b])); }
      await weg();
    }
    if (seite === 'hinten') for (const [v, r] of [['4:3', 3 / 4], ['1:1', 1]]) { await setze('verhaeltnis', v); if (v === '4:3') u.bild('v43'); const m = await foto(); pruefe(`Foto ${v}`, m && Math.abs((m.x2 - m.x1) / (m.y2 - m.y1) / r - 1) < 0.02, JSON.stringify(m)); await weg(); await setze('verhaeltnis', 'voll'); }
    await modus('video');
    for (const bl of seite === 'hinten' ? ['off', 'on'] : ['—']) {
      if (bl !== '—') await setze('blitz', bl); if (bl === 'off') u.bild('videomodus');
      await u.tipp('kamera-ausloeser'); await u.warte(3500); if (bl !== 'on') u.bild('laeuft-' + seite); await u.tipp('kamera-ausloeser');
      const m = await u.finde('medium-bild', 25).catch(() => null); pruefe(`Video ${seite}, Licht ${bl}`, !!m); if (!m) { u.bild('fehler-video-' + seite); continue; }
      await u.warte(1500); u.bild(`video-${seite}-${bl === 'on' ? 'an' : 'aus'}`); await weg();
    }
  }
  await modus('photo'); await setze('stil', 'sepia'); await foto(); await u.tipp('medium-weiter'); await u.finde('ziel-ebene'); u.bild('ziel');
  taste(4); await u.warte(900); pruefe('Zurück-Taste: von der Frage zur Aufnahme', da('medium-ebene') && !da('ziel-ebene'));
  await u.tipp('medium-weiter'); await u.tipp('ziel-chat'); const blatt = await u.finde((e) => /An welchen Chat/.test(e.text), 25).catch(() => null); u.bild('chatwahl'); pruefe('Filter ins Bild gerechnet, Chatauswahl offen', !!blatt); taste(4); await u.warte(1200); pruefe('Zurück-Taste: Auswahl zu, Aufnahme da', da('ziel-ebene') || da('medium-ebene')); if (da('ziel-ebene')) { taste(4); await u.warte(900); }
  await u.tipp('medium-weiter'); await u.tipp('ziel-story'); await u.finde('story-zurueck'); await u.warte(1500); u.bild('story');
  taste(4); await u.warte(1500); pruefe('Zurück-Taste: von der Story zur Aufnahme', da('medium-ebene') || da('ziel-ebene'), u.liste().slice(0, 300));
  if (da('ziel-ebene')) taste(4); await u.warte(900); taste(4); await u.warte(1500); pruefe('Zurück-Taste: zur Kamera', da('kamera-ausloeser') && !da('medium-ebene'));
})().catch((e) => { pruefe('läuft durch', false, e.message.slice(0, 500)); u.bild('abbruch'); }).finally(() => { console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1; });
