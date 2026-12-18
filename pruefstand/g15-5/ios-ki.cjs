/**
 * G15-5 iOS-Beleg (Expo Go, eigenes Prüfgerät „All-Media Claude E16-4“),
 * lokale Supabase, Zweitkonto B angemeldet (ios-anmelden.cjs partner).
 * Start: scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/g15-5/ios-ki.cjs
 */
const assert = require('node:assert/strict');
const u = require('./ios-ui.cjs');
const { createClient } = require('../../app/node_modules/@supabase/supabase-js');
const { konten } = require('../../app/test/_kontenpool');
const T = require('../../app/test/_testpasswoerter');
const k = konten();
const st = Date.now().toString(36);
let n = 0;
const ok = (t) => console.log(`OK ${++n} · ${t}`);
const GESAMT = 9;
const angelegt = [];

async function db() {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: k.pruef, password: T.PRUEFKONTO_PASS });
  if (error) throw error;
  return c;
}
const einfuegen = async (wert) => {
  require('node:child_process').execFileSync('xcrun', ['simctl', 'pbcopy', u.id], { input: wert });
  await u.warte(300);
  u.axe('key-combo', '--modifiers', '227', '--key', '25');
  await u.warte(800);
};
const alle = () => u.elemente().filter((e) => e.text);
// Jedes Label ist genau eine Gruppe mit eigenem Barrierefreiheitstext (KiLabel.tsx).
// Kachel-Label: eine Gruppe; Zeilen-/Kontolabel: Rolle „text“ (StaticText mit langem Erklärtext).
const zaehle = (re) => alle().filter((e) => (e.typ === 'Group' || e.typ === 'StaticText') && re.test(e.text)).length;

async function neuStarten() {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
  u.xcrun('openurl', 'exp://127.0.0.1:8096');
  await u.finde('Videos-Leiste', (e) => e.text.endsWith(', Videos') && e.f.y > 700, 120);
  await u.warte(3000);
}
async function profilVonA() {
  // Jedes Mal frisch: so zählt, was gespeichert ist (auch „nach Neuladen“).
  await neuStarten();
  // Untere Leiste: wie bei Codex knapp unter der Oberkante tippen (Mitte trifft nicht).
  u.axe('touch', '-x', '150', '-y', '785', '--down', '--up', '--delay', '0.12');
  await u.warte(1500);
  await u.tipp('Suche', (e) => e.text === 'Suche' && e.f.y < 120);
  await u.warte(1000);
  await u.tipp('Suchfeld', (e) => e.typ === 'TextField');
  await einfuegen('prueflauf');
  await u.warte(2500);
  await u.tipp('@prueflauf', (e) => /(^|, )@prueflauf(,|$)/.test(e.text));
  await u.finde('Beiträge', (e) => e.text.includes('Beiträge'), 30);
  await u.warte(3000);
}
async function zurueck() {
  await u.tipp('Zurück', (e) => e.typ === 'Button' && /zurück|back/i.test(e.text) || e.text === 'Zurück', 8).catch(async () => {
    u.axe('touch', '-x', '26', '-y', '72', '--down', '--up', '--delay', '0.12');
  });
  await u.warte(1200);
}

(async () => {
  assert.match(process.env.SUPABASE_URL, /127\.0\.0\.1|localhost/);
  const A = await db();
  const neu = async (t, ki) => {
    const { data, error } = await A.from('posts').insert({ user_id: k.pruefId, kind: 'post', description: t, ki_generiert: ki }).select('id').single();
    if (error) throw error;
    angelegt.push(data.id);
    return data.id;
  };
  try {
    // Sauberer Start: Expo Go neu öffnen (Sitzung bleibt), Startbildschirm Messenger.
    try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
    u.xcrun('openurl', 'exp://127.0.0.1:8096');
    await u.finde('Videos-Leiste', (e) => e.text.endsWith(', Videos') && e.f.y > 700, 120);
    await u.warte(3000);
    const vorher = await A.from('posts').select('id').eq('user_id', k.pruefId).eq('ki_generiert', true);
    assert.equal(vorher.data.length, 0, 'A hat schon KI-Beiträge');
    await neu(`iOS Vergleich ${st}`, false);
    const k1 = await neu(`iOS KI eins ${st}`, true);
    await neu(`iOS KI zwei ${st}`, true);

    await profilVonA();
    u.bild('01-b-profil-2-ki');
    console.log(alle().filter((e) => /KI|Beitrag/.test(e.text)).map((e) => e.typ + ' ' + e.text.slice(0, 80) + ' ' + Math.round(e.f.y)).join('\n'));
    assert.equal(zaehle(/^KI-Konto\./), 0); ok('5.4 knapp darunter (2): kein Kontolabel');
    assert.equal(zaehle(/^KI-generiert$/), 2); ok('5.2 Vorschau: 2 KI-Kacheln, Vergleich ohne');

    const k3 = await neu(`iOS KI drei ${st}`, true);
    await profilVonA();
    u.bild('02-b-profil-3-ki-kontolabel');
    assert.equal(zaehle(/^KI-Konto\./), 1); ok('5.4 bei Erreichen (3): KI-Konto sichtbar');
    assert.equal(zaehle(/^KI-generiert$/), 3); ok('5.2 Vorschau: 3 KI-Kacheln');

    // Vollansicht: erste KI-Kachel öffnen.
    const kachel = alle().find((e) => e.typ === 'Group' && e.text === 'KI-generiert');
    u.axe('touch', '-x', String(Math.round(kachel.f.x + 30)), '-y', String(Math.round(kachel.f.y + 30)), '--down', '--up', '--delay', '0.12');
    await u.warte(3000);
    u.bild('03-b-vollansicht-ki');
    const voll = alle().filter((e) => /^KI-generiert\. Dieser Beitrag/.test(e.text));
    console.log(voll.map((e) => e.typ + ' ' + e.text.slice(0, 100)).join('\n'));
    assert.ok(voll.length > 0); ok('5.2 Vollansicht zeigt „KI-generiert“');
    assert.ok(alle().some((e) => e.text.includes(`iOS KI`))); ok('Vollansicht gehört zu einem KI-Beitrag');

    // Wegfall: A berichtigt einen Beitrag.
    const r = await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: k3, p_ki: false });
    if (r.error) throw r.error;
    await profilVonA();
    u.bild('04-b-profil-nach-wegfall');
    assert.equal(zaehle(/^KI-Konto\./), 0); ok('5.4 nach Wegfall (2): kein Kontolabel');
    assert.equal(zaehle(/^KI-generiert$/), 2); ok('5.2/5.4 Beitragslabels bleiben (2)');
    assert.ok(k1); ok('Prüfbestand angelegt und gezählt');
  } finally {
    if (angelegt.length) await A.from('posts').delete().in('id', angelegt);
    console.log(`G15-5 iOS: ${n}/${GESAMT}`);
    if (n !== GESAMT) process.exitCode = 1;
  }
})().catch((e) => { console.error(e.message.slice(0, 3000)); process.exitCode = 1; });
