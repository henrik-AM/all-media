const KONTENPOOL = require('./_kontenpool').konten(); // Schema 138: Konten des Prüfplatzes
// Ausführung: node --test app/test/_egress_offline.js. Kein Konto, kein Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const { cloudMedium, medienEgressSchuetzen } = require('./_medien_egressschutz');
const wurzel = process.env.AM_EGRESS_QUELLE || path.join(__dirname, '../..');

function web({ sparen = false } = {}) {
  const quelle = fs.readFileSync(path.join(wurzel, 'web/public/app.js'), 'utf8');
  const ast = ts.createSourceFile('app.js', quelle, ts.ScriptTarget.Latest, true);
  const funktionen = ast.statements.filter((s) => ts.isFunctionDeclaration(s) &&
    ['videoElement', 'reelsBeobachten'].includes(s.name?.text)).map((s) => s.getText(ast)).join('\n');
  const videos = Array.from({ length: 8 }, (_, i) => ({
    dataset: { quelle: `https://example.invalid/${i}.mp4` }, quelle: null,
    paused: true, geladen: 0, events: {},
    closest() { return null; },
    hasAttribute() { return this.quelle !== null; },
    set src(v) { this.quelle = v; },
    removeAttribute() { this.quelle = null; },
    load() { this.geladen++; },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    addEventListener(art, fn) { this.events[art] = fn; },
  }));
  let observer, mutation;
  const feed = { isConnected: true };
  const document = { hidden: false, events: {}, getElementById: () => feed,
    addEventListener(art, fn) { this.events[art] = fn; },
    removeEventListener(art) { delete this.events[art]; } };
  const kontext = vm.createContext({ document, tonAus: true,
    main: { querySelectorAll: () => videos }, schalterAn: () => sparen,
    esc: (s) => s,
    IntersectionObserver: class {
      constructor(fn, opts) { observer = this; this.fn = fn; this.opts = opts; }
      observe() {} unobserve() {} disconnect() { this.aus = true; }
    },
    MutationObserver: class {
      constructor(fn) { mutation = this; this.fn = fn; }
      observe() {} disconnect() { this.aus = true; }
    },
  });
  vm.runInContext(`let reelsStoppen = () => {};\n${funktionen}\nreelsBeobachten();`, kontext);
  const sichtbar = (index, an = true) => ({ target: videos[index], isIntersecting: an,
    intersectionRatio: an ? 1 : 0 });
  return { videos, observer, mutation, feed, document, kontext, sichtbar };
}

test('Website: Reel-HTML hat keine aktive Quelle, Einzelplayer weiterhin schon', () => {
  const { kontext } = web();
  const reel = vm.runInContext("videoElement('x', 'film.mp4', 'bild.jpg', 'loop muted', true)", kontext);
  assert.match(reel, /data-quelle="film.mp4"/);
  assert.doesNotMatch(reel, /\ssrc=/);
  assert.match(reel, /preload="none"/);
  assert.match(vm.runInContext("videoElement('x', 'film.mp4')", kontext), /\ssrc="film.mp4"/);
});
test('Website: acht Reels beim Aufbau ohne Quelle; nur sichtbares Reel lädt', () => {
  const w = web();
  assert.equal(w.videos.filter((v) => v.quelle).length, 0);
  w.observer.fn(w.videos.map((v, i) => w.sichtbar(i, i === 0)));
  assert.equal(w.videos.filter((v) => v.quelle).length, 1);
  assert.equal(w.videos[0].paused, false);
  assert.equal(w.observer.opts.root, w.feed);
});
test('Website: Wegwischen entfernt Quelle und stoppt Pufferung', () => {
  const w = web();
  w.observer.fn([w.sichtbar(0)]);
  w.observer.fn([w.sichtbar(1), w.sichtbar(0, false)]);
  assert.equal(w.videos[0].quelle, null);
  assert.equal(w.videos[0].geladen, 1);
  assert.equal(w.videos[0].paused, true);
  assert.equal(w.videos[1].paused, false);
});
test('Website: Datensparen lädt erst beim Tippen', () => {
  const w = web({ sparen: true });
  w.observer.fn([w.sichtbar(0)]);
  assert.equal(w.videos[0].quelle, null);
  w.videos[0].events.click();
  assert.ok(w.videos[0].quelle);
});
test('Website: Hintergrund und Seitenwechsel entladen Player und räumen Beobachter auf', () => {
  const w = web();
  w.observer.fn([w.sichtbar(0)]);
  w.document.hidden = true;
  w.document.events.visibilitychange();
  assert.equal(w.videos[0].quelle, null);
  w.observer.fn([w.sichtbar(1)]);
  assert.equal(w.videos[1].quelle, null);
  w.feed.isConnected = false;
  w.mutation.fn();
  assert.equal(w.observer.aus, true);
  assert.equal(w.mutation.aus, true);
  assert.equal(w.document.events.visibilitychange, undefined);
});

