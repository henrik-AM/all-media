#!/usr/bin/env node
/**
 * gemeinsam/karte.js als Zeichenkette nach components/karteQuelle.ts legen —
 * für die WebView der App (Begründung im Kopf von karte.js).
 *
 *   node tools/karte-quelle.js            schreiben
 *   node tools/karte-quelle.js --pruefen  nur vergleichen, Ausgang 1 bei Abweichung
 */
const fs = require('node:fs');
const path = require('node:path');

const QUELLE = path.join(__dirname, '../../gemeinsam/karte.js');
const ZIEL = path.join(__dirname, '../components/karteQuelle.ts');

function erzeugen() {
  const text = fs.readFileSync(QUELLE, 'utf8');
  // Der Text steht in einem <script>-Block; ein schließendes Tag darin beendete ihn.
  if (/<\/script|<!--/i.test(text)) throw new Error('karte.js darf weder </script noch <!-- enthalten');
  // Kommentare gehören nicht in die WebView: nur ganze Zeilen, die reiner Kommentar sind.
  const ohne = text.replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*\n/gm, '').replace(/^[ \t]*\/\/.*\n/gm, '');
  return `/* Erzeugt aus gemeinsam/karte.js von tools/karte-quelle.js — nicht von Hand ändern. */\nexport const KARTEN_QUELLE = ${JSON.stringify(ohne)};\n`;
}

if (require.main === module) {
  const neu = erzeugen();
  if (process.argv.includes('--pruefen')) {
    const gleich = fs.existsSync(ZIEL) && fs.readFileSync(ZIEL, 'utf8') === neu;
    console.log(gleich ? 'OK karteQuelle.ts ist aktuell' : 'FEHL karteQuelle.ts ist veraltet: node tools/karte-quelle.js');
    process.exit(gleich ? 0 : 1);
  }
  fs.writeFileSync(ZIEL, neu);
  console.log(`geschrieben: ${path.relative(process.cwd(), ZIEL)} (${neu.length} Zeichen)`);
}
module.exports = { erzeugen, ZIEL };
