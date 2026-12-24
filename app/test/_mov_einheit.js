/**
 * QuickTime vom iPhone → MP4 (web/server/mov.js, medien.js). OF Allein 1.
 *
 * iphone-hochkant.mov: H.264 + AAC, hochkant über die Drehangabe, mit
 * Aufnahmeort, geschrieben von Apples AVFoundation (320×180, 1,5 s).
 *
 * Start: node test/_mov_einheit.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Bunny = require('../../web/server/bunny');
const { movZuMp4, MovFehler } = require('../../web/server/mov');
const { ffprobePfad } = require('../../web/server/videopruefung');

let ok = 0;
let alle = 0;
const pruefe = (name, wahr, zusatz = '') => {
  alle++;
  if (wahr) ok++;
  console.log(`  ${wahr ? 'OK  ' : 'FEHL'} ${name}${wahr || !zusatz ? '' : ` — ${zusatz}`}`);
};
const probe = (bytes) => {
  const datei = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'mov-')), 'v');
  fs.writeFileSync(datei, bytes);
  const d = JSON.parse(execFileSync(ffprobePfad(), ['-v', 'error', '-show_entries', 'packet=stream_index,size', '-show_packets', '-show_streams', '-of', 'json', datei]));
  fs.rmSync(path.dirname(datei), { recursive: true });
  const bild = d.streams.find((s) => s.codec_name === 'h264');
  return {
    bild,
    ton: d.streams.find((s) => s.codec_name === 'aac'),
    drehung: Number(bild?.tags?.rotate ?? bild?.side_data_list?.[0]?.rotation ?? 0),
    bildBytes: d.packets.filter((p) => d.streams[p.stream_index] === bild).map((p) => p.size).join(),
  };
};
const fehlerVon = (p) => p.then(() => null, (e) => e);

(async () => {
  const mov = fs.readFileSync(path.join(__dirname, 'ersatzmedien/iphone-hochkant.mov'));
  pruefe('Vorher: Server lehnt die iPhone-Aufnahme ab', /Dieses Format geht nicht/.test(Bunny.inhaltPruefen('insights', 'video/quicktime', mov)));
  pruefe('Die Vorlage trägt einen Aufnahmeort', mov.includes('+52.5200'));

  const mp4 = await movZuMp4(mov);
  for (const ordner of ['insights', 'stories', 'messages', 'posts']) pruefe(`Umgepackt geht sie durch (${ordner})`, Bunny.inhaltPruefen(ordner, 'video/mp4', mp4) === null);
  const a = probe(mov);
  const b = probe(mp4);
  pruefe('Bild unverändert übernommen', a.bildBytes === b.bildBytes && b.bildBytes.length > 0);
  pruefe('Hochkant bleibt hochkant', a.drehung !== 0 && a.drehung === b.drehung, `${a.drehung} / ${b.drehung}`);
  pruefe('Ton bleibt', !!b.ton);
  pruefe('Länge bleibt', Math.abs(a.bild.duration - b.bild.duration) < 0.15, `${a.bild.duration} / ${b.bild.duration}`);
  pruefe('Aufnahmeort ist weg', !mp4.includes('+52.5200') && !mp4.includes('ISO6709'));

  const kaputt = await fehlerVon(movZuMp4(mov.subarray(0, 600)));
  pruefe('Abgeschnittene Datei: fester Satz', kaputt instanceof MovFehler, String(kaputt));
  const voll = await Promise.all([1, 2, 3].map(() => fehlerVon(movZuMp4(mov))));
  pruefe('Höchstens zwei zugleich', voll.filter(Boolean).length === 1);
  pruefe('Danach wieder frei', (await fehlerVon(movZuMp4(mov))) === null);

  // Gebaute Dateien: die Tabelle der Bildgrößen verspricht mehr, als da ist.
  // setzen('stsz', 8, wert): Zahl in der ersten Tabelle dieser Art (Bildspur).
  const gebaut = (aendern) => { const b = Buffer.from(mov); aendern((art, ab, wert) => b.writeUInt32BE(wert, b.indexOf(art) + ab)); return b; };
  const ALLE = 0xffffffff;
  const start = Date.now();
  let laengste = 0; let zuletzt = Date.now();
  const puls = setInterval(() => { laengste = Math.max(laengste, Date.now() - zuletzt); zuletzt = Date.now(); }, 10);
  const riesig = await fehlerVon(movZuMp4(gebaut((setzen) => { setzen('stts', 12, ALLE); setzen('stsz', 8, 1); setzen('stsz', 12, ALLE); setzen('stsc', 28, ALLE); setzen('stco', 12, 0); setzen('stco', 16, 0); }), { zeitMs: 4000 }));
  pruefe('Tabellen mit 4 Milliarden Einträgen: fester Satz', riesig instanceof MovFehler, String(riesig));
  const doppelt = await fehlerVon(movZuMp4(gebaut((setzen) => { setzen('stsz', 8, 1300); setzen('stco', 12, 36); setzen('stco', 16, 36); })));
  pruefe('Mehr Bilddaten, als die Datei lang ist: abgelehnt', doppelt instanceof MovFehler, String(doppelt));
  clearInterval(puls);
  pruefe('Der Server antwortet dabei weiter', laengste < 500, `${laengste} ms`);
  pruefe('Ende nach spätestens der Zeitgrenze', Date.now() - start < 8000, `${Date.now() - start} ms`);
  const zeit = await fehlerVon(movZuMp4(mov, { zeitMs: 1 }));
  pruefe('Zeitgrenze greift', /rechtzeitig/.test(String(zeit)), String(zeit));
  const roh = Buffer.from(mov); roh.write('sowt', roh.indexOf('mp4a'), 'latin1');
  const pcm = await fehlerVon(movZuMp4(roh));
  pruefe('Unkomprimierter Ton: fester Satz', /Der Ton dieses Videos/.test(String(pcm)), String(pcm));
  const ab = new AbortController(); const dauer = [movZuMp4(mov, { signal: ab.signal }), movZuMp4(mov, { signal: ab.signal })].map(fehlerVon); ab.abort();
  pruefe('Abbruch beendet beide sofort', (await Promise.all(dauer)).every((e) => /abgebrochen/.test(String(e))));
  pruefe('Danach geht es normal weiter', (await fehlerVon(movZuMp4(mov))) === null);

  // Der ganze Weg bis vor den Speicher: was medien.js ablegen will.
  delete process.env.MEDIEN_ANBIETER;
  const { hochladenDatei } = require('../../web/server/medien');
  const abgelegt = [];
  const client = { storage: { from: () => ({
    upload: async (pfad, inhalt, o) => { abgelegt.push({ pfad, inhalt, typ: o.contentType }); return { data: { id: 'x' }, error: null }; },
    getPublicUrl: (pfad) => ({ data: { publicUrl: 'http://127.0.0.1/' + pfad } }),
    createSignedUrl: async () => ({ data: { signedUrl: 'http://127.0.0.1/s' } }),
  }) } };
  const schicken = (typ, inhalt) => hochladenDatei(client, 'aaaa', 'insights', typ, inhalt);
  let e = await schicken('video/quicktime', mov);
  pruefe('Insight: als MP4 abgelegt', e.ok && abgelegt[0].typ === 'video/mp4' && /\.mp4$/.test(abgelegt[0].pfad) && Bunny.inhaltPruefen('insights', 'video/mp4', abgelegt[0].inhalt) === null, e.error);
  e = await schicken('video/mp4', mov);
  pruefe('Falsch als MP4 gemeldetes QuickTime wird auch umgepackt', e.ok && abgelegt[1].inhalt.toString('latin1', 8, 12) !== 'qt  ', e.error);
  e = await schicken('video/quicktime', mp4);
  pruefe('MP4 mit Endung .mov bleibt Byte für Byte', e.ok && abgelegt[2].typ === 'video/mp4' && abgelegt[2].inhalt.equals(mp4), e.error);
  e = await schicken('video/quicktime', Buffer.concat([mov.subarray(0, 40), Buffer.alloc(200)]));
  pruefe('Kaputtes QuickTime: nichts abgelegt', !e.ok && abgelegt.length === 3 && /beschädigt/.test(e.error), e.error);

  console.log(`\n${ok}/${alle} Prüfungen`);
  process.exitCode = ok === alle ? 0 : 1;
})();
