// Nur fotografieren (Name als Argument), optional vorher warten (WARTE ms).
const { mit, BILDER } = require('./cdp');
mit(async (p) => { await p.waitForTimeout(Number(process.env.WARTE || 0)); await p.screenshot({ path: BILDER + '/' + process.argv[2] + '.png' }); console.log((await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 300)); });
