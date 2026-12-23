// Konto löschen auf dem iPhone-Simulator, mit Wegwerfkonten gegen die lokale Supabase.
// Start: OHNE_SERVER=1 pruefen-lokal.sh -- node ../pruefstand/konto-loeschen/ios.cjs warten|zweifaktor
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { baumAbflachen } = require('../../app/tools/ui-sichtbar');
const W = require('../../app/test/_wegwerfkonto');
const { frage: sql } = require('../../app/test/_aufraeumen');
const G = process.env.SIM_ID || '5453D173-7080-4986-8A0D-B0765EDC1841';
const METRO = 'exp://127.0.0.1:8093';
const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tue = (cmd, args, opt = {}) => execFileSync(cmd, args, { timeout: 20000, encoding: 'utf8', ...opt });
const axe = (...a) => tue('axe', [...a, '--udid', G]);
const roh = () => { const aus = []; const geh = (k) => { aus.push(k); (k.children || []).forEach(geh); }; JSON.parse(axe('describe-ui')).forEach(geh); return aus; };
const texte = () => roh().map((e) => [e.AXLabel, e.AXValue].filter(Boolean).join(' ')).join('\n');
const nach = (id) => roh().filter((e) => e.AXUniqueId === id && e.frame && e.frame.y >= 0 && e.frame.y < 860).pop();
const nachText = (t) => roh().filter((e) => (e.AXLabel || '') === t && e.frame && e.frame.y >= 0 && e.frame.y < 860).pop();
const bis = async (f, name, s = 25) => { for (const ende = Date.now() + s * 1000; Date.now() < ende; await warte(300)) { try { const w = f(); if (w) return w; } catch { /* Baum gerade im Umbau */ } } throw new Error('Nicht gefunden: ' + name + '\n' + texte().slice(0, 900)); };
const tippe = async (e) => { const f = e.frame; axe('touch', '-x', String(Math.round(f.x + f.width / 2)), '-y', String(Math.round(f.y + f.height / 2)), '--down', '--up', '--delay', '0.12'); await warte(700); };
const auf = async (id, s) => tippe(await bis(() => nach(id), id, s));
// simctl pbcopy bleibt auf diesem Gerät leer; axe tippt US-Codes auf deutsche Belegung, „@" gibt es nur als Bildschirmtaste.
const DE = { y: 'z', z: 'y', Y: 'Z', Z: 'Y', '-': '/', _: '?' };
const tippText = (t) => tue('axe', ['type', '--stdin', '--udid', G], { input: [...t].map((c) => DE[c] || c).join(''), stdio: ['pipe', 'ignore', 'ignore'] });
const laenge = (id) => { const e = nach(id); return e && e.AXValue && !['E-Mail', 'Passwort', '6 Ziffern'].includes(e.AXValue) ? e.AXValue.length : 0; };
const einfuegen = async (id, wert, versuch = 1) => {
  await auf(id); await warte(900);
  const alt = laenge(id); if (alt) { axe('key-sequence', '--keycodes', Array(alt + 1).fill(42).join(',')); await warte(500); }
  const teile = wert.split('@'); tippText(teile[0]); await warte(500);
  if (teile[1]) { await tippe(await bis(() => nachText('@'), '@-Taste', 5)); tippText(teile[1]); await warte(500); }
  const falsch = () => laenge(id) !== wert.length || (!/passwort/.test(id) && nach(id).AXValue !== wert);
  if (falsch() && versuch < 4) return einfuegen(id, wert, versuch + 1); // verlorene Taste
  if (falsch()) throw new Error(`${id}: ${laenge(id)} statt ${wert.length} Zeichen`);
};
const bild = (n) => tue('xcrun', ['simctl', 'io', G, 'screenshot', path.join(__dirname, 'ios', n + '.png')], { stdio: 'ignore' });
const gibt = async (k) => (await sql(`select count(*)::int n from auth.users where id='${k.id}'`))[0].n === 1;
let gut = 0, alle = 0; const pruefe = (n, w) => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}`); };
const anmelden = async (k) => { await auf('anmelden-weg-email'); await einfuegen('anmelden-email', k.email); await einfuegen('anmelden-passwort', k.passwort); await auf('anmelden-absenden'); await spaeter(8); };
// „Passwort sichern?" ist ein Systemfenster und fehlt im Elementbaum. Erkennbar: Ecke abgedunkelt (204 statt 255), Fensterfläche heller.
const DIALOG = 'import sys;from PIL import Image;i=Image.open(sys.argv[1]).convert("RGB");e=i.getpixel((20,2400));m=i.getpixel((900,1100));print(int(195<e[0]<212 and m[0]>225))';
const spaeter = async (s) => { const f = path.join(require('node:os').tmpdir(), 'kl-dialog.png'); for (const ende = Date.now() + s * 1000; Date.now() < ende; await warte(300)) { tue('xcrun', ['simctl', 'io', G, 'screenshot', f], { stdio: 'ignore' }); if (tue('python3', ['-c', DIALOG, f]).trim() === '1') { await warte(500); await tippe({ frame: { x: 117, y: 537, width: 20, height: 20 } }); return; } } };

(async () => {
  const wahl = process.argv[2]; let k;
  try {
    tue('xcrun', ['simctl', 'terminate', G, 'host.exp.Exponent'], { stdio: 'ignore' });
  } catch { /* lief nicht */ }
  try {
    tue('xcrun', ['simctl', 'openurl', G, METRO]);
    await bis(() => nach('anmelden-weg-email') || nach('bereich-settings') || nachText('Zur Anmeldung') || nachText('Abmelden'), 'Start', 45);
    if (!nach('bereich-settings') && nachText('Abmelden')) { await tippe(nachText('Abmelden')); await bis(() => nach('anmelden-weg-email'), 'Anmeldebildschirm', 15); }
    if (nachText('Zur Anmeldung')) { await tippe(nachText('Zur Anmeldung')); await bis(() => nach('anmelden-weg-email'), 'Anmeldebildschirm', 15); }
    if (!nach('anmelden-weg-email')) { // Rest einer früheren Sitzung auf dem Prüfgerät
      await auf('bereich-settings');
      for (let i = 0; i < 25 && !(nach('einstellungen-abmelden')?.frame.y < 760); i++) axe('swipe', '--start-x', '200', '--start-y', '700', '--end-x', '200', '--end-y', '150', '--duration', '0.15');
      await warte(900); await auf('einstellungen-abmelden'); const ja = roh().filter((e) => e.AXLabel === 'Abmelden' && e.AXUniqueId !== 'einstellungen-abmelden' && e.frame.y > 0).pop(); if (ja && !nach('anmelden-weg-email')) await tippe(ja);
    }
    await bis(() => nach('anmelden-weg-email'), 'Anmeldebildschirm', 20); bild('1-anmelden');
    pruefe('Nur E-Mail und Telefon', !/Google|Apple/.test(texte()) && /Telefon/.test(texte()));
    k = await W.anlegen(sql, 'i');
    if (wahl === 'warten') {
      await sql(`update public.konto_alter set status='wartet',geburtsdatum=(now()-interval '13 years')::date,mindestalter=16 where user_id='${k.id}' returning user_id`);
      await anmelden(k); await bis(() => nach('warten-konto-loeschen'), 'Wartebildschirm', 40); bild('2-warten');
      await auf('warten-konto-loeschen'); await bis(() => nach('konto-loeschen-ja'), 'Löschblatt'); await auf('konto-loeschen-daten');
      await bis(() => /Geschätzte JSON-Größe/.test(texte()), 'Datenblatt'); bild('3-daten'); pruefe('Datenblatt erscheint über dem Wartebildschirm', true);
      await tippe(await bis(() => nachText('Zurück') || nachText('Schließen'), 'Zurück')); await bis(() => nach('konto-loeschen-ja'), 'Löschblatt nach dem Datenblatt'); pruefe('Zurück führt ins Löschblatt', true);
      await einfuegen('konto-loeschen-passwort', 'falsch-falsch-1'); await auf('konto-loeschen-ja'); await bis(() => /Passwort stimmt nicht/.test(texte()), 'Fehlertext'); bild('4-falsch'); pruefe('Falsches Passwort: Meldung im Blatt, Konto bleibt', await gibt(k));
      await einfuegen('konto-loeschen-passwort', k.passwort);
    } else {
      await W.fensterAbwarten(29); const geheim = await W.zweiFaktor(k, -1); await anmelden(k);
      await bis(() => /Authenticator/.test(texte()), 'Tür mit Code', 40); bild('5-tuer');
      const feld = await bis(() => roh().filter((e) => /TextField/.test(e.type || e.role || '')).pop(), 'Codefeld'); await tippe(feld);
      await warte(700); const benutzt = W.totp(geheim); tippText(benutzt); await warte(700);
      const ok = nachText('Bestätigen') || nachText('Weiter'); if (ok) await tippe(ok);
      await auf('bereich-settings', 40); await warte(1200); await tippe(await bis(() => roh().filter((e) => e.AXLabel === 'Konto' && e.frame.y > 60 && e.frame.y < 190 && e.frame.x < 380).pop(), 'Reiter Konto')); await warte(1200);
      for (let i = 0; i < 6 && !roh().some((e) => /^Konto löschen/.test(e.AXLabel || '') && e.frame.y > 150 && e.frame.y < 760); i++) { axe('swipe', '--start-x', '200', '--start-y', '600', '--end-x', '200', '--end-y', '350', '--duration', '1.0'); await warte(700); }
      await tippe(await bis(() => roh().filter((e) => /^Konto löschen/.test(e.AXLabel || '') && e.frame.y > 0 && e.frame.y < 780).pop(), 'Konto löschen')); await einfuegen('konto-loeschen-passwort', k.passwort); await auf('konto-loeschen-ja');
      await bis(() => nach('konto-loeschen-code'), 'Codefeld im Löschblatt'); bild('6-code'); pruefe('Fragt nach dem Code, Konto bleibt', await gibt(k));
      for (let c = W.totp(geheim); c === benutzt; c = W.totp(geheim)) await warte(500); // jeder Code gilt einmal
      await W.fensterAbwarten(12); await einfuegen('konto-loeschen-code', W.totp(geheim));
    }
    await auf('konto-loeschen-ja'); await spaeter(6); await bis(() => nach('anmelden-weg-email'), 'Anmeldung nach dem Löschen', 40); bild('7-danach-' + wahl);
    pruefe('Gelöscht, Anmeldung steht da', !(await gibt(k))); pruefe('Nicht unter „Frühere Konten"', !/Lösch i/.test(texte()));
  } catch (e) { pruefe(wahl + ' läuft durch: ' + e.message, false); bild('fehler-' + wahl); }
  finally { if (k) await W.weg(sql, k.id); }
  console.log(`${gut}/${alle}`); process.exit(gut === alle ? 0 : 1);
})();
