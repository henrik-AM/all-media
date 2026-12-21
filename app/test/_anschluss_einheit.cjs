#!/usr/bin/env node
/** Bremse je Anschluss: richtiger Schlüssel hinter Render/Cloudflare (web/server/anschluss.js). */
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const web = createRequire(join(__dirname, '../../web/server/app.js'));
const express = web('express'), rateLimit = web('express-rate-limit'), { anschlussAdresse } = web('./anschluss');
const quelle = require('node:fs').readFileSync(join(__dirname, '../../web/server/app.js'), 'utf8');

(async () => {
  assert.match(quelle, /keyGenerator: \(req\) => rateLimit\.ipKeyGenerator\(anschlussAdresse\(req\)\)/);
  const starten = (umgebung) => new Promise((ok) => {
    const app = express(); app.set('trust proxy', 1);
    app.use(rateLimit({ windowMs: 60000, max: 2, keyGenerator: (req) => rateLimit.ipKeyGenerator(anschlussAdresse(req, umgebung)) }));
    app.get('/', (_q, r) => r.end('ok')); const s = app.listen(0, '127.0.0.1', () => ok(s));
  });
  const ruf = (s, kopf) => fetch('http://127.0.0.1:' + s.address().port, { headers: kopf }).then((r) => r.status);
  const xff = (ip) => `${ip}, 172.68.193.194, 10.199.210.63`;

  let s = await starten({ RENDER: 'true' });
  const a = { 'cf-connecting-ip': '203.0.113.5', 'x-forwarded-for': xff('203.0.113.5') };
  assert.deepEqual([await ruf(s, a), await ruf(s, a), await ruf(s, a)], [200, 200, 429]); console.log('  OK   Dritte Anfrage desselben Anschlusses gebremst');
  assert.equal(await ruf(s, { 'cf-connecting-ip': '203.0.113.6', 'x-forwarded-for': xff('203.0.113.6') }), 200); console.log('  OK   Anderer Anschluss hinter derselben Render-Station bleibt frei');
  assert.equal(await ruf(s, { ...a, 'x-forwarded-for': '198.51.100.1, ' + xff('203.0.113.5') }), 429); console.log('  OK   Erfundener x-forwarded-for umgeht die Bremse nicht');
  s.close();
  s = await starten({});
  for (const ip of ['203.0.113.1', '203.0.113.2']) await ruf(s, { 'cf-connecting-ip': ip });
  assert.equal(await ruf(s, { 'cf-connecting-ip': '203.0.113.3' }), 429); console.log('  OK   Ausserhalb von Render wird cf-connecting-ip nicht geglaubt');
  s.close(); console.log('\n  4 von 4 Prüfungen bestanden');
})().catch((e) => { console.error('  FEHL', e.message); process.exit(1); });