function appLaden(datei, optionen = {}) {
  const quellen = [];
  let zustand = 0;
  const universell = new Proxy(function () { return universell; }, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : universell });
  const react = { forwardRef: (fn) => fn, useEffect() {}, useId: () => 'probe',
    useImperativeHandle() {}, useCallback: (fn) => fn, useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
    useState: (v) => [Object.hasOwn(optionen.zustaende || {}, zustand)
      ? optionen.zustaende[zustand++] : (zustand++, v), () => {}],
    createElement: (typ, props, ...kinder) => ({ typ, props: { ...props, kinder } }),
  };
  const module = { exports: {} };
  const videos = Array.from({ length: 8 }, (_, i) => ({ id: String(i), userId: 'u', mediaUri: `${i}.mp4` }));
  const mocks = { ...react, __esModule: true, default: react,
    useVideoPlayer: (quelle) => { quellen.push(quelle); return {}; },
    useEventListener() {}, aktiveWiedergabe() {},
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    themenStyles: () => ({}), StyleSheet: { create: (v) => v },
    useDaten: () => ({ users: {}, videos, keinInteresse: [] }),
    useReposts: () => ({ istRepostet: () => false }),
    // E16-6 (6.7): Folgen-Knopf mit drei Zuständen.
    useProfil: () => ({ eigeneVideos: [], geteiltZaehler: {}, folgtPerson: () => false, folgeZustand: () => 'keiner', folgenUmschalten() {} }),
    useEinstellungen: () => ({ an: () => !!optionen.sparen }),
    useImpressionen: () => ({}),
  };
  const kontext = vm.createContext({ module, exports: module.exports,
    require: (name) => name.endsWith('/gemeinsam/teilen-links') ? require(path.join(wurzel, 'gemeinsam/teilen-links')) : new Proxy(mocks, { get: (obj, key) => key in obj ? obj[key] : universell }),
  });
  const js = ts.transpileModule(fs.readFileSync(path.join(wurzel, datei), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  vm.runInContext(js, kontext);
  return { exports: module.exports, quellen, videos };
}
test('App: zurückgehaltenes Video erreicht weder Player noch Ersatzbild', () => {
  const a = appLaden('app/components/Videoflaeche.tsx');
  const aus = a.exports.Videoflaeche({ id: 'x', quelle: 'x.mp4', laden: false }, null);
  assert.equal(a.quellen[0], null);
  assert.equal(aus.props.bild, undefined);
  a.exports.Videoflaeche({ id: 'x', quelle: 'x.mp4', laden: true }, null);
  assert.equal(a.quellen[1], 'x.mp4');
});
function flaeche(element) {
  if (element?.props && Object.hasOwn(element.props, 'laden')) return element;
  for (const kind of element?.props?.kinder?.flat(Infinity) || []) {
    const gefunden = flaeche(kind);
    if (gefunden) return gefunden;
  }
}
for (const [name, optionen, props, erwartet] of [
  ['Start', {}, {}, 0],
  ['Wischen', { zustaende: { 6: '4' } }, {}, 4],
  ['Profilziel', { zustaende: { 6: '0' } }, { startBei: '6' }, 6],
  ['Datensparen', { sparen: true }, {}, -1],
  ['Hintergrund', { zustaende: { 10: false } }, {}, -1],
]) test(`App-Feed: ${name}, höchstens eine Quelle bei acht Reels`, () => {
  const a = appLaden('app/screens/video/VideoFeedScreen.tsx', optionen);
  const baum = a.exports.VideoFeedScreen(props);
  const liste = baum.props.kinder[0];
  const geladen = a.videos.map((item, index) =>
    flaeche(liste.props.renderItem({ item, index })).props.laden);
  assert.deepEqual(geladen, a.videos.map((_, i) => i === erwartet));
});

test('Prüfbrowser: Storage-Downloads und Bildtransformationen in allen Buckets gesperrt', () => {
  for (const pfad of ['/storage/v1/object/sign/media/x.mp4?t=x',
    '/storage/v1/object/public/anderer/x', '/storage/v1/render/image/sign/media/x']) {
    assert.equal(cloudMedium(`https://projekt.supabase.co${pfad}`), true);
  }
  for (const host of ['localhost', '127.0.0.1', '127.0.0.2', '[::1]']) {
    assert.equal(cloudMedium(`http://${host}/storage/v1/object/public/media/x`), false);
  }
  assert.equal(cloudMedium('https://localhost.fremd.invalid/storage/v1/object/public/media/x'), true);
});
test('Prüfbrowser: Schutz wird nur einmal registriert', async () => {
  let anzahl = 0;
  const ziel = { route() { anzahl++; } };
  await medienEgressSchuetzen(ziel);
  await medienEgressSchuetzen(ziel);
  assert.equal(anzahl, 1);
});
test('Prüfbrowser: Bunny-Zonen und konfigurierter CDN-Host fallen unter die Sperre', () => {
  const vorher = process.env.BUNNY_PULL_HOST;
  try {
    process.env.BUNNY_PULL_HOST = 'https://medien.example.invalid';
    assert.equal(cloudMedium('https://zone.b-cdn.net/avatars/a.jpg?token=x'), true);
    assert.equal(cloudMedium('https://zone.b-cdn.net./bild.jpg'), true);
    assert.equal(cloudMedium('https://medien.example.invalid/film.mp4'), true);
    assert.equal(cloudMedium('https://zone.b-cdn.net.fremd.invalid/bild.jpg'), false);
    assert.equal(cloudMedium('https://medien.example.invalid.fremd.invalid/film.mp4'), false);
  } finally {
    if (vorher === undefined) delete process.env.BUNNY_PULL_HOST;
    else process.env.BUNNY_PULL_HOST = vorher;
  }
});
test('Prüfbrowser: Bunny-Ersatz gibt es nur für Beispiele und frische Uploads', () => {
  const { festesBeispiel, eigenerUploadDiesesLaufs } = require('./_medien_egressschutz');
  const basis = 'https://zone.b-cdn.net';
  const signatur = '?token=HS256-beispiel-token&expires=1795370000';
  const bild = '/avatars/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa-1795369999999-' + 'a'.repeat(32) + '.jpg';
  assert.equal(festesBeispiel(basis + '/beispiel/reel-01.mp4' + signatur), 'video');
  assert.equal(festesBeispiel(basis + '/beispiel/reel-01.mp4'), null);
  assert.equal(festesBeispiel(basis + '/stories/reel-01.mp4' + signatur), null);
  assert.equal(eigenerUploadDiesesLaufs(basis + bild + signatur, 1795369999998), 'bild');
  assert.equal(eigenerUploadDiesesLaufs(basis + bild + signatur, 1795370000000), null);
  assert.equal(eigenerUploadDiesesLaufs(basis + bild, 1795369999998), null);
});
test('Prüfbrowser: _konto schützt neue Seiten und Kontexte, Service Worker bleiben aus', async () => {
  const registriert = [];
  const seite = () => ({ evaluate() {}, goto() {}, reload() {},
    route: async (muster) => registriert.push(muster) });
  const optionen = [];
  const browser = {
    newPage: async (opts) => { optionen.push(opts); return seite(); },
    newContext: async (opts) => {
      optionen.push(opts);
      return { route: async (muster) => registriert.push(muster), newPage: async () => seite() };
    },
  };
  const chromium = { launch: async () => browser };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '_konto.js'), 'utf8'), {
    module, process: { env: {} }, setTimeout,
    require: (name) => {
      if (name === './_nur_testkonten') return { nurTestkonto: (v) => v };
      if (name === './_testpasswoerter') return { PRUEFKONTO_PASS: 'lokale-attrappe' };
      if (name === 'playwright-core') return { chromium };
      if (name === './_medien_egressschutz') return { medienEgressSchuetzen };
      if (name === './_anmelden') return { seiteAnmelden: async () => {} }; // Captcha C8
      throw new Error(`Unerwarteter Import: ${name}`);
    },
  });
  const b = await chromium.launch();
  await b.newPage({ serviceWorkers: 'allow' });
  const kontext = await b.newContext({ serviceWorkers: 'allow' });
  await kontext.newPage();
  assert.equal(registriert.length, 2);
  assert.ok(optionen.every((o) => o.serviceWorkers === 'block'));
  assert.ok(registriert.every((fn) => fn(new URL('https://test.invalid/storage/v1/object/sign/media/x'))));
});
test('Prüfbrowser: gesperrtes Medium erzwingt Fehlercode trotz process.exit(0)', () => {
  const datei = path.join(__dirname, '_medien_egressschutz.js');
  const kind = spawnSync(process.execPath, ['-e', `
    const {medienEgressSchuetzen} = require(${JSON.stringify(datei)});
    medienEgressSchuetzen({route: async (_, fn) => {
      await fn({abort: async (grund) => {if (grund !== 'blockedbyclient') throw Error(grund);}});
    }}).then(() => process.exit(0));
  `], { encoding: 'utf8' });
  assert.equal(kind.status, 2);
  assert.match(kind.stderr, /Cloud-Medium/);
});

