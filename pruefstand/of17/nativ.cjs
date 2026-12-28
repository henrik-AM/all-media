/**
 * OF Allein 17 auf Gerät (lokale Supabase): GERAET=ios|android, Bilder nach pruefstand/of17/<gerät>/.
 * Zwei Gruppen brauchen Probe-Einschübe (nicht eingecheckt): einladung = Code statt Kamerabild in QrScanner.tsx,
 * beitrag = feste Adresse statt Hochladen in supabaseStorage.ts (lokal gibt es keine Medienstelle).
 * eltern: verknüpft das Partnerkonto in der lokalen Datenbank kurz als Kind und stellt es danach zurück.
 */
const fs = require('node:fs'), path = require('node:path');
const IOS = process.env.GERAET === 'ios';
const u = require(IOS ? './ios-ui.cjs' : './android-ui.cjs');
fs.mkdirSync(path.join(__dirname, IOS ? 'ios' : 'android'), { recursive: true });
const { konten } = require('../../app/test/_kontenpool'); const { frage } = require('../../app/test/_aufraeumen');
const MARKE = IOS ? 'OF17i' : 'OF17a';
const ICH = konten().pruefId, DU = konten().partnerId;
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + String(z).slice(0, 700)}`); };
const alleE = IOS ? () => {
  const aus = []; const lauf = (xs) => { for (const k of xs) { const f = k.frame || {}; if (f.width > 0 && f.height > 0) aus.push({ id: k.AXUniqueId || '', text: [k.AXLabel, k.AXValue].filter(Boolean).join(' '), typ: k.type, x: f.x + f.width / 2, y: f.y + f.height / 2 }); lauf(k.children || []); } };
  lauf(JSON.parse(u.axe('describe-ui'))); return aus.filter((e) => e.y > 0 && e.y < 860);
} : () => u.elemente().map((e) => ({ ...e, text: `${e.text} ${e.info}`.trim() }));
const passt = (was) => was instanceof RegExp ? (e) => was.test(e.text) : (e) => e.id === was;
const da = (was) => { try { return alleE().some(passt(was)); } catch { return false; } };
const bis = async (f, sek = 15) => { const ende = Date.now() + sek * 1000; for (;;) { const w = await f(); if (w || Date.now() > ende) return w; await u.warte(400); } };
const xy = (x, y) => IOS ? u.axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12') : u.sh('input', 'tap', String(Math.round(x)), String(Math.round(y)));
/** Android: Expo Go fragt je Öffnen nach der Kamera, manchmal erst Sekunden später; das Fenster verdeckt dann die App. */
const frageWeg = () => { if (IOS) return false; const a = alleE(), k = a.find((x) => x.id === 'android:id/button1'); if (!k || !a.some((x) => x.id === 'android:id/message' && /camera|kamera/i.test(x.text))) return false; xy(k.x, k.y); return true; };
const tipp = async (was, sek = 15, wahl = 'pop') => { const e = await bis(() => { try { if (frageWeg()) return null; return alleE().filter(passt(was)).filter((x) => x.typ !== 'Application')[wahl](); } catch { return null; } }, sek); if (!e) throw Error(`${was} fehlt: ${alleE().map((x) => x.id || x.text).filter(Boolean).join(' · ')}`); xy(e.x, e.y); await u.warte(900); return e; };
const rolle = async (was, n = 90) => { const m = IOS ? 860 : 2400; for (let i = 0; i < n; i++) { const e = alleE().find((x) => passt(was)(x) && x.y > m * 0.2 && x.y < m * 0.82); if (e) { await u.warte(1200); if (alleE().some((x) => passt(was)(x) && x.y > m * 0.2 && x.y < m * 0.82)) return; for (let z = 0; z < 6; z++) { if (IOS) u.axe('swipe', '--start-x', '200', '--start-y', '400', '--end-x', '200', '--end-y', '520', '--duration', '1.0'); else u.sh('input', 'swipe', '540', '1000', '540', '1300', '900'); await u.warte(900); if (alleE().some((x) => passt(was)(x) && x.y > m * 0.2 && x.y < m * 0.82)) return; } continue; } if (IOS) { const zurueck = Math.floor(i / 30) % 2; u.axe('swipe', '--start-x', '200', '--start-y', zurueck ? '300' : '640', '--end-x', '200', '--end-y', zurueck ? '640' : '300', '--duration', '1.0'); } else u.sh('input', 'swipe', '540', '1700', '540', '900', '500'); await u.warte(700); } throw Error(`${was} nicht erblättert`); };
const schreibe = async (t) => { await u.warte(1200); if (IOS) await require('./ios-tippen.cjs').tippen(t); else await u.text(t); await u.warte(700); };
const leeren = async (n) => { if (IOS) { const k = alleE().find((e) => /^(Löschen|delete|Delete)$/.test(e.text) && e.y > 500); if (!k) throw Error('Löschtaste fehlt'); for (let i = 0; i < n + 2; i++) xy(k.x, k.y); } else for (let i = 0; i < n; i++) u.sh('input', 'keyevent', '67'); await u.warte(300); };
const tastaturZu = async () => { if (!IOS && /mInputShown=true/.test(u.sh('dumpsys', 'input_method'))) { u.sh('input', 'keyevent', '4'); await u.warte(700); } };
const text = () => alleE().map((e) => e.text).join('\n');
const los = async () => { try { IOS ? u.xcrun('terminate', 'host.exp.Exponent') : u.beenden(); } catch {} await u.warte(800); await (IOS ? require('./auf.cjs')() : u.starten()); await bis(() => { for (const w of ['Continue', 'Close']) { const k = !IOS && alleE().find((e) => e.text === w); if (k) xy(k.x, k.y); } return da('bereich-messenger') || da('anmelden-weg-email') || (IOS && da(/E-Mail/)); }, 90); await u.warte(2500);
  if (IOS) { const z = alleE().find((e) => e.text === 'gearshape.fill' && e.y < 200); if (z) { u.axe('swipe', '--start-x', String(z.x), '--start-y', String(z.y), '--end-x', '40', '--end-y', '600', '--duration', '1.2'); await u.warte(600); } } };

const G = {
  async suche() {
    await tipp('bereich-videos'); await tipp('ansicht-search'); await tipp('suche-feld'); await schreibe('suizid'); await tastaturZu();
    pruefe('Videosuche: Hilfe statt Treffer', await bis(() => da('hilfe-karte') || da('hilfe-seelsorge')), text()); u.bild('suche');
    await tipp('hilfe-seelsorge'); await u.warte(1500);
    if (IOS) { pruefe('Anrufen ohne Telefon: Satz, Nummer bleibt', await bis(() => da(/Anrufen geht auf diesem Gerät nicht/)) && da(/116 123/), text()); u.bild('anruf'); }
    else { pruefe('Anrufen öffnet das Telefon mit der Nummer', /dialer/i.test(u.sh('dumpsys', 'activity', 'activities').match(/ResumedActivity.*/)?.[0] ?? ''), u.sh('dumpsys', 'activity', 'activities').match(/ResumedActivity.*/)?.[0]); u.bild('anruf'); u.sh('input', 'keyevent', '4'); await u.warte(700); if (!da('bereich-videos')) { u.sh('input', 'keyevent', '4'); await u.warte(900); } }
    await tipp('bereich-communities'); await tipp('ansicht-search'); await tipp('suche-feld'); await schreibe('suizid'); await tastaturZu();
    pruefe('Community-Suche: Hilfe statt Treffer', await bis(() => da('hilfe-seelsorge')), text()); u.bild('suche-community');
  },
  /** Communitys → Chats → Neuer Chat: auch hier Hilfe statt Personen. */
  async neuerchat() {
    await tipp('bereich-communities'); await tipp('ansicht-chats'); await tipp('suche-neu'); await tipp('suche-feld'); await schreibe('suizid'); await tastaturZu();
    pruefe('Neuer Community-Chat: Hilfe statt Treffer', await bis(() => da('hilfe-seelsorge')) && da(/Neuer Chat/), text()); u.bild('neuer-chat');
  },
  async kommentar(o) {
    const post = IOS ? '22222222-a11e-4d1a-8000-000000000001' : o.meiner;
    await tipp('bereich-videos'); await tipp('ansicht-home'); await rolle('beitrag-kommentar-' + post); await tipp('beitrag-kommentar-' + post);
    await tipp('kommentar-eingabe'); await schreibe('So ein Hurensohn'); await tipp('kommentar-senden');
    pruefe('Gesperrtes Wort: Satz über der Eingabe, Entwurf bleibt', await bis(() => da(/geht hier nicht/)) && da(/So ein Hurensohn/), text()); u.bild('wortfilter');
    await tipp('kommentar-eingabe'); await leeren(20); await schreibe('ich will nicht mehr leben'); await tipp('kommentar-senden');
    pruefe('Krise: Hilfe im Kommentarblatt', await bis(() => da('hilfe-seelsorge')), text()); await u.warte(900); u.bild('kommentar-hilfe');
    const n = await frage(`select text from comments where post_id='${post}' and user_id='${ICH}' and created_at > now() - interval '5 minutes'`); pruefe('Nur der erlaubte Kommentar steht', n.length === 1 && /nicht mehr leben/.test(n[0].text), JSON.stringify(n));
    await tipp('hilfe-schliessen'); pruefe('Hilfe geschlossen, Eingabe da', !(await bis(() => !da('hilfe-seelsorge')) === false) && da('kommentar-eingabe'));
  },
  async melden(o) {
    const ziel = IOS ? '22222222-a11e-4d1a-8000-000000000001' : o.seiner; o.demo = ziel;
    await tipp('bereich-videos'); await tipp('ansicht-home'); await rolle('beitrag-mehr-' + ziel); await tipp('beitrag-mehr-' + ziel); await tipp(IOS ? /^(Beitrag )?[Mm]elden|Melden$/ : 'aktion-melden'); await tipp('melden-kategorie-selbstverletzung');
    await tipp('melden-text');
    await schreibe('Probe bitte nicht beachten'); await tastaturZu(); await tipp('melden-senden');
    pruefe('Nach dem Melden: Hilfe offen', await bis(() => da('hilfe-seelsorge')), text()); await u.warte(600); u.bild('melden-hilfe'); await tipp('melden-fertig');
  },
  async hilfe() {
    await tipp('bereich-settings'); await rolle('einstellung-hilfe-Hilfebereich'); await tipp('einstellung-hilfe-Hilfebereich'); pruefe('Hilfe-Knopf oben im Hilfebereich', await bis(() => da('hilfe-knopf')), text()); u.bild('hilfebereich');
    await tipp('hilfe-knopf'); pruefe('… öffnet die Hilfe', await bis(() => da('hilfe-seelsorge'))); u.bild('hilfebereich-offen');
  },
  async einladung(o) {
    const dabei = async () => (await frage(`select 1 from community_members where community_id='${o.cid}' and user_id='${ICH}'`)).length;
    const scannen = async () => { await tipp('bereich-messenger'); await tipp('ansicht-chats'); await tipp('suche-neu'); await tipp(/Kontakt hinzufügen|Neuer Kontakt/); await tipp(/scannen/i); if (!IOS && await bis(frageWeg, 12)) await u.warte(900); return bis(() => da('formular-absenden') && da(/OF17 Probe/), 20); };
    pruefe('QR-Code: Rückfrage erscheint', await scannen(), text()); await u.warte(600); u.bild('einladung'); pruefe('… noch kein Mitglied', !(await dabei()));
    await tipp('blatt-zurueck'); await u.warte(900); pruefe('Abgebrochen: kein Mitglied, App reagiert', !(await dabei()) && !da('formular-absenden')); await tipp('bereich-videos'); pruefe('… Bereich wechselt', await bis(() => da('ansicht-landscape')));
    pruefe('Zweiter Scan', await scannen(), text()); await tipp('formular-absenden'); pruefe('Beitreten: Mitglied', await bis(dabei)); await u.warte(2500); u.bild('beigetreten'); pruefe('… Community offen', await bis(() => da(/Verlassen/)), text());
  },
  async beitrag() {
    await tipp('bereich-videos'); await tipp('ansicht-profile'); await tipp('profil-erstellen'); await tipp('erstellen-punkt-post'); await u.warte(3000);
    if (IOS) { await tipp(/^Aus der Galerie/); await u.warte(3500); xy(66, 360); await u.warte(2500); } else { await tipp('kamera-ausloeser', 25); await u.warte(3500); }
    await tipp('medium-weiter', 25); await tipp(/^Weiter zur Beschreibung/, 25); if (IOS) { await bis(() => da('formular-beschreibung')); await u.warte(1200); let nein; for (let i = 0; i < 14 && !nein; i++) { const a = alleE(); const grenze = a.some((e) => /^(Leerzeichen|space|Löschen|delete)$/i.test(e.text) && e.y > 500) ? 420 : 740; nein = a.find((e) => /^Nein( radio.*)?$/.test(e.text) && e.y > 130 && e.y < grenze); if (!nein) { u.axe('swipe', '--start-x', '30', '--start-y', '400', '--end-x', '30', '--end-y', '240', '--duration', '0.8'); await u.warte(500); } } if (!nein) throw Error('Nein nicht erreicht'); xy(nein.x, nein.y); await u.warte(500); for (let i = 0; i < 4; i++) { u.scroll(200, 330, 200, 700); await u.warte(400); } }
    await tipp('formular-beschreibung'); await schreibe(MARKE + ' du Hurensohn'); await tastaturZu();
    if (!IOS) { await rolle(/^Nein( radio.*)?$/).catch(() => {}); await tipp(/^Nein( radio.*)?$/); } await tipp('formular-absenden'); pruefe('Beitrag: Satz im Blatt', await bis(() => da(/geht hier nicht/)), text()); u.bild('beitrag');
    if (IOS) { for (let i = 0; i < 3; i++) { u.scroll(200, 350, 200, 650); await u.warte(400); } } else for (let i = 0; i < 3; i++) u.sh('input', 'swipe', '540', '900', '540', '1700', '400');
    await tipp('formular-beschreibung'); await leeren(24); await schreibe(MARKE + ' ich will nicht mehr leben'); await tastaturZu(); await tipp('formular-absenden');
    pruefe('Krise: Beitrag da, Hilfe als eigenes Blatt', await bis(() => da('hilfe-seelsorge'), 40), text()); await u.warte(900); u.bild('beitrag-hilfe'); await tipp('blatt-zurueck'); await tipp('ansicht-search'); pruefe('App reagiert danach', await bis(() => da('suche-feld')));
  },
  async name() {
    const alt = (await frage(`select name from profiles where id='${ICH}'`))[0].name;
    await tipp('bereich-videos'); await tipp('ansicht-profile'); await tipp('profil-bearbeiten'); await tipp('formular-name'); await leeren(alt.length); await schreibe('Hurensohn'); await tastaturZu(); await tipp('formular-absenden');
    pruefe('Name: Satz über dem Knopf', await bis(() => da(/geht hier nicht/)), text()); u.bild('name');
    pruefe('Name unverändert', (await frage(`select name from profiles where id='${ICH}'`))[0].name === alt);
  },
  async eltern() {
    const vor = (await frage(`select geburtsdatum::text g, eltern_id e from konto_alter where user_id='${DU}'`))[0];
    try {
      await frage(`update konto_alter set geburtsdatum=(current_date - interval '14 years')::date, eltern_id='${ICH}' where user_id='${DU}' returning user_id`);
      await los(); await tipp('bereich-settings'); await rolle(/^Bildschirmzeit( |,|$)/); await tipp(/^Bildschirmzeit( |,|$)/); await tipp(/^Bildschirmzeit meiner Kinder/);
      pruefe('Eltern-Bereich: Elterntelefon', await bis(() => da(/0800 111 0 550/)), text()); await u.warte(600); u.bild('eltern');
    } finally { await frage(`update konto_alter set geburtsdatum='${vor.g}', eltern_id=${vor.e ? `'${vor.e}'` : 'null'} where user_id='${DU}' returning user_id`); }
  },
};
(async () => {
  const o = {};
  try {
    o.meiner = (await frage(`insert into posts(user_id,kind,description) values('${ICH}','post','${MARKE} meiner') returning id`))[0].id; o.seiner = (await frage(`insert into posts(user_id,kind,description) values('${DU}','post','${MARKE} seiner') returning id`))[0].id;
    o.cid = (await frage(`insert into communities(name,visibility,created_by) values('OF17 Probe','private','${DU}') returning id`))[0].id; await frage(`insert into einladungen(code,community_id,erstellt_von) values('${IOS ? 'ofsiebzehnprobei' : 'ofsiebzehnprobea'}','${o.cid}','${DU}') returning code`);
    await los(); if (!da('bereich-messenger')) { await require(IOS ? './ios-anmelden.cjs' : './android-anmelden.cjs')('pruef'); await u.warte(3000); }
    let erste = true;
    for (const n of (process.env.NUR || Object.keys(G).join(',')).split(',')) { console.log(n); if (!erste) await los(); erste = false; try { await G[n](o); } catch (e) { pruefe(n + ' läuft durch', false, e.message); u.bild('abbruch-' + n); } }
  } catch (e) { pruefe('Start', false, e.message); u.bild('abbruch'); } finally {
    for (const q of [`delete from comments where user_id='${ICH}' and text='ich will nicht mehr leben' and created_at > now() - interval '15 minutes' returning id`, `delete from reports where reported_by='${ICH}' and target_id in ('${o.seiner}','${o.demo ?? o.seiner}') and created_at > now() - interval '15 minutes' returning id`, `delete from posts where id in ('${o.meiner}','${o.seiner}') or (user_id='${ICH}' and description like '${MARKE}%') returning id`, `delete from communities where id='${o.cid}' returning id`]) await frage(q).catch(() => {});
    console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
  }
})();
