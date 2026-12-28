/**
 * Halb geladene Verläufe (OF Allein 24, Codex Runde 1), ohne Netz: Der Server kappt bei 1000 Zeilen und
 * einzelne Teile scheitern. Was fehlt, muss auffallen und nachkommen; was da ist, muss stehen bleiben.
 *
 * Start:  node test/_ladeluecken_einheit.js
 */
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const W = path.join(__dirname, '../..');
const { inTeilen } = require('../../gemeinsam/inteilen');
const Abgleich = require('../../gemeinsam/chatabgleich'), Erstellen = require('../../gemeinsam/erstellen');
const S = require('../../web/server/supabase-api.js');
let ok = 0, fehl = 0; console.warn = () => {};
const pruefe = (n, b, i) => { b ? ok++ : fehl++; console.log((b ? '  OK   ' : '  FEHL ') + n + (b ? '' : `  (${String(i).slice(0, 300)})`)); };
const kennung = (i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const ids = Array.from({ length: 150 }, (_, i) => kennung(i));

/** PostgREST-Filter `or`: 'a.gt."1",and(a.eq."1",b.gt."2")' als Prüfung einer Zeile. */
const oder = (f) => { const eins = (t) => { const [, s, art, w] = /^(\w+)\.(eq|gt|gte|lt)\."?([^"]*)"?$/.exec(t); return (z) => (art === 'eq' ? z[s] === w : art === 'gt' ? z[s] > w : art === 'gte' ? z[s] >= w : z[s] < w); };
  const teile = f.match(/and\([^)]*\)|[^,()]+/g).map((t) => (t.startsWith('and(') ? ((b) => (z) => b.every((p) => p(z)))(t.slice(4, -1).split(',').map(eins)) : eins(t))); return (z) => teile.some((p) => p(z)); };
/** PostgREST-Attrappe: sortiert, filtert und kappt still bei 1000 Zeilen. `stoert(tabelle, liste, weiter)` → Fehler; `weiter`: nicht die erste Seite. */
const client = (tabellen, stoert = () => false) => ({ rpc: () => Promise.resolve({ data: [], error: null }), from(tabelle) {
  let spalte, liste = null, ab = 0, bis = Infinity; const ordnung = [], filter = [];
  const q = new Proxy({}, { get: (_z, name) => name === 'then'
    ? (gut, schlecht) => Promise.resolve().then(() => {
      if (stoert(tabelle, liste, filter.length > 0)) return { data: null, error: { message: 'Störung' } };
      let z = (tabellen[tabelle] || []).filter((x) => (!liste || liste.includes(x[spalte])) && filter.every((p) => p(x)));
      if (ordnung.length) z = [...z].sort((a, b) => { for (const o of ordnung) if (a[o] !== b[o]) return a[o] < b[o] ? -1 : 1; return 0; });
      return { data: z.slice(ab, Math.min(bis + 1, ab + 1000)), error: null };
    }).then(gut, schlecht)
    : (...a) => { if (name === 'in') [spalte, liste] = a; if (name === 'order') ordnung.push(a[0]); if (name === 'range') [ab, bis] = a; if (name === 'limit') bis = a[0] - 1; if (name === 'or') filter.push(oder(a[0])); return q; } });
  return q;
} });
const reaktionen = ids.flatMap((id) => Array.from({ length: 25 }, (_, j) => ({ message_id: id, user_id: 'u' + String(j).padStart(2, '0'), emoji: '👍' })));

/** Eine Funktion oder Konstante aus einer TypeScript-Datei der App, mit eigenen Abhängigkeiten. */
const ausApp = (datei, name, abh) => {
  const quelle = ts.createSourceFile(datei, fs.readFileSync(path.join(W, datei), 'utf8'), ts.ScriptTarget.Latest, true);
  const k = quelle.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name);
  const js = ts.transpileModule(k.getText(quelle).replace(/^export /, ''), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  return new Function(...Object.keys(abh), `${js}; return ${name};`)(...Object.values(abh));
};
const lade = (datei, stubs) => {
  const m = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(W, 'app/lib', datei), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(
    (n) => (n.startsWith('../../gemeinsam/') ? require(path.join(W, n.slice(6))) : stubs[n]), m, m.exports);
  return m.exports;
};