test('Prüfbrowser: nur unsignierte feste Beispielbilder bekommen ein lokales Ersatzbild', async () => {
  const { festesBeispiel } = require('./_medien_egressschutz');
  const basis = 'https://projekt.supabase.co/storage/v1/object';
  for (const ok of ['/public/media/beispiel/story-berge.jpg', '/public/media/beispiel/x_1.PNG',
    '/public/media/beispiel/a.webp']) assert.equal(festesBeispiel(basis + ok), 'bild', ok);
  assert.equal(festesBeispiel(basis + '/public/media/beispiel/reel-01.mp4'), 'video');
  for (const nein of ['/sign/media/beispiel/story-berge.jpg?token=x', '/public/media/beispiel/story.jpg?x=1',
    '/public/media/posts/a.jpg', '/public/media/beispiel/../posts/a.jpg', '/public/media/beispiel/a.mov',
    '/public/media/beispiel/unter/a.jpg', '/public/anderer/beispiel/a.jpg', '/public/media/beispiel/%2e%2e.jpg',
    '/public/media/posts/a.mp4', '/sign/media/beispiel/reel-01.mp4?token=x'])
    assert.equal(festesBeispiel(basis + nein), null, nein);
  // Ersatz statt Sperre: kein Fehlercode, Antwort ist ein Bild.
  const datei = path.join(__dirname, '_medien_egressschutz.js');
  const kind = spawnSync(process.execPath, ['-e', `
    const {medienEgressSchuetzen, bestandspruefungSetzen} = require(${JSON.stringify(datei)});
    bestandspruefungSetzen({jetzt: Date.now, schluessel: 'k', auflisten: async () => ({ok: true, dateien: [{name: 'story-test.jpg'}, {name: 'reel-01.mp4'}]})});
    medienEgressSchuetzen({route: async (_, fn) => {
      await fn({request: () => ({url: () => ${JSON.stringify(basis + '/public/media/beispiel/story-test.jpg')}}),
        abort: async () => { throw Error('gesperrt'); },
        fulfill: async (a) => { if (a.status !== 200 || a.contentType !== 'image/png' || !a.body.length) throw Error('falsch'); }});
    }}).then(() => process.exit(0));
  `], { encoding: 'utf8' });
  assert.equal(kind.status, 0, kind.stderr);
  const video = spawnSync(process.execPath, ['-e', `
    const {medienEgressSchuetzen, bestandspruefungSetzen} = require(${JSON.stringify(datei)});
    bestandspruefungSetzen({jetzt: Date.now, schluessel: 'k', auflisten: async () => ({ok: true, dateien: [{name: 'story-test.jpg'}, {name: 'reel-01.mp4'}]})});
    medienEgressSchuetzen({route: async (_, fn) => {
      await fn({request: () => ({url: () => ${JSON.stringify(basis + '/public/media/beispiel/reel-01.mp4')}}),
        abort: async () => { throw Error('gesperrt'); },
        fulfill: async (a) => { if (a.contentType !== 'video/mp4' || a.body.subarray(4, 8).toString() !== 'ftyp') throw Error('kein mp4'); }});
    }}).then(() => process.exit(0));
  `], { encoding: 'utf8' });
  assert.equal(video.status, 0, video.stderr);
  // Andere Cloud-Medien bleiben gesperrt und werden mit Pfad genannt.
  const gesperrt = spawnSync(process.execPath, ['-e', `
    const {medienEgressSchuetzen} = require(${JSON.stringify(datei)});
    medienEgressSchuetzen({route: async (_, fn) => {
      await fn({request: () => ({url: () => ${JSON.stringify(basis + '/sign/media/posts/a.jpg?token=geheim')}}),
        abort: async () => {}, fulfill: async () => { throw Error('ersetzt'); }});
    }}).then(() => process.exit(0));
  `], { encoding: 'utf8' });
  assert.equal(gesperrt.status, 2);
  assert.match(gesperrt.stderr, /gesperrt: \/storage\/v1\/object\/sign\/media\/posts\/a\.jpg/);
  assert.doesNotMatch(gesperrt.stderr, /geheim/);
});

