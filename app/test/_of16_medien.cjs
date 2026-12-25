/** Prüfmedien für OF Allein 16, mit ffmpeg erzeugt: bekannte Farben je Ecke, Drehvermerk und Ortsangabe. */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);

/** EXIF mit Ausrichtung und GPS (52,5° N, 13,4° O). */
function exif(ausrichtung) {
  const t = Buffer.alloc(200); let p = 0; const w16 = (v) => { t.writeUInt16BE(v, p); p += 2; }, w32 = (v) => { t.writeUInt32BE(v, p); p += 4; };
  t.write('MM', 0); p = 2; w16(42); w32(8);
  w16(2); w16(0x0112); w16(3); w32(1); w16(ausrichtung); w16(0); w16(0x8825); w16(4); w32(1); w32(38); w32(0);
  w16(4); w16(1); w16(2); w32(2); t.write('N\0', p); p += 4; w16(2); w16(5); w32(3); w32(92);
  w16(3); w16(2); w32(2); t.write('E\0', p); p += 4; w16(4); w16(5); w32(3); w32(116); w32(0);
  for (const [a, b] of [[52, 1], [30, 1], [0, 1], [13, 1], [24, 1], [0, 1]]) { w32(a); w32(b); }
  const kopf = Buffer.from('Exif\0\0', 'latin1'), l = Buffer.alloc(4); l.writeUInt16BE(0xffe1, 0); l.writeUInt16BE(2 + kopf.length + p, 2);
  return Buffer.concat([l, kopf, t.subarray(0, p)]);
}
/** Aufrecht: oben links rot, oben rechts grün, unten links gelb, unten rechts blau. */
function foto(datei, w, h, ausrichtung = 1) {
  const q = (c) => `color=${c}:s=${w / 2}x${h / 2}:d=1`;
  ff('-f', 'lavfi', '-i', q('0xE02020'), '-f', 'lavfi', '-i', q('0x20C040'), '-f', 'lavfi', '-i', q('0xE8E020'), '-f', 'lavfi', '-i', q('0x2030E0'),
    // Ausrichtung 6: gespeichert um 90° gegen den Uhrzeigersinn, angezeigt wieder aufrecht.
    '-filter_complex', `[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack${ausrichtung === 6 ? ',transpose=2' : ''}`, '-frames:v', '1', '-q:v', '2', '-update', '1', datei);
  const j = fs.readFileSync(datei); fs.writeFileSync(datei, Buffer.concat([j.subarray(0, 2), exif(ausrichtung), j.subarray(2)]));
}
/** 12 s, ein Schlüsselbild je Sekunde; `hoch`: quer gespeichert, mit Drehvermerk hochkant. */
function video(datei, { hoch = false, ton = true, sek = 12, mb = 0, w = 640, h = 360 } = {}) {
  const roh = datei + '.roh.mp4';
  ff('-f', 'lavfi', '-i', `testsrc2=s=${w}x${h}:r=30:d=${sek}`, ...(ton ? ['-f', 'lavfi', '-i', `sine=440:d=${sek}`, '-c:a', 'aac'] : []), '-c:v', 'libx264', '-bf', '2', '-g', '30', '-pix_fmt', 'yuv420p',
    ...(mb ? ((k) => ['-preset', 'ultrafast', '-b:v', k, '-minrate', k, '-maxrate', k, '-bufsize', k, '-x264-params', 'nal-hrd=cbr'])(`${Math.round((mb * 8388) / sek)}k`) : []), roh);
  ff(...(hoch ? ['-display_rotation', '90'] : []), '-i', roh, '-c', 'copy', '-movflags', 'use_metadata_tags', '-metadata', 'com.apple.quicktime.location.ISO6709=+52.5000+013.4000/', datei);
  fs.unlinkSync(roh);
}
function erzeugen(ordner) {
  fs.mkdirSync(ordner, { recursive: true }); const o = (n) => path.join(ordner, n);
  const machen = (n, f) => { if (!fs.existsSync(o(n))) f(o(n)); return o(n); };
  return {
    gedreht: machen('gedreht.jpg', (d) => foto(d, 900, 1200, 6)), quer: machen('quer.jpg', (d) => foto(d, 1600, 1200)), hoch: machen('hoch.jpg', (d) => foto(d, 1200, 1600)),
    gross: machen('gross.jpg', (d) => foto(d, 8064, 6048)), reel: machen('reel.mov', (d) => video(d, { hoch: true })), clip: machen('clip.mp4', (d) => video(d)),
    stumm: machen('stumm.mp4', (d) => video(d, { ton: false })), schwer: machen('schwer.mp4', (d) => video(d, { sek: 40, mb: 62, w: 1280, h: 720 })),
    kaputt: machen('kaputt.mp4', (d) => fs.writeFileSync(d, 'kein Video')), falsch: machen('falsch.jpg', (d) => fs.writeFileSync(d, 'kein Foto')),
  };
}
/** Steht im EXIF-Block eine Ortsangabe (GPS-Zeiger 0x8825)? Das iPhone schreibt in jedes JPEG einen Block ohne Ort. */
function gps(roh) {
  const i = roh.indexOf('Exif\0\0'); if (i < 0) return false;
  const t = roh.subarray(i + 6), le = t.toString('latin1', 0, 2) === 'II', w = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), d = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ab = d(4); for (let n = 0; n < w(ab); n++) if (w(ab + 2 + n * 12) === 0x8825) return true; return false;
}
/** Maße (aufrecht), Ton, Länge, Drehung, Orts- und EXIF-Spuren einer Datei. */
function lesen(datei) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', datei]));
  const v = j.streams.find((s) => s.codec_type === 'video'), drehung = Number(v.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? 0), roh = fs.readFileSync(datei);
  const q = Math.abs(drehung) % 180 === 90;
  return { w: q ? v.height : v.width, h: q ? v.width : v.height, drehung, codec: v.codec_name, ton: j.streams.some((s) => s.codec_type === 'audio'), sekunden: Number(j.format.duration), bytes: roh.length,
    exif: roh.includes('Exif\0\0'), ort: gps(roh) || roh.includes('+52.5') || roh.includes('ISO6709') || JSON.stringify(j).includes('52.5') };
}
/** Grundfarbe an einer Stelle (0–1): r, g, b, gelb … */
function farbe(datei, x, y) {
  const { w, h } = lesen(datei), b = execFileSync('ffmpeg', ['-v', 'error', '-i', datei, '-frames:v', '1', '-vf', `crop=2:2:${Math.floor(w * x)}:${Math.floor(h * y)},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const [r, g, bl] = b; return r > g * 1.6 && r > bl * 1.6 ? 'rot' : g > r * 1.6 && g > bl * 1.6 ? 'gruen' : bl > r * 1.6 && bl > g * 1.6 ? 'blau' : r > bl * 1.6 && g > bl * 1.6 ? 'gelb' : `${r},${g},${bl}`;
}
const ecken = (d) => [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([x, y]) => farbe(d, x, y)).join(' ');
module.exports = { erzeugen, lesen, ecken };
if (require.main === module) { const m = erzeugen(process.argv[2]); for (const d of Object.values(m)) try { console.log(path.basename(d), JSON.stringify(lesen(d)), /jpg$/.test(d) ? ecken(d) : ''); } catch (e) { console.log(path.basename(d), 'unlesbar'); } }
