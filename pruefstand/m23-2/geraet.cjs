// Kasten 2 auf dem Gerät: node geraet.cjs ios|android <schritt …>. iOS = Prüfkonto, Android = Partner.
const wo = process.argv[2], ios = wo === 'ios'; const u = require(ios ? './ios-ui.cjs' : './android-ui.cjs'); const a = require('./aufbau.cjs'); const fs = require('node:fs');
const ICH = ios ? a.P : a.T, ER = ios ? a.T : a.P; const NAME = a.sql(`select name from profiles where id='${ER}'`), KURZ = NAME.split(' ')[0];
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 700)}`); };
const alles = () => { try { return u.elemente().map((e) => ({ t: ios ? e.text || '' : e.text || e.info || '', i: e.info || '', id: e.id || '', typ: e.typ || e.art, x: ios ? e.f.x + e.f.width / 2 : e.x, y: ios ? e.f.y + e.f.height / 2 : e.y, y2: ios ? e.f.y + e.f.height : e.y2 })); } catch { return []; } };
const H = ios ? 874 : 2400;
const find = (re, f = () => true) => alles().filter((e) => (re.test(e.t) || re.test(e.i) || re.test(e.id)) && e.y > 0 && e.y < H && !/Application/.test(e.typ) && f(e)).pop();
const bis = async (f, n = 30) => { for (let i = 0; i < n; i++) { const w = await f(); if (w) return w; await u.warte(300); } return false; };
const druck = (e) => ios ? u.axe('touch', '-x', String(Math.round(e.x)), '-y', String(Math.round(e.y)), '--down', '--up', '--delay', '0.1') : u.sh('input', 'tap', String(Math.round(e.x)), String(Math.round(e.y)));
const tipp = async (re, f, n = 40) => { const e = await bis(() => find(re, f), n); if (!e) throw new Error(`${re} fehlt: ` + alles().map((x) => x.t || x.id).filter(Boolean).join(' | ').slice(0, 900)); druck(e); await u.warte(700); return e; };
const tastatur = () => ios ? alles().some((e) => /^(Leerzeichen|space|Umschalt(taste)?|shift|Löschen|delete)$/i.test(e.t) && e.y > 500) : /mInputShown=true/.test(u.sh('dumpsys', 'input_method'));
const feld = () => ios ? find(/./, (e) => /TextField|TextArea/.test(e.typ)) : find(/^story-antwort$/);
const zahl = (q) => Number(a.sql(q)); const bild = (n) => u.bild(n);
const auf = async () => { const e = await bis(() => find(ios ? new RegExp(`(^|, ?)${KURZ}( |,|$)`) : new RegExp(`^story-${globalThis.sid}`), (x) => x.y < H * 0.25), 60); if (!e) throw new Error('Kachel fehlt: ' + alles().map((x) => x.t || x.id).join(' | ').slice(0, 900)); druck(e); if (!ios) { await u.warte(1500); u.sh('input', 'tap', '400', '2250'); await u.warte(1200); } await bis(() => find(/Mehr/)); };
const menue = async () => { await tipp(/^Mehr$/, (e) => e.y < H * 0.25); await bis(() => find(/Story melden/)); await u.warte(600); };
const start = async () => { if (ios) { try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} await require('./auf.cjs')(); } else { u.beenden(); await u.starten(); } await bis(() => find(/Instants/), 60); await u.warte(1500); if (!ios) { u.sh('input', 'draganddrop', '967', '243', '60', '1500', '900'); await u.warte(800); } };
const neu = async (...t) => { a.weg(ER); const ids = []; let vor = 900; for (const x of t) ids.push(await a.story(ER, x.n || x, { vor: (vor -= 100), ...x })); globalThis.sid = ids[0]; return ids; };
const galerie = (art) => ios ? null : (u.sh('content', 'query', '--uri', `content://media/external/${art}/media`, '--projection', '_id').match(/_id=/g) || []).length;
const S = {
  async tastatur() {
    await neu('eins', 'zwei'); await start(); await auf(); await bis(feld); const vorher = ios ? feld() : { y: 2250 }; if (ios) druck(vorher);
    pruefe('2.3 Tastatur offen', await bis(tastatur)); await u.warte(900); const f = feld(); bild('tastatur');
    pruefe('2.3 Feld ist hochgerückt', f && vorher.y - f.y > H * 0.2, JSON.stringify([vorher.y, f?.y]));
    if (ios) for (const z of 'Hallo') { const k = find(new RegExp('^' + z + '$', 'i'), (e) => e.y > 500 && /Key|Button/.test(e.typ)) || find(new RegExp('^' + z + '$', 'i'), (e) => e.y > 500); if (k) druck(k); await u.warte(250); } else u.sh('input', 'text', 'Hallo'); await u.warte(700); bild('tastatur-text');
    const m = find(/Tastatur schließen|story-tastatur-zu/); pruefe('2.4 Bild als Schließfläche', !!m); if (m) druck(m); await u.warte(900);
    pruefe('2.4 Tastatur zu, gleiche Story, Entwurf da', !tastatur() && !!find(/Kasten 2 eins/) && /Hallo/i.test(feld()?.t || ''), JSON.stringify([tastatur(), feld()])); bild('tastatur-zu');
    await tipp(/Nächste Story/); bild('naechste'); if (!ios) { pruefe('2.4 Tastatur bleibt beim Wechsel zu', !tastatur()); u.sh('input', 'tap', '400', '2250'); await u.warte(1200); }
    pruefe('2.4 Nächste Story: leer, Tastatur zu', !!find(/Kasten 2 zwei/) && !/Hallo/i.test(feld()?.t || '') && (!ios || !tastatur()), JSON.stringify(feld()));
  },
  async like() {
    const [e] = await neu('eins'); await start(); await auf(); if (ios) druck(await bis(feld)); await bis(tastatur); await tipp(/^Gefällt mir$/); 
    const h = () => zahl(`select count(*) from messages where reply_to_story='${e}' and hinweis='story_like'`);
    pruefe('2.5 Ein Hinweis', await bis(() => h() === 1)); bild('like'); await tipp(/^Gefällt mir entfernen$/); pruefe('2.6 Weg', await bis(() => h() === 0)); await tipp(/^Gefällt mir$/); pruefe('2.6 Wieder einer', await bis(() => h() === 1));
    await start(); bild('liste'); pruefe('2.5 Liste', !!(await bis(() => find(/Story gefällt dir/)))); await tipp(/Story gefällt dir/); pruefe('2.5 Karte', !!(await bis(() => find(new RegExp('Dir gefällt die Story von ' + NAME))))); await u.warte(800); bild('karte');
  },
  async sichern(art = 'image') {
    const g = art === 'video' ? 'video' : 'images', name = art === 'video' ? 'video-gesichert' : 'gesichert';
    await neu({ n: 'eins', art }); const v0 = galerie(g); await start(); await auf(); await menue(); if (art === 'image') { bild('menue'); pruefe('2.8 Kein Link', !find(/Link kopieren/)); } await tipp(/Auf dem Gerät sichern/); bild(name);
    if (ios) return pruefe('2.9 ' + art + ': Meldung', !!(await bis(() => find(/In deinen Fotos gesichert/), 20)), alles().map((x) => x.t).join('|'));
    await u.warte(500); bild(name + '-2'); for (let i = 0; i < 3 && galerie(g) === v0; i++) { const k = find(/^(Allow all|Allow|ALLOW|Zulassen|Alle zulassen)$/i, (e) => /Button/.test(e.typ)); if (k) { bild(name + '-frage'); druck(k); await u.warte(900); bild(name); } }
    pruefe('2.9 ' + art + ' in der Galerie', await bis(() => galerie(g) === v0 + 1, 10), `${v0} → ${galerie(g)}`);
  },
  async video() { await S.sichern('video'); },
  async galerie() { u.xcrun('launch', 'com.apple.mobileslideshow'); await u.warte(4000); for (const t of ['Fortfahren', 'Weiter']) { const k = find(new RegExp('^' + t + '$')); if (k) { druck(k); await u.warte(1500); } } bild('galerie'); console.log(alles().filter((x) => /^(Foto|Video)/.test(x.t)).map((x) => x.t).join(' | ').slice(-500)); },
  async verweigert() {
    if (ios) { u.xcrun('privacy', 'revoke', 'photos-add', 'host.exp.Exponent'); u.xcrun('privacy', 'revoke', 'photos', 'host.exp.Exponent'); }
    await neu('eins'); await start(); await auf(); await menue(); await tipp(/Auf dem Gerät sichern/); await u.warte(1200); bild('verweigert-frage'); for (let i = 0; i < 3; i++) { const k = find(/^(Nicht erlauben|Don.t Allow|Ablehnen|Nicht zulassen|DENY|Deny)$/i, (e) => /Button/.test(e.typ)); if (k) { druck(k); await u.warte(900); } }
    pruefe('2.9 Verweigert wird erklärt', !!(await bis(() => find(/darf nicht in deine Fotos schreiben/), 15)), alles().map((x) => x.t).join('|')); bild('verweigert');
  },
  async stumm() {
    await neu('eins'); await start(); await auf(); await menue(); await tipp(new RegExp(NAME + ' stummschalten')); await bis(() => zahl(`select count(*) from mutes where user_id='${ICH}' and muted_user_id='${ER}'`) === 1); await start(); await u.warte(800); if (ios) for (let i = 0; i < 2; i++) { u.scroll(370, 150, 40, 150); await u.warte(500); } else u.sh('input', 'swipe', '950', '330', '100', '330', '400'); await u.warte(900); bild('stumm');
    pruefe('2.10 Nach Neustart stumm', !!find(/stummgeschaltet/), alles().map((x) => x.t).join('|')); await auf(); await menue(); pruefe('2.10 Aufheben im Menü', !!find(/Stummschaltung aufheben/)); bild('stumm-menue'); await tipp(/Stummschaltung aufheben/); pruefe('2.10 Aufgehoben', await bis(() => zahl(`select count(*) from mutes where user_id='${ICH}'and muted_user_id='${ER}'`) === 0));
  },
  async melden() { await neu('eins'); await start(); await auf(); await menue(); await tipp(/Story melden/); await u.warte(900); await tipp(/^(, ?)?Hass|Gewalt/); await u.warte(700); pruefe('2.11 Satz da', !!(await bis(() => find(/Mit dem Senden bestätigst du/)))); bild('melden'); },
  async ansichten() { // eigene Story: das andere Konto hat sie gesehen und geliket
    a.weg(ICH); a.weg(ER); const e = await a.story(ICH, 'mein', { vor: 900 }); a.sql(`insert into story_views(story_id,user_id) values('${e}','${ER}') on conflict do nothing`); a.sql(`insert into story_likes(story_id,user_id) values('${e}','${ER}') on conflict do nothing`);
    await start(); await tipp(/^(Weitere Story hinzufügen, )?Deine Story$/, (x) => x.y < H * 0.25); if (!ios) { await u.warte(1200); bild('eigene'); u.sh('input', 'tap', '200', '2250'); } else await tipp(/Ansichten|Ansicht/, (x) => x.y > H * 0.6);
    pruefe('2.12 Herz in der Ansichtenliste', !!(await bis(() => find(/gefällt/i), 20)), alles().map((x) => x.t).filter(Boolean).join('|')); bild('ansichten'); a.weg(ICH);
  },
  async videos() { // Like aus Videos: Mitteilung statt Chat
    const [e] = await neu('eins'); a.sql(`delete from contacts where (user_id='${ICH}' and contact_id='${ER}') or (user_id='${ER}' and contact_id='${ICH}')`); a.sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${ER}',true) on conflict (follower_id,followee_id) do update set angenommen=true`);
    if (ios) { try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} await require('./auf.cjs')(); await bis(() => find(/Instants/), 60); } else await start(); await tipp(/(^|, )Videos/, (x) => x.y > H * 0.85); await u.warte(2500); await auf(); if (ios) druck(await bis(feld)); await bis(tastatur); bild('videos-tastatur'); await tipp(/^Gefällt mir$/); await u.warte(1500);
    pruefe('2.7 Kein Chat-Hinweis', zahl(`select count(*) from messages where reply_to_story='${e}'`) === 0); pruefe('2.7 Eine Mitteilung', zahl(`select count(*) from notifications where user_id='${ER}' and target_id='${e}'`) === 1); bild('videos-like'); a.auf();
  },
  async beitrag() { // „Herunterladen“ am Beitrag nutzt denselben Weg
    const sid = await a.story(ER, 'bild'); const url = a.sql(`select media_url from stories where id='${sid}'`); a.sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${ER}',true) on conflict (follower_id,followee_id) do update set angenommen=true`);
    const b = a.sql(`insert into posts(user_id,description,media_url) values('${ER}','Kasten 2 Beitrag','${url}') returning id`); const v0 = galerie('images');
    try { await start(); await tipp(/(^|, )Videos/, (x) => x.y > H * 0.85); await u.warte(3000); let e; for (let i = 0; i < 6 && !(e = find(/Kasten 2 Beitrag/)); i++) { if (ios) u.scroll(200, 700, 200, 300); else u.sh('input', 'swipe', '540', '1500', '540', '1150', '500'); await u.warte(900); } bild('beitrag');
      const m = alles().filter((x) => /^(Mehr|Optionen|Beitrag-Optionen|Weitere Optionen)/.test(x.t) && x.y > 0 && x.y < (e?.y ?? H)).pop(); if (!m) throw new Error('Menü fehlt ' + alles().map((x) => x.t).filter(Boolean).join('|').slice(0, 600)); druck(m); await u.warte(1200); await tipp(/^(Herunterladen|Sichern|Auf dem Gerät sichern)/); await u.warte(400); bild('beitrag-gesichert');
      if (ios) pruefe('2.9 Beitrag: Meldung', !!(await bis(() => find(/In deinen Fotos gesichert/), 15)), alles().map((x) => x.t).join('|')); else pruefe('2.9 Beitrag in der Galerie', await bis(() => galerie('images') === v0 + 1), `${v0} → ${galerie('images')}`);
    } finally { a.sql(`delete from posts where id='${b}'`); }
  },
  async gegen() { // Befunde der Gegenprüfung auf dem Gerät
    a.auf(); const [e] = await neu({ n: 'eins', vor: 900 }); await start(); await auf(); if (ios) druck(await bis(feld)); await bis(tastatur); await tipp(/^Gefällt mir$/); await bis(() => zahl(`select count(*) from story_likes where story_id='${e}'`) === 1);
    const kong = (w) => require('node:child_process').execFileSync('docker', [w, 'supabase_kong_lokale-supabase']);
    if (ios) for (const z of 'halo') { const k = find(new RegExp('^' + z + '$', 'i'), (x) => x.y > 500); if (k) druck(k); await u.warte(250); } else u.sh('input', 'text', 'halo');
    kong('stop'); try { await tipp(/Antwort senden/); pruefe('2.4 Senden gescheitert: Entwurf wieder da', !!(await bis(() => /halo/i.test(feld()?.t || ''), 60)), JSON.stringify(feld())); bild('gegen-entwurf'); } finally { kong('start'); } await u.warte(9000);
    // Nachgeschickt: Chat offen, von dort geht es erst zur Story zurück, dann zur Leiste.
    for (let i = 0; i < 5 && !find(/(^|, )Videos/, (x) => x.y > H * 0.85); i++) { const z = find(/^(Story schließen|Zurück)$/, (x) => x.y < H * 0.25); if (z) druck(z); await u.warte(1500); } await u.warte(800); await tipp(/(^|, )Videos/, (x) => x.y > H * 0.85); await u.warte(2500); await auf(); if (ios) druck(await bis(feld)); await bis(tastatur); pruefe('2.6 Herz steht auch in Videos', !!(await bis(() => find(/^Gefällt mir entfernen$/)))); bild('gegen-videos');
    await tipp(/^Story schließen$/, (x) => x.y < H * 0.25); await u.warte(800);
    const cid = a.sql(`select chat_id from messages where reply_to_story='${e}' and hinweis='story_like'`); const k = await a.story(ER, 'karte', { sek: ios ? 40 : 60 }); a.sql(`insert into messages(chat_id,sender_id,text,reply_to_story,hinweis,krypto) values('${cid}','${ICH}','','${k}','story_like',0)`); a.sql(`insert into story_likes(story_id,user_id) values('${k}','${ICH}') on conflict do nothing`);
    await tipp(/Messenger/, (x) => x.y > H * 0.85); await u.warte(1500); await tipp(new RegExp('Story gefällt dir|^' + NAME), (x) => x.y > H * 0.3); await u.warte(2500); await tipp(new RegExp('Dir gefällt die Story von ' + NAME)); await u.warte(1500); bild('gegen-karte'); if (ios) druck(await bis(feld)); else u.sh('input', 'tap', '400', '2250'); await u.warte(800); pruefe('2.6 Aus der Karte: Herz ist an', !!(await bis(() => find(/^Gefällt mir entfernen$/)))); pruefe('2.1 Betrachter aus der Karte offen', !!find(/Antwort senden/));
    pruefe('2.1 … schließt beim Ablauf', !!(await bis(() => alles().length > 5 && !find(/Antwort senden|Gefällt mir/) && !!find(new RegExp('Dir gefällt')), 140))); bild('gegen-abgelaufen');
  },
  async ablauf() { await neu({ n: 'kurz', sek: ios ? 45 : 60 }); await start(); pruefe('2.1 Kachel da', !!(await bis(() => find(ios ? new RegExp(`(^|, ?)${KURZ}( |,|$)`) : new RegExp('^story-' + globalThis.sid), (x) => x.y < H * 0.25)))); pruefe('2.1 Verschwindet bei offener App', await bis(() => alles().length > 5 && !find(ios ? new RegExp(`(^|, ?)${KURZ}( |,|$)`) : new RegExp('^story-' + globalThis.sid), (x) => x.y < H * 0.25), 180)); bild('abgelaufen'); },
};
(async () => { for (const n of process.argv.slice(3)) { console.log(wo + ' ' + n); try { await S[n](); } catch (e) { pruefe(n + ' läuft durch', false, e.message); bild('abbruch-' + n); } } })().finally(() => { a.weg(ER); console.log(`  ${wo}: ${gut} von ${alle}`); });