const api = require(path.join(wurzel, 'web/server/supabase-api'));
const zielId = '12345678-1234-1234-1234-123456789abc';
function datenbank({ unsichtbar = false, fehler = null } = {}) {
  const abfragen = [], rpcs = [];
  return { abfragen, rpcs,
    from(tabelle) {
      const q = { tabelle, schritte: [] };
      abfragen.push(q);
      const kette = new Proxy({}, { get: (_, key) => {
        if (key === 'then') return (fertig) => {
          const ids = q.schritte.find(([art, feld]) => art === 'in' && feld === 'id')?.[2];
          const limit = q.schritte.find(([art]) => art === 'limit')?.[1] ?? 200;
          const bestand = Array.from({ length: 600 }, (_, i) => ({
            id: i === 599 ? zielId : String(i), user_id: 'autor', kind: 'reel',
            created_at: new Date(0).toISOString(),
          }));
          const data = tabelle === 'posts' && !unsichtbar
            ? bestand.filter((b) => !ids || ids.includes(b.id)).slice(0, limit) : [];
          fertig({ data, error: tabelle === 'posts' ? fehler : null });
        };
        return (...args) => { q.schritte.push([key, ...args]); return kette; };
      } });
      return kette;
    },
    rpc(name, args) { rpcs.push([name, args]); return Promise.resolve({ data: [] }); },
  };
}
function serverBeitrag(db) {
  const quelle = fs.readFileSync(path.join(wurzel, 'web/server/app.js'), 'utf8');
  const ast = ts.createSourceFile('server.js', quelle, ts.ScriptTarget.Latest, true);
  const fn = ast.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === 'beitrag');
  return vm.runInNewContext(`(${fn.getText(ast)})`, { supabaseApi: api });
}
test('Server: Like-Vorher/Nachher lädt zweimal einen Beitrag statt zweimal 500', async () => {
  const db = datenbank();
  const beitrag = serverBeitrag(db);
  const req = { db, nutzerId: 'ich' };
  assert.equal((await beitrag(req, zielId)).id, zielId);
  assert.equal((await beitrag(req, zielId)).id, zielId);
  const posts = db.abfragen.filter((q) => q.tabelle === 'posts');
  assert.equal(posts.length, 2);
  for (const q of posts) {
    assert.equal(q.schritte.find(([art]) => art === 'limit')[1], 1);
    assert.deepEqual(Array.from(q.schritte.find(([art, feld]) => art === 'in' && feld === 'id')[2]), [zielId]);
  }
  for (const [name, args] of db.rpcs.filter(([name]) => ['liker_namen', 'like_zahlen', 'feed_rang'].includes(name))) {
    assert.deepEqual(Array.from(args.beitraege), [zielId], name);
  }
});
test('Server: ungültige ID und leere ID-Liste lösen keine Datenbankabfrage aus', async () => {
  const db = datenbank();
  assert.equal(await serverBeitrag(db)({ db, nutzerId: 'ich' }, 'kaputt'), null);
  assert.equal(db.abfragen.length, 0);
  assert.deepEqual(await api.ladeBeitraege(db, 'ich', { nurIds: [] }), []);
  assert.equal(db.rpcs.length, 0);
});
test('Server: unsichtbare Beiträge bleiben unsichtbar, Abfragefehler werden weitergereicht', async () => {
  const db = datenbank({ unsichtbar: true });
  assert.equal(await serverBeitrag(db)({ db, nutzerId: 'ich' }, zielId), null);
  const fehler = new Error('Probe');
  await assert.rejects(() => api.ladeBeitraege(datenbank({ fehler }), 'ich', { nurIds: [zielId] }), fehler);
});
test('Server: normaler Feed behält sein Limit und erhält keinen ID-Filter', async () => {
  const db = datenbank();
  const ergebnis = await api.ladeBeitraege(db, 'ich', { limit: 20 });
  assert.equal(ergebnis.length, 20);
  assert.equal(db.abfragen[0].schritte.some(([art, feld]) => art === 'in' && feld === 'id'), false);
});
test('Server: Listen laden nur ihre IDs, in Blöcken, ohne 500er-Abfrage', async () => {
  const quelle = fs.readFileSync(path.join(wurzel, 'web/server/app.js'), 'utf8');
  assert.equal((quelle.match(/limit: 500/g) || []).length, 1, 'nur der Explorer darf noch 500 laden');
  const ast = ts.createSourceFile('server.js', quelle, ts.ScriptTarget.Latest, true);
  const fn = ast.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === 'beitraegeMit');
  const beitraegeMit = vm.runInNewContext(`(${fn.getText(ast)})`, { supabaseApi: api });
  const db = datenbank();
  const ids = Array.from({ length: 250 }, (_, i) => `12345678-1234-1234-1234-${String(i).padStart(12, '0')}`);
  await beitraegeMit({ db, nutzerId: 'ich' }, [...ids, ids[0], 'kaputt']);
  const posts = db.abfragen.filter((q) => q.tabelle === 'posts');
  assert.deepEqual(posts.map((q) => q.schritte.find(([art]) => art === 'limit')[1]), [100, 100, 50]);
  assert.deepEqual(posts.flatMap((q) => Array.from(q.schritte.find(([art, feld]) => art === 'in' && feld === 'id')[2])), ids);
  const leer = datenbank();
  assert.deepEqual(Array.from(await beitraegeMit({ db: leer, nutzerId: 'ich' }, [])), []);
  assert.equal(leer.abfragen.length, 0);
});
test('Prüfbrowser: Beispielvideos bekommen Ersatz gleicher Länge/Form und lassen sich spulen (206)', () => {
  const { ersatzFuer, ersatzvideoName, festesBeispiel } = require('./_medien_egressschutz');
  const b = 'https://projekt.supabase.co/storage/v1/object/public/media/beispiel/';
  // Längen und Formen wie app/tools/testmedien.js.
  assert.equal(ersatzvideoName('reel-03.mp4'), 'hoch-60.mp4');
  assert.equal(ersatzvideoName('clip-01.mp4'), 'quer-52.mp4');
  assert.equal(ersatzvideoName('clip-09.mp4'), 'quer-60.mp4');
  const ganz = ersatzFuer(festesBeispiel(b + 'clip-06.mp4'), b + 'clip-06.mp4');
  assert.equal(ganz.status, 200);
  assert.equal(ganz.headers['Accept-Ranges'], 'bytes');
  const teil = ersatzFuer('video', b + 'clip-06.mp4', 'bytes=10-19');
  assert.equal(teil.status, 206);
  assert.equal(teil.body.length, 10);
  assert.equal(teil.headers['Content-Range'], `bytes 10-19/${ganz.body.length}`);
  assert.equal(ersatzFuer('video', b + 'clip-06.mp4', `bytes=${ganz.body.length}-`).status, 416);
  // Die Dateien selbst: echte Länge, nicht die frühere 4-s-Attrappe.
  for (const [name, sek, quer] of [['quer-60.mp4', 60, true], ['quer-52.mp4', 52, true], ['hoch-60.mp4', 60, false]]) {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=width,height', '-of', 'json',
      path.join(__dirname, 'ersatzmedien', name)], { encoding: 'utf8' });
    if (r.error) continue; // ohne ffprobe nur die Zuordnung
    const info = JSON.parse(r.stdout);
    assert.equal(Math.round(Number(info.format.duration)), sek, name);
    const { width, height } = info.streams[0];
    assert.equal(width > height, quer, name);
  }
});
test('Prüfbrowser: nur Uploads dieses Laufs bekommen Ersatz, Bestand und Fremdes bleiben gesperrt', () => {
  const { eigenerUploadDiesesLaufs } = require('./_medien_egressschutz');
  const s = 'https://projekt.supabase.co/storage/v1/object/sign/media/';
  const uid = KONTENPOOL.pruefId;
  const ab = 1794020000000;
  assert.equal(eigenerUploadDiesesLaufs(`${s}stories/${uid}-1794020631497-y9fdspbk.jpg?token=x`, ab), 'bild');
  assert.equal(eigenerUploadDiesesLaufs(`${s}posts/${uid}-1794020631497-y9fdspbk.mp4?token=x`, ab), 'video');
  // Älter als der Laufstart: Bestand oder früherer Lauf — bleibt gesperrt.
  assert.equal(eigenerUploadDiesesLaufs(`${s}stories/${uid}-1794010000000-y9fdspbk.jpg?token=x`, ab), null);
  // Anderes Namensschema, anderer Ordner, Audio: kein Ersatz.
  assert.equal(eigenerUploadDiesesLaufs(`${s}stories/irgendwas.jpg?token=x`, ab), null);
  assert.equal(eigenerUploadDiesesLaufs(`${s}beispiel/${uid}-1794020631497-y9fdspbk.jpg`, ab), null);
  assert.equal(eigenerUploadDiesesLaufs(`${s}ptt/${uid}-1794020631497-y9fdspbk.m4a?token=x`, ab), null);
});

