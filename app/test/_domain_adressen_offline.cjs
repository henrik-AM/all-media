// Deploy-Prüfung ohne Netzwerk, Git-Mutationen oder Supabase.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const quelle = fs.readFileSync(path.join(__dirname, '../tools/deploy-pruefen.js'), 'utf8');
const DOMAIN = 'https://all-media.app';
const RENDER = 'https://all-media-website.onrender.com';
const COMMIT = 'abcdef1234567890';

async function pruefung(antworten, env = {}, vorfahr = true, cache = {}) {
  const aufrufe = [], leerungen = [];
  let zeit = 0;
  const ende = {};
  const kontext = {
    __dirname: path.join(__dirname, '../tools'),
    require: (name) => {
      if (name === 'path') return path;
      if (name === 'os') return { homedir: () => '/nirgends' };
      if (name === 'fs') return { readFileSync: () => { throw new Error('kein Vault im Test'); } };
      if (name === '../../gemeinsam/erstellen') return require('../../gemeinsam/erstellen');
      assert.equal(name, 'child_process');
      return { execSync: (befehl) => {
        if (/merge-base/.test(befehl)) {
          if (!vorfahr) throw new Error('Ziel noch nicht enthalten');
          return '';
        }
        if (/log -1/.test(befehl)) return 'abcdef1';
        if (/rev-parse/.test(befehl)) return 'abcdef1';
        return '';
      } };
    },
    process: { env: { AM_DEPLOY_MINUTEN: '1', CLOUDFLARE_API_TOKEN: 'test-token', CLOUDFLARE_ZONE_ID: 'test-zone', ...env }, exit: (code) => { ende.code = code; throw ende; } },
    console: { log() {}, error() {} },
    Date: { now: () => (zeit += 20000) },
    AbortSignal,
    setTimeout: (fertig) => fertig(),
    fetch: async (url, optionen = {}) => {
      if (url.startsWith('https://api.cloudflare.com/')) {
        leerungen.push({ url, body: JSON.parse(optionen.body) });
        return { status: cache.status || 200, json: async () => ({ success: !cache.status, errors: [{ message: 'abgelehnt' }] }) };
      }
      if (url.endsWith('/')) return { headers: new Headers(cache.alter ? { age: cache.alter } : {}), text: async () => `<script src="/_expo/static/js/web/index-${url === RENDER + '/' ? 'neu' : cache.bundle || 'neu'}.js">` };
      if (url.includes('/_expo/')) return { ok: !cache.bundleFehlt, status: cache.bundleFehlt ? 404 : 200 };
      aufrufe.push(url);
      const antwort = antworten[url.replace('/api/version', '')];
      if (antwort instanceof Error) throw antwort;
      return { status: antwort?.status || 200, json: async () => ({ commit: antwort?.commit, gestartet: 'jetzt' }) };
    },
  };
  await vm.runInNewContext(quelle, kontext).catch((e) => { if (e !== ende) throw e; });
  return { code: ende.code, aufrufe, leerungen };
}

test('Domain und Render müssen beide denselben erreichten Commit melden', async () => {
  const r = await pruefung({ [DOMAIN]: { commit: COMMIT }, [RENDER]: { commit: COMMIT } });
  assert.equal(r.code, 0);
  assert.deepEqual(r.aufrufe, [DOMAIN + '/api/version', RENDER + '/api/version']);
});
test('Verschiedene Commits reichen auch bei enthaltenem Ziel nicht', async () => {
  assert.equal((await pruefung({ [DOMAIN]: { commit: COMMIT }, [RENDER]: { commit: 'bbbbbbb' } })).code, 1);
});
test('Ausfall einer Adresse verhindert Erfolg', async () => {
  assert.equal((await pruefung({ [DOMAIN]: { commit: COMMIT }, [RENDER]: new Error('offline') })).code, 1);
});
test('Gleicher alter Commit ohne Ziel verhindert Erfolg', async () => {
  assert.equal((await pruefung({ [DOMAIN]: { commit: COMMIT }, [RENDER]: { commit: COMMIT } }, {}, false)).code, 1);
});
test('AM_WEBSITE ergänzt beide Pflichtadressen und entfernt abschließenden Schrägstrich', async () => {
  const extra = 'https://pruefung.example';
  const r = await pruefung(Object.fromEntries([DOMAIN, RENDER, extra].map((host) => [host, { commit: COMMIT }])), { AM_WEBSITE: extra + '/' });
  assert.equal(r.code, 0);
  assert.deepEqual(r.aufrufe, [extra + '/api/version', DOMAIN + '/api/version', RENDER + '/api/version']);
});
test('Fehlender oder ungültiger Commit wird abgewiesen', async () => {
  for (const commit of [undefined, 'keine-commit-id']) {
    assert.equal((await pruefung({ [DOMAIN]: { commit }, [RENDER]: { commit } })).code, 1);
  }
});
const LIVE = { [DOMAIN]: { commit: COMMIT }, [RENDER]: { commit: COMMIT } };
test('Nach dem Deploy werden genau Startseite und Favicon geleert', async () => {
  const r = await pruefung(LIVE);
  assert.equal(r.code, 0);
  assert.equal(r.leerungen.length, 1);
  assert.deepEqual({ ...r.leerungen[0].body }, { files: [DOMAIN + '/', DOMAIN + '/favicon.ico'] });
});
test('Nicht live: Cache bleibt unberührt', async () => {
  assert.equal((await pruefung(LIVE, {}, false)).leerungen.length, 0);
});
test('Cache nicht geleert, alte Startseite oder fehlendes Bundle: Ausgang 3', async () => {
  assert.equal((await pruefung(LIVE, { CLOUDFLARE_API_TOKEN: '' })).code, 3);
  assert.equal((await pruefung(LIVE, {}, true, { status: 403 })).code, 3);
  assert.equal((await pruefung(LIVE, {}, true, { bundle: 'alt' })).code, 3);
  assert.equal((await pruefung(LIVE, {}, true, { bundleFehlt: true })).code, 3);
});
test('Leeren meldet Erfolg, Startseite bleibt alt bei gleichem Bundle: Ausgang 3', async () => {
  assert.equal((await pruefung(LIVE, {}, true, { alter: '5000' })).code, 3);
});
