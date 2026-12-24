/** Arbeitsfaden von mov.js: packt eine QuickTime-Datei in MP4 um. */
const { parentPort, workerData } = require('worker_threads');
const M = require('mediabunny');

/** Feste eigene Sätze; nur sie dürfen beim Nutzer ankommen. */
class Satz extends Error {}

/**
 * Eine gebaute Datei kann in ihren Tabellen dieselben Bytes tausendfach
 * nennen; umgepackt würde sie beliebig groß. Echte Aufnahmen enthalten nie
 * mehr Bild und Ton, als die Datei lang ist.
 */
async function groessePruefen(spuren, laenge) {
  let summe = 0;
  for (const spur of spuren) {
    for await (const paket of new M.EncodedPacketSink(spur).packets(undefined, undefined, { metadataOnly: true })) {
      summe += Math.max(1, paket.byteLength);
      if (summe > laenge) throw new Satz('Die Videodatei ist beschädigt oder wird nicht unterstützt.');
    }
  }
}

async function umpacken(inhalt) {
  const eingabe = new M.Input({ formats: [M.QTFF], source: new M.BufferSource(inhalt) });
  const bild = await eingabe.getPrimaryVideoTrack();
  if (!bild) throw new Satz('Die Datei enthält kein lesbares Video.');
  if (!['avc', 'hevc'].includes(await bild.getCodec())) throw new Satz('Dieses Videoformat geht nicht. Erlaubt sind Videos in H.264 oder HEVC.');
  /*
   * Nur AAC: So nimmt das iPhone auf (neben Raumklang als zweiter Spur), und
   * das spielt überall. Unkomprimierter Ton würde Lücken mit Stille füllen
   * und die Ausgabe an der Größenprüfung vorbei wachsen lassen.
   */
  const toene = await eingabe.getAudioTracks();
  const arten = await Promise.all(toene.map((spur) => spur.getCodec()));
  const ton = toene[arten.indexOf('aac')] ?? null;
  if (toene.length && !ton) throw new Satz('Der Ton dieses Videos geht nicht. Bitte ein anderes wählen.');
  await groessePruefen([bild, ton].filter(Boolean), inhalt.byteLength);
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
  if (!lauf.isValid || fehlt(bild)) throw new Satz('Das Video ließ sich nicht verarbeiten. Bitte ein anderes wählen.');
  if (fehlt(ton)) throw new Satz('Der Ton dieses Videos geht nicht. Bitte ein anderes wählen.');
  await lauf.execute();
  return ausgabe.target.buffer;
}

umpacken(workerData).then(
  (puffer) => parentPort.postMessage({ puffer }, [puffer]),
  (e) => parentPort.postMessage({ satz: e instanceof Satz ? e.message : null, art: e?.name || 'UNBEKANNT' })
);