test('Prüfbrowser: Profilbilder aus dem Bestand bekommen Ersatz (Henrik 03.12.), andere Ordner nicht', () => {
  const { profilbild } = require('./_medien_egressschutz');
  const s = 'https://projekt.supabase.co/storage/v1/object/';
  const b = 'https://am.b-cdn.net/avatars/';
  const sig = '?token=HS256-abc&expires=1';
  const fremd = 'cc5c200b-1abd-445c-beaa-e64d20477cea-1794502753358-f059e80391e50219bfaf5e682b813dc0';
  assert.equal(profilbild(`${b}${fremd}.webp${sig}`), 'bild');
  assert.equal(profilbild(`${b}${fremd}.jpg${sig}`), 'bild');
  // Supabase-Form: Unterschrift lokal nicht prüfbar — kein Ersatz (08.12.).
  assert.equal(profilbild(`${s}sign/media/avatars/${fremd}.jpg?token=x`), null);
  assert.equal(profilbild(`${s}public/media/avatars/${fremd}.png`), null);
  // Kein Bild, anderer Ordner, Pfadtricks, unsignierter Bunny-Abruf: gesperrt.
  assert.equal(profilbild(`${b}${fremd}.mp4${sig}`), null);
  assert.equal(profilbild(`https://am.b-cdn.net/posts/${fremd}.jpg${sig}`), null);
  assert.equal(profilbild(`${b}x/${fremd}.jpg${sig}`), null);
  assert.equal(profilbild(`${b}${fremd}.jpg`), null);
});

