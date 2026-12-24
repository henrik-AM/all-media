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
 *
 * Die Datei kommt von außen, das Lesen ihrer Tabellen kann beliebig lange
 * dauern. Darum läuft es in einem eigenen Faden (mov-umpacken.js), der nach
 * ZEIT_MS hart beendet wird und den Speicher des Servers nicht füllen kann.
 */
const path = require('path');
const { Worker } = require('worker_threads');

const MAX_GLEICHZEITIG = 2;
const ZEIT_MS = 30 * 1000;
const SPEICHER_MB = 128;
const KAPUTT = 'Die Videodatei ist beschädigt oder wird nicht unterstützt.';
let aktiv = 0;

/** Feste eigene Sätze; nur sie dürfen beim Nutzer ankommen. */
class MovFehler extends Error {}

/** Bei Abbruch über `signal` ist der Platz sofort wieder frei.
 *  @param {Buffer} inhalt  @returns {Promise<Buffer>} */
async function movZuMp4(inhalt, { zeitMs = ZEIT_MS, signal } = {}) {
  if (aktiv >= MAX_GLEICHZEITIG) throw new MovFehler('Gerade werden viele Videos verarbeitet. Bitte gleich erneut versuchen.');
  aktiv++;
  let faden, uhr, abbruch;
  try {
    const antwort = await new Promise((ja, nein) => {
      abbruch = () => nein(new MovFehler('Hochladen abgebrochen.'));
      if (signal?.aborted) return abbruch();
      signal?.addEventListener('abort', abbruch, { once: true });
      faden = new Worker(path.join(__dirname, 'mov-umpacken.js'), {
        workerData: inhalt,
        env: {}, // Der Faden braucht keine Schlüssel.
        resourceLimits: { maxOldGenerationSizeMb: SPEICHER_MB },
      });
      uhr = setTimeout(() => nein(new MovFehler('Das Video ließ sich nicht rechtzeitig verarbeiten. Bitte erneut versuchen.')), zeitMs);
      faden.once('message', ja);
      faden.once('error', nein);
      faden.once('exit', () => nein(new Error('FADEN_BEENDET')));
    });
    if (antwort.puffer) return Buffer.from(antwort.puffer);
    if (!antwort.satz) console.error('MOV umpacken fehlgeschlagen:', antwort.art);
    throw new MovFehler(antwort.satz || KAPUTT);
  } catch (e) {
    if (e instanceof MovFehler) throw e;
    console.error('MOV umpacken fehlgeschlagen:', e?.code || e?.name || 'UNBEKANNT');
    throw new MovFehler(KAPUTT);
  } finally {
    clearTimeout(uhr);
    signal?.removeEventListener('abort', abbruch);
    await faden?.terminate().catch(() => {});
    aktiv--;
  }
}

module.exports = { movZuMp4, MovFehler };
