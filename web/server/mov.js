/**
 * QuickTime (.mov) in MP4 umpacken.
 *
 * WARUM
 *
 * Die Kamera des iPhones nimmt immer im QuickTime-Behälter auf, der
 * Medienspeicher nimmt nur MP4 (bunny.js, TYPEN_JE_ORDNER). Jedes in der App
 * aufgenommene Video scheiterte daran mit „Dieses Format geht nicht"
 * (Henrik, 18.11.2026, OF Allein 1). Umbenennen reicht nicht: Der Behälter
 * ist ein anderer, und die Prüfung in bunny.js lehnt das zu Recht ab.
 *
 * Bild und Ton werden nicht neu berechnet, nur neu verpackt. Drehung und
 * Länge bleiben. Aufnahmeort und andere Angaben der Kamera fallen weg.
 */
const MAX_GLEICHZEITIG = 2;
const ZEIT_MS = 30 * 1000;
let aktiv = 0;

/** Feste eigene Sätze; nur sie dürfen beim Nutzer ankommen. */
class MovFehler extends Error {}

/** @param {Buffer} inhalt  @returns {Promise<Buffer>} */
async function movZuMp4(inhalt) {
  if (aktiv >= MAX_GLEICHZEITIG) throw new MovFehler('Gerade werden viele Videos verarbeitet. Bitte gleich erneut versuchen.');
  aktiv++;
  let eingabe, uhr;
  try {
    const M = require('mediabunny');
    eingabe = new M.Input({ formats: [M.QTFF], source: new M.BufferSource(inhalt) });
    const bild = await eingabe.getPrimaryVideoTrack();
    if (!bild) throw new MovFehler('Die Datei enthält kein lesbares Video.');
    if (!['avc', 'hevc'].includes(await bild.getCodec())) throw new MovFehler('Dieses Videoformat geht nicht. Erlaubt sind Videos in H.264 oder HEVC.');
    const ton = await eingabe.getPrimaryAudioTrack();
    const ausgabe = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const lauf = await M.Conversion.init({
      input: eingabe,
      output: ausgabe,
      video: (spur) => (spur.id === bild.id ? {} : { discard: true }),
      audio: (spur) => (ton && spur.id === ton.id ? {} : { discard: true }),
      tags: () => ({}), // Aufnahmeort, Gerät und Zeit nicht weitergeben.
      showWarnings: false,
    });
    // Node kann nicht neu berechnen: Was sich nicht umpacken lässt, wäre hier verworfen.
    const fehlt = (spur) => spur && !lauf.utilizedTracks.some((s) => s.id === spur.id);
    if (!lauf.isValid || fehlt(bild)) throw new MovFehler('Das Video ließ sich nicht verarbeiten. Bitte ein anderes wählen.');
    if (fehlt(ton)) throw new MovFehler('Der Ton dieses Videos geht nicht. Bitte ein anderes wählen.');
    await Promise.race([
      lauf.execute(),
      new Promise((_, nein) => { uhr = setTimeout(() => { void lauf.cancel().catch(() => {}); nein(new MovFehler('Das Video ließ sich nicht rechtzeitig verarbeiten. Bitte erneut versuchen.')); }, ZEIT_MS); }),
    ]);
    return Buffer.from(ausgabe.target.buffer);
  } catch (e) {
    if (e instanceof MovFehler) throw e;
    console.error('MOV umpacken fehlgeschlagen:', e?.name || 'UNBEKANNT');
    throw new MovFehler('Die Videodatei ist beschädigt oder wird nicht unterstützt.');
  } finally {
    clearTimeout(uhr);
    eingabe?.dispose?.();
    aktiv--;
  }
}

module.exports = { movZuMp4, MovFehler };
