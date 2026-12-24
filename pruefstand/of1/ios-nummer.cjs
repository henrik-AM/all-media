// Simulator: eigene Telefonnummer in den Einstellungen ändern (lokale Supabase).
const { execFileSync } = require('node:child_process');
const u = require('./ios-ui.cjs');
const { loeschen, tippen } = require('./ios-tippen.cjs');
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-d', 'postgres', '-qAt'], { input: s, encoding: 'utf8' }).trim();
const ICH = require('../../app/test/_kontenpool').konten().pruefId;
(async () => {
  const alt = sql(`select phone from profiles where id='${ICH}'`), neu = '4915550182' + (100 + Math.floor(Math.random() * 900));
  try {
    for (let i = 0; i < 5 && u.elemente().some((e) => e.text === 'Kamera' && e.f.y < 120); i++) { await u.tipp('Einstellungen', (e) => /Einstellungen$/.test(e.text) && e.f.y > 760); await u.warte(1500); } console.log(u.elemente().filter((e) => e.text && e.f.y > 130 && e.f.y < 760 && e.typ !== 'Slider').map((e) => e.text).join(' / ').slice(0, 600));
    for (let i = 0; i < 6; i++) { try { await u.tipp('Telefonnummer ändern', (e) => /Telefonnummer ändern/.test(e.text) && e.f.y > 130 && e.f.y < 740, 2); break; } catch (e) { if (i === 5) throw e; u.scroll(200, 650, 200, 350); await u.warte(700); } }
    await u.warte(1200);
    const feld = await u.finde('Feld', (e) => e.typ === 'TextField' && e.f.y > 250);
    await u.tipp('Feld', (e) => e.typ === 'TextField' && e.f.y === feld.f.y); await loeschen(20); await tippen('00' + neu); u.bild('n1');
    await u.tipp('Speichern', (e) => /^(Speichern|Ändern|Fertig|Übernehmen|Nummer speichern)$/.test(e.text) && e.typ !== 'StaticText'); await u.warte(900); u.bild('n2'); await u.warte(1200);
    const steht = sql(`select phone from profiles where id='${ICH}'`);
    console.log(steht.replace(/\D/g, '').replace(/^00/, '') === neu ? 'OK   Neue Nummer steht in der Datenbank' : 'FEHL ' + steht + ' statt ' + neu);
  } finally { sql(`update profiles set phone='${alt}' where id='${ICH}'`); }
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 1500)); process.exitCode = 1; u.bild('n2'); });