(async () => {
  console.log('Mehr als 1000 Zeilen je Teil');
  const db = client({ message_reactions: reaktionen });
  const frage = (teil) => db.from('message_reactions').select('*').in('message_id', teil);
  pruefe('Attrappe kappt wie der Server: ohne Blättern fehlt etwas', (await inTeilen(ids, frage)).data.length === 2000);
  const alle = await inTeilen(ids, frage, ['message_id', 'user_id']);
  pruefe('Mit Blättern kommt jede Zeile genau einmal', alle.data.length === 3750 && new Set(alle.data.map((z) => z.message_id + z.user_id)).size === 3750 && !alle.error, alle.data.length);
  const genau = client({ t: reaktionen.slice(0, 1000).map((z) => ({ ...z, message_id: ids[0] })) });
  pruefe('Genau 1000 Zeilen: eine leere Seite beendet', (await inTeilen([ids[0]], (t) => genau.from('t').select('*').in('message_id', t), ['user_id'])).data.length === 1000);
  let mal = 0; const kurz = client({ message_reactions: reaktionen }, (_t, l, weiter) => l[0] === ids[0] && weiter && mal++ === 0);
  const nach = await inTeilen(ids, (t) => kurz.from('message_reactions').select('*').in('message_id', t), ['message_id', 'user_id']);
  pruefe('Aussetzer auf der zweiten Seite: nur sie wird wiederholt (3 Seiten, 1 Wiederholung)', !nach.error && nach.data.length === 3750 && mal === 3, `${nach.data.length} ${mal}`);
  for (const [was, aendern] of [['Neue Zeile', (l) => l.unshift({ message_id: ids[0], user_id: 'a', emoji: '👍' })], ['Gelöschte Zeile', (l) => l.shift()]]) {
    const lebt = reaktionen.slice(0, 2500), soll = new Set(lebt.slice(1).map((z) => z.message_id + z.user_id)); let abruf = 0;
    const c = client({ t: lebt }, () => { if (++abruf === 2) aendern(lebt); return false; });
    const r = await inTeilen(ids.slice(0, 100), (t) => c.from('t').select('*').in('message_id', t), ['message_id', 'user_id']);
    const hat = r.data.map((z) => z.message_id + z.user_id);
    pruefe(`${was} vor der Seitengrenze: nichts doppelt, nichts übersprungen`, new Set(hat).size === hat.length && [...soll].every((k) => hat.includes(k)), hat.length);
  }
  const zeilen = ids.map((id, i) => ({ id, chat_id: 'c', sender_id: 'du', text: 't' + i, created_at: new Date(1e12 - i * 1000).toISOString() }));
  const verlauf = await S.ladeNachrichten(client({ messages: zeilen, message_reactions: reaktionen }), 'c', 'ich', 's');
  pruefe('Server: alle 25 Reaktionen an allen 150 Nachrichten', verlauf.length === 150 && verlauf.every((n) => n.reaktionen?.length === 25), verlauf.map((n) => n.reaktionen?.length).join());

  console.log('Unterthema: Reaktionen nur halb geladen');
  const kanalReaktionen = ausApp('app/lib/daten.ts', 'ladeKanalReaktionen', { inTeilen, ICH: 'me' });
  const halb = await kanalReaktionen(client({ kanalnachricht_reaktionen: reaktionen }, (_t, l) => l[0] === ids[100]), 'u00', ids);
  pruefe('Teilausfall wird gemeldet, Geladenes bleibt', halb.unvollstaendig === true && halb.nach.size === 100 && halb.nach.get(ids[0]).length === 25, `${halb.unvollstaendig} ${halb.nach.size}`);
  pruefe('Ohne Ausfall vollständig', (await kanalReaktionen(client({ kanalnachricht_reaktionen: reaktionen }), 'u00', ids)).unvollstaendig === false);
  const zeit = (n) => new Date(Date.UTC(2026, 11, 1) + n * 60000).toISOString();
  const m = (n, mehr) => ({ id: kennung(n), text: 'T' + n, zeitpunkt: zeit(n), ...mehr });
  const da = Abgleich.nachrichtenAbgleichen([m(1, { reaktionen: [{ userId: 'x', emoji: '👍' }], reaktionAm: 'a' })], [m(1, { reaktionAm: 'b', reaktionenOffen: true })]);
  pruefe('Schon gezeigte Reaktionen verschwinden beim Teilausfall nicht', da[0].reaktionen?.length === 1);

  console.log('Älterer Teil wird nachgeholt');
  const F = Abgleich.VERLAUF_FENSTER; let seiten = [], aufrufe = 0;
  const seite = () => { aufrufe++; return Promise.resolve(seiten.shift() ?? []); };
  const V = lade('chatverlauf.ts', { './daten': { ladeNachrichten: seite, ladeKanalNachrichten: seite } });
  const reihe = (von, bis, mehr = () => ({})) => Array.from({ length: bis - von }, (_, i) => m(von + i, mehr(von + i)));
  const stand = client({ messages: reihe(0, 100).map((x) => ({ id: x.id, created_at: x.zeitpunkt, edited_at: null, deleted_at: null })), community_channel_messages: reihe(0, 100).map((x) => ({ id: x.id, created_at: x.zeitpunkt, edited_at: null, deleted_at: null, vom_ersteller: null, reaktion_am: x.id === kennung(50) ? 'r' : null })) });
  const chat = { chatId: 'c', kanal: false }, kanal = { chatId: 'c', kanal: true };
  const liste = reihe(0, F + 100, (n) => (n < 100 ? { text: 'zu', kuvertFehlt: true } : {}));
  const basis = (await V.altesAbgleichen(stand, 'ich', chat, liste, null, () => false)).stand;
  pruefe('Fehlendes Kuvert, keines da: kein neuer Abruf', aufrufe === 0);
  const kuverte = Abgleich.kuverteDa([`x#|kuverts:${kennung(40)}:1,${kennung(41)}:0`, 'y#|kuverts:geraet-fehlt', 'z#']);
  pruefe('Welche Kuverte da sind, steht im Stand', [...kuverte].join() === kennung(40));
  seiten = [reihe(0, 41)];
  const r = await V.altesAbgleichen(stand, 'ich', chat, liste, basis, () => false, kuverte);
  pruefe('Kuvert inzwischen da: diese Nachricht wird lesbar, sonst ändert sich nichts', r.offen === false && r.neu(liste).filter((x, i) => x !== liste[i]).map((x) => x.text).join() === 'T40', JSON.stringify(r.neu?.(liste).slice(38, 43)));
  seiten = [reihe(0, 41, () => ({ text: 'zu', kuvertFehlt: true }))];
  pruefe('Scheitert es wieder, bleibt es offen', (await V.altesAbgleichen(stand, 'ich', chat, liste, basis, () => false, kuverte)).offen === true);
  const kl = reihe(0, F + 100, (n) => (n === 50 ? { reaktionAm: 'r', reaktionenOffen: true, reaktionen: ['alt'] } : {}));
  const kBasis = new Map(reihe(0, 100).map((x) => [x.id, { bearbeitet: '', zurueck: '', vomErsteller: false, reaktion: x.id === kennung(50) ? 'r' : '' }]));
  seiten = [reihe(0, 51, (n) => (n === 50 ? { reaktionAm: 'r', reaktionen: ['neu'] } : {}))];
  const k = await V.altesAbgleichen(stand, 'ich', kanal, kl, kBasis, () => false);
  pruefe('Offene Reaktionen im alten Teil: neu geladen, obwohl der Stand gleich ist', k.offen === false && k.neu?.(kl)[50].reaktionen[0] === 'neu');
  seiten = [reihe(0, 51, (n) => (n === 50 ? { reaktionAm: 'r', reaktionenOffen: true } : {}))];
  const k2 = await V.altesAbgleichen(stand, 'ich', kanal, kl, kBasis, () => false);
  pruefe('… wieder gescheitert: offen, und das Gezeigte bleibt', k2.offen === true && k2.neu(kl)[50].reaktionen[0] === 'alt');

  console.log('Gleicher Zeitstempel an der Grenze, Blättern im alten Teil');
  const gl = reihe(0, F + 100, (n) => ({ ...(n > 95 && n < 105 ? { zeitpunkt: zeit(100) } : {}), ...(n === 99 ? { text: 'zu', kuvertFehlt: true } : {}) }));
  const glDb = client({ messages: gl.map((x) => ({ id: x.id, created_at: x.zeitpunkt, edited_at: null, deleted_at: null })) });
  const glStand = (await V.altesAbgleichen(glDb, 'ich', chat, gl, null, () => false)).stand;
  pruefe('Der alte Teil reicht genau bis zur Grenze', glStand.size === 100 && glStand.has(kennung(99)) && !glStand.has(kennung(100)), glStand.size);
  seiten = [gl.slice(0, 100).map((x) => ({ ...x, text: 'offen', kuvertFehlt: undefined }))];
  const g2 = await V.altesAbgleichen(glDb, 'ich', chat, gl, glStand, () => false, new Set([kennung(99)]));
  pruefe('Zeitgleich mit der Grenze, davor: Das nachgekommene Kuvert macht sie lesbar', g2.neu?.(gl)[99].text === 'offen');
  const lang = reihe(0, 2300).map((x) => ({ id: x.id, created_at: x.zeitpunkt, edited_at: null, deleted_at: null }));
  const lc = client({ messages: lang });
  pruefe('Mehr als zwei Seiten: jede Nachricht im Stand', (await V.altbestandStand(lc, chat, m(0), undefined)).size === 2300);
  const lebt = [...lang]; let raus = 0;
  const lw = client({ get messages() { if (raus++ === 1) lebt.shift(); return lebt; } });
  const lwStand = await V.altbestandStand(lw, chat, m(0));
  pruefe('Löscht jemand davor, während geblättert wird, gilt keine andere als verschwunden', lebt.every((x) => lwStand.has(x.id)), lwStand.size);

  console.log('Communitys');
  const c = client({ communities: ids.map((id) => ({ id, bild_url: 'b' })), community_channels: ids.flatMap((id, i) => Array.from({ length: 12 }, (_, j) => ({ id: `${id}-${String(j).padStart(2, '0')}`, community_id: id, privat: i === 0 }))) }, (t, l) => t === 'community_channels' && l[0] === ids[100]);
  const z = await Erstellen.zusatzLaden(c, ids);
  pruefe('Ein Teil scheitert: Die Schlösser der anderen bleiben, auch über 1000 Unterthemen', Object.keys(z.kanal).length === 1200 && Erstellen.kanalFelder(z, `${ids[0]}-00`).privat === true && Object.keys(z.bild).length === 150, `${Object.keys(z.kanal).length} ${Object.keys(z.bild).length}`);

  let stoer = false; const privat = client({ communities: [], community_channels: ids.map((id, i) => ({ id: 'k' + i, community_id: id, privat: true })) }, (t, l) => stoer && t === 'community_channels' && l[0] === ids[100]);
  await Erstellen.zusatzLaden(privat, ids); stoer = true;
  pruefe('Fällt ein Teil später aus, behalten seine Unterthemen das bekannte Schloss', Erstellen.kanalFelder(await Erstellen.zusatzLaden(privat, ids), 'k120').privat === true);
  pruefe('Nie geladen: unbekannt statt „nicht privat“, die Seite holt es nach', Erstellen.kanalFelder(z, `${ids[120]}-00`).privat === undefined);

  console.log('Alte Website');
  const js = fs.readFileSync(path.join(W, 'web/public/app.js'), 'utf8'), ast = ts.createSourceFile('app.js', js, ts.ScriptTarget.Latest, true);
  const fn = ast.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'nachrichtenHolen').getText(ast);
  const holen = (antwort) => { const rufe = []; return vm.runInNewContext(`${fn}; nachrichtenHolen('c')`, { window: {}, fetch: async (u) => { rufe.push(u); return antwort; } }).then((v) => ({ v, rufe }), (e) => ({ e, rufe })); };
  const f500 = await holen({ ok: false, status: 500, json: async () => ({ ok: false, error: 'weg' }) });
  pruefe('HTTP 500 ist kein Verlauf und gilt nicht als gelesen', !!f500.e && f500.rufe.length === 1, JSON.stringify(f500));
  pruefe('Kein JSON: Fehler statt Absturz später', !!(await holen({ ok: false, status: 502, json: async () => { throw new SyntaxError('<html>'); } })).e);
  pruefe('Ein leerer Verlauf ist in Ordnung', (await holen({ ok: true, json: async () => [] })).v?.length === 0);

  const srv = fs.readFileSync(path.join(W, 'web/server/app.js'), 'utf8');
  const a = srv.indexOf("app.post('/api/messages/:chatId/anhang', route("), code = srv.slice(a, srv.indexOf('\n}));', a) + 5);
  const senden = (laden, sendeAntwort = { ok: true, nachricht: { id: 'n1', created_at: zeit(1) } }) => new Promise((gut, schlecht) => vm.runInNewContext(code, {
    console, app: { post: (_p, h) => h({ params: { chatId: 'c' }, body: { art: 'gif' } }).then(gut, schlecht) }, route: (h) => h,
    chatGesperrt: async () => null, anhangDeuten: async () => ({ text: 'Gif', medien: { typ: 'gif' } }), antwort: (e) => ({ ok: false, error: e?.error }),
    syncHandlers: { handleSendMessage: async () => sendeAntwort }, supabaseApi: { ladeNachrichten: laden, chatZeit: () => '10:00' },
  }));
  const gespeichert = await senden(async () => { throw new Error('Reaktionen weg'); }).catch((e) => ({ e }));
  pruefe('Anhang gespeichert, Nachladen scheitert: Erfolg mit der gespeicherten Nachricht', gespeichert.ok === true && gespeichert.message?.id === 'n1' && gespeichert.message.media === 'gif', JSON.stringify(gespeichert));
  pruefe('Senden selbst scheitert: weiter ein Fehler', (await senden(async () => [], { ok: false, error: 'nein' })).ok === false);
  console.log(`\n${ok} von ${ok + fehl} Prüfungen bestanden`); process.exit(fehl ? 1 : 0);
})().catch((e) => { console.error('ABBRUCH', e); process.exit(2); });
