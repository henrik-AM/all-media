// Echte Transpilation + echter Blob-Zusammenleger, ohne Netzwerk oder Konten.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { zusammengelegt } = require('./_modulquelle');

const original = fs.readFileSync(path.join(__dirname, '../lib/medien.ts'), 'utf8');
function bundle(quelle = original, haupt = 'export const pruefung = true;', krypto) {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'modulquelle-medien-'));
  try {
    for (const [name, text] of [['medien', quelle], ['probe', haupt], ...(krypto ? [['krypto', krypto]] : [])]) {
      fs.writeFileSync(path.join(ordner, `${name}.js`), ts.transpileModule(text, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
      }).outputText);
    }
    return zusammengelegt(ordner, 'probe.js');
  } finally {
    fs.rmSync(ordner, { recursive: true, force: true });
  }
}

for (const env of [undefined, {}, { EXPO_PUBLIC_WEB_URL: 'https://fremd.invalid' }]) {
  test(`Bundle: Medien und Instants bleiben lokal (process ${JSON.stringify(env)})`, async () => {
    const origin = 'http://localhost:3300';
    const aufrufe = [];
    const ctx = vm.createContext({ location: { origin }, console,
      ...(env === undefined ? {} : { process: { env } }),
      // Ausschließlich Mitschnitt: kein echtes fetch im Kontext.
      fetch: async (url, opts) => {
        aufrufe.push({ url, opts });
        return { ok: true, json: async () => ({ ok: true, bild: 'lokales-bild', dateien: [] }) };
      },
    });
    vm.runInContext(bundle().replace(/^export\s+/gm, ''), ctx);
    const client = { auth: { getSession: async () => ({ data: {
      session: { access_token: 'synthetischer-token', user: { id: 'offline' } },
    } }) } };
    ctx.client = client;
    await vm.runInContext("medienAnfrage(client, '/api/medien/unterschreiben', { pfade: ['posts/offline.jpg'] })", ctx);
    assert.equal(await vm.runInContext("signiereEine(client, 'instants/offline.jpg')", ctx), 'lokales-bild');
    assert.deepEqual(aufrufe.map(a => a.url), [
      origin + '/api/medien/unterschreiben', origin + '/api/instants/signatur',
    ]);
    assert.equal(vm.runInContext('medienServerBasis()', ctx), origin);
    assert.ok(aufrufe.every(a => a.opts.headers.Authorization === 'Bearer synthetischer-token'));
    assert.ok(aufrufe.every(a => a.opts.redirect === 'error'));
  });
}

for (const name of ['aktionen', 'daten']) {
  test(`Bundle: echtes ${name} mit Krypto und allen Importersetzungen ausführbar`, () => {
    const lesen = n => fs.readFileSync(path.join(__dirname, `../lib/${n}.ts`), 'utf8');
    const quelle = bundle(original, lesen(name), lesen('krypto'));
    const ctx = vm.createContext({ location: { origin: 'http://localhost:3300' }, console });
    ctx.self = ctx;
    vm.runInContext(quelle.replace(/^export\s+/gm, ''), ctx);
    assert.equal(vm.runInContext('medienServerBasis()', ctx), 'http://localhost:3300');
  });
}

test('Bundle: geänderte Medien-Serverdeklaration bricht vor Ausführung ab', () => {
  assert.throws(() => bundle(original.replace('const server=', 'const neuerServer=')), /erwartet 2 lokale Serverersetzungen, gefunden 1/);
});
test('Bundle: geänderte Instants-Serverdeklaration bricht vor Ausführung ab', () => {
  assert.throws(() => bundle(original.replace('const server =', 'const neuerServer =')), /erwartet 2 lokale Serverersetzungen, gefunden 1/);
});
test('Bundle: unbekannter Serverrückfall bricht vor Ausführung ab', () => {
  assert.throws(() => bundle(original.replace(/\|\| WEBSITE/g, "|| 'https://anders.invalid'")), /unbekannte Serverdeklaration/);
});