test('Prüfbrowser: Ersatz nur mit gültiger Unterschrift und Datei im Bestand (Henrik 08.12.)', async () => {
  const { quelleGeprueft, bestandspruefungSetzen } = require('./_medien_egressschutz');
  const { adresseBauen } = require(path.join(wurzel, 'web/server/bunny.js'));
  const jetzt = 1795000000000;
  let aufrufe = 0;
  let liste = { ok: true, dateien: [{ name: 'da.jpg' }, { name: 'story-berge.jpg' }] };
  const p = { jetzt: () => jetzt, schluessel: 'testschluessel', auflisten: async () => { aufrufe++; return liste; } };
  bestandspruefungSetzen(p);
  const basis = 'https://am.b-cdn.net';
  const adr = (pfad, ablauf = jetzt / 1000 + 600, schluessel = 'testschluessel') =>
    adresseBauen({ basis, schluessel, pfad, ablauf });
  try {
    assert.equal(await quelleGeprueft(adr('/avatars/da.jpg'), { bestand: true }), null);
    assert.equal(await quelleGeprueft(adr('/avatars/da.jpg', jetzt / 1000 - 1), { bestand: true }), 'Unterschrift abgelaufen');
    assert.equal(await quelleGeprueft(adr('/avatars/da.jpg', undefined, 'falsch'), { bestand: true }), 'Unterschrift ungültig');
    const echt = new URL(adr('/avatars/da.jpg'));
    echt.pathname = '/avatars/anders.jpg';
    assert.equal(await quelleGeprueft(echt.href, { bestand: false }), 'Unterschrift ungültig');
    // Fehlt die Datei: einmal neu listen, dann sperren.
    const vorher = aufrufe;
    assert.equal(await quelleGeprueft(adr('/avatars/weg.jpg'), { bestand: true }), 'Datei fehlt im Bestand');
    assert.equal(aufrufe, vorher + 1);
    // Eigener Upload: nur Unterschrift, keine Liste.
    assert.equal(await quelleGeprueft(adr('/posts/neu.jpg'), { bestand: false }), null);
    // Unsigniertes Beispiel (Server ohne Bunny): nur Bestand.
    assert.equal(await quelleGeprueft('https://p.supabase.co/storage/v1/object/public/media/beispiel/story-berge.jpg', { bestand: true }), null);
    assert.equal(await quelleGeprueft('https://p.supabase.co/storage/v1/object/public/media/beispiel/fehlt.jpg', { bestand: true }), 'Datei fehlt im Bestand');
    assert.equal(await quelleGeprueft('https://p.supabase.co/storage/v1/object/sign/media/posts/a.jpg?token=x', { bestand: false }), 'Unterschrift lokal nicht prüfbar');
    // Liste nicht lesbar: sperren, eigener Grund.
    bestandspruefungSetzen(p);
    liste = { ok: false };
    assert.equal(await quelleGeprueft(adr('/avatars/da.jpg'), { bestand: true }), 'Bestand nicht lesbar');
    // Ohne Konfiguration kein Ersatz.
    bestandspruefungSetzen({ fehlt: 'Bunny-Konfiguration fehlt (web/.env.local)' });
    assert.match(await quelleGeprueft(adr('/avatars/da.jpg'), { bestand: true }), /Konfiguration fehlt/);
  } finally {
    bestandspruefungSetzen(null);
  }
});


