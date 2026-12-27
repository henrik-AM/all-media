#!/usr/bin/env node
/**
 * OF Allein 16: Der Schnitt mit echten Dateien (ffmpeg, B-Bilder), ohne Browser und Datenbank.
 * Kein Bild hinter dem gewählten Ende, Größe wie vorhergesagt, Grenze vor dem Schreiben.
 *   node test/_videoschnitt_einheit.cjs          ALT=1: wie vor der Korrektur (muss rot sein)
 */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), ts = require('typescript');
const { execFileSync } = require('node:child_process');
const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'schnitt-'));
let quelle = fs.readFileSync(path.join(__dirname, '../lib/videoSchnitt.ts'), 'utf8');
if (process.env.ALT === '1') quelle = quelle.replace('end: bis }', 'end: s.bis }');
const modul = { exports: {} };
let ergebnis = null;
URL.createObjectURL = (b) => { ergebnis = b; return 'blob:ergebnis'; };
new Function('module', 'exports', 'require', 'fetch', ts.transpileModule(quelle, { compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true } }).outputText)(
  modul, modul.exports, (n) => n === 'react-native' ? { Platform: { OS: 'web' } } : require(n),
  async (datei) => ({ blob: async () => new Blob([fs.readFileSync(datei)]) }));
const { videoSchneiden, ZuGross } = modul.exports;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const video = (name, ...mehr) => {
  const ziel = path.join(ordner, name);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=duration=6', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-g', '30', ...mehr, '-c:a', 'aac', '-shortest', '-y', ziel]);
  return ziel;
};
// Bildinhalt statt Zeitstempel: Die Anzeigezeit des letzten Bildes der Quelle, das im Ergebnis vorkommt.
const pruefsummen = (datei) => execFileSync('ffmpeg', ['-v', 'error', '-i', datei, '-map', '0:v', '-fps_mode', 'passthrough', '-f', 'framemd5', '-']).toString().split('\n').filter((z) => z && !z.startsWith('#')).map((z) => z.split(',').pop().trim());

(async () => {
  for (const [name, args] of [['ohne-b', ['-bf', '0']], ['b2', ['-bf', '2']], ['b-pyramide', ['-bf', '8', '-b_strategy', '0', '-x264-params', 'b-pyramid=normal:open-gop=1']]]) {
    const datei = video(`${name}.mp4`, ...args), bilder = pruefsummen(datei);
    for (const [von, bis] of [[0, 2.5], [1, 3.1], [2, 4.05], [0, 6]]) for (const ohneTon of [false, true]) {
      const e = await videoSchneiden(datei, { von, bis, ohneTon }, 1e9);
      const aus = path.join(ordner, 'aus.mp4'); fs.writeFileSync(aus, Buffer.from(await ergebnis.arrayBuffer()));
      const drin = pruefsummen(aus).map((s) => bilder.indexOf(s)), letztes = Math.max(...drin) / 30, titel = `${name} ${von}–${bis}${ohneTon ? ' ohne Ton' : ''}`;
      pruefe(`${titel}: nichts hinter dem Ende, höchstens wenige Bilder früher`, !drin.includes(-1) && letztes < bis && letztes > bis - 0.45, `letztes Bild ${letztes.toFixed(3)} s`);
      const knapp = await videoSchneiden(datei, { von, bis, ohneTon }, Math.floor(e.bytes * 0.8)).catch((f) => f);
      pruefe(`${titel}: Grenze greift vorher, gezählt ${(knapp.bytes / e.bytes * 100).toFixed(0)} % der fertigen Datei`, knapp instanceof ZuGross && knapp.bytes <= e.bytes * 1.02);
    }
  }
  fs.rmSync(ordner, { recursive: true });
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
