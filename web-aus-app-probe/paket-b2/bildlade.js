// Seite laden und fotografieren (Name als Argument).
const { mit, BILDER } = require('./cdp');
mit(async (p) => { await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(10000); await p.screenshot({ path: BILDER + '/' + process.argv[2] + '.png' }); console.log('TEXT', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 200)); console.log('FÄCHER', await p.evaluate(() => Object.keys(localStorage).length)); });