test('web/.env.local: Worktree ohne eigene Datei nimmt die des Hauptordners (08.12.)', () => {
  const { envLokalPfad } = require(path.join(wurzel, 'web/server/env-lokal.js'));
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'envlokal-'));
  try {
    const haupt = path.join(tmp, 'haupt');
    const wt = path.join(tmp, 'wt');
    fs.mkdirSync(path.join(haupt, '.git', 'worktrees', 'wt'), { recursive: true });
    fs.mkdirSync(path.join(haupt, 'web'));
    fs.mkdirSync(path.join(wt, 'web'), { recursive: true });
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(haupt, '.git', 'worktrees', 'wt')}\n`);
    assert.equal(envLokalPfad(wt), null); // Hauptordner ohne Datei
    fs.writeFileSync(path.join(haupt, 'web', '.env.local'), 'X=1\n');
    assert.equal(envLokalPfad(wt), path.join(haupt, 'web', '.env.local'));
    fs.writeFileSync(path.join(wt, 'web', '.env.local'), 'X=2\n');
    assert.equal(envLokalPfad(wt), path.join(wt, 'web', '.env.local')); // eigene gewinnt
    assert.equal(envLokalPfad(haupt), path.join(haupt, 'web', '.env.local')); // .git als Ordner
    fs.writeFileSync(path.join(tmp, '.git'), 'gitdir: /irgendwo/anders\n');
    assert.equal(envLokalPfad(tmp), null); // kein Worktree-Zeiger
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
