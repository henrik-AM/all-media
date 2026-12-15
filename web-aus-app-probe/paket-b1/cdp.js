// Hilfe: an laufendes Chrome hängen, Seite all-media.app holen, Code ausführen.
const { chromium } = require(process.env.WT + '/app/node_modules/playwright-core');
module.exports = async function mit(fn) {
  const b = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 20000 });
  const ctx = b.contexts()[0];
  let p = ctx.pages().find(x => x.url().startsWith('https://all-media.app')) || ctx.pages()[0];
  try { await fn(p, ctx); process.exit(0); } catch (e) { console.error("ABBRUCH", e.message.slice(0, 400)); process.exit(1); }
};
